"use strict";
/* =====================================================================
   ANIMATION SOUNDS (art/sons): pedaling, freewheel, birds, car. Four independent volumes + a mute button.
   - Pedaling: loop of 12 crank turns (85 rpm reference); the playback rate follows the cadence (bounded).
   - Freewheel: deceleration recording (clicks from 40 ms to 93 ms). It is played following the real speed: the position
     in the file is the one where the click rate matches the speed, and the playback rate corrects it continuously.
   - Birds: occasional, at the start of the drawn flock. Car: occasional; the file already contains the stereo movement.
   The decision logic (pure functions) is separated from Web Audio so it can be tested without a browser.
   ===================================================================== */
(function (scope) {

const FILES = { pedaling: "pedalage-85-rpm-alpha.wav", freewheel: "roue-libre-deceleration-alpha.wav", birds: "oiseaux-ambiance.wav", car: "voiture-spider-passage-droite-gauche.wav" };
// Leveling gain (the "alpha" files are quieter than the others; the freewheel peaks at -3 dBFS: no more than +1.6 dB); the user slider applies on top.
const LEVEL = { pedaling: 4, freewheel: 1.2, birds: 1, car: 1, games: 0.8 };
const NAMES = ["pedaling", "freewheel", "birds", "car"];
const NAMES_BUS = [...NAMES, "games"];                    // "games": small synthesized sound effects (no file)

// Pedaling: 12 turns at 85 rpm = 8.4706 s; we loop between 0.25 s and 8.72 s (outside the fades of the file).
const PEDALING = { begin: 0.25, turns: 12, cadenceRef: 85 };
PEDALING.end = PEDALING.begin + PEDALING.turns * 60 / PEDALING.cadenceRef;

// Freewheel: click period (ms) measured at the start of each second of the 10 s file; the file speed is inversely related to it.
const PERIOD_MS = [39.9, 42.5, 45.2, 49.6, 53.4, 58.2, 64.2, 71.5, 81.0, 93.4, 100];
const SPEED_BEGIN_KMH = 25;               // assumed speed at the start of the file (to adjust by ear)
const FREEWHEEL = { beginLoop: 6, endLoop: 9.5, duration: 10 };

function periodAt(t) {
  const c = Math.max(0, Math.min(PERIOD_MS.length - 1.0001, t)), i = Math.floor(c), f = c - i;
  return PERIOD_MS[i] * (1 - f) + PERIOD_MS[i + 1] * f;
}
// Speed (km/h) represented by the file at time t.
const speedFile = (t) => SPEED_BEGIN_KMH * PERIOD_MS[0] / periodAt(t);
// Time in the file where the represented speed equals v (bounded to the file).
function positionForSpeed(v) {
  if (v >= speedFile(0)) return 0;
  if (v <= speedFile(FREEWHEEL.endLoop)) return FREEWHEEL.endLoop - 1.5;
  let a = 0, b = FREEWHEEL.endLoop;
  for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (speedFile(m) > v) a = m; else b = m; }
  return (a + b) / 2;
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// What should be heard? mode: "silence" | "pedaling" | "freewheel", with a little hysteresis on the cadence.
function decide(previous, cadence, speedKmh) {
  if (!(speedKmh >= 1.5)) return "silence";
  if (cadence >= 20 || (previous === "pedaling" && cadence >= 8)) return "pedaling";
  return "freewheel";
}
const ratePedaling = (cadence) => clamp(cadence / PEDALING.cadenceRef, 0.7, 1.4);
const gainSpeed = (v) => clamp(v / 15, 0.35, 1);          // softer at low speed
// Playback rate of the freewheel at position t of the file to follow the real speed v.
const rateFreewheel = (v, t) => clamp(v / speedFile(t), 0.5, 2);

function create(opts) {
  const base = opts.base, memo = opts.memo || { read: (c, d) => d, write() {} }, log = opts.log || (() => {});
  const volume = {}; for (const n of NAMES_BUS) volume[n] = clamp(Number(memo.read("volume-" + n, "0.7")), 0, 1);
  let mute = memo.read("mute", "0") === "1";
  let general = clamp(Number(memo.read("volume-general", "1")), 0, 1);        // general volume: on all the sounds of the application (not on the video nor on the rest of the computer)
  let ctx = null, master = null, buffers = {}, loading = null, failure = false;
  const bus = {}, layers = {};                        // bus[n]: user volume; layers: automatic gain pedaling / freewheel
  const st = { mode: "silence", pedaling: null, rl: null, pos: 0, rate: 1 };

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = mute ? 0 : general; master.connect(ctx.destination);
    for (const n of NAMES_BUS) { bus[n] = ctx.createGain(); bus[n].gain.value = volume[n] * LEVEL[n]; bus[n].connect(master); }
    for (const n of ["pedaling", "freewheel"]) { layers[n] = ctx.createGain(); layers[n].gain.value = 0; layers[n].connect(bus[n]); }
  }
  async function load() {
    if (location.protocol === "file:") { failure = true; log("⚠ Sounds not loaded: Chrome refuses to read sound files from file://. Open the app through a local server (python3 -m http.server, then http://localhost:8000/code/micro-rider.html)."); return; }
    try {
      const batches = await Promise.all(NAMES.map(async (n) => { const r = await fetch(base + FILES[n]); if (!r.ok) throw new Error(FILES[n] + " : " + r.status); return ctx.decodeAudioData(await r.arrayBuffer()); }));
      NAMES.forEach((n, i) => { buffers[n] = batches[i]; });
      log("Sounds loaded.");
    } catch (e) {
      failure = true; log("⚠ Sounds not loaded: " + (e && e.message || e) + " — open the app through a local server (http://localhost…): Chrome refuses to read sound files from file://.");
    }
  }
  // To call during a user gesture (click, key): Chrome only allows sound afterwards.
  function enable() {
    if (!ctx) { try { build(); } catch (e) { failure = true; log("⚠ Web Audio unavailable: " + e.message); return; } loading = load(); }
    if (ctx.state === "suspended") ctx.resume();
  }
  function source(n, loop) { const s = ctx.createBufferSource(); s.buffer = buffers[n]; s.loop = !!loop; return s; }
  const ramp = (param, v, tau = 0.15) => param.setTargetAtTime(v, ctx.currentTime, tau);

  function startPedaling() {
    const s = source("pedaling", true); s.loopStart = PEDALING.begin; s.loopEnd = PEDALING.end; s.connect(layers.pedaling); s.start(0, PEDALING.begin); st.pedaling = s;
  }
  function startFreewheel(v) {
    const s = source("freewheel", true); s.loopStart = FREEWHEEL.beginLoop; s.loopEnd = FREEWHEEL.endLoop; s.connect(layers.freewheel);
    st.pos = positionForSpeed(v); s.start(0, st.pos); st.rl = s;
  }
  function stop(key, after) { const s = st[key]; if (!s) return; st[key] = null; try { s.stop(ctx.currentTime + after); } catch (e) { /* already stopped */ } }

  // Called on every frame: real cadence (rpm) and speed (km/h).
  function update(dt, v) {
    if (!ctx || !buffers.pedaling) return;
    const mode = decide(st.mode, v.cadence, v.speedKmh);
    if (mode !== st.mode) {
      if (st.mode === "pedaling") stop("pedaling", 0.6);            // the old source fades out, the new one starts
      if (st.mode === "freewheel") stop("rl", 0.6);
      if (mode === "pedaling") startPedaling();
      if (mode === "freewheel") startFreewheel(v.speedKmh);
      ramp(layers.pedaling.gain, mode === "pedaling" ? 1 : 0, 0.12); ramp(layers.freewheel.gain, mode === "freewheel" ? 1 : 0, 0.12);
      st.mode = mode;
    }
    if (mode === "pedaling" && st.pedaling) { st.rate = ratePedaling(v.cadence); st.pedaling.playbackRate.setTargetAtTime(st.rate, ctx.currentTime, 0.1); ramp(layers.pedaling.gain, gainSpeed(v.speedKmh), 0.15); }
    if (mode === "freewheel" && st.rl) {
      st.rate = rateFreewheel(v.speedKmh, st.pos); st.rl.playbackRate.setTargetAtTime(st.rate, ctx.currentTime, 0.1);
      st.pos += st.rate * dt; if (st.pos >= FREEWHEEL.endLoop) st.pos = FREEWHEEL.beginLoop + (st.pos - FREEWHEEL.endLoop);
      ramp(layers.freewheel.gain, gainSpeed(v.speedKmh), 0.15);
    }
  }
  // Occasional sounds: "birds" (final fade after 13 s, like the drawn flock) and "car".
  function play(name) {
    if (!ctx || !buffers[name]) return false;
    const s = source(name, false), g = ctx.createGain(); s.connect(g); g.connect(bus[name]);
    if (name === "birds") { g.gain.setValueAtTime(1, ctx.currentTime + 10); g.gain.linearRampToValueAtTime(0, ctx.currentTime + 13); s.start(); s.stop(ctx.currentTime + 13.1); }
    else { s.start(); st.car = s; s.onended = () => { if (st.car === s) st.car = null; }; }
    return true;
  }
  // The car stops when we stop pedaling (it stays frozen on screen): the sound freezes with it (playback rate 0).
  function pauseCar(pause) { if (st.car && ctx) st.car.playbackRate.setValueAtTime(pause ? 0 : 1, ctx.currentTime); }
  // ---- Mini-game sound effects: synthesized (oscillators and filtered noise), no file, so also under file:// ----
  let noise = null;
  const bufferNoise = () => { if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return noise; };
  function note(f0, t0, dur, type, v, f1) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + t0; o.type = type || "sine"; o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus.games); o.start(t); o.stop(t + dur + 0.02);
  }
  function breath(t0, dur, v, f0, f1, type) {
    const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime + t0; s.buffer = bufferNoise(); s.loop = true;
    fl.type = type || "lowpass"; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(bus.games); s.start(t); s.stop(t + dur + 0.02);
  }
  const arpeggio = (list, step, type, v) => list.forEach((f, i) => note(f, i * step, step * 1.6, type, v));
  const EFFECTS = {
    move: () => note(660, 0, 0.04, "triangle", 0.18),
    validate: () => { note(520, 0, 0.07, "square", 0.12); note(780, 0.07, 0.1, "square", 0.12); },
    start: () => arpeggio([392, 523, 659], 0.08, "triangle", 0.2),
    drop: () => note(520, 0, 0.16, "sine", 0.3, 170),
    keyBackground: () => { note(150, 0, 0.14, "sine", 0.45, 55); breath(0, 0.05, 0.2, 2500, 400); },
    shot: () => { breath(0, 0.28, 0.35, 5000, 300, "bandpass"); note(900, 0, 0.22, "sawtooth", 0.1, 180); },
    water: () => { breath(0, 0.38, 0.5, 2200, 220); note(300, 0.02, 0.15, "sine", 0.15, 120); },
    hit: () => { breath(0, 0.5, 0.7, 1800, 120); note(130, 0, 0.45, "sine", 0.6, 40); },
    sunk: () => { breath(0, 0.6, 0.7, 1800, 100); note(120, 0, 0.55, "sine", 0.6, 35); arpeggio([440, 370, 311, 262], 0.11, "triangle", 0.2); },
    win: () => arpeggio([523, 659, 784, 1047], 0.11, "square", 0.14),
    lost: () => arpeggio([392, 349, 311, 233], 0.17, "sawtooth", 0.11),
    tie: () => arpeggio([330, 330], 0.14, "triangle", 0.2),
    error: () => note(130, 0, 0.16, "square", 0.16),
    canceled: () => { note(500, 0, 0.07, "triangle", 0.18, 330); note(330, 0.07, 0.07, "triangle", 0.18, 500); },
    mix: () => [0, 0.06, 0.12, 0.2].forEach((t, i) => note(300 + i * 90, t, 0.05, "square", 0.1))
  };
  function effect(name) { if (!ctx || ctx.state !== "running" || !EFFECTS[name]) return false; try { EFFECTS[name](); return true; } catch (e) { return false; } }
  function setVolume(name, v) { volume[name] = clamp(v, 0, 1); memo.write("volume-" + name, String(volume[name])); if (ctx) ramp(bus[name].gain, volume[name] * LEVEL[name], 0.05); }
  function setMute(m, temporary) { mute = !!m; if (!temporary) memo.write("mute", mute ? "1" : "0");   // temporary: not remembered (video window)
    if (ctx) ramp(master.gain, mute ? 0 : general, 0.05); }
  function setGeneral(v) { general = clamp(v, 0, 1); memo.write("volume-general", String(general)); if (ctx) ramp(master.gain, mute ? 0 : general, 0.05); }

  return { enable, update, play, effect, effects: () => Object.keys(EFFECTS), pauseCar, setVolume, setMute, setGeneral, general: () => general, volume: (n) => volume[n], mute: () => mute,
           state: () => ({ ready: !!buffers.pedaling, failure, context: ctx ? ctx.state : null, mode: st.mode, rate: st.rate, pos: st.pos, volumes: Object.assign({}, volume), mute }),
           wait: () => loading };
}

scope.Sounds = { create, decide, ratePedaling, rateFreewheel, speedFile, positionForSpeed, periodAt, gainSpeed, PEDALING, FREEWHEEL, FILES };
if (typeof module !== "undefined") module.exports = scope.Sounds;
})(typeof window === "undefined" ? globalThis : window);
