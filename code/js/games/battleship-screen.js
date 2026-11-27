"use strict";
/* =====================================================================
   BATTLESHIP: game screen ("tall" format: 520 × 720, for the large-screen cabinet) drawn on a canvas.
   Driven by actions (see inputs.js): the d-pad moves the crosshair over the enemy sea, a fires, b undoes the last turn
   (at the start: b shuffles your fleet, a starts), menu offers a new game. No time limit; the game is saved.
   ===================================================================== */
(function (scope) {

const B = scope.Battleship;
const L = 520, H = 720;
const FORMAT = "up";
const KEY_MATCH = "micro-rider.game.battleship", KEY_SCORE = "micro-rider.game.battleship.score";
const TEXTS = {
  en: { title: "BATTLESHIP", score: (v, d) => "You " + v + "  ·  CPU " + d, placement: "Your fleet", yours: "Your shot", computer: "Computer is aiming", win: "You win!", lost: "You lose…",
    water: "Miss", hit: "Hit!", sunk: (l) => "Sunk! (" + l + " cells)", already: "Already fired there", canceled: "Round undone", confirm: "New game?", sea: "ENEMY SEA", fleet: "YOUR FLEET", enemy: "ENEMY SHIPS",
    you: "You", computerName: "CPU", helpPlacement: "Enter: start   Back: shuffle fleet", helpGame: "Arrows aim   Enter fire   Back undo   Esc new", helpGameCabinet: "Arrows aim   Enter fire   Back undo   Esc games", helpConfirm: "Enter: yes     Back/Esc: no", helpEnd: "Enter: play again     Back: undo" },
  fr: { title: "BATTLESHIP", score: (v, d) => "You " + v + "  ·  Computer " + d, placement: "Your fleet", yours: "Your turn to fire", computer: "The computer is aiming", win: "You win!", lost: "Lost…",
    water: "Miss", hit: "Hit!", sunk: (l) => "Sunk! (" + l + " cells)", already: "Already fired here", canceled: "Turn undone", confirm: "New game?", sea: "ENEMY SEA", fleet: "YOUR FLEET", enemy: "ENEMY SHIPS",
    you: "You", computerName: "Computer", helpPlacement: "Enter: start   Back: shuffle", helpGame: "D-pad aim  Enter fire  Back undo  Esc new game", helpGameCabinet: "D-pad aim  Enter fire  Back undo  Esc games", helpConfirm: "Enter: yes     Back/Esc: no", helpEnd: "Enter: replay     Back: cancel" }
};
const COLOR = { background: "#06122b", sea: "#0f3a6e", sea2: "#124479", row: "#1d5a98", ship: "#8fa3bd", shipBoard: "#d5e1f0", hit: "#ff5a3c", water: "#9fd6ff", text: "#eaf3ff", soft: "#8ea6c8", accent: "#6fe8df", computer: "#ffd24a", crosshair: "#6fe8df" };
const X0 = 14, Y0 = 96, CELL = 64;                                  // main sea: 6 × 64 = 384 wide, 8 × 64 = 512 high
const MX = 414, MY = 96, MC = 15;                                   // your fleet, small (right column)
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function create(canvas, opts) {
  opts = opts || {};
  const T = TEXTS[opts.language] || TEXTS.en, g = canvas.getContext("2d"), delayIA = opts.delayIA == null ? 800 : opts.delayIA, random = opts.random || Math.random;
  const stock = {
    read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    write(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage unavailable: harmless */ } }
  };
  const sound = (n) => { if (opts.sound) opts.sound(n); };
  canvas.width = L; canvas.height = H;
  let e = B.restore(stock.read(KEY_MATCH) || "") || B.newGame(random);
  let score = { v: 0, d: 0 }; try { const s = JSON.parse(stock.read(KEY_SCORE) || ""); if (s && [s.v, s.d].every(Number.isFinite)) score = s; } catch (err) { /* no score */ }
  let state = e.turns.length ? "game" : "placement", slider = [Math.floor(B.ROWS / 2), Math.floor(B.COLS / 2)], timer = null, message = "", tMessage = 0, scoreCount = false;
  let lastJ = "", lastO = "", flash = null;                          // flash: animation of the last shot { side, r, c, t0 }

  const save = () => stock.write(KEY_MATCH, B.serialize(e));
  const saveScore = () => stock.write(KEY_SCORE, JSON.stringify(score));
  const say = (txt, ms) => { message = txt; tMessage = performance.now() + (ms || 1800); };
  const name = (r, c) => LETTERS[c] + (r + 1);
  const textShot = (t) => (t.result === "water" ? T.water : t.result === "hit" ? T.hit : T.sunk(t.ship.l));

  function checkEnd() {
    if (!e.winner) return false;
    state = "end";
    if (!scoreCount) { scoreCount = e.winner === 1 ? "v" : "d"; score[scoreCount]++; saveScore(); setTimeout(() => sound(e.winner === 1 ? "win" : "lost"), 500); }
    return true;
  }
  function turnComputer() {
    state = "ia"; clearTimeout(timer);
    timer = setTimeout(() => {
      if (state !== "ia") return;
      const t = B.playComputer(e, random); save();
      if (t) { lastO = T.computerName + " " + name(t.r, t.c) + " : " + textShot(t); flash = { camp: "o", r: t.r, c: t.c, t0: performance.now() }; sound("shot"); setTimeout(() => sound(t.result), 220); }
      if (!checkEnd()) state = "game";
    }, delayIA);
  }
  function newMatch() { clearTimeout(timer); e = B.newGame(random); state = "placement"; scoreCount = false; message = ""; lastJ = lastO = ""; flash = null; save(); }

  function action(a) {
    if (state === "confirm") { if (a === "a") newMatch(); else if (a === "b" || a === "menu") state = "game"; return; }
    if (state === "end") {
      if (a === "a") newMatch();
      else if (a === "b") { if (scoreCount) { score[scoreCount]--; scoreCount = false; saveScore(); } B.cancelTurn(e); state = "game"; lastJ = lastO = ""; save(); }
      return;
    }
    if (state === "ia") return;                                         // the computer is aiming: we wait
    if (state === "placement") {
      if (a === "a") { state = "game"; say(T.yours, 1200); sound("start"); }
      else if (a === "b") { B.shuffle(e, random); save(); sound("mix"); }
      return;
    }
    const before = slider.join();
    if (a === "left") slider[1] = Math.max(0, slider[1] - 1);
    else if (a === "right") slider[1] = Math.min(B.COLS - 1, slider[1] + 1);
    else if (a === "up") slider[0] = Math.max(0, slider[0] - 1);
    else if (a === "down") slider[0] = Math.min(B.ROWS - 1, slider[0] + 1);
    if ((a === "left" || a === "right" || a === "up" || a === "down") && slider.join() !== before) sound("move");
    else if (a === "a") {
      const t = B.shoot(e, slider[0], slider[1]);
      if (!t) { say(T.already, 1200); sound("error"); return; }
      lastJ = T.you + " " + name(t.r, t.c) + " : " + textShot(t); lastO = ""; flash = { camp: "j", r: t.r, c: t.c, t0: performance.now() }; save(); sound("shot"); setTimeout(() => sound(t.result), 220);
      if (!checkEnd()) turnComputer();
    } else if (a === "b") { if (B.cancelTurn(e)) { lastJ = lastO = ""; save(); say(T.canceled, 1000); sound("canceled"); } }
    else if (a === "menu") { if (e.turns.length) state = "confirm"; }
  }
  // The restored game may be the computer's turn to play (closed in the middle of its "aiming").
  if (e.winner) { state = "end"; scoreCount = e.winner === 1 ? "v" : "d"; }
  else if (e.turns.length && !e.turns[e.turns.length - 1].o) turnComputer();

  // ---------------- drawing ----------------
  const text = (t, x, y, size, c, align) => { g.fillStyle = c || COLOR.text; g.font = "bold " + size + "px monospace"; g.textAlign = align || "left"; g.fillText(t, x, y); g.textAlign = "left"; };
  const cx = (c) => X0 + c * CELL + CELL / 2, cy = (r) => Y0 + r * CELL + CELL / 2;

  function sea(x0, y0, cs, now) {
    for (let r = 0; r < B.ROWS; r++) for (let c = 0; c < B.COLS; c++) { g.fillStyle = (r + c) % 2 ? COLOR.sea : COLOR.sea2; g.fillRect(x0 + c * cs, y0 + r * cs, cs, cs); }
    g.strokeStyle = COLOR.row; g.lineWidth = 1; g.beginPath();
    for (let r = 0; r <= B.ROWS; r++) { g.moveTo(x0, y0 + r * cs + .5); g.lineTo(x0 + B.COLS * cs, y0 + r * cs + .5); }
    for (let c = 0; c <= B.COLS; c++) { g.moveTo(x0 + c * cs + .5, y0); g.lineTo(x0 + c * cs + .5, y0 + B.ROWS * cs); }
    g.stroke();
  }
  // A ship: rounded hull covering its cells.
  function shell(b, x0, y0, cs, fill, board, margin) {
    const rs = b.cells.map((p) => p[0]), ccs = b.cells.map((p) => p[1]);
    const r0 = Math.min(...rs), r1 = Math.max(...rs), c0 = Math.min(...ccs), c1 = Math.max(...ccs), m = margin;
    const x = x0 + c0 * cs + m, y = y0 + r0 * cs + m, w = (c1 - c0 + 1) * cs - 2 * m, h = (r1 - r0 + 1) * cs - 2 * m, rad = Math.min(w, h) / 2;
    g.beginPath(); g.roundRect(x, y, w, h, rad); g.fillStyle = fill; g.fill(); g.strokeStyle = board; g.lineWidth = Math.max(1, cs / 20); g.stroke();
  }
  function mark(camp, r, c, x0, y0, cs, hit, now, animated) {
    const x = x0 + c * cs + cs / 2, y = y0 + r * cs + cs / 2;
    const k = animated && flash && flash.camp === camp && flash.r === r && flash.c === c ? Math.min(1, (now - flash.t0) / 450) : 1;
    if (hit) {
      g.fillStyle = COLOR.hit; g.beginPath(); g.arc(x, y, cs * 0.3 * (0.4 + 0.6 * k), 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#fff3c0"; g.lineWidth = Math.max(1, cs / 16); g.beginPath(); const d = cs * 0.2; g.moveTo(x - d, y - d); g.lineTo(x + d, y + d); g.moveTo(x + d, y - d); g.lineTo(x - d, y + d); g.stroke();
      if (k < 1) { g.strokeStyle = "rgba(255,200,120," + (1 - k) + ")"; g.lineWidth = 3; g.beginPath(); g.arc(x, y, cs * (0.3 + 0.5 * k), 0, Math.PI * 2); g.stroke(); }
    } else {
      g.fillStyle = COLOR.water; g.beginPath(); g.arc(x, y, cs * 0.1, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "rgba(159,214,255," + (0.9 - 0.6 * k) + ")"; g.lineWidth = Math.max(1, cs / 22); g.beginPath(); g.arc(x, y, cs * (0.16 + 0.26 * k), 0, Math.PI * 2); g.stroke();
    }
  }
  function draw(now) {
    g.fillStyle = COLOR.background; g.fillRect(0, 0, L, H);
    text(T.title, 14, 36, 25, COLOR.accent);
    text(T.score(score.v, score.d), L - 14, 34, 14, COLOR.soft, "right");
    // status line
    let status = T.yours, color = COLOR.text;
    if (state === "placement") { status = T.placement; color = COLOR.accent; }
    else if (state === "ia") { status = T.computer + ".".repeat(1 + Math.floor(now / 350) % 3); color = COLOR.computer; }
    else if (state === "end") { status = e.winner === 1 ? T.win : T.lost; color = e.winner === 1 ? COLOR.accent : COLOR.computer; }
    else if (state === "confirm") { status = T.confirm; color = COLOR.computer; }
    text(status, 14, 62, 17, color);
    text(state === "placement" ? T.fleet : T.sea, 14, 88, 11, COLOR.soft);
    if (message && now < tMessage) text(message, L - 14, 62, 15, COLOR.computer, "right");

    // large sea: the enemy sea (your fleet during placement)
    sea(X0, Y0, CELL, now);
    if (state === "placement") {
      for (const b of e.fleet.j) shell(b, X0, Y0, CELL, COLOR.ship, COLOR.shipBoard, 7);
    } else {
      const gj = B.gridShots(e, "j"), enemy = B.ships(e, "j");
      for (const b of enemy) if (b.sunk || e.winner === 2) shell(b, X0, Y0, CELL, b.sunk ? "rgba(255,90,60,.35)" : "rgba(143,163,189,.35)", b.sunk ? COLOR.hit : COLOR.shipBoard, 7);
      for (let r = 0; r < B.ROWS; r++) for (let c = 0; c < B.COLS; c++) if (gj[r][c]) mark("j", r, c, X0, Y0, CELL, gj[r][c] === 2, now, true);
      if (state === "game" || state === "ia") {                              // crosshair
        const x = X0 + slider[1] * CELL, y = Y0 + slider[0] * CELL, k = 0.5 + 0.5 * Math.sin(now / 160);
        g.strokeStyle = state === "game" ? COLOR.crosshair : COLOR.soft; g.lineWidth = 3 + k; g.strokeRect(x + 3, y + 3, CELL - 6, CELL - 6);
        g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + CELL / 2, y + 10); g.lineTo(x + CELL / 2, y + CELL - 10); g.moveTo(x + 10, y + CELL / 2); g.lineTo(x + CELL - 10, y + CELL / 2); g.stroke();
      }
    }
    // row and column markers
    for (let c = 0; c < B.COLS; c++) text(LETTERS[c], cx(c), Y0 + B.ROWS * CELL + 16, 11, COLOR.soft, "center");
    // right column: your fleet small, then the enemy ships
    text(T.fleet, MX, MY - 8, 10, COLOR.soft);
    sea(MX, MY, MC, now);
    for (const b of e.fleet.j) shell(b, MX, MY, MC, COLOR.ship, COLOR.shipBoard, 2);
    const go = B.gridShots(e, "o");
    for (let r = 0; r < B.ROWS; r++) for (let c = 0; c < B.COLS; c++) if (go[r][c]) mark("o", r, c, MX, MY, MC, go[r][c] === 2, now, true);
    text(T.enemy, MX, MY + B.ROWS * MC + 26, 10, COLOR.soft);
    const bat = B.ships(e, "j");
    bat.forEach((b, i) => { for (let k = 0; k < b.l; k++) { g.fillStyle = b.sunk ? COLOR.hit : COLOR.ship; g.fillRect(MX + k * 17, MY + B.ROWS * MC + 36 + i * 20, 15, 12); } });
    // last shots and help
    text(lastJ, 14, 668, 13, COLOR.text); text(lastO, 14, 688, 13, COLOR.computer);
    const help = state === "confirm" ? T.helpConfirm : state === "end" ? T.helpEnd : state === "placement" ? T.helpPlacement : opts.cabinet ? T.helpGameCabinet : T.helpGame;
    text(help, L / 2, 710, state === "game" || state === "ia" ? 10 : 12, COLOR.soft, "center");
  }
  let active = true;
  function loop(t) { if (!active) return; draw(t); requestAnimationFrame(loop); }
  requestAnimationFrame(loop);

  return {
    FORMAT, L, H, action, state: () => ({ state, slider: slider.slice(), turns: e.turns.length, winner: e.winner, score: Object.assign({}, score), lastJ, lastO }),
    match: () => e, stop() { active = false; clearTimeout(timer); }
  };
}

scope.BattleshipScreen = { create, FORMAT, L, H };
if (typeof module !== "undefined") module.exports = scope.BattleshipScreen;
})(typeof window === "undefined" ? globalThis : window);
