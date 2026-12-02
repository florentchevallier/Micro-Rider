const N = require('../code/js/core.js');
let ok = 0, ko = 0;
const t = (name, c, d) => { if (c) { ok++; console.log('OK  ' + name); } else { ko++; console.log('KO  ' + name + '   -> ' + d); } };

// flat physics
const e = N.createState();
for (let i = 0; i < 600; i++) N.advance(e, 200, 0, 1);      // 10 min at 200 W, flat
t('200 W flat: equilibrium speed 28-34 km/h', e.v*3.6 > 28 && e.v*3.6 < 34, e.v*3.6);
const e2 = N.createState(); for (let i = 0; i < 600; i++) N.advance(e2, 250, 0, 1);
t('250 W flat: 31-37 km/h', e2.v*3.6 > 31 && e2.v*3.6 < 37, e2.v*3.6);
t('distance consistent with time', Math.abs(e.t - 600) < 0.1 && e.d > 4000 && e.d < 6000, [e.t, e.d]);
const e3 = N.createState(); N.advance(e3, 0, 0, 5); t('0 W: we do not move (stays ~0)', e3.v < 0.01 && e3.d < 0.05, e3.v);

// zones
t('zones : 110 W / FTP 250 = Z1', N.zoneOf(110, 250) === 1);
t('zones : 160=Z2, 210=Z3, 250=Z4, 290=Z5, 345=Z6', [160,210,250,290,345].map(w=>N.zoneOf(w,250)).join() === '2,3,4,5,6', [160,210,250,290,345].map(w=>N.zoneOf(w,250)));
t('zones : limites 55 % = Z1, 56 % = Z2', N.zoneOf(137.5,250) === 1 && N.zoneOf(140,250) === 2);

// workout
const S = N.buildWorkout({ name:'x', ftp:250, steps:[{s:60,w:100},{s:60,pct:60},{s:100,w0:100,w1:200},{s:30,free:true}] });
t('total duration 250 s', S.duration === 250, S.duration);
t('wMax = 200', S.wMax === 200, S.wMax);
t('target at 30 s: 100 W, step 0, 30 s left', (() => { const c = N.targetA(S, 30); return c.w === 100 && c.index === 0 && c.remaining === 30; })());
t('pct converted: 60 % of 250 = 150 W', N.targetA(S, 90).w === 150);
t('ramp: mid-step (t=170) = 150 W', N.targetA(S, 170).w === 150, N.targetA(S, 170).w);
t('ramp: start 100 W, almost the end ~199 W', N.targetA(S, 120).w === 100 && Math.abs(N.targetA(S, 219.9).w - 199.9) < 0.2);
t('free step: no target', (() => { const c = N.targetA(S, 230); return c.free && c.w === null; })());
t('after the end: null', N.targetA(S, 250) === null && N.targetA(S, 1000) === null);
t('FTP imposed at construction (pct)', N.buildWorkout({steps:[{s:10,pct:100}]}, 300).steps[0].w0 === 300);
for (const [name, def] of [['empty', {steps:[]}], ['duration 0', {steps:[{s:0,w:100}]}], ['without power', {steps:[{s:10}]}], ['negative power', {steps:[{s:10,w:-5}]}], ['incomplete ramp', {steps:[{s:10,w0:100}]}]]) {
  let m = null; try { N.buildWorkout(def, 250); } catch (er) { m = er.message; }
  t('invalid workout refused: ' + name, m !== null, m);
}

// player
const L = N.createPlayer();
t('player: initial state "none", free setpoint', L.state === 'none' && L.setpoint().mode === 'free');
L.load(S); t('player: workout loaded → ready, free setpoint', L.state === 'ready' && L.setpoint().mode === 'free');
L.advance(10); t('player: the clock does not advance as long as the workout is not started', L.t === 0);
L.start(); L.advance(30);
t('player: running, ERG setpoint 100 W', L.state === 'running' && L.t === 30 && L.setpoint().mode === 'erg' && L.setpoint().w === 100, L.setpoint());
L.pause(); L.advance(20); t('player: paused, clock frozen, free setpoint', L.t === 30 && L.setpoint().mode === 'free');
L.resume(); L.advance(5); t('player: resume', L.t === 35 && L.setpoint().mode === 'erg');
L.advance(210); t('player: free step → free setpoint', L.t === 245 && L.setpoint().mode === 'free');
L.advance(100); t('player: end → finished, t capped, free setpoint', L.state === 'finished' && L.t === 250 && L.setpoint().mode === 'free', [L.state, L.t]);
L.start(); t('player: restart possible after the end', L.state === 'running' && L.t === 0);
L.stop(); t('player: stop → ready, t=0', L.state === 'ready' && L.t === 0);
t('ERG setpoint rounded to the integer', (() => { const l = N.createPlayer(); l.load(N.buildWorkout({steps:[{s:100,w0:100,w1:200}]})); l.start(); l.advance(33.3); return Number.isInteger(l.setpoint().w); })());
t('gears: 10 = zero grade', N.slopeOfGear(10) === 0);
t('gears: 1 → −4.5 %, 24 → +11.2 %', N.slopeOfGear(1) === -4.5 && N.slopeOfGear(24) === 11.2, [N.slopeOfGear(1), N.slopeOfGear(24)]);
t('gears: out-of-range brought back into 1..24', N.slopeOfGear(0) === -4.5 && N.slopeOfGear(99) === 11.2);
t('gears: strictly increasing', (() => { for (let g = 1; g < 24; g++) if (!(N.slopeOfGear(g + 1) > N.slopeOfGear(g))) return false; return true; })());
t('gears: at 200 W the speed drops as the gear goes up', (() => { const v = (g) => { const e = N.createState(); N.advance(e, 200, N.slopeOfGear(g), 600); return e.v; }; return v(1) > v(10) && v(10) > v(17) && v(17) > v(24) && v(24) > 1; })());
// next block (S: 60 s, 60 s, 100 s ramp 100 -> 200 W, 30 s free = 250 s): the current block is cut, the clock does not move
(() => {
  const l = N.createPlayer(); l.load(S);
  l.next(); t('next: nothing before Start', l.state === 'ready' && l.t === 0 && l.workout === S);
  l.start(); l.advance(12); l.next();
  const w = l.workout;
  t('next: the clock does not move', l.state === 'running' && l.t === 12);
  t('next: block 1 cut to 12 s, block 2 starts now', w.steps[0].dur === 12 && w.steps[1].t0 === 12 && N.targetA(w, 12).index === 1);
  t('next: the workout is shorter by the 48 s skipped', w.duration === 202 && w.steps[3].t0 === 172);
  t('next: the loaded workout is left whole', S.duration === 250 && S.steps[0].dur === 60);
  l.next(); t('next: at the very start of a block, it is removed', l.workout.steps.length === 3 && N.targetA(l.workout, 12).index === 2 && l.workout.duration === 142);
  l.advance(50); l.pause(); l.next();
  const r = l.workout.steps[1];
  t('next: paused, stays paused; the ramp stops at the power reached', l.state === 'pause' && l.t === 62 && r.dur === 50 && Math.abs(r.w1 - 150) < 1e-9 && N.targetA(l.workout, 62).index === 3);
  l.resume(); l.advance(5); l.next(); t('next: from the last block, the workout is finished now', l.state === 'finished' && l.t === 67 && l.workout.duration === 67);
  l.next(); t('next: nothing once finished', l.state === 'finished' && l.t === 67);
  l.start(); t('next: Restart gives back the whole workout', l.workout === S && l.workout.duration === 250);
  l.advance(5); l.next(); l.stop(); t('next: Stop gives back the whole workout', l.workout === S && l.state === 'ready');
})();
t('gears: the free setpoint carries the gear grade', N.createPlayer().setpoint(N.slopeOfGear(14)).slope === 3.2);
t('stop: without pedaling on the flat, from 30 km/h to a stop in under 6 s', (() => { const e = N.createState(); e.v = 8.3; e.pSmooth = 0; N.advance(e, 0, 0, 6, false); return e.v === 0; })());
t('stop: at −1 % (gear 8) too, and uphill', [-1, 0, 3].every((p) => { const e = N.createState(); e.v = 8; e.pSmooth = 0; N.advance(e, 0, p, 8, false); return e.v === 0; }));
t('freewheel: at −3 % we keep rolling without pedaling', (() => { const e = N.createState(); e.v = 8; e.pSmooth = 0; N.advance(e, 0, -3, 8, false); return e.v > 6; })());
t('stop: while pedaling, nothing changes (200 W flat ≈ 34 km/h)', (() => { const e = N.createState(); N.advance(e, 200, 0, 600, true); const e2 = N.createState(); N.advance(e2, 200, 0, 600); return Math.abs(e.v - e2.v) < 1e-9 && e.v * 3.6 > 32 && e.v * 3.6 < 35; })());
t('brake: 3 m/s² more, from 10 m/s to 1 m/s in ~3 s at 0 W', (() => { const e = N.createState(); e.v = 10; e.pSmooth = 0; N.advance(e, 0, 0, 3, true, true); return e.v < 2; })());
t('brake: without brake the same duration loses much less', (() => { const e = N.createState(); e.v = 10; e.pSmooth = 0; N.advance(e, 0, 0, 3, true, false); return e.v > 6; })());
t('boost: refused when stopped, accepted when rolling', (() => { const e = N.createState(); const a = N.triggerBoost(e); e.v = 8; return a === false && N.triggerBoost(e) === true; })());
t('boost: 5 s active then 10 s pause, no restart before', (() => { const e = N.createState(); e.v = 8; N.triggerBoost(e); const r1 = N.stateBoost(e).active; N.advance(e, 250, 0, 6); const r2 = N.stateBoost(e); N.advance(e, 250, 0, 5); const r3 = N.triggerBoost(e); N.advance(e, 250, 0, 6); const r4 = N.triggerBoost(e); return r1 && !r2.active && !r2.ready && r2.wait > 8 && r3 === false && r4 === true; })());
t('boost: virtual speed +20 % at its peak, soft return to 1', (() => { const e = N.createState(); e.v = 8; e.pSmooth = 200; N.triggerBoost(e); N.advance(e, 200, 0, 3); const m = N.speedVirtual(e) / e.v; N.advance(e, 200, 0, 8); const f = N.speedVirtual(e) / e.v; return m > 1.19 && m <= 1.2 + 1e-9 && Math.abs(f - 1) < 0.01; })());
t('boost: the bonus distance is separate from the real distance', (() => { const e = N.createState(); e.v = 8; e.pSmooth = 200; N.triggerBoost(e); const d0 = e.d; N.advance(e, 200, 0, 5); return e.bonusD > 0.5 && e.bonusD < (e.d - d0) * 0.2 + 1e-6; })());
// non-linear time scale of the workout graph
(() => {
  const mono = (d, tt) => { const f = N.scaleTime(d, tt); let p = -1; for (let u = 0; u <= d; u += d / 400) { const x = f.x(u); if (x < p - 1e-9) return false; p = x; } return Math.abs(f.x(0)) < 1e-9 || true; };
  const f = N.scaleTime(3600, 1500);
  t('scale: 0 -> 0 and end -> 1', Math.abs(f.x(0)) < 1e-9 && Math.abs(f.x(3600) - 1) < 1e-9);
  t('scale: monotonic (t = 0, 30 s, 25 min, end)', [0, 30, 1500, 3600].every((tt) => mono(3600, tt)));
  t('scale: the past minute and the next 10 min are magnified (> 3x the linear density)', (f.x(1500) - f.x(1440)) / (60 / 3600) > 3 && (f.x(2100) - f.x(1500)) / (600 / 3600) > 2.5, [f.x(1500) - f.x(1440), f.x(2100) - f.x(1500)]);
  t('scale: distant start and end compressed', f.x(1440) < 0.15 && 1 - f.x(2100) < 0.25);
  t('scale: continuous as time passes (no cursor jump)', Math.abs(N.scaleTime(3600, 1500.5).x(1500.5) - f.x(1500)) < 0.005);
  t('scale: short workout (3 min 30) = linear', Math.abs(N.scaleTime(210, 30).x(105) - 0.5) < 1e-9);
  { // adjustable (share) and progressive (anim) zoom
    const D = 3600, T = 1500, z = (o) => N.scaleTime(D, T, o), ab = (f) => f.x(T + 600) - f.x(T - 60);
    t('zoom: without option = original scale', Math.abs(z().x(900) - N.scaleTime(D, T).x(900)) < 1e-12 && Math.abs(ab(z()) - 0.70) < 0.005);
    for (const part of [0.33, 0.5, 0.7]) t('zoom : part ' + part + ' = width of the zoomed area', Math.abs(ab(z({ part })) - part) < 0.005, ab(z({ part })));
    for (const part of [0.33, 0.5, 0.7]) { const f = z({ part }), past = (f.x(T) - f.x(T - 60)) / 60, future = (f.x(T + 600) - f.x(T)) / 600; t('zoom: part ' + part + ' = one scale for the past minute and the next 10 minutes', Math.abs(past / future - 1) < 1e-9, [past, future]); }
    { const f = z({ part: 0.5 }), cut = (u0, u1) => f.x(u1) - f.x(u0); t('zoom: a 30 s block astride the cursor keeps its proportions (3 s in = 10 % of its width)', Math.abs(cut(T - 3, T) / cut(T - 3, T + 27) - 0.1) < 1e-9); }
    t('zoom: share 0 = linear', Math.abs(z({ part: 0 }).x(900) - 0.25) < 1e-12 && z({ part: 0 }).bounds === null);
    t('zoom: anim 0 = exactly linear, no bounds', Math.abs(z({ part: 0.5, anim: 0 }).x(2000) - 2000 / D) < 1e-12 && z({ part: 0.5, anim: 0 }).bounds === null);
    t('zoom : anim 1 = zoom complet', Math.abs(ab(z({ part: 0.5, anim: 1 })) - 0.5) < 0.005);
    const m = ab(z({ part: 0.5, anim: 0.5 })), l = (660) / D; t('zoom: anim 0.5 = between linear and zoom', m > l && m < 0.5 && Math.abs(m - (l + 0.5) / 2) < 0.01, [l, m]);
    let mono2 = true; for (const part of [0.2, 0.33, 0.5, 0.8]) for (const anim of [0.1, 0.5, 1]) { const f = z({ part, anim }); let p = -1; for (let u = 0; u <= D; u += 9) { const x = f.x(u); if (x < p - 1e-12 || x < 0 || x > 1 + 1e-9) mono2 = false; p = x; } if (Math.abs(f.x(D) - 1) > 1e-9 || f.x(0) !== 0) mono2 = false; }
    t('zoom: always increasing from 0 to 1, whatever share / anim', mono2);
    let ok = true; for (let tt = 0; tt <= D; tt += 97) { const f = N.scaleTime(D, tt, { part: 0.5, anim: 0.7 }), g = N.scaleTime(D, tt + 0.5, { part: 0.5, anim: 0.7 }); if (Math.abs(f.x(tt) - g.x(tt)) > 0.004) ok = false; }
    t('zoom: continuous in time (cursor without jump) with share and anim', ok);
  }
  t('scale: start of workout, cursor on the left', N.scaleTime(3600, 0).x(0) === 0);
})();
console.log(`\n${ok} OK, ${ko} KO`); process.exit(ko ? 1 : 0);
