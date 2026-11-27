"use strict";
/* =====================================================================
   CABINET GAMES: what happens on the arcade cabinet screen.
   - a games MENU (d-pad: choose, A: launch);
   - the chosen game, fitted to the cabinet screen (dark bands if the proportions differ);
   - an IDLE screen: after a while without action in the menu, the screen gives way to the slideshow of the "worlds" (concept images);
     the first action wakes the cabinet.
   Controls arrive as abstract actions (up, down, left, right, a, b, menu, quit): keyboard (inputs.js),
   buttons drawn on the handheld console or the 90s cabinet (see panel.js, mode-arcade.js).
   "quit" (Select key of the console, "↩ Games" button) goes back from the game to the menu.
   ===================================================================== */
(function (scope) {

const L = 520, H = 626;                                          // logical size of the menu (same ratio as the console small screen)
const GAMES = [
  { id: "chain4", name: "CHAIN FOUR", sub: "Connect Four against the computer", view: "menu", create: (c, o) => scope.Chain4Screen.create(c, o), icon: "chain4" },
  { id: "battleship", name: "BATTLESHIP", sub: "6 × 8 grid · 4 ships", view: "game", create: (c, o) => scope.BattleshipScreen.create(c, o), icon: "battleship" },
  { id: "idle", name: "WORLDS", sub: "The cabinet's picture slideshow", view: null, icon: "idle" }
];
const COLOR = { background: "#06122b", background2: "#0b2147", card: "#0e2a55", cardSel: "#14407a", board: "#2c5a98", text: "#eaf3ff", soft: "#8ea6c8", accent: "#6fe8df", warm: "#ffd24a" };

function create(zone, opts) {
  opts = opts || {};
  const inactivityMs = opts.inactivityMs == null ? 45000 : opts.inactivityMs, slideMs = opts.slideMs == null ? 9000 : opts.slideMs, language = opts.language || "en";
  const menu = document.createElement("canvas"); menu.width = L; menu.height = H;
  const g = menu.getContext("2d");
  const sound = (n) => { if (opts.sound) opts.sound(n); };
  let state = "menu", open = false, sel = 0, game = null, gameCanvas = null, gameId = null, lastGesture = performance.now(), tSlide = 0, raf = 0, timer = null;

  // ---- fitting to the cabinet screen ----
  function adjust() {
    const c = gameCanvas && state === "game" ? gameCanvas : menu, lw = c === menu ? L : game.L, lh = c === menu ? H : game.H;
    const w = zone.clientWidth, h = zone.clientHeight; if (!w || !h) return;
    const k = Math.min(w / lw, h / lh);
    c.style.width = Math.floor(lw * k) + "px"; c.style.height = Math.floor(lh * k) + "px";
  }
  if (window.ResizeObserver) new ResizeObserver(adjust).observe(zone);
  window.addEventListener("resize", adjust);

  // ---- menu ----
  const text = (t, x, y, size, c, align) => { g.fillStyle = c || COLOR.text; g.font = "bold " + size + "px monospace"; g.textAlign = align || "left"; g.fillText(t, x, y); g.textAlign = "left"; };
  function icon(id, x, y, s) {
    g.save(); g.translate(x, y);
    if (id === "chain4") {
      g.fillStyle = "#1d3f8f"; g.fillRect(0, 0, s, s * 0.86);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { g.fillStyle = (r + c) % 3 === 0 ? "#c2305a" : (r * 2 + c) % 3 === 1 ? "#ffd24a" : "#07102a"; g.beginPath(); g.arc(s * (0.14 + c * 0.24), s * (0.13 + r * 0.2), s * 0.085, 0, 7); g.fill(); }
    } else if (id === "battleship") {
      g.fillStyle = "#0f3a6e"; g.fillRect(0, 0, s, s); g.strokeStyle = "#1d5a98"; g.lineWidth = 1;
      for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(i * s / 4, 0); g.lineTo(i * s / 4, s); g.moveTo(0, i * s / 4); g.lineTo(s, i * s / 4); g.stroke(); }
      g.fillStyle = "#8fa3bd"; g.beginPath(); g.roundRect(s * 0.06, s * 0.31, s * 0.62, s * 0.18, s * 0.09); g.fill();
      g.fillStyle = "#ff5a3c"; g.beginPath(); g.arc(s * 0.8, s * 0.7, s * 0.1, 0, 7); g.fill();
    } else {
      g.fillStyle = "#6fb4ff"; g.fillRect(0, 0, s, s * 0.7); g.fillStyle = "#3d8f5a"; g.beginPath(); g.moveTo(0, s * 0.7); g.lineTo(s * 0.35, s * 0.25); g.lineTo(s * 0.6, s * 0.55); g.lineTo(s * 0.8, s * 0.35); g.lineTo(s, s * 0.7); g.closePath(); g.fill();
      g.fillStyle = "#ffd24a"; g.beginPath(); g.arc(s * 0.8, s * 0.17, s * 0.09, 0, 7); g.fill();
    }
    g.strokeStyle = COLOR.board; g.lineWidth = 2; g.strokeRect(0, 0, s, id === "chain4" ? s * 0.86 : (id === "idle" ? s * 0.7 : s)); g.restore();
  }
  function drawMenu(t) {
    const background = g.createLinearGradient(0, 0, 0, H); background.addColorStop(0, COLOR.background2); background.addColorStop(1, COLOR.background); g.fillStyle = background; g.fillRect(0, 0, L, H);
    text("MICRO RIDER", L / 2, 66, 34, COLOR.accent, "center"); text("A R C A D E", L / 2, 96, 16, COLOR.warm, "center");
    GAMES.forEach((j, i) => {
      const y = 140 + i * 118, active = i === sel;
      g.fillStyle = active ? COLOR.cardSel : COLOR.card; g.fillRect(24, y, L - 48, 104);
      g.strokeStyle = active ? COLOR.accent : COLOR.board; g.lineWidth = active ? 3 : 1.5; g.strokeRect(24, y, L - 48, 104);
      icon(j.icon, 44, y + 14, 76);
      text(j.name, 140, y + 46, 24, active ? COLOR.text : COLOR.soft); text(j.sub, 140, y + 74, 13, COLOR.soft);
      if (active && Math.floor(t / 400) % 2 === 0) text("▶", 34, y + 60, 16, COLOR.warm, "left");
    });
    text("▲▼ choose    A play", L / 2, 560, 14, COLOR.soft, "center");
    text("Select / Esc: back to this menu", L / 2, 586, 11, COLOR.soft, "center");
  }
  function loop(t) { raf = 0; if (open && state === "menu") { drawMenu(t); raf = requestAnimationFrame(loop); } }
  function startLoop() { if (!raf && open && state === "menu") raf = requestAnimationFrame(loop); }

  // ---- states ----
  function showMenu() {
    if (game) { game.stop(); game = null; gameId = null; }
    gameCanvas = null; state = "menu"; zone.replaceChildren(menu); zone.hidden = false; opts.onIdle && opts.onIdle(false); adjust(); startLoop();
  }
  function launch(id) {
    const j = GAMES.find((x) => x.id === id); if (!j) return;
    if (j.id === "idle") { enterIdle(); return; }
    gameCanvas = document.createElement("canvas");
    game = j.create(gameCanvas, { language, cabinet: true, sound: opts.sound }); gameId = j.id; state = "game";
    zone.replaceChildren(gameCanvas); adjust();
    if (j.view && opts.onView) opts.onView(j.view);                    // the cabinet takes the screen format that suits the game
  }
  function enterIdle() { state = "idle"; tSlide = performance.now(); zone.hidden = true; opts.onIdle && opts.onIdle(true); }
  function wake() { lastGesture = performance.now(); showMenu(); }

  function action(a) {
    if (!open) return;
    lastGesture = performance.now();
    if (state === "idle") { wake(); return; }                    // waking up does nothing else
    if (state === "menu") {
      if (a === "up") { sel = (sel + GAMES.length - 1) % GAMES.length; sound("move"); }
      else if (a === "down") { sel = (sel + 1) % GAMES.length; sound("move"); }
      else if (a === "a") { sound("validate"); launch(GAMES[sel].id); }
      return;
    }
    if (a === "quit") { sound("canceled"); showMenu(); return; }
    if (game) game.action(a);
  }
  function quit() { if (open && state === "game") { lastGesture = performance.now(); showMenu(); } }
  function enable(yes) {
    open = !!yes;
    clearInterval(timer);
    if (!open) { if (raf) cancelAnimationFrame(raf); raf = 0; return; }
    lastGesture = performance.now();
    if (state === "idle") wake(); else if (state === "menu") showMenu(); else adjust();
    timer = setInterval(() => {
      const t = performance.now();
      if (state === "menu" && t - lastGesture > inactivityMs) enterIdle();
      else if (state === "idle" && t - tSlide > slideMs) { tSlide = t; opts.next && opts.next(); }
    }, 500);
  }
  zone.replaceChildren(menu);

  return { action, enable, quit, launch, state: () => state, selection: () => GAMES[sel].id, gameId: () => gameId, game: () => game, open: () => open, games: () => GAMES.map((j) => j.id),
           wake: () => { if (state === "idle") wake(); }, adjust };
}

scope.CabinetGames = { create, GAMES };
if (typeof module !== "undefined") module.exports = scope.CabinetGames;
})(typeof window === "undefined" ? globalThis : window);
