"use strict";
/* =====================================================================
   GAME INPUTS: all controls are reduced to a few common "actions", whatever their origin
   (keyboard, buttons drawn on the cabinet, later the Zwift controller). The games only know these actions:
     up, down, left, right — the directional pad
     a (confirm: Enter, Space, X), b (cancel: Backspace, Z), menu (Esc = Start button)
   "+" and "-" stay reserved for the virtual gears: they are not game actions.
   ===================================================================== */
(function (scope) {

const KEYS = {
  ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
  Enter: "a", " ": "a", x: "a", X: "a", Backspace: "b", z: "b", Z: "b", Escape: "menu"
};

// Listens to the keyboard of `target` (document) and calls `onAction(action)`. Returns { inject(action), stop() }.
// opts.esc: action sent by the Esc key instead of "menu" (in the cabinet: "quit", back to the games menu).
function create(target, onAction, opts) {
  // In an input field, all keys stay with the page; on a button or link, only Enter and Space stay with it (the arrows go to the game).
  const subject = (e) => { const t = e.target; return t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable || ((t.tagName === "BUTTON" || t.tagName === "A") && (e.key === "Enter" || e.key === " "))); };
  const listener = (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || subject(e)) return;
    const action = (e.key === "Escape" && opts && opts.esc) || KEYS[e.key]; if (!action) return;
    e.preventDefault();                                          // no page scrolling or "back"
    if (e.repeat && (action === "a" || action === "b" || action === "menu")) return;   // a held key does not repeat confirm / cancel
    onAction(action);
  };
  target.addEventListener("keydown", listener);
  return { inject: (action) => onAction(action), stop: () => target.removeEventListener("keydown", listener) };
}

scope.Inputs = { KEYS, create };
if (typeof module !== "undefined") module.exports = scope.Inputs;
})(typeof window === "undefined" ? globalThis : window);
