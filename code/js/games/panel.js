"use strict";
/* =====================================================================
   PANEL: the "handheld console" cabinet (art/bornes-jeux/console-portable) drawn on a 1024×1536 canvas, with its
   animated controls (5-state d-pad, A and B buttons, Start and Select keys). The sprites and their placements come from
   Florent's files (atlas.js, mecanique.js, dessin-commandes.js): they are read as is, never modified.
   Mapping to the game actions: d-pad = up/down/left/right, A = a, B = b, Start = menu, Select = (no action).
   Keyboard keys only light up the controls; the actions come from Inputs. Clicks, however, trigger the action.
   ===================================================================== */
(function (scope) {

const VISUEL = { ArrowUp: "haut", ArrowDown: "bas", ArrowLeft: "gauche", ArrowRight: "droite",
  Enter: "a", Space: "a", KeyX: "a", Backspace: "b", KeyZ: "b", Escape: "start", ShiftLeft: "select", ShiftRight: "select" };
const ACTION = { haut: "up", bas: "down", gauche: "left", droite: "right", a: "a", b: "b", start: "menu", select: "quit" };   // select: back to the games menu (in the cabinet; the games alone ignore it)

// Which control is under the point (x, y) in pixels of the 1024×1536 image?
function controlSub(p, x, y) {
  const dx = x - p.cross.x, dy = y - p.cross.y;
  if (Math.abs(dx) < 63 && Math.abs(dy) < 57) {
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return null;
    return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "gauche" : "droite") : (dy < 0 ? "haut" : "bas");
  }
  for (const k of ["a", "b", "start", "select"]) {
    const s = p[k], rx = k === "a" || k === "b" ? 44 : 29, ry = k === "a" || k === "b" ? 32 : 18;
    if (((x - s.x) / rx) ** 2 + ((y - s.y) / ry) ** 2 <= 1) return k;
  }
  return null;
}

// model: "classic" | "large". base: console-portable folder (with a trailing "/"). The scripts atlas.js, mecanique.js and
// dessin-commandes.js must be loaded first. Returns a promise { light(control, active), state }.
function create(canvas, { model = "classique", base, onAction }) {
  const g = canvas.getContext("2d"), images = {}, held = new Set(), pointers = new Map();
  let ready = false, signature = "";
  const state = () => {
    const h = new Set(held); for (const v of pointers.values()) if (v) h.add(v);
    return { direction: ["haut", "bas", "gauche", "droite"].find((d) => h.has(d)) || "neutre", a: h.has("a"), b: h.has("b"), start: h.has("start"), select: h.has("select") };
  };
  function draw() {
    if (!ready) return;
    const e = state(), sig = JSON.stringify(e);
    if (sig === signature) return; signature = sig;                 // redrawn only when a control changes
    dessinerPupitre(g, model, e, images, POCKET_ATLAS);
  }
  const files = { [model]: model + "-sans-commandes.png" };
  for (const a of Object.values(POCKET_ATLAS)) files[a.image] = a.image;
  const loading = Promise.all(Object.entries(files).map(([name, src]) => new Promise((ok, ko) => {
    const im = new Image(); im.onload = () => { images[name] = im; ok(); }; im.onerror = () => ko(new Error("Image not found: " + base + src)); im.src = base + src;
  }))).then(() => { ready = true; draw(); });

  const point = (e) => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left) * 1024 / b.width, (e.clientY - b.top) * 1536 / b.height]; };
  canvas.addEventListener("pointerdown", (e) => {
    if (!ready) return;
    const c = controlSub(PUPITRES[model], ...point(e)); if (!c) return;
    e.preventDefault(); canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, c); draw();
    if (ACTION[c]) onAction(ACTION[c]);
  });
  const release = (e) => { if (pointers.delete(e.pointerId)) draw(); };
  canvas.addEventListener("pointerup", release); canvas.addEventListener("pointercancel", release); canvas.addEventListener("lostpointercapture", release);
  document.addEventListener("keydown", (e) => { const c = VISUEL[e.code]; if (c && !e.ctrlKey && !e.metaKey && !e.altKey) { held.add(e.code === "Space" ? "a" : c); draw(); } });
  document.addEventListener("keyup", (e) => { const c = VISUEL[e.code]; if (c) { held.delete(e.code === "Space" ? "a" : c); draw(); } });
  window.addEventListener("blur", () => { held.clear(); pointers.clear(); draw(); });
  return loading.then(() => ({ state }));
}

scope.Panel = { create, controlSub, ACTION };
})(typeof window === "undefined" ? globalThis : window);
