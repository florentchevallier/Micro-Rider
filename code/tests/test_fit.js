// Generates a test .fit (with a pause) to re-read it with fitdecode (test_fit.py).
const Ride = require("../code/js/ride.js"), Fit = require("../code/js/fit.js");
const s = Ride.create(); const t = Date.UTC(2026, 9, 28, 17, 0, 0);
for (let i = 0; i < 120; i++) { const sauter = i >= 60 ? 30000 : 0; s.add(t + i * 1000 + sauter, 150 + (i % 7) * 10, 85, i < 20 ? 0 : 110 + i / 4, i * 7, 7); }
require("fs").writeFileSync(process.argv[2] || "/tmp/test.fit", Fit.towardFit(s, ["Zwift Hub", "HW9 20937", "CAD-BLE0864031"]));
console.log("ok");
