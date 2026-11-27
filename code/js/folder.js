"use strict";
/* =====================================================================
   FOLDER: a workout folder (.zwo, .mrc, .erg, .json) chosen once and remembered by the browser.
   Uses the "File System Access" API (Chrome, Edge): the folder handle is kept in IndexedDB.
   Chrome asks for read permission again at the start of each session: one click is enough (requestPermission).
   Nothing is copied or sent: files are read on demand, when a workout is chosen.
   ===================================================================== */
(function (scope) {

const EXT = /\.(zwo|mrc|erg|json)$/i;
const BASE = "micro-rider-folder", STORE = "handles", KEY = "workouts";
let enMemory = null;                                          // fallback when IndexedDB refuses the handle (or does not exist)

const available = () => typeof scope.showDirectoryPicker === "function";

function openBase() {
  return new Promise((ok, no) => {
    if (!scope.indexedDB) return no(new Error("no IndexedDB"));
    const r = scope.indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
async function writeBase(value) {
  const db = await openBase();
  return new Promise((ok, no) => {
    const tx = db.transaction(STORE, "readwrite"); const q = value ? tx.objectStore(STORE).put(value, KEY) : tx.objectStore(STORE).delete(KEY);
    tx.oncomplete = () => { db.close(); ok(); }; tx.onerror = tx.onabort = () => { db.close(); no(tx.error); };
  });
}
async function readBase() {
  const db = await openBase();
  return new Promise((ok, no) => {
    const q = db.transaction(STORE, "readonly").objectStore(STORE).get(KEY);
    q.onsuccess = () => { db.close(); ok(q.result || null); }; q.onerror = () => { db.close(); no(q.error); };
  });
}

async function choose() {
  const h = await scope.showDirectoryPicker({ id: "micro-rider-workouts", mode: "read" });
  enMemory = h;
  try { await writeBase(h); } catch (e) { /* cannot remember it: the folder stays usable until the page is reloaded */ }
  return h;
}
async function restore() {
  if (enMemory) return enMemory;
  try { return (enMemory = await readBase()); } catch (e) { return null; }
}
async function forget() { enMemory = null; try { await writeBase(null); } catch (e) { /* nothing to do */ } }

// Permission state: "granted" (readable), "prompt" (one click must grant it again) or "denied".
async function permission(h, ask) {
  if (!h) return "denied";
  try {
    const o = { mode: "read" };
    if (h.queryPermission) { const p = await h.queryPermission(o); if (p === "granted" || !ask) return p; }
    if (ask && h.requestPermission) return await h.requestPermission(o);
    return h.queryPermission ? "prompt" : "granted";
  } catch (e) { return "denied"; }
}

// All workout files, sub-folders included: [{ path: "Sufferfest/The Hunted.zwo", name: "Sufferfest / The Hunted", handle }]
async function list(h, depthMax) {
  const max = depthMax == null ? 6 : depthMax, rides = [];
  async function visit(dir, prefix, level) {
    for await (const [name, e] of dir.entries()) {
      if (name.startsWith(".")) continue;
      if (e.kind === "directory") { if (level < max) await visit(e, prefix + name + "/", level + 1); }
      else if (EXT.test(name)) rides.push({ path: prefix + name, name: (prefix + name).replace(EXT, "").split("/").join(" / "), handle: e });
    }
  }
  await visit(h, "", 0);
  rides.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" }));
  return rides;
}

scope.Folder = { available, choose, restore, forget, permission, list };
if (typeof module !== "undefined") module.exports = scope.Folder;
})(typeof window === "undefined" ? globalThis : window);
