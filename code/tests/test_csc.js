// Tests of parseCsc / crankCadence (loads parseurs.js as is)
const fs = require("fs"), vm = require("vm");
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync("/home/claude/mr/code/js/parsers.js", "utf8") + "\nthis.parseCsc = parseCsc; this.cadenceCrank = cadenceCrank;", ctx);
let ok = 0, ko = 0; const check = (n, c, d) => { c ? ok++ : (ko++, console.log("KO  " + n, d !== undefined ? d : "")); };
const dv = (...o) => new DataView(Uint8Array.from(o).buffer);
// crank only: flags 0x02, revolutions 0x0010, time 0x0400 (= 1 s)
let r = ctx.parseCsc(dv(0x02, 0x10, 0x00, 0x00, 0x04));
check("crank only: turns 16, time 1024", r.turns === 16 && r.time === 1024 && r.turnsWheel === undefined, r);
// wheel + crank: flags 0x03, wheel 6 bytes then crank
r = ctx.parseCsc(dv(0x03, 1, 0, 0, 0, 0x00, 0x04, 0x20, 0x00, 0x00, 0x08));
check("wheel + crank: wheel read then crank at the right offset", r.turnsWheel === 1 && r.timeWheel === 1024 && r.turns === 32 && r.time === 2048, r);
// wheel only: no crank
r = ctx.parseCsc(dv(0x01, 5, 0, 0, 0, 0x00, 0x04));
check("wheel only: no crank data", r.turns === undefined && r.turnsWheel === 5, r);
// cadence: 2 turns in 1.5 s = 80 rpm
check("cadence: 2 turns in 1.5 s = 80", Math.abs(ctx.cadenceCrank({ turns: 100, time: 1000 }, { turns: 102, time: 1000 + 1536 }) - 80) < 1e-9);
check("cadence: 16-bit counter overflow", Math.abs(ctx.cadenceCrank({ turns: 65535, time: 65000 }, { turns: 1, time: 500 }) - (2 / ((500 + 536) / 1024) * 60)) < 1e-9);
check("cadence: no new revolution = unchanged value (undefined)", ctx.cadenceCrank({ turns: 7, time: 300 }, { turns: 7, time: 300 }) === undefined);
check("cadence: first packet without a previous one = undefined", ctx.cadenceCrank(null, { turns: 7, time: 300 }) === undefined);
console.log(ok + " OK, " + ko + " KO");
