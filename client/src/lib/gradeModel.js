export const DEFAULT_GRADE = {
  lift: { x: 0, y: 0, master: 0 },
  gamma: { x: 0, y: 0, master: 0 },
  gain: { x: 0, y: 0, master: 0 },
  saturation: 1,
};

export function createDefaultGrade() {
  return {
    lift: { ...DEFAULT_GRADE.lift },
    gamma: { ...DEFAULT_GRADE.gamma },
    gain: { ...DEFAULT_GRADE.gain },
    saturation: DEFAULT_GRADE.saturation,
  };
}

export function getDefaultBall(mode) {
  return { ...DEFAULT_GRADE[mode] };
}

const TRACKBALL_CONFIG = {
  lift: { center: 0, negativeSpan: 20, positiveSpan: 20, masterScale: 1, chromaScale: 1, label: "Black" },
  gamma: { center: 0, negativeSpan: 1, positiveSpan: 1, masterScale: 1, chromaScale: 1, label: "Gamma" },
  gain: { center: 1, negativeSpan: 1, positiveSpan: 0.5, masterScale: 1, chromaScale: 1, label: "Gain" },
};

const VECTOR_AXES = {
  red: 104,
  green: 241,
  blue: 347,
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value, precision = 3) {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}

export function normalizeBall(ball = {}) {
  return {
    x: clamp(Number(ball.x) || 0, -1, 1),
    y: clamp(Number(ball.y) || 0, -1, 1),
    master: clamp(Number(ball.master) || 0, -1, 1),
  };
}

export function normalizeGrade(grade = {}) {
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

export function resolveTrackballSummary(mode, ball) {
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
    label: config.label,
    red: resolveChannel(offsets.red),
    green: resolveChannel(offsets.green),
    blue: resolveChannel(offsets.blue),
  };
}

export function summarizeGrade(grade = DEFAULT_GRADE) {
  const normalized = normalizeGrade(grade);
  return {
    lift: resolveTrackballSummary("lift", normalized.lift),
    gamma: resolveTrackballSummary("gamma", normalized.gamma),
    gain: resolveTrackballSummary("gain", normalized.gain),
    saturation: round(normalized.saturation, 3),
  };
}

export function formatPercent(value, center = 1) {
  const delta = (value - center) * 100;
  return `${delta > 0 ? "+" : ""}${delta.toFixed(0)}%`;
}
