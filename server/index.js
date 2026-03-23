const express = require("express");
const cors = require("cors");
const axios = require("axios");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const WebSocket = require("ws");
const { generateDynamicLutBuffer } = require("./lutGenerator");
const { loadSessionState, saveSessionState } = require("./sessionStore");
const {
  createDefaultGrade,
  normalizeGrade,
  summarizeGrade,
} = require("./gradeModel");

const app = express();
const PORT = process.env.PORT || 3001;
const clientDistPath = path.join(__dirname, "..", "client", "dist");
const LIVE_LUT_STAGE = "lut3d_1";
const LIVE_LUT_TARGET = "3DL1";
const SAVE_COOLDOWN_MS = 15000;

app.use(cors());
app.use(express.json({ limit: "64kb" }));

const storedSession = loadSessionState(process.env.COLORBOX_IP || "172.29.14.51");
let colorBoxIp = storedSession.ip;
let currentGradeCache = storedSession.grade;
let attachedToColorBox = storedSession.attached;
let writeChain = Promise.resolve();
let pendingWrites = 0;
let lastSaveAt = 0;
let lastTransport = {
  checksum: null,
  lutBytes: 0,
  durationMs: 0,
  updatedAt: null,
  status: "idle",
  error: "",
};

function baseUrl() {
  return `http://${colorBoxIp}/v2`;
}

function errorMessage(error) {
  if (error.response?.data?.error) {
    return error.response.data.error;
  }

  if (typeof error.response?.data === "string") {
    return error.response.data;
  }

  return error.message || "Unknown ColorBox error";
}

function defaultSession(overrides = {}) {
  return {
    ip: colorBoxIp,
    attached: attachedToColorBox,
    connected: false,
    bypass: false,
    grade: currentGradeCache,
    summary: summarizeGrade(currentGradeCache),
    appliedGrade: currentGradeCache,
    appliedSummary: summarizeGrade(currentGradeCache),
    verification: {
      matches: true,
      comparisons: { libraryEntry: true },
    },
    targetStage: LIVE_LUT_STAGE,
    stage: {
      enabled: false,
      dynamic: false,
      libraryEntry: 0,
    },
    transport: lastTransport,
    ...overrides,
  };
}

function isValidTargetHost(value) {
  return /^[A-Za-z0-9.-]+$/.test(value);
}

function persistSessionState() {
  try {
    saveSessionState(colorBoxIp, currentGradeCache, attachedToColorBox);
  } catch (error) {
    console.error("Unable to persist session state:", error.message);
  }
}

function disconnectTransportState() {
  lastTransport = {
    checksum: null,
    lutBytes: 0,
    durationMs: 0,
    updatedAt: null,
    status: "idle",
    error: "",
  };
}

function requireAttachment(res) {
  if (attachedToColorBox) {
    return true;
  }

  res.status(409).json({ error: "Disconnected from ColorBox. Reconnect before grading." });
  return false;
}

async function colorBoxGet(path) {
  const response = await axios.get(`${baseUrl()}${path}`, { timeout: 2500 });
  return response.data;
}

async function colorBoxPut(path, body) {
  const response = await axios.put(`${baseUrl()}${path}`, body, { timeout: 2500 });
  return response.data;
}

async function colorBoxPost(path, body) {
  const response = await axios.post(`${baseUrl()}${path}`, body, { timeout: 2500 });
  return response.data;
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function sendDynamicLut(grade) {
  const lutBuffer = generateDynamicLutBuffer(grade, LIVE_LUT_TARGET);
  const startedAt = Date.now();
  const socket = new WebSocket(`ws://${colorBoxIp}:5000`);

  await new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      socket.close();
      reject(new Error("Timed out connecting to ColorBox dynamic LUT WebSocket"));
    }, 5000);

    socket.addEventListener("open", () => {
      clearTimeout(timeoutId);
      resolve();
    }, { once: true });

    socket.addEventListener("error", (event) => {
      clearTimeout(timeoutId);
      reject(event.error || new Error("ColorBox dynamic LUT WebSocket error"));
    }, { once: true });
  });

  socket.send(lutBuffer);

  await new Promise((resolve) => {
    socket.addEventListener("close", () => resolve(), { once: true });
    setTimeout(() => {
      socket.close();
    }, 100);
  });

  return {
    checksum: crypto.createHash("sha1").update(lutBuffer).digest("hex").slice(0, 12),
    lutBytes: lutBuffer.length,
    durationMs: Date.now() - startedAt,
  };
}

async function serializeWrite(task) {
  pendingWrites += 1;
  const run = writeChain.then(task);
  writeChain = run.catch(() => {});

  try {
    return await run;
  } finally {
    pendingWrites -= 1;
  }
}

async function ensureDynamicLutStage() {
  const currentStages = await colorBoxGet("/pipelineStages");
  const nextStages = JSON.parse(JSON.stringify(currentStages));
  const stage = nextStages[LIVE_LUT_STAGE] ? JSON.parse(JSON.stringify(nextStages[LIVE_LUT_STAGE])) : {};

  nextStages.lut1d_1 = { enabled: false, dynamic: false };
  nextStages.lut1d_2 = { enabled: false, dynamic: false };
  nextStages.lut1d_3 = { enabled: false, dynamic: false };
  nextStages.lut1d_4 = { enabled: false, dynamic: false };
  stage.enabled = true;
  stage.dynamic = true;
  nextStages[LIVE_LUT_STAGE] = stage;
  nextStages.inColorimetry = currentStages.inColorimetry || "BT.709";
  nextStages.inRange = currentStages.inRange || "SMPTENARROW";
  nextStages.outColorimetry = currentStages.outColorimetry || "BT.709";
  nextStages.outRange = currentStages.outRange || "SMPTENARROW";
  nextStages.transferCharacteristic = currentStages.transferCharacteristic || "SDR";

  await colorBoxPut("/pipelineStages", nextStages);
  await sleep(500);
  return colorBoxGet("/pipelineStages");
}

async function fetchSession() {
  if (!attachedToColorBox) {
    return defaultSession({
      transport: {
        ...lastTransport,
        pendingWrites,
      },
    });
  }

  try {
    const [pipelineStages, routing] = await Promise.all([
      colorBoxGet("/pipelineStages"),
      colorBoxGet("/routing"),
    ]);

    const stage = pipelineStages[LIVE_LUT_STAGE] || {};
    const activeGrade = stage.dynamic ? currentGradeCache : createDefaultGrade();

    return defaultSession({
      connected: true,
      bypass: Boolean(routing.pipelineBypassUser),
      grade: activeGrade,
      summary: summarizeGrade(activeGrade),
      appliedGrade: activeGrade,
      appliedSummary: summarizeGrade(activeGrade),
      verification: {
        matches: Boolean(stage.dynamic && stage.enabled),
        comparisons: { dynamicStage: Boolean(stage.dynamic && stage.enabled) },
      },
      targetStage: LIVE_LUT_STAGE,
      stage: {
        enabled: Boolean(stage.enabled),
        dynamic: Boolean(stage.dynamic),
        libraryEntry: stage.libraryEntry ?? 0,
      },
      transport: {
        ...lastTransport,
        pendingWrites,
      },
    });
  } catch (error) {
    return defaultSession({
      error: errorMessage(error),
      transport: {
        ...lastTransport,
        pendingWrites,
      },
    });
  }
}

async function fetchRouting() {
  return colorBoxGet("/routing");
}

app.get("/api/session", async (_req, res) => {
  const session = await fetchSession();
  res.json(session);
});

app.get("/api/health", async (_req, res) => {
  const session = await fetchSession();
  res.json({
    ok: Boolean(session.attached && session.connected && session.stage?.enabled && session.stage?.dynamic),
    attached: session.attached,
    connected: session.connected,
    transport: session.transport,
    targetStage: session.targetStage,
  });
});

app.post("/api/config", async (req, res) => {
  const ip = String(req.body?.ip || "").trim();

  if (!ip) {
    res.status(400).json({ error: "IP required" });
    return;
  }

  if (!isValidTargetHost(ip)) {
    res.status(400).json({ error: "Invalid ColorBox host/IP" });
    return;
  }

  colorBoxIp = ip;
  attachedToColorBox = true;
  persistSessionState();
  const session = await fetchSession();
  res.json(session);
});

app.get("/api/config", (_req, res) => {
  res.json({ ip: colorBoxIp, attached: attachedToColorBox });
});

app.post("/api/disconnect", (_req, res) => {
  attachedToColorBox = false;
  disconnectTransportState();
  persistSessionState();
  res.json(defaultSession());
});

app.put("/api/grade", async (req, res) => {
  if (!requireAttachment(res)) {
    return;
  }

  try {
    const grade = normalizeGrade(req.body?.grade);
    const { appliedStages, transport } = await serializeWrite(async () => {
      lastTransport = {
        ...lastTransport,
        status: "syncing",
        error: "",
      };

      await ensureDynamicLutStage();
      const nextTransport = await sendDynamicLut(grade);
      const nextStages = await colorBoxGet("/pipelineStages");

      lastTransport = {
        ...nextTransport,
        updatedAt: new Date().toISOString(),
        status: "live",
        error: "",
      };

      return {
        appliedStages: nextStages,
        transport: {
          ...lastTransport,
          pendingWrites,
        },
      };
    });
    const appliedStage = appliedStages[LIVE_LUT_STAGE] || {};
    const verification = {
      matches: Boolean(appliedStage.enabled && appliedStage.dynamic),
      comparisons: {
        dynamicStage: Boolean(appliedStage.enabled && appliedStage.dynamic),
      },
    };
    currentGradeCache = grade;
    persistSessionState();

    res.json({
      connected: true,
      grade,
      summary: summarizeGrade(grade),
      appliedGrade: grade,
      appliedSummary: summarizeGrade(grade),
      verification,
      targetStage: LIVE_LUT_STAGE,
      stage: {
        enabled: Boolean(appliedStage.enabled),
        dynamic: Boolean(appliedStage.dynamic),
        libraryEntry: appliedStage.libraryEntry ?? 0,
      },
      transport,
    });
  } catch (error) {
    lastTransport = {
      ...lastTransport,
      status: "error",
      error: errorMessage(error),
    };
    res.status(502).json({ error: errorMessage(error) });
  }
});

app.put("/api/bypass", async (req, res) => {
  if (!requireAttachment(res)) {
    return;
  }

  try {
    const bypass = Boolean(req.body?.bypass);
    const routing = await fetchRouting();
    const nextRouting = {
      ...routing,
      pipelineBypassUser: bypass,
    };

    await colorBoxPut("/routing", nextRouting);

    res.json({ connected: true, bypass });
  } catch (error) {
    res.status(502).json({ error: errorMessage(error) });
  }
});

app.post("/api/save", async (_req, res) => {
  if (!requireAttachment(res)) {
    return;
  }

  try {
    const now = Date.now();

    if (now - lastSaveAt < SAVE_COOLDOWN_MS) {
      const waitSeconds = Math.ceil((SAVE_COOLDOWN_MS - (now - lastSaveAt)) / 1000);
      res.status(429).json({ error: `Save is cooling down. Try again in ${waitSeconds}s.` });
      return;
    }

    await colorBoxPost("/saveDynamicLutRequest");
    lastSaveAt = now;
    res.json({ saved: true });
  } catch (error) {
    res.status(502).json({ error: errorMessage(error) });
  }
});

if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));

  app.get(/^(?!\/api\/).*/, (req, res, next) => {
    if (req.path.startsWith("/api/")) {
      next();
      return;
    }

    res.sendFile(path.join(clientDistPath, "index.html"));
  });
}

const server = app.listen(PORT, () => {
  console.log(`ColorBox Control Server running on port ${PORT}`);
  console.log(`Default ColorBox IP: ${colorBoxIp}`);
  console.log(`Attached to ColorBox: ${attachedToColorBox ? "yes" : "no"}`);
});

function shutdown(signal) {
  console.log(`Received ${signal}, shutting down ColorBox Control Server.`);
  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
