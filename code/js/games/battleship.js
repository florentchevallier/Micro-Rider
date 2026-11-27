"use strict";
/* =====================================================================
   BATTLESHIP: pure logic (6 columns × 8 rows grid, four ships of 4, 3, 3 and 2 cells), no browser dependency.
   The player ("j") fires first; one shot each per turn. Fleets are placed at random (`shuffle` redraws
   the player's fleet as long as the game has not started). The computer ("o") is clever but beatable: it fires in a checkerboard
   pattern while searching, then probes around hits (extending the line as soon as two hits are aligned).
   No time constraint. The game is fully described by the two fleets and the list of turns (easy undo).
   ===================================================================== */
(function (scope) {

// Field size and fleet: the only settings to change for a larger field (the screen draws from COLS and ROWS).
const COLS = 6, ROWS = 8, SIZES = [4, 3, 3, 2];

// Places the fleet at random: [{ l, cells: [[r, c], ...] }, ...]. Ships may touch but not overlap.
function placeFleet(random) {
  random = random || Math.random;
  for (;;) {
    const taken = new Set(), fleet = [];
    let ok = true;
    for (const l of SIZES) {
      let pose = null;
      for (let trial = 0; trial < 200 && !pose; trial++) {
        const horiz = random() < 0.5, r = Math.floor(random() * (horiz ? ROWS : ROWS - l + 1)), c = Math.floor(random() * (horiz ? COLS - l + 1 : COLS));
        const cells = Array.from({ length: l }, (_, k) => (horiz ? [r, c + k] : [r + k, c]));
        if (cells.every(([a, b]) => !taken.has(a + "," + b))) pose = cells;
      }
      if (!pose) { ok = false; break; }
      pose.forEach(([a, b]) => taken.add(a + "," + b)); fleet.push({ l, cells: pose });
    }
    if (ok) return fleet;
  }
}

function newGame(random) {
  return { fleet: { j: placeFleet(random), o: placeFleet(random) }, turns: [], winner: 0 };      // turns: [{ j: [r, c], o: [r, c] | null }]
}
// Before the first shot, the player may redraw their fleet (and only theirs).
function shuffle(e, random) { if (e.turns.length) return false; e.fleet.j = placeFleet(random); return true; }

// Shots fired BY `who` ("j" or "o") against the opposing fleet, in order.
const shotsDe = (e, that) => { const l = []; for (const t of e.turns) if (t[that]) l.push(t[that]); return l; };
const target = (that) => (that === "j" ? "o" : "j");          // the fleet targeted by "who"

// 8 × 8 grid of the shots of `who`: 0 unknown, 1 miss, 2 hit.
function gridShots(e, that) {
  const g = Array.from({ length: ROWS }, () => Array(COLS).fill(0)), occupies = new Set();
  for (const b of e.fleet[target(that)]) for (const [r, c] of b.cells) occupies.add(r + "," + c);
  for (const [r, c] of shotsDe(e, that)) g[r][c] = occupies.has(r + "," + c) ? 2 : 1;
  return g;
}
// Ships of the fleet targeted by `who`: { l, cells, sunk }.
function ships(e, that) {
  const g = gridShots(e, that);
  return e.fleet[target(that)].map((b) => ({ l: b.l, cells: b.cells, sunk: b.cells.every(([r, c]) => g[r][c] === 2) }));
}
const inGrid = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS;

function checkEnd(e) {
  e.winner = ships(e, "j").every((b) => b.sunk) ? 1 : ships(e, "o").every((b) => b.sunk) ? 2 : 0;
  return e.winner;
}
// Result of the last shot of `who`: { r, c, result: "miss" | "hit" | "sunk", ship? }
function lastShot(e, that) {
  const l = shotsDe(e, that); if (!l.length) return null;
  const [r, c] = l[l.length - 1], g = gridShots(e, that);
  if (g[r][c] === 1) return { r, c, result: "water" };
  const b = ships(e, that).find((x) => x.cells.some(([a, d]) => a === r && d === c));
  return { r, c, result: b.sunk ? "sunk" : "hit", ship: b };
}

// Player shot at (r, c): null if impossible (cell already played, game over, or the computer's turn).
function shoot(e, r, c) {
  if (e.winner || !inGrid(r, c)) return null;
  const last = e.turns[e.turns.length - 1];
  if (last && !last.o && !e.winner) return null;                // the computer has not answered yet
  if (gridShots(e, "j")[r][c]) return null;
  e.turns.push({ j: [r, c], o: null });
  checkEnd(e);
  return lastShot(e, "j");
}

// Computer's choice (without playing): [r, c].
function moveComputer(e, random) {
  random = random || Math.random;
  const g = gridShots(e, "o"), sunk = new Set();
  for (const b of ships(e, "o")) if (b.sunk) b.cells.forEach(([r, c]) => sunk.add(r + "," + c));
  const keys = []; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (g[r][c] === 2 && !sunk.has(r + "," + c)) keys.push([r, c]);
  const hit = (r, c) => inGrid(r, c) && g[r][c] === 2 && !sunk.has(r + "," + c);
  let candidates = [];
  if (keys.length) {
    const score = new Map();
    for (const [r, c] of keys) for (const [dr, dc] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const rr = r + dr, cc = c + dc; if (!inGrid(rr, cc) || g[rr][cc]) continue;
      const k = rr + "," + cc; score.set(k, (score.get(k) || 0) + 1 + (hit(r - dr, c - dc) ? 10 : 0));     // extends a line of hits
    }
    const max = Math.max(...score.values());
    candidates = [...score].filter(([, s]) => s === max).map(([k]) => k.split(",").map(Number));
  } else {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (!g[r][c] && (r + c) % 2 === 0) candidates.push([r, c]);      // checkerboard: any fleet (≥ 2 cells) is hit by it
    if (!candidates.length) for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (!g[r][c]) candidates.push([r, c]);
  }
  return candidates.length ? candidates[Math.floor(random() * candidates.length)] : null;
}
// Computer's turn: chooses, plays and returns the result (null if it is not its turn).
function playComputer(e, random) {
  const last = e.turns[e.turns.length - 1];
  if (e.winner || !last || last.o) return null;
  const c = moveComputer(e, random); if (!c) return null;
  last.o = c; checkEnd(e);
  return lastShot(e, "o");
}
// Undoes the last full turn (or just the player's shot if the computer has not answered yet).
function cancelTurn(e) { if (!e.turns.length) return false; e.turns.pop(); e.winner = 0; checkEnd(e); return true; }

function serialize(e) { return JSON.stringify({ v: 1, j: e.fleet.j.map((b) => b.cells), o: e.fleet.o.map((b) => b.cells), t: e.turns }); }
// Restores a saved game; null if the text is invalid.
function restore(txt) {
  try {
    const d = JSON.parse(txt); if (!d || d.v !== 1) return null;
    const fleet = (list) => {
      if (!Array.isArray(list) || list.length !== SIZES.length) return null;
      const seen = new Set(), res = [];
      for (let i = 0; i < list.length; i++) {
        const cells = list[i]; if (!Array.isArray(cells) || cells.length !== SIZES[i]) return null;
        for (const p of cells) { if (!Array.isArray(p) || !Number.isInteger(p[0]) || !Number.isInteger(p[1]) || !inGrid(p[0], p[1]) || seen.has(p[0] + "," + p[1])) return null; seen.add(p[0] + "," + p[1]); }
        res.push({ l: SIZES[i], cells: cells.map((p) => [p[0], p[1]]) });
      }
      return res;
    };
    const fj = fleet(d.j), fo = fleet(d.o); if (!fj || !fo || !Array.isArray(d.t)) return null;
    const turns = [], vj = new Set(), vo = new Set();
    for (const t of d.t) {
      const ok = (p) => Array.isArray(p) && Number.isInteger(p[0]) && Number.isInteger(p[1]) && inGrid(p[0], p[1]);
      if (!t || !ok(t.j) || (t.o !== null && !ok(t.o)) || vj.has(t.j.join())) return null; vj.add(t.j.join());
      if (t.o) { if (vo.has(t.o.join())) return null; vo.add(t.o.join()); }
      turns.push({ j: [t.j[0], t.j[1]], o: t.o ? [t.o[0], t.o[1]] : null });
    }
    const e = { fleet: { j: fj, o: fo }, turns, winner: 0 }; checkEnd(e); return e;
  } catch (err) { return null; }
}

const Battleship = { COLS, ROWS, SIZES, placeFleet, newGame, shuffle, shotsDe, gridShots, ships, shoot, lastShot, moveComputer, playComputer, cancelTurn, checkEnd, serialize, restore };
scope.Battleship = Battleship;
if (typeof module !== "undefined") module.exports = Battleship;
})(typeof window === "undefined" ? globalThis : window);
