"use strict";
/* =====================================================================
   FIT: minimal encoder for the Garmin FIT (binary) format, for a Micro-Rider ride.
   Unlike .tcx, .fit carries the "sub-sport": sub_sport = virtual_activity (58) makes Strava file the ride
   as a "Virtual Ride" (like Rouvy, Bikett...). No browser dependency.
   Messages written: file_id, device_info (app + sensors), event (timer), record (1/s), lap, session, activity.
   Ride points: [time ms, W, rpm, bpm (0 = unknown), distance m, speed m/s].
   ===================================================================== */
(function (scope) {

const EPOCH_FIT = 631065600;                        // 1989-12-31T00:00:00Z in Unix seconds
const T = { enum: [0x00, 1], u8: [0x02, 1], u16: [0x84, 2], u32: [0x86, 4], u32z: [0x8c, 4], str: [0x07, 0] };
const NAME_APP = "Micro-Rider";
const SPORT_BIKE = 2, SUB_SPORT_VIRTUAL = 58;

const TABLE_CRC = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
function crc16(bytes, crc) {
  crc = crc || 0;
  for (const b of bytes) {
    let t = TABLE_CRC[crc & 0xf]; crc = (crc >> 4) & 0x0fff; crc = crc ^ t ^ TABLE_CRC[b & 0xf];
    t = TABLE_CRC[crc & 0xf]; crc = (crc >> 4) & 0x0fff; crc = crc ^ t ^ TABLE_CRC[(b >> 4) & 0xf];
  }
  return crc;
}

function towardFit(s, devices, title) {
  if (!s.points.length) throw new Error("empty ride: nothing to export");
  const st = s.stats(), p = s.points, out = [];
  const u = (v, n) => { const a = []; for (let i = 0; i < n; i++) a.push((v >>> (8 * i)) & 0xff); return a; };
  const fts = (ms) => Math.round(ms / 1000) - EPOCH_FIT;
  const cabinets = (v, max) => Math.max(0, Math.min(max, Math.round(v)));
  // Message definition: fields [number, size, type]. Data: values in the same order; null = "invalid".
  const def = (loc, glob, fields) => {
    out.push(0x40 | loc, 0, 0, ...u(glob, 2), fields.length);
    for (const [n, size, ty] of fields) out.push(n, size, ty[0]);
  };
  const data = (loc, fields, vals) => {
    out.push(loc);
    fields.forEach(([, size, ty], i) => {
      const v = vals[i];
      if (ty === T.str) { const b = Array.from(unescape(encodeURIComponent(String(v == null ? "" : v)))).map((c) => c.charCodeAt(0)).slice(0, size - 1); while (b.length < size) b.push(0); out.push(...b); return; }
      const n = ty[1], invalid = n === 1 ? 0xff : n === 2 ? 0xffff : 0xffffffff;
      out.push(...u(v == null ? (ty === T.u32z ? 0 : invalid) : v, n));
    });
  };
  const F = (n, ty, size) => [n, size || ty[1], ty];

  const t0 = fts(p[0][0]), t1 = fts(p[p.length - 1][0]);
  const name = (Array.isArray(devices) ? devices : []).slice(0, 4);

  // file_id
  const cId = [F(0, T.enum), F(1, T.u16), F(2, T.u16), F(3, T.u32z), F(4, T.u32), F(8, T.str, 16)];
  def(0, 0, cId); data(0, cId, [4, 255, 1, 1, t0, NAME_APP]);
  // device_info: the app ("creator") then the connected sensors
  const cDev = [F(253, T.u32), F(0, T.u8), F(2, T.u16), F(4, T.u16), F(27, T.str, 32)];
  def(1, 23, cDev); data(1, cDev, [t0, 0, 255, 1, NAME_APP]);
  name.forEach((n, i) => data(1, cDev, [t0, i + 1, 255, null, n]));
  // workout: workout name (suggested title)
  if (title) { const cW = [F(4, T.enum), F(8, T.str, 40)]; def(7, 26, cW); data(7, cW, [SPORT_BIKE, title]); }
  // timer start
  const cEv = [F(253, T.u32), F(0, T.enum), F(1, T.enum)];
  def(2, 21, cEv); data(2, cEv, [t0, 0, 0]);
  // records
  const cRec = [F(253, T.u32), F(3, T.u8), F(4, T.u8), F(5, T.u32), F(6, T.u16), F(7, T.u16)];
  def(3, 20, cRec);
  let prev = null;
  for (const q of p) {
    if (prev && q[0] - prev[0] > 3000) { data(2, cEv, [fts(prev[0]), 0, 4]); data(2, cEv, [fts(q[0]), 0, 0]); }   // pause: stop then start
    data(3, cRec, [fts(q[0]), q[3] > 0 ? cabinets(q[3], 254) : null, cabinets(q[2], 254), cabinets(q[4] * 100, 0xfffffffe), cabinets(q[5] * 1000, 0xfffe), cabinets(q[1], 0xfffe)]);
    prev = q;
  }
  data(2, cEv, [t1, 0, 4]);
  // totals
  const durationS = st.seconds, elapsed = Math.max(durationS, t1 - t0);
  const vAvg = st.distance / Math.max(1, durationS);
  const calories = cabinets(st.kj, 0xfffe);
  const cLap = [F(253, T.u32), F(0, T.enum), F(1, T.enum), F(2, T.u32), F(7, T.u32), F(8, T.u32), F(9, T.u32), F(11, T.u16), F(13, T.u16), F(14, T.u16),
    F(15, T.u8), F(16, T.u8), F(17, T.u8), F(19, T.u16), F(20, T.u16), F(24, T.enum), F(25, T.enum), F(39, T.enum)];
  const comm = (extra) => [fts(p[p.length - 1][0]), ...extra];
  const tot = [t0, elapsed * 1000, durationS * 1000, cabinets(st.distance * 100, 0xfffffffe), calories, cabinets(vAvg * 1000, 0xfffe), cabinets(st.vMax * 1000, 0xfffe),
    st.fcAvg > 0 ? cabinets(st.fcAvg, 254) : null, st.fcAvg > 0 ? cabinets(st.fcMax, 254) : null, st.rpmAvg > 0 ? cabinets(st.rpmAvg, 254) : null, cabinets(st.wAvg, 0xfffe), cabinets(st.wMax, 0xfffe)];
  def(4, 19, cLap); data(4, cLap, comm([9, 1, ...tot, 7, SPORT_BIKE, SUB_SPORT_VIRTUAL]));
  // session
  const cSes0 = [F(253, T.u32), F(0, T.enum), F(1, T.enum), F(2, T.u32), F(7, T.u32), F(8, T.u32), F(9, T.u32), F(11, T.u16), F(14, T.u16), F(15, T.u16),
    F(16, T.u8), F(17, T.u8), F(18, T.u8), F(20, T.u16), F(21, T.u16), F(5, T.enum), F(6, T.enum), F(48, T.u32), F(25, T.u16), F(26, T.u16), F(254, T.u16), F(28, T.enum)];
  const cSes = title ? cSes0.concat([F(110, T.str, 40)]) : cSes0;
  def(5, 18, cSes); data(5, cSes, comm([8, 1, ...tot, SPORT_BIKE, SUB_SPORT_VIRTUAL, cabinets(st.kj * 1000, 0xfffffffe), 0, 1, 0, 0].concat(title ? [title] : [])));
  // activity
  const cAct = [F(253, T.u32), F(0, T.u32), F(1, T.u16), F(2, T.enum), F(3, T.enum), F(4, T.enum), F(5, T.u32)];
  def(6, 34, cAct); data(6, cAct, comm([durationS * 1000, 1, 0, 26, 1, t1 - new Date(p[p.length - 1][0]).getTimezoneOffset() * 60]));

  // header (14 bytes) + data + CRC
  const head = [14, 0x20, ...u(2132, 2), ...u(out.length, 4), 0x2e, 0x46, 0x49, 0x54];
  const crcHead = crc16(head);
  const file = [...head, ...u(crcHead, 2), ...out];
  file.push(...u(crc16(file), 2));
  return Uint8Array.from(file);
}

scope.Fit = { towardFit, crc16 };
if (typeof module !== "undefined") module.exports = scope.Fit;
})(typeof window === "undefined" ? globalThis : window);
