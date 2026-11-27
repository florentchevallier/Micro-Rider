// Battleship: placement, shots, computer, undo, save. Run: node test_bataille.js
const B = require("../code/js/games/battleship.js");
let ok = 0, ko = 0;
const t = (n, c, d) => { if (c) ok++; else { ko++; console.log("KO  " + n, d === undefined ? "" : JSON.stringify(d)); } };
const seed = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

// placement: always valid, no overlap, inside the grid
let bon = true;
for (let i = 0; i < 500; i++) {
  const f = B.placeFleet(seed(i + 1)), seen = new Set();
  if (f.map((b) => b.l).join() !== B.SIZES.join()) bon = false;
  for (const b of f) {
    if (b.cells.length !== b.l) bon = false;
    const rs = b.cells.map((p) => p[0]), cs = b.cells.map((p) => p[1]);
    if (!(new Set(rs).size === 1 || new Set(cs).size === 1)) bon = false;                   // aligned
    const cont = (a) => Math.max(...a) - Math.min(...a) === a.length - 1; if (!(cont(rs) || new Set(rs).size === 1) || !(cont(cs) || new Set(cs).size === 1)) bon = false;
    for (const [r, c] of b.cells) { if (r < 0 || r >= B.ROWS || c < 0 || c >= B.COLS || seen.has(r + "," + c)) bon = false; seen.add(r + "," + c); }
  }
}
t("placement: 500 valid fleets (size, alignment, grid, no overlap)", bon);
t("field 6 × 8, 4 ships (4, 3, 3, 2)", B.COLS === 6 && B.ROWS === 8 && B.SIZES.join() === "4,3,3,2");
const h = seed(7); const f1 = B.placeFleet(h), f2 = B.placeFleet(h);
t("two successive draws differ", JSON.stringify(f1) !== JSON.stringify(f2));

// player shots
let e = B.newGame(seed(3));
const b0 = e.fleet.o[3].cells[0];       // 2-cell ship
let r = B.shoot(e, b0[0], b0[1]);
t("shot at a ship: hit", r && r.result === "hit", r);
t("shot while the computer has not replied: refused", B.shoot(e, 0, 0) === null);
t("the computer replies", B.playComputer(e, seed(5)) !== null && e.turns[0].o);
t("same cell twice: refused", B.shoot(e, b0[0], b0[1]) === null);
const b1 = e.fleet.o[3].cells[1]; r = B.shoot(e, b1[0], b1[1]);
t("last cell of the ship: sunk", r && r.result === "sunk" && r.ship.l === 2, r);
B.playComputer(e, seed(6));
let empty = null; for (let a = 0; a < B.ROWS && !empty; a++) for (let c = 0; c < B.COLS; c++) if (!B.gridShots(e, "j")[a][c] && !e.fleet.o.some((b) => b.cells.some((p) => p[0] === a && p[1] === c))) { empty = [a, c]; break; }
r = B.shoot(e, empty[0], empty[1]); t("empty cell: miss", r && r.result === "water", r);
t("off the grid: refused", B.shoot(e, -1, 0) === null && B.shoot(e, 0, B.COLS) === null);

// undo
const n = e.turns.length; B.cancelTurn(e); t("undo: removes a turn", e.turns.length === n - 1);
t("shuffle refused after the first shot", B.shuffle(e) === false);
let e2 = B.newGame(seed(9)); const before = JSON.stringify(e2.fleet.j); t("shuffle before playing: changes the player\'s fleet", B.shuffle(e2, seed(10)) && JSON.stringify(e2.fleet.j) !== before);

// player victory: we fire at all the enemy cells
e = B.newGame(seed(11)); const targets = e.fleet.o.flatMap((b) => b.cells);
for (const [a, c] of targets) { B.shoot(e, a, c); if (!e.winner) B.playComputer(e, seed(a * 10 + c)); }
t("all enemy ships hit: the player wins", e.winner === 1, e.winner);
t("no more shots after the end", B.shoot(e, 0, 0) === null);
B.cancelTurn(e); t("undo the victory: the game resumes", e.winner === 0);

// computer: full games against a random player, never the same cell twice, always finishes
let long = [], allBon = true;
for (let i = 0; i < 200; i++) {
  const g = seed(100 + i), p = B.newGame(g), remaining = []; for (let a = 0; a < B.ROWS; a++) for (let c = 0; c < B.COLS; c++) remaining.push([a, c]);
  for (let k = remaining.length - 1; k > 0; k--) { const m = Math.floor(g() * (k + 1)); [remaining[k], remaining[m]] = [remaining[m], remaining[k]]; }
  let ti = 0; while (!p.winner && ti < remaining.length) { B.shoot(p, ...remaining[ti++]); if (!p.winner) { if (!B.playComputer(p, g)) { allBon = false; break; } } }
  const so = B.shotsDe(p, "o").map((x) => x.join()); if (new Set(so).size !== so.length) allBon = false;
  if (!p.winner) allBon = false; long.push(B.shotsDe(p, "o").length);
}
t("200 games: the computer never replays a cell and the game ends", allBon);
// computer level alone against a random fleet (player who does not shoot): shots needed to sink everything
let sum = 0, sumRandom = 0;
for (let i = 0; i < 300; i++) {
  const g = seed(500 + i), p = B.newGame(g); p.turns.push({ j: [0, 0], o: null }); let k = 0;
  while (!p.winner && k < 60) { p.turns[p.turns.length - 1].o = B.moveComputer(p, g); k++; B.checkEnd(p); if (!p.winner) p.turns.push({ j: [0, 0], o: null }); }
  sum += k;
  const all = []; for (let a = 0; a < B.ROWS; a++) for (let c = 0; c < B.COLS; c++) all.push([a, c]);
  for (let q = all.length - 1; q > 0; q--) { const m = Math.floor(g() * (q + 1)); [all[q], all[m]] = [all[m], all[q]]; }
  const cells = new Set(p.fleet.j.flatMap((b) => b.cells.map((x) => x.join()))); let remaining = cells.size, n2 = 0; for (const x of all) { n2++; if (cells.has(x.join()) && --remaining === 0) break; } sumRandom += n2;
}
const avg = sum / 300, avgH = sumRandom / 300;
t("smart computer: fewer shots than pure chance (" + avg.toFixed(1) + " contre " + avgH.toFixed(1) + ") but not perfect", avg < avgH - 4 && avg > 16, { avg, avgH });

// search: after a hit, the next shot is adjacent
e = B.newGame(seed(21)); const target0 = e.fleet.j[0].cells[1];
e.turns.push({ j: [0, 0], o: target0 }); const pt = B.moveComputer(e, seed(2));
t("after a hit, the computer shoots nearby", Math.abs(pt[0] - target0[0]) + Math.abs(pt[1] - target0[1]) === 1, pt);
const cs = e.fleet.j[0].cells, horiz = cs[0][0] === cs[1][0];
e = B.newGame(seed(21)); e.turns.push({ j: [0, 0], o: cs[1] }, { j: [0, 1], o: cs[2] });
const followUp = B.moveComputer(e, seed(2)); t("two aligned hits: it extends the line", horiz ? followUp[0] === cs[1][0] : followUp[1] === cs[1][1], { followUp, cs });
// ship sunk: no more searching around
e = B.newGame(seed(22)); const small = e.fleet.j[3].cells; e.turns.push({ j: [0, 0], o: small[0] }, { j: [0, 1], o: small[1] });
const after = B.moveComputer(e, seed(4)); t("ship sunk: back to the checkerboard hunt (or search around another hit ship)", (after[0] + after[1]) % 2 === 0);

// save
e = B.newGame(seed(31)); B.shoot(e, 0, 0); B.playComputer(e, seed(1)); B.shoot(e, 1, 1);
const s = B.serialize(e), e3 = B.restore(s); t("save: identical round trip", e3 && B.serialize(e3) === s);
t("invalid save refused", B.restore("") === null && B.restore("{}") === null && B.restore(s.replace('"v":1', '"v":2')) === null && B.restore(s.replace("[[0,0],", "[[9,9],")) === null);
console.log(ok + " OK, " + ko + " KO");
