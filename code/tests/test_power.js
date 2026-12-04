// Tests of parseCyclingPower (crank data) and smoothedPower (loads parsers.js as is)
const fs = require("fs"), vm = require("vm"), path = require("path");
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/parsers.js"), "utf8") + "\nthis.parseCyclingPower = parseCyclingPower; this.cadenceCrank = cadenceCrank; this.smoothedPower = smoothedPower;", ctx);
let ok = 0, ko = 0; const check = (n, c, d) => { c ? ok++ : (ko++, console.log("KO  " + n, d !== undefined ? d : "")); };
const dv = (...o) => new DataView(Uint8Array.from(o).buffer);

// --- Cycling Power Measurement
let r = ctx.parseCyclingPower(dv(0x00, 0x00, 0xc8, 0x00));
check("power only: 200 W, no crank data", r.power === 200 && r.turns === undefined, r);
r = ctx.parseCyclingPower(dv(0x20, 0x00, 0x2c, 0x01, 0x10, 0x00, 0x00, 0x04));
check("with crank data (flag 0x20): 300 W, 16 turns, time 1024", r.power === 300 && r.turns === 16 && r.time === 1024, r);
r = ctx.parseCyclingPower(dv(0x21, 0x00, 0x64, 0x00, 0x32, 0x05, 0x00, 0x00, 0x08));
check("balance (1 byte) before the crank data: offsets right", r.power === 100 && r.turns === 5 && r.time === 2048, r);
r = ctx.parseCyclingPower(dv(0x34, 0x00, 0x96, 0x00, 0x11, 0x22, 1, 0, 0, 0, 0x00, 0x04, 0x07, 0x00, 0x00, 0x08));
check("torque (2) + wheel (6) before the crank data: offsets right", r.power === 150 && r.turns === 7 && r.time === 2048, r);
r = ctx.parseCyclingPower(dv(0x00, 0x00, 0xff, 0xff));
check("negative power is decoded as such (the sensor code clamps it to 0)", r.power === -1, r);
// cadence from the crank data of two successive packets: 2 turns in 1.5 s = 80 rpm
const a = ctx.parseCyclingPower(dv(0x20, 0x00, 0x64, 0x00, 100, 0, 0xe8, 0x03)), b = ctx.parseCyclingPower(dv(0x20, 0x00, 0x64, 0x00, 102, 0, 0xe8 + 0x00, 0x09));
check("cadence from power packets: 80 rpm", Math.abs(ctx.cadenceCrank({ turns: a.turns, time: a.time }, b) - 80) < 1e-9, [a, b]);

// --- smoothing: mean of the last 3 s, 0 after 4 s of silence
const S = (...l) => l.map(([t, w]) => ({ t, w }));
check("no packet yet: 0 W", ctx.smoothedPower([], 1000) === 0);
check("one packet: its value", ctx.smoothedPower(S([1000, 200]), 1500) === 200);
check("steady 200 W then 300 W: mean of the window", Math.abs(ctx.smoothedPower(S([0, 200], [1000, 200], [2000, 300], [3000, 300]), 3000) - 250) < 1e-9);
check("old packets (> 3 s) leave the window", ctx.smoothedPower(S([0, 100], [3500, 300]), 4000) === 300);
check("window empty but sensor not silent (3.5 s since the last packet): last value kept", ctx.smoothedPower(S([1000, 240]), 4500) === 240);
check("silent for 4 s: 0 W", ctx.smoothedPower(S([1000, 240]), 5000) === 0);
check("coasting (0 W packets) brings the mean down progressively", Math.abs(ctx.smoothedPower(S([0, 300], [1000, 300], [2000, 0], [3000, 0]), 3000) - 150) < 1e-9);
console.log(ok + " OK, " + ko + " KO");
process.exitCode = ko ? 1 : 0;
