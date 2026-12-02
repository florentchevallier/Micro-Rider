"use strict";
/* =====================================================================
   Micro-Rider CORE: physics, workouts, zones.
   No browser dependency: no screen, no Bluetooth. The display modes and
   Bluetooth read and fill these objects (see app.js).
   ===================================================================== */
(function (scope) {

// --- Physics: force balance (same as in the first prototype, validated).
// "inertia": mass used only to accelerate/decelerate. Forces (slope, rolling) keep the real mass,
// so steady-state speed matches reality but is reached much faster ("cartoon" physics).
const PHYS = { g: 9.81, crr: 0.005, cda: 0.32, rho: 1.2, efficiency: 0.975, inertia: 25 };

function stepPhysics(v, power, slopePct, mass, dt) {
  const tan = slopePct / 100;
  const cos = 1 / Math.sqrt(1 + tan * tan);
  const sin = tan * cos;
  const fDriving = PHYS.efficiency * power / Math.max(v, 1);   // max(v,1) avoids dividing by ~0 at the start
  const fResist = mass * PHYS.g * (sin + PHYS.crr * cos) + 0.5 * PHYS.rho * PHYS.cda * v * v;
  const a = (fDriving - fResist) / (PHYS.inertia || mass);
  return Math.max(0, v + a * dt);                                 // no going backwards
}

// The received power (1 value per second) is smoothed before entering the physics.
const SMOOTHING_S = 0.6;
// Brake and boost: only affect the virtual bike, never the trainer resistance.
// The brake slows down as long as it is held. The boost raises the displayed speed (and the scenery), not the distance
// recorded in the ride; it lasts 5 s, then a 10 s pause (temporary development value) prevents restarting it.
const BRAKE = { decel: 3.0 };                                       // m/s² on top of the physics
const BOOST = { factor: 0.2, duration: 5, pause: 10, vMini: 1 };      // +20 %; refused below 1 m/s
function createState() { return { d: 0, v: 0, t: 0, pSmooth: 0, mass: 80, bonusD: 0, levelBoost: 0, boostEnd: 0, boostReady: 0 }; }
function triggerBoost(state) {
  if (state.t < state.boostReady || state.v < BOOST.vMini) return false;
  state.boostEnd = state.t + BOOST.duration; state.boostReady = state.boostEnd + BOOST.pause;
  return true;
}
function stateBoost(state) {
  return { active: state.t < state.boostEnd, remaining: Math.max(0, state.boostEnd - state.t), ready: state.t >= state.boostReady, wait: Math.max(0, state.boostReady - state.t), level: state.levelBoost };
}
const speedVirtual = (state) => state.v * (1 + BOOST.factor * state.levelBoost);
// When not pedaling, the virtual bike stops quickly, except on a real descent: the trainer has no
// spinning wheel anymore, and a bike that "rolls by itself" at 16 km/h without pedaling is misleading.
// Threshold: it only keeps rolling if the slope is below −1 % (gears 7 and lower).
const STOP = { decel: 2.0, slopeWheelFree: -1 };                   // extra deceleration (m/s²)
function advance(state, power, slopePct, dtTotal, pedaling = true, brake = false) {
  const step = 0.05;
  let remaining = dtTotal;
  while (remaining > 1e-9) {
    const h = Math.min(step, remaining);
    remaining -= h;
    state.pSmooth += (power - state.pSmooth) * (1 - Math.exp(-h / SMOOTHING_S));
    state.v = stepPhysics(state.v, state.pSmooth, slopePct, state.mass, h);
    if (!pedaling && slopePct >= STOP.slopeWheelFree) state.v = Math.max(0, state.v - STOP.decel * h);
    if (brake) state.v = Math.max(0, state.v - BRAKE.decel * h);
    state.levelBoost += ((state.t < state.boostEnd ? 1 : 0) - state.levelBoost) * (1 - Math.exp(-h / 0.25));    // smooth climb and descent
    state.bonusD += state.v * BOOST.factor * state.levelBoost * h;
    state.d += state.v * h;
    state.t += h;
  }
}

// --- Power zones (% of FTP, Coggan 6-zone scale).
const ZONE_COLORS = ["", "#858b9d", "#2bbbea", "#4bcd75", "#ffdc43", "#ff933b", "#fc585b"];   // zone 1 to 6 (index 0 unused), shared by the stroll strip and the video window
const ZONES_MAX = [55, 75, 90, 105, 120];          // upper limits of zones 1 to 5; zone 6 is above
function zoneOf(w, ftp) {
  const pct = Math.round(w / ftp * 10000) / 100;     // rounding: 137.5 / 250 must give exactly 55 %
  for (let i = 0; i < ZONES_MAX.length; i++) if (pct <= ZONES_MAX[i]) return i + 1;
  return 6;
}

// --- Virtual gears (1 to 24): the Hub has a single sprocket, so the simulated slope is varied.
// Gear 10 (default) gives 0 %. Above it, 0.8 % per step (gear 24: +11.2 %);
// below it, 0.5 % per step (gear 1: −4.5 %). Both steps are tuned here, by feel.
const GEARS = { min: 1, max: 24, default: 10, stepUp: 0.8, stepDown: 0.5 };
function slopeOfGear(g) {
  const r = Math.min(GEARS.max, Math.max(GEARS.min, Math.round(g)));
  const d = r - GEARS.default;
  return Math.round((d >= 0 ? d * GEARS.stepUp : d * GEARS.stepDown) * 100) / 100;
}

// --- Workouts.
// Definition (JSON): { name, ftp, steps: [ step, ... ] }
// Step: { s: duration in seconds, and ONE of these power shapes:
//   w | pct            constant stage (watts, or % of FTP)
//   w0,w1 | pct0,pct1  linear ramp from the start to the end of the step
//   free: true         no target: free resistance }
function buildWorkout(def, ftpDefault) {
  // Workout JSON written before the English rename (r34): "etapes" / "nom" / step "libre" are still accepted.
  if (def && !def.steps && Array.isArray(def.etapes)) {
    def = Object.assign({}, def, { steps: def.etapes.map((e) => (e && e.libre ? Object.assign({}, e, { free: true }) : e)) });
    if (def.name === undefined && def.nom !== undefined) def.name = def.nom;
  }
  if (!def || !Array.isArray(def.steps) || !def.steps.length) throw new Error("empty or unreadable workout");
  const ftp = Number(ftpDefault || def.ftp || 250);
  if (!(ftp > 0)) throw new Error("Invalid FTP");
  const steps = []; let t0 = 0;
  def.steps.forEach((e, i) => {
    const s = Number(e.s);
    if (!(s > 0) || !isFinite(s)) throw new Error("step " + (i + 1) + ": invalid duration");
    const conv = (w, pct) => w !== undefined ? Number(w) : pct !== undefined ? Number(pct) / 100 * ftp : undefined;
    let w0, w1, free = false;
    if (e.free) free = true;
    else if (e.w0 !== undefined || e.pct0 !== undefined) { w0 = conv(e.w0, e.pct0); w1 = conv(e.w1, e.pct1); }
    else { w0 = w1 = conv(e.w, e.pct); }
    if (!free && !(w0 >= 0 && w1 >= 0 && isFinite(w0) && isFinite(w1))) throw new Error("step " + (i + 1) + ": missing or invalid power");
    steps.push({ index: i, t0, dur: s, w0, w1, free });
    t0 += s;
  });
  return { name: def.name || "Workout", ftp, steps, duration: t0,
           wMax: Math.max(...steps.filter((e) => !e.free).map((e) => Math.max(e.w0, e.w1)), 0) };
}
// Target at workout time t (seconds), or null if the workout is over.
function targetA(workout, t) {
  if (!workout || t < 0 || t >= workout.duration) return null;
  for (const e of workout.steps) {
    if (t < e.t0 + e.dur) {
      if (e.free) return { index: e.index, w: null, free: true, zone: 0, remaining: e.t0 + e.dur - t };
      const w = e.w0 + (e.w1 - e.w0) * (t - e.t0) / e.dur;
      return { index: e.index, w, free: false, zone: zoneOf(w, workout.ftp), remaining: e.t0 + e.dur - t };
    }
  }
  return null;
}

// --- The workout player: the workout clock and its state.
// States: "none" (no workout loaded), "ready", "running", "pause", "finished".
function createPlayer() {
  return {
    workout: null, full: null, t: 0, state: "none",     // full: the workout as loaded (workout may be shortened by next())
    load(workout) { this.workout = this.full = workout; this.t = 0; this.state = workout ? "ready" : "none"; },
    start() { if (this.workout && (this.state === "ready" || this.state === "finished")) { this.workout = this.full; this.t = 0; this.state = "running"; } },
    pause() { if (this.state === "running") this.state = "pause"; },
    resume() { if (this.state === "pause") this.state = "running"; },
    stop() { if (this.workout) { this.workout = this.full; this.t = 0; this.state = "ready"; } },
    // Skip the rest of the current block (running or paused; a pause stays a pause): the clock does not move, the block
    // ends now (cut to the time already done) and the next one starts at once; the following blocks come earlier and the
    // workout is shorter by the time skipped. From the last block: the workout is finished now.
    // Only for this run: Stop and Start / Restart give back the whole workout (full).
    next() {
      if (this.state !== "running" && this.state !== "pause") return;
      const w = this.workout, t = this.t, i = w.steps.findIndex((e) => t >= e.t0 && t < e.t0 + e.dur);
      if (i < 0) return;
      const e = w.steps[i], done = t - e.t0, skipped = e.dur - done, steps = w.steps.slice(0, i);
      if (done > 1e-6) steps.push(Object.assign({}, e, { dur: done, w1: e.free ? e.w1 : e.w0 + (e.w1 - e.w0) * done / e.dur }));   // a ramp stops at the power reached
      for (const s of w.steps.slice(i + 1)) steps.push(Object.assign({}, s, { t0: s.t0 - skipped }));
      this.workout = Object.assign({}, w, { steps, duration: w.duration - skipped });   // wMax unchanged: the graph keeps its scale
      if (i === w.steps.length - 1) { this.t = this.workout.duration; this.state = "finished"; }
    },
    advance(dt) {
      if (this.state !== "running") return;
      this.t += dt;
      if (this.t >= this.workout.duration) { this.t = this.workout.duration; this.state = "finished"; }
    },
    target() { return this.state === "running" ? targetA(this.workout, this.t) : null; },
    // What is asked of the trainer: target power (ERG) during the workout, free resistance otherwise.
    setpoint(slopePct = 0) {
      const c = this.target();
      return c && !c.free ? { mode: "erg", w: Math.round(c.w), index: c.index } : { mode: "free", slope: slopePct };
    }
  };
}


// Non-linear time scale of the workout graph: the last minute and the next 10 minutes are magnified,
// the rest (far start, far end) is compressed. Continuous: the cursor slides without jumps. Short workouts: linear.
// Returns { x(t) -> 0..1, bounds: [tA, tB] } (tA = start of the past minute, tB = end of the next 10 minutes).
const SCALE = { past: 60, future: 600, minLinear: 780, pFar: 0.10, pZoom: 0.70, pEnd: 0.20 };   // pZoom: width share of the zoomed area (past minute + next 10 minutes), ONE scale for both
// opts (optional): { part, anim }
//   part: share of the width taken by the zoomed area (last minute + next 10 minutes), 0 to 0.9; without `part`, original weights (70 %)
//   anim: 0 = linear scale (workout seen "normally"), 1 = zoomed scale; in between, a progressive blend (zoom at start)
function scaleTime(duration, t, opts) {
  const E = SCALE, lin = { x: (u) => Math.max(0, Math.min(1, u / duration)), bounds: null };
  const anim = opts && opts.anim !== undefined ? Math.max(0, Math.min(1, opts.anim)) : 1;
  if (!(duration > E.minLinear) || anim <= 0 || (opts && opts.part !== undefined && !(opts.part > 0))) return lin;
  let pFar = E.pFar, pZoom = E.pZoom, pEnd = E.pEnd;
  if (opts && opts.part !== undefined) {
    const part = Math.max(0, Math.min(0.9, opts.part)), remaining = 1 - part;
    pZoom = part; pFar = remaining / 3; pEnd = remaining * 2 / 3;   // the rest: 1/3 before, 2/3 after
  }
  t = Math.max(0, Math.min(duration, t));
  const tA = Math.max(0, t - E.past), tB = Math.min(duration, t + E.future);
  const seg = [
    { a: 0, b: tA, w: pFar * Math.min(1, tA / 180) },
    { a: tA, b: t, w: pZoom * (t - tA) / (E.past + E.future) },       // same width per second before and after the cursor:
    { a: t, b: tB, w: pZoom * (tB - t) / (E.past + E.future) },      // a block being ridden is never stretched on one side and squeezed on the other
    { a: tB, b: duration, w: pEnd * Math.min(1, (duration - tB) / 180) }
  ].filter((q) => q.b > q.a && q.w > 0);
  const sum = seg.reduce((n, q) => n + q.w, 0); let cum = 0;
  for (const q of seg) q.w = (1 - anim) * (q.b - q.a) / duration + anim * q.w / sum;       // linear ↔ zoomed blend (sum = 1)
  for (const q of seg) { q.x0 = cum; cum += q.w; q.x1 = cum; }
  return { x(u) {
    u = Math.max(0, Math.min(duration, u));
    for (const q of seg) if (u <= q.b) return q.x0 + (q.x1 - q.x0) * (u - q.a) / (q.b - q.a);
    return 1;
  }, bounds: anim < 0.02 ? null : [tA, tB] };
}
scope.Core = { scaleTime, BRAKE, BOOST, triggerBoost, stateBoost, speedVirtual, STOP, GEARS, slopeOfGear, PHYS, stepPhysics, SMOOTHING_S, createState, advance, ZONES_MAX, ZONE_COLORS, zoneOf, buildWorkout, targetA, createPlayer };
if (typeof module !== "undefined") module.exports = scope.Core;
})(typeof window === "undefined" ? globalThis : window);
