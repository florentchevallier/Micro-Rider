"use strict";
/* =====================================================================
   CHAIN FOUR: game screen ("square" format: 520 × 626) drawn on a canvas.
   Driven by actions (see inputs.js): left / right choose the column, down or a drops the piece,
   b undoes the last turn, menu offers a new game. No time limit; the game is saved.
   ===================================================================== */
(function (scope) {

const A4 = scope.Chain4;
const L = 520, H = 626;                                           // logical size of the screen (same ratio as the square cabinet screen)
const FORMAT = "square";
const KEY_MATCH = "micro-rider.game.chain4", KEY_SCORE = "micro-rider.game.chain4.score";
const TEXTS = {
  en: { title: "CHAIN FOUR", score: (v, d, n) => "You " + v + "  ·  CPU " + d + (n ? "  ·  Draw " + n : ""), yours: "Your turn", computer: "Computer is thinking", win: "You win!", lost: "You lose…", tie: "Draw",
    confirm: "New game?", full: "Column full", canceled: "Move undone",
    helpGame: "◀ ▶ column   ▼/Enter drop   ⌫ undo   Esc new game", helpGameCabinet: "◀ ▶ column   ▼/Enter drop   ⌫ undo   Esc games", helpConfirm: "Enter: yes     Back/Esc: no", helpEnd: "Enter: play again     Back: undo" },
  fr: { title: "CHAIN FOUR", score: (v, d, n) => "You " + v + "  ·  Computer " + d + (n ? "  ·  Draw " + n : ""), yours: "Your turn", computer: "The computer is thinking", win: "You win!", lost: "Lost…", tie: "Draw",
    confirm: "New game?", full: "Column full", canceled: "Move undone",
    helpGame: "◀ ▶ column   ▼/Enter drop   ⌫ undo   Esc new game", helpGameCabinet: "◀ ▶ column   ▼/Enter drop   ⌫ undo   Esc games", helpConfirm: "Enter: yes     Back/Esc: no", helpEnd: "Enter: replay     Back: cancel" }
};
const COLOR = { background: "#06122b", board: "#1d3f8f", boardBoard: "#122a66", hole: "#07102a", human: "#c2305a", humanLight: "#e8688b", computer: "#ffd24a", computerLight: "#fff0a0", text: "#eaf3ff", soft: "#8ea6c8", accent: "#6fe8df" };
const X0 = 20, Y0 = 146, CELL = 68, R = 28;                       // board: 7 × 68 = 476 wide, 6 × 68 = 408 high

function create(canvas, opts) {
  opts = opts || {};
  const T = TEXTS[opts.language] || TEXTS.en, g = canvas.getContext("2d"), delayIA = opts.delayIA == null ? 650 : opts.delayIA, random = opts.random || Math.random;
  const stock = {
    read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    write(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage unavailable: harmless */ } }
  };
  const sound = (n) => { if (opts.sound) opts.sound(n); };
  canvas.width = L; canvas.height = H;
  let e = A4.restore(stock.read(KEY_MATCH) || "") || A4.newGame();
  let score = { v: 0, d: 0, n: 0 }; try { const s = JSON.parse(stock.read(KEY_SCORE) || ""); if (s && [s.v, s.d, s.n].every(Number.isFinite)) score = s; } catch (err) { /* no score */ }
  let state = "game", column = 3, anim = null, timer = null, message = "", tMessage = 0, scoreCount = null;

  const save = () => { stock.write(KEY_MATCH, A4.serialize(e)); };
  const saveScore = () => stock.write(KEY_SCORE, JSON.stringify(score));
  const say = (txt, ms) => { message = txt; tMessage = performance.now() + (ms || 1800); };

  const keyScore = () => (e.winner === A4.HUMAN ? "v" : e.winner === A4.COMPUTER ? "d" : "n");
  function checkEnd() {
    if (!(e.winner || e.tie)) return false;
    state = "end";
    if (!scoreCount) { scoreCount = keyScore(); score[scoreCount]++; saveScore(); sound(e.winner === A4.HUMAN ? "win" : e.winner === A4.COMPUTER ? "lost" : "tie"); }
    return true;
  }
  // Places a piece with a falling animation; `after` is called when it hits the bottom.
  function drop(c, after) {
    const j = A4.turn(e), pos = A4.play(e, c); if (!pos) return false;
    anim = { c, r: pos.r, j, y: Y0 - CELL, v: 0, after }; sound("drop");
    save(); return true;
  }
  function turnComputer() {
    state = "ia"; clearTimeout(timer);
    timer = setTimeout(() => {
      if (state !== "ia") return;
      const c = A4.moveComputer(e, random); if (c < 0) { checkEnd(); return; }
      drop(c, () => { if (!checkEnd()) state = "game"; });
    }, delayIA);
  }
  function newMatch() { clearTimeout(timer); e = A4.newGame(); anim = null; state = "game"; scoreCount = null; message = ""; save(); }

  function action(a) {
    if (a === "left") { const c = Math.max(0, column - 1); if (c !== column) sound("move"); column = c; return; }
    if (a === "right") { const c = Math.min(A4.COLS - 1, column + 1); if (c !== column) sound("move"); column = c; return; }
    if (anim) return;                                                  // a piece is falling
    if (state === "confirm") { if (a === "a" || a === "down") newMatch(); else if (a === "b" || a === "menu") state = "game"; return; }
    if (state === "end") {
      if (a === "a" || a === "down") newMatch();
      else if (a === "b") { if (scoreCount) { score[scoreCount]--; scoreCount = null; saveScore(); } A4.cancelTurn(e); state = "game"; save(); }
      return;
    }
    if (state === "ia") return;                                         // the computer is thinking: we wait
    if (a === "a" || a === "down") {
      if (A4.rowFree(e, column) < 0) { say(T.full); sound("error"); return; }
      drop(column, () => { if (!checkEnd()) turnComputer(); });
    } else if (a === "b") { if (A4.cancelTurn(e)) { save(); say(T.canceled, 1000); sound("canceled"); } }
    else if (a === "menu") { if (e.history.length) state = "confirm"; }
  }
  // The restored game may be the computer's turn to play (closed in the middle of its "thinking").
  if (e.winner || e.tie) { state = "end"; scoreCount = keyScore(); } else if (A4.turn(e) === A4.COMPUTER) turnComputer();

  // ---------------- drawing ----------------
  const text = (t, x, y, size, c, align) => { g.fillStyle = c || COLOR.text; g.font = "bold " + size + "px monospace"; g.textAlign = align || "left"; g.fillText(t, x, y); g.textAlign = "left"; };
  const cx = (c) => X0 + c * CELL + CELL / 2, cy = (r) => Y0 + r * CELL + CELL / 2;
  function piece(x, y, j, flash) {
    const light = j === A4.HUMAN ? COLOR.humanLight : COLOR.computerLight, base = j === A4.HUMAN ? COLOR.human : COLOR.computer;
    const grad = g.createRadialGradient(x - 8, y - 9, 3, x, y, R); grad.addColorStop(0, light); grad.addColorStop(1, base);
    g.fillStyle = grad; g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.fill();
    g.strokeStyle = flash ? "#ffffff" : "rgba(0,0,0,.35)"; g.lineWidth = flash ? 4 : 2; g.beginPath(); g.arc(x, y, R - 1, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.28)"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, R - 8, 0.9 * Math.PI, 1.5 * Math.PI); g.stroke();
  }
  function draw(now) {
    g.fillStyle = COLOR.background; g.fillRect(0, 0, L, H);
    text(T.title, 20, 44, 30, COLOR.accent);
    text(T.score(score.v, score.d, score.n), L - 20, 40, 15, COLOR.soft, "right");
    // status line
    let status = T.yours, color = COLOR.text;
    if (state === "ia") { status = T.computer + ".".repeat(1 + Math.floor(now / 350) % 3); color = COLOR.computer; }
    else if (state === "end") { status = e.winner === A4.HUMAN ? T.win : e.winner === A4.COMPUTER ? T.lost : T.tie; color = e.winner === A4.HUMAN ? COLOR.accent : e.winner === A4.COMPUTER ? COLOR.computer : COLOR.soft; }
    else if (state === "confirm") { status = T.confirm; color = COLOR.computer; }
    else if (message && now < tMessage) { status = message; color = COLOR.computer; }
    text(status, L / 2, 86, 24, color, "center");
    // column arrow
    if (state === "game" || state === "ia") {
      const x = cx(column), dy = Math.sin(now / 260) * 3;
      g.fillStyle = state === "game" ? COLOR.humanLight : COLOR.soft; g.beginPath(); g.moveTo(x - 15, 106 + dy); g.lineTo(x + 15, 106 + dy); g.lineTo(x, 134 + dy); g.fill();
    }
    // pieces already placed (except the falling one), then the board with holes drawn over them
    const winning = e.row ? new Set(e.row.map(([r, c]) => r + "," + c)) : null, blink = Math.floor(now / 300) % 2 === 0;
    for (let r = 0; r < A4.ROWS; r++) for (let c = 0; c < A4.COLS; c++) {
      const j = e.grid[r][c]; if (!j || (anim && anim.r === r && anim.c === c)) continue;
      piece(cx(c), cy(r), j, winning && winning.has(r + "," + c) && blink);
    }
    if (anim) piece(cx(anim.c), anim.y, anim.j, false);
    g.fillStyle = COLOR.board; g.strokeStyle = COLOR.boardBoard; g.lineWidth = 4;
    g.beginPath(); g.rect(X0, Y0, A4.COLS * CELL, A4.ROWS * CELL);
    for (let r = 0; r < A4.ROWS; r++) for (let c = 0; c < A4.COLS; c++) { g.moveTo(cx(c) + R, cy(r)); g.arc(cx(c), cy(r), R, 0, Math.PI * 2, true); }
    g.fill("evenodd"); g.stroke();
    for (let r = 0; r < A4.ROWS; r++) for (let c = 0; c < A4.COLS; c++) { g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = 2; g.beginPath(); g.arc(cx(c), cy(r), R, 0, Math.PI * 2); g.stroke(); }
    // bottom of the screen: help
    const help = state === "confirm" ? T.helpConfirm : state === "end" ? T.helpEnd : opts.cabinet ? T.helpGameCabinet : T.helpGame;
    text(help, L / 2, 598, state === "game" || state === "ia" ? 12 : 14, COLOR.soft, "center");
  }
  let last = performance.now();
  function step(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (anim) {
      anim.v += 2600 * dt; anim.y += anim.v * dt; const but = cy(anim.r);
      if (anim.y >= but) { anim.y = but; const f = anim.after; anim = null; sound("keyBackground"); f && f(); }
    }
    draw(now);
  }
  let active = true;
  function loop(t) { if (!active) return; step(t); requestAnimationFrame(loop); }
  requestAnimationFrame(loop);

  return {
    FORMAT, L, H, action, state: () => ({ state, column, turn: A4.turn(e), history: e.history.slice(), winner: e.winner, tie: e.tie, enFall: !!anim, score: Object.assign({}, score) }),
    match: () => e, stop() { active = false; clearTimeout(timer); }
  };
}

scope.Chain4Screen = { create, FORMAT, L, H };
if (typeof module !== "undefined") module.exports = scope.Chain4Screen;
})(typeof window === "undefined" ? globalThis : window);
