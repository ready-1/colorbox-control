const test = require("node:test");
const assert = require("node:assert/strict");
const { DEFAULT_GRADE } = require("./gradeModel");
const { applyBandLimitedPrimaries, generateDynamicLutBuffer } = require("./lutGenerator");

function nearlyEqual(a, b, epsilon = 0.02) {
  return Math.abs(a - b) <= epsilon;
}

function ballAtAngle(angleDegrees, master = 0, radius = 1) {
  const radians = (angleDegrees * Math.PI) / 180;
  return {
    x: Number((Math.cos(radians) * radius).toFixed(6)),
    y: Number((Math.sin(radians) * radius).toFixed(6)),
    master,
  };
}

test("dynamic LUT buffer has the expected header and payload size", () => {
  const lut = generateDynamicLutBuffer(DEFAULT_GRADE, "3DL1", 33);

  assert.equal(lut.subarray(0, 4).toString("ascii"), "3DL1");
  assert.equal(lut.length, 4 + (33 * 33 * 33 * 6));
});

test("neutral grade remains near identity across the tonal range", () => {
  const samples = [0.1, 0.5, 0.9];

  for (const value of samples) {
    const transformed = applyBandLimitedPrimaries(
      { red: value, green: value, blue: value },
      DEFAULT_GRADE,
    );

    assert.ok(nearlyEqual(transformed.red, value, 0.00001));
    assert.ok(nearlyEqual(transformed.green, value, 0.00001));
    assert.ok(nearlyEqual(transformed.blue, value, 0.00001));
  }
});

test("neutral LUT is effectively identity across the full lattice", () => {
  const lut = generateDynamicLutBuffer(DEFAULT_GRADE, "3DL1", 33);
  let offset = 4;
  let maxError = 0;

  for (let blue = 0; blue < 33; blue += 1) {
    for (let green = 0; green < 33; green += 1) {
      for (let red = 0; red < 33; red += 1) {
        const expectedRed = red / 32;
        const expectedGreen = green / 32;
        const expectedBlue = blue / 32;
        const actualRed = lut.readUInt16LE(offset) / 65535;
        const actualGreen = lut.readUInt16LE(offset + 2) / 65535;
        const actualBlue = lut.readUInt16LE(offset + 4) / 65535;

        maxError = Math.max(
          maxError,
          Math.abs(actualRed - expectedRed),
          Math.abs(actualGreen - expectedGreen),
          Math.abs(actualBlue - expectedBlue),
        );

        offset += 6;
      }
    }
  }

  assert.ok(maxError <= 0.00002, `expected identity LUT, saw max error ${maxError}`);
});

test("lift is weighted toward shadows", () => {
  const grade = {
    ...DEFAULT_GRADE,
    lift: ballAtAngle(241),
  };

  const shadow = applyBandLimitedPrimaries({ red: 0.12, green: 0.12, blue: 0.12 }, grade);
  const highlight = applyBandLimitedPrimaries({ red: 0.9, green: 0.9, blue: 0.9 }, grade);

  assert.ok((shadow.green - shadow.red) > (highlight.green - highlight.red));
});

test("gamma is weighted toward midtones", () => {
  const grade = {
    ...DEFAULT_GRADE,
    gamma: ballAtAngle(104),
  };

  const shadow = applyBandLimitedPrimaries({ red: 0.12, green: 0.12, blue: 0.12 }, grade);
  const mid = applyBandLimitedPrimaries({ red: 0.5, green: 0.5, blue: 0.5 }, grade);
  const highlight = applyBandLimitedPrimaries({ red: 0.9, green: 0.9, blue: 0.9 }, grade);

  assert.ok((mid.red - mid.green) > (shadow.red - shadow.green));
  assert.ok((mid.red - mid.green) > (highlight.red - highlight.green));
});

test("gain is weighted toward highlights", () => {
  const grade = {
    ...DEFAULT_GRADE,
    gain: ballAtAngle(347),
  };

  const shadow = applyBandLimitedPrimaries({ red: 0.12, green: 0.12, blue: 0.12 }, grade);
  const highlight = applyBandLimitedPrimaries({ red: 0.9, green: 0.9, blue: 0.9 }, grade);

  assert.ok((highlight.blue - highlight.green) > (shadow.blue - shadow.green));
});

test("opposing lift and gain colors remain separated by tone", () => {
  const grade = {
    ...DEFAULT_GRADE,
    lift: ballAtAngle(241),
    gain: ballAtAngle(61),
  };

  const shadow = applyBandLimitedPrimaries({ red: 0.1, green: 0.1, blue: 0.1 }, grade);
  const highlight = applyBandLimitedPrimaries({ red: 0.9, green: 0.9, blue: 0.9 }, grade);

  assert.ok(shadow.green > shadow.red);
  assert.ok(shadow.green > shadow.blue);
  assert.ok(highlight.red > highlight.green);
  assert.ok(highlight.blue > highlight.green);
});
