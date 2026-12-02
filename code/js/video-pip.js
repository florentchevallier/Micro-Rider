"use strict";
/* =====================================================================
   VIDEO MODE: a small always-on-top window (Document Picture-in-Picture) that keeps the training
   data visible above another tab or window, for example while watching a video.
   It is drawn by the code of the page (ModeStroll.renderPart), in a compact form made for this window:
     - the WORKOUT block (target and zone, large remaining time), only when a workout is loaded,
     - the live values (power, speed, cadence, heart rate, ERG / gear), in the grid giving the largest figures,
     - the graph (the workout plan with live curves, or the free ride graph), without legends, taking all the remaining room.
   Two arrangements, chosen from the shape of the window (see bestLayout): "stacked" (block and values on top,
   graph below over the whole width) or "row" (everything on one line, for a very wide and low window).
   Left of the block: 🔊/🔇 mute and 🔍 zoom (the zoom of the graph, off by default, remembered).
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

const BACKGROUND = "#081326", GAP = 8, MARGIN = 6;   // CSS pixels
const TOOLS = 40;                                     // width kept on the left for the two buttons (CSS pixels)

const CSS = `
  *{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;background:${BACKGROUND};color:#e8f3ff;font:14px system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden}
  main{position:relative;width:100%;height:100%}
  canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
  .tools{position:absolute;display:flex;flex-direction:column;gap:4px}
  .tool{width:34px;height:34px;border:1px solid #2f4663;border-radius:8px;background:#10243e;color:#e8f3ff;font-size:16px;cursor:pointer;padding:0;line-height:1}
  .tool:hover{background:#17335a}.tool[aria-pressed="true"]{background:#1d4a7a;border-color:#63e5de}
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

// Arrangement of the window, in CSS pixels. Each part has its own scale (CSS pixels per unit of the page's canvas,
// see ModeStroll.renderPart): the block as large as its room allows, the values in the grid giving the largest figures
// in the room left beside it (spread over it), the graph as large as its smallest size allows (see stripScale).
const BLOCK = [204, 136];        // WORKOUT block (status, target and zone, remaining time)
const STRIP_MIN = [800, 100];    // smallest graph, in units
const STRIP_MAX_SCALE = 1.5;     // the texts of the graph at most 1.5 × their size on the page
const TOP_SHARE = 0.5;           // "stacked": the top row (block and values) takes at most this share of the height, the graph keeps the rest
const BLOCK_SHARE = 0.4;         // the block takes at most this share of the width beside the buttons
const ROW_RATIO = 5;             // "row" only for a window at least 5 times wider than tall (a band above or under a video)

// The grid of values (1 to 5 columns) giving the largest figures in a box of w × h: { cols, scale, size }.
function fitValues(w, h, valuesSize) {
  let best = null;
  for (let cols = 1; cols <= 5; cols++) {
    const size = valuesSize(cols), scale = Math.min(w / size[0], h / size[1]);
    if (!best || scale > best.scale + 1e-9) best = { cols, scale, size };
  }
  return best;
}
// "stacked": [buttons][block][values] on top, the graph below over the whole width.
function stacked(aw, ah, withBlock, valuesSize) {
  const topH = TOP_SHARE * ah, room = aw - TOOLS, l = { name: "stacked", at: {}, size: {}, scales: {} };
  let x = TOOLS, h = topH;
  if (withBlock) {
    const s = Math.min(BLOCK_SHARE * room / BLOCK[0], topH / BLOCK[1]);
    l.at.block = [x, 0]; l.size.block = BLOCK; l.scales.block = s; h = BLOCK[1] * s; x += BLOCK[0] * s + GAP;
  }
  const v = fitValues(aw - x, h, valuesSize);
  if (!withBlock) h = v.size[1] * v.scale;   // the top row shrinks to its content: the graph gets the rest
  // the values get all the room beside the block (their columns and rows are spread over it)
  l.at.values = [x, 0]; l.size.values = [(aw - x) / v.scale, h / v.scale]; l.scales.values = v.scale; l.cols = v.cols;
  const stripY = h + GAP;
  l.at.strip = [0, stripY]; l.size.strip = [aw, ah - stripY];
  l.tools = [0, 0, h];
  return l;
}
// "row": [buttons][block][values][graph] on one line, the graph takes all the remaining width and the whole height.
function row(aw, ah, withBlock, valuesSize) {
  const l = { name: "row", at: {}, size: {}, scales: {} };
  let best = null;
  for (const cols of [1, 2]) {    // values in 1 or 2 columns, same scale as the block; the graph keeps at least its smallest width
    const v = valuesSize(cols), leftW = (withBlock ? BLOCK[0] : 0) + v[0], gaps = TOOLS + (withBlock ? GAP : 0) + GAP;
    const s = Math.min(ah / Math.max(withBlock ? BLOCK[1] : 0, v[1]), (aw - gaps) / (leftW + STRIP_MIN[0]));
    if (!best || s > best.s + 1e-9) best = { s, cols, v };
  }
  const { s, cols, v } = best;
  let x = TOOLS;
  if (withBlock) { l.at.block = [x, (ah - BLOCK[1] * s) / 2]; l.size.block = BLOCK; l.scales.block = s; x += BLOCK[0] * s + GAP; }
  l.at.values = [x, (ah - v[1] * s) / 2]; l.size.values = v; l.scales.values = s; l.cols = cols; x += v[0] * s + GAP;
  l.at.strip = [x, 0]; l.size.strip = [aw - x, ah];
  l.tools = [0, 0, ah];
  return l;
}
// Scale of the graph in a box of w × h CSS pixels: as large as the smallest graph allows, within STRIP_MAX_SCALE.
const stripScale = (w, h) => Math.min(STRIP_MAX_SCALE, w / STRIP_MIN[0], h / STRIP_MIN[1]);
// The arrangement for a window of width × height (CSS pixels); withBlock: a workout is loaded.
// Comparing the sizes of the figures was tried and dropped: it gave "row" for small windows of ordinary shape, with tiny figures.
function bestLayout(width, height, withBlock, valuesSize) {
  const aw = width - 2 * MARGIN, ah = height - 2 * MARGIN;
  return width >= ROW_RATIO * height ? row(aw, ah, withBlock, valuesSize) : stacked(aw, ah, withBlock, valuesSize);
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
  const withBlock = !!(S.player && S.player.workout);
  const l = bestLayout(width, height, withBlock, stroll.valuesSize);
  canvas.dataset.layout = l.name; canvas.dataset.cols = String(l.cols);
  for (const part of ["block", "values", "strip"]) {
    if (!l.at[part]) continue;
    const [x, y] = l.at[part];
    let dest, size;
    if (part === "strip") { const [w, h] = l.size.strip, k = stripScale(w, h); dest = { x: MARGIN + x, y: MARGIN + y, w, h }; size = [w / k, h / k]; }   // CSS pixels → units
    else { size = l.size[part]; dest = { x: MARGIN + x, y: MARGIN + y, w: size[0] * l.scales[part], h: size[1] * l.scales[part] }; }
    stroll.renderPart(part, g, S, dest, { zoom: zoomAnim, size, video: true, cols: l.cols });
  }
  placeTools(l);
}

// The two buttons, stacked left of the block (or of the values); smaller if the height is short, side by side if very short.
function placeTools(l) {
  const [x, y, h] = l.tools, side = Math.max(20, Math.min(34, Math.floor((h - 4) / 2))), horizontal = h < 2 * 20 + 4;
  const t = F.tools.style;
  t.left = (MARGIN + x) + "px"; t.top = (MARGIN + y) + "px"; t.flexDirection = horizontal ? "row" : "column";
  for (const b of [F.mute, F.zoom]) { b.style.width = b.style.height = side + "px"; b.style.fontSize = Math.round(side * 0.47) + "px"; }
}

function build(w) {
  const doc = w.document;
  doc.title = "Micro-Rider · Training overlay";
  const style = doc.createElement("style"); style.textContent = CSS;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const main = el("main"), canvas = doc.createElement("canvas");
  canvas.setAttribute("aria-label", "Micro-Rider training data: workout block, live values and workout graph");
  const tools = el("div", "tools"), mute = el("button", "tool"), zoom = el("button", "tool", "🔍");
  mute.type = zoom.type = "button"; mute.id = "pipMute"; zoom.id = "pipZoom";
  tools.append(mute, zoom);
  main.append(canvas, tools); doc.head.append(style); doc.body.replaceChildren(main);
  return { canvas, tools, mute, zoom };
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
