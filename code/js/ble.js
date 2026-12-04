"use strict";
/* =====================================================================
   BLUETOOTH: trainer (power, cadence, resistance) and heart-rate sensor.
   Same logic as the first prototype (validated with the Zwift Hub and the HW9), without a screen:
   the application plugs its own displays into the "hooks" (BLE.hooks).
   The byte conversions are in parsers.js (block identical to ble-diagnostic.html).
   ===================================================================== */
(function (scope) {

const hooks = {
  log: () => {},                 // (text)
  info: () => {},                // (text) message to the user
  change: () => {},              // the state of a connection changed
  trainerConnect: () => {},     // the trainer is ready (control requested)
  trainerLost: () => {},        // the trainer disconnected
  remember: () => {}            // (role, device) successful connection: to remember for next time
};
const log = (m) => hooks.log(m);
const info = (m) => hooks.info(m);

const NAMES = {
  0x1826: "Fitness Machine (FTMS)", 0x1818: "Cycling Power", 0x180d: "Heart Rate", 0x180f: "Battery", 0x180a: "Device Information",
  0x2acc: "FTMS Feature", 0x2ad2: "Indoor Bike Data", 0x2ad9: "FTMS Control Point", 0x2ada: "FTMS Status",
  0x2ad3: "Training Status", 0x2ad6: "Supported Resistance Range", 0x2ad8: "Supported Power Range",
  0x2a63: "Cycling Power Measurement", 0x2a65: "Cycling Power Feature", 0x2a5d: "Sensor Location",
  0x2a37: "Heart Rate Measurement", 0x2a38: "Body Sensor Location", 0x2a39: "HR Control Point",
  0x2a19: "Battery Level", 0x2a29: "Manufacturer Name", 0x2a24: "Model Number", 0x2a26: "Firmware Revision"
};
function nameUuid(uuid) {
  const c = uuidShort(uuid);
  return c !== null ? "0x" + c.toString(16) + " " + (NAMES[c] || "(other)") : uuid;
}

const TR = {
  device: null, cp: null, connection: false, connect: false, control: false, resume: false,
  ftms: null, power: null, prevPower: null, cadCrank: 0, tCrank: 0, last: 0, fcRelay: false,
  wait: null, file: Promise.resolve(), enVolume: false, sent: null, tSend: 0, tCheck: 0, failures: 0
};
const FC = { device: null, connection: false, connect: false, hr: null, last: 0 };
// External power/cadence sensor, one Bluetooth slot for both: a cadence sensor (Garmin, Wahoo: Cycling Speed and Cadence service),
// or a power meter (pedals, crank: Cycling Power service, which usually carries the cadence too).
// What it provides (hasPower, hasCadence) is known once connected; it then takes priority over the trainer for those values.
// (The name CAD dates from when it was only a cadence sensor; it is kept, with the "cad" role of the page.)
const CAD = { device: null, connection: false, connect: false, prev: null, cad: 0, tEvt: 0, hasPower: false, hasCadence: false, samples: [] };

const describe = (c) => ["read", "write", "writeWithoutResponse", "notify", "indicate"].filter((k) => c.properties[k]).join(", ");
function errorBle(that, e) {
  if (e && e.name === "NotFoundError") { log(that + ": no device chosen."); info(""); return; }
  log("⚠ " + that + " : " + (e && e.name) + " – " + (e && e.message));
  log("   Hints: device already taken by another app (Zwift, phone, watch)? Bluetooth allowed for Chrome in System Settings?");
  info("⚠ " + that + " : " + ((e && e.message) || "error") + " (details in the Bluetooth log)");
}
async function subscribe(c, name, process) {
  try {
    c.addEventListener("characteristicvaluechanged", (e) => process(e.target.value));
    await c.startNotifications();
    log("Subscribed to " + name + ".");
  } catch (e) { log("⚠ subscription to " + name + " failed: " + e.name + " – " + e.message); }
}
async function inventory(server) {
  const perUuid = {};
  const services = await server.getPrimaryServices();
  for (const s of services) {
    log("Service " + nameUuid(s.uuid));
    let chars = [];
    try { chars = await s.getCharacteristics(); } catch (e) { log("   ⚠ unreadable characteristics: " + e.message); }
    for (const c of chars) { log("   " + nameUuid(c.uuid) + "  [" + describe(c) + "]"); perUuid[c.uuid] = c; }
  }
  if (!services.length) log("⚠ no accessible service.");
  return perUuid;
}

// Received values, with expiry: without a new packet, they fall back to 0.
// Returns the fields for which a Bluetooth source is connected (the others: absent).
function read(now) {
  const r = {};
  if (TR.connect) {
    const fresh = now - TR.last < 4000;
    const f = TR.ftms || {}, p = TR.power || {};
    const pow = f.power !== undefined ? f.power : p.power;
    let cad = f.cadence;
    if (cad === undefined) cad = (now - TR.tCrank < 2500) ? TR.cadCrank : 0;
    r.power = fresh ? Math.max(0, pow || 0) : 0;
    r.cadence = fresh ? Math.max(0, cad || 0) : 0;
    if (fresh && f.fc > 0) r.fc = f.fc;     // heart rate relayed by the trainer (strap paired with it); a sensor connected directly takes priority below
  }
  if (FC.connect) r.fc = (FC.hr && now - FC.last < 5000) ? FC.hr.fc : 0;
  // The external sensor, when connected, takes priority over the trainer for what it provides: the cadence (which the trainer takes
  // several turns to detect) and/or the power (smoothed over 3 s, 0 when the sensor is silent). See also onDisconnectionCadence.
  if (CAD.connect && CAD.hasCadence) r.cadence = (now - CAD.tEvt < 2500) ? CAD.cad : 0;
  if (CAD.connect && CAD.hasPower) r.power = smoothedPower(CAD.samples, now);
  return r;
}

// ============================ TRAINER ============================
// Commands go through one after the other (the Control Point handles only one at a time).
function control(name, bytes, silent) {
  if (!TR.cp) return Promise.resolve(null);
  const task = TR.file.then(() => send(name, bytes, silent));
  TR.file = task.catch(() => {});
  return task;
}
async function send(name, bytes, silent) {
  const cp = TR.cp;
  if (!cp) return null;
  const data = Uint8Array.from(bytes);
  if (!silent) log("→ " + name + " : " + hex(new DataView(data.buffer)));
  const wait = new Promise((resolve) => {
    TR.wait = { op: bytes[0], silent, resolve, t: setTimeout(() => { log("⚠ no answer to “" + name + "” (3 s)"); TR.wait = null; resolve(null); }, 3000) };
  });
  try {
    if (cp.writeValueWithResponse) await cp.writeValueWithResponse(data); else await cp.writeValue(data);
  } catch (e) {
    if (TR.wait) { clearTimeout(TR.wait.t); TR.wait = null; }
    log("⚠ write “" + name + "” failed: " + e.name + " – " + e.message);
    return null;
  }
  return wait;
}
function responseControl(dv) {
  const b = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
  const calm = TR.wait && TR.wait.silent && b[0] === 0x80 && b[2] === 1;
  if (!calm) {
    log("← Control Point : " + hex(dv));
    if (b[0] === 0x80) log("   response to opcode 0x" + b[1].toString(16) + " : " + (RESULTS[b[2]] || "code " + b[2]));
  }
  if (b[0] === 0x80 && TR.wait && TR.wait.op === b[1]) {
    clearTimeout(TR.wait.t); const r = TR.wait.resolve; TR.wait = null; r(b[2]);
  }
}

async function connectTrainer(known) {
  TR.connection = true; hooks.change();
  try {
    let device = known;
    if (device) log("Reconnecting to the remembered trainer: " + (device.name || "(unnamed)") + "…");
    else {
      log("Looking for the trainer…");
      device = await navigator.bluetooth.requestDevice({
        filters: [{ services: [0x1826] }, { services: [0x1818] }],
        optionalServices: [0x1826, 0x1818, 0x180f, 0x180a]
      });
    }
    await openTrainer(device);
  } catch (e) {
    errorBle("Trainer", e);
    if (TR.device && TR.device.gatt && TR.device.gatt.connected) TR.device.gatt.disconnect();
  }
  TR.connection = false; hooks.change();
}

// device.gatt.connect() can wait a very long time for an absent device: after ms, we give up.
function connectionGatt(device, ms = 15000) {
  return new Promise((ok, no) => {
    const t = setTimeout(() => { try { device.gatt.disconnect(); } catch (e) { /* already cut */ } no(new Error("no answer from the device (off, out of range, or already connected elsewhere?)")); }, ms);
    device.gatt.connect().then((s) => { clearTimeout(t); ok(s); }, (e) => { clearTimeout(t); no(e); });
  });
}
// Devices the user has already authorized for this page (allows reconnecting without choosing again).
async function devicesAllowed() {
  try { return navigator.bluetooth && navigator.bluetooth.getDevices ? await navigator.bluetooth.getDevices() : null; }
  catch (e) { return null; }
}
async function openTrainer(device) {
  Object.assign(TR, { device, cp: null, connect: false, control: false, ftms: null, power: null, prevPower: null,
    cadCrank: 0, tCrank: 0, last: 0, wait: null, file: Promise.resolve(), enVolume: false,
    sent: null, tSend: 0, tCheck: 0, failures: 0, resume: false });
  device.addEventListener("gattserverdisconnected", onDisconnectionTrainer);
  const server = await connectionGatt(device);
  log("Trainer connected: " + (device.name || "(unnamed)"));
  const c = await inventory(server);

  const feat = c[cannon(0x2acc)];
  if (feat) {
    try {
      const dv = await feat.readValue();
      const target = dv.getUint32(4, true);
      log("Supported commands: target power " + (target & (1 << 3) ? "yes" : "no") + ", slope simulation " + (target & (1 << 13) ? "yes" : "no"));
    } catch (e) { log("⚠ FTMS Feature read: " + e.message); }
  }
  if (!c[cannon(0x2ad2)] && !c[cannon(0x2a63)]) throw new Error("neither Indoor Bike Data nor Cycling Power: incompatible trainer");
  if (c[cannon(0x2ad2)]) await subscribe(c[cannon(0x2ad2)], "Indoor Bike Data", (dv) => {
    try {
      TR.ftms = parseIndoorBike(dv); TR.last = performance.now();
      if (TR.ftms.fc > 0 && !TR.fcRelay) { TR.fcRelay = true; log("Heart rate relayed by the trainer: " + TR.ftms.fc + " bpm (no separate sensor connection needed)."); }
    } catch (e) { log("⚠ unreadable FTMS packet: " + hex(dv)); }
  });
  if (c[cannon(0x2a63)]) await subscribe(c[cannon(0x2a63)], "Cycling Power Measurement", (dv) => {
    try {
      const r = parseCyclingPower(dv);
      const cad = cadenceCrank(TR.prevPower, r);
      if (cad !== undefined) { TR.cadCrank = cad; TR.tCrank = performance.now(); }
      TR.prevPower = r; TR.power = r; TR.last = performance.now();
    } catch (e) { log("⚠ unreadable Cycling Power packet: " + hex(dv)); }
  });
  if (c[cannon(0x2ada)]) await subscribe(c[cannon(0x2ada)], "FTMS Status", (dv) => {
    if (dv.getUint8(0) !== 0x12) log("FTMS status: " + hex(dv));     // 0x12 = slope echo: too frequent for the log
  });
  if (c[cannon(0x2ad9)]) { TR.cp = c[cannon(0x2ad9)]; await subscribe(TR.cp, "Control Point", responseControl); }

  TR.connect = true; TR.fcRelay = false;
  hooks.remember("trainer", device);
  hooks.trainerConnect();
  hooks.change();

  if (!TR.cp) { log("No Control Point: the resistance will not be controlled."); info("Trainer connected, without resistance control."); return; }
  const r = await control("Request Control", BYTES_CONTROL);
  if (r === 1) {
    TR.control = true;
    control("Start or Resume", BYTES_START);
    log("Trainer control granted.");
    info("Trainer connected: the resistance follows the workout (ERG) or stays free.");
  } else {
    log("⚠ trainer control not granted.");
    info("⚠ Trainer connected, but it refuses resistance control.");
  }
}

function onDisconnectionTrainer() {
  const was = TR.connect;
  TR.connect = false; TR.control = false; TR.cp = null; TR.enVolume = false;
  log("Trainer disconnected.");
  if (was) { info("Trainer disconnected."); hooks.trainerLost(); }
  hooks.change();
}
async function disconnectTrainer() {
  if (TR.control) await control("Stop", BYTES_STOP);
  if (TR.device && TR.device.gatt.connected) TR.device.gatt.disconnect();
}

// Setpoint sent to the trainer: { mode:"erg", w, index } (target power) or { mode:"free", slope }
// (slope simulation, 0 % by default: free resistance). It is only sent if it changes
// (at least 2 W difference, or another stage), at most once per second, and it is resent every 30 s.
const THRESHOLD_W = 2, RESEND_MS = 30000, THRESHOLD_SLOPE = 0.2;
function updateSetpoint(setpoint, now) {
  if (!TR.connect || !TR.control || TR.enVolume || TR.failures >= 3) return;
  const e = TR.sent;
  // A slope change (virtual gear) goes out without waiting for the one-second pause between two checks.
  // Same for a clear change of the ERG target within a single stage (user adjustment: ±5 %).
  const urgent = e && ((setpoint.mode === "free" && e.mode === "free" && Math.abs(setpoint.slope - e.slope) >= THRESHOLD_SLOPE) ||
                       (setpoint.mode === "erg" && e.mode === "erg" && setpoint.index === e.index && Math.abs(setpoint.w - e.w) >= 10));
  if (!urgent && now - TR.tCheck < 1000) return;
  TR.tCheck = now;
  let must;
  if (!e || e.mode !== setpoint.mode || now - TR.tSend >= RESEND_MS) must = true;
  else if (setpoint.mode === "erg") must = setpoint.index !== e.index || Math.abs(setpoint.w - e.w) >= THRESHOLD_W;
  else must = Math.abs(setpoint.slope - e.slope) >= THRESHOLD_SLOPE;
  if (!must) return;
  TR.enVolume = true;
  const name = setpoint.mode === "erg" ? "Target " + setpoint.w + " W" : "Free, slope " + setpoint.slope + " %";
  const bytes = setpoint.mode === "erg" ? bytesPower(setpoint.w) : bytesSimulation(setpoint.slope);
  control(name, bytes, true).then((r) => {
    TR.enVolume = false;
    if (r === 1) {
      const changeMode = !TR.sent || TR.sent.mode !== setpoint.mode;
      const changePalier = setpoint.mode === "erg" && TR.sent && TR.sent.index !== setpoint.index;
      const changeSlope = setpoint.mode === "free" && !changeMode && Math.abs(setpoint.slope - (TR.sent ? TR.sent.slope : setpoint.slope)) >= THRESHOLD_SLOPE;
      TR.sent = Object.assign({}, setpoint); TR.tSend = performance.now(); TR.failures = 0;
      if (changeMode || changePalier || changeSlope) log("Setpoint sent: " + name);
    } else if (TR.connect && r === 5 && !TR.resume) {
      // "Not authorized": the trainer lost control (another connection, sleep...). We ask for it again, then resend the setpoint.
      TR.resume = true;
      log("Control lost: requesting control from the trainer again…");
      control("Request Control", BYTES_CONTROL).then((c) => {
        TR.resume = false;
        if (c === 1) { control("Start or Resume", BYTES_START); TR.control = true; TR.failures = 0; TR.sent = null; log("Trainer control regained."); }
        else { TR.failures++; log("⚠ trainer control not regained."); }
      });
    } else if (TR.connect) {
      TR.failures++;
      log("⚠ setpoint “" + name + "” not confirmed (attempt " + TR.failures + "/3)");
      if (TR.failures >= 3) info("⚠ The trainer no longer confirms commands.");
    }
  });
}

// ============================ HEART RATE ============================
async function connectFc(known) {
  FC.connection = true; hooks.change();
  try {
    let device = known;
    if (device) log("Reconnecting to the remembered heart-rate sensor: " + (device.name || "(unnamed)") + "…");
    else {
      log("Looking for the heart-rate sensor…");
      device = await navigator.bluetooth.requestDevice({
        filters: [{ services: [0x180d] }],
        exclusionFilters: [{ namePrefix: "Zwift" }, { namePrefix: "ZWIFT" }],    // the Hub exposes an empty heart-rate service
        optionalServices: [0x180d, 0x180f, 0x180a]
      });
    }
    FC.device = device; FC.hr = null; FC.last = 0;
    device.addEventListener("gattserverdisconnected", onDisconnectionFc);
    const server = await connectionGatt(device);
    log("Heart-rate sensor connected: " + (device.name || "(unnamed)"));
    const c = await inventory(server);
    if (!c[cannon(0x2a37)]) throw new Error("no standard heart-rate measurement");
    await subscribe(c[cannon(0x2a37)], "Heart Rate Measurement", (dv) => {
      try { FC.hr = parseHR(dv); FC.last = performance.now(); } catch (e) { log("⚠ unreadable heart-rate packet: " + hex(dv)); }
    });
    FC.connect = true;
    hooks.remember("fc", device);
  } catch (e) {
    errorBle("Heart-rate sensor", e);
    if (FC.device && FC.device.gatt && FC.device.gatt.connected) FC.device.gatt.disconnect();
  }
  FC.connection = false; hooks.change();
}
// ============================ CADENCE SENSOR ============================
async function connectCadence(known) {
  CAD.connection = true; hooks.change();
  try {
    let device = known;
    if (device) log("Reconnecting to the remembered power/cadence sensor: " + (device.name || "(unnamed)") + "…");
    else {
      log("Looking for the power/cadence sensor…");
      device = await navigator.bluetooth.requestDevice({
        filters: [{ services: [0x1816] }, { services: [0x1818] }],      // cadence sensor or power meter
        optionalServices: [0x1816, 0x1818, 0x180f, 0x180a]
      });
    }
    CAD.device = device; CAD.prev = null; CAD.cad = 0; CAD.tEvt = 0; CAD.samples = []; CAD.hasPower = false; CAD.hasCadence = false;
    device.addEventListener("gattserverdisconnected", onDisconnectionCadence);
    const server = await connectionGatt(device);
    log("Power/cadence sensor connected: " + (device.name || "(unnamed)"));
    const c = await inventory(server);
    const power = c[cannon(0x2a63)];
    let csc = c[cannon(0x2a5b)];
    if (!power && !csc) throw new Error("no standard power or speed/cadence measurement");
    if (csc) {
      const feat = c[cannon(0x2a5c)];                      // CSC Feature: bit 1 = crank data
      if (feat) {
        try { const f = (await feat.readValue()).getUint16(0, true); if (!(f & 0x02)) throw new Error("this sensor only measures wheel speed, not cadence"); }
        catch (e) {
          if (!/wheel speed/.test(e.message)) log("⚠ unreadable CSC Feature: " + e.message);
          else if (!power) throw e;                        // cadence sensor alone: the wheel-only ones are refused
          else csc = null;                                 // power meter + speed sensor: only the power part is used
        }
      }
    }
    // The cadence comes from the Speed and Cadence service when the device has it, otherwise from the crank data of the power packets.
    CAD.hasCadence = !!csc; CAD.hasPower = !!power;
    if (csc) await subscribe(csc, "CSC Measurement", (dv) => {
      try {
        const cur = parseCsc(dv);
        if (cur.turns === undefined) return;
        const cad = cadenceCrank(CAD.prev, cur);
        CAD.prev = { turns: cur.turns, time: cur.time };
        if (cad !== undefined) { CAD.cad = cad; CAD.tEvt = performance.now(); }
      } catch (e) { log("⚠ unreadable cadence packet: " + hex(dv)); }
    });
    if (power) await subscribe(power, "Cycling Power Measurement (sensor)", (dv) => {
      try {
        const r = parseCyclingPower(dv), t = performance.now();
        CAD.samples.push({ t, w: Math.max(0, r.power) });
        while (CAD.samples.length && t - CAD.samples[0].t > 5000) CAD.samples.shift();
        if (!csc && r.turns !== undefined) {               // crank data in the power packets: cadence
          if (!CAD.hasCadence) { CAD.hasCadence = true; log("The power meter also gives the cadence."); hooks.change(); }
          const cad = cadenceCrank(CAD.prev, r);
          CAD.prev = { turns: r.turns, time: r.time };
          if (cad !== undefined) { CAD.cad = cad; CAD.tEvt = t; }
        }
      } catch (e) { log("⚠ unreadable power packet: " + hex(dv)); }
    });
    log("This sensor provides: " + [CAD.hasPower ? "power" : "", CAD.hasCadence ? "cadence" : (power ? "cadence (if the packets carry it)" : "")].filter(Boolean).join(" + ") + ".");
    CAD.connect = true;
    hooks.remember("cad", device);
  } catch (e) {
    errorBle("Power/cadence sensor", e);
    if (CAD.device && CAD.device.gatt && CAD.device.gatt.connected) CAD.device.gatt.disconnect();
  }
  CAD.connection = false; hooks.change();
}
function onDisconnectionCadence() {
  const was = CAD.connect;
  CAD.connect = false; CAD.hasPower = false; CAD.hasCadence = false; CAD.samples = [];
  log("Power/cadence sensor disconnected: the trainer takes over.");
  if (was) info("Power/cadence sensor disconnected.");
  hooks.change();
}
function disconnectCadence() { if (CAD.device && CAD.device.gatt.connected) CAD.device.gatt.disconnect(); }

function onDisconnectionFc() {
  const was = FC.connect;
  FC.connect = false;
  log("Heart-rate sensor disconnected.");
  if (was) info("Heart-rate sensor disconnected.");
  hooks.change();
}
function disconnectFc() { if (FC.device && FC.device.gatt.connected) FC.device.gatt.disconnect(); }

scope.BLE = { devicesAllowed, hooks, TR, FC, CAD, available: () => !!navigator.bluetooth, read, updateSetpoint, hex,
              connectTrainer, disconnectTrainer, connectFc, disconnectFc, connectCadence, disconnectCadence };
})(window);
