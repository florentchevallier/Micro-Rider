"use strict";
/* =====================================================================
   RIDE: recording of a ride (one sample per second) and export as .tcx.
   No browser dependency. .tcx is the Garmin "Training Center" format: Strava,
   TrainingPeaks, Garmin Connect, etc. read it. Without a GPS position, the activity is classified as "indoor".
   ===================================================================== */
(function (scope) {

// A point: [time (ms since 1970), power W, cadence rpm, heart rate bpm (0 = unknown), distance m, speed m/s]
function createRide(data) {
  const s = Object.assign({ points: [], workout: "", base: 0 }, data || {});
  s.refD = null;                                            // core distance at the first point of THIS page session
  s.add = function (t, w, rpm, fc, dPhys, v) {
    if (s.refD === null) s.refD = dPhys;                    // the ride distance restarts from where it had stopped
    const d = s.base + Math.max(0, dPhys - s.refD);
    s.points.push([Math.round(t), Math.round(w), Math.round(rpm), Math.round(fc), Math.round(d * 10) / 10, Math.round(v * 100) / 100]);
  };
  s.clear = function () { s.points = []; s.workout = ""; s.base = 0; s.refD = null; };
  s.stats = function () {
    const p = s.points, n = p.length;
    if (!n) return { n: 0, seconds: 0, kj: 0, distance: 0, wAvg: 0, wMax: 0, fcAvg: 0, fcMax: 0, rpmAvg: 0, vMax: 0 };
    let sw = 0, wMax = 0, sf = 0, nf = 0, fMax = 0, sr = 0, nr = 0, vMax = 0;
    for (const q of p) {
      sw += q[1]; wMax = Math.max(wMax, q[1]); vMax = Math.max(vMax, q[5]);
      if (q[3] > 0) { sf += q[3]; nf++; fMax = Math.max(fMax, q[3]); }
      if (q[2] > 0) { sr += q[2]; nr++; }
    }
    return { n, seconds: n, kj: sw / 1000, distance: p[n - 1][4], wAvg: sw / n, wMax, fcAvg: nf ? sf / nf : 0, fcMax: fMax, rpmAvg: nr ? sr / nr : 0, vMax };
  };
  s.serialize = function () { return JSON.stringify({ v: 1, points: s.points, workout: s.workout, base: s.base }); };
  s.tcx = function (devices) { return towardTcx(s, devices); };
  return s;
}
function restore(text) {
  try {
    const d = JSON.parse(text);
    if (!d || d.v !== 1 || !Array.isArray(d.points)) return null;
    if (!d.points.every((p) => Array.isArray(p) && p.length === 6 && p.every((x) => typeof x === "number" && isFinite(x)))) return null;
    const s = createRide({ points: d.points, workout: String(d.workout || ""), base: 0 });
    s.base = d.points.length ? d.points[d.points.length - 1][4] : 0;
    return s;
  } catch (e) { return null; }
}

// Title and description suggested for the activity (Strava takes them from the .tcx / offers them for pasting).
function title(s) { return s.workout ? "Micro-Rider training: " + s.workout : "Micro-Rider virtual ride"; }
// devices: { trainer, click, hr, cad } (names, optional) -> "Trainer: … + Click: … · Heart rate: … · Cadence: …"
function description(a) {
  a = a || {}; const l = [];
  if (a.trainer || a.click) l.push("Trainer: " + [a.trainer, a.click && "Click: " + a.click].filter(Boolean).join(" + "));
  if (a.fc) l.push("Heart rate: " + a.fc);
  if (a.cad) l.push("Cadence: " + a.cad);
  return l.join(" · ");
}
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, ".000Z");
const escape = (t) => String(t).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[c]));
function towardTcx(s, devices) {
  if (!s.points.length) throw new Error("empty ride: nothing to export");
  const st = s.stats(), p = s.points, begin = iso(p[0][0]);
  const l = [];
  l.push('<?xml version="1.0" encoding="UTF-8"?>');
  l.push('<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2 http://www.garmin.com/xmlschemas/TrainingCenterDatabasev2.xsd">');
  l.push(" <Activities>", '  <Activity Sport="Biking">', "   <Id>" + begin + "</Id>");
  l.push('   <Lap StartTime="' + begin + '">');
  l.push("    <TotalTimeSeconds>" + st.seconds + "</TotalTimeSeconds>");
  l.push("    <DistanceMeters>" + st.distance.toFixed(1) + "</DistanceMeters>");
  l.push("    <MaximumSpeed>" + st.vMax.toFixed(2) + "</MaximumSpeed>");
  l.push("    <Calories>" + Math.round(st.kj) + "</Calories>");                           // ≈ kJ produced (human efficiency ~24 %: 1 kJ ≈ 1 kcal)
  if (st.fcAvg > 0) { l.push("    <AverageHeartRateBpm><Value>" + Math.round(st.fcAvg) + "</Value></AverageHeartRateBpm>", "    <MaximumHeartRateBpm><Value>" + Math.round(st.fcMax) + "</Value></MaximumHeartRateBpm>"); }
  l.push("    <Intensity>Active</Intensity>");
  if (st.rpmAvg > 0) l.push("    <Cadence>" + Math.min(254, Math.round(st.rpmAvg)) + "</Cadence>");
  l.push("    <TriggerMethod>Manual</TriggerMethod>", "    <Track>");
  for (const q of p) {
    l.push("     <Trackpoint>", "      <Time>" + iso(q[0]) + "</Time>", "      <DistanceMeters>" + q[4].toFixed(1) + "</DistanceMeters>");
    if (q[3] > 0) l.push("      <HeartRateBpm><Value>" + Math.min(254, q[3]) + "</Value></HeartRateBpm>");
    l.push("      <Cadence>" + Math.min(254, q[2]) + "</Cadence>");
    l.push("      <Extensions><ns3:TPX><ns3:Speed>" + q[5].toFixed(2) + "</ns3:Speed><ns3:Watts>" + q[1] + "</ns3:Watts></ns3:TPX></Extensions>", "     </Trackpoint>");
  }
  l.push("    </Track>", "   </Lap>");
  l.push("   <Notes>" + escape(title(s) + (description(devices) ? "\n" + description(devices) : "")) + "</Notes>");
  l.push('   <Creator xsi:type="Device_t"><Name>Micro-Rider (Zwift Hub)</Name><UnitId>0</UnitId><ProductID>0</ProductID></Creator>');
  l.push("  </Activity>", " </Activities>", "</TrainingCenterDatabase>");
  return l.join("\n") + "\n";
}

scope.Ride = { create: createRide, restore, towardTcx, title, description };
if (typeof module !== "undefined") module.exports = scope.Ride;
})(typeof window === "undefined" ? globalThis : window);
