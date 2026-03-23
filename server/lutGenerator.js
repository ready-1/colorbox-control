const { normalizeGrade, resolveTrackballChannels } = require("./gradeModel");

function clamp(value, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function applySaturation(rgb, saturation) {
  const luma = rgb.red * 0.2126 + rgb.green * 0.7152 + rgb.blue * 0.0722;

  return {
    red: clamp(luma + (rgb.red - luma) * saturation),
    green: clamp(luma + (rgb.green - luma) * saturation),
    blue: clamp(luma + (rgb.blue - luma) * saturation),
  };
}

function transformChannel(input, lift, gamma, gain) {
  const lifted = clamp(input + lift / 100);
  const exponent = clamp(Math.pow(2, -gamma), 0.25, 4);
  const curved = Math.pow(lifted, exponent);
  return clamp(curved * gain);
}

function applyGradeToRgb(sample, grade) {
  const normalized = normalizeGrade(grade);
  const lift = resolveTrackballChannels("lift", normalized.lift);
  const gamma = resolveTrackballChannels("gamma", normalized.gamma);
  const gain = resolveTrackballChannels("gain", normalized.gain);

  const corrected = {
    red: transformChannel(sample.red, lift.red, gamma.red, gain.red),
    green: transformChannel(sample.green, lift.green, gamma.green, gain.green),
    blue: transformChannel(sample.blue, lift.blue, gamma.blue, gain.blue),
  };

  return applySaturation(corrected, normalized.saturation);
}

function resolveOffsets(grade) {
  const normalized = normalizeGrade(grade);
  const lift = resolveTrackballChannels("lift", normalized.lift);
  const gamma = resolveTrackballChannels("gamma", normalized.gamma);
  const gain = resolveTrackballChannels("gain", normalized.gain);

  return {
    lift: {
      red: lift.red / 20,
      green: lift.green / 20,
      blue: lift.blue / 20,
    },
    gamma: {
      red: gamma.red,
      green: gamma.green,
      blue: gamma.blue,
    },
    gain: {
      red: gain.red - 1,
      green: gain.green - 1,
      blue: gain.blue - 1,
    },
    saturation: normalized.saturation,
  };
}

function applyBandLimitedPrimaries(sample, grade) {
  const offsets = resolveOffsets(grade);
  const channels = ["red", "green", "blue"];
  const result = {};

  for (const channel of channels) {
    const input = sample[channel];

    // Broad but separate bands: shadows, mids, highlights.
    const shadowWeight = Math.pow(1 - smoothstep(0.02, 0.55, input), 1.35);
    const highlightWeight = Math.pow(smoothstep(0.45, 0.98, input), 1.35);
    const midWeight = Math.pow(clamp(1 - Math.abs(input - 0.5) / 0.5), 1.7);

    const shadowLift = offsets.lift[channel] * 0.16 * shadowWeight;
    const highlightGain = offsets.gain[channel] * 0.22 * highlightWeight;
    const withLift = clamp(input + shadowLift);
    const withGain = clamp(withLift + highlightGain);
    const gammaExponent = Math.pow(2, -offsets.gamma[channel] * 0.85);
    const gammaAdjusted = clamp(Math.pow(withGain, gammaExponent));

    // Blend toward a power-based gamma adjustment only in the midtones.
    result[channel] = clamp(mix(withGain, gammaAdjusted, 0.72 * midWeight));
  }

  return applySaturation(result, offsets.saturation);
}

function generateDynamicLutBuffer(grade, target = "3DL1", size = 33) {
  const header = Buffer.from(target, "ascii");
  const payload = Buffer.alloc(size * size * size * 6);
  let offset = 0;

  for (let blueIndex = 0; blueIndex < size; blueIndex += 1) {
    for (let greenIndex = 0; greenIndex < size; greenIndex += 1) {
      for (let redIndex = 0; redIndex < size; redIndex += 1) {
        const sample = {
          red: redIndex / (size - 1),
          green: greenIndex / (size - 1),
          blue: blueIndex / (size - 1),
        };
        const transformed = applyBandLimitedPrimaries(sample, grade);

        payload.writeUInt16LE(Math.round(clamp(transformed.red) * 65535), offset);
        payload.writeUInt16LE(Math.round(clamp(transformed.green) * 65535), offset + 2);
        payload.writeUInt16LE(Math.round(clamp(transformed.blue) * 65535), offset + 4);
        offset += 6;
      }
    }
  }

  return Buffer.concat([header, payload]);
}

module.exports = {
  applyBandLimitedPrimaries,
  generateDynamicLutBuffer,
};
