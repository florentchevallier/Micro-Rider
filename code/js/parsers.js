// >>> PARSERS

// A short Bluetooth UUID (e.g. 0x2ad2) is written in its standard long form:
const cannon = (n) => "0000" + n.toString(16).padStart(4, "0") + "-0000-1000-8000-00805f9b34fb";
function uuidShort(uuid) {
  const m = /^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/i.exec(uuid);
  return m ? parseInt(m[1], 16) : null;
}
const hex = (dv) => Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength))
  .map((b) => b.toString(16).padStart(2, "0")).join(" ");

// Indoor Bike Data (FTMS, 0x2AD2). The first field (2 bytes) says which fields follow.
// Trap in the standard: bit 0 is INVERTED (speed present when it is 0).
function parseIndoorBike(dv) {
  let o = 0;
  const flags = dv.getUint16(o, true); o += 2;
  const r = {};
  if (!(flags & 0x0001)) { r.speed = dv.getUint16(o, true) * 0.01; o += 2; }   // km/h
  if (flags & 0x0002) { r.speedAvg = dv.getUint16(o, true) * 0.01; o += 2; }
  if (flags & 0x0004) { r.cadence = dv.getUint16(o, true) * 0.5; o += 2; }       // rpm
  if (flags & 0x0008) { r.cadenceAvg = dv.getUint16(o, true) * 0.5; o += 2; }
  if (flags & 0x0010) { r.distance = dv.getUint16(o, true) | (dv.getUint8(o + 2) << 16); o += 3; }  // m
  if (flags & 0x0020) { r.resistance = dv.getInt16(o, true); o += 2; }
  if (flags & 0x0040) { r.power = dv.getInt16(o, true); o += 2; }            // W
  if (flags & 0x0080) { r.powerAvg = dv.getInt16(o, true); o += 2; }
  if (flags & 0x0100) { r.energy = dv.getUint16(o, true); o += 5; }             // total, per hour, per minute
  if (flags & 0x0200) { r.fc = dv.getUint8(o); o += 1; }
  if (flags & 0x0400) { o += 1; }                                                // metabolic equivalent
  if (flags & 0x0800) { r.time = dv.getUint16(o, true); o += 2; }
  if (flags & 0x1000) { o += 2; }
  return r;
}

// Cycling Power Measurement (0x2A63): power + optionally crank data.
function parseCyclingPower(dv) {
  const flags = dv.getUint16(0, true);
  let o = 2;
  const r = { power: dv.getInt16(o, true) }; o += 2;
  if (flags & 0x0001) o += 1;                       // left/right balance
  if (flags & 0x0004) o += 2;                       // accumulated torque
  if (flags & 0x0010) o += 6;                       // wheel data
  if (flags & 0x0020) {                             // crank data
    r.turns = dv.getUint16(o, true);                // cumulative revolutions
    r.time = dv.getUint16(o + 2, true);            // time of the last revolution, in 1/1024 s
    o += 4;
  }
  return r;
}
// Cycling Speed and Cadence Measurement (0x2A5B): wheel and/or crank, depending on the bits of the first byte.
// For cadence, only the crank data counts (cumulative revolutions + time of the last revolution, 1/1024 s).
function parseCsc(dv) {
  const f = dv.getUint8(0);
  let o = 1;
  const r = {};
  if (f & 0x01) { r.turnsWheel = dv.getUint32(o, true); r.timeWheel = dv.getUint16(o + 4, true); o += 6; }
  if (f & 0x02) { r.turns = dv.getUint16(o, true); r.time = dv.getUint16(o + 2, true); o += 4; }
  return r;
}
// Cadence = revolutions gained / time elapsed between two packets (16-bit counters that wrap around).
function cadenceCrank(prev, cur) {
  if (!prev || cur.turns === undefined || prev.turns === undefined) return undefined;
  const dTurns = (cur.turns - prev.turns + 65536) % 65536;
  const dTime = (cur.time - prev.time + 65536) % 65536;
  if (dTime === 0) return undefined;               // no new revolution: keep the old value
  return dTurns / (dTime / 1024) * 60;
}

// Power of a separate power meter (pedals, crank): mean of the packets of the last 3 s, so that the value is not too jumpy.
// A sensor silent for 4 s reads 0; between 3 s and 4 s of silence, the last packet is kept (a late packet is not a stop).
// samples = [{ t: time in ms, w: watts }], oldest first.
const POWER_WINDOW = 3000, POWER_SILENCE = 4000;
function smoothedPower(samples, now) {
  if (!samples.length) return 0;
  const last = samples[samples.length - 1];
  if (now - last.t >= POWER_SILENCE) return 0;
  const recent = samples.filter((s) => now - s.t <= POWER_WINDOW);
  const list = recent.length ? recent : [last];
  return list.reduce((sum, s) => sum + s.w, 0) / list.length;
}

// Heart Rate Measurement (0x2A37).
function parseHR(dv) {
  const f = dv.getUint8(0);
  let o = 1;
  const r = {};
  if (f & 0x01) { r.fc = dv.getUint16(o, true); o += 2; } else { r.fc = dv.getUint8(o); o += 1; }
  const contact = (f >> 1) & 3;                     // 2 = no contact, 3 = contact, otherwise not indicated
  r.contact = contact === 3 ? "OK" : contact === 2 ? "lost" : "n/a";
  if (f & 0x08) o += 2;                             // energy expended
  if (f & 0x10) {                                   // RR intervals (1/1024 s -> ms)
    r.rr = [];
    while (o + 1 < dv.byteLength) { r.rr.push(Math.round(dv.getUint16(o, true) / 1024 * 1000)); o += 2; }
  }
  return r;
}

// FTMS Control Point commands (0x2AD9): we build the bytes to send.
const bytesSimulation = (slopePct) => {          // opcode 0x11: wind, slope, rolling resistance, aero
  const b = new Uint8Array(7), dv = new DataView(b.buffer);
  dv.setUint8(0, 0x11);
  dv.setInt16(1, 0, true);                        // wind: 0
  dv.setInt16(3, Math.round(slopePct * 100), true); // slope in 0.01 %
  dv.setUint8(5, 50);                             // rolling resistance coefficient 0.0050 (same as our physics)
  dv.setUint8(6, 19);                             // air coefficient 0.19 kg/m (CdA 0.32, rho 1.2)
  return Array.from(b);
};
const bytesPower = (w) => [0x05, w & 0xff, (w >> 8) & 0xff];   // opcode 0x05: target power
const BYTES_CONTROL = [0x00], BYTES_START = [0x07], BYTES_STOP = [0x08, 0x01];
const RESULTS = { 1: "success", 2: "not supported", 3: "invalid parameter", 4: "failed", 5: "not permitted" };
// <<< PARSERS
