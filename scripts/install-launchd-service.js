#!/usr/bin/env node

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const repoRoot = path.join(__dirname, "..");
const label = process.env.COLORBOX_SERVICE_LABEL || "com.colobox.control";
const plistDir = process.env.COLORBOX_LAUNCHD_DIR || "/Library/LaunchDaemons";
const plistPath = path.join(plistDir, `${label}.plist`);
const serverEntry = path.join(repoRoot, "server", "index.js");
const clientIndex = path.join(repoRoot, "client", "dist", "index.html");
const logDir = path.join(repoRoot, "data", "logs");
const stdoutPath = path.join(logDir, "server.stdout.log");
const stderrPath = path.join(logDir, "server.stderr.log");

function fail(message) {
  console.error(message);
  process.exit(1);
}

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    stdio: "pipe",
    encoding: "utf8",
    ...options,
  });
}

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function findNodeBinary() {
  if (process.env.COLORBOX_NODE_BINARY) {
    return process.env.COLORBOX_NODE_BINARY;
  }

  try {
    const binary = run("which", ["node"]).trim();

    if (binary) {
      return binary;
    }
  } catch {
    // Fall back to the current runtime path if `which` is unavailable.
  }

  return process.execPath;
}

function lookupUser() {
  const user = process.env.SUDO_USER || os.userInfo().username;

  if (!user) {
    fail("Unable to determine which macOS user should own the service.");
  }

  return user;
}

function lookupUid(user) {
  return Number.parseInt(run("id", ["-u", user]).trim(), 10);
}

function lookupGid(user) {
  return Number.parseInt(run("id", ["-g", user]).trim(), 10);
}

function buildPlist({ nodeBinary, user, port }) {
  const args = [nodeBinary, serverEntry]
    .map((entry) => `    <string>${escapeXml(entry)}</string>`)
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${escapeXml(label)}</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>UserName</key>
  <string>${escapeXml(user)}</string>
  <key>WorkingDirectory</key>
  <string>${escapeXml(repoRoot)}</string>
  <key>ProgramArguments</key>
  <array>
${args}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>NODE_ENV</key>
    <string>production</string>
    <key>PORT</key>
    <string>${escapeXml(port)}</string>
  </dict>
  <key>StandardOutPath</key>
  <string>${escapeXml(stdoutPath)}</string>
  <key>StandardErrorPath</key>
  <string>${escapeXml(stderrPath)}</string>
</dict>
</plist>
`;
}

if (process.platform !== "darwin") {
  fail("This installer only supports macOS launchd.");
}

if (process.getuid?.() !== 0) {
  fail("Run this installer with sudo so it can write /Library/LaunchDaemons.");
}

if (!fs.existsSync(serverEntry)) {
  fail(`Server entrypoint not found at ${serverEntry}`);
}

const nodeBinary = findNodeBinary();
const user = lookupUser();
const uid = lookupUid(user);
const gid = lookupGid(user);
const port = process.env.PORT || "3001";

fs.mkdirSync(plistDir, { recursive: true });
fs.mkdirSync(logDir, { recursive: true });
fs.chownSync(logDir, uid, gid);

if (!fs.existsSync(clientIndex)) {
  console.warn("Built client not found. Run `npm run build` before using the Mac mini as an appliance.");
}

const plist = buildPlist({ nodeBinary, user, port });
fs.writeFileSync(plistPath, plist);
fs.chmodSync(plistPath, 0o644);

try {
  run("launchctl", ["bootout", "system", plistPath]);
} catch {
  // Ignore when the service is not loaded yet.
}

run("launchctl", ["bootstrap", "system", plistPath]);
run("launchctl", ["enable", `system/${label}`]);
run("launchctl", ["kickstart", "-k", `system/${label}`]);

console.log(`Installed ${label}`);
console.log(`Plist: ${plistPath}`);
console.log(`Node: ${nodeBinary}`);
console.log(`Logs: ${stdoutPath} and ${stderrPath}`);
