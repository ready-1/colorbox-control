#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const label = process.env.COLORBOX_SERVICE_LABEL || "com.colobox.control";
const plistDir = process.env.COLORBOX_LAUNCHD_DIR || "/Library/LaunchDaemons";
const plistPath = path.join(plistDir, `${label}.plist`);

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

if (process.platform !== "darwin") {
  fail("This uninstaller only supports macOS launchd.");
}

if (process.getuid?.() !== 0) {
  fail("Run this uninstaller with sudo so it can remove /Library/LaunchDaemons entries.");
}

try {
  run("launchctl", ["bootout", "system", plistPath]);
} catch {
  // Ignore when the service is not currently loaded.
}

if (fs.existsSync(plistPath)) {
  fs.rmSync(plistPath, { force: true });
}

console.log(`Removed ${label}`);
