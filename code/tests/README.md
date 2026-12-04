# Micro-Rider tests

Automated tests written during development (state as of 2026-10-26, delivery r10).
- `test_*.js`: Node tests of the core, the .tcx output, the workouts, the CSC decoding and the power meter decoding and smoothing (`node test_core.js`, `node test_power.js`).
- `e2e_*.py`: end-to-end tests with Playwright (headless Chromium) and a fake Bluetooth (`mock_ble.js`).
- `halos.py`, `montage.py`, `smoke.py`, `smoothness.py`: visual and smoothness check tools.

Note: these scripts were written for Claude's working environment. The paths (`/home/claude/mr/code/…`) and the local address `http://localhost:8765/code/…` (server `python3 -m http.server 8765` started in the parent folder of `code`) must be adapted to run them on a Mac.
