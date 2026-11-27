"use strict";
/* =====================================================================
   ARCADE MODE: portrait screen inside a cabinet. Still image for now (the animated cyclist will come);
   what is alive are the values on the screen (heart, power, cadence, speed) and the cabinet instruments,
   drawn by instruments.js (art folder) with the real measurements.
   Cabinets and worlds are DATA: the user will be able to choose some, then unlock them
   (field "unlock") without touching the code.
   ===================================================================== */
(function (scope) {

const FOLDER = ART + "arcade-velo/";
// "cmd": position of the joystick (joy) and of the two buttons (minus, plus) in each view, in % of the image:
// [center x, center y, radius in % of the width]. Measured by eye on the images; the halo lights up there.
// Each cabinet has two views: "menu" (whole, detailed cabinet, small screen, to choose and navigate)
// and "game" (large screen, to watch a video during the effort). Screen position in the image,
// in % [left, top, width, height].
const CABINETS = [
  { id: "steampunk", name: "Steampunk", key: "steampunk", accent: "#ffe2a3", unlock: true,
    views: { menu: [24.5, 12.8, 51.3, 33.8], game: [24.5, 12.8, 51.3, 64.3] },
    cmd: { menu: { joy: [27.4, 50.4, 3.5], minus: [67.3, 56.2, 4.0], plus: [75.8, 56.2, 4.0] },
           game: { joy: [27.4, 80.9, 3.5], minus: [66.3, 86.7, 4.0], plus: [76.0, 86.7, 4.0] } } },
  { id: "original", name: "90s", key: "annees-90", accent: "#ffe36b", unlock: true,
    views: { menu: [24.2, 15.7, 52.7, 47.6], game: [24.2, 15.7, 52.7, 65.5] },
    cmd: { menu: { joy: [31.4, 66.3, 3.4], minus: [62.5, 69.0, 3.8], plus: [71.8, 69.0, 3.8] },
           game: { joy: [31.4, 84.4, 3.4], minus: [62.5, 86.8, 3.8], plus: [71.8, 86.8, 3.8] } },
    // Real control sprites (study art/commandes-arcade-90): only the "menu" view for now.
    // Coordinates in pixels of the 1024×1536 image. "patch" = area of the cleaned panel that covers the original controls,
    // "joy" and "yellow"/"orange" = anchor points of the sprites (the yellow button is the "−", the orange one the "+"),
    // "zones" = clickable rectangles [x0, x1] on the vertical band [y0, y1].
    controls: { folder: "commandes-arcade-90/", view: "menu", joy: [322, 1080], yellow: [640, 1098], orange: [736, 1098],
                 patch: { polygon: [[190, 994], [833, 994], [850, 1113], [175, 1113]], rect: [282, 975, 82, 20] },
                 zones: { y: [975, 1110], joy: [260, 385], yellow: [594, 686], orange: [690, 784] },
                 // "game" view (large screen): same panel, shifted down (the cleaned panel of the menu view is also used here, by zones).
                 game: { joy: [-1, 277], btn: [-5, 277],        // measured offsets (realignment of the menu / game images)
                        patches: [{ zone: [258, 965, 130, 145], dx: -1, dy: 277 }, { zone: [588, 985, 196, 127], dx: -5, dy: 277 }] } } },
  { id: "neon", name: "Neon", key: "neon", accent: "#60ecff", unlock: true,
    views: { menu: [27, 12.8, 46.2, 33.6], game: [27, 12.8, 46.2, 60.2] },
    cmd: { menu: { joy: [28.8, 49.1, 3.5], minus: [67.9, 53.9, 3.4], plus: [75.5, 53.9, 3.4] },
           game: { joy: [27.4, 76.4, 3.5], minus: [68.2, 81.4, 3.4], plus: [76.6, 81.4, 3.4] } } },
  { id: "cassette", name: "Cassette", key: "cassette", accent: "#78ffd0", unlock: true,
    views: { menu: [20.8, 10.9, 58.3, 31.3], game: [20.8, 10.9, 58.3, 63.4] },
    cmd: { menu: { joy: [21.8, 50.4, 3.9], minus: [65.8, 54.9, 4.4], plus: [78.4, 54.9, 4.4] },
           game: { joy: [21.1, 82.4, 3.9], minus: [65.8, 85.8, 4.4], plus: [79.2, 85.8, 4.4] } } },
  { id: "giscard", name: "Giscard-punk", key: "giscard", accent: "#ffc366", unlock: true,
    views: { menu: [24.1, 14.5, 51.7, 26.2], game: [24.1, 14.5, 51.7, 57.5] },
    cmd: { menu: { joy: [23.9, 48.4, 3.9], minus: [76.5, 53.8, 3.8], plus: [75.8, 48.0, 3.8] },
           game: { joy: [23.2, 79.4, 3.9], minus: [77.6, 85.9, 3.7], plus: [76.7, 80.4, 3.7] } } },
  // Handheld console (art/bornes-jeux/console-portable): drawn by Panel (animated, clickable controls); small screen = "classic",
  // large screen = "large". No HUD or instruments of its own: the screen is used for the games.
  { id: "portable", name: "Handheld console", key: null, accent: "#f1e5cd", unlock: true, panel: { menu: "classique", game: "grand" },
    views: { menu: [26.4, 18, 47.2, 38.1], game: [23.9, 15.3, 52.2, 48.2] }, cmd: { menu: null, game: null } }
];
// Color of the dot that chooses the cabinet.
// Order of the dots (and default cabinet): 90s, then handheld console.
const ORDER_CABINETS = ["original", "portable", "steampunk", "neon", "cassette", "giscard"];
CABINETS.sort((a, b) => ORDER_CABINETS.indexOf(a.id) - ORDER_CABINETS.indexOf(b.id));
const DOTS = { steampunk: "#c8833a", original: "#e8c53a", neon: "#35d0ff", cassette: "#3fd9a0", giscard: "#ff9a3c", portable: "#f1e5cd" };
const imageCabinet = (b, view) => "assets/bornes-propres/" + b.key + "-" + (view === "game" ? "jeu" : view) + ".png";
const WORLDS = [
  { id: "col-alpin", name: "Alpine pass", image: "assets/jeux/col-alpin.png", unlock: true },
  { id: "montagne-briques", name: "Brick mountain", image: "assets/jeux/montagne-briques.png", unlock: true },
  { id: "ville-miniature", name: "Miniature city", image: "assets/jeux/ville-miniature.png", unlock: true },
  { id: "ville-dessus", name: "City · top view", image: "assets/jeux/ville-dessus.png", unlock: true },
  { id: "ville-3d", name: "City · urban 3D", image: "assets/jeux/ville-3d.png", unlock: true },
  { id: "parc-isometrique", name: "Park · isometric", image: "assets/jeux/parc-isometrique.png", unlock: true },
  { id: "table-miniature", name: "Tabletop · miniature race", image: "assets/jeux/table-miniature.png", unlock: true },
  { id: "ile-dinosaures", name: "Dinosaur island", image: "assets/jeux/ile-dinosaures.png", unlock: true },
  { id: "aventures-spatiales", name: "Space adventures", image: "assets/jeux/aventures-spatiales.png", unlock: true }
];

const CSS = `
.machine{position:relative;height:var(--hm, calc(100svh - var(--up, 210px) - 46px));min-height:300px;aspect-ratio:2/3;max-width:100%;margin:0;container-type:inline-size;overflow:hidden}
.machine .cab{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;border-radius:12px}
.machine .screen{position:absolute;overflow:hidden;background:#020c17;border-radius:2.5%;box-shadow:inset 0 0 10px #000}
.machine[data-view=menu] .screen{border-radius:5%}.machine[data-view=menu] .hud{padding-top:5%}
.machine .pup{position:absolute;inset:0;width:100%;height:100%;border-radius:12px;touch-action:none}
.machine .games{position:absolute;inset:0;z-index:3;background:#06122b;display:flex;align-items:center;justify-content:center;overflow:hidden}
.machine .games canvas{display:block}
.machine .scene{width:100%;height:100%;object-fit:cover;display:block}
.machine .hud{position:absolute;inset:0 0 auto;display:grid;grid-template-columns:repeat(4,1fr);padding:4% 3% 10%;gap:3%;background:linear-gradient(#04111fea,transparent);text-align:center;font-family:monospace;text-shadow:0 0 4px #000}
.machine .hud small{display:block;font-size:1.05cqw;color:#e6f1ec}
.machine .hud strong{font-size:2.9cqw;color:var(--accent,#ffdf70);white-space:nowrap}
.machine .hud em{display:block;font-size:1cqw;font-style:normal;color:#fff;white-space:nowrap}
.machine[data-style=original] [data-v=hr]{color:#ffad73}.machine[data-style=original] [data-v=watts]{color:#ffe875}.machine[data-style=original] [data-v=rpm]{color:#ffb451}.machine[data-style=original] [data-v=speed]{color:#d494ff}
.machine .panel{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.machine .panel svg{display:block;width:100%;height:100%}
.machine .cmd{position:absolute;inset:0;pointer-events:none}
.machine .halo{position:absolute;border-radius:50%;transform:translate(-50%,-50%);opacity:0;mix-blend-mode:screen;transition:opacity .45s ease-out,transform .18s ease-out;background:radial-gradient(circle,rgba(255,255,255,.9) 0%,var(--h) 36%,transparent 70%)}
.machine .halo.on{opacity:1;transition:opacity .04s,transform .08s}
.machine .halo.plus{--h:rgba(110,255,150,.9)}.machine .halo.minus{--h:rgba(255,170,70,.9)}
.machine .halo.joy{--h:rgba(120,200,255,.9)}.machine .halo.joy.boost{--h:rgba(255,200,40,.95)}.machine .halo.joy.brake{--h:rgba(255,60,60,.95)}
.machine .ctl{position:absolute;inset:0;width:100%;height:100%;display:none;touch-action:none}.machine .ctl.active{display:block}
.machine .msg{position:absolute;inset:auto 8% 6% 8%;color:#ffb4b4;font:12px monospace;text-align:center}
`;

function pre(url) {
  return new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(url); im.onerror = () => no(new Error("image not found: " + url)); im.src = url; });
}
function loadImage(url) {
  return new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error("image not found: " + url)); im.src = url; });
}
function loadScript(url) {
  return new Promise((ok, no) => { const s = document.createElement("script"); s.src = url; s.onload = ok; s.onerror = () => no(new Error("file not found: " + url)); document.head.append(s); });
}

function createArcade(container) {
  const st = document.createElement("style"); st.textContent = CSS; document.head.append(st);
  container.innerHTML = `<div class="machine" data-style="steampunk" data-view="menu">
    <img class="cab" alt="Arcade cabinet">
    <canvas class="pup" data-p="classique" width="1024" height="1536" hidden aria-label="Handheld console: d-pad, A, B, Start, Select"></canvas><canvas class="pup" data-p="grand" width="1024" height="1536" hidden aria-label="Handheld console, large screen: d-pad, A, B, Start, Select"></canvas>
    <canvas class="ctl" width="1024" height="1536" aria-label="Cabinet controls: joystick and two buttons"></canvas>
    <div class="screen"><img class="scene" alt="World"><div class="games" hidden></div><div class="hud" aria-label="Readings">
      <div><small>HEART</small><strong data-v="hr">--</strong><em>BPM</em></div>
      <div><small>POWER</small><strong data-v="watts">0</strong><em data-u="watts">W</em></div>
      <div><small>CADENCE</small><strong data-v="rpm">0</strong><em>RPM</em></div>
      <div><small>SPEED</small><strong data-v="speed">0,0</strong><em data-u="speed">KM/H</em></div></div></div>
    <div class="panel"><svg aria-label="Cabinet instruments" role="img"></svg></div>
    <div class="cmd" aria-hidden="true"><i class="halo joy"></i><i class="halo minus"></i><i class="halo plus"></i></div>
    <div class="msg" role="alert"></div></div>`;
  const $ = (s) => container.querySelector(s);
  const machine = $(".machine"), cab = $(".cab"), screen = $(".screen"), scene = $(".scene"), svg = $(".panel svg"), msg = $(".msg");
  let cabinet = CABINETS[0], world = WORLDS[0], view = "menu", rendered = 0, tAnim = 0, first = true;
  const disp = { hr: 0, watts: 0, rpm: 0, speed: 0 };      // displayed values (smoothed for fluid needles)
  const texts = {};
  const halos = { joy: $(".halo.joy"), minus: $(".halo.minus"), plus: $(".halo.plus") };
  const ctl = $(".ctl"), cmdBlock = $(".cmd");
  const timers = {}; let dirJoy = 0, stateJoy = "";
  // The halos are placed on the real buttons of the image; their diameter slightly exceeds the button.
  function placeCmd(b, v) {
    const c = b.cmd && b.cmd[v];
    for (const k in halos) {
      const h = halos[k];
      if (!c) { h.style.display = "none"; continue; }
      h.style.display = ""; h.style.left = c[k][0] + "%"; h.style.top = c[k][1] + "%";
      h.style.width = h.style.height = (c[k][2] * 2.7).toFixed(2) + "cqw";
    }
  }
  // A gear change lights up the matching push button (the joystick is not used for gears).
  function signal(name) {
    if (name === "boost") {                 // the joystick was pushed toward the screen: brief pass of the stick (not during the whole boost)
      clearTimeout(timers.up); flash.up = true; updateControls();
      timers.up = setTimeout(() => { flash.up = false; updateControls(); }, 220); return;
    }
    const h = halos[name]; if (!h) return;
    h.classList.add("on"); clearTimeout(timers[name]); timers[name] = setTimeout(() => { h.classList.remove("on"); flash[name] = false; updateControls(); }, 220);
    flash[name] = true; updateControls();
  }
  // Joystick left / right (dir = −1, +1, or 0 on release): no action yet, only the halo.
  function joystick(dir) { dirJoy = dir; updateJoy(true); updateControls(); }
  function joystickUp(v) { heldUp = v; updateControls(); }
  // Joystick: left/right = no action yet (the halo tilts), up = boost (as long as it lasts), down = brake (as long as it is held).
  let boostActive = false, brakeHeld = false;
  function updateJoy(force) {
    const h = halos.joy;
    const state = brakeHeld || flashDown ? "brake" : boostActive ? "boost" : dirJoy ? "gear" : "";
    const key = state + dirJoy;
    if (key === stateJoy && !force) return;
    stateJoy = key;
    h.classList.toggle("brake", state === "brake"); h.classList.toggle("boost", state === "boost");
    h.classList.toggle("on", state !== "");
    const dx = state === "brake" || state === "boost" ? 0 : dirJoy * 0.9, dy = state === "brake" ? 0.9 : state === "boost" ? -0.9 : 0;
    h.style.transform = "translate(-50%,-50%) translate(" + dx + "cqw," + dy + "cqw)";
    updateControls();
  }

  // ---- real control sprites (90s cabinet, menu view): drawn on a canvas placed over the cabinet image ----
  // Three presentations, to choose from: sprites + halos, sprites only, halos only (the old rendering).
  const flash = { minus: false, plus: false, up: false }, held = { minus: false, plus: false };
  let heldUp = false;                                        // boost key held      // button pressed: recent gear change / pointer held
  let flashDir = null, flashDown = false;                       // game actions coming from the keyboard: the joystick tilts for a moment
  let modeCmd = "sprites", cmdState = "no", cmdImgs = null, dragPose = "center", keyCmd = "";
  const spritesActive = () => !!(cmdState === "ready" && modeCmd !== "halos" && cabinet.controls && (view === cabinet.controls.view || (view === "game" && cabinet.controls.game)));
  const poseJoy = () => brakeHeld ? "down" : (flash.up || heldUp) ? "up" : flashDir ? flashDir : dragPose !== "center" ? dragPose : dirJoy < 0 ? "left" : dirJoy > 0 ? "right" : "center";
  async function loadControls() {
    const c = cabinet.controls;
    if (!c || cmdState === "loaded" || cmdState === "ready" || modeCmd === "halos") return;
    cmdState = "loaded";
    try {
      const d = ART + c.folder;
      if (!scope.CONTROL_ANCHORS) await loadScript(d + "anchors.js");
      const [joystick, buttons, clean] = await Promise.all(["joystick.png", "boutons.png", "borne-sans-commandes.png"].map((f) => loadImage(d + f)));
      cmdImgs = { joystick, buttons, clean }; cmdState = "ready";
    } catch (e) { cmdState = "failure"; error(e); }
    updateControls(true);
  }
  function drawSprite(g, sheet, a, x, y) {
    const [sx, sy, sw, sh] = a.crop, k = a.scale;
    g.drawImage(sheet, sx, sy, sw, sh, x + (sx - a.anchor[0]) * k, y + (sy - a.anchor[1]) * k, sw * k, sh * k);
  }
  // "game" view: piece of the cleaned panel (menu view), feathered edges, to lay over the game image (cached).
  const patchsGame = new Map();
  function patchGame(t) {
    if (patchsGame.has(t)) return patchsGame.get(t);
    const [x, y, w, h] = t.zone, F = 10, cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const q = cv.getContext("2d"), m = document.createElement("canvas"); m.width = w; m.height = h;
    const mg = m.getContext("2d"); mg.filter = "blur(" + F / 2 + "px)"; mg.fillStyle = "#000"; mg.fillRect(F, F, w - 2 * F, h - 2 * F);
    q.drawImage(cmdImgs.clean, x, y, w, h, 0, 0, w, h); q.globalCompositeOperation = "destination-in"; q.drawImage(m, 0, 0);
    patchsGame.set(t, cv); return cv;
  }
  function updateControls(force) {
    const active = spritesActive();
    ctl.classList.toggle("active", active);
    cmdBlock.style.display = active && modeCmd === "sprites" ? "none" : "";
    if (!active) { keyCmd = ""; return; }
    const pose = poseJoy(), yellow = flash.minus || held.minus, orange = flash.plus || held.plus;
    const key = pose + "|" + yellow + "|" + orange;
    if (key === keyCmd && !force) return;
    keyCmd = key;
    const c = cabinet.controls, A = scope.CONTROL_ANCHORS, g = ctl.getContext("2d");
    g.clearRect(0, 0, 1024, 1536);
    if (view === "game") {                                        // large screen: shifted panel, only the control areas are covered
      const J = c.game;
      for (const t of J.patches) g.drawImage(patchGame(t), t.zone[0] + t.dx, t.zone[1] + t.dy);   // control areas only, feathered at the edges: the central dial stays the one of the image
      drawSprite(g, cmdImgs.joystick, A.joystick[pose], c.joy[0] + J.joy[0], c.joy[1] + J.joy[1]);
      drawSprite(g, cmdImgs.buttons, A.buttons["yellow-" + (yellow ? "down" : "up")], c.yellow[0] + J.btn[0], c.yellow[1] + J.btn[1]);
      drawSprite(g, cmdImgs.buttons, A.buttons["orange-" + (orange ? "down" : "up")], c.orange[0] + J.btn[0], c.orange[1] + J.btn[1]);
      return;
    }
    g.save(); g.beginPath(); c.patch.polygon.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.clip();
    g.drawImage(cmdImgs.clean, 175, 975, 675, 138, 175, 975, 675, 138); g.restore();
    const [rx, ry, rw, rh] = c.patch.rect; g.drawImage(cmdImgs.clean, rx, ry, rw, rh, rx, ry, rw, rh);
    drawSprite(g, cmdImgs.joystick, A.joystick[pose], c.joy[0], c.joy[1]);
    drawSprite(g, cmdImgs.buttons, A.buttons["yellow-" + (yellow ? "down" : "up")], c.yellow[0], c.yellow[1]);
    drawSprite(g, cmdImgs.buttons, A.buttons["orange-" + (orange ? "down" : "up")], c.orange[0], c.orange[1]);
  }
  function setControls(m) {
    if (!["sprites-halos", "sprites", "halos"].includes(m)) return;
    modeCmd = m; if (m !== "halos") loadControls();
    updateControls(true);
  }
  // Mouse / finger on the cabinet: yellow = gear −, orange = gear +, joystick toward the screen = boost, toward the player = held brake,
  // left/right = no action yet. "actions" is wired by the application (gear, boost, brake).
  const actions = { minus() {}, plus() {}, boost() {}, brake() {}, left() {}, right() {}, game() {} };      // game(action): controls of the handheld console
  let slide = null;
  const pointer = (e) => { const r = ctl.getBoundingClientRect(); return { x: (e.clientX - r.left) * 1024 / r.width, y: (e.clientY - r.top) * 1536 / r.height }; };
  const zoneOf = (p) => {
    const z = cabinet.controls && cabinet.controls.zones; if (!z) return null;
    const dy = view === "game" && cabinet.controls.game ? cabinet.controls.game.dyBtn : 0; if (p.y < z.y[0] + dy || p.y > z.y[1] + dy) return null;
    return p.x >= z.joy[0] && p.x <= z.joy[1] ? "joy" : p.x >= z.yellow[0] && p.x <= z.yellow[1] ? "yellow" : p.x >= z.orange[0] && p.x <= z.orange[1] ? "orange" : null;
  };
  function release() {
    if (!slide) return;
    if (slide.type === "yellow") held.minus = false; else if (slide.type === "orange") held.plus = false;
    else if (slide.type === "joy") { if (slide.brake) actions.brake(false); dragPose = "center"; }
    slide = null; updateControls();
  }
  ctl.addEventListener("pointerdown", (e) => {
    if (!spritesActive()) return;
    const z = zoneOf(pointer(e)); if (!z) return;
    e.preventDefault(); ctl.setPointerCapture(e.pointerId);
    const p = pointer(e);
    if (z === "yellow") { slide = { type: "yellow" }; held.minus = true; actions.minus(); }
    else if (z === "orange") { slide = { type: "orange" }; held.plus = true; actions.plus(); }
    else slide = { type: "joy", x: p.x, y: p.y, brake: false, boost: false };
    updateControls();
  });
  ctl.addEventListener("pointermove", (e) => {
    const p = pointer(e);
    if (!slide) { ctl.style.cursor = spritesActive() && zoneOf(p) ? "pointer" : "default"; return; }
    if (slide.type !== "joy") return;
    const dx = p.x - slide.x, dy = p.y - slide.y;
    const pose = Math.max(Math.abs(dx), Math.abs(dy)) < 8 ? "center" : Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "left" : "right") : (dy < 0 ? "up" : "down");
    if (pose === "up" && !slide.boost) { slide.boost = true; actions.boost(); }
    if (pose === "down" && !slide.brake) { slide.brake = true; actions.brake(true); }
    if (pose !== "down" && slide.brake) { slide.brake = false; actions.brake(false); }
    if (pose !== "up") slide.boost = false;
    if (pose !== slide.pose) { if (pose === "left") actions.left(); else if (pose === "right") actions.right(); slide.pose = pose; }
    dragPose = pose;
    updateControls();
  });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) ctl.addEventListener(ev, release);

  // Game action coming from the keyboard: the cabinet joystick and buttons animate for a moment (sprites or halos).
  function animateAction(a) {
    if (a === "a") signal("plus"); else if (a === "b") signal("minus"); else if (a === "up") signal("boost");
    else if (a === "left" || a === "right" || a === "down") {
      clearTimeout(timers.dir); flashDir = a === "left" ? "left" : a === "right" ? "right" : "down";
      if (a === "down") flashDown = true; else joystick(a === "left" ? -1 : 1);
      updateJoy(true); updateControls();
      timers.dir = setTimeout(() => { flashDir = null; flashDown = false; joystick(0); updateJoy(true); updateControls(); }, 180);
    }
  }
  const error = (e) => { msg.textContent = "⚠ " + e.message; };
  function place(r) { ["left", "top", "width", "height"].forEach((k, i) => { screen.style[k] = r[i] + "%"; }); }
  // The wanted cabinet and view are noted immediately; the display changes once the image is loaded.
  // If another choice arrived in the meantime, the stale answer is ignored.
  const intended = { b: CABINETS[0], v: "menu" }, panels = {}, listenersCabinet = [];
  // Handheld console: one canvas per screen format, created on demand (Panel loads its images).
  async function preparePanel(model) {
    if (!panels[model]) {
      if (!scope.Panel || !scope.POCKET_ATLAS) throw new Error("handheld console scripts not found (art/bornes-jeux/console-portable)");
      panels[model] = scope.Panel.create($('.pup[data-p="' + model + '"]'), { model, base: ART + "bornes-jeux/console-portable/", onAction: (a) => actions.game(a) });
    }
    await panels[model];
  }
  async function apply() {
    const b = intended.b, v = intended.v;
    try {
      let src = null;
      if (b.panel) await preparePanel(b.panel[v]); else src = await pre(FOLDER + imageCabinet(b, v));
      if (b !== intended.b || v !== intended.v) return;
      if (src) cab.src = src;
      cab.hidden = !!b.panel; machine.querySelectorAll(".pup").forEach((c) => { c.hidden = !(b.panel && c.dataset.p === b.panel[v]); });
      cabinet = b; view = v; machine.dataset.style = b.id; machine.dataset.view = v;
      machine.style.setProperty("--accent", b.accent); place(b.views[v]); placeCmd(b, v); msg.textContent = ""; rendered = 0;
      if (b.controls && modeCmd !== "halos") loadControls(); updateControls(true);
      for (const f of listenersCabinet) f(b.id, v);
    } catch (e) { error(e); }
  }
  async function chooseCabinet(id) { const b = CABINETS.find((x) => x.id === id && x.unlock); if (b) { intended.b = b; await apply(); } }
  async function chooseView(v) { if (v === "menu" || v === "game") { intended.v = v; await apply(); } }
  async function chooseWorld(id) {
    const m = WORLDS.find((x) => x.id === id && x.unlock); if (!m) return;
    try { scene.src = await pre(FOLDER + m.image); world = m; scene.alt = m.name; msg.textContent = ""; }
    catch (e) { error(e); }
  }
  function write(key, value) { if (texts[key] !== value) { texts[key] = value; const el = $('[data-v="' + key + '"]'); if (el) el.textContent = value; } }

  return {
    cabinets: () => CABINETS.filter((b) => b.unlock), worlds: () => WORLDS.filter((m) => m.unlock),
    dots: () => CABINETS.filter((b) => b.unlock).map((b) => ({ id: b.id, name: b.name, color: DOTS[b.id] || b.accent })),
    zoneGames: () => $(".games"), showGames(yes) { $(".games").hidden = !yes; }, onChange(f) { listenersCabinet.push(f); },
    signal, joystick, joystickUp, animateAction, setControls, controls: () => modeCmd, actions, chooseCabinet, chooseView, view: () => view, chooseWorld, cabinetId: () => cabinet.id, worldId: () => world.id,
    async load() {
      await loadScript(FOLDER + "instruments.js");
      await apply(); await chooseWorld(world.id);
    },
    update(dt, S) {
      const k = first ? 1 : 1 - Math.exp(-dt / 0.8);      // on the very first display, no sliding from 0
      first = false;
      disp.watts += (S.power - disp.watts) * k; disp.rpm += (S.cadence - disp.rpm) * k;
      disp.speed += (S.speedKmh - disp.speed) * k; disp.hr = S.fc;
      tAnim += dt * 0.75;
    },
    draw(S) {
      write("hr", disp.hr > 0 ? String(Math.round(disp.hr)) : "--");
      write("watts", String(Math.round(disp.watts)));
      write("rpm", String(Math.round(disp.rpm)));
      write("speed", disp.speed.toFixed(1));
      const u = $('[data-u="watts"]'), target = S.target ? "W · target " + S.target : "W";
      if (texts.u !== target) { texts.u = target; u.textContent = target; }
      if (S.boost) { boostActive = S.boost.active; brakeHeld = !!S.brake; updateJoy(); }
      const us = $('[data-u="speed"]'), lives = "KM/H · " + (S.gearActive ? "R " + S.gear : "ERG " + (100 + S.adjustErg) + "%") + (S.boost && S.boost.active ? " · BOOST" : "");
      if (texts.us !== lives) { texts.us = lives; us.textContent = lives; }
      const now = performance.now();
      if (scope.MicroInstruments && now - rendered > 100) {      // the instruments are redrawn at 10 frames per second
        rendered = now;
        scope.MicroInstruments.render(svg, cabinet.id, view, { hr: disp.hr, watts: disp.watts, rpm: disp.rpm, speed: disp.speed }, tAnim, true);
      }
    }
  };
}

scope.ModeArcade = { create: createArcade, CABINETS, WORLDS };
})(window);
