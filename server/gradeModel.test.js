const test = require("node:test");
const assert = require("node:assert/strict");
const { getDefaultBall, resolveTrackballChannels } = require("./gradeModel");

function ballAtAngle(angleDegrees, master = 0, radius = 1) {
  const radians = (angleDegrees * Math.PI) / 180;
  return {
    x: Number((Math.cos(radians) * radius).toFixed(6)),
    y: Number((Math.sin(radians) * radius).toFixed(6)),
    master,
  };
}

test("trackball primaries align with vectorscope angles", () => {
  const red = resolveTrackballChannels("lift", ballAtAngle(104));
  const green = resolveTrackballChannels("lift", ballAtAngle(241));
  const blue = resolveTrackballChannels("lift", ballAtAngle(347));

  assert.ok(red.red > red.green);
  assert.ok(red.red > red.blue);
  assert.ok(green.green > green.red);
  assert.ok(green.green > green.blue);
  assert.ok(blue.blue > blue.red);
  assert.ok(blue.blue > blue.green);
});

test("master control lifts all channels together", () => {
  const gamma = resolveTrackballChannels("gamma", {
    x: 0,
    y: 0,
    master: 0.5,
  });

  assert.equal(gamma.red, gamma.green);
  assert.equal(gamma.green, gamma.blue);
  assert.ok(gamma.red > 0);
});

test("trackballs can hit the documented ColorBox LGG stops", () => {
  const liftRed = resolveTrackballChannels("lift", ballAtAngle(104));
  const liftCyan = resolveTrackballChannels("lift", ballAtAngle(284));
  const gammaRed = resolveTrackballChannels("gamma", ballAtAngle(104));
  const gammaCyan = resolveTrackballChannels("gamma", ballAtAngle(284));
  const gainRed = resolveTrackballChannels("gain", ballAtAngle(104));
  const gainCyan = resolveTrackballChannels("gain", ballAtAngle(284));
  const gainHigh = resolveTrackballChannels("gain", { x: 0, y: 0, master: 1 });
  const gainLow = resolveTrackballChannels("gain", { x: 0, y: 0, master: -1 });

  assert.equal(liftRed.red, 20);
  assert.equal(liftCyan.red, -20);
  assert.equal(gammaRed.red, 1);
  assert.equal(gammaCyan.red, -1);
  assert.equal(gainRed.red, 1.5);
  assert.equal(gainCyan.red, 0);
  assert.equal(gainHigh.red, 1.5);
  assert.equal(gainLow.red, 0);
});

test("default ball state resolves to neutral channels", () => {
  const lift = resolveTrackballChannels("lift", getDefaultBall("lift"));
  const gamma = resolveTrackballChannels("gamma", getDefaultBall("gamma"));
  const gain = resolveTrackballChannels("gain", getDefaultBall("gain"));

  assert.deepEqual(lift, { red: 0, green: 0, blue: 0 });
  assert.deepEqual(gamma, { red: 0, green: 0, blue: 0 });
  assert.deepEqual(gain, { red: 1, green: 1, blue: 1 });
});
