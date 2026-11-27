"use strict";
/* =====================================================================
   CHAIN FOUR: pure logic of the line-up game (7 columns × 6 rows), no browser dependency.
   The player is "1", the computer "2". No time constraint: the game waits, and is saved / restored as is.
   The opponent is deliberately simple (depth 3, with some randomness between equivalent moves).
   ===================================================================== */
(function (scope) {

const COLS = 7, ROWS = 6, HUMAN = 1, COMPUTER = 2;

function newGame() {
  return { grid: Array.from({ length: ROWS }, () => Array(COLS).fill(0)), history: [], winner: 0, row: null, tie: false };
}
const copy = (e) => ({ grid: e.grid.map((r) => r.slice()), history: e.history.slice(), winner: e.winner, row: e.row, tie: e.tie });
const turn = (e) => (e.history.length % 2 === 0 ? HUMAN : COMPUTER);            // the player starts
const rowFree = (e, c) => { for (let r = ROWS - 1; r >= 0; r--) if (!e.grid[r][c]) return r; return -1; };
const columnsPlayable = (e) => (e.winner || e.tie ? [] : [...Array(COLS).keys()].filter((c) => rowFree(e, c) >= 0));

// Four pieces in a row through (r, c): returns the 4 cells, or null.
function alignment(g, r, c) {
  const v = g[r][c]; if (!v) return null;
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const cells = [[r, c]];
    for (const s of [1, -1]) for (let k = 1; k < 4; k++) {
      const rr = r + dr * k * s, cc = c + dc * k * s;
      if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS || g[rr][cc] !== v) break;
      cells.push([rr, cc]);
    }
    if (cells.length >= 4) return cells;
  }
  return null;
}

// Places a piece in column c for the player whose turn it is. Returns { r, c } or null if impossible.
function play(e, c) {
  if (e.winner || e.tie || c < 0 || c >= COLS) return null;
  const r = rowFree(e, c); if (r < 0) return null;
  const j = turn(e); e.grid[r][c] = j; e.history.push(c);
  const al = alignment(e.grid, r, c);
  if (al) { e.winner = j; e.row = al; } else if (e.history.length === COLS * ROWS) e.tie = true;
  return { r, c };
}
// Undoes the last move (only one). Returns true if something was undone.
function cancelUn(e) {
  if (!e.history.length) return false;
  const c = e.history.pop(), r = rowFree(e, c) + 1;
  e.grid[r][c] = 0; e.winner = 0; e.row = null; e.tie = false; return true;
}
// Undoes a "turn": the computer's move then the player's (or only the player's if they won / if the computer has not played).
function cancelTurn(e) {
  if (!e.history.length) return false;
  if (turn(e) === HUMAN && e.history.length >= 2) { cancelUn(e); cancelUn(e); return true; }
  return cancelUn(e);
}

// ---- opponent ----
const ORDER = [3, 2, 4, 1, 5, 0, 6];                                              // preference for the center
function evaluate(g, j) {                                                          // static score from the point of view of j
  const adv = j === HUMAN ? COMPUTER : HUMAN; let s = 0;
  for (let r = 0; r < ROWS; r++) if (g[r][3] === j) s += 3; else if (g[r][3] === adv) s -= 3;
  const fen = (cells) => {
    let a = 0, b = 0; for (const [r, c] of cells) { if (g[r][c] === j) a++; else if (g[r][c] === adv) b++; }
    if (a && b) return 0; if (a === 3) return 5; if (a === 2) return 2; if (b === 3) return -6; if (b === 2) return -2; return 0;
  };
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const cells = []; for (let k = 0; k < 4; k++) { const rr = r + dr * k, cc = c + dc * k; if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) break; cells.push([rr, cc]); }
    if (cells.length === 4) s += fen(cells);
  }
  return s;
}
function negamax(e, depth, alpha, beta, j) {
  if (e.winner) return e.winner === j ? 10000 + depth : -10000 - depth;
  if (e.tie || depth === 0) return evaluate(e.grid, j);
  let best = -Infinity;
  for (const c of ORDER) {
    if (rowFree(e, c) < 0) continue;
    play(e, c); const v = -negamax(e, depth - 1, -beta, -alpha, j === COMPUTER ? HUMAN : COMPUTER); cancelUn(e);
    if (v > best) best = v; if (v > alpha) alpha = v; if (alpha >= beta) break;
  }
  return best;
}
// Computer move: wins if it can, otherwise blocks, otherwise depth 3; random among equivalent moves.
function moveComputer(e, random) {
  const rnd = random || Math.random, j = turn(e), free = columnsPlayable(e); if (!free.length) return -1;
  const w = copy(e); let notes = [];
  for (const c of free) { play(w, c); const v = w.winner === j ? 100000 : -negamax(w, 2, -Infinity, Infinity, j === COMPUTER ? HUMAN : COMPUTER); cancelUn(w); notes.push([c, v]); }
  const max = Math.max(...notes.map((n) => n[1])), good = notes.filter((n) => n[1] >= max - 1).map((n) => n[0]);
  return good[Math.floor(rnd() * good.length)];
}

function serialize(e) { return JSON.stringify({ v: 1, history: e.history }); }
function restore(text) {
  try {
    const d = JSON.parse(text); if (!d || d.v !== 1 || !Array.isArray(d.history) || d.history.length > COLS * ROWS) return null;
    const e = newGame(); for (const c of d.history) { if (!Number.isInteger(c) || !play(e, c)) return null; }
    return e;
  } catch (err) { return null; }
}

scope.Chain4 = { COLS, ROWS, HUMAN, COMPUTER, newGame, copy, turn, play, cancelUn, cancelTurn, rowFree, columnsPlayable, moveComputer, serialize, restore };
if (typeof module !== "undefined") module.exports = scope.Chain4;
})(typeof window === "undefined" ? globalThis : window);
