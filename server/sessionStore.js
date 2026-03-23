const fs = require("fs");
const path = require("path");
const { createDefaultGrade, normalizeGrade } = require("./gradeModel");

const dataDir = path.join(__dirname, "..", "data");
const statePath = path.join(dataDir, "session-state.json");

function loadSessionState(defaultIp) {
  try {
    if (!fs.existsSync(statePath)) {
      return {
        ip: defaultIp,
        grade: createDefaultGrade(),
        attached: true,
      };
    }

    const raw = fs.readFileSync(statePath, "utf8");
    const parsed = JSON.parse(raw);

    return {
      ip: typeof parsed.ip === "string" && parsed.ip.trim() ? parsed.ip.trim() : defaultIp,
      grade: normalizeGrade(parsed.grade),
      attached: parsed.attached !== false,
    };
  } catch {
    return {
      ip: defaultIp,
      grade: createDefaultGrade(),
      attached: true,
    };
  }
}

function saveSessionState(ip, grade, attached = true) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(
    statePath,
    JSON.stringify(
      {
        ip,
        grade: normalizeGrade(grade),
        attached: Boolean(attached),
      },
      null,
      2,
    ),
  );
}

module.exports = {
  loadSessionState,
  saveSessionState,
  statePath,
};
