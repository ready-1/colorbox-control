const DEFAULT_GRADE = {
  lift: { x: 0, y: 0, master: 0 },
  gamma: { x: 0, y: 0, master: 0 },
  gain: { x: 0, y: 0, master: 0 },
  saturation: 1,
};

function createDefaultGrade() {
  return {
    lift: { ...DEFAULT_GRADE.lift },
    gamma: { ...DEFAULT_GRADE.gamma },
    gain: { ...DEFAULT_GRADE.gain },
    saturation: DEFAULT_GRADE.saturation,
  };
}

function getDefaultBall(mode) {
  return { ...DEFAULT_GRADE[mode] };
}

const TRACKBALL_CONFIG = {
  lift: { center: 0, negativeSpan: 20, positiveSpan: 20, masterScale: 1, chromaScale: 1 },
  gamma: { center: 0, negativeSpan: 1, positiveSpan: 1, masterScale: 1, chromaScale: 1 },
  gain: { center: 1, negativeSpan: 1, positiveSpan: 0.5, masterScale: 1, chromaScale: 1 },
};

const VECTOR_AXES = {
  red: 104,
  green: 241,
  blue: 347,
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value, precision = 4) {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function normalizeBall(ball = {}) {
  return {
    x: clamp(Number(ball.x) || 0, -1, 1),
    y: clamp(Number(ball.y) || 0, -1, 1),
    master: clamp(Number(ball.master) || 0, -1, 1),
  };
}

function normalizeGrade(grade = {}) {
  const saturation = Number(grade.saturation);
  return {
    lift: normalizeBall(grade.lift),
    gamma: normalizeBall(grade.gamma),
    gain: normalizeBall(grade.gain),
    saturation: clamp(Number.isFinite(saturation) ? saturation : 1, 0, 1.5),
  };
}

function resolveRgbOffsets(ball) {
  const normalized = normalizeBall(ball);
  const radius = Math.min(1, Math.hypot(normalized.x, normalized.y));
  const angle = Math.atan2(normalized.y, normalized.x);
  const toRadians = (degrees) => (degrees * Math.PI) / 180;

  return {
    red: radius * Math.cos(angle - toRadians(VECTOR_AXES.red)),
    green: radius * Math.cos(angle - toRadians(VECTOR_AXES.green)),
    blue: radius * Math.cos(angle - toRadians(VECTOR_AXES.blue)),
  };
}

function resolveTrackballChannels(mode, ball) {
  const config = TRACKBALL_CONFIG[mode];
  const normalized = normalizeBall(ball);
  const offsets = resolveRgbOffsets(normalized);
  const resolveChannel = (offset) => {
    const drive = clamp(normalized.master * config.masterScale + offset * config.chromaScale, -1, 1);

    if (drive >= 0) {
      return round(config.center + drive * config.positiveSpan);
    }

    return round(config.center + drive * config.negativeSpan);
  };

  return {
    red: resolveChannel(offsets.red),
    green: resolveChannel(offsets.green),
    blue: resolveChannel(offsets.blue),
  };
}

function extractBallFromChannels(mode, channels = {}) {
  const config = TRACKBALL_CONFIG[mode];
  const red = Number(channels.red ?? config.center);
  const green = Number(channels.green ?? config.center);
  const blue = Number(channels.blue ?? config.center);
  const resolveDrive = (value) => {
    if (value >= config.center) {
      return config.positiveSpan === 0 ? 0 : (value - config.center) / config.positiveSpan;
    }

    return config.negativeSpan === 0 ? 0 : (value - config.center) / config.negativeSpan;
  };
  const redDrive = resolveDrive(red);
  const greenDrive = resolveDrive(green);
  const blueDrive = resolveDrive(blue);
  const average = (redDrive + greenDrive + blueDrive) / 3;

  const centeredRed = redDrive - average;
  const centeredGreen = greenDrive - average;
  const centeredBlue = blueDrive - average;

  return normalizeBall({
    master: config.masterScale === 0 ? 0 : average / config.masterScale,
    x: config.chromaScale === 0 ? 0 : (centeredRed - centeredGreen) / (2 * config.chromaScale),
    y: config.chromaScale === 0 ? 0 : centeredBlue / config.chromaScale,
  });
}

function buildPipelineStages(currentStages = {}, grade = DEFAULT_GRADE, stageKey = "lut3d_1") {
  const normalized = normalizeGrade(grade);
  const nextStages = clone(currentStages);
  const stage = nextStages[stageKey] ? clone(nextStages[stageKey]) : {};
  const currentCc = stage.colorCorrector ? clone(stage.colorCorrector) : {};
  const currentProcAmp = stage.procAmp ? clone(stage.procAmp) : {};

  const lift = resolveTrackballChannels("lift", normalized.lift);
  const gamma = resolveTrackballChannels("gamma", normalized.gamma);
  const gain = resolveTrackballChannels("gain", normalized.gain);

  stage.enabled = stage.enabled ?? true;
  stage.dynamic = typeof stage.dynamic === "boolean" ? stage.dynamic : false;
  stage.colorCorrector = {
    ...currentCc,
    blackRed: lift.red,
    blackGreen: lift.green,
    blackBlue: lift.blue,
    gammaRed: gamma.red,
    gammaGreen: gamma.green,
    gammaBlue: gamma.blue,
    gainRed: gain.red,
    gainGreen: gain.green,
    gainBlue: gain.blue,
  };
  stage.procAmp = {
    ...currentProcAmp,
    sat: round(normalized.saturation),
  };

  nextStages[stageKey] = stage;
  return nextStages;
}

function extractGradeFromStages(stages = {}, stageKey = "lut3d_1") {
  const stage = stages[stageKey] || {};
  const cc = stage.colorCorrector || {};
  const procAmp = stage.procAmp || {};

  return normalizeGrade({
    lift: extractBallFromChannels("lift", {
      red: cc.blackRed,
      green: cc.blackGreen,
      blue: cc.blackBlue,
    }),
    gamma: extractBallFromChannels("gamma", {
      red: cc.gammaRed,
      green: cc.gammaGreen,
      blue: cc.gammaBlue,
    }),
    gain: extractBallFromChannels("gain", {
      red: cc.gainRed,
      green: cc.gainGreen,
      blue: cc.gainBlue,
    }),
    saturation: procAmp.sat ?? DEFAULT_GRADE.saturation,
  });
}

function detectActiveStage(stages = {}) {
  const preferredKeys = ["lut1d_1", "lut3d_1", "lut1d_2", "lut1d_3", "lut1d_4", "m3x3_2", "m3x3_3"];

  for (const key of preferredKeys) {
    const stage = stages[key];

    if (stage?.libraryEntry === 1000) {
      return key;
    }
  }

  for (const key of preferredKeys) {
    const stage = stages[key];

    if (stage?.dynamic) {
      return key;
    }
  }

  for (const key of preferredKeys) {
    const stage = stages[key];

    if (stage?.enabled && stage?.colorCorrector) {
      return key;
    }
  }

  return "lut3d_1";
}

function summarizeGrade(grade = DEFAULT_GRADE) {
  const normalized = normalizeGrade(grade);
  return {
    lift: resolveTrackballChannels("lift", normalized.lift),
    gamma: resolveTrackballChannels("gamma", normalized.gamma),
    gain: resolveTrackballChannels("gain", normalized.gain),
    saturation: round(normalized.saturation, 3),
  };
}

function isClose(a, b, epsilon = 0.0005) {
  return Math.abs(Number(a) - Number(b)) <= epsilon;
}

function compareGrades(requested = DEFAULT_GRADE, applied = DEFAULT_GRADE) {
  const normalizedRequested = normalizeGrade(requested);
  const normalizedApplied = normalizeGrade(applied);

  const comparisons = {
    lift: {
      x: isClose(normalizedRequested.lift.x, normalizedApplied.lift.x),
      y: isClose(normalizedRequested.lift.y, normalizedApplied.lift.y),
      master: isClose(normalizedRequested.lift.master, normalizedApplied.lift.master),
    },
    gamma: {
      x: isClose(normalizedRequested.gamma.x, normalizedApplied.gamma.x),
      y: isClose(normalizedRequested.gamma.y, normalizedApplied.gamma.y),
      master: isClose(normalizedRequested.gamma.master, normalizedApplied.gamma.master),
    },
    gain: {
      x: isClose(normalizedRequested.gain.x, normalizedApplied.gain.x),
      y: isClose(normalizedRequested.gain.y, normalizedApplied.gain.y),
      master: isClose(normalizedRequested.gain.master, normalizedApplied.gain.master),
    },
    saturation: isClose(normalizedRequested.saturation, normalizedApplied.saturation),
  };

  return {
    matches:
      comparisons.lift.x &&
      comparisons.lift.y &&
      comparisons.lift.master &&
      comparisons.gamma.x &&
      comparisons.gamma.y &&
      comparisons.gamma.master &&
      comparisons.gain.x &&
      comparisons.gain.y &&
      comparisons.gain.master &&
      comparisons.saturation,
    comparisons,
  };
}

module.exports = {
  DEFAULT_GRADE,
  TRACKBALL_CONFIG,
  buildPipelineStages,
  compareGrades,
  createDefaultGrade,
  clone,
  detectActiveStage,
  extractGradeFromStages,
  getDefaultBall,
  normalizeGrade,
  resolveTrackballChannels,
  summarizeGrade,
};
