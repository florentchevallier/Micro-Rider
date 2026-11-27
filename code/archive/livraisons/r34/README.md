# r34 — Everything in English

Delivery r34 translates the whole project (code, comments, UI texts, file and identifier names, tests, `docs/decisions.md`)
into English. Only the discussions with Claude stay in French.

- `before/` (this folder): the r33 versions of the files that r34 **overwrote** (same name, new content).
  Files that were *renamed* (e.g. `noyau.js` → `core.js`) are not copied here: the old file is simply still on disk until you delete it.
- Art assets (`art/…`) keep their original French names on purpose.
- `code/archive/milestone-2-index.html` is the untranslated milestone-2 `index.html`.
