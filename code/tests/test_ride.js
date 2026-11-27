const S = require('../code/js/ride.js');
let ok = 0, ko = 0;
const t = (n, c, d) => { if (c) { ok++; console.log('OK  ' + n); } else { ko++; console.log('KO  ' + n + (d !== undefined ? '   -> ' + JSON.stringify(d) : '')); } };
const T0 = Date.UTC(2026, 9, 26, 11, 30, 0);
const s = S.create();
t('empty ride: export refused', (() => { try { s.tcx(); return false; } catch (e) { return /empty/.test(e.message); } })());
for (let i = 0; i < 10; i++) s.add(T0 + i * 1000, 200 + i, 80, i < 5 ? 0 : 140, 500 + i * 8, 8.2);   // the core starts at 500 m: the ride restarts from 0
const st = s.stats();
t('stats : 10 points, 10 s', st.n === 10 && st.seconds === 10);
t('relative distance: restarts from 0', s.points[0][4] === 0 && Math.abs(st.distance - 72) < 0.11, st.distance);
t('stats: average power 204.5 and max 209', Math.abs(st.wAvg - 204.5) < 1e-9 && st.wMax === 209);
t('stats: average HR over the known values only (140), max 140', st.fcAvg === 140 && st.fcMax === 140);
t('stats: energy ≈ 2.045 kJ', Math.abs(st.kj - 2.045) < 1e-9);
const x = s.tcx();
t('tcx: XML header and Garmin namespace', x.startsWith('<?xml') && x.includes('TrainingCenterDatabase/v2') && x.includes('Sport="Biking"'));
t('tcx : 10 Trackpoint, heure UTC ISO', (x.match(/<Trackpoint>/g) || []).length === 10 && x.includes('<Time>2026-10-26T11:30:00.000Z</Time>') && x.includes('<Time>2026-10-26T11:30:09.000Z</Time>'));
t('tcx: power and speed in extension', x.includes('<ns3:Watts>200</ns3:Watts>') && x.includes('<ns3:Speed>8.20</ns3:Speed>'));
t('tcx: HR only when known (5 points)', (x.match(/<HeartRateBpm>/g) || []).length === 5);
t('tcx: duration, distance, calories in the lap', x.includes('<TotalTimeSeconds>10</TotalTimeSeconds>') && x.includes('<DistanceMeters>72.0</DistanceMeters>') && x.includes('<Calories>2</Calories>'));
t('tcx: no GPS position (indoor workout)', !/Position|LatitudeDegrees/.test(x));
t('tcx: lap element order compliant with the schema', (() => { const o = ['TotalTimeSeconds', 'DistanceMeters', 'MaximumSpeed', 'Calories', 'AverageHeartRateBpm', 'MaximumHeartRateBpm', 'Intensity', 'Cadence', 'TriggerMethod', 'Track'].map((k) => x.indexOf('<' + k)); return o.every((v, i) => v > 0 && (i === 0 || v > o[i - 1])); })());
s.workout = 'Test <A&B>';
t('tcx: workout name escaped', s.tcx().includes('Micro-Rider training: Test &lt;A&amp;B&gt;'));
// save / resume
const r = S.restore(s.serialize());
t('restore: same points', r && r.points.length === 10 && r.workout === 'Test <A&B>');
r.add(T0 + 60000, 150, 70, 0, 20, 7);                      // the core restarts from 20 m after a page reload
t('resume: the distance continues (72 m + 0)', r.points[10][4] === 72, r.points[10]);
r.add(T0 + 61000, 150, 70, 0, 28, 7);
t('resume: then advances with the core (+8 m)', r.points[11][4] === 80, r.points[11]);
t('restore: invalid texts refused', S.restore('') === null && S.restore('{"v":2}') === null && S.restore('{"v":1,"points":[[1,2]]}') === null && S.restore('not json') === null);
s.clear(); t('clear: nothing left', s.points.length === 0 && s.stats().n === 0);
console.log(`\n${ok} OK, ${ko} KO`); process.exit(ko ? 1 : 0);
