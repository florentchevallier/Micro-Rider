const A = require('../code/js/games/chain4.js');
let ok = 0, ko = 0;
const t = (name, c, d) => { if (c) { ok++; console.log('OK  ' + name); } else { ko++; console.log('KO  ' + name + '   -> ' + d); } };
const match = (moves) => { const e = A.newGame(); for (const c of moves) A.play(e, c); return e; };

t('empty grid 6×7, the human starts', A.newGame().grid.length === 6 && A.newGame().grid[0].length === 7 && A.turn(A.newGame()) === A.HUMAN);
t('a piece falls to the bottom of the column', (() => { const e = match([3]); return e.grid[5][3] === 1; })());
t('the next piece stacks and the turn passes', (() => { const e = match([3, 3]); return e.grid[4][3] === 2 && A.turn(e) === 1; })());
t('horizontal: 4 player pieces', match([0, 0, 1, 1, 2, 2, 3]).winner === 1);
t('vertical: 4 player pieces', match([0, 1, 0, 1, 0, 1, 0]).winner === 1);
t('diagonale montante', match([0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]).winner === 1);
t('diagonale descendante', match([6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3]).winner === 1);
t('the winning row contains 4 cells', match([0, 0, 1, 1, 2, 2, 3]).row.length >= 4);
t('computer victory (player 2)', match([0, 1, 0, 1, 2, 1, 2, 1]).winner === 2);
t('no more moves possible after the victory', (() => { const e = match([0, 0, 1, 1, 2, 2, 3]); return A.play(e, 4) === null && A.columnsPlayable(e).length === 0; })());
t('full column refused', (() => { const e = match([0, 0, 0, 0, 0, 0]); return A.play(e, 0) === null && !A.columnsPlayable(e).includes(0); })());
t('draw: full grid (42 moves) with no winner', (() => {
  for (let k = 0; k < 20000; k++) { const e = A.newGame(); while (!e.winner && !e.tie) { const l = A.columnsPlayable(e); A.play(e, l[Math.floor(Math.random() * l.length)]); }
    if (e.tie) return e.history.length === 42 && !e.winner && A.columnsPlayable(e).length === 0 && A.restore(A.serialize(e)).tie; }
  return 'no draw found at random';
})());
t('undo a move', (() => { const e = match([3, 4]); A.cancelUn(e); return e.grid[5][4] === 0 && e.history.length === 1 && A.turn(e) === 2; })());
t('undo a turn: computer move + player move', (() => { const e = match([3, 4]); A.cancelTurn(e); return e.history.length === 0; })());
t('undo after a player victory: a single move, the game resumes', (() => { const e = match([0, 0, 1, 1, 2, 2, 3]); A.cancelTurn(e); return e.winner === 0 && e.history.length === 6; })());
t('undo on an empty grid: nothing', !A.cancelTurn(A.newGame()));
t('save / resume identical', (() => { const e = match([3, 2, 4, 4, 5]); const r = A.restore(A.serialize(e)); return r && JSON.stringify(r.grid) === JSON.stringify(e.grid) && A.turn(r) === A.turn(e); })());
t('resume: invalid data refused', A.restore('{"v":1,"history":[9]}') === null && A.restore('nimporte') === null && A.restore('{"v":2}') === null);
const fixe = () => 0.5;
t('the computer wins when it can', (() => { const e = match([0, 1, 0, 1, 2, 1]); /* player turn... */ const e2 = match([6, 0, 6, 1, 5, 2, 5]); /* computer (2) has 0,1,2 at the bottom: must play 3 */ return A.turn(e2) === 2 && A.moveComputer(e2, fixe) === 3; })());
t('the computer blocks a player victory', (() => { const e = match([0, 6, 1, 6, 2]); return A.turn(e) === 2 && A.moveComputer(e, fixe) === 3; })());
t('the computer never plays in a full column', (() => { const e = match([0, 0, 0, 0, 0, 0]); for (let i = 0; i < 20; i++) if (A.moveComputer(e, Math.random) === 0) return false; return true; })());
t('100 random games (random player): always finished without error, reasonable time', (() => {
  const t0 = Date.now(); let computerWins = 0;
  for (let k = 0; k < 100; k++) {
    const e = A.newGame();
    while (!e.winner && !e.tie) { const l = A.columnsPlayable(e); if (A.turn(e) === 1) A.play(e, l[Math.floor(Math.random() * l.length)]); else A.play(e, A.moveComputer(e)); }
    if (e.winner === 2) computerWins++;
  }
  return computerWins >= 90 && Date.now() - t0 < 20000 ? true : 'computer ' + computerWins + '/100 in ' + (Date.now() - t0) + ' ms';
})());
t('a computer move takes less than 200 ms', (() => { const e = match([3, 3, 2, 4]); const t0 = Date.now(); A.moveComputer(e); return Date.now() - t0 < 200; })());
console.log(`\n${ok} OK, ${ko} KO`); process.exit(ko ? 1 : 0);
