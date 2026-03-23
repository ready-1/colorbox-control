const fs = require("fs");
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { createDefaultGrade } = require("./gradeModel");
const { loadSessionState, saveSessionState, statePath } = require("./sessionStore");

test("session store round-trips ip and grade", () => {
  const backup = fs.existsSync(statePath) ? fs.readFileSync(statePath, "utf8") : null;

  try {
    const grade = createDefaultGrade();
    grade.lift.x = 0.25;
    grade.saturation = 1.2;
    saveSessionState("192.168.0.10", grade, false);

    const loaded = loadSessionState("10.0.0.1");

    assert.equal(loaded.ip, "192.168.0.10");
    assert.equal(loaded.grade.lift.x, 0.25);
    assert.equal(loaded.grade.saturation, 1.2);
    assert.equal(loaded.attached, false);
  } finally {
    if (backup === null) {
      fs.rmSync(path.dirname(statePath), { recursive: true, force: true });
    } else {
      fs.mkdirSync(path.dirname(statePath), { recursive: true });
      fs.writeFileSync(statePath, backup);
    }
  }
});
