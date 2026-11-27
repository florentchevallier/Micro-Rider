const Se = require('../code/js/workouts.js'), N = require('../code/js/core.js');
let ok = 0, ko = 0;
const t = (n, c, d) => { if (c) { ok++; console.log('OK  ' + n); } else { ko++; console.log('KO  ' + n + (d !== undefined ? '   -> ' + JSON.stringify(d) : '')); } };
const MRC = `[COURSE HEADER]
VERSION = 2
UNITS = ENGLISH
DESCRIPTION = Sweet spot 2x10
FILE NAME = ss.mrc
MINUTES PERCENT
[END COURSE HEADER]
[COURSE DATA]
0.00 50
5.00 50
5.00 90
15.00 90
15.00 55
17.50 55
17.50 90
17.50 90
20.00 50
[END COURSE DATA]
[COURSE TEXT]
0 Bienvenue
[END COURSE TEXT]
`;
const d = Se.readFile('ss.mrc', MRC);
t('mrc: name taken from DESCRIPTION', d.name === 'Sweet spot 2x10');
t('mrc: 4 steps (instant jumps do not count)', d.steps.length === 4, d.steps);
t('mrc: steps in % of FTP', d.steps[0].s === 300 && d.steps[0].pct === 50 && d.steps[1].s === 600 && d.steps[1].pct === 90 && d.steps[2].pct === 55, d.steps);
t('mrc: last step = ramp 90 → 50 over 150 s', (() => { const e = d.steps[3]; return e.s === 150 && e.pct0 === 90 && e.pct1 === 50; })(), d.steps[3]);
const s = N.buildWorkout(d, 200);
t('mrc: workout built, 20 min, FTP 200 W → 100 W then 180 W', s.duration === 1200 && Math.round(N.targetA(s, 10).w) === 100 && Math.round(N.targetA(s, 400).w) === 180, [s.duration]);
const ERG = `[COURSE HEADER]
VERSION = 2
UNITS = ENGLISH
DESCRIPTION = Test watts
FTP = 250
MINUTES WATTS
[END COURSE HEADER]
[COURSE DATA]
0 100
2 100
2 200
3,5 200
[END COURSE DATA]`;
const e = Se.readFile('t.erg', ERG);
t('erg: absolute watts, decimal comma accepted', e.steps.length === 2 && e.steps[0].w === 100 && e.steps[1].w === 200 && e.steps[1].s === 90, e.steps);
t('erg: FTP changes nothing to the watts', Math.round(N.targetA(N.buildWorkout(e, 400), 130).w) === 200);
t('mrc: linear ramp', (() => { const r = Se.readMrc('MINUTES WATTS\n[COURSE DATA]\n0 100\n4 200\n', 'r.erg'); const q = N.buildWorkout(r); return Math.round(N.targetA(q, 120).w) === 150; })());
t('mrc: fallback name = file name', Se.readMrc('MINUTES PERCENT\n[COURSE DATA]\n0 50\n1 50\n', 'Mon effort.mrc').name === 'Mon effort');
const failure = (txt, motif) => { try { Se.readMrc(txt, 'x.mrc'); return false; } catch (err) { return motif.test(err.message); } };
t('mrc: no data section → clear error', failure('MINUTES PERCENT\n', /COURSE DATA/));
t('mrc: missing unit → clear error', failure('[COURSE DATA]\n0 50\n1 50\n', /units/));
t('mrc: unreadable line → error', failure('MINUTES PERCENT\n[COURSE DATA]\n0 50\nabc\n', /unreadable/));
t('mrc: minutes going backwards → error', failure('MINUTES PERCENT\n[COURSE DATA]\n0 50\n5 50\n3 60\n', /increase/));
t('mrc: negative value → error', failure('MINUTES PERCENT\n[COURSE DATA]\n0 50\n5 -3\n', /invalid/));
t('mrc: a single point → error', failure('MINUTES PERCENT\n[COURSE DATA]\n0 50\n', /two points/));
t('mrc: .fit file refused with a clear message', (() => { try { Se.readFile('a.fit', ''); return false; } catch (err) { return /fit/.test(err.message); } })());
console.log(`\n${ok} OK, ${ko} KO`); process.exit(ko ? 1 : 0);
