import { useEffect, useRef, useState } from "react";
import axios from "axios";
import "./App.css";
import {
  createDefaultGrade,
  formatPercent,
  getDefaultBall,
  normalizeBall,
  normalizeGrade,
  summarizeGrade,
} from "./lib/gradeModel";

const API_BASE = import.meta.env.VITE_API_BASE || "/api";

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function vectorMarkerStyle(angleDegrees) {
  const radians = (angleDegrees * Math.PI) / 180;
  const radius = 41;

  return {
    left: `${50 + Math.cos(radians) * radius}%`,
    top: `${50 - Math.sin(radians) * radius}%`,
  };
}

function trackballSurfaceStyle(ball) {
  const normalized = normalizeBall(ball);
  const highlightX = 38 + normalized.x * 10;
  const highlightY = 30 - normalized.y * 10;
  const marbleX = normalized.x * -22;
  const marbleY = normalized.y * 22;

  return {
    "--highlight-x": `${highlightX}%`,
    "--highlight-y": `${highlightY}%`,
    "--marble-x": `${marbleX}px`,
    "--marble-y": `${marbleY}px`,
  };
}

function MasterFader({ value, onChange, disabled = false }) {
  const faderRef = useRef(null);
  const [activePointerId, setActivePointerId] = useState(null);
  const clampedValue = clamp(Number(value) || 0, -1, 1);
  const fillPercent = ((clampedValue + 1) / 2) * 100;

  function updateFromPointer(event, allowOutside = true) {
    if (!faderRef.current) {
      return false;
    }

    const rect = faderRef.current.getBoundingClientRect();
    const insideX = event.clientX >= rect.left && event.clientX <= rect.right;
    const insideY = event.clientY >= rect.top && event.clientY <= rect.bottom;

    if (!allowOutside && (!insideX || !insideY)) {
      return false;
    }

    const normalized = 1 - clamp((event.clientY - rect.top) / rect.height, 0, 1);
    const nextValue = Number((normalized * 2 - 1).toFixed(3));
    onChange(nextValue);
    return true;
  }

  function handlePointerDown(event) {
    if (disabled) {
      return;
    }

    event.preventDefault();

    if (!updateFromPointer(event, false)) {
      return;
    }

    setActivePointerId(event.pointerId);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event) {
    if (disabled) {
      return;
    }

    if (activePointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    updateFromPointer(event);
  }

  function handlePointerUp(event) {
    if (disabled) {
      return;
    }

    if (activePointerId !== event.pointerId) {
      return;
    }

    setActivePointerId(null);
    event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function handleKeyDown(event) {
    if (disabled) {
      return;
    }

    const step = event.shiftKey ? 0.1 : 0.02;

    if (event.key === "ArrowUp" || event.key === "ArrowRight") {
      event.preventDefault();
      onChange(Number(clamp(clampedValue + step, -1, 1).toFixed(3)));
    }

    if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
      event.preventDefault();
      onChange(Number(clamp(clampedValue - step, -1, 1).toFixed(3)));
    }
  }

  return (
    <div className="master-strip">
      <div className="master-strip-header">
        <span>Master</span>
        <strong>{clampedValue.toFixed(2)}</strong>
      </div>
      <div
        ref={faderRef}
        className="master-fader"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Master"
        aria-disabled={disabled}
        aria-valuemin={-1}
        aria-valuemax={1}
        aria-valuenow={clampedValue}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
      >
        <div className="master-fader-track" />
        <div className="master-fader-fill" style={{ height: `${fillPercent}%` }} />
        <div className="master-fader-thumb" style={{ bottom: `calc(${fillPercent}% - 15px)` }} />
      </div>
    </div>
  );
}

function Trackball({ label, ball, summary, onChange, onResetColor, onResetMaster, disabled = false }) {
  const surfaceRef = useRef(null);
  const [activePointerId, setActivePointerId] = useState(null);

  function resolvePointerVector(event) {
    if (!surfaceRef.current) {
      return null;
    }

    const rect = surfaceRef.current.getBoundingClientRect();
    const radius = Math.min(rect.width, rect.height) / 2;
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const deltaX = (event.clientX - centerX) / radius;
    const deltaY = (event.clientY - centerY) / radius;

    return {
      deltaX,
      deltaY,
      distance: Math.hypot(deltaX, deltaY),
    };
  }

  function updateFromPointer(event, allowOutside = true) {
    const vector = resolvePointerVector(event);

    if (!vector) {
      return false;
    }

    if (!allowOutside && vector.distance > 1) {
      return false;
    }

    const scale = vector.distance > 1 ? 1 / vector.distance : 1;

    onChange({
      ...ball,
      x: Number((vector.deltaX * scale).toFixed(3)),
      y: Number((-vector.deltaY * scale).toFixed(3)),
    });

    return true;
  }

  function handlePointerDown(event) {
    if (disabled) {
      return;
    }

    if (!updateFromPointer(event, false)) {
      return;
    }

    setActivePointerId(event.pointerId);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event) {
    if (disabled) {
      return;
    }

    if (activePointerId !== event.pointerId) {
      return;
    }

    updateFromPointer(event);
  }

  function handlePointerUp(event) {
    if (disabled) {
      return;
    }

    if (activePointerId !== event.pointerId) {
      return;
    }

    setActivePointerId(null);
    event.currentTarget.releasePointerCapture(event.pointerId);
  }

  const normalizedBall = normalizeBall(ball);

  return (
    <section className="trackball-card">
      <div className="section-header">
        <div>
          <p className="eyebrow">{label}</p>
          <h2>{summary.label}</h2>
        </div>
        <div className="trackball-readout">
          <span>R {summary.red.toFixed(3)}</span>
          <span>G {summary.green.toFixed(3)}</span>
          <span>B {summary.blue.toFixed(3)}</span>
        </div>
      </div>

      <div className="trackball-body">
        <div
          ref={surfaceRef}
          className={`trackball-surface ${disabled ? "is-disabled" : ""}`}
          style={trackballSurfaceStyle(normalizedBall)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={disabled ? undefined : onResetColor}
        >
          <div className="trackball-spectrum" />
          <div className="trackball-grid" />
          <div className="trackball-ring" />
          <span className="trackball-marker red" style={vectorMarkerStyle(104)} />
          <span className="trackball-marker yellow" style={vectorMarkerStyle(167)} />
          <span className="trackball-marker green" style={vectorMarkerStyle(241)} />
          <span className="trackball-marker cyan" style={vectorMarkerStyle(284)} />
          <span className="trackball-marker blue" style={vectorMarkerStyle(347)} />
          <span className="trackball-marker magenta" style={vectorMarkerStyle(61)} />
        </div>

        <MasterFader
          value={normalizedBall.master}
          disabled={disabled}
          onChange={(nextMaster) =>
            onChange({
              ...normalizedBall,
              master: nextMaster,
            })
          }
        />
      </div>

      <div className="trackball-actions">
        <button type="button" className="ghost-button" onClick={onResetColor} disabled={disabled}>
          Reset
        </button>
        <button type="button" className="ghost-button" onClick={onResetMaster} disabled={disabled}>
          Master 0
        </button>
      </div>
    </section>
  );
}

function App() {
  const [ip, setIp] = useState("172.29.14.51");
  const [grade, setGrade] = useState(() => createDefaultGrade());
  const [appliedGrade, setAppliedGrade] = useState(() => createDefaultGrade());
  const [attached, setAttached] = useState(true);
  const [bypass, setBypass] = useState(false);
  const [connected, setConnected] = useState(false);
  const [stageInfo, setStageInfo] = useState({ enabled: false, dynamic: false, libraryEntry: 0 });
  const [targetStage, setTargetStage] = useState("lut3d_1");
  const [verification, setVerification] = useState({ matches: true, comparisons: null });
  const [transport, setTransport] = useState({
    status: "idle",
    checksum: null,
    lutBytes: 0,
    durationMs: 0,
    updatedAt: null,
    pendingWrites: 0,
  });
  const [writeState, setWriteState] = useState("idle");
  const [error, setError] = useState("");
  const [saveState, setSaveState] = useState("idle");
  const [showConfigPanel, setShowConfigPanel] = useState(false);
  const [showDiagnosticsPanel, setShowDiagnosticsPanel] = useState(false);

  const flushTimerRef = useRef(null);
  const inflightRef = useRef(false);
  const queuedGradeRef = useRef(null);
  const gradeRef = useRef(createDefaultGrade());
  const saveResetTimerRef = useRef(null);

  const summary = summarizeGrade(grade);
  const appliedSummary = summarizeGrade(appliedGrade);

  useEffect(() => {
    let cancelled = false;

    async function loadSession() {
      try {
        const response = await axios.get(`${API_BASE}/session`);

        if (cancelled) {
          return;
        }

        const nextGrade = normalizeGrade(response.data.grade);
        const nextAppliedGrade = normalizeGrade(response.data.appliedGrade || response.data.grade);
        gradeRef.current = nextGrade;
        setIp(response.data.ip || "172.29.14.51");
        setAttached(response.data.attached !== false);
        setGrade(nextGrade);
        setAppliedGrade(nextAppliedGrade);
        setBypass(Boolean(response.data.bypass));
        setConnected(Boolean(response.data.connected));
        setStageInfo(response.data.stage || { enabled: false, dynamic: false, libraryEntry: 0 });
        setTargetStage(response.data.targetStage || "lut3d_1");
        setVerification(response.data.verification || { matches: true, comparisons: null });
        setTransport(response.data.transport || {
          status: "idle",
          checksum: null,
          lutBytes: 0,
          durationMs: 0,
          updatedAt: null,
          pendingWrites: 0,
        });
        setError(response.data.error || "");
        setWriteState("idle");
      } catch {
        if (!cancelled) {
          setAttached(false);
          setConnected(false);
          setError("Unable to reach the local control server.");
        }
      }
    }

    loadSession();

    return () => {
      cancelled = true;
      if (flushTimerRef.current) {
        window.clearTimeout(flushTimerRef.current);
      }

      if (saveResetTimerRef.current) {
        window.clearTimeout(saveResetTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const previous = {
      htmlOverflow: document.documentElement.style.overflow,
      bodyOverflow: document.body.style.overflow,
      bodyTouchAction: document.body.style.touchAction,
      bodyOverscroll: document.body.style.overscrollBehavior,
    };

    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.body.style.touchAction = "manipulation";
    document.body.style.overscrollBehavior = "none";

    function preventViewportScroll(event) {
      if (event.target.closest(".trackball-surface, .master-fader, .saturation-slider")) {
        return;
      }

      event.preventDefault();
    }

    document.addEventListener("touchmove", preventViewportScroll, { passive: false });

    return () => {
      document.documentElement.style.overflow = previous.htmlOverflow;
      document.body.style.overflow = previous.bodyOverflow;
      document.body.style.touchAction = previous.bodyTouchAction;
      document.body.style.overscrollBehavior = previous.bodyOverscroll;
      document.removeEventListener("touchmove", preventViewportScroll);
    };
  }, []);

  async function flushGrade() {
    if (!attached || inflightRef.current || !queuedGradeRef.current) {
      return;
    }

    const nextGrade = queuedGradeRef.current;
    queuedGradeRef.current = null;
    inflightRef.current = true;
    setWriteState("syncing");

    try {
      const response = await axios.put(`${API_BASE}/grade`, { grade: nextGrade, targetStage });
      setAttached(response.data.attached !== false);
      setConnected(Boolean(response.data.connected));
      setStageInfo(response.data.stage || { enabled: true, dynamic: true, libraryEntry: 0 });
      setTargetStage(response.data.targetStage || targetStage);
      setAppliedGrade(normalizeGrade(response.data.appliedGrade || nextGrade));
      setVerification(response.data.verification || { matches: true, comparisons: null });
      setTransport(response.data.transport || {
        status: "live",
        checksum: null,
        lutBytes: 0,
        durationMs: 0,
        updatedAt: null,
        pendingWrites: 0,
      });
      setError("");
      setWriteState(
        response.data.verification?.matches === false
          ? "error"
          : queuedGradeRef.current
            ? "pending"
            : "synced",
      );
    } catch (requestError) {
      setAttached((current) => (requestError.response?.status === 409 ? false : current));
      setConnected(false);
      setWriteState("error");
      setError(requestError.response?.data?.error || "ColorBox rejected the grade update.");
    } finally {
      inflightRef.current = false;

      if (queuedGradeRef.current) {
        flushGrade();
      }
    }
  }

  function queueGrade(nextGrade) {
    if (!attached) {
      return;
    }

    queuedGradeRef.current = nextGrade;
    setWriteState("pending");

    if (flushTimerRef.current) {
      window.clearTimeout(flushTimerRef.current);
    }

    flushTimerRef.current = window.setTimeout(() => {
      flushGrade();
    }, 90);
  }

  function applyGrade(nextGrade) {
    const resolved = typeof nextGrade === "function" ? nextGrade(gradeRef.current) : nextGrade;
    const normalized = normalizeGrade(resolved);
    gradeRef.current = normalized;
    setGrade(normalized);
    queueGrade(normalized);
  }

  function updateTrackball(name, nextBall) {
    applyGrade((currentGrade) => ({
      ...currentGrade,
      [name]: normalizeBall(nextBall),
    }));
  }

  function resetTrackballColor(name) {
    applyGrade((currentGrade) => ({
      ...currentGrade,
      [name]: getDefaultBall(name),
    }));
  }

  function resetTrackballMaster(name) {
    applyGrade((currentGrade) => ({
      ...currentGrade,
      [name]: {
        ...currentGrade[name],
        master: getDefaultBall(name).master,
      },
    }));
  }

  async function connectToBox() {
    try {
      const response = await axios.post(`${API_BASE}/config`, { ip });
      const nextGrade = normalizeGrade(response.data.grade);
      const nextAppliedGrade = normalizeGrade(response.data.appliedGrade || response.data.grade);
      gradeRef.current = nextGrade;
      setAttached(response.data.attached !== false);
      setGrade(nextGrade);
      setAppliedGrade(nextAppliedGrade);
      setBypass(Boolean(response.data.bypass));
      setConnected(Boolean(response.data.connected));
      setStageInfo(response.data.stage || { enabled: false, dynamic: false, libraryEntry: 0 });
      setTargetStage(response.data.targetStage || "lut3d_1");
      setVerification(response.data.verification || { matches: true, comparisons: null });
      setTransport(response.data.transport || {
        status: "idle",
        checksum: null,
        lutBytes: 0,
        durationMs: 0,
        updatedAt: null,
        pendingWrites: 0,
      });
      setError(response.data.error || "");
      setWriteState("idle");
      setShowConfigPanel(false);
    } catch (requestError) {
      setAttached(false);
      setConnected(false);
      setError(requestError.response?.data?.error || "Unable to connect to the ColorBox.");
    }
  }

  async function disconnectFromBox() {
    try {
      if (flushTimerRef.current) {
        window.clearTimeout(flushTimerRef.current);
      }

      queuedGradeRef.current = null;
      const response = await axios.post(`${API_BASE}/disconnect`);
      const nextGrade = normalizeGrade(response.data.grade);
      const nextAppliedGrade = normalizeGrade(response.data.appliedGrade || response.data.grade);
      gradeRef.current = nextGrade;
      setAttached(false);
      setConnected(false);
      setGrade(nextGrade);
      setAppliedGrade(nextAppliedGrade);
      setBypass(Boolean(response.data.bypass));
      setStageInfo(response.data.stage || { enabled: false, dynamic: false, libraryEntry: 0 });
      setTargetStage(response.data.targetStage || "lut3d_1");
      setVerification(response.data.verification || { matches: true, comparisons: null });
      setTransport(response.data.transport || {
        status: "idle",
        checksum: null,
        lutBytes: 0,
        durationMs: 0,
        updatedAt: null,
        pendingWrites: 0,
      });
      setWriteState("idle");
      setError("");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Unable to disconnect from the ColorBox safely.");
    }
  }

  async function toggleBypass() {
    if (!attached) {
      return;
    }

    try {
      const response = await axios.put(`${API_BASE}/bypass`, { bypass: !bypass });
      setBypass(Boolean(response.data.bypass));
      setConnected(Boolean(response.data.connected));
      setError("");
    } catch (requestError) {
      setConnected(false);
      setError(requestError.response?.data?.error || "Unable to change bypass state.");
    }
  }

  async function saveLook() {
    if (!attached) {
      return;
    }

    const confirmed = window.confirm(
      "Save the current dynamic LUT to ColorBox flash storage? Use this sparingly to avoid unnecessary flash writes.",
    );

    if (!confirmed) {
      return;
    }

    try {
      setSaveState("saving");
      await axios.post(`${API_BASE}/save`);
      setSaveState("saved");
      setError("");
      saveResetTimerRef.current = window.setTimeout(() => {
        setSaveState("idle");
      }, 2500);
    } catch (requestError) {
      setSaveState("error");
      setError(requestError.response?.data?.error || "Unable to save the current dynamic LUT.");
    }
  }

  function resetAll() {
    if (!attached) {
      return;
    }

    applyGrade(createDefaultGrade());
  }

  const writeLabel = attached
    ? {
        idle: "Ready",
        pending: "Queued",
        syncing: "Updating",
        synced: "Live",
        error: verification.matches ? "Write Error" : "Verify Mismatch",
      }[writeState]
    : "Detached";

  const saveLabel = {
    idle: "Save LUT",
    saving: "Saving...",
    saved: "Saved",
    error: "Retry Save",
  }[saveState];

  const connectionLabel = attached ? (connected ? "Connected" : "Offline") : "Disconnected";

  return (
    <div className="app-shell">
      <header className="topbar compact-topbar">
        <div className="title-cluster">
          <p className="eyebrow">ColorBox</p>
          <h1>Primaries</h1>
        </div>
        <div className="topbar-utility">
          <div className="status-row compact-status-row">
            <span className={`status-pill ${attached ? (connected ? "online" : "offline") : "neutral"}`}>
              {connectionLabel}
            </span>
            <span className="status-pill neutral">{writeLabel}</span>
            <span className="status-pill neutral">
              {bypass ? "Bypass" : "Live"}
            </span>
          </div>
          <div className="utility-actions">
            <button
              type="button"
              className="secondary-button slim-button"
              onClick={() => setShowConfigPanel((current) => !current)}
            >
              {showConfigPanel ? "Hide Connect" : "Connect"}
            </button>
            <button
              type="button"
              className="secondary-button slim-button"
              onClick={disconnectFromBox}
              disabled={!attached}
            >
              Disconnect
            </button>
            <button
              type="button"
              className="secondary-button slim-button"
              onClick={toggleBypass}
              disabled={!attached}
            >
              {bypass ? "Show Grade" : "Bypass"}
            </button>
            <button type="button" className="secondary-button slim-button" onClick={resetAll} disabled={!attached}>
              Reset
            </button>
            <button
              type="button"
              className="secondary-button slim-button"
              onClick={() => setShowDiagnosticsPanel((current) => !current)}
            >
              {showDiagnosticsPanel ? "Hide Data" : "Data"}
            </button>
            <button
              type="button"
              className="primary-button slim-button save-button"
              onClick={saveLook}
              disabled={saveState === "saving" || !attached}
            >
              {saveLabel}
            </button>
          </div>
        </div>
      </header>

      {showConfigPanel ? (
        <section className="control-bar compact-control-bar">
          <label className="ip-field compact-ip-field">
            <span>ColorBox IP</span>
            <input value={ip} onChange={(event) => setIp(event.target.value)} />
          </label>
          <div className="bar-actions compact-bar-actions">
            <button type="button" className="primary-button slim-button" onClick={connectToBox}>
              {attached ? "Apply Connection" : "Reconnect"}
            </button>
            <button
              type="button"
              className="secondary-button slim-button"
              onClick={disconnectFromBox}
              disabled={!attached}
            >
              Disconnect
            </button>
            <div className="compact-session-meta">
              <span>{attached ? "Attached" : "Detached"}</span>
              <span>{targetStage}</span>
              <span>{stageInfo.dynamic ? "Dynamic" : "Static"}</span>
              <span>{transport.durationMs ? `${transport.durationMs} ms` : "No Write Yet"}</span>
            </div>
          </div>
        </section>
      ) : null}

      <main className="workspace">
        <section className="grade-column">
          <div className="panel-card compact-saturation-card">
            <div className="compact-saturation-title">
              <p className="eyebrow">Proc Amp</p>
              <h2>Saturation</h2>
            </div>
            <div className="compact-saturation-slider-wrap">
              <input
                className="saturation-slider compact-saturation-slider"
                type="range"
                min="0"
                max="150"
                step="1"
                value={Math.round(grade.saturation * 100)}
                disabled={!attached}
                onChange={(event) =>
                  applyGrade({
                    ...gradeRef.current,
                    saturation: Number((Number(event.target.value) / 100).toFixed(3)),
                  })
                }
              />
            </div>
            <div className="compact-saturation-meta">
              <strong>{formatPercent(grade.saturation)}</strong>
              <button
                type="button"
                className="ghost-button slim-button"
                disabled={!attached}
                onClick={() =>
                  applyGrade({
                    ...gradeRef.current,
                    saturation: createDefaultGrade().saturation,
                  })
                }
              >
                Reset
              </button>
            </div>
          </div>

          <section className="trackball-grid-layout">
            <Trackball
              label="Lift"
              ball={grade.lift}
              summary={summary.lift}
              disabled={!attached}
              onChange={(nextBall) => updateTrackball("lift", nextBall)}
              onResetColor={() => resetTrackballColor("lift")}
              onResetMaster={() => resetTrackballMaster("lift")}
            />
            <Trackball
              label="Gamma"
              ball={grade.gamma}
              summary={summary.gamma}
              disabled={!attached}
              onChange={(nextBall) => updateTrackball("gamma", nextBall)}
              onResetColor={() => resetTrackballColor("gamma")}
              onResetMaster={() => resetTrackballMaster("gamma")}
            />
            <Trackball
              label="Gain"
              ball={grade.gain}
              summary={summary.gain}
              disabled={!attached}
              onChange={(nextBall) => updateTrackball("gain", nextBall)}
              onResetColor={() => resetTrackballColor("gain")}
              onResetMaster={() => resetTrackballMaster("gain")}
            />
          </section>
        </section>

        {showDiagnosticsPanel ? (
          <section className="inspector-panel diagnostics-drawer">
            <div className="panel-card telemetry-card">
              <p className="eyebrow">Session</p>
              <div className="telemetry-grid">
                <div>
                  <span>Target Stage</span>
                  <strong>{targetStage}</strong>
                </div>
                <div>
                  <span>Dynamic Stage</span>
                  <strong>{stageInfo.dynamic ? "Enabled" : "Unknown"}</strong>
                </div>
                <div>
                  <span>LUT Stage</span>
                  <strong>{stageInfo.enabled ? "Active" : "Inactive"}</strong>
                </div>
                <div>
                  <span>Library Entry</span>
                  <strong>{stageInfo.libraryEntry}</strong>
                </div>
                <div>
                  <span>Lift Master</span>
                  <strong>{grade.lift.master.toFixed(2)}</strong>
                </div>
                <div>
                  <span>Gamma Master</span>
                  <strong>{grade.gamma.master.toFixed(2)}</strong>
                </div>
                <div>
                  <span>Gain Master</span>
                  <strong>{grade.gain.master.toFixed(2)}</strong>
                </div>
                <div>
                  <span>Saturation</span>
                  <strong>{summary.saturation.toFixed(3)}</strong>
                </div>
                <div>
                  <span>Transport</span>
                  <strong>{transport.status}</strong>
                </div>
                <div>
                  <span>Queue Depth</span>
                  <strong>{transport.pendingWrites ?? 0}</strong>
                </div>
                <div>
                  <span>LUT Bytes</span>
                  <strong>{transport.lutBytes || 0}</strong>
                </div>
                <div>
                  <span>Send Time</span>
                  <strong>{transport.durationMs ? `${transport.durationMs} ms` : "n/a"}</strong>
                </div>
                <div>
                  <span>LUT Checksum</span>
                  <strong>{transport.checksum || "n/a"}</strong>
                </div>
                <div>
                  <span>Last Write</span>
                  <strong>{transport.updatedAt ? new Date(transport.updatedAt).toLocaleTimeString() : "n/a"}</strong>
                </div>
              </div>
            </div>

            <div className="panel-card telemetry-card">
              <div className="section-header">
                <div>
                  <p className="eyebrow">Readback</p>
                  <h2>{verification.matches ? "Applied" : "Mismatch"}</h2>
                </div>
                <span className={`status-pill ${verification.matches ? "online" : "offline"}`}>
                  {verification.matches ? "Requested = Applied" : "Requested != Applied"}
                </span>
              </div>
              <div className="telemetry-grid">
                <div>
                  <span>Requested Lift</span>
                  <strong>
                    {summary.lift.red.toFixed(2)} / {summary.lift.green.toFixed(2)} / {summary.lift.blue.toFixed(2)}
                  </strong>
                </div>
                <div>
                  <span>Applied Lift</span>
                  <strong>
                    {appliedSummary.lift.red.toFixed(2)} / {appliedSummary.lift.green.toFixed(2)} / {appliedSummary.lift.blue.toFixed(2)}
                  </strong>
                </div>
                <div>
                  <span>Requested Gamma</span>
                  <strong>
                    {summary.gamma.red.toFixed(2)} / {summary.gamma.green.toFixed(2)} / {summary.gamma.blue.toFixed(2)}
                  </strong>
                </div>
                <div>
                  <span>Applied Gamma</span>
                  <strong>
                    {appliedSummary.gamma.red.toFixed(2)} / {appliedSummary.gamma.green.toFixed(2)} / {appliedSummary.gamma.blue.toFixed(2)}
                  </strong>
                </div>
                <div>
                  <span>Requested Gain</span>
                  <strong>
                    {summary.gain.red.toFixed(2)} / {summary.gain.green.toFixed(2)} / {summary.gain.blue.toFixed(2)}
                  </strong>
                </div>
                <div>
                  <span>Applied Gain</span>
                  <strong>
                    {appliedSummary.gain.red.toFixed(2)} / {appliedSummary.gain.green.toFixed(2)} / {appliedSummary.gain.blue.toFixed(2)}
                  </strong>
                </div>
                <div>
                  <span>Requested Sat</span>
                  <strong>{summary.saturation.toFixed(3)}</strong>
                </div>
                <div>
                  <span>Applied Sat</span>
                  <strong>{appliedSummary.saturation.toFixed(3)}</strong>
                </div>
              </div>
            </div>
          </section>
        ) : null}
      </main>

      {error ? <div className="error-banner">{error}</div> : null}
      {!verification.matches ? (
        <div className="error-banner">
          ColorBox accepted the write but read back a different grade. This usually means the device is clamping,
          normalizing, or using a different active grading path than expected.
        </div>
      ) : null}
    </div>
  );
}

export default App;
