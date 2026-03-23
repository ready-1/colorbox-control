#!/bin/zsh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$SCRIPT_DIR"
CLIENT_DIR="$REPO_ROOT/client"
SERVICE_LABEL="${COLORBOX_SERVICE_LABEL:-com.colobox.control}"
PORT="${PORT:-3001}"

say() {
  printf '\n==> %s\n' "$1"
}

fail() {
  printf '\nERROR: %s\n' "$1" >&2
  exit 1
}

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    fail "Required command not found: $1"
  fi
}

detect_ip() {
  local iface
  for iface in en0 en1; do
    if ipconfig getifaddr "$iface" >/dev/null 2>&1; then
      ipconfig getifaddr "$iface"
      return 0
    fi
  done

  return 1
}

if [[ "${OSTYPE:-}" != darwin* ]]; then
  fail "This installer is for macOS only."
fi

if [[ ! -f "$REPO_ROOT/package.json" ]]; then
  fail "Run this script from the repo root."
fi

if [[ $EUID -eq 0 ]]; then
  fail "Run this script as your normal macOS user, not as root."
fi

require_command node
require_command npm
require_command sudo
require_command launchctl
require_command curl

cd "$REPO_ROOT"

say "Installing root dependencies"
npm install

say "Installing client dependencies"
cd "$CLIENT_DIR"
npm install

cd "$REPO_ROOT"

say "Running server tests"
npm test

say "Building client bundle"
npm run build

say "Refreshing sudo credentials"
sudo -v

say "Installing launchd service"
sudo env "PORT=$PORT" "COLORBOX_SERVICE_LABEL=$SERVICE_LABEL" \
  node "$REPO_ROOT/scripts/install-launchd-service.js"

say "Waiting for service to report healthy"
sleep 2

HEALTH_JSON="$(curl -fsS "http://127.0.0.1:$PORT/api/health" || true)"

LOCAL_IP="$(detect_ip || true)"

printf '\nInstallation complete.\n'
printf 'Service label: %s\n' "$SERVICE_LABEL"
printf 'Local URL: http://127.0.0.1:%s\n' "$PORT"

if [[ -n "$LOCAL_IP" ]]; then
  printf 'Network URL: http://%s:%s\n' "$LOCAL_IP" "$PORT"
fi

if [[ -n "$HEALTH_JSON" ]]; then
  printf 'Health: %s\n' "$HEALTH_JSON"
else
  printf 'Health: unavailable right now. Check logs in %s/data/logs\n' "$REPO_ROOT"
fi

printf '\nThe Mac mini will now start ColorBox Control automatically at boot.\n'
