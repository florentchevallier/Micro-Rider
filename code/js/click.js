"use strict";
/* =====================================================================
   Zwift Click: reading the two buttons (Web Bluetooth).
   What we know, from the 2026-10-26 test on a Click (hardware A.0, firmware 1.1.0):
   - service 00000001-19ca-4651-86e5-fa29dcdd09d1; the Click only talks after "RideOn" is written
     to characteristic 00000003;
   - characteristic 00000002 then sends about 9 messages per second "37 08 a 10 b":
     a = button 1 ("+"), b = button 2 ("−"), equal to 1 at rest and 0 when the button is pressed;
   - "19 10 xx": battery level in % (about every 5 s).
   The UUIDs and the format come from unofficial projects and from this test, not from Zwift documentation.
   ===================================================================== */
(function (scope) {

const ZWIFT = "00000001-19ca-4651-86e5-fa29dcdd09d1";
const car = (n) => "0000000" + n + "-19ca-4651-86e5-fa29dcdd09d1";
const RIDEON = [0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e];                 // "RideOn" in ASCII
const hex = (dv) => Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength)).map((b) => b.toString(16).padStart(2, "0")).join(" ");

const hooks = { log() {}, change() {}, plus() {}, minus() {}, remember() {}, refuse() { return false; } };
function connectionGatt(device, ms = 15000) {                           // give up after ms if the device does not answer
  return new Promise((ok, no) => {
    const t = setTimeout(() => { try { device.gatt.disconnect(); } catch (e) { /* already cut */ } no(new Error("no answer from the Click (asleep, out of range, or already connected elsewhere?)")); }, ms);
    device.gatt.connect().then((s) => { clearTimeout(t); ok(s); }, (e) => { clearTimeout(t); no(e); });
  });
}
const CK = { connect: false, connection: false, device: null, battery: null };
let session = 0, trials = 0, deliberate = false, timer = null;
let buttons = null;                                                     // previous state of each button (true = pressed), null = not seen yet

// Click messages: one type byte, then "number + integer" fields (protobuf encoding with simple integers).
function fields(o) {
  const r = {}; let i = 1;
  while (i < o.length) {
    const key = o[i++], num = key >> 3;
    if ((key & 7) !== 0) return null;                                  // we can only read simple integers
    let v = 0, dec = 0, b;
    do { if (i >= o.length) return null; b = o[i++]; v |= (b & 0x7f) << dec; dec += 7; } while (b & 0x80);
    r[num] = v;
  }
  return r;
}

function packet(mySession, dv) {
  if (mySession !== session) return;                                    // message from an old connection: ignored
  const o = Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength));
  const f = o.length > 1 ? fields(o) : null;
  if (!f) return;
  if (o[0] === 0x37 && f[1] !== undefined && f[2] !== undefined) {
    const state = [f[1] === 0, f[2] === 0];
    if (buttons) {
      if (state[0] && !buttons[0]) hooks.plus();                       // we act on press, not on release
      if (state[1] && !buttons[1]) hooks.minus();
    }
    buttons = state;                                                      // the first message sets the state without triggering anything
  } else if (o[0] === 0x19 && f[2] !== undefined && f[2] !== CK.battery) {
    CK.battery = f[2]; hooks.change();
  }
}

async function open(device) {
  // The Zwift Hub exposes the same service as the Click: connecting to it would make it lose control (FTMS "not authorized").
  if (hooks.refuse(device)) { const e = new Error("that is the trainer, not the Click"); e.name = "DeviceRefused"; throw e; }
  session++; const mySession = session;
  buttons = null; CK.battery = null;
  CK.device = device;
  device.addEventListener("gattserverdisconnected", () => {
    if (device !== CK.device || mySession !== session) return;
    CK.connect = false; CK.connection = false; hooks.change();
    if (deliberate) return;
    hooks.log("Click disconnected.");
    retry(device);
  });
  const server = await connectionGatt(device);
  const service = await server.getPrimaryService(ZWIFT);
  const notification = await service.getCharacteristic(car(2));
  const write = await service.getCharacteristic(car(3));
  notification.addEventListener("characteristicvaluechanged", (e) => packet(mySession, e.target.value));
  await notification.startNotifications();
  // The Click stays silent until it has received "RideOn": it is the initial exchange.
  const data = Uint8Array.from(RIDEON);
  if (write.properties.writeWithoutResponse && !write.properties.write) await write.writeValueWithoutResponse(data);
  else await write.writeValueWithResponse(data);
  CK.connect = true; CK.connection = false; trials = 0;
  hooks.log("Click connected: " + (device.name || "unnamed") + ".");
  hooks.remember("click", device);
  hooks.change();
}

// The Click goes to sleep and disconnects easily: three new attempts, without choosing the device again.
function retry(device) {
  if (trials >= 3) { hooks.log("Click: reconnection abandoned (press a button to reconnect it)."); return; }
  trials++;
  CK.connection = true; hooks.change();
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (deliberate || device !== CK.device) return;
    try { await open(device); hooks.log("Click reconnected."); }
    catch (e) {
      hooks.log("Click : reconnection impossible (" + (e && e.name) + ").");
      CK.connection = false;
      if (device.gatt.connected) device.gatt.disconnect(); else retry(device);
      hooks.change();
    }
  }, 3000);
}

async function connect(known) {
  deliberate = false; trials = 0; CK.connection = true; hooks.change();
  try {
    let device = known;
    if (device) hooks.log("Reconnecting to the remembered Click: " + (device.name || "unnamed") + "…");
    else {
      hooks.log("Looking for the Click…");
      device = await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: "Zwift" }], exclusionFilters: [{ namePrefix: "Zwift Hub" }], optionalServices: [ZWIFT, 0x180f] });
    }
    await open(device);
  } catch (e) {
    CK.connection = false;
    if (e && e.name === "NotFoundError") hooks.log("No Click device chosen.");
    else if (e && e.name === "DeviceRefused") { hooks.log("⚠ Click : " + e.message + " – pick “Zwift Click”."); hooks.info("You picked the trainer, not the Click. Wake the Click (press a button) then pick “Zwift Click”."); }
    else {
      hooks.log("⚠ Click : " + (e && e.name) + " – " + (e && e.message));
      hooks.info("Could not connect to the Click. It may already be connected to Zwift (phone, computer): close them, then press a Click button to wake it.");
      if (CK.device && CK.device.gatt && CK.device.gatt.connected) { deliberate = true; CK.device.gatt.disconnect(); }
    }
    hooks.change();
  }
}

function disconnect() {
  deliberate = true; clearTimeout(timer); session++;
  const d = CK.device; CK.connect = false; CK.connection = false; CK.battery = null; CK.device = null; buttons = null;
  if (d && d.gatt && d.gatt.connected) d.gatt.disconnect();
  hooks.log("Click disconnected (on purpose).");
  hooks.change();
}

hooks.info = () => {};
scope.Click = { hooks, CK, available: () => !!navigator.bluetooth, connect, disconnect, fields, hex };
if (typeof module !== "undefined") module.exports = scope.Click;
})(typeof window === "undefined" ? globalThis : window);
