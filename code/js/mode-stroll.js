"use strict";
/* =====================================================================
   STROLL MODE: horizontal street in parallax (landscape), workout as a colored strip below.
   The drawing of the layers comes from the "promenade-relief" prototype (scene.js, art folder).
   Here it is wired to the real values: the distance covered (physics) scrolls the scenery,
   the cadence turns the sprite, and the bottom strip shows the workout, the target and the real power.
   The images stay in art/promenade-relief: they are not copied.
   ===================================================================== */
(function (scope) {

const FOLDER = ART + "promenade-relief/";
const FILES = ["pedaling", "pedaling-woman", "car-wheels-16", "facades-asphalt", "facades-cobbles", "ground-asphalt", "asphalt-classique", "asphalt-seam", "ground-cobbles", "far", "clouds"];
// Scenery scale: the prototype used 1 m/s = 14.4 px/s (1 km/h = 4 px/s). Too slow to the eye (Florent, 2026-10-26:
// "about 50 % slower than in reality"): we double it. Adjust here (1.75? 1.5?); the "Scrolling" setting
// of the screen applies on top of this base.
const SCALE_SCENERY = 2;
const PX_PER_METER = 14.4 * SCALE_SCENERY;
const SCENE = { top: 64, height: 800, bottom: 864, width: 1200 };
const PROJECTION = { shear: .45, shadowDepth: .22 };
// Car crossing in the opposite lane (prototype art/promenade-relief of 28/10): sheet of 16 frames, cells 640 × 256.
// It drives at 10 m/s relative to the ground (same scale as the scenery). It ONLY passes while pedaling, and rarely:
// interval drawn at random, in seconds of pedaling (the first pass never comes before 2 minutes).
const CAR = { width: 450, speed: 10 * PX_PER_METER, cell: [640, 256], contact: 241.7, rayonWheel: 46.9 };
// Synchronization with the car sound (art/sons: 10 s, crossing at 5 s): the sound starts at launch, the car
// (already "on its way" off screen) reaches the cyclists at 5 s. XCROSS: x of its left edge at that moment.
const ZOOM_DURATION_S = 3;                       // duration of the transition to the zoom (and back)
const SOUND_CAR = { crossing: 5, xCrossing: 205 };
const FREQUENCIES = { never: null, rare: [360, 720], normal: [180, 360] };
const FREQUENCIES_LIST = [["rare", "rare (6 to 12 min)"], ["normal", "now and then (3 to 6 min)"], ["never", "never"]];
const CYCLISTS_LIST = [["boy", "boy"], ["woman", "woman"], ["both", "both"]];
// Global realignment of each frame of the women's sheet (pixels of the 444 × 444 cell).
const REALIGN_WOMAN = [[5, 0], [2, 0], [1, 0], [0, 0], [3, 2], [3, 1], [3, 2], [1, 2]];
const COLORS_ZONES = Core.ZONE_COLORS;

function loadImage(url) {
  return new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error("image not found: " + url)); im.src = url; });
}
function loadScript(url) {
  return new Promise((ok, no) => { const s = document.createElement("script"); s.src = url; s.onload = ok; s.onerror = () => no(new Error("file not found: " + url)); document.head.append(s); });
}
const mmss = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

function createStroll(canvas, opts) {
  const random = (opts && opts.random) || Math.random;
  const onBirds = (opts && opts.onBirds) || (() => {}), onCar = (opts && opts.onCar) || (() => {}), onCarPause = (opts && opts.onCarPause) || (() => {});
  let g = canvas.getContext("2d");              // "let": renderPart() draws the info blocks on another canvas (video window) with the same code
  let SW = 1200, DY = 0, BK = 1;                // width / extra height of the graph and horizontal stretch of the bar: 1200, 0, 1 on the page; larger in the video window
  let VIDEO = false;                            // drawing for the video window: no legends under the graph
  let zoomOverride = null;                      // zoom value (0..1) imposed by renderPart(); null = the one of this screen
  const zoomNow = () => (zoomOverride !== null ? zoomOverride : st.zoom);
  canvas.width = 1200; canvas.height = 1022;
  const images = {};
  const st = { travel: 0, phase: 0, time: 0, flock: -1, pxPerS: 0, zoom: 0 };   // zoom: 0 = workout seen normally, 1 = full zoom (progressive at start)
  const car = { active: false, x: 0, distance: 0, next: null, freq: null, passes: 0, soundLaunch: false, soundPause: false };

  const text = (t, x, y, size = 14, c = "#fff") => { g.fillStyle = c; g.font = `bold ${size}px monospace`; g.fillText(t, x, y); };
  const rect = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

  function positions(factor, width) {
    const world = st.travel * factor, index = Math.floor(world / width), offset = world - index * width;
    return [-1, 0, 1].map((i) => ({ index: index + i, x: i * width - offset }));
  }
  function layer(im, factor, width, y, height, mirror = true) {
    for (const tile of positions(factor, width)) {
      const x = tile.x, flip = mirror && ((tile.index % 2 + 2) % 2 === 1);
      g.save(); g.beginPath(); g.rect(x, y, width + 2, height); g.clip();
      if (flip) { g.translate(x + width, y); g.scale(-1, 1); g.drawImage(im, -2, 0, width + 4, height); }
      else g.drawImage(im, x - 2, y, width + 4, height);
      g.restore();
    }
  }
  function ground(surface, top) {
    g.save(); g.beginPath(); g.rect(0, top, 1200, 864 - top); g.clip();
    if (surface === "asphalt") {
      // The validated illustrated asphalt, with its painted light; each copy covers the previous one.
      const im = images["asphalt-seam"], overlap = 200 * 1200 / 1536, period = 1200 - overlap;
      for (const tile of positions(1, period)) g.drawImage(im, tile.x, top, 1200, 864 - top);
    } else {
      const im = images[surface === "cobbles" ? "ground-cobbles" : "ground-asphalt"], tileW = 700, tileH = tileW * im.height / im.width;
      const compression = surface === "cobbles" ? .375 : 1;
      g.transform(1, 0, PROJECTION.shear, compression, 0, top);
      const shift = st.travel % tileW;
      for (let y = 0; y < (864 - top) / compression; y += tileH) { for (let x = -tileW - shift; x < 1500; x += tileW) g.drawImage(im, x - 1, y - 1, tileW + 2, tileH + 2); }
      if (surface === "asphalt-dark") for (let x = -st.travel % 180 - 180; x < 1500; x += 180) { rect(x, 90, 83, 4, "#eadab5"); rect(x, 94, 83, 1, "#a99a83"); }
    }
    g.restore();
  }
  function nearShadows(im, baseY, roadTop) {
    const scale = 1200 / im.width, depth = PROJECTION.shadowDepth, side = depth * PROJECTION.shear;
    g.save(); g.beginPath(); g.rect(0, roadTop, 1200, 864 - roadTop); g.clip(); g.globalAlpha = .19; g.filter = "brightness(0)";
    for (const tile of positions(1, 1200)) {
      const flip = ((tile.index % 2 + 2) % 2 === 1), a = (flip ? -1 : 1) * scale;
      g.save(); g.transform(a, 0, -side * scale, -depth * scale, tile.x + (flip ? 1200 : 0) + side * scale * baseY, 64 + scale * baseY * (1 + depth)); g.drawImage(im, 0, 0); g.restore();
    }
    g.restore();
  }
  function birds() {
    // A small independent flock: first departure after 4 s, then every 28 s.
    const age = (st.time - 4) % 28; if (st.time < 4 || age > 13) return;
    g.save(); g.globalAlpha = Math.min(1, age / 1.2, (13 - age) / 2); g.strokeStyle = "#fff9dd"; g.lineWidth = 1.8; g.lineCap = "round";
    for (let i = 0; i < 7; i++) {
      const delay = i * .3, t = Math.max(0, age - delay), x = 560 + t * 31 + (i % 3) * 24, y = 330 - t * 12 - i * 7 + Math.sin(t * .8 + i) * 5;
      const span = 5 + (i % 3), wing = Math.sin(t * 7 + i) * 3.5;
      g.beginPath(); g.moveTo(x - span, y - wing); g.lineTo(x - span * .45, y - wing - 1.5); g.lineTo(x, y + 1); g.lineTo(x + span * .45, y - wing - 1.5); g.lineTo(x + span, y - wing); g.stroke();
    }
    g.restore();
  }
  function cyclist(kind, x, feet, size, offset) {
    const n = (Math.floor(st.phase) + offset) % 8, f = RIDER_ATLAS.pedalage.frames[n];
    g.fillStyle = "rgba(13,28,48,.23)"; g.beginPath(); g.ellipse(x, feet, size * .41, size * .023, 0, 0, Math.PI * 2); g.fill();
    g.save(); g.translate(x, feet - size * .94); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    const aj = kind === "woman" ? REALIGN_WOMAN[n] : [0, 0];   // the whole image is realigned, never cut out
    g.drawImage(images[kind === "woman" ? "pedaling-woman" : "pedaling"], f.x, f.y, f.w, f.h, -size / 2 + aj[0] * size / 444, aj[1] * size / 444, size, size);
    g.restore();
  }
  function drawCar(surface, roadTop) {
    if (!car.active) return;
    const feet = surface === "cobbles" ? roadTop + 65 : roadTop + 77, [w, h] = CAR.cell, scale = CAR.width / w;
    const n = Math.floor(car.distance / (CAR.rayonWheel * scale * Math.PI * 2) * 16) % 16;
    g.fillStyle = "rgba(13,28,48,.18)"; g.beginPath(); g.ellipse(car.x + CAR.width * .51, feet - 2, CAR.width * .43, 5, 0, 0, Math.PI * 2); g.fill();
    g.drawImage(images["car-wheels-16"], (n % 4) * w, Math.floor(n / 4) * h, w, h, car.x, feet - CAR.contact * scale, CAR.width, h * scale);
  }
  function schedule(freq, sinceNow) {
    car.freq = freq; const iv = FREQUENCIES[freq];
    car.next = iv ? st.time + (sinceNow ? iv[0] + (iv[1] - iv[0]) * random() : Math.max(120, iv[0] * random() + (iv[1] - iv[0]) * random() * .5)) : null;
  }
  function scenery(surface, S) {
    const kind = surface === "cobbles" ? "cobbles" : "asphalt", fg = images["facades-" + kind], baseY = surface === "cobbles" ? 636 : 600, roadTop = 64 + (baseY - 12) * 800 / 1024;
    g.save(); g.beginPath(); g.rect(0, 64, 1200, 800); g.clip();
    const sky = g.createLinearGradient(0, 64, 0, 570); sky.addColorStop(0, "#39a9f6"); sky.addColorStop(1, "#a3e2fa"); g.fillStyle = sky; g.fillRect(0, 64, 1200, 800);
    layer(images.clouds, .045, 1800, -155, 600);
    layer(images.far, .15, 1440, 24, 480);
    birds();
    ground(surface, roadTop);
    if (surface !== "asphalt") nearShadows(fg, baseY, roadTop);
    layer(fg, 1, 1200, 64, 800);
    drawCar(surface, roadTop);                       // far lane: behind the cyclists
    const feet = 64 + 800 * (surface === "cobbles" ? .83 : .81), choice = S.cyclists || "boy";
    if (choice === "both") { cyclist("woman", 510, feet - 18, 248, 3); cyclist("boy", 320, feet, 260, 0); }
    else cyclist(choice, 350, feet, 260, 0);
    g.restore();
  }

  // Free ride: rolling window of the last 10 minutes (power, speed, cadence, HR). Fixed markers (−10, −5, now).
  function stripFree(S, withoutWorkout) {
    // margins: just the room of the scales in the video window (W on the left; RPM, HR, km/h on the right), as before on the page
    const x0 = VIDEO ? 40 : 66, width = SW - x0 - (VIDEO ? 98 : 102), hTop = 893, hDown = 977 + DY, hH = hDown - hTop, xr = x0 + width, WINDOW = 600;
    const CPUI = "#ffdd62", CVIT = "#ffffff", CCAD = "#6fe8df", CFC = "#ff8f8f", CAD0 = 30, CAD1 = 120, FC0 = 50, VMAX = 60;
    const H = S.historyFree || [], now = Date.now(), begin = now - WINDOW * 1000;
    const X = (ts) => x0 + (ts - begin) / (WINDOW * 1000) * width;
    let wPic = 0; for (const p of H) if (p.ts >= begin && p.w > wPic) wPic = p.w;
    const [wMax, step] = wPic <= 285 ? [300, 100] : wPic <= 570 ? [600, 100] : wPic <= 950 ? [1000, 250] : [1500, 500];
    for (let m = 0; m <= 10; m += 2) rect(X(begin + m * 60000), hTop, 1, hH, "rgba(145,168,196,.16)");   // grid every 2 min
    rect(x0, hDown, width, 1, "#72839e");
    const curve = (key, f, color, ep) => {
      g.save(); g.strokeStyle = color; g.lineWidth = ep; g.lineJoin = "round"; g.beginPath(); let d = true;
      for (const p of H) {
        if (p.ts < begin) continue;
        const v = p[key]; if (key === "f" && !(v > 0)) { d = true; continue; }
        const x = X(p.ts), y = hDown - Math.max(0, Math.min(1, f(v))) * hH;
        if (d) { g.moveTo(x, y); d = false; } else g.lineTo(x, y);
      }
      g.stroke(); g.restore();
    };
    curve("w", (v) => v / wMax, CPUI, 1.8); curve("v", (v) => v / VMAX, CVIT, 1.6);
    curve("c", (v) => (v - CAD0) / (CAD1 - CAD0), CCAD, 1.6); curve("f", (v) => (v - FC0) / (S.fcMax - FC0), CFC, 1.6);
    for (let v = 0; v <= wMax; v += step) { const y = hDown - v / wMax * hH; rect(x0 - 4, y, 4, 1, "#72839e"); text(String(v), x0 - 34, y + 4, 10, CPUI); }
    text("W", x0 - 34, 883, 9, CPUI);
    for (const v of [0, 20, 40, 60]) text(String(v), xr + 72, hDown - v / VMAX * hH + 4, 10, CVIT);
    for (const v of [30, 60, 90, 120]) text(String(v), xr + 6, hDown - (v - CAD0) / (CAD1 - CAD0) * hH + 4, 10, CCAD);
    for (const v of [0, 0.5, 1]) text(String(Math.round(FC0 + v * (S.fcMax - FC0))), xr + 40, hDown - v * hH + 4, 10, CFC);
    text("km/h", xr + 66, 883, 9, CVIT); text("RPM", xr + 6, 883, 9, CCAD); text("HR", xr + 40, 883, 9, CFC);
    for (const [u, t] of [[0, "−10 min"], [0.5, "−5 min"], [1, "now"]]) text(t, Math.min(x0 + u * width, x0 + width - 30) - (u === 1 ? 0 : 18), 997 + DY, 11, u === 1 ? "#fff" : "#91a8c4");
    rect(xr - 1, 880, 3, 97 + DY, "#fff");
    text("FREE RIDE", x0 + 8, 884, 11, "#cfe2f7");
    if (withoutWorkout) text("No workout loaded · pick a workout or load a .zwo / .json file", x0 + 100, 884, 11, "#91a8c4");
    if (!VIDEO) text("yellow: power · white: speed · cyan: cadence · pink: HR  (last 10 min)", x0, 1016 + DY, 10, "#91a8c4");
  }
  // Bottom strip: the workout (height = power, width = duration, color = zone).
  function strip(S) {
    const L = S.player, se = L.workout;
    rect(0, 864, SW, 158 + DY, "#0c1c34"); rect(0, 864, SW, 2, "#426581");
    if (!se || L.state === "none") { stripFree(S, !se); return; }   // a loaded workout always shows its plan, even before Start / after Stop
    // margins: just the room of the scales in the video window (W on the left; RPM, HR on the right), as before on the page
    const x0 = VIDEO ? 36 : 66, width = SW - x0 - (VIDEO ? 64 : 102), bottom = 977 + DY, scale = (92 + DY) / Math.max(300, se.wMax * 1.05);
    // Non-linear time scale: the last minute and the next 10 minutes enlarged (see Core.timeScale).
    const tNow = L.state === "ready" || L.state === "none" ? 0 : L.t, ts = Core.scaleTime(se.duration, tNow, { part: S.zoomPart, anim: zoomNow() * zoomNow() * (3 - 2 * zoomNow()) });   // smoothed (smoothstep)
    const X = (u) => x0 + ts.x(u) * width;
    if (ts.bounds) { g.fillStyle = "rgba(120,160,210,.09)"; g.fillRect(X(ts.bounds[0]), 866, X(ts.bounds[1]) - X(ts.bounds[0]), 111 + DY); }
    for (const e of se.steps) {
      // each step is cut at the bounds of the scale: at most three slopes of different width
      const cuts = [e.t0, ...(ts.bounds ? ts.bounds.filter((u) => u > e.t0 && u < e.t0 + e.dur) : []), e.t0 + e.dur];
      for (let k = 0; k < cuts.length - 1; k++) {
        const a = cuts[k], c = cuts[k + 1], x = X(a), w = Math.max(1, X(c) - x - (k === cuts.length - 2 ? 2 : -0.6));
        if (e.free) { g.strokeStyle = "#72839e"; g.setLineDash([4, 3]); g.strokeRect(x + .5, bottom - 20, w, 20); g.setLineDash([]); continue; }
        const wa = e.w0 + (e.w1 - e.w0) * (a - e.t0) / e.dur, wc = e.w0 + (e.w1 - e.w0) * (c - e.t0) / e.dur;
        g.fillStyle = COLORS_ZONES[Core.zoneOf((e.w0 + e.w1) / 2, se.ftp)];
        g.beginPath(); g.moveTo(x, bottom); g.lineTo(x, bottom - wa * scale); g.lineTo(x + w, bottom - wc * scale); g.lineTo(x + w, bottom); g.fill();
      }
    }
    rect(x0, bottom, width, 1, "#72839e");
    // Power actually produced (white line) over the target.
    if (S.history.length > 1) {
      g.save(); g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 2; g.lineJoin = "round"; g.beginPath();
      S.history.forEach((p, i) => { const x = X(p.t), y = bottom - Math.min(p.w * scale, 98 + DY); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
      g.stroke(); g.restore();
    }
    // Cadence (cyan, 30–120 rpm) and heart rate (pink, 0–max HR): two full-height curves, scales on the right.
    const hTop = 893, hDown = bottom, hH = hDown - hTop, xr = x0 + width;
    const FC0 = 50, CAD0 = 30, CAD1 = 120, CCAD = "#6fe8df", CFC = "#ff8f8f";
    const curve = (key, v0, v1, color) => {
      g.save(); g.strokeStyle = color; g.lineWidth = 1.6; g.lineJoin = "round"; g.beginPath(); let begin = true;
      for (const p of S.history) {
        const v = p[key]; if (!(v > 0)) { begin = true; continue; }
        const x = X(p.t), y = hDown - Math.max(0, Math.min(1, (v - v0) / (v1 - v0))) * hH;
        if (begin) { g.moveTo(x, y); begin = false; } else g.lineTo(x, y);
      }
      g.stroke(); g.restore();
    };
    curve("c", CAD0, CAD1, CCAD); curve("f", FC0, S.fcMax, CFC);
    for (const v of [30, 60, 90, 120]) text(String(v), xr + 6, hDown - (v - CAD0) / (CAD1 - CAD0) * hH + 4, 10, CCAD);
    for (const v of [0, 0.5, 1]) text(String(Math.round(FC0 + v * (S.fcMax - FC0))), xr + 40, hDown - v * hH + 4, 10, CFC);
    text("RPM", xr + 6, 883, 9, CCAD); text("HR", xr + 40, 883, 9, CFC);
    // Power scale (watts), left of the graph.
    const wH = hH / scale;
    for (const v of [0, 100, 200, 300, 400, 500, 600]) { if (v > wH) break; const y = hDown - v * scale; rect(x0 - 4, y, 4, 1, "#72839e"); text(String(v), x0 - 30, y + 4, 10, "#91a8c4"); }
    if (ts.bounds) {   // frame around the magnified area: appears with the zoom
      const a = Math.min(1, zoomNow() * zoomNow() * (3 - 2 * zoomNow()) * 1.5), fx = X(ts.bounds[0]), fw = X(ts.bounds[1]) - fx;
      g.save(); g.strokeStyle = "rgba(160,205,255," + (0.95 * a) + ")"; g.lineWidth = 2; g.beginPath(); g.roundRect(fx + 1, 868, Math.max(4, fw - 2), 109 + DY, 6); g.stroke();
      g.restore(); text("ZOOM", fx + fw - 34, 878, 9, "rgba(160,205,255," + a + ")");   // on the right of the frame: the cursor is near its left edge
    }
    const px = X(tNow);
    rect(px - 1, 880, 3, 102 + DY, "#fff"); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(px - 5, 876); g.lineTo(px + 5, 876); g.lineTo(px, 883); g.fill();
    // Time markers: now (the only one that moves), start, end, then round fixed values (every 5 min, 10 min beyond an hour), whatever the zoom.
    const reps = [tNow, se.duration, 0], stepRep = se.duration <= 360 ? 60 : se.duration <= 3600 ? 300 : 600;
    for (let u = stepRep; u < se.duration; u += stepRep) reps.push(u);
    const poses = [];
    for (const u of reps) { const x = Math.min(X(u), x0 + width - 24); if (u < 0 || u > se.duration || poses.some((q) => Math.abs(q - x) < 46)) continue; poses.push(x); text(mmss(u), x - 8, 997 + DY, 11, u === tNow ? "#fff" : "#91a8c4"); }
    if (VIDEO) return;   // the video window has no legends: the graph uses their height
    text("white: power · cyan: cadence · pink: HR", x0, 1016 + DY, 10, "#91a8c4");
    for (let z = 1; z <= 6; z++) { rect(x0 + 520 + (z - 1) * 52, 1008 + DY, 8, 8, COLORS_ZONES[z]); text("Z" + z, x0 + 531 + (z - 1) * 52, 1016 + DY, 10, "#91a8c4"); }
  }
  // Text in a maximum width: the size shrinks if needed (for example a 4-digit target).
  const textFit = (t, x, y, size, c, maxW) => { g.font = `bold ${size}px monospace`; const w = g.measureText(t).width; text(t, x, y, w > maxW ? Math.floor(size * maxW / w) : size, c); };
  // Gear (simulation) or ERG adjustment (workout under ERG): text and color, as in the bar of the page.
  const gearText = (S) => (S.gearActive ? ["R " + S.gear + "/24", "#f3c6ff"] : ["ERG " + (100 + S.adjustErg) + "%", "#ffb86b"]);
  const BLINK_S = 10, BLINK_RED = "#ff3b3b";    // the remaining time blinks during the last 10 s of each block, to announce the change
  // "Workout" block overlaid at the top left of the scene: target and zone on one line, remaining time in large below.
  function block(S) {
    const L = S.player, se = L.workout; if (!se) return;
    const tc = L.state === "finished" ? null : Core.targetA(se, L.state === "ready" ? 0 : L.t);
    const STATES = { ready: "READY", "running": "RUNNING", pause: "PAUSED", finished: "FINISHED" };
    g.fillStyle = "rgba(8,18,34,.42)"; g.beginPath(); g.roundRect(14, 76, 196, 128, 10); g.fill();
    g.save(); g.shadowColor = "rgba(0,0,0,.85)"; g.shadowBlur = 5;
    text("WORKOUT" + (STATES[L.state] ? " · " + STATES[L.state] : ""), 26, 96, 11, "#cfe2f7");
    const c = tc && !tc.free ? COLORS_ZONES[tc.zone] : "#9db4d0";
    if (tc) {
      textFit(tc.free ? "FREE" : Math.round(tc.w) + " W · Z" + tc.zone, 26, 128, 28, c, 176);
      // Blinking (only while the workout runs): first half of each second in the color of the zone (white for zones 4 to 6,
      // too close to red), second half in red.
      const blink = L.state === "running" && tc.remaining > 0 && tc.remaining <= BLINK_S;
      const red = blink && Math.ceil(tc.remaining) - tc.remaining >= 0.5;
      textFit(mmss(tc.remaining), 26, 184, 44, !blink ? c : red ? BLINK_RED : !tc.free && tc.zone >= 4 ? "#ffffff" : c, 176);
    } else text("—", 26, 128, 28, c);
    g.restore();
  }
  // Live values for the video window, in a grid of columns: power, speed, cadence, heart rate, gear / ERG.
  const VALUE_COL = 140, VALUE_GAP = 16, VALUE_ROW = 30, VALUES_N = 5;
  const valuesSize = (cols) => { const per = Math.ceil(VALUES_N / cols); return [cols * VALUE_COL + (cols - 1) * VALUE_GAP, per * VALUE_ROW + 4]; };
  let valueCols = 1, valueBox = null;            // set by renderPart: number of columns (opts.cols) and room [width, height] in units (opts.size)
  function values(S) {
    const items = [
      [Math.round(S.power) + " W", "#ffdd62"],
      [S.speedKmh.toFixed(1) + " KM/H", "#ffffff"],
      [Math.round(S.cadence) + " RPM", "#6fe8df"],
      ["♥ " + (S.fc > 0 ? Math.round(S.fc) : "--"), "#ff8f8f"],
      gearText(S),
    ];
    // The columns and rows are spread over the whole room given (valueBox), not packed on the left.
    const per = Math.ceil(items.length / valueCols), [bw, bh] = valueBox || valuesSize(valueCols);
    const colStep = valueCols > 1 ? Math.max(VALUE_COL + VALUE_GAP, (bw - VALUE_COL) / (valueCols - 1)) : 0;
    const rowStep = Math.max(VALUE_ROW, (bh - 4) / per), rowTop = (rowStep - VALUE_ROW) / 2;
    items.forEach(([t, c], i) => textFit(t, Math.floor(i / per) * colStep, (i % per) * rowStep + rowTop + 25, 22, c, VALUE_COL - 4));
  }
  function up(S) {
    const bx = (x) => 270 + (x - 270) * BK;   // the video window stretches the bar: the values spread out
    rect(0, 0, Math.max(1200, 270 + 740 * BK), 64, "#0b1930");
    text("MICRO RIDER", 84, 39, 20, "#4ee7e8");   // the 🕹️ button occupies the left corner
    text(Math.round(S.power) + " W", bx(290), 39, 22, "#ffdd62");
    text(Math.round(S.cadence) + " RPM", bx(440), 39, 22, "#6fe8df");
    text(S.speedKmh.toFixed(1) + " KM/H", bx(610), 39, 22);
    text("♥ " + (S.fc > 0 ? Math.round(S.fc) : "--"), bx(790), 39, 22, "#ff8f8f");
    text(S.gearActive ? "R " + S.gear + "/24" : "ERG " + (100 + S.adjustErg) + "%", bx(890), 39, 20, S.gearActive ? "#f3c6ff" : "#ffb86b");
  }

  // The three information blocks of the page, each with the rectangle of the 1200 × 1022 canvas it occupies.
  const PARTS = {
    block: { src: [10, 72, 204, 136], draw: block },    // "WORKOUT" overlay: target, zone, remaining time
    bar: { src: [270, 0, 740, 64], draw: up },          // power, cadence, speed, heart rate, gear
    strip: { src: [0, 864, 1200, 158], draw: strip },   // workout / free ride graph
    values: { src: [0, 0, VALUE_COL, 4 * VALUE_ROW + 4], draw: values },   // video window only: live values in columns
  };
  const PART_SIZES = Object.fromEntries(Object.entries(PARTS).map(([k, p]) => [k, [p.src[2], p.src[3]]]));
  // Draws one block on another canvas context (video window), scaled into dest = {x, y, w, h}; opts.zoom (0..1) replaces the zoom of the page.
  // opts.size = [width, height] in the units of the page's canvas: the graph widens and grows taller, the bar spreads its values.
  // opts.video = true: drawing for the video window (no legends under the graph, so it gets their 20 units of height).
  // opts.cols = number of columns of the "values" part.
  function renderPart(part, target, S, dest, opts) {
    const P = PARTS[part], main = g, [sx, sy] = P.src, [sw, sh] = (opts && opts.size) || [P.src[2], P.src[3]];
    VIDEO = !!(opts && opts.video);
    if (part === "strip") { SW = sw; DY = sh - (VIDEO ? 138 : 158); } else if (part === "bar") BK = Math.max(1, sw / 740);
    if (part === "values") { valueCols = (opts && opts.cols) || 1; valueBox = [sw, sh]; }
    g = target; zoomOverride = opts && typeof opts.zoom === "number" ? opts.zoom : null;
    g.save();
    try {
      g.beginPath(); g.rect(dest.x, dest.y, dest.w, dest.h); g.clip();
      g.translate(dest.x, dest.y); g.scale(dest.w / sw, dest.h / sh); g.translate(-sx, -sy);
      g.textAlign = "start"; g.textBaseline = "alphabetic"; g.setLineDash([]); g.globalAlpha = 1;
      P.draw(S);
    } finally { g.restore(); g = main; zoomOverride = null; SW = 1200; DY = 0; BK = 1; VIDEO = false; valueCols = 1; valueBox = null; }
  }

  function launchCar() {
    if (car.active) return;
    const vrel = CAR.speed + st.pxPerS;                      // car speed relative to the screen
    car.active = true; car.passes++;
    car.x = SOUND_CAR.xCrossing + SOUND_CAR.crossing * vrel;   // starts off screen, on the right
    car.distance = 0; car.soundLaunch = false; car.soundPause = false;   // the sound starts with the car, at the first moment we ride
  }

  return {
    async load() {
      await loadScript(FOLDER + "atlas.js");
      const NAMES = { "pedaling": "pedalage.png", "pedaling-woman": "pedalage-femme-v3.png", "car-wheels-16": "voiture-roues-16.png", "facades-asphalt": "facades-asphalte.png", "facades-cobbles": "facades-paves.png", "ground-asphalt": "sol-asphalte.png", "asphalt-classique": "asphalte-classique.png", "asphalt-seam": "asphalte-raccord.svg", "ground-cobbles": "sol-paves.png", "far": "lointain.png", "clouds": "nuages.png" };  // art files keep their original (French) names
      const ims = await Promise.all(FILES.map((k) => loadImage(FOLDER + (NAMES[k] || k + ".png"))));
      FILES.forEach((k, i) => { images[k] = ims[i]; });
    },
    launchCar, renderPart, partSizes: PART_SIZES, valuesSize,
    stateZoom: () => st.zoom,
    stateCar: () => ({ active: car.active, x: car.x, next: car.next, time: st.time, passes: car.passes, freq: car.freq }),
    // dt in seconds; S = current values (see app.js)
    update(dt, S) {
      // Progressive zoom: at 0 while the workout is not started (or is over), it rises to 1 in ~3 s at start.
      const target = S.player && (S.player.state === "running" || S.player.state === "pause") ? 1 : 0;
      if (target > st.zoom) st.zoom = Math.min(1, st.zoom + dt / ZOOM_DURATION_S);
      else if (target < st.zoom) st.zoom = Math.max(0, st.zoom - dt / ZOOM_DURATION_S);
      const before = st.travel; st.travel = S.distance * PX_PER_METER; st.pxPerS = dt > 0 ? Math.max(0, (st.travel - before) / dt) : st.pxPerS;
      if (S.cadence > 1 || S.speedKmh > 1 || S.cadenceAnim > 0) {
        st.phase = (st.phase + (S.cadenceAnim !== undefined ? S.cadenceAnim : S.cadence) / 60 * 8 * dt) % 8;
        st.time += dt;
        const flock = st.time >= 4 ? Math.floor((st.time - 4) / 28) : -1;      // same rhythm as the drawn flock (birds)
        if (flock > st.flock) { st.flock = flock; onBirds(); }
        const freq = S.car || "rare";
        if (freq !== car.freq) schedule(freq, false);          // first time, or setting changed
        if (!car.active && car.next !== null && st.time >= car.next) launchCar();
        if (car.active) {
          if (!car.soundLaunch) { car.soundLaunch = true; onCar(); }                 // the sound follows the car: it only starts if it is moving…
          if (car.soundPause) { car.soundPause = false; onCarPause(false); }        // …and resumes when we pedal again
          car.x -= (st.travel - before) + CAR.speed * dt; car.distance += CAR.speed * dt;
          if (car.x + CAR.width < 0) { car.active = false; schedule(car.freq, true); }
        }
      } else if (car.active && car.soundLaunch && !car.soundPause) { car.soundPause = true; onCarPause(true); }   // when stopped, the car freezes: the sound too
    },
    draw(S) {
      g.clearRect(0, 0, 1200, 1022);
      scenery(S.surface, S); strip(S); up(S); block(S);
    }
  };
}

scope.ModeStroll = { create: createStroll, FREQUENCIES_LIST, CYCLISTS_LIST, SURFACES: [["asphalt", "Asphalt (approved illustration)"], ["cobbles", "Cobblestones"], ["asphalt-dark", "Dark asphalt"]] };
})(window);
