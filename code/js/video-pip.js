"use strict";
/* =====================================================================
   VIDEO MODE: a small always-on-top window (Document Picture-in-Picture) that keeps the training
   data visible above another tab or window, for example while watching a video.
   It shows the three information blocks of the Micro-Rider page, drawn by the very same code
   (ModeStroll.renderPart), so they always look like the page:
     - the WORKOUT block (target power, zone, remaining time),
     - the bar (power, cadence, speed, heart rate, gear),
     - the graph (the workout plan with live curves, or the free ride graph).
   Their arrangement follows the shape of the window: one wide line or two rows,
   whichever gives the largest drawing (see bestLayout).
   Top right of the window: 🔊/🔇 mute and 🔍 zoom (the zoom of the graph, off by default, remembered).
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

const BACKGROUND = "#081326", GAP = 10, MARGIN = 6;

const CSS = `
  *{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;background:${BACKGROUND};color:#e8f3ff;font:14px system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden}
  main{height:100%;padding:6px;display:flex;gap:6px}
  .view{flex:1;min-width:0;min-height:0}
  canvas{width:100%;height:100%;display:block}
  .tools{display:flex;flex-direction:column;gap:6px;align-items:flex-start}
  .tool{width:38px;height:38px;border:1px solid #2f4663;border-radius:8px;background:#10243e;color:#e8f3ff;font-size:17px;cursor:pointer;padding:0}
  .tool:hover{background:#17335a}.tool[aria-pressed="true"]{background:#1d4a7a;border-color:#63e5de}
  @media (max-height:130px){.tools{flex-direction:row}.tool{width:30px;height:30px;font-size:14px}}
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

// Arrangements of the three blocks. Sizes are in the units of the page's canvas (see ModeStroll.renderPart):
// the block keeps its size, the bar and the graph are stretched to fill the window. MIN = smallest size of each block.
const MIN = { block: [204, 136], bar: [740, 64], strip: [960, 118] };     // the graph is 1200 × 158 on the page; it may shrink a little
function layouts() {
  const [bw, bh] = MIN.block, [uw] = MIN.bar, [sw, sh] = MIN.strip;
  return [
    { name: "two-rows", minW: Math.max(bw + GAP + uw, sw), minH: bh + GAP + sh },       // block and bar on top, graph below: the shape of the page
    { name: "row", minW: bw + GAP + uw + GAP + sw, minH: Math.max(bh, sh) },            // everything on one wide line
  ];
}

// The arrangement giving the largest scale in a box of width × height, with the size of each block in page units.
function bestLayout(width, height) {
  const aw = width - 2 * MARGIN, ah = height - 2 * MARGIN;
  let best = null;
  for (const l of layouts()) {
    const scale = Math.min(aw / l.minW, ah / l.minH);
    if (!best || scale > best.scale + 1e-9) best = Object.assign({ scale }, l);
  }
  const [bw, bh] = MIN.block, [uw, uh] = MIN.bar, [sw, sh] = MIN.strip;
  const W = aw / best.scale, H = ah / best.scale, at = {}, size = { block: [bw, bh] };
  if (best.name === "two-rows") {     // the bar takes the width left on the top row; the graph takes all the remaining height
    size.bar = [W - bw - GAP, uh]; size.strip = [W, H - bh - GAP];
    at.block = [0, 0]; at.bar = [bw + GAP, (bh - uh) / 2]; at.strip = [0, bh + GAP];
  } else {                            // the graph takes most of the extra width, the bar the rest; both centered vertically
    const extra = W - best.minW;
    size.bar = [uw + extra * 0.3, uh]; size.strip = [sw + extra * 0.7, Math.max(sh, H)];
    at.block = [0, (H - bh) / 2]; at.bar = [bw + GAP, (H - uh) / 2]; at.strip = [bw + GAP + size.bar[0] + GAP, (H - size.strip[1]) / 2];
  }
  return Object.assign(best, { W, H, size, at });
}

function update(S) {
  if (!isOpen()) return;
  // The zoom eases in and out (about 0.8 s), like the main graph.
  const now = performance.now(), dt = lastUpdate ? Math.min(0.5, (now - lastUpdate) / 1000) : 0; lastUpdate = now;
  const target = zoomOn ? 1 : 0;
  zoomAnim = target > zoomAnim ? Math.min(target, zoomAnim + dt / 0.8) : Math.max(target, zoomAnim - dt / 0.8);
  draw(S);
  refreshTools();
}

function draw(S) {
  const canvas = F.canvas, box = canvas.getBoundingClientRect(), ratio = pip.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(box.width)), height = Math.max(1, Math.round(box.height));
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); }
  const g = canvas.getContext("2d");
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.fillStyle = BACKGROUND; g.fillRect(0, 0, width, height);
  const stroll = ctx.stroll();
  if (!stroll || !stroll.renderPart) {
    g.fillStyle = "#9db4d0"; g.font = "12px system-ui"; g.textBaseline = "middle"; g.fillText("The Micro-Rider animation is not ready yet.", 8, height / 2);
    canvas.dataset.layout = "none";
    return;
  }
  const l = bestLayout(width, height);
  canvas.dataset.layout = l.name;
  for (const part of ["block", "bar", "strip"]) {
    const [x, y] = l.at[part], [w, h] = l.size[part];
    stroll.renderPart(part, g, S, { x: MARGIN + x * l.scale, y: MARGIN + y * l.scale, w: w * l.scale, h: h * l.scale }, { zoom: zoomAnim, size: [w, h] });
  }
}

function build(w) {
  const doc = w.document;
  doc.title = "Micro-Rider · Training overlay";
  const style = doc.createElement("style"); style.textContent = CSS;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const main = el("main"), view = el("div", "view"), canvas = doc.createElement("canvas");
  canvas.setAttribute("aria-label", "Micro-Rider training data: workout block, live values and workout graph");
  view.append(canvas);
  const tools = el("div", "tools"), mute = el("button", "tool"), zoom = el("button", "tool", "🔍");
  mute.type = zoom.type = "button"; mute.id = "pipMute"; zoom.id = "pipZoom";
  tools.append(mute, zoom);
  main.append(view, tools); doc.head.append(style); doc.body.replaceChildren(main);
  return { canvas, mute, zoom };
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
      const w = await api.requestWindow({ width: 900, height: 260 });
      F = build(w); pip = w; lastUpdate = 0; zoomAnim = zoomOn ? 1 : 0;
      F.mute.addEventListener("click", () => { ctx.sounds.setMute(!ctx.sounds.mute(), true); refreshTools(); ctx.refreshMute(); });
      F.zoom.addEventListener("click", () => { zoomOn = !zoomOn; ctx.memo.write("video-zoom", zoomOn ? "1" : "0"); update(ctx.values()); });
      w.addEventListener("pagehide", () => release(w), { once: true });
      mutedByVideo = !ctx.sounds.mute();
      if (mutedByVideo) ctx.sounds.setMute(true, true);          // watching a video: the animation sounds are off
      ctx.refreshMute();
      b.setAttribute("aria-pressed", "true"); b.textContent = "📺 Video mode open";
      update(ctx.values());
      ctx.info("Training window is floating above other windows; sounds are off while it is open. Resize it to change the arrangement.");
      ctx.log("Video mode opened.");
    } catch (e) {
      ctx.info("⚠ Could not open video mode: " + e.message);
      ctx.log("⚠ video mode: " + e.message);
    } finally { b.disabled = false; }
  });
}

scope.VideoPip = { init, update, isOpen, close: () => { if (isOpen()) { const w = pip; w.close(); release(w); } } };
})(typeof window !== "undefined" ? window : globalThis);
