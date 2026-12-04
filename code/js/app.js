"use strict";
/* =====================================================================
   APPLICATION: connects the inputs (Bluetooth or simulation sliders), the core (physics, workout)
   and the chosen display mode. The computation runs in a "tick" driven by a Worker (not slowed down
   when the window is hidden); drawing follows requestAnimationFrame.
   ===================================================================== */
(function () {
const $ = (id) => document.getElementById(id);
const memo = {
  read(k, d) { try { const v = localStorage.getItem("micro-rider." + k); return v === null ? d : v; } catch (e) { return d; } },
  write(k, v) { try { localStorage.setItem("micro-rider." + k, v); } catch (e) { /* storage unavailable: harmless */ } }
};
// ---- One-time import of the data saved by the versions before the English rename (r34).
// Old entries are copied under their new names (and their old keys/values translated); the old entries are never deleted.
(function importLegacyStorage() {
  const KEYS = {"seance": "workout", "touche": "key", "borne": "cabinet", "ouverte": "open", "reglages": "settings", "cyclistes": "cyclists", "voiture": "car", "defilement": "scrolling", "monde": "world", "vue": "view", "commandes": "controls", "diapo": "slide", "veille": "idle", "vol": "volume", "muet": "mute", "journal": "logbook", "jeu": "game", "bataille": "battleship", "sortie": "ride", "dossier": "folder", "seances": "workouts", "moins": "minus", "haut": "up", "bas": "down", "gauche": "left", "droite": "right"}, VALUES = {"garcon": "boy", "femme": "woman", "deux": "both", "jamais": "never", "jeu": "game", "asphalte": "asphalt", "paves": "cobbles"}, JSONKEYS = {"nom": "name", "branche": "branch", "chemins": "paths", "seance": "workout", "historique": "history"};
  const rename = (s, t) => String(s).replace(/[A-Za-z0-9_$]+/g, (w) => (Object.prototype.hasOwnProperty.call(t, w) ? t[w] : w));
  const fixJson = (o) => Array.isArray(o) ? o.map(fixJson)
    : (o && typeof o === "object") ? Object.fromEntries(Object.entries(o).map(([k, v]) => [Object.prototype.hasOwnProperty.call(JSONKEYS, k) ? JSONKEYS[k] : k, fixJson(v)])) : o;
  try {
    const old = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf("micro-rider.") === 0) old.push(k); }
    for (const k of old) {
      const nk = rename(k, KEYS);
      if (nk !== k && localStorage.getItem(nk) !== null) continue;
      let v = localStorage.getItem(k);
      if (v !== null && Object.prototype.hasOwnProperty.call(VALUES, v)) v = VALUES[v];
      else if (v && (v[0] === "{" || v[0] === "[")) { try { v = JSON.stringify(fixJson(JSON.parse(v))); } catch (e) { /* keep as is */ } }
      if (v !== null && (nk !== k || v !== localStorage.getItem(k))) localStorage.setItem(nk, v);
    }
  } catch (e) { /* storage unavailable: nothing to import */ }
})();
const mmss = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

// ---------------- state ----------------
const state = Core.createState();
const input = { power: 0, cadence: 0, fc: 0 };
const player = Core.createPlayer();
const sim = { power: 150, cadence: 85, fc: 130, followTarget: false };
let history = [], pauseAuto = false, lastSecond = -1;
let captureScreen = null, finishedAt = null, captureTried = false;   // screenshot taken ~3.5 s after a workout ends (zoom back to the full view)
let historyFree = [], lastSecFree = -1;       // rolling trace (one sample per second) for the "free ride" graph, independent of the workout
let defs = {}, defCurrent = null;
let setpointErg = false;
let adjustErg = 0;                                           // ERG target adjustment, in % (multiple of 5, −50 to +50)
const STEP_ERG = 5, LIMIT_ERG = 50;
const targetAdjusted = (w) => Math.max(0, Math.min(1000, Math.round(w * (1 + adjustErg / 100))));
const sign = (n) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n);
let ride = Ride.create(), lastSecondRec = -1, confirmNew = null;
let gear = Core.GEARS.default;                         // virtual gear, 1 to 24
let modeName = "stroll", arcadeOpen = false, cabinetGames = null, inputs = null, surface = "asphalt", cyclists = "boy", car = "rare", zoomPart = 0.5;
const modes = {};
let refreshMute = () => {};   // set by initSounds: refreshes the mute buttons of the page

// ---------------- log and messages ----------------
const rows = [];
function log(msg) {
  const t = new Date();
  rows.push(t.toLocaleTimeString("en-GB") + "." + String(t.getMilliseconds()).padStart(3, "0") + "  " + msg);
  if (rows.length > 600) rows.shift();
  try { localStorage.setItem("micro-rider.logbook", rows.slice(-300).join("\n")); } catch (e) { /* storage unavailable */ }   // read by start.html (report to send)
  const j = $("logbook"); j.textContent = rows.join("\n"); j.scrollTop = j.scrollHeight;
}
const info = (t) => { $("info").textContent = t || ""; };
$("bCopyLogbook").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(rows.join("\n")); log("Log copied to the clipboard."); }
  catch (e) { log("Automatic copy failed: select the log text by hand."); }
});

// ---------------- workouts ----------------
function fcMax() { const v = Number($("fcmax").value); return v >= 100 ? v : 190; }
function ftp() { const v = Number($("ftp").value); return v > 0 ? v : 250; }
function loadDef(def) {
  try {
    const s = Core.buildWorkout(def, ftp());
    defCurrent = def; player.load(s); resetErg(); history = []; pauseAuto = false;
    log("Workout loaded: " + s.name + " (" + mmss(s.duration) + ", FTP " + s.ftp + " W).");
    info("");
  } catch (e) { info("⚠ Workout rejected: " + e.message); log("⚠ workout rejected: " + e.message); }
  updateTexts();
}
function fillWorkouts(selection) {
  const sel = $("workout"); sel.innerHTML = '<option value="">No workout (free ride)</option>';
  let group = null, groupGh = null;
  for (const id in defs) {
    const o = document.createElement("option"); o.value = id; o.textContent = defs[id].name;
    if (id.startsWith("folder:")) {
      if (!group) { group = document.createElement("optgroup"); group.label = "Folder: " + (folderH ? folderH.name : ""); sel.append(group); }
      group.append(o);
    } else if (id.startsWith("github:")) {
      if (!groupGh) { groupGh = document.createElement("optgroup"); groupGh.label = "Zwift workouts (GitHub: " + GITHUB.repo + ")"; sel.append(groupGh); }
      groupGh.append(o);
    } else sel.append(o);
  }
  sel.value = selection || "";
}
for (const s of Workouts.WORKOUTS) defs[s.id] = s;
$("workout").addEventListener("change", async (e) => {
  const id = e.target.value; memo.write("workout", id);
  if (id && defs[id] && defs[id].lazy && !(await readDefFolder(id))) { e.target.value = ""; return; }
  if (id) loadDef(defs[id]); else { defCurrent = null; player.load(null); history = []; updateTexts(); }
});
// Workout from a file in the folder: read only when it is chosen.
async function readDefFolder(id) {
  const d = defs[id];
  try {
    const f = await d.lazy.getFile();
    defs[id] = Object.assign({}, Workouts.readFile(f.name, await f.text()), { name: d.name });
    return true;
  } catch (err) { info("⚠ " + d.name + " : " + err.message); log("⚠ folder, " + d.name + " : " + err.message); return false; }
}
// ---------------- .zwo workouts from a public GitHub repository ----------------
// List = one call to the GitHub API (repository tree, kept in the browser storage); each file is downloaded only when it is chosen.
const GITHUB = { repo: "bdcheung/zwift_workouts", branches: ["master", "main"] };
function setWorkoutsGithub(paths, branch) {
  for (const id of Object.keys(defs)) if (id.startsWith("github:")) delete defs[id];
  for (const path of paths) {
    const url = "https://raw.githubusercontent.com/" + GITHUB.repo + "/" + branch + "/" + path.split("/").map(encodeURIComponent).join("/");
    const name = path.replace(/\.zwo$/i, "");
    defs["github:" + path] = { name, lazy: { getFile: async () => {
      const r = await fetch(url); if (!r.ok) throw new Error("download failed (HTTP " + r.status + ")");
      const text = await r.text(); return { name: path.split("/").pop(), text: async () => text };
    } } };
  }
}
async function listGithub() {
  const b = $("bGithub"); b.disabled = true; b.textContent = "Loading…";
  try {
    let tree = null, branch = null;
    for (const br of GITHUB.branches) {
      const r = await fetch("https://api.github.com/repos/" + GITHUB.repo + "/git/trees/" + br + "?recursive=1");
      if (r.ok) { tree = await r.json(); branch = br; break; }
      if (r.status === 403 || r.status === 429) throw new Error("GitHub rate limit reached, try again in a few minutes");
    }
    if (!tree) throw new Error("repository not found");
    const paths = tree.tree.filter((e) => e.type === "blob" && /\.zwo$/i.test(e.path)).map((e) => e.path).sort((a, c) => a.localeCompare(c, "en", { sensitivity: "base" }));
    if (!paths.length) throw new Error("no .zwo file in the repository");
    try { localStorage.setItem("micro-rider.github", JSON.stringify({ branch, paths })); } catch (e) { /* storage unavailable */ }
    const current = $("workout").value || memo.read("workout", "");
    setWorkoutsGithub(paths, branch); fillWorkouts(defs[current] ? current : "");
    log("GitHub workouts: " + paths.length + " .zwo file(s) from " + GITHUB.repo + ".");
    info(paths.length + " Zwift workouts added to the workout list (group “GitHub”). Each one downloads when you pick it.");
    updateButtonGithub(paths.length);
  } catch (e) { info("⚠ GitHub workouts: " + e.message); log("⚠ GitHub workouts: " + e.message); updateButtonGithub(); }
  b.disabled = false;
}
function updateButtonGithub(n) { $("bGithub").textContent = n ? "↻ Zwift workouts (" + n + ")" : "Zwift workouts (GitHub)"; }
$("bGithub").addEventListener("click", listGithub);
function restoreGithub() {      // list remembered from a previous click: available offline until a workout is chosen
  try {
    const m = JSON.parse(localStorage.getItem("micro-rider.github") || "null");
    if (m && Array.isArray(m.paths) && m.paths.length) { setWorkoutsGithub(m.paths, m.branch || GITHUB.branches[0]); updateButtonGithub(m.paths.length); }
  } catch (e) { /* unreadable storage: ignored */ }
}
// ---------------- workout folder (Chrome / Edge) ----------------
let folderH = null;
function updateButtonsFolder(text) {
  const available = Folder.available();
  $("bFolder").hidden = !available; $("bFolderOther").hidden = !available || !folderH;
  if (available) $("bFolder").textContent = text || (folderH ? "↻ “" + folderH.name + "”" : "Workout folder…");
}
async function listFolder() {
  try {
    const list = await Folder.list(folderH);
    const current = $("workout").value || memo.read("workout", "");
    for (const id of Object.keys(defs)) if (id.startsWith("folder:")) delete defs[id];
    for (const f of list) defs["folder:" + f.path] = { lazy: f.handle, name: f.name };
    const guard = defs[current] ? current : "";
    fillWorkouts(guard);
    updateButtonsFolder("↻ “" + folderH.name + "” (" + list.length + ")");
    log("Workout folder “" + folderH.name + "”: " + list.length + " file(s).");
    if (guard && guard.startsWith("folder:") && !defCurrent && await readDefFolder(guard)) loadDef(defs[guard]);
    info("");
  } catch (e) { info("⚠ Unreadable folder: " + e.message); log("⚠ folder: " + e.message); }
}
async function chooseFolder() {
  try { folderH = await Folder.choose(); } catch (e) { if (e && e.name !== "AbortError") { info("⚠ Folder: " + e.message); log("⚠ folder: " + e.message); } return; }
  await listFolder();
}
$("bFolder").addEventListener("click", async () => {
  if (!folderH) return chooseFolder();
  if (await Folder.permission(folderH, true) === "granted") await listFolder(); else info("Permission denied for folder “" + folderH.name + "”.");
});
$("bFolderOther").addEventListener("click", chooseFolder);
async function initFolder() {
  if (!Folder.available()) { updateButtonsFolder(); return; }
  folderH = await Folder.restore(); updateButtonsFolder();
  if (!folderH) return;
  if (await Folder.permission(folderH, false) === "granted") await listFolder();
  else updateButtonsFolder("Allow “" + folderH.name + "”");
}
$("ftp").addEventListener("change", () => { memo.write("ftp", $("ftp").value); if (defCurrent && player.state !== "running" && player.state !== "pause") loadDef(defCurrent); });
$("file").addEventListener("change", async (e) => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const def = Workouts.readFile(f.name, await f.text());
    const id = "file:" + f.name; defs[id] = Object.assign({}, def, { name: def.name || f.name });
    fillWorkouts(id); loadDef(defs[id]);
  } catch (err) { info("⚠ " + f.name + " : " + err.message); log("⚠ file " + f.name + " : " + err.message); }
});
// Start / Pause / Resume: the button of the page, the video window and the keyboard do the same.
function startPause() {
  if (player.state === "ready" || player.state === "finished") {
    history = []; lastSecond = -1; player.start(); log("Workout started.");
    setGear(Core.GEARS.default, "workout start"); resetErg();
  }
  else if (player.state === "running") { player.pause(); pauseAuto = false; log("Workout paused."); }
  else if (player.state === "pause") { player.resume(); pauseAuto = false; log("Workout resumed."); }
  updateTexts();
}
// Next block: the current block ends now and the next one starts at once (the workout gets shorter by the time skipped;
// from the last block, the workout is finished). The ride keeps recording.
function nextBlock() {
  if (player.state !== "running" && player.state !== "pause") return;
  const before = player.workout.duration;
  player.next(); resetErg();
  const skipped = " (" + mmss(before - player.workout.duration) + " skipped)";
  log((player.state === "finished" ? "Last block cut: workout finished" : "Block cut, next block") + skipped + ".");
  updateTexts();
}
$("bStart").addEventListener("click", startPause);
$("bNext").addEventListener("click", nextBlock);
$("bStop").addEventListener("click", () => { resetErg(); player.stop(); history = []; pauseAuto = false; log("Workout stopped: back to free ride (the ride keeps recording)."); updateTexts(); });

// ---------------- Bluetooth ----------------
BLE.hooks.log = log; BLE.hooks.info = info;
BLE.hooks.change = updateButtonsBle;
BLE.hooks.trainerLost = () => {
  if (player.state === "running") { player.pause(); pauseAuto = true; info("Trainer disconnected: workout paused."); }
  updateSources();
};
BLE.hooks.trainerConnect = () => {
  if (pauseAuto && player.state === "pause") { player.resume(); pauseAuto = false; log("Workout resumed after reconnecting."); }
  updateSources();
};
function updateButtonsBle() {
  for (const [id, S, name, free, title] of [
    ["bTrainer", BLE.TR, "Trainer", "Connect trainer", "Zwift Hub or another FTMS trainer"],
    ["bFc", BLE.FC, "Cardio", "Connect heart rate", "Bluetooth heart-rate sensor (HW9, watch in broadcast mode…)"],
    ["bCad", BLE.CAD, "Power/cadence", "Connect power/cadence", "Bluetooth power meter (pedals, crank…) or cadence sensor (Garmin, Wahoo…): takes priority over the trainer for the values it provides"]
  ]) {
    const b = $(id);
    b.className = "conn" + (S.connect ? " ok" : S.connection ? " att" : "");
    b.querySelector(".txt").textContent = S.connect ? ((S.device && S.device.name) || name) + "  ✕" : S.connection ? "Connecting…" : free;
    b.title = S.connect ? "Click to disconnect" : title;
  }
  updateSources();
}
function updateSources() {
  const tr = BLE.TR.connect, fc = BLE.FC.connect, ext = BLE.CAD.connect;
  const pw = ext && BLE.CAD.hasPower, cad = ext && BLE.CAD.hasCadence;      // what the external sensor provides
  $("sP").disabled = tr || pw; $("sC").disabled = tr || cad; $("sF").disabled = fc; $("follow").disabled = tr || pw;
  if (tr) $("sim").open = false;
}
// ---- memory of Bluetooth devices ----
// After each successful connection, the device (id + name) is remembered. When the connect button is clicked, if Chrome
// still knows the device (navigator.bluetooth.getDevices), we reconnect to it without reopening the picker;
// otherwise, or if that reconnection fails, the next click opens the picker. At startup, the same reconnection is attempted
// (can be disabled in the options). The ids are Chrome's for this page: nothing leaves the computer.
const ROLES = { trainer: "Trainer", fc: "Cardio", click: "Click", cad: "Cadence" };       // the suffix of the ids of the "Bluetooth memory" lines (mCadence, oCadence…)
const ROLE_NAMES = Object.assign({}, ROLES, { cad: "Power/cadence sensor" });          // the names shown in messages
const memory = {
  read(role) { try { const v = JSON.parse(memo.read("bt." + role, "")); return v && v.id ? v : null; } catch (e) { return null; } },
  write(role, d) { memo.write("bt." + role, JSON.stringify({ id: d.id, name: d.name || "" })); },
  forget(role) { memo.write("bt." + role, ""); }
};
const forceChoice = {};                                      // role → true when the direct reconnection failed: the next click opens the picker
function hookRemember(role, device) { memory.write(role, device); delete forceChoice[role]; updateDevices(); }
BLE.hooks.remember = hookRemember; Click.hooks.remember = hookRemember;
async function deviceRemembered(role) {
  const m = memory.read(role); if (!m || forceChoice[role]) return null;
  const list = await BLE.devicesAllowed();
  return (list && list.find((d) => d.id === m.id)) || null;
}
const launchers = {
  trainer: (d) => BLE.connectTrainer(d), fc: (d) => BLE.connectFc(d), click: (d) => Click.connect(d), cad: (d) => BLE.connectCadence(d)
};
const connect = { trainer: () => BLE.TR.connect, fc: () => BLE.FC.connect, click: () => Click.CK.connect, cad: () => BLE.CAD.connect };
const enRunning = { trainer: () => BLE.TR.connection, fc: () => BLE.FC.connection, click: () => Click.CK.connection, cad: () => BLE.CAD.connection };
async function connectRole(role) {
  const d = await deviceRemembered(role);
  await launchers[role](d || undefined);
  if (d && !connect[role]()) { forceChoice[role] = true; info(ROLE_NAMES[role] + ": the remembered device does not respond. Click again to pick one from the list."); }
}
$("bTrainer").addEventListener("click", () => { if (BLE.TR.connection) return; if (BLE.TR.connect) BLE.disconnectTrainer(); else connectRole("trainer"); });
$("bFc").addEventListener("click", () => { if (BLE.FC.connection) return; if (BLE.FC.connect) BLE.disconnectFc(); else connectRole("fc"); });
$("bCad").addEventListener("click", () => { if (BLE.CAD.connection) return; if (BLE.CAD.connect) BLE.disconnectCadence(); else connectRole("cad"); });
async function reconnectionAuto() {
  if (memo.read("btAuto", "1") !== "1" || !BLE.available()) return;
  const list = await BLE.devicesAllowed();
  if (list === null) { log("Automatic reconnection impossible: this browser cannot find the already-authorised devices."); return; }
  log("Bluetooth devices already authorised for this page: " + list.length + ".");
  for (const role of ["trainer", "fc", "cad", "click"]) {
    const m = memory.read(role); if (!m || connect[role]() || enRunning[role]()) continue;
    const d = list.find((x) => x.id === m.id);
    if (!d) { log("Automatic reconnection: " + ROLE_NAMES[role] + " “" + m.name + "” is no longer authorised, it must be picked again."); continue; }
    await launchers[role](d);
    if (!connect[role]()) log("Automatic reconnection: " + ROLE_NAMES[role] + " “" + m.name + "” does not respond.");
  }
  info("");
}
function updateDevices() {
  for (const role of Object.keys(ROLES)) {
    const m = memory.read(role);
    $("m" + ROLES[role]).textContent = m ? (m.name || "(unnamed)") : "no";
    $("o" + ROLES[role]).disabled = !m;
  }
}
for (const role of Object.keys(ROLES)) $("o" + ROLES[role]).addEventListener("click", () => { memory.forget(role); delete forceChoice[role]; log(ROLE_NAMES[role] + ": remembered device forgotten."); updateDevices(); });
$("btAuto").checked = memo.read("btAuto", "1") === "1";
$("btAuto").addEventListener("change", (e) => memo.write("btAuto", e.target.checked ? "1" : "0"));
if (!(navigator.bluetooth && navigator.bluetooth.getDevices)) $("infoDevices").textContent = "This browser cannot reconnect without asking again: only the name of the last device is remembered.";
// Zwift Click: its two buttons change gear (see below).
Click.hooks.log = log; Click.hooks.info = info; Click.hooks.change = updateButtonClick;
function updateButtonClick() {
  const K = Click.CK, b = $("bClick");
  b.className = "conn" + (K.connect ? " ok" : K.connection ? " att" : "");
  b.querySelector(".txt").textContent = K.connect ? ((K.device && K.device.name) || "Zwift Click") + "  ✕" : K.connection ? "Connecting…" : "Connect Click";
  b.title = K.connect ? "Buttons: 1 = harder gear, 2 = easier" + (K.battery !== null ? " · battery " + K.battery + " %" : "") + " · click to disconnect" : "Zwift Click: changes the virtual gear";
}
$("bClick").addEventListener("click", () => { if (Click.CK.connection && !Click.CK.connect) return; if (Click.CK.connect) Click.disconnect(); else connectRole("click"); });
if (!BLE.available()) {
  $("bTrainer").disabled = true; $("bFc").disabled = true; $("bCad").disabled = true; $("bClick").disabled = true;
  info("Web Bluetooth is not available in this browser: use Chrome, Edge or Opera. The simulation sliders remain usable.");
}

// ---------------- simulation (no hardware) ----------------
for (const [id, key, ride] of [["sP", "power", "oP"], ["sC", "cadence", "oC"], ["sF", "fc", "oF"]]) {
  const el = $(id), out = $(ride);
  const read = () => { sim[key] = Number(el.value); out.textContent = el.value; };
  el.addEventListener("input", read); read();
}
$("follow").addEventListener("change", (e) => { sim.followTarget = e.target.checked; });

// ---------------- virtual gears and keys ----------------
// The Hub has a single sprocket: a gear (1 to 24) is translated into a simulated slope (Core.gearSlope).
// It only plays in free resistance; during an ERG stage the power is imposed by the workout.
const NAMES_KEYS = { "+": "+ (plus)", "-": "− (minus)", ArrowUp: "↑ Up", ArrowDown: "↓ Down", ArrowLeft: "← Left", ArrowRight: "→ Right", PageUp: "Page ↑", PageDown: "Page ↓" };
const nameKey = (k) => NAMES_KEYS[k] || (k.length === 1 ? k.toUpperCase() : k);
// The gears go to the two push buttons of the cabinet (+ and − keys, like the Zwift Click); the joystick does
// up = boost, down = brake; left/right (changing lanes) have no action yet: only the halo reacts.
// startPause … video: shortcuts of the workout and video-window buttons (they also work when the video window has the focus).
const DEFAULT_KEYS = { plus: "+", minus: "-", boost: "ArrowUp", brake: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", startPause: "p", next: "n", mute: "m", zoom: "o", video: "v" };
const ACTIONS = Object.keys(DEFAULT_KEYS);
const cap = (a) => a[0].toUpperCase() + a.slice(1);
const keys = {}; for (const a of ACTIONS) keys[a] = memo.read("key." + a, DEFAULT_KEYS[a]);
const lowercase = (k) => (k.length === 1 ? k.toLowerCase() : k);
const timers = {};
function flash(id, cls = "flash", ms = 180) {
  const b = $(id); b.classList.add(cls); clearTimeout(timers[id + cls]);
  timers[id + cls] = setTimeout(() => b.classList.remove(cls), ms);
}
// Free resistance: "10/24" (virtual gear = simulated slope). ERG stage: "ERG 110 %" (the workout target multiplied by 100 % + the adjustment).
function updateGear() {
  const html = setpointErg ? "ERG " + (100 + adjustErg) + "<small> %</small>" : gear + "<small>/" + Core.GEARS.max + "</small>";
  if ($("gear").innerHTML !== html) $("gear").innerHTML = html;
  const p = Core.slopeOfGear(gear);
  $("gear").title = setpointErg ? "ERG target at " + (100 + adjustErg) + " % of the workout (− and +: " + STEP_ERG + " % per notch)"
    : "Simulated slope: " + (p > 0 ? "+" : "") + String(p) + " %";
  $("groupGear").classList.toggle("erg", setpointErg);
}
function changeErg(delta, source) {
  const n = Math.max(-LIMIT_ERG, Math.min(LIMIT_ERG, adjustErg + delta));
  if (n === adjustErg) return false;
  adjustErg = n; updateGear();
  log("ERG target: " + (100 + n) + " % of the workout (" + source + ").");
  return true;
}
function resetErg() { if (adjustErg !== 0) { adjustErg = 0; updateGear(); } }
function arcadeJoystick(dir) { if (modes.arcade && modes.arcade.ready && modes.arcade.obj.joystick) modes.arcade.obj.joystick(dir); }
function arcadeUp(v) { if (modes.arcade && modes.arcade.ready && modes.arcade.obj.joystickUp) modes.arcade.obj.joystickUp(v); }
function arcadeSignal(name) { if (modes.arcade && modes.arcade.ready && modes.arcade.obj.signal) modes.arcade.obj.signal(name); }
function setGear(g, source) {
  const n = Math.min(Core.GEARS.max, Math.max(Core.GEARS.min, g));
  if (n === gear) return false;
  gear = n; updateGear();
  const p = Core.slopeOfGear(n);
  log("Gear " + n + "/" + Core.GEARS.max + " (simulated slope " + (p > 0 ? "+" : "") + String(p) + " %), " + source + ".");
  return true;
}
function changeGear(delta, source) {
  flash(delta > 0 ? "bPlus" : "bMinus");
  arcadeSignal(delta > 0 ? "plus" : "minus");
  if (setpointErg) return changeErg(delta * STEP_ERG, source);        // during an ERG stage: the target changes, not the slope
  return setGear(gear + delta, source);
}
$("bPlus").addEventListener("click", () => changeGear(+1, "button"));
$("bMinus").addEventListener("click", () => changeGear(-1, "button"));

// Brake (held) and boost (one impulse, then a pause): virtual bike only.
let brake = false;
function holdBrake(v) {
  if (brake === v) return;
  brake = v; $("bBrake").classList.toggle("brake-active", v);
  if (v) log("Brake."); 
}
function launchBoost(source) {
  arcadeSignal("boost");                                      // the cabinet joystick is pushed toward the screen for a moment, whether the boost goes through or is refused
  if (Core.triggerBoost(state)) { log("Boost (" + source + "): +" + Math.round(Core.BOOST.factor * 100) + " % for " + Core.BOOST.duration + " s."); updateBoost(); return true; }
  flash("bBoost", "refusal", 200);
  return false;
}
function updateBoost() {
  const b = Core.stateBoost(state), el = $("bBoost");
  const text = b.active ? "Boost " + Math.ceil(b.remaining) + " s" : !b.ready ? "Boost (" + Math.ceil(b.wait) + " s)" : "Boost";
  if (el.textContent !== text) el.textContent = text;
  el.classList.toggle("boost-active", b.active); el.classList.toggle("boost-wait", !b.active && !b.ready);
}
$("bBoost").addEventListener("click", () => launchBoost("button"));
$("bBrake").addEventListener("pointerdown", (e) => { $("bBrake").setPointerCapture(e.pointerId); holdBrake(true); });
for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) $("bBrake").addEventListener(ev, () => holdBrake(false));
window.addEventListener("blur", () => { holdBrake(false); arcadeJoystick(0); arcadeUp(false); });

let capture = null;                                             // action currently waiting for a key to be chosen
function updateKeys() {
  for (const a of ACTIONS) {
    $("k" + cap(a)).textContent = nameKey(keys[a]);
    $("c" + cap(a)).textContent = capture === a ? "Press a key…" : "Change…";
  }
  $("bPlus").title = "Harder (key: " + nameKey(keys.plus) + ")"; $("bMinus").title = "Easier (key: " + nameKey(keys.minus) + ")";
  $("bStart").title = "Start / pause / resume the workout (key: " + nameKey(keys.startPause) + ")";
  $("bNext").title = "End the current block now and start the next one (the workout gets shorter); from the last block, the workout ends (key: " + nameKey(keys.next) + ")";
  $("bMute").title = "Mute / unmute all sound (key: " + nameKey(keys.mute) + ")";
  if (!$("bVideo").disabled) $("bVideo").title = "Keep a live training strip above your video (key: " + nameKey(keys.video) + ")";
  VideoPip.refresh();
}
const LABELS = { plus: "harder gear", minus: "easier gear", boost: "boost", brake: "brake", left: "joystick left", right: "joystick right", startPause: "start / pause / resume", next: "next block", mute: "sound on / off", zoom: "zoom of the video window", video: "video window" };
for (const a of ACTIONS) $("c" + cap(a)).addEventListener("click", () => { capture = capture === a ? null : a; updateKeys(); });
document.addEventListener("keydown", (e) => {
  if (capture) {
    if (["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph"].includes(e.key)) return;     // waiting for the real key
    e.preventDefault(); e.stopPropagation();
    if (e.key === "Escape") { capture = null; updateKeys(); return; }
    if (["Tab", "Enter", " "].includes(e.key)) { info("This key is already used to navigate the page: pick another one."); return; }
    if (ACTIONS.some((a) => a !== capture && lowercase(e.key) === lowercase(keys[a]))) { info("This key is already used by another setting."); return; }
    keys[capture] = e.key; memo.write("key." + capture, e.key);
    log("Key “" + LABELS[capture] + "” : " + nameKey(e.key) + ".");
    capture = null; info(""); updateKeys(); return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;      // do not steal the arrow keys from a field
  if (arcadeOpen && Inputs.KEYS[e.key]) return;                // cabinet open: arrows, Enter, Space, X, Z, Backspace, Esc go to the games
  const k = lowercase(e.key);
  const action = ACTIONS.find((a) => k === lowercase(keys[a]));
  if (!action) return;
  e.preventDefault();
  if (e.repeat) return;
  if (action === "plus") changeGear(+1, "keyboard");
  else if (action === "minus") changeGear(-1, "keyboard");
  else if (action === "boost") { arcadeUp(true); launchBoost("keyboard"); }
  else if (action === "brake") holdBrake(true);
  else if (action === "startPause") startPause();
  else if (action === "next") nextBlock();
  else if (action === "mute") { if (VideoPip.isOpen()) VideoPip.toggleMute(); else { sounds.setMute(!sounds.mute()); refreshMute(); } }   // window open: like its 🔊 button
  else if (action === "zoom") VideoPip.toggleZoom();
  else if (action === "video") $("bVideo").click();
  else arcadeJoystick(action === "left" ? -1 : 1);                 // changing lanes: no action yet, only the halo
}, true);
document.addEventListener("keyup", (e) => {
  const k = lowercase(e.key);
  if (k === lowercase(keys.brake)) holdBrake(false);
  if (k === lowercase(keys.boost)) arcadeUp(false);
  if (k === lowercase(keys.left) || k === lowercase(keys.right)) arcadeJoystick(0);
});
document.addEventListener("change", (e) => { if (e.target.tagName === "SELECT") e.target.blur(); });
document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest("button"); if (b) b.blur(); });          // after a click, the keyboard goes back to the arrows (games, gears)   // give the arrows back to the gears
Click.hooks.refuse = (d) => !!(BLE.TR.device && BLE.TR.device.id === d.id);
Click.hooks.plus = () => changeGear(+1, "Click");
Click.hooks.minus = () => changeGear(-1, "Click");
updateGear(); updateKeys(); updateBoost();

// ---------------- ride recording and .tcx export ----------------
// One sample per second, only with a real trainer connected, and only when pedaling
// or while the workout runs (like Zwift, workout time keeps going if you stop pedaling).
const KEY_RIDE = "ride";
function record(now) {
  if (!BLE.TR.connect) return;
  const active = player.state === "running" || input.power > 0 || input.cadence > 0;
  if (!active) return;
  const sec = Math.floor(Date.now() / 1000);
  if (sec === lastSecondRec) return;
  lastSecondRec = sec;
  if (!ride.points.length) ride.workout = player.workout && player.state === "running" ? player.workout.name : "";
  ride.add(Date.now(), input.power, input.cadence, input.fc, state.d, state.v);
  if (ride.points.length % 30 === 1) saveRide();
  updateRide();
}
function saveRide() { if (ride.points.length) memo.write(KEY_RIDE, ride.serialize()); else memo.write(KEY_RIDE, ""); }
function updateRide() {
  const st = ride.stats(), n = st.n;
  const text = n ? "Ride: " + mmss(st.seconds) + " · " + (st.distance / 1000).toFixed(1) + " km · " + Math.round(st.wAvg) + " W avg." : "Ride: nothing recorded";
  if ($("stateRide").textContent !== text) $("stateRide").textContent = text;
  $("bTcx").disabled = n < 5; $("bFit").disabled = n < 5; $("bCopy").disabled = n < 5;
  const tt = n >= 5 ? "Title: " + textRide().replace("\n", "\nDescription: ") : "";
  if ($("textRide").textContent !== tt) { $("textRide").textContent = tt.replace("\nDescription", "  ·  Description"); $("textRide").title = tt; $("textRide").hidden = !tt; } $("bNew").disabled = n === 0;
}
function nameFile(ext) {
  const d = new Date(ride.points[0][0]), z = (x) => String(x).padStart(2, "0");
  return "micro-rider-" + d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + "-" + z(d.getHours()) + z(d.getMinutes()) + "." + ext;
}
function download(ext, content, type) {
  try {
    const url = URL.createObjectURL(new Blob([content()], { type }));
    const a = document.createElement("a"); a.href = url; a.download = nameFile(ext); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    log("Ride exported: " + a.download + " (" + ride.points.length + " samples).");
  } catch (e) { info("⚠ Export failed: " + e.message); log("⚠ export ." + ext + " : " + e.message); }
}
$("bTcx").addEventListener("click", () => download("tcx", () => ride.tcx(devices()), "application/vnd.garmin.tcx+xml"));
// .fit: carries the "virtual activity" sub-sport (Strava files it as "Virtual Ride"); lists the connected sensors.
const name = (x) => (x.connect && x.device && x.device.name) || "";
const devices = () => ({ trainer: name(BLE.TR), click: name(Click.CK), fc: name(BLE.FC), cad: name(BLE.CAD) });
const namesDevices = () => { const a = devices(); return [a.trainer, a.click, a.fc, a.cad].filter(Boolean); };
// Title + description suggested for Strava (which does not read them from the file): displayed, and copied by the dedicated button.
const textRide = () => Ride.title(ride) + "\n" + Ride.description(devices());
let backCopy = null;
$("bCopy").addEventListener("click", async () => {
  const b = $("bCopy"), txt = textRide();
  let ok = false;
  try { await navigator.clipboard.writeText(txt); ok = true; } catch (e) { log("⚠ clipboard denied: " + e.message); }
  b.textContent = ok ? "Copied ✓" : "Copy failed: select the text";
  if (ok) log("Title and description copied: " + txt.replace("\n", " — "));
  clearTimeout(backCopy); backCopy = setTimeout(() => { b.textContent = "Copy title + description"; }, 2500);
});
$("bFit").addEventListener("click", () => download("fit", () => Fit.towardFit(ride, namesDevices(), Ride.title(ride)), "application/octet-stream"));
$("bNew").addEventListener("click", () => {
  const b = $("bNew");
  if (confirmNew === null) {                                   // first click: asks for confirmation, without a dialog
    b.textContent = "Erase? Confirm"; confirmNew = setTimeout(() => { confirmNew = null; b.textContent = "New ride"; }, 4000);
    return;
  }
  clearTimeout(confirmNew); confirmNew = null; b.textContent = "New ride";
  ride.clear(); saveRide(); log("Ride erased."); updateRide();
});
window.addEventListener("pagehide", saveRide);
const rideSaved = Ride.restore(memo.read(KEY_RIDE, ""));
if (rideSaved && rideSaved.points.length) {
  ride = rideSaved; log("Previous ride recovered: " + ride.points.length + " samples (“Download .tcx” or “New ride”).");
}
updateRide();

// ---------------- the tick: reading inputs, physics, workout, controls ----------------
let lastTick = performance.now();
function tick() {
  const now = performance.now();
  const dt = Math.min((now - lastTick) / 1000, 5);       // cap: wake from sleep, no big jump
  lastTick = now;

  const r = BLE.read(now);
  const c = player.state === "running" ? Core.targetA(player.workout, player.t) : null;
  input.power = r.power !== undefined ? r.power : (sim.followTarget && c && !c.free ? c.w : sim.power);
  input.cadence = r.cadence !== undefined ? r.cadence : sim.cadence;
  input.fc = r.fc !== undefined ? r.fc : sim.fc;

  record(now);
  const slope = Core.slopeOfGear(gear), cons = player.setpoint(slope);
  const pedaling = input.power >= 5 || input.cadence >= 5;
  Core.advance(state, input.power, cons.mode === "free" ? cons.slope : 0, dt, pedaling, brake);
  updateBoost();
  player.advance(dt);
  if (player.state === "finished") { if (finishedAt === null) finishedAt = performance.now(); else if (!captureTried && performance.now() - finishedAt > 3500) takeCapture(); }
  else { finishedAt = null; captureTried = false; }
  if (player.state === "running") {                              // trace of the real power, once per second
    const s = Math.floor(player.t);
    if (s !== lastSecond) { lastSecond = s; history.push({ t: player.t, w: input.power, c: input.cadence, f: input.fc }); }
  }
  const sFree = Math.floor(Date.now() / 1000);
  if (sFree !== lastSecFree) {
    lastSecFree = sFree;
    historyFree.push({ ts: Date.now(), w: input.power, c: input.cadence, f: input.fc, v: Core.speedVirtual(state) * 3.6 });
    if (historyFree.length > 900) historyFree.splice(0, historyFree.length - 900);
  }
  const setpoint = player.setpoint(slope);
  if (setpoint.mode === "erg") setpoint.w = targetAdjusted(setpoint.w);
  BLE.updateSetpoint(setpoint, now);
  if (setpointErg !== (setpoint.mode === "erg")) { setpointErg = setpoint.mode === "erg"; updateGear(); }
  updateTexts();
  if (VideoPip.isOpen()) VideoPip.update(values());
}

// ---------------- display ----------------
// The computation only runs 5 times per second: between two ticks, the distance is extended using the speed
// so that the scenery moves on every frame (otherwise it moves in jerks). Never backwards.
// The "scenery" distance = real distance × (1 + scrolling coefficient): the scenery can go faster than
// the displayed speed if the feeling of speed is too weak. It is accumulated piece by piece, so that changing the
// coefficient on the fly makes the scenery neither jump nor go backwards.
let dDisp = 0, dBase = 0, coefScroll = 0;
function distanceDisplayed(now) {
  const d = state.d + state.bonusD + Core.speedVirtual(state) * Math.min(0.5, Math.max(0, (now - lastTick) / 1000));
  if (d > dBase) { dDisp += (d - dBase) * (1 + coefScroll / 100); dBase = d; }
  return dDisp;
}
// The Hub takes several pedal turns to detect cadence: as soon as power exceeds 0, the drawn cyclist
// pedals at least at the minimum animation cadence, so that the bike does not roll with motionless legs.
const CADENCE_ANIM_MINI = 30;
function cadenceAnimated() {
  if (input.cadence >= 5) return input.cadence;
  return input.power >= 5 ? CADENCE_ANIM_MINI : 0;
}
function values() {
  const tc = (player.state === "running" || player.state === "pause") && player.workout ? Core.targetA(player.workout, player.t) : null;
  return { power: input.power, cadence: input.cadence, cadenceAnim: cadenceAnimated(), fc: input.fc, speedKmh: Core.speedVirtual(state) * 3.6, distance: distanceDisplayed(performance.now()),
           surface, cyclists, car, zoomPart, player, history, historyFree, fcMax: fcMax(), target: tc && !tc.free ? targetAdjusted(tc.w) : null, adjustErg,
           gear, gearActive: !setpointErg, brake, boost: Core.stateBoost(state) };
}
// Screenshot (animation + graph: the whole canvas) at the end of a workout, kept in memory until the next one.
function takeCapture() {
  captureTried = true;
  const nameWorkout = player.workout ? String(player.workout.name || "workout") : "workout", d = new Date(), z = (x) => String(x).padStart(2, "0");
  const slug = nameWorkout.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "workout";
  const name = "micro-rider-" + slug + "-" + d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + "-" + z(d.getHours()) + z(d.getMinutes()) + ".png";
  try {
    $("stroll").toBlob((b) => { if (b) { captureScreen = { blob: b, name }; $("bCapture").disabled = false; log("Screenshot taken at the end of the workout (" + Math.round(b.size / 1024) + " KB)."); } else log("⚠ screenshot: empty image"); }, "image/png");
  } catch (e) { log("⚠ screenshot: " + e.message); }
}
$("bCapture").addEventListener("click", () => {
  if (!captureScreen) return;
  const url = URL.createObjectURL(captureScreen.blob), a = document.createElement("a"); a.href = url; a.download = captureScreen.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000); log("Screenshot saved: " + captureScreen.name);
});
$("bFree").addEventListener("click", () => { resetErg(); pauseAuto = false; $("workout").value = ""; $("workout").dispatchEvent(new Event("change")); log("Workout unloaded: back to free ride."); });

function updateTexts() {
  const l = player, b = $("bStart");
  const label = { none: "Start", ready: "Start", "running": "Pause", pause: "Resume", finished: "Restart" }[l.state];
  const write = (el, t) => { if (el.textContent !== t) el.textContent = t; };       // only write into the page if the text changes
  write(b, label); b.disabled = l.state === "none";
  $("bFree").hidden = !(l.state === "finished" && captureTried);
  $("bStop").disabled = !(l.state === "running" || l.state === "pause");
  $("bNext").disabled = !(l.state === "running" || l.state === "pause");
  $("ftp").disabled = l.state === "running" || l.state === "pause";
  write($("stateWorkout"), l.workout ? ({ ready: "ready", "running": "running", pause: "paused", finished: "finished" }[l.state]) + " · " + mmss(l.t) + " / " + mmss(l.workout.duration) : "no workout");
}
let lastDrawing = performance.now();
function draw(now) {
  const dt = Math.min((now - lastDrawing) / 1000, 0.25); lastDrawing = now;
  const S = values();
  for (const name in modes) if (modes[name].ready) modes[name].obj.update(dt, S);      // both modes follow, even the hidden one
  if (modes.stroll.ready) modes.stroll.obj.draw(S);
  if (arcadeOpen && modes.arcade.ready) modes.arcade.obj.draw(S);
  requestAnimationFrame(draw);
}

// ---------------- arcade cabinet ----------------
// The 🕹️ button opens the cabinet to the left of the animation (games menu, idle screen with the "worlds"). The stroll is always there.
async function openCabinet(open) {
  arcadeOpen = !!open; memo.write("cabinet.open", open ? "1" : "0");
  $("bCabinet").setAttribute("aria-pressed", String(arcadeOpen)); $("colCabinet").hidden = !arcadeOpen;
  if (cabinetGames) cabinetGames.enable(arcadeOpen);
  if (arcadeOpen && !inputs && cabinetGames) inputs = Inputs.create(document, (a) => { cabinetGames.action(a); if (modes.arcade.ready) modes.arcade.obj.animateAction(a); }, { esc: "quit" });
  if (!arcadeOpen && inputs) { inputs.stop(); inputs = null; }
  if (arcadeOpen) info("Cabinet open: arrows and Enter drive the games (Boost and Brake: bar buttons).");
  else if ($("info").textContent.startsWith("Cabinet open")) info("");
  adjustSize();
  if (arcadeOpen) await loadMode("arcade");
}
async function loadMode(name) {
  const m = modes[name];
  if (m.ready || m.loaded) return;
  m.loaded = true; info("Loading images…");
  try { await m.obj.load(); m.ready = true; info(arcadeOpen && name === "arcade" ? "Cabinet open: arrows and Enter drive the games (Boost and Brake: bar buttons)." : ""); log("Loaded: " + name + "."); }
  catch (e) { m.loaded = false; info("⚠ " + e.message + " (the art folder must sit next to the code folder)"); log("⚠ loading " + name + " : " + e.message); }
}
function updateToggle(v) {
  $("toggle").setAttribute("aria-checked", String(v === "game"));
  $("labelView").innerHTML = v === "game" ? "Large<small>screen</small>" : "Small<small>screen</small>";
}
function fill(select, items, value) {
  select.innerHTML = ""; for (const [id, name] of items) { const o = document.createElement("option"); o.value = id; o.textContent = name; select.append(o); }
  select.value = value;
}
// ---------------- sounds (art/sons) ----------------
const sounds = Sounds.create({ base: ART + "sons/", memo, log });
function initSounds() {
  const enable = () => sounds.enable();                                      // Chrome only allows sound after a gesture
  document.addEventListener("pointerdown", enable); document.addEventListener("keydown", enable);
  for (const [name, id] of [["pedaling", "volumePedaling"], ["freewheel", "volumeFreewheel"], ["birds", "volumeBirds"], ["car", "volumeCar"], ["games", "volumeGames"]]) {
    $(id).value = String(Math.round(sounds.volume(name) * 100));
    $(id).addEventListener("input", (e) => sounds.setVolume(name, Number(e.target.value) / 100));
  }
  $("volumeGeneral").value = String(Math.round(sounds.general() * 100));
  $("volumeGeneral").addEventListener("input", (e) => sounds.setGeneral(Number(e.target.value) / 100));
  const updateMute = () => { $("volumeGeneral").style.opacity = sounds.mute() ? "0.4" : ""; $("bMute").textContent = sounds.mute() ? "🔇" : "🔊"; $("bMute").setAttribute("aria-pressed", String(sounds.mute())); };
  $("bMute").addEventListener("click", () => { sounds.setMute(!sounds.mute()); updateMute(); }); updateMute(); refreshMute = updateMute;
  setInterval(() => { const S = values(); sounds.update(0.1, { cadence: S.cadenceAnim, speedKmh: S.speedKmh }); }, 100);   // independent of the display
}
// Collapsible settings: the top bar keeps only the essentials (workout, gear, brake, boost); the rest opens on demand.
function initSettings() {
  const update = (open) => { $("settings").hidden = !open; $("bSettings").setAttribute("aria-expanded", String(open)); $("bSettings").textContent = open ? "Settings ▴" : "Settings ▾"; adjustSize(); };
  update(memo.read("settings", "0") === "1");
  $("bSettings").addEventListener("click", () => { const open = $("settings").hidden; memo.write("settings", open ? "1" : "0"); update(open); });
}
// Workout graph zoom: share of the width taken by the zoomed area; slider + shortcuts 1/3, 1/2, 70 % (to be fine-tuned).
function initZoom() {
  const update = (v, remember) => { zoomPart = Math.max(0, Math.min(0.8, v / 100)); $("zoom").value = String(Math.round(zoomPart * 100)); $("zoomVal").textContent = Math.round(zoomPart * 100) + " %"; if (remember) memo.write("zoom", String(Math.round(zoomPart * 100))); };
  update(Number(memo.read("zoom", "50")), false);
  $("zoom").addEventListener("input", (e) => update(Number(e.target.value), true));
  document.querySelectorAll("[data-zoom]").forEach((b) => b.addEventListener("click", () => update(Number(b.dataset.zoom), true)));
}
// Full screen: the whole page; the animation resizes by itself (ResizeObserver).
function initFullScreen() {
  const b = $("bFullScreen");
  if (!document.documentElement.requestFullscreen) { b.hidden = true; return; }
  const update = () => { const full = !!document.fullscreenElement; b.textContent = full ? "⤡ Exit" : "⤢ Full screen"; b.setAttribute("aria-pressed", String(full)); };
  b.addEventListener("click", () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch((e) => log("Full screen denied: " + e.message)); });
  document.addEventListener("fullscreenchange", () => { update(); adjustSize(); }); update();
}
function initModes() {
  modes.stroll = { obj: ModeStroll.create($("stroll"), { onBirds: () => { if (modeName === "stroll") sounds.play("birds"); }, onCar: () => { if (modeName === "stroll") sounds.play("car"); }, onCarPause: (p) => sounds.pauseCar(p) }), ready: false, loaded: false };
  initSounds(); initSettings(); initZoom(); initFullScreen(); VideoPip.init({ button: $("bVideo"), values, memo, sounds, info, log, stroll: () => (modes.stroll && modes.stroll.obj) || null, refreshMute: () => refreshMute(), startPause, nextBlock, keyName: (a) => nameKey(keys[a]) });
  modes.arcade = { obj: ModeArcade.create($("arcade")), ready: false, loaded: false };
  surface = memo.read("surface", "asphalt");
  if (!ModeStroll.SURFACES.some((s) => s[0] === surface)) surface = "asphalt";
  fill($("surface"), ModeStroll.SURFACES, surface);
  $("surface").addEventListener("change", (e) => { surface = e.target.value; memo.write("surface", surface); });
  cyclists = memo.read("cyclists", "boy"); if (!ModeStroll.CYCLISTS_LIST.some((c) => c[0] === cyclists)) cyclists = "boy";
  fill($("cyclists"), ModeStroll.CYCLISTS_LIST, cyclists);
  $("cyclists").addEventListener("change", (e) => { cyclists = e.target.value; memo.write("cyclists", cyclists); });
  car = memo.read("car", "rare"); if (!ModeStroll.FREQUENCIES_LIST.some((c) => c[0] === car)) car = "rare";
  fill($("car"), ModeStroll.FREQUENCIES_LIST, car);
  $("car").addEventListener("change", (e) => { car = e.target.value; memo.write("car", car); });
  $("bCar").addEventListener("click", () => { if (modes.stroll.ready) modes.stroll.obj.launchCar(); });
  const c0 = Number(memo.read("scrolling", "0"));
  coefScroll = [0, 20, 40, 60, 80, 100].includes(c0) ? c0 : 0; $("scrolling").value = String(coefScroll);
  $("scrolling").addEventListener("change", (e) => { coefScroll = Number(e.target.value); memo.write("scrolling", e.target.value); log("Scenery scrolling: " + (coefScroll ? "+" + coefScroll + " %" : "base") + "."); });
  const a = modes.arcade.obj;
  fill($("cabinet"), a.cabinets().map((b) => [b.id, b.name]), a.cabinetId());
  fill($("world"), a.worlds().map((x) => [x.id, x.name]), a.worldId());
  const b0 = memo.read("cabinet", a.cabinetId()), m0 = memo.read("world", a.worldId());
  if (a.cabinets().some((b) => b.id === b0)) { a.chooseCabinet(b0); $("cabinet").value = b0; }
  if (a.worlds().some((m) => m.id === m0)) { a.chooseWorld(m0); $("world").value = m0; }
  $("cabinet").addEventListener("change", (e) => { a.chooseCabinet(e.target.value); memo.write("cabinet", e.target.value); });
  const v0 = memo.read("view", "menu") === "game" ? "game" : "menu";
  a.chooseView(v0); updateToggle(v0);
  $("toggle").addEventListener("click", () => { const v = a.view() === "game" ? "menu" : "game"; a.chooseView(v); updateToggle(v); memo.write("view", v); });
  $("world").addEventListener("change", (e) => { a.chooseWorld(e.target.value); memo.write("world", e.target.value); });
  const cm0 = memo.read("controls", "sprites");
  $("controls").value = ["sprites-halos", "sprites", "halos"].includes(cm0) ? cm0 : "sprites"; a.setControls($("controls").value);
  $("controls").addEventListener("change", (e) => { a.setControls(e.target.value); memo.write("controls", e.target.value); log("Cabinet controls: " + e.target.selectedOptions[0].textContent + "."); });
  // Games menu on the cabinet screen; the controls (mouse or finger on the 90s cabinet and the handheld console) send it actions:
  // yellow "−" = b, orange "+" = a, joystick = up / down / left / right. The other cabinets stay decorative.
  cabinetGames = CabinetGames.create(a.zoneGames(), { language: "en", sound: (n) => sounds.effect(n), inactivityMs: Number(memo.read("cabinet.idle", "45")) * 1000, slideMs: Number(memo.read("cabinet.slide", "9")) * 1000, next: () => { const l = a.worlds(), i = l.findIndex((m) => m.id === a.worldId()); a.chooseWorld(l[(i + 1) % l.length].id); $("world").value = a.worldId(); },
    onIdle: (v) => a.showGames(!v), onView: (v) => { a.chooseView(v); updateToggle(v); memo.write("view", v); } });
  const game = (act) => cabinetGames.action(act);
  a.actions.minus = () => game("b"); a.actions.plus = () => game("a"); a.actions.boost = () => game("up"); a.actions.brake = (v) => { if (v) game("down"); };
  a.actions.left = () => game("left"); a.actions.right = () => game("right"); a.actions.game = game;
  $("bBackGames").addEventListener("click", () => cabinetGames.quit());
  // dots: change the look of the cabinet
  const zoneDots = $("dots"), updateDots = () => zoneDots.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cabinet === a.cabinetId())));
  for (const p of a.dots()) {
    const b = document.createElement("button"); b.className = "dot"; b.dataset.cabinet = p.id; b.style.background = p.color; b.title = p.name; b.setAttribute("aria-label", p.name);
    b.addEventListener("click", () => { a.chooseCabinet(p.id); $("cabinet").value = p.id; memo.write("cabinet", p.id); });
    zoneDots.append(b);
  }
  a.onChange(() => updateDots()); updateDots();
  $("bCabinet").addEventListener("click", () => openCabinet(!arcadeOpen));
}

// ---------------- graphics size ----------------
// The graphics take all the height left by the controls: we measure what is above (toolbars, texts)
// and give it to the CSS (--top), on every size or content change of these areas.
function adjustSize() {
  const stage = document.querySelector(".stage"), up = Math.ceil(stage.getBoundingClientRect().top + window.scrollY + 10);
  if (up > 0 && up !== Number(document.documentElement.dataset.up)) { document.documentElement.dataset.up = up; document.documentElement.style.setProperty("--up", up + "px"); }
  // Cabinet open: the animation (main) and the cabinet have the same height h; the cabinet (2:3) is lower by the banner of its buttons.
  const anim = $("colAnim"), BANNER = 46, GAP = 14, RATIO = 1200 / 1022;
  document.body.classList.toggle("cabinet-open", !!arcadeOpen);
  if (arcadeOpen) {
    const W = stage.clientWidth, Hmax = Math.max(300, window.innerHeight - up);
    const Wmin = 1400;                                          // maximum height as long as the page does not exceed the window by too much: below Wmin, we shrink
    const h = Math.max(300, Math.min(Hmax, (Math.max(W, Wmin) - GAP + BANNER * 2 / 3) / (RATIO + 2 / 3)));
    anim.style.flex = "none"; anim.style.maxWidth = "none"; anim.style.width = Math.floor(h * RATIO) + "px";
    $("colCabinet").style.setProperty("--hm", Math.floor(h - BANNER) + "px");
  } else { anim.style.flex = ""; anim.style.maxWidth = ""; anim.style.width = ""; $("colCabinet").style.removeProperty("--hm"); }
}
window.addEventListener("resize", adjustSize);
if (window.ResizeObserver) { const ro = new ResizeObserver(adjustSize); for (const e of document.querySelectorAll("header, .bar, #info, #textRide")) ro.observe(e); }
// ---------------- startup ----------------
$("ftp").value = memo.read("ftp", "250");
$("fcmax").value = memo.read("fcmax", "190");
$("fcmax").addEventListener("change", () => memo.write("fcmax", $("fcmax").value));
restoreGithub(); fillWorkouts(""); initModes();
const idWorkout = memo.read("workout", "");
if (idWorkout && defs[idWorkout]) {
  $("workout").value = idWorkout;
  if (defs[idWorkout].lazy) readDefFolder(idWorkout).then((ok) => { if (ok && !defCurrent) loadDef(defs[idWorkout]); else if (!ok) $("workout").value = ""; });   // remembered GitHub workout: downloaded at startup
  else loadDef(defs[idWorkout]);
}
updateButtonsBle(); updateButtonClick(); updateDevices(); updateTexts(); initFolder(); adjustSize();
loadMode("stroll"); openCabinet(memo.read("cabinet.open", "0") === "1");
requestAnimationFrame(draw);

// The tick is driven by a Worker: timers of a hidden or covered tab are slowed down by
// the browser, those of a Worker are not. If the Worker is impossible, fall back to setInterval.
let cadence = null;
try {
  const w = new Worker(URL.createObjectURL(new Blob(["setInterval(()=>postMessage(0),200)"], { type: "text/javascript" })));
  w.onmessage = tick; w.onerror = () => { log("⚠ Worker unavailable: falling back to setInterval."); w.terminate(); cadence = setInterval(tick, 200); };
  cadence = w;
} catch (e) { log("Worker unavailable (" + e.message + "): falling back to setInterval."); cadence = setInterval(tick, 200); }
log("Page ready.");
setTimeout(reconnectionAuto, 600);

window.MR = { cabinet: openCabinet, cabinetGames: () => cabinetGames, memory, reconnectionAuto, scrolling: () => coefScroll, adjustErg: () => adjustErg, launchBoost, holdBrake, ride: () => ride, click: Click, gear: () => gear, changeGear, setGear, keys, state, input, player, sim, values, tick, loadDef, defs: () => defs, mode: () => modeName, sounds, stroll: () => modes.stroll.obj };
})();
