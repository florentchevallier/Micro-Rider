# Micro-Rider: decisions and progress

Last update: 2026-10-26. This file summarizes what was decided or validated with Claude. Feel free to correct it.

## Vision
- An original home-trainer platform, with permanent challenges playable whenever you want: no time-limited events, no streaks you must not break, no leaderboard that creates the fear of missing out.
- Real-world roads and gradients, with a fantasy or cartoon skin (bricks, pixel art, cartoon style). Universes inspired by fiction genres, without reusing the names, characters, logos, music or images of the franchises.
- Main use: a light game panel that demands little attention, next to a browser page (YouTube, Spotify, videos, etc.).
- Solo only for now.

## Product direction (decided on 2026-10-26)
- Bluetooth and trainer control already exist everywhere (Zwift, Garmin or Wahoo bike computers): this is not what differentiates us. What we bring is the **visuals**: nice graphics to look at during the effort, not necessarily a game.
- Two display modes, with the graphics produced by Florent with ChatGPT (`art` folder):
  1. **Stroll**: landscape, large screen, relaxing interface with the workout as colored bands under the animation. No gradient; we drop the idea of following a real climb in this mode.
  2. **Arcade**: portrait screen inside an arcade cabinet (5 cabinets, 9 worlds). Still image for the proof of concept; eventually a small animated cyclist climbing (like in an 80s arcade game). Leaves most of the screen free for a browser, a video or a book.
- Division of work: ChatGPT produces the images, Claude writes the code and wires it to the real hardware (ChatGPT cannot try it with the Hub). Assets stay in `art`, read in place by the code (`../art/`), without copying.
- Cabinets and worlds are data (field `unlock`): the user will be able to choose, then unlock them (win, buy) without touching the code.
- The graphics work for the climb mode (animated cyclist, route) will come after the proof of concept is validated.

## Hardware
- Trainer: Zwift Hub (FTMS over Bluetooth).
- Heart rate: Coospo HW9 (default source) or Garmin Forerunner 955 in heart-rate broadcast mode.
- Computer: iMac, 27-inch screen, Chrome.
- Exact trainer: Zwift Hub One version 1, firmware 5.2.2 (a single sprocket). Controller: Zwift Click B381, hardware A.0, firmware 1.1.0.
- Power pedals: Favero Assioma Duo (Florent). The product will have to handle a list of models (Duo, Uno, etc.), not only the Duo.

## Technical choices
- Web pages in HTML and JavaScript, without a build tool. Browser: Chrome (Web Bluetooth). Safari and Firefox do not support it.
- The computation (climb profile, physics, race state) is separated from the display and the inputs. Bluetooth will fill the `inputs` object in place of the simulation sliders.
- Later: a desktop application (Electron) with two resizable panes, the game on the left and a regular browser on the right. To check at that point: DRM and terms of use of Disney+ and Netflix.
- A 2D game library (Phaser or PixiJS) will only be considered for the vertical arcade mode.

## Display modes
Climb-mode prototypes (`index.html`, milestone 2, validated with the Hub):
1. Flat profile: done.
2. 3D relief, isometric slab with a straight profile: done. The road is colored according to the gradient of each one-kilometer slice.
3. Later: real route with its hairpins (GPX and terrain model), road colored according to the average gradient per section (50, 100 or 250 m, to be defined).
Application `micro-rider.html` (milestone 3): Stroll and Arcade modes, see the dedicated section below.

## Physics (core)
- Force balance: gravity, rolling, air, inertia.
- Parameters: rider + bike mass 80 kg, rolling coefficient 0.005, CdA 0.32, air density 1.2, drivetrain efficiency 0.975.
- Order of magnitude on Alpe d'Huez: about 66 min at 250 W and 80 kg.

## Game behavior with Bluetooth (milestone 2, `index.html`)
- "Connect trainer" and "Connect heart rate" buttons: each connected source replaces the matching simulation sliders. The sliders remain usable for a source that is not connected.
- Smoothed climb gradient: a 200 m transition centered on each boundary between slices, with the total elevation gain preserved. The same gradient is used for the physics, the display and the command sent to the Hub (at most once per second, if it changes by at least 0.2 points, and sent again every 30 s).
- The power used by the physics is smoothed (2 s time constant). The speed comes from our physics, not from the Hub.
- At the first trainer connection, the climb restarts from the bottom. After a disconnection during the ride, the game pauses and resumes where it stopped on reconnection.
- With no new packet for more than 4 s, power and cadence fall back to 0.
- At the summit, a 0 % gradient is sent to the Hub.
- With a trainer connected, time acceleration is disabled.
- The Bluetooth log (collapsed panel at the bottom of the page) can be copied for diagnostics.
- Known limit, to verify: if the game window is completely hidden by another one, Chrome may freeze the animation and the climb stops. Two windows side by side should not be a problem. To be handled in the desktop application.
- The Bluetooth byte conversions exist in `ble-diagnostic.html` and in `index.html`: to be factored out when the code moves to several files.

## Milestone 3: `micro-rider.html` (2026-10-26)
- New page next to `index.html` (which we do not touch: it is validated with the Hub). Files in `code/js/`: `parsers.js` (identical to ble-diagnostic.html and index.html), `ble.js`, `core.js` (physics, workouts, zones), `workouts.js` (built-in workouts, .zwo and .json reading), `stroll-mode.js`, `arcade-mode.js`, `assets.js` (path of the art folder), `app.js`. Classic scripts (ES modules do not work under `file://`).
- Workouts: steps in seconds with a plateau (watts or % of FTP), a ramp, or a free step (no target). Simple JSON format and .zwo files (Warmup, Cooldown, Ramp, SteadyState, IntervalsT, FreeRide; an unknown element raises an error rather than silently truncating the workout). .fit is not read yet (binary: a parser will be needed). Two built-in workouts: "ERG trial (3 min 30)" at low powers for the first test, and a 38 min demo workout (the one from the stroll prototype, FTP 250 W).
- 6-level power zones (limits 55, 75, 90, 105, 120 % of FTP); FTP editable in the page (250 W by default).
- During a workout, the target is sent to the Hub as a target power (ERG): at each step change, and during a ramp every 2 W at most once per second, sent again every 30 s. Outside a workout (before, paused, after, free step), the Hub receives a 0 % gradient: free resistance.
- The workout clock keeps running even if you do not pedal (like Zwift), except on manual pause. If the trainer disconnects, the workout pauses and resumes on reconnection.
- No gradient in the two modes: the speed comes from our physics at 0 % (about 30 km/h at 200 W, 34 km/h at 250 W) and not from the Hub's speed.
- The computation runs in a tick paced by a Worker (not throttled when the window is hidden); drawing follows requestAnimationFrame. To check on the Mac: the "window completely hidden" limit should be lifted for the computation and the commands.
- Stroll: layers of `promenade-relief/scene.js`, wired to the distance (scrolling), the cadence (sprite) and the workout (bottom strip with the target, the remaining time and a white line for the real power). Three surfaces to choose from. Scrolling is 14.4 px per meter, to adjust by feel.
- Arcade: cabinet and world of your choice, values (heart, power, cadence, speed) on the screen and in the cabinet instruments (`instruments.js` from the art folder, refreshed 10 times per second). The workout target is displayed under the power.
- Arcade, two views per cabinet, with a toggle button (like in the studio of `art/arcade-velo`): "Whole view" (detailed cabinet, small screen, to choose and navigate, default view) and "Game mode" (large screen, to watch a video). The choice is remembered.
- Stroll smoothness (fixed on 2026-10-26): since the computation only ran 5 times per second, the scenery advanced in jerks (84 % of frames without advance measured). The displayed distance is now extrapolated with the speed between two computations (0 % of frames without advance, never going backwards).
- Tests: 32 on the core (node) and 64 on the page with a fake Bluetooth (connection, ERG, ramps, pause, disconnection, end of workout, .zwo/.json files, modes, cabinet views, scrolling smoothness). Not yet tried with the real Hub.

## Virtual gears (2026-10-26, `micro-rider.html`)
- Route (b) chosen: the Hub has only one sprocket, so a "gear" is a simulated grade sent to the Hub (route (a), the Zwift protocol, is set aside: proprietary, not verified on the Hub One).
- Scale from 1 to 24, 10 by default (low middle), displayed as "10/24" (no grade on screen; the grade is in the tooltip). Gear 10 = 0 %. Above: +0.8 % per notch (24 → +11.2 %). Below: −0.5 % per notch (1 → −4.5 %). The two steps are `GEARS.stepUp/stepDown` in `core.js`, to be tuned by feel.
- In free resistance (no workout, workout paused or finished, "free" step), − and + change the gear. During an ERG step (changed on 2026-10-26), − and + adjust the workout target by 5 % per notch, from −50 % to +50 %, without touching the gear; the display goes from "10/24" to "ERG +10 %" (orange); the adjustment returns to 0 at start, at stop or when a workout is loaded. Before, the buttons had no effect in ERG. The displayed speed follows the gear grade (core physics).
- Back to gear 10 at the start of each workout.
- Controls: on-screen − / + buttons (brief highlight on click, on key press and later on the Click button), keys configurable in "Options: keyboard keys" (see "Joystick, brake and boost" for the defaults; remembered in the browser; Tab, Enter, Space and an already used key are refused; Esc cancels). The arrows are not stolen when the focus is in a field (FTP, sliders, lists).
- A grade change goes to the Hub immediately (without waiting for the second between two sends) and is logged ("Setpoint sent: Free, grade … %").
- Display: "R 13/24" in the top bar of the stroll, "KM/H · R 13" in the arcade cabinet.
- Zwift Click (confirmed on 2026-10-26): button 1 = "+", button 2 = "−"; both together give `37 08 00 10 00`. Wired in `micro-rider.html` (`js/click.js`): "Connect Click" button in the header (Chrome list filtered on names starting with "Zwift"), "RideOn" handshake at connection, one gear per press (not on release, no repeat if held), battery in the tooltip, three automatic reconnection attempts if the Click goes to sleep. The decoding is duplicated in `ble-click.html` (diagnostic page, to be kept separate).

## Recorded ride and .tcx export (2026-10-26)
- `js/ride.js`: one measurement per second (power, cadence, HR, core distance and speed), only with a real trainer connected and when pedaling or when the workout is running. Automatic save in the browser every 30 s (recovered on reload). "Download .tcx" and "New ride" buttons (with confirmation).
- .tcx format (Garmin Training Center) without GPS position: Strava classifies the activity as indoor. Calories are approximated by the energy produced (1 kJ ≈ 1 kcal). The .fit format is not needed for the export.
- Automatic upload to Strava, for everyone, like GPX Combiner mobile: to do. Findings after reading the `GPX-Combiner` repository: `core/strava_client.py` already requests `activity:read_all,activity:write` (so no new authorization); `upload_gpx` imposes `data_type=gpx` (to generalize: `tcx`, `trainer=1`, `sport_type`); the Flask server `mobile-app/` already has the OAuth connection, per-user tokens (SQLite) and a `/upload` route that waits for the end of processing. Limits: free hosting whose disk is wiped at each sleep (tokens lost), limit on the number of athletes of the Strava application, calls from a web page to be checked (CORS): the simplest is to serve Micro-Rider from the same Flask server.
- Workouts: TrainingPeaks exports are .zwo or .erg/.mrc for power workouts; .fit is the only option only for heart-rate or pace workouts. Read .mrc/.erg (text) first, before .fit (binary).

## Stop without pedaling (2026-10-26)
- Without pedaling (power and cadence < 5), the virtual bike decelerates by 2 m/s² on top of the physics (from 30 km/h to a stop in ~4 s), unless the grade is below −1 % (gears 7 and lower: a real descent, we coast). Before: at −1 %, it kept rolling at ~16 km/h without pedaling.

## Joystick, brake and boost (2026-10-26)
- Cabinet controls (corrected on 2026-10-26, Florent had been mistaken at first): gears are only on the two push buttons ("−" and "+", like the Zwift Click, keys **−** and **+** by default). The joystick: up = boost, down = brake; left/right ("change lane", to be developed) have no action for now, only the joystick halo tilts while the arrow is held. Default keys − + ↑ ↓ ← →, six settings in the options, remembered. A gear change lights the matching push button but no longer tilts the joystick. Before: left/right changed the gears.
- Brake: slows the virtual bike by 3 m/s² (values reduced from 6 to 3 and from 4 to 2 on 2026-10-26: "too abrupt") as long as the key (or the on-screen "Brake" button) is held; never any resistance added at the Hub. The speed recorded in the ride takes it into account.
- Boost: +20 % displayed speed (and scenery scrolling) for 5 s, with soft entry and exit ramps, then a 10 s pause (provisional development value; "real" values to be decided). Refused when stopped. The bonus does not enter the distance or the speed recorded in the ride; no effect on the Hub. Constants: `BRAKE` and `BOOST` in `core.js`.
- Halos on the cabinet (without a new image): a glowing halo on the joystick and the two buttons of each cabinet, in both views. The buttons light up on a gear change (whatever the source: keyboard, screen, Click), the joystick tilts one notch left or right, turns golden during the boost and red during the brake. The positions are in `CABINETS[].cmd` of `mode-arcade.js` (measured by eye on the images, ±1 %). If we later move to real sprites (cabinet without its controls + 5-position joystick + 2-state buttons), only the images change.
- .zwo workouts (fix 2026-10-28, seen on the exports of the bdcheung/zwift_workouts repository): a `<SteadyState>` can carry `PowerLow`/`PowerHigh` instead of `Power` (case of the Sufferfest workouts): equal = plateau, different = ramp. A file starting with a BOM is accepted. The 39 .zwo of the repository all read correctly (test `e2e_zwo.py`).
- Workouts: `.mrc` (power in % of FTP) and `.erg` (in watts) are read; `.fit` is not planned.

## "Cartoon" physics (2026-10-26)
- Florent's request: in arcade mode, a lot of responsiveness; accelerating and braking faster than in reality is accepted.
- `PHYS.inertia` = 25 kg: mass used only to accelerate/decelerate; the forces (grade, rolling) keep the 80 kg. The steady-state speed is therefore unchanged (200 W flat ≈ 34 km/h), but we get there quickly: on the flat, 300 W gives 25 km/h in 3 s, 600 W gives 35 km/h in 3 s. Power smoothing: 2 s → 0.6 s.
- At gear 14 or more (grade ≥ 3 %), the steady-state speed stays low (300 W ≈ 27 km/h at gear 14): this is the simulated grade, not the acceleration.

- Braking: back to the previous values (brake 3 m/s², stop without pedaling 2 m/s²); the reduced inertia (25 kg) and the smoothing (0.6 s) remain.

## Scenery scrolling (2026-10-26)
- Update 2026-10-26 (after a trial): "about 50 % slower than in reality". Verified: no hidden grade in stroll (gear 10 = 0 %, 100 W = 22 km/h, 200 W = 33 km/h); it is the visual scale of the scenery (14.4 px per meter, 260 px sprite for a ~1.7 m bike) that is too small. Florent's decision: double the scenery speed. `SCALE_SCENERY = 2` in `mode-stroll.js` (14.4 → 28.8 px per meter); this factor is adjustable later (1.75? 1.5?). The "Scrolling" setting of the screen (base, +20 % … +100 %) applies on top of this base; the old extension to +200 % is removed.
- Florent's observation: the virtual bike looks too slow compared to the displayed speed. "Scrolling" setting in the stroll mode options bar: real (0, default), +20 %, +40 %, +60 %, +80 %, +100 %. Purely visual: multiplies the scrolling distance (monotonic, never backwards); neither the displayed speed, nor the recorded distance, nor the Hub change. Remembered (key `scrolling`). Arcade mode will take it into account when the cyclist is animated.
- To confirm in use: the gear number during the "too slow" trials was not noted; if the slowness persists, look at the simulated grade (gears 11 and above = climb).

## Bluetooth device memory (2026-10-26)
- The last device of each type (trainer, heart rate, Click) is remembered (identifier and name, `micro-rider.bt.*`). A click on "Connect" reconnects to it directly without reopening Chrome's list (`navigator.bluetooth.getDevices()`), with a 15 s timeout; on failure, a clear message and the next click reopens the list.
- Automatic reconnection 0.6 s after the page loads (checkbox in "Options: remembered Bluetooth devices", on by default); "Forget" buttons per device.
- To verify with the real hardware: does Chrome keep the devices' authorization from one session to the next for a page opened under `file://`? The log says so: "Bluetooth devices already authorized for this page: N". Otherwise, serving the page over http (localhost or Flask server) usually fixes the problem. If `getDevices` does not exist, the behavior is the previous one (picker list) with an information message.

## Legs at start (2026-10-26)
- The Hub takes several pedal turns to detect the cadence. As soon as the power exceeds 5 W and as long as the cadence stays below 5 rpm, the drawn cyclist pedals at the minimal animation cadence (30 rpm, `CADENCE_ANIM_MINI` in `app.js`, `cadenceAnim` value of `values()`); the displayed and recorded cadence remains the sensor's (0). As soon as the cadence is detected, the animation follows the real cadence. At 0 W and 0 rpm: legs still.

## Separate cadence sensor (2026-10-26)
- Florent owns a Garmin cadence-only sensor, a Wahoo and two other Chinese brands: all go through the standard Cycling Speed and Cadence service (0x1816, measurement 0x2A5B).
- "Connect cadence" button next to the heart rate; device memory, automatic reconnection and "Forget" button like the others. The cadence (cumulative crank revolutions and time of the last revolution, 16-bit counters that wrap around) is computed by difference; with no new revolution for 2.5 s, it falls back to 0.
- Priority: as long as the sensor is connected, its cadence replaces the Hub's (which takes several turns to detect it); when it disconnects, the Hub's cadence resumes. Power remains the Hub's. The simulated cadence slider is greyed out while the sensor is connected.
- A sensor that only measures wheel speed is refused (reading of CSC Feature, crank bit), with a clear message.
- The Garmin or any ANT+-only sensor would not work: Web Bluetooth only reads Bluetooth Low Energy. To verify on real hardware (Garmin Cadence Sensor 2: dual ANT+/BLE, to connect to only one device at a time).
- Not done: wheel speed sensor, merging several cadence sources.

## Project files and archives (2026-10-26)
- Pages (`code/` folder): `index.html` = the climb in fake 3D with the real gradients and Bluetooth ("milestone 2", validated with the Hub, untouched since 25 October, we do not touch it); `micro-rider.html` = the current application (stroll, arcade, workouts, .tcx ride, Click, cadence sensor); `ble-diagnostic.html` and `ble-click.html` = Bluetooth diagnostic pages; `js/` = modules of `micro-rider.html`; `tests/` = automated tests; `docs/decisions.md` = this document.
- Rule requested by Florent: we keep everything we make and put the old stuff in archive folders, we delete nothing. Application: before overwriting a project file, its old version is copied to `code/archive/livraisons/rN/` (N = number of the delivery that replaces it). The old deliveries r2 to r9 and their notes are already there (snapshots of only the files modified at each step; `code/archive/livraisons/README.md` explains). Images have their own archive in `art/archive/`.
- The tests (`code/tests/`) were copied to the Mac on 2026-10-26; their paths are those of Claude's environment, to be adapted.

## Cabinet controls as real sprites (study of 2026-10-26)
- Florent had sprites prepared (ImageGen) for the 90s cabinet, menu view: `art/commandes-arcade-90/` (5-position joystick `joystick.png`, yellow/orange buttons released/pressed `boutons.png`, cleaned panel `borne-sans-commandes.png`, anchors `anchors.json`, interactive trial `trial.html`).
- Decisions: start with this single cabinet to validate the concept (halos kept on the others); be able to compare the rendering with and without the sprites (setting, to see both); the cabinet controls must be clickable (yellow button = gear −, orange = gear +, joystick up = boost, down = brake, left/right without action).
- Done (delivery r12): in `mode-arcade.js`, the 90s cabinet (whole view) has a `commandes` entry (sprite folder, anchor points, overlay area of the cleaned panel, clickable zones). A 1024×1536 canvas placed over the cabinet image draws the cleaned panel (covering the original controls) then the joystick (5 positions) and the two buttons (released / pressed), with the anchors of `anchors.js`. The canvas is only redrawn on a state change.
- Poses (corrected after Florent's trial): the joystick reflects the gesture, not the game state. Toward the player = brake held; toward the screen = brief pass (0.22 s) when the boost is launched, or as long as the up key is held / the drag maintained; it does NOT stay stuck during the 5 s of the boost; left/right = arrow held (or drag) without action; otherwise center. A refused boost (pause) also moves the joystick toward the screen. Yellow button (left) = gear −, orange (right) = gear +: it is pressed for 0.22 s at each gear change (keyboard, Click, screen, mouse) and stays pressed as long as it is held with the mouse.
- Clickable: click on yellow or orange = gear − / +; drag the joystick up = boost, down = brake held until release, left/right = tilts without action. Same effects as the keys (`actions` wired in `app.js`).
- "Controls" setting in the arcade options bar: sprites only (default, chosen by Florent after comparison), sprites + halos, halos only (old rendering). Remembered (key `commandes`). The other cabinets and the "game" view keep the halos.
- The images come from `art/commandes-arcade-90/` (loaded on demand: `joystick.png`, `boutons.png`, `borne-sans-commandes.png`, `anchors.js`). The overall drawings of the cabinet (`annees-90-menu.png`) and `borne-reference.png` are the same file.
- Remaining for the other cabinets and for the "game" view: a cleaned panel and calibrated sprites per cabinet and per view.

## Climb data
- The Alpe d'Huez gradients per kilometer were copied by hand from the image of the official profile. To verify. They give an 8.2 % average against the announced 8.1 %. The gradients are scaled to arrive at 1850 m.
- For a product, do not use the Tour organizer's image: generate our own profiles from open data (OSM, terrain model, GPX).

## Commercial leads (not committed)
- Advertising banner under the game: consent (GDPR) and legal notices to plan for in Germany and the EU.
- Cosmetic micropayments (bikes, outfits): accounts, server, payment provider, VAT and consumer law. To verify with a clear business status.
- Keep climbs, bikes and outfits in data files rather than in the code.

## Test status
- Done: byte conversions tested on packets fabricated from the standard; full flow tested with a fake Bluetooth.
- Done on 2026-10-25 on the real hardware (`ble-diagnostic.html`, Chrome, iMac): see the next section.
- Done on 2026-10-25: the game (`index.html`) with built-in Bluetooth passed a full scenario with a fake Bluetooth (connection, grade sent, stale values, disconnection and resume, control refusal), plus core tests (smoothed grade, elevation gain preserved, climb time unchanged).
- Not yet done: trying the game with the real hardware, in play conditions and over a long duration (disconnections, drift).

## What the hardware showed (trial of 2026-10-25)
- Chrome keeps the Zwift Hub and the HW9 connected at the same time. The HW9 is called "HW9 20937" and appears in Chrome's list, even when Zwift Companion shows it connected to the Hub.
- Heart rate: the HW9 sends about 1 packet per second, with RR intervals in some packets and without a contact indicator. The Hub's heart-rate field is 0: it does not relay the strap to Chrome, hence a direct connection to the HW9.
- The Hub accepts all the commands tried: take control, start, grade simulation, target power, stop. "Success" response in 0.2 to 1 s, then an echo in the FTMS Status (the grade sent comes back there, for example 14 %).
- Target power (ERG): held around 100 W (97 to 104 W), then 250 W (242 to 257 W), with a cadence of 66 to 84 rpm. Power converges in under 4 s after the command.
- Grade: the Hub accepts it and the echo is correct. The power values follow, but only Florent's feel confirms that the resistance changes.
- Power: same values through FTMS and Cycling Power. Cadence: available while pedaling through FTMS, and also through the Cycling Power crank data (difference of at most 4 rpm). After stopping, the cadence computed from the crank stays frozen on the last value: plan an expiry delay. Prefer: the FTMS cadence.
- Sending rate: about 1 packet per second per source. Plan a power smoothing for the game.
- Hub speed: inconsistent with the grade (for example about 28 km/h at 4 % with 50 to 75 W, when it would take more than 350 W in steady state with 80 kg). It is not used: the speed comes from our own physics.
- An FTMS packet received at connection contained averages (power, cadence, speed) dating from before the connection: to ignore.
- Ranges announced by the Hub: target power from 0 to 1000 W, resistance from 0 to 100 (unit 0.1).

## Next steps
1. Try `micro-rider.html` with the Hub and the HW9: first the "ERG trial" workout, then the demo workout. Adjust by feel (scrolling, power smoothing) and report the Bluetooth log in case of trouble.
2. Try `index.html` (climb) on a good stretch of climb, if not already done (grade transition, smoothing).
3. Sound signals before intensity changes; reading of .fit files.
4. Animated arcade mode (cyclist climbing the road of the image: road path to validate by eye).
5. Compact mode or floating window next to a browser; two-pane desktop application.
6. Export of rides to Strava (roadmap, added on 2026-10-26): record the ride (power, cadence, heart, duration) then produce a .fit or .tcx file to send to Strava, first by hand, then through the Strava API (OAuth authorization, Strava application to declare) if the project becomes a product.
7. Zwift Click to change the virtual "gear" (outside ERG): buttons identified (1 = +, 2 = −) and virtual gears ready on screen and keyboard (see "Virtual gears"); Click wired (to validate with the real hardware). Ideas next: repeat on long press, sound signal, non-Zwift Click or other buttons.
8. Resume the graphics with ChatGPT after the proof of concept (file weight, seams, pedaling sprite consistent from one image to the next).

## Open questions
- Weight of the images in the art folder (20 to 30 MB per scene): to reduce (WebP) before any online product. Copyright of AI-generated images to verify (Germany, EU) before commercial use.
- Zwift Click (virtual gear change outside ERG): the button protocol is proprietary (Zwift) and only partly described by unofficial projects; access through Web Bluetooth is not verified. Two routes: (a) Zwift "virtual shifting" protocol with the Hub (computation done by the Hub's firmware, unpublished protocol, reverse-engineered by other applications); (b) emulate the gears ourselves by changing the resistance setpoint sent to the Hub (simulated grade or air coefficient). First step: `ble-click.html` (diagnostic page, controls nothing on the Hub) to see whether Chrome connects to the Click and reads its buttons; the Zwift UUIDs it declares come from unofficial projects and are not verified for this model. Florent's hardware: Zwift Hub One version 1, firmware 5.2.2 (a single Zwift sprocket); Zwift Click identifier B381, hardware A.0, firmware 1.1.0.
- Results of the `ble-click.html` trial (2026-10-26): Chrome sees the Click and the service `00000001-19ca-4651-86e5-fa29dcdd09d1` (characteristics 00000002 notify, 00000003 write without response, 00000004 read/indicate, 00000005 notify, 00000006 read/write/indicate). Nothing arrives before the "handshake": you have to write `52 69 64 65 4f 6e` ("RideOn") into 00000003; the Click repeats it on 00000004, then 00000002 sends about 9 messages per second `37 08 a 10 b` (a and b are 0 or 1) and, every 5 s, `19 10 5d` (5d = 93 %: battery). Out of 196 messages, at rest `01 10 01` (118), `00 10 01` (42), `01 10 00` (36), never both at 0. a and b are the state of the two buttons, 0 = pressed. Confirmed: button 1 (first byte) = "+", button 2 = "−", 0 = pressed. The page now shows the state of each button live and only logs the changes.
- Power and pedals (Florent's ideas, not priorities): (1) accept a separate power sensor (Assioma Duo, Uno, other models) for a trainer whose sensor is imprecise or defective; (2) smoothed power option = average (Hub + pedals) / 2; (3) fallback on one of the sources when the other disconnects. To handle after the proof of concept.
- Heart rate relayed by the Hub: the Hub always sends 0, even with the HW9 linked to the Hub. Abandoned for now; we keep the direct connection to the HW9.
- Reference workout format: .zwo and .json to begin with, .fit to study.
- Length of the colored sections for the real route: 50, 100 or 250 m.
- Forerunner 955 as an alternative heart-rate source: not tested (the HW9 direct works).
- To tune by feel: width of the grade transition (200 m for now) and power smoothing (2 s time constant). With SRTM data, the grade will be finer anyway.
- Real interest of one-hour climbs: regularity challenges, power zones or mini-events along the way.

## r15 — Click guard, control recovery, ERG display in %
- **Cause of an observed failure**: the Click's "Zwift*" picker also offered the Zwift Hub (same Bluetooth service). Connected as a Click, the Hub lost FTMS control (Status `ff`) and refused every command ("not permitted").
- Click: `exclusionFilters: Zwift Hub` + `hooks.refuse` guard (refuses the already connected trainer device, without sending RideOn).
- Trainer: on a 05 response ("not permitted") → new control request (0x00) + Start (0x07), then the setpoint is sent again; bounded by `TR.failures` (3).
- ERG displayed as a % of the workout: "ERG 100 %", 105 %, 110 %, 95 %… (100 + ajustErg).
- To do: scale on the power curve (requested by Florent).
- Tests: e2e_garde.py (9).

## r16 — .fit export, enriched bottom strip
- **.fit export** (js/fit.js, "Download .fit" button): analyzed on the Rouvy and Bikett .fit files. Strava classifies it as "Virtual ride" from `session.sub_sport = virtual_activity` (58); TCX cannot carry this field. Our FIT: file_id (manufacturer 255 "development", product_name "Micro-Rider"), device_info (app + connected sensors), event timer start/stop (pauses > 3 s), record 1/s (HR, cadence, distance, speed, power), lap, session, activity. Re-read and CRC verified by `fitdecode` (tests/e2e_app.py). The .tcx remains available.
- Unknown: Strava may not display "Micro-Rider" as the app name (Rouvy uses manufacturer `virtualtraining`, probably an agreement).
- **Bottom strip**: target W / zone / remaining time at 28 px; watt scale; cadence curve (cyan, 30–120 rpm) and HR (pink, 50 → max HR) with scales on the right; "Max HR" field (remembered, 190 by default; eventually: user profile).
- **Title and description**: title "Micro-Rider virtual ride" (without workout) or "Micro-Rider training: <workout>"; description "Home trainer: <trainer> + Click: <click> · Heart rate: <hr> · Cadence: <cad>" (connected devices only). Written into the .tcx (<Notes>) and the .fit (workout + sport_profile_name), and copied to the clipboard at each export. Strava probably does not read the file title: paste it at import. Idea for later: screenshot.

## r17 — Workouts folder, training block overlaid
- **Workouts folder** (js/dossier.js, buttons "Workout folder…" / "↻" / "Other folder…"): File System Access API (Chrome/Edge), handle remembered in IndexedDB. Subfolders traversed (depth 6), hidden files ignored, extensions .zwo/.mrc/.erg/.json, sorted list "Sufferfest / The Hunted" in a "Folder: <name>" group. Files read on demand. Chrome asks for permission again at each session: one click on "Allow "name"". "Load a file…" kept. Test with a real OPFS folder (e2e_dossier.py); the IndexedDB persistence itself cannot be tested headless (simulated).
- **Target/zone/time block** moved to an overlay at the top left of the scene; "ASPHALT… / STROLL" labels removed; the workout graph takes the whole width.
- To study: readability of the curves (power/cadence/HR) — leads: non-linear time scale (compressed past, detailed near future), separate lanes.

## r18 — Non-linear time scale, Copy title + description button
- **Workout graph**: non-linear time scale (`Core.scaleTime`): the last minute and the next 10 minutes are magnified (slightly lightened area, time marks every 2 min), distant start and end compressed; continuous (no cursor jump); workouts ≤ 13 min: linear. Bars and power/cadence/HR curves use the same scale. Adjustable weights in `SCALE` (noyau.js).
- **Title + description**: displayed under the toolbar when a ride exists; "Copy title + description" button (feedback "Copied ✓"). The silent automatic copy at export is removed (surprising).
- Training block overlay more transparent (42 %), shaded text.
- Finding: Strava reads neither title nor description of a manually imported .fit/.tcx; "Virtual ride" is indeed taken from the FIT (sub_sport).

## r19 — Dynamic graphics size, graph margins
- The graphics (stroll canvas) take all the height left by the controls: `adjustSize()` (app.js) measures the position of the `.stage` (ResizeObserver on toolbars / texts + resize) and sets `--haut`; CSS: `max-width: calc((100svh - var(--up)) * 1200 / 1022)`. Before: a fixed 210 px reserve, which became too small when the toolbar grew (3 rows) — the graphics overflowed or shrank.
- RPM / HR labels moved down (margin above), curves area reduced by 16 px; title+description text on one line (tooltip = full text).
- Lead (not coded): several windows (see the exchange of 28/10) — main window owning the Bluetooth, child windows linked by postMessage/BroadcastChannel; Document Picture-in-Picture for the training strip always on top of a video.

## r35 — Video mode: training strip over another tab
- The `📺 Video mode` button opens a Document Picture-in-Picture window (`js/video-pip.js`). It shows the **three information blocks of the page**, drawn by the very same code (`renderPart` in `mode-stroll.js`, which draws `block`, `up` and `strip` on the window's canvas, scaled): the WORKOUT block (target power, zone, remaining time), the bar (power, cadence, speed, heart rate, gear) and the graph (workout plan with live curves, or free ride). They therefore always look like the page, including the zoom frame and the curves. The main page keeps owning Bluetooth and the workout; the window is fed by the existing worker-paced tick (`VideoPip.update`), so it is not slowed down when the page is in a background tab.
- **Arrangement and stretching**: automatic, from the shape of the window (`bestLayout` in `video-pip.js`). Two arrangements: "two rows" (block and bar on top, graph below, like the page) or "row" (everything on one wide line, for a very wide and low window); the one allowing the largest text wins. The block keeps its size; the **bar and the graph are stretched to fill the whole window**: the bar spreads its values, the graph widens and, in a tall window, grows taller. This is done by the drawing code itself, not by scaling a picture, so the text is never distorted: `renderPart(..., { size: [width, height] })` sets `SW` (graph width), `DY` (extra graph height) and `BK` (bar stretch) in `mode-stroll.js`; on the page they stay 1200, 0 and 1, so the page is unchanged. A single column was considered and dropped: it never gives larger text than two rows.
- **Transparency**: not possible. A web page cannot make its window transparent, nor read what is behind it (no API; screen capture would need a permission each time and would capture the window itself). Decided with Florent: no transparency.
- First version (Copilot's, reworked in r35): HTML panels A (current block), B (rider data) and C (plan) built by hand; replaced because they did not look like the page.
- Micro-Rider does not embed or proxy any video: provider playback and DRM stay with the provider. Requires a desktop browser with Document Picture-in-Picture (Chrome, Edge); elsewhere the button is disabled.
- Top right of the window: `🔊/🔇` mute and `🔍` zoom. **Sound**: opening the window mutes the sounds *temporarily* (`setMute(true, true)`: nothing stored); closing it restores them, unless the sound was already muted before, or the mute was changed by hand in the main page meanwhile (the stored value then differs). The mute button of the window is temporary too.
- **Zoom**: `🔍` applies to the graph the same non-linear time scale as the page (`Core.scaleTime`, same zoom-width setting, eased in and out in about 0.8 s), through `renderPart`'s `zoom` option, so it does not touch the page's own zoom (which follows Start / Stop). Off by default; the choice is remembered (`micro-rider.video-zoom`).
- Test: `tests/e2e_video_mode.py` (content of the three blocks, arrangement and filling of the window for several shapes, mute, zoom, live curves; Chromium already has the real API, so the test installs its mock with `Object.defineProperty`).
- The content and the arrangement of the window were redrawn in r38 (below): what is described above about the bar and the arrangements is superseded.

## r20 — Cabinet games: Chain Four (standalone prototype)
- **Principle**: the mini-games are turn-based, with no time limit and no link to the effort (no lock by zone, no watt "energy", no AI following the zone: ideas set aside). Game saved, resumed as is.
- **Inputs** (`js/games/inputs.js`): common actions up/down/left/right (d-pad), a (Enter/Space), b (Backspace), menu (Esc). "+" / "-" remain the gears. Later: Zwift controller (d-pad + 4 buttons) wired to the same actions.
- **Format**: the game announces its screen format (square or tall) and the matching cabinet is displayed. Prototype cabinets: `art/bornes-jeux/borne-carree.png` (screen 502×605 px on 1024×1536, ratio 0.83) and `borne-haute.png` (536×741, ratio 0.72); d-pad + 2 small buttons + 2 round buttons.
- **Chain Four** ("Connect Four" is a trademark): `js/games/chain4.js` (pure logic, 23 tests), `chain4-screen.js` (520×626 screen), page `game-chain4.html` (square cabinet, clickable buttons). Player starts; simple computer (wins, blocks, depth 3, random between equivalent moves); score You/Computer/Draw; undo = one complete turn; Esc = new game (confirmation).
- **Not yet integrated** into micro-rider.html (arcade mode): to decide after trial.

## r21 — Chain Four on the "handheld console" cabinet
- Florent supplied `art/bornes-jeux/console-portable/` (classic and large-screen cabinet, versions without controls, animated control sprites: 5-state d-pad, A/B buttons, Start/Select; placements in `dessin-commandes.js`). These files are read as is, never modified.
- New `js/games/panel.js`: draws the cabinet on a 1024×1536 canvas with its controls, clicks/keys light up the controls; mapping: d-pad = up/down/left/right, A = a, B = b, Start = menu, Select = no action.
- Keyboard: Enter/Space/X = A; Backspace/Z = B; Esc = Start; the down arrow also drops the token (wanted by Florent).
- `game-chain4.html` now uses this cabinet (classic). The old invisible buttons on `borne-carree.png` are removed (the image remains in `art/`).
- Remaining: wire the games into the arcade mode of the app; "large" cabinet for battleship; 90s cabinet (joystick + 2 buttons, no Start).

## r22 — Stroll: second cyclist and car
- Florent's art (`art/promenade-relief`, 28/10): women's sheet `pedalage-femme-v3.png` (per-frame realignment, no cutting), car `voiture-roues-16.png` (16 frames 640×256, only the wheels turn).
- `mode-stroll.js`: "Cyclists" setting (boy by default / woman / both; as a duo, the woman is offset in depth and by 3 pedaling frames); car in the far lane, behind the cyclists, driving at 10 m/s relative to the ground (scenery scale), wheels turning without slipping.
- RARE car: interval drawn at random in seconds of PEDALING (rare = 6 to 12 min, default; "once in a while" = 3 to 6 min; never). Never before 2 min of pedaling, never during a stop (time and car frozen), never two cars in a row closer than the minimal interval. "Car!" button to see it on demand.
- Remembered settings (`micro-rider.cyclistes`, `micro-rider.car`). Test: `tests/e2e_car.py` (13).

## r23 — Animation sounds (art/sons)
- Florent's files in `art/sons` (WAV). Used: `pedalage-85-rpm-alpha.wav` and `roue-libre-deceleration-alpha.wav` (he does not like the "loop" versions: "nothing but noise"), `oiseaux-ambiance.wav`, `voiture-spider-passage-droite-gauche.wav`.
- New `js/sound.js` (Web Audio): pedaling = loop of 12 crank turns (0.25 → 8.72 s, outside the file's fades), playback rate = cadence/85 bounded 0.7–1.4; freewheel = deceleration file (clicks 40 → 93 ms) played at the position where the file's speed (25 km/h at the start, assumed) equals the real speed, with continuous correction of the playback rate; 6–9.5 s loop if the freewheel lasts; silence below 1.5 km/h; pedaling ≥ 20 rpm (hysteresis down to 8). Leveling: pedaling ×4, freewheel ×1.2 (peak −3 dBFS), birds and car ×1.
- Birds: played at the departure of the drawn flock (4 s then every 28 s of pedaling), final fade at 13 s. Car: the sound (10 s, crossing at 5 s) starts at launch; the car starts off screen on the right to be level with the cyclists at 5 s (approximate synchronization if the speed changes).
- Four independent volume sliders + mute button (remembered). The sound activates at the first gesture (Chrome requirement). The audio loop runs on a 100 ms timer (independent of the display).
- Limit: Chrome refuses to play sound files from `file://` → a small local server is needed (message in the log). Tests: `tests/test_sound.js` (16), `tests/e2e_sound.py` (13).

## r24 — Zwift controls explorer (to test a Zwift Ride)
- Florent will test a Zwift Ride at a friend's (d-pad on the left, 4 colored buttons on the right, "Z" buttons, 2 paddles, steering). The controls would be close to the Click's; unknown protocol → log.
- `code/tools/explorer-zwift.html`: standalone page (a single file, Chrome/Edge) that connects to a Zwift device (filters by name, or all devices), lists services and characteristics (properties, reads), subscribes to all notifications, sends "RideOn" (checkbox), records each message in hexadecimal + best-effort protobuf decoding, offers a guided test (17 steps: d-pad, 4 buttons, Z, paddles, steering, brake, combinations) and free notes, and exports the log (.txt, copy).
- Does nothing but listen (+ RideOn). Test: `tests/e2e_explorer.py` (13, fake device).
- Next: analyze the log, then extend `click.js` (or a dedicated module) to map d-pad/buttons/paddles onto the game actions.

### r25 — first real log (2-button Click, Chrome Android, 29/10)
- The explorer works on an Android phone (Chrome) with the Click: services 0x180f (battery 93 %), zwift/1 (characteristics 2 notify, 3 write, 4 read+indicate, 5 notify, 6 read/write/indicate), 0x180a (firmware 1.1.0, hardware A.0, "Zwift Inc"), 0x1800, 0x1801.
- The Click answers "RideOn" on characteristic 4 with the same text (52 69 64 65 4f 6e): this is the acknowledgement.
- Messages `37 08 a 10 b` confirmed: a = button 1, b = button 2, value 0 = pressed, 1 = rest; a burst of about 10 messages (~100 ms apart) follows each press (rest state repeated); `19 10 xx` = battery every 5 s. Nothing new for the 2-button Click; characteristics 5 and 6 emitted nothing.
- Clipboard copy refused on phone ("Write permission denied"): fallback through `execCommand("copy")`, otherwise a message inviting to download.

## r26 — Toolbar: collapsible settings
- Florent's observation: the controls took so much room that the animation was small, even on a 27".
- The top bar keeps only the essentials: modes, Bluetooth devices, workout (choice, Start, Stop), gear −/+, Brake, Boost, and (arcade mode) cabinet/world/toggle. Everything else is in a "Settings ▾" button (closed by default, state remembered `micro-rider.settings`): workout file and folder, FTP, max HR, ride (.fit/.tcx/copy), surface, cyclists, car, scrolling, sounds.
- Measured gain (1440 × 900 window): animation 762 px tall against 627 px. Provisional solution, before the redesign into resizable zones.
- Tests: `tests/e2e_settings.py` (9); `mock_ble.js` opens the settings by default for the other tests.
- Fixed along the way: the identifier `bCopier` existed twice (copy title + description, and copy log); the "copy log" handler attached to the wrong button and could overwrite the clipboard after "Copy title + description". The log button is now called `bCopierJournal`; the test checks that no identifier is duplicated.

## r27 — Progressive zoom of the workout graph, fullscreen, car sound tied to its movement
- Zoom (Florent's idea): before the start, linear scale (the workout reads "normally"). At the start, the zoom fades in (3 s, smoothstep smoothing): a share of the graph (the "Zoom" setting, presets 1/3 · 1/2 · 70 %, default 50 %) is devoted to the area near the current instant, the rest is compressed. "Drag" slider kept to find the right setting. Linear if the workout lasts ≤ 780 s or if the share is 0. In pause the zoom stays fixed (bug fixed: it drifted).
- `core.js`: `scaleTime(duration, t, {part, anim})`; remembered setting; `mode-stroll.js`: state `st.zoom`, `stateZoom`.
- "Full screen" button in the header (`requestFullscreen` / `fullscreenElement`).
- Car: it only moves when you pedal (freezes in the middle of the screen when stopped) — behavior kept, Florent likes it. The sound is tied to it: it only starts when the car is moving (press on "Car!" when stopped = no immediate sound), pauses (playback rate 0) when it freezes and resumes when pedaling again (`Sounds.pauseCar`, option `onCarPause`).
- Tests: `test_core.js` (65), `e2e_zoom.py` (14), `e2e_sound.py` (14).

## r28 — Battleship ("large screen" cabinet)
- Florent's choices: field **6 columns × 8 rows** (suited to the portrait screen of the large-screen cabinet, ratio ≈ 0.72), four ships of 4, 3, 3 and 2 cells, one shot per turn, random placement of the player's fleet with "shuffle" as long as no shot has been played, "smart but beatable" computer, controls: d-pad = crosshair, A = fire (at start: begin), B = undo the turn (at start: shuffle), Start = new game.
- `js/games/battleship.js`: pure logic. Field size and fleet = constants `COLS`, `ROWS`, `SIZES` (a bigger field only requires changing them: screen and AI adapt; only the screen layout, 520 × 720, would need review). Game = two fleets + list of turns (simple undo and save). AI: checkerboard hunt, then search around unsunk hits, extending the line when two hits are aligned; it does not cheat (it only knows its own shots and the sunk ships).
- `js/games/battleship-screen.js`: 520 × 720 screen, enemy sea 6 × 8 (64 px cells), your fleet small on the right with the computer's shots, remaining enemy ships (red = sunk), latest shots highlighted, impact animation. Game and score saved (`micro-rider.game.battleship`).
- `game-battleship.html`: standalone page ("large" cabinet, screen at 23.9 % / 15.3 %, 52.2 × 48.2 % of the image), `?lang=fr`.
- Tests: `test_battleship.js` (23), `e2e_battleship.py` (18). Remaining: wire the games (Chain Four, battleship) into the arcade mode.

## r29 — The arcade cabinet opens to the left of the animation (games menu, standby, dots)
- Florent's request (prototype to send to a friend): a 🕹️ button at the top left opens / closes the cabinet to the left of the animation; the cabinet offers small/large screen, a return to the games and colored dots to change look; the games menu is on the cabinet screen; after inactivity the cabinet cycles through the concept images ("worlds").
- Layout: `.stage` as a row (cabinet on the left, animation on the right); no more Stroll / Arcade tabs (the stroll is always there). State remembered `micro-rider.cabinet.open`. The Cabinet / World / Controls selectors move into "Settings".
- `js/games/cabinet-games.js`: menu (Chain Four, Battleship, Worlds), game fitted to the cabinet screen (dark bands if the proportions differ), standby after 45 s without action in the menu (adjustable: `micro-rider.cabinet.idle`, seconds; slideshow `micro-rider.cabinet.slide`, 9 s). The first action wakes the cabinet without launching anything. Each game chooses its format: Chain Four = small screen, Battleship = large screen (the toggle follows).
- 6 dots = the 5 existing cabinets + the **handheld console** (new cabinet in `mode-arcade.js`, drawn by `panel.js`: small screen = "classic", large = "large"). Select (click on the console or "↩ Games" button) goes back to the menu.
- Controls: handheld console and 90s (sprites) drive the games — d-pad / joystick = up, down, left, right; orange = A, yellow = B; the other cabinets stay decorative. The cabinet buttons no longer change the gear (keyboard + / − and the Click keep their effect and still light the buttons).
- **Keyboard**: with the cabinet open, the arrows, Enter, Space, X, Z, Backspace and Esc go to the games (Boost = up arrow and Brake = down arrow by default therefore no longer work on the keyboard: bar buttons); with the cabinet closed, nothing changes. A click on a button removes its focus (the keyboard goes back to the arrows).
- Tests: `e2e_cabinet.py` (24); `e2e_controls.py` and `e2e_app.py` adapted.
- Coming: simplified page for an outside tester (GitHub Pages link, access to the diagnostic pages, log copy).

## r30 — Layout, default cabinet, animated controls, game sounds, English interface
- Layout: the 🕹️ button is now at the top left of the **animation screen** (above the WORKOUT block), no longer in the header. The animation screen and the cabinet have the **same height** (`adjustSize()` computes a common height; `--hm` = machine height).
- Default cabinet: **90s** (original); 2nd dot: handheld console (`ORDER_CABINETS` in `mode-arcade.js`).
- Animated controls: every game action (keyboard or click) moves the cabinet joystick and buttons for ~180 ms (`animateAction` in `mode-arcade.js`, called from `app.js`).
- Esc = **back to the games menu** (`Inputs.create(..., {esc:"quit"})`); in the menu it does nothing.
- Mini-game action sounds: synthesized (Web Audio, `sound.js`, "games" bus + **Games** slider), called by the game screens via `opts.sound(name)`: deplacer, valider, commence, poser, toucheFond, tir, eau, touche, coule, gagne, perdu, nul, erreur, annule, melange.
- **Interface entirely in English** (HTML, app, BLE, Click, workouts, ride, canvas, menus, games, log). At that time, the player's internal state codes (`ready`, `running`, `pause`, `finished`) and the code identifiers stayed in French, since they are not interface texts (translated in r34). Decimal comma → point.
- Tests: `e2e_cabinet.py` (32, including sounds and animated joystick), other suites adapted to the English texts.

### r30b — Animation height kept when the cabinet opens
- Before: opening the cabinet shrank the animation (1050 → 800 px) to fit everything in width. Now the height stays maximal and the total width grows by that of the cabinet (`main` without `max-width` when the cabinet is open, class `cabinet-open`). Threshold: below 1400 px of width, the height is computed as if the window were 1400 px (slight horizontal scrolling rather than a tiny animation). Test added in `e2e_cabinet.py` (33).

### r30c — Control sprites also in "large screen" view; `start.html` home page
- 90s cabinet: in "game" view (large screen, e.g. battleship) the halos replaced the sprites, because the sprites only existed for the "menu" view. The panel is the same, shifted by ~278 px (buttons 274 px): the cleaned panel of the menu view is reused by zones (`controls.game` in `mode-arcade.js`), the clickable zones follow the shift.
- `code/start.html` (English): **Launch** button in the center, diagnostic links at the top (Bluetooth, Zwift Click, games alone), collapsible guide under the button, Web Bluetooth check, **Copy report** button (browser + last lines of the log that the application records in `localStorage` "micro-rider.journal"). Test: `e2e_start.py` (7). Publication: enable GitHub Pages on the repository, entry page `…/code/start.html`.

### r30d — Sprites in "game" view: realigned and feathered overlay; Opera accepted
- The overlay of the game view (r30c) placed the menu-view panel with a wrong offset: the old joystick remained visible under the sprite (double ball). The menu / game images are not a simple shift of each other: offsets measured by registration (joystick (−1, +277), buttons (−5, +277)) and overlaid areas limited to the joystick and the buttons, with feathered edges (`patchGame`), the central dial remaining the one of the image. A slight defect remains near the right wing: an `annees-90-jeu` image without controls (same method as `borne-sans-commandes.png`) would give a perfect rendering.
- Web Bluetooth also works in Opera / Opera GX (Florent): texts of `start.html` and of the application updated.

## r31 — Zwift workouts (.zwo) from the GitHub repository bdcheung/zwift_workouts
- Settings: **Zwift workouts (GitHub)** button: one call to the GitHub API (repository tree, branch `master` then `main`) lists all the `.zwo`; they appear in the workout list, group "Zwift workouts (GitHub: …)". Each file is only downloaded (raw.githubusercontent.com) when you choose it (same lazy mechanism as the local folder: `lazy.getFile`).
- The list is remembered (`micro-rider.github`): it comes back on reload without network, and the chosen GitHub workout is downloaded again at startup. Unauthenticated API rate limit (60 calls/h): clear message.
- Reference repository: 39 `.zwo` at the root at the time of writing, names with spaces/parentheses (encoded in the URL). Link to the repository in the guide of `start.html`. Test: `e2e_github.py` (11, mocked API).

### r31b — General volume
- 🔊 slider in the header (to the right of "Settings"): general volume of **all** Micro-Rider sounds (master gain of `sound.js`, `setGeneral`, remembered `micro-rider.volume-general`), to turn the game down and hear a video without touching the computer's volume. Independent of the per-sound volumes (Pedalling, Freewheel, Birds, Car, Games) and of the mute button. Test in `e2e_sound.py` (16).

### r31c — Header 🔊 = mute
- The 🔊 / 🔇 (mute) button leaves the settings and moves into the header, next to the general volume slider: one click cuts / restores all the sound. The slider is greyed out during mute. The per-sound volumes (settings) stay there; later we will specify that they are independent.
- Default cabinet: "menu" view = **Small screen** (label of the toggle button); Chain Four stays in small screen, battleship switches the cabinet to large screen (`view: "game"`).

## r32 — Free ride: sliding graph, fixed marks, zoom frame
- **Stop** only stops the workout: the workout stays selected ("ready" state), the recorded ride (`ride`, .fit/.tcx export) is never touched. The bottom graph goes back to **free ride** as long as the workout is neither running nor paused (no workout loaded, or workout ready). A finished workout ("finished") keeps its graph until it is restarted; no free ride at this stage (open question: allow "Stop" after the end too?).
- **Free ride graph** (`stripFree` in `mode-stroll.js`): sliding window of the last 10 minutes, one measurement per second (`historyFree`, 900 points max, fed in `tick()` whatever the workout); power (yellow, scale 300/600/1000/1500 W depending on the peak), speed (white, 0–60 km/h), cadence (cyan), HR (pink). Fixed marks "−10 min / −5 min / now", grid every 2 min.
- **Workout time marks**: only the current time varies. The others are round, fixed values (start, end, then every 5 min — 1 min for a workout ≤ 6 min, 10 min beyond an hour), whatever the zoom. Before: the bounds of the zoomed area (now −1 min / +10 min) were labeled and their seconds scrolled.
- **Zoomed area**: sharp frame (light rounded line + the word "ZOOM") that appears with the zoom, in addition to the light background.
- Tests: new `e2e_free.py` (12); full regression green.

## r33 — End-of-workout capture + "Free ride" button
- At the end of a workout ("finished" state), the app **automatically takes a capture of the canvas** (animation + graph) about 3.5 s later, when the zoom has returned to the full view. It is kept in memory (lost on page reload) until the next workout; nothing is downloaded without a click: **Download screenshot** button next to the .fit/.tcx exports (PNG named `micro-rider-<workout>-<date>.png`).
- Once the capture is taken, a **↩ Free ride** button appears in the bottom right corner of the animation, above the graph (not in the capture: it is a page button). It puts the workout back to "ready" and returns the graph to free ride, like Stop; the recorded activity is not touched.
- Idea on hold: attach the capture to the Strava activity (automatic upload).
- Tests: `e2e_free.py` goes to 17; full regression green.

## r34 — Everything in English
- Decision (Florent, 2026-11): only the discussions with Claude are in French; code, comments, documents, interface, tests, file names and archive folders are in English, for an international public.
- Scope: comments, strings, identifiers, file names (`core.js` → `core.js`, `parsers.js` → `parsers.js`, `workouts.js` → `workouts.js`, `ride.js` → `ride.js`, …), this document, the tests and their README, the diagnostic pages and the games' in-screen texts. Archive folders `before` → `before`.
- Not renamed: the names of the files in the `art/` folder (images, sounds, sprite sheets), which stay as produced.
- Persistent data (browser storage keys, saved ride, workout JSON keys, setting values) are migrated, so that nothing is lost on update.
- `index.html` (milestone 2) is moved to `code/archive/` as a frozen milestone (its code is not translated).

## r36 — A loaded workout always shows its plan
- Before: the bottom graph showed the free ride graph as long as the workout was neither running nor paused, so a workout that had just been loaded (state "ready") was invisible until Start (r32). Now a loaded workout shows its plan, before Start and after Stop. The free ride graph only appears when no workout is loaded ("No workout").
- **Stop** still keeps the workout selected and the recorded ride untouched, and the free ride history (`historyFree`) keeps being recorded.
- **↩ Free ride** (after the end of a workout) now unloads the workout (selector back to "No workout"), since that is the only way left to get the free ride graph; the capture stays downloadable.
- Same pass: identifiers mistranslated in r34 renamed (`finishedLe` → `finishedAt`, `captureTentee` → `captureTried`, `slopeDuGear` → `slopeOfGear`, zoom `cabinets` → `bounds`, `fit.js` `cabinets` → `clamp`).
- Tests: `e2e_free.py` updated (plan shown when loaded and after Stop; Free ride button unloads).
- **Zoom: one scale** (found with the video window, applies to the page too): the zoomed area (past minute + next 10 minutes) used to give the past minute much more width per second than the next 10 minutes (weights 22 % / 48 %, about 5 times more px/s). A block astride the cursor was then stretched before it and squeezed after it: a 30 s block with 24 s left looked half done. `scaleTime` now gives the same width per second on both sides (`pZoom`, shared in proportion to the durations). The width of the whole zoomed area (`part`) is unchanged. Old `core.js` kept in `code/archive/livraisons/r37/before/js/`. Tests: `test_core.js` (one scale before / after the cursor; 3 s into a 30 s block = 10 % of its width).
- **Heart rate relayed by the trainer** (idea of Florent, 2026-12-02, after a Click disconnection during a burst of gear changes that we could not reproduce; the strap is also visible in Zwift Companion as linked to the Hub): `ble.js` now uses the heart rate field of the trainer's Indoor Bike Data (already decoded by `parseIndoorBike`) when it is present and fresh, which would save one Bluetooth connection. A sensor connected directly keeps priority. The first time it is seen, the log says "Heart rate relayed by the trainer". **To verify with the real Hub**: connect only the trainer (no heart-rate sensor) with the strap on, and look for that line in the log. If it never appears, the Hub does not relay it in this stream and this change is harmless. Test: `tests/e2e_hr_relay.py` (5).
- Click disconnection (20:19, 2026-12-02): after about 50 presses in 25 s the Click dropped, three reconnection attempts failed (`NetworkError`), then a manual "Connect Click" worked at once; battery 93 %; not reproduced with or without the other sensors. Open: the message "press a button to reconnect it" is misleading (nothing listens for it), and the retries only last 9 s. Not changed yet.

## r38 — Video window redrawn for its own use; blinking remaining time
- Why (Florent, 2026-12-02): the window copied the page too closely and wasted room. The aim is to use the room well (spread the content, avoid empty areas), not just to get the largest figures. The bar of values was a long, half-empty strip; the WORKOUT block had empty space on both sides; the mute and zoom buttons took a whole column; the legends took height; the graph did not use all the room left. The window must stay readable for someone riding, whatever the screen and the size of the window.
- **Content of the window** (drawn by `mode-stroll.js` with `renderPart(..., { video: true })`; the page keeps its own layout):
  - WORKOUT block, only when a workout is loaded: status, target and zone on one line ("110 W · Z1"), the remaining time in large below.
  - Live values (new part `values`): power, speed, cadence, heart rate and ERG / gear (`ERG 100%` under ERG, `R 10/24` in simulation), in the colors of the page. They use all the room beside the block: the grid (1 to 5 columns) giving the largest figures there is chosen, then its columns and rows are spread over the whole room instead of being packed on the left. One line of five values is about 22 times wider than tall, so it is only chosen when the room is that wide; a cap "never larger than the remaining time" was tried and dropped (it left most of the room empty).
  - The graph, without its legends ("white: power…", zone squares, free ride legend): it gets their height and takes all the room left. Its side margins are reduced to the room of its scales (workout: 36 units on the left, 64 on the right instead of 66 and 102; free ride: 40 and 98). It has its own scale (`stripScale`): its texts are as large as a graph of 800 × 100 units allows in its room, within 1.5 × their size on the page.
  - 🔊/🔇 and 🔍 stacked on the left of the block (of the values without a workout); smaller in a low window, side by side if very low.
- **Arrangement** (`bestLayout` in `video-pip.js`): "stacked" (buttons, block and values on top, graph below over the whole width), or "row" (everything on one line) for a window at least 5 times wider than tall (a band above or under a video). Two other rules were tried and dropped: "wider than tall = row" (a 2.5 : 1 window got small figures and a squeezed graph) and comparing the sizes of the figures (it gave "row" for a small window of ordinary shape, with tiny figures). In "stacked" the top row takes at most half of the height and the block at most 40 % of the width; without a workout the top row shrinks to its values and the graph gets the rest. These values (5, 50 %, 40 %, 800 × 100) are first settings, to be tuned with use.
- **Remaining time** (page and video window): larger (44 instead of 28 units), and during the last 10 s of each block, while the workout runs (not ready, not paused), it blinks to announce the change of block: during the first half of each second in the color of the zone (white for zones 4 to 6, whose colors are too close to red), during the second half in red. A first version (white, then faded) was replaced at Florent's request.
- **ZOOM label** (page and video window): moved to the right of the zoom frame, since the white cursor runs near its left edge and crossed the word.
- The address line at the top of the window (`localhost:8765`, or the address of the site) cannot be hidden: Chrome shows it on every Picture-in-Picture window. Only the "back to tab" button can be hidden (`disallowReturnToOpener`), not used.
- Old `video-pip.js`, `mode-stroll.js`, `e2e_video_mode.py` and `decisions.md` kept in `code/archive/livraisons/r38/before/`.
- Tests: `tests/e2e_video_mode.py` (40): values with the gear or ERG, no WORKOUT block without a workout, "100 W · Z1" with one, no legends, blinking (zone color then red for zone 1, white then red from zone 4, not earlier in the block, not in pause), arrangement for five window shapes with the buttons in the top left corner, mute, zoom, live curves. Checked in Claude's environment only, where the art folder is missing; to be checked on the Mac.

## r39 — Start / pause and next block in the video window; keyboard shortcuts
- Asked by Florent (2026-12-02): in the video window, under the zoom, a start / pause button and a next-block button; shortcuts for them and for the sound, the zoom and the video window.
- **Next block** (`player.next()` in `core.js`): the rest of the current block is skipped, the clock of the workout does not move. The current block ends now (cut to the time already done; a ramp stops at the power reached), the next one starts at once, the following blocks come earlier and the workout gets shorter by the time skipped; the graph shows the block cut where it was left. Running or paused (a pause stays a pause). From the last block, the workout is finished now, which triggers the usual end (capture). The shortening is only for this run: Stop and Start / Restart give back the whole workout (`player.full`). A first version moved the clock to the start of the next block, which added time instead of cutting the block: replaced at Florent's request. The ride keeps recording normally. Page: `⏭️ Next block` button beside Start / Stop, active only while the workout runs or is paused.
- **Video window**: four buttons on the left, 🔊 🔍 ▶️/⏸️ ⏭️, in one column when the room is at least 100 px high, else in a 2 × 2 grid (the room kept for them grows from 40 to 76 px). ▶️/⏸️ does what the Start button of the page does (start, pause, resume, restart); ▶️ and ⏭️ are greyed without a workout, ⏭️ also when the workout is not running or paused.
- **Shortcuts** (in "Options: keyboard keys", changeable like the others): P start / pause / resume, N next block, M sound on / off, O zoom of the video window (Z is taken by the cabinet games), V open / close the video window. The keys pressed in the video window are passed on to the page, so every shortcut (gears included) also works when that window has the focus. While the video window is open, M acts like its 🔊 button (the mute is temporary, not remembered); otherwise like the 🔊 button of the page. O does nothing when the video window is closed (the page has no zoom switch: its zoom follows Start / Stop). The tooltips of the buttons show their keys.
- To do later (Florent): rework the whole interface of the page; the Next block button is only placed beside Start / Stop for now.
- Old `app.js`, `core.js`, `video-pip.js`, `micro-rider.html`, `test_core.js`, `e2e_video_mode.py` and `decisions.md` kept in `code/archive/livraisons/r39/before/`.
- Tests: `test_core.js` (next block: nothing before Start, clock unchanged, block cut and next one started, workout shorter, loaded workout left whole, block removed when cut at its very start, ramp stopped at the power reached and pause kept, last block ends the workout now, nothing once finished, Restart and Stop give back the whole workout); `e2e_video_mode.py` (54: buttons of the window, of the page, keys P, N, M, O, V on the page and P, N typed in the video window, last block). Other e2e tests give the same results as before (checked in Claude's environment, where the art folder is missing); to be checked on the Mac.

## r40 — Separate power meter (pedals, crank)
- Request: use a power meter independent of the trainer (Florent's Favero Assioma pedals), judged more precise than the trainer's own measurement, the same way a separate cadence sensor already replaces the trainer cadence.
- One Bluetooth slot, not two: the "Connect cadence" button becomes **"Connect power/cadence"**. The goal is to avoid one more simultaneous connection (trainer, heart rate, Click and cadence are already four; the computer and the devices both have limits). Pedals provide power and cadence on one connection, so nothing is lost; the only combination no longer possible is a power meter plus a separate cadence sensor at the same time.
- The picker accepts devices announcing the Cycling Speed and Cadence service (0x1816) **or** the Cycling Power service (0x1818, measurement 0x2A63). Note: the Zwift Hub also announces 0x1818 and may appear in that list; it should not be picked there.
- What the sensor provides is known once connected (`BLE.CAD.hasPower`, `hasCadence`, written to the log):
  - Cycling Speed and Cadence only: cadence, as before (a wheel-speed-only sensor is still refused).
  - Cycling Power: power, and the cadence when the packets carry crank data (flag 0x20, detected on the first packet that has it). If the device also has the Speed and Cadence service with crank data, that service gives the cadence. A power meter with a speed-only Speed and Cadence service is used for its power only.
- Priority, value by value: what the sensor provides replaces the trainer's value; the rest stays the trainer's (a power meter without crank data keeps the trainer cadence).
- Power smoothing (`smoothedPower` in `parsers.js`): mean of the packets of the last 3 s, so pedal sensors (more nervous than the trainer's value) do not make the numbers jump. Reactivity is not critical here. The trainer's own power is **not** smoothed (unchanged). Constants `POWER_WINDOW` (3 s) and `POWER_SILENCE` (4 s).
- Sensor still connected but silent for 4 s: power 0 (and cadence 0 after 2.5 s), like the trainer; the trainer's values are **not** used in that case, otherwise the numbers would jump between two sources. Sensor **disconnected**: the trainer's power and cadence resume at once (a line in the log).
- The simulation sliders and "follow the target" are greyed out for what the sensor provides. Without a trainer, the pedals alone drive the animation.
- ERG mode: the trainer controls its resistance from **its own** measurement, not from the pedals'. If the pedals read 5 % higher than the trainer, the rider ends up 5 % below the target power. This is how every trainer app works; a correction setting (percentage) is possible later, not done.
- Naming: internally the object is still `BLE.CAD` and the page role `cad` (ids `bCad`, `mCadence`, `oCadence`), kept to avoid touching the stored memory and the tests for a name; the visible texts say "Power/cadence". `ROLE_NAMES` in `app.js` holds the names shown in messages.
- Tests: `tests/test_power.js` (Cycling Power decoding with balance, torque, wheel and crank offsets, then smoothing: 13 checks); `tests/e2e_power.py` (24 checks: connection, picker filters, priority, cadence from the crank data, smoothing, silence, disconnection, power meter without cadence, cadence sensor alone, wheel sensor refused, pedals without trainer); `mock_ble.js` gets a power meter ("Assioma DUO", `__next='pedals'`, characteristic `__m.pm`). Existing tests unchanged (cadence 16/16, heart rate relay 5/5).
- **Not tested with real pedals** (no hardware here): to check on the bike (power and cadence values, behaviour when stopping pedalling, the log lines "This sensor provides: …").
- Previous versions of the changed files: `archive/livraisons/r40/before/`.
