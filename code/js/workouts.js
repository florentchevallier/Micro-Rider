"use strict";
/* =====================================================================
   Workouts: built-in workouts and file reading.
   Formats read: JSON (see core.js), .zwo (Zwift), .mrc and .erg. .fit is not planned (useless for power workouts).
   ===================================================================== */
(function (scope) {

const WORKOUTS = [
  { id: "trial", name: "ERG test (3 min 30)", ftp: 250,
    steps: [{ s: 60, w: 100 }, { s: 60, w: 150 }, { s: 60, w0: 150, w1: 200 }, { s: 30, w: 100 }] },
  { id: "demo", name: "Demo workout (38 min)", ftp: 250,
    steps: (() => {
      // The stages of the stroll prototype (in minutes and % of a 250 W FTP).
      const b = [[5, 44], [3, 64], [3, 84], [2, 100], [2, 116], [1, 138], [4, 46], [2, 100], [2, 116], [1, 138], [4, 46], [2, 100], [2, 116], [1, 138], [4, 42]];
      return b.map(([min, pct]) => ({ s: min * 60, pct }));
    })() }
];

// Reading a .zwo file (XML). Powers there are fractions of FTP.
// An unknown element raises an error rather than being silently ignored:
// a workout with a missing piece would be misleading.
function readZwo(text) {
  const doc = new DOMParser().parseFromString(String(text).replace(/^\uFEFF/, ""), "application/xml");
  if (doc.querySelector("parsererror")) throw new Error(".zwo file unreadable (invalid XML)");
  const w = doc.querySelector("workout");
  if (!w) throw new Error("no <workout> element in this file");
  const num = (el, a) => { const v = el.getAttribute(a); if (v === null) throw new Error("attribute " + a + " missing in <" + el.tagName + ">"); return Number(v); };
  const steps = [];
  for (const el of Array.from(w.children)) {
    switch (el.tagName) {
      case "Warmup": case "Cooldown": case "Ramp":
        steps.push({ s: num(el, "Duration"), pct0: num(el, "PowerLow") * 100, pct1: num(el, "PowerHigh") * 100 }); break;
      case "SteadyState": {
        // Some exports (e.g. Sufferfest) write PowerLow/PowerHigh instead of Power: equal = stage, different = ramp.
        if (el.hasAttribute("Power")) { steps.push({ s: num(el, "Duration"), pct: num(el, "Power") * 100 }); break; }
        const down = num(el, "PowerLow") * 100, up = num(el, "PowerHigh") * 100;
        steps.push(down === up ? { s: num(el, "Duration"), pct: down } : { s: num(el, "Duration"), pct0: down, pct1: up }); break;
      }
      case "FreeRide":
        steps.push({ s: num(el, "Duration"), free: true }); break;
      case "IntervalsT": {
        const n = num(el, "Repeat");
        for (let i = 0; i < n; i++) {
          steps.push({ s: num(el, "OnDuration"), pct: num(el, "OnPower") * 100 });
          steps.push({ s: num(el, "OffDuration"), pct: num(el, "OffPower") * 100 });
        }
        break;
      }
      default: throw new Error("element <" + el.tagName + "> not supported in this .zwo file");
    }
  }
  const name = doc.querySelector("name");
  return { name: (name && name.textContent.trim()) || "Zwift workout", ftp: 250, steps };
}

// Reading a .mrc file (power in % of FTP) or .erg file (power in watts): plain text.
// A [COURSE DATA] section of "minutes value" lines: power varies in a straight line from one point to the next
// (two points at the same instant = jump from one stage to another). The "MINUTES PERCENT" or "MINUTES WATTS" line
// of the header gives the unit. The rest (coaching text, [COURSE TEXT]) is ignored.
function readMrc(text, nameFile) {
  const rows = String(text).replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trim());
  const headerEnd = rows.findIndex((l) => /^\[END COURSE HEADER\]/i.test(l)), begin = rows.findIndex((l) => /^\[COURSE DATA\]/i.test(l));
  if (begin < 0) throw new Error("no [COURSE DATA] section: this is not a .mrc/.erg file");
  const header = rows.slice(0, begin);
  const unit = header.map((l) => /^MINUTES\s+(PERCENT|WATTS)\s*$/i.exec(l)).find(Boolean);
  if (!unit) throw new Error("units not found (expected “MINUTES PERCENT” or “MINUTES WATTS” in the header)");
  const percent = unit[1].toUpperCase() === "PERCENT";
  const points = [];
  for (let i = begin + 1; i < rows.length; i++) {
    const l = rows[i];
    if (!l) continue;
    if (/^\[/.test(l)) break;                                           // [END COURSE DATA] or next section
    const m = /^(-?[\d.,]+)\s+(-?[\d.,]+)$/.exec(l);
    if (!m) throw new Error("unreadable line in [COURSE DATA]: “" + l.slice(0, 40) + "”");
    const t = Number(m[1].replace(",", ".")), v = Number(m[2].replace(",", "."));
    if (!isFinite(t) || !isFinite(v) || v < 0) throw new Error("invalid value in [COURSE DATA]: “" + l + "”");
    if (points.length && t < points[points.length - 1][0]) throw new Error("minutes must increase (“" + l + "”)");
    points.push([t, v]);
  }
  if (points.length < 2) throw new Error("[COURSE DATA] has fewer than two points");
  const steps = [];
  for (let i = 1; i < points.length; i++) {
    const [t0, v0] = points[i - 1], [t1, v1] = points[i];
    const s = Math.round((t1 - t0) * 60 * 1000) / 1000;
    if (s <= 0) continue;                                                // instant jump: no duration
    const e = { s };
    if (v0 === v1) e[percent ? "pct" : "w"] = v0; else { e[percent ? "pct0" : "w0"] = v0; e[percent ? "pct1" : "w1"] = v1; }
    steps.push(e);
  }
  if (!steps.length) throw new Error("no duration in [COURSE DATA]");
  const name = header.map((l) => /^(?:DESCRIPTION|FILE NAME)\s*=\s*(.+)$/i.exec(l)).find((m) => m && m[1].trim());
  return { name: name ? name[1].trim() : String(nameFile || "Workout").replace(/\.[^.]+$/, ""), ftp: 250, steps };
}

// Reading a file chosen by the user (name + text content).
function readFile(name, text) {
  if (/\.zwo$/i.test(name)) return readZwo(text);
  if (/\.(mrc|erg)$/i.test(name)) return readMrc(text, name);
  if (/\.json$/i.test(name)) { let d; try { d = JSON.parse(text); } catch (e) { throw new Error("Invalid JSON: " + e.message); } return d; }
  if (/\.fit$/i.test(name)) throw new Error("the .fit format is not supported yet: use a .zwo, .mrc, .erg or .json");
  throw new Error("unrecognised format (expected: .zwo, .mrc, .erg or .json)");
}

scope.Workouts = { WORKOUTS, readZwo, readMrc, readFile };
if (typeof module !== "undefined") module.exports = scope.Workouts;
})(typeof window === "undefined" ? globalThis : window);
