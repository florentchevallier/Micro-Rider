"use strict";
/* =====================================================================
   VIDEO MODE: a small always-on-top window (Document Picture-in-Picture) that keeps the training
   data visible above another tab or window, for example while watching a video.
     A: target power, zone and remaining time of the current block
     B: live power, speed, cadence and heart rate
     C: the whole workout (zone-colored blocks) with a cursor; the 🔍 button applies the same non-linear
        zoom as the main workout graph (Core.scaleTime)
   Top right of the window: 🔊/🔇 mute and 🔍 zoom.
   Opening the window mutes the sounds (temporarily: nothing is remembered); closing it restores them,
   unless the mute was changed by hand in the meantime.
   The page keeps owning Bluetooth and the workout: update(S) is called by its worker-paced tick.
   Needs a desktop browser with Document Picture-in-Picture (Chrome, Edge).
   ===================================================================== */
(function (scope) {

let ctx = null;                       // services given by the page (see init)
let pip = null, F = null;             // window and its elements
let zoomOn = false, zoomAnim = 0, lastUpdate = 0;
let mutedByVideo = false;

const CSS = `
  *{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;background:#081326;color:#e8f3ff;font:14px system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden}
  main{height:100%;padding:8px 10px;display:grid;grid-template-rows:92px minmax(0,1fr);gap:7px}
  .top{min-width:0;display:grid;grid-template-columns:minmax(190px,.8fr) minmax(0,2fr) 38px;gap:8px}
  .current,.rider,.plan{min-width:0;border:1px solid #2f4663;border-radius:8px;background:#10243e}
  .current{padding:7px 10px;display:grid;grid-template-rows:16px 1fr;gap:4px}
  .section-title,.plan-title{font-size:10px;color:#9db4d0;font-weight:700;letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
  .current-heading{display:flex;justify-content:space-between;gap:8px}
  .state{font-size:10px;color:#63e5de}
  .block-info{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:12px;min-width:0}
  .goal{font-size:27px;font-weight:750;line-height:1;color:#ffdd62;white-space:nowrap}
  .block-details{display:flex;flex-direction:column;gap:3px;min-width:0}
  .zone,.remaining{font-size:12px;font-weight:700;white-space:nowrap}
  .zone{color:#63e5de}.remaining{color:#e8f3ff}
  .rider{padding:7px 8px;display:grid;grid-template-rows:16px 1fr;gap:4px}
  .metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;min-height:0}
  .metric{min-width:0;padding:4px 7px;border:1px solid #2f4663;border-radius:6px;background:#0c1c34;display:flex;flex-direction:column;justify-content:center}
  .label{color:#9db4d0;font-size:9px;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap}
  .value{font-size:22px;font-weight:700;line-height:1.15;color:#63e5de}
  .unit{font-size:9px;color:#9db4d0;margin-left:3px}
  .tools{display:grid;grid-template-rows:1fr 1fr;gap:6px}
  .tool{border:1px solid #2f4663;border-radius:8px;background:#10243e;color:#e8f3ff;font-size:17px;cursor:pointer;padding:0}
  .tool:hover{background:#17335a}.tool[aria-pressed="true"]{background:#1d4a7a;border-color:#63e5de}
  .plan{padding:5px 8px;display:grid;grid-template-rows:14px minmax(0,1fr);gap:3px}
  .plan-heading{display:flex;align-items:center;gap:8px;min-width:0}
  .plan-name{min-width:0;flex:1;color:#e8f3ff;font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .plan-duration{font-size:10px;color:#9db4d0;white-space:nowrap}
  canvas{width:100%;height:100%;display:block}
`;

function isOpen() { return !!(pip && !pip.closed && F); }

function refreshTools() {
  if (!F) return;
  const muted = ctx.sounds.mute();
  F.mute.textContent = muted ? "🔇" : "🔊"; F.mute.setAttribute("aria-pressed", String(muted));
  F.mute.title = muted ? "Sound is off: click to turn it on" : "Sound is on: click to turn it off";
  F.zoom.setAttribute("aria-pressed", String(zoomOn));
  F.zoom.title = zoomOn ? "Workout zoom is on: click to see the whole workout" : "Workout zoom is off: click to magnify the next minutes";
}

function update(S) {
  if (!isOpen()) return;
  const Core = ctx.Core, mmss = ctx.mmss, l = S.player, workout = l.workout;
  const block = workout && l.state !== "finished" ? Core.targetA(workout, l.state === "ready" ? 0 : l.t) : null;
  const goal = block && !block.free ? (S.target !== null ? S.target : Math.round(block.w)) : null;
  F.state.textContent = l.state === "running" ? "Riding" : l.state === "pause" ? "Paused" : l.state === "finished" ? "Finished" : l.state === "ready" ? "Ready" : "Free ride";
  F.goal.textContent = goal === null ? (block && block.free ? "FREE" : "—") : goal + " W";
  F.zone.textContent = goal === null ? (block && block.free ? "FREE STEP" : "NO ACTIVE BLOCK") : "ZONE " + Core.zoneOf(goal, workout.ftp);
  F.remaining.textContent = block ? mmss(block.remaining) + " LEFT" : l.state === "finished" ? "COMPLETE" : "";
  F.power.textContent = Math.round(S.power);
  F.speed.textContent = S.speedKmh.toFixed(1);
  F.cadence.textContent = Math.round(S.cadence);
  F.heart.textContent = Math.round(S.fc);
  F.planName.textContent = workout ? workout.name : "Choose a workout to see its full plan";
  F.planDuration.textContent = workout ? mmss(workout.duration) : "";
  // The zoom eases in and out (about 0.8 s), like the main graph.
  const now = performance.now(), dt = lastUpdate ? Math.min(0.5, (now - lastUpdate) / 1000) : 0; lastUpdate = now;
  const target = zoomOn ? 1 : 0;
  zoomAnim = target > zoomAnim ? Math.min(target, zoomAnim + dt / 0.8) : Math.max(target, zoomAnim - dt / 0.8);
  drawPlan(workout, l);
  refreshTools();
}

function drawPlan(workout, player) {
  const canvas = F.plan, g = canvas.getContext("2d"), rect = canvas.getBoundingClientRect();
  const ratio = pip.devicePixelRatio || 1, width = Math.max(1, Math.round(rect.width * ratio)), height = Math.max(1, Math.round(rect.height * ratio));
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, rect.width, rect.height);
  if (!workout) {
    g.fillStyle = "#9db4d0"; g.font = "12px system-ui"; g.textBaseline = "middle";
    g.fillText("Select a workout in Micro-Rider to display its full training plan.", 4, rect.height / 2);
    canvas.dataset.steps = "0";
    return;
  }
  canvas.dataset.steps = String(workout.steps.length);
  const Core = ctx.Core, mmss = ctx.mmss, colors = Core.ZONE_COLORS;
  const left = 2, right = Math.max(left + 1, rect.width - 2), top = 5, bottom = Math.max(top + 1, rect.height - 16);
  const scalePower = Math.max(1, workout.wMax * 1.08), y = (watts) => bottom - Math.max(0, Math.min(1, watts / scalePower)) * (bottom - top);
  // Same time scale as the main graph; with the zoom off (anim 0) it is linear.
  const tNow = player.state === "ready" || player.state === "none" ? 0 : player.t;
  const anim = zoomAnim * zoomAnim * (3 - 2 * zoomAnim);
  const ts = Core.scaleTime(workout.duration, tNow, { part: ctx.zoomPart(), anim });
  const X = (u) => left + ts.x(u) * (right - left);
  g.strokeStyle = "rgba(145,168,196,.16)"; g.lineWidth = 1;
  for (const fraction of [0.25, 0.5, 0.75]) { g.beginPath(); g.moveTo(left, bottom - (bottom - top) * fraction); g.lineTo(right, bottom - (bottom - top) * fraction); g.stroke(); }
  if (ts.cabinets) { g.fillStyle = "rgba(120,160,210,.09)"; g.fillRect(X(ts.cabinets[0]), top - 2, X(ts.cabinets[1]) - X(ts.cabinets[0]), bottom - top + 2); }
  for (const step of workout.steps) {
    const x0 = X(step.t0), x1 = X(step.t0 + step.dur);
    if (step.free) {
      g.fillStyle = "rgba(114,131,158,.18)"; g.fillRect(x0, bottom - 10, Math.max(1, x1 - x0), 10);
      g.strokeStyle = "#9db4d0"; g.setLineDash([3, 3]); g.strokeRect(x0 + 0.5, bottom - 9.5, Math.max(1, x1 - x0 - 1), 9); g.setLineDash([]);
      continue;
    }
    const zone = Core.zoneOf((step.w0 + step.w1) / 2, workout.ftp);
    // each step is cut at the bounds of the zoomed area, so that its slope follows the scale
    const cuts = [step.t0, ...(ts.cabinets ? ts.cabinets.filter((u) => u > step.t0 && u < step.t0 + step.dur) : []), step.t0 + step.dur];
    g.fillStyle = colors[zone];
    for (let k = 0; k < cuts.length - 1; k++) {
      const a = cuts[k], c = cuts[k + 1], xa = X(a), xc = X(c);
      const wa = step.w0 + (step.w1 - step.w0) * (a - step.t0) / step.dur, wc = step.w0 + (step.w1 - step.w0) * (c - step.t0) / step.dur;
      g.beginPath(); g.moveTo(xa, bottom); g.lineTo(xa, y(wa)); g.lineTo(xc, y(wc)); g.lineTo(xc, bottom); g.closePath(); g.fill();
    }
    // Label inside the block (white, dark outline), only when the block is wide and tall enough to hold it.
    const hMin = bottom - Math.max(y(step.w0), y(step.w1));
    if (x1 - x0 >= 18 && hMin >= 14) {
      g.font = "bold 10px system-ui"; g.textAlign = "center"; g.textBaseline = "middle";
      const lx = (x0 + x1) / 2, ly = bottom - hMin / 2;
      g.lineJoin = "round"; g.lineWidth = 3; g.strokeStyle = "rgba(8,19,38,.85)"; g.strokeText("Z" + zone, lx, ly);
      g.fillStyle = "#fff"; g.fillText("Z" + zone, lx, ly);
    }
  }
  g.strokeStyle = "#72839e"; g.fillStyle = "#9db4d0"; g.lineWidth = 1; g.font = "9px system-ui"; g.textBaseline = "top";
  const tickStep = workout.duration <= 360 ? 60 : workout.duration <= 3600 ? 300 : 600;
  const ticks = [0];
  for (let t = tickStep; t < workout.duration; t += tickStep) ticks.push(t);
  ticks.push(workout.duration);
  let lastLabelX = -1e9;
  for (const t of ticks) {
    const x = X(t);
    g.beginPath(); g.moveTo(x, bottom + 1); g.lineTo(x, bottom + 4); g.stroke();
    if (x - lastLabelX < 34 && t !== workout.duration && t !== 0) continue;      // zoomed scale: skip labels that would overlap
    g.textAlign = t === 0 ? "left" : t === workout.duration ? "right" : "center";
    g.fillText(mmss(t), x, bottom + 5); lastLabelX = x;
  }
  g.strokeStyle = "#fff"; g.lineWidth = 2;
  const cursor = X(tNow);
  g.beginPath(); g.moveTo(cursor, top); g.lineTo(cursor, bottom); g.stroke();
}

function build(w) {
  const doc = w.document;
  doc.title = "Micro-Rider · Training overlay";
  const style = doc.createElement("style"); style.textContent = CSS;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const main = el("main"), top = el("div", "top");
  const current = el("section", "current"), currentHeading = el("div", "current-heading");
  const state = el("span", "state"); currentHeading.append(el("span", "section-title", "A · CURRENT BLOCK"), state);
  const blockInfo = el("div", "block-info"), goal = el("strong", "goal"), blockDetails = el("div", "block-details");
  const zone = el("span", "zone"), remaining = el("span", "remaining"); blockDetails.append(zone, remaining);
  blockInfo.append(goal, blockDetails); current.append(currentHeading, blockInfo);
  const rider = el("section", "rider"), metrics = el("div", "metrics");
  const metric = (label, unit) => {
    const card = el("div", "metric"), line = el("div"), value = el("strong", "value");
    line.append(value, el("span", "unit", unit)); card.append(el("span", "label", label), line); metrics.append(card); return value;
  };
  const power = metric("Power", "W"), speed = metric("Speed", "km/h"), cadence = metric("Cadence", "rpm"), heart = metric("Heart rate", "bpm");
  rider.append(el("div", "section-title", "B · RIDER DATA"), metrics);
  const tools = el("div", "tools"), mute = el("button", "tool"), zoom = el("button", "tool", "🔍");
  mute.type = zoom.type = "button"; mute.id = "pipMute"; zoom.id = "pipZoom";
  tools.append(mute, zoom);
  top.append(current, rider, tools);
  const plan = el("section", "plan"), planHeading = el("div", "plan-heading");
  const planName = el("span", "plan-name"), planDuration = el("span", "plan-duration");
  planHeading.append(el("span", "section-title", "C · FULL WORKOUT"), planName, planDuration);
  const planCanvas = doc.createElement("canvas"); planCanvas.setAttribute("aria-label", "Full workout plan with power blocks colored by training zone");
  plan.append(planHeading, planCanvas);
  main.append(top, plan); doc.head.append(style); doc.body.replaceChildren(main);
  return { state, goal, zone, remaining, power, speed, cadence, heart, planName, planDuration, plan: planCanvas, mute, zoom };
}

function release(w) {
  if (pip !== w) return;
  pip = null; F = null; lastUpdate = 0;
  // Restore the sound, unless the mute was changed by hand meanwhile (the stored value then differs from the temporary one).
  if (mutedByVideo && ctx.sounds.mute() && ctx.memo.read("mute", "0") !== "1") ctx.sounds.setMute(false, true);
  mutedByVideo = false;
  ctx.refreshMute();
  ctx.button.setAttribute("aria-pressed", "false"); ctx.button.textContent = "📺 Video mode";
}

function init(services) {
  ctx = services;
  const b = ctx.button, api = window.documentPictureInPicture;
  if (!api || typeof api.requestWindow !== "function") {
    b.disabled = true;
    b.title = "Video mode requires a desktop browser with Document Picture-in-Picture (such as Chrome or Edge).";
    return;
  }
  zoomOn = ctx.memo.read("video-zoom", "0") === "1"; zoomAnim = zoomOn ? 1 : 0;
  b.addEventListener("click", async () => {
    if (isOpen()) { const w = pip; w.close(); release(w); return; }
    b.disabled = true;
    try {
      const w = await api.requestWindow({ width: 900, height: 230 });
      F = build(w); pip = w; lastUpdate = 0; zoomAnim = zoomOn ? 1 : 0;
      F.mute.addEventListener("click", () => { ctx.sounds.setMute(!ctx.sounds.mute(), true); refreshTools(); ctx.refreshMute(); });
      F.zoom.addEventListener("click", () => { zoomOn = !zoomOn; ctx.memo.write("video-zoom", zoomOn ? "1" : "0"); update(ctx.values()); });
      w.addEventListener("pagehide", () => release(w), { once: true });
      mutedByVideo = !ctx.sounds.mute();
      if (mutedByVideo) ctx.sounds.setMute(true, true);          // watching a video: the animation sounds are off
      ctx.refreshMute();
      b.setAttribute("aria-pressed", "true"); b.textContent = "📺 Video mode open";
      update(ctx.values());
      ctx.info("Training strip is floating above other windows; sounds are off while it is open. Open your video in another tab or window.");
      ctx.log("Video mode opened.");
    } catch (e) {
      ctx.info("⚠ Could not open video mode: " + e.message);
      ctx.log("⚠ video mode: " + e.message);
    } finally { b.disabled = false; }
  });
}

scope.VideoPip = { init, update, isOpen, close: () => { if (isOpen()) { const w = pip; w.close(); release(w); } } };
})(typeof window !== "undefined" ? window : globalThis);
