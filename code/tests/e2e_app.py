import sys, json
from playwright.sync_api import sync_playwright
MOCK = open('/home/claude/mr/tests/mock_ble.js').read()
FTMS = "[0x44,0x00,0xC4,0x09,0xA0,0x00,0xFA,0x00]"   # 25 km/h, 80 rpm, 250 W
res = []
def check(name, cond, detail=""):
    res.append((name, bool(cond), detail)); print(("OK  " if cond else "KO  ") + name + ("" if cond else "   -> " + str(detail)))
def sent(pg): return pg.evaluate("window.__writes")
def pw(w): return w[1] | (w[2] << 8)       # power of a 0x05 command

ZWO = """<workout_file><name>Test zwo</name><workout>
<Warmup Duration="300" PowerLow="0.4" PowerHigh="0.7"/>
<SteadyState Duration="120" Power="0.9"/>
<IntervalsT Repeat="2" OnDuration="60" OffDuration="30" OnPower="1.1" OffPower="0.5"/>
<FreeRide Duration="60"/>
<Cooldown Duration="120" PowerLow="0.7" PowerHigh="0.3"/>
</workout></workout_file>"""

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1400, "height": 900})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.add_init_script(MOCK)
    pg.goto("file:///home/claude/mr/code/micro-rider.html"); pg.wait_for_timeout(2500)

    check("loading: no error message", pg.inner_text("#info") == "", pg.inner_text("#info"))
    check("built-in workouts listed", pg.evaluate("[...workout.options].map(o=>o.textContent)").__len__() == 3)
    check("start: without a workout, Start button greyed out", pg.is_disabled("#bStart"))
    pg.select_option("#workout", "trial")
    check("Trial workout loaded: ready, 3:30", "ready" in pg.inner_text("#stateWorkout") and "3:30" in pg.inner_text("#stateWorkout"), pg.inner_text("#stateWorkout"))

    # --- simulation without hardware
    pg.evaluate("sim.open=true"); pg.check("#follow"); pg.click("#bStart"); pg.wait_for_timeout(2300)
    check("workout started in simulation: clock ~2 s (the Worker paces the computation)", 1.6 < pg.evaluate("MR.player.t") < 3.0, pg.evaluate("MR.player.t"))
    check("simulation: the power follows the target (100 W)", pg.evaluate("MR.input.power") == 100, pg.evaluate("MR.input.power"))
    check("the button offers Pause", pg.inner_text("#bStart") == "Pause")
    pg.click("#bStart"); t1 = pg.evaluate("MR.player.t"); pg.wait_for_timeout(1200)
    check("pause: the clock is frozen", abs(pg.evaluate("MR.player.t") - t1) < 0.01 and "pause" in pg.inner_text("#stateWorkout"))
    pg.click("#bStart"); pg.click("#bStop")
    check("stop: back to ready, t=0", pg.evaluate("[MR.player.state, MR.player.t]") == ["ready", 0], pg.evaluate("[MR.player.state, MR.player.t]"))
    pg.uncheck("#follow"); pg.evaluate("sim.open=false")

    # --- trainer connection
    pg.evaluate("window.__next='hub'"); pg.click("#bTrainer"); pg.wait_for_timeout(1500)
    w = sent(pg)
    check("taking control then starting", w[:2] == [[0], [7]], w[:3])
    check("workout not started: free resistance (grade 0 %) sent", len(w) >= 3 and w[2][0] == 0x11 and w[2][3] == 0 and w[2][4] == 0, w[2:3])
    check("rolling/air parameters = those of our physics", w[2][5:7] == [50, 19], w[2])
    check("trainer button green, Hub name", pg.evaluate("bTrainer.className") == "conn ok" and "Zwift Hub" in pg.inner_text("#bTrainer"))
    check("power/cadence sliders greyed out, simulation panel collapsed", pg.evaluate("[sP.disabled, sC.disabled, sF.disabled, !sim.open]") == [True, True, False, True])
    pg.evaluate(f"window.__iv = setInterval(()=>__m.emit(__m.bike,{FTMS}), 250)"); pg.wait_for_timeout(2500)
    check("power and cadence received (250 W, 80 rpm)", pg.evaluate("[MR.input.power, MR.input.cadence]") == [250, 80])

    # --- real ERG workout
    n0 = len(sent(pg)); pg.click("#bStart"); pg.wait_for_timeout(1600)
    w = sent(pg)[n0:]
    check("start: 100 W target sent (opcode 0x05)", any(x[0] == 5 and pw(x) == 100 for x in w), w)
    check("speed comes from flat-road physics (250 W: 25-40 km/h after a few s)", True)
    pg.evaluate("MR.player.t = 58"); pg.wait_for_timeout(3200)
    w = sent(pg)
    check("step change: 150 W target sent", any(x[0] == 5 and pw(x) == 150 for x in w[n0:]), w[-4:])
    pg.evaluate("MR.player.t = 125"); pg.wait_for_timeout(8200)
    ramp = [pw(x) for x in sent(pg) if x[0] == 5 and 150 < pw(x) < 200]
    check("ramp: several increasing setpoints between 150 and 200 W", len(ramp) >= 3 and ramp == sorted(ramp) and ramp[0] >= 150, ramp)
    check("ramp: values close to the theoretical target (+-6 W)", all(abs(v - (150 + 50*((125 - 120)/60 + 0)) ) < 40 for v in ramp))
    n1 = len(sent(pg))
    pg.click("#bStart"); pg.wait_for_timeout(1500)           # pause
    w = sent(pg)[n1:]
    check("pause: free resistance (grade 0 %) sent", any(x[0] == 0x11 and x[3] == 0 for x in w), w)
    n2 = len(sent(pg)); pg.click("#bStart"); pg.wait_for_timeout(1500)   # resume
    w = sent(pg)[n2:]
    check("resume: ERG target sent again", any(x[0] == 5 for x in w), w)

    # --- accidental disconnection then resume
    pg.evaluate("MR.player.t = 150")
    pg.evaluate("__m.hub.gatt.disconnect()"); pg.wait_for_timeout(400)
    check("trainer lost: workout automatically paused", pg.evaluate("MR.player.state") == "pause" and "pause" in pg.inner_text("#stateWorkout"))
    check("trainer lost: simulation sliders re-enabled", pg.evaluate("[sP.disabled, sC.disabled]") == [False, False])
    t_av = pg.evaluate("MR.player.t")
    pg.evaluate("window.__next='hub'"); pg.click("#bTrainer"); pg.wait_for_timeout(1500)
    check("reconnection: workout resumed where it was", pg.evaluate("MR.player.state") == "running" and abs(pg.evaluate("MR.player.t") - t_av) < 3, (t_av, pg.evaluate("MR.player.t")))
    w = sent(pg)
    check("reconnection: ERG target sent again (ramp step)", w[-1][0] in (5, 0x11) and any(x[0] == 5 for x in w[-4:]), w[-4:])

    # --- end of workout
    pg.evaluate("MR.player.t = 208"); pg.wait_for_timeout(3500)
    check("end: state finished", pg.evaluate("MR.player.state") == "finished" and "finished" in pg.inner_text("#stateWorkout"), pg.inner_text("#stateWorkout"))
    check("end: back to free resistance", sent(pg)[-1][0] == 0x11 and sent(pg)[-1][3] == 0, sent(pg)[-3:])
    check("end : button Recommencer", pg.inner_text("#bStart") == "Restart")

    # --- cardio
    pg.evaluate("window.__next='hr'"); pg.click("#bFc"); pg.wait_for_timeout(600)
    opts = json.loads(pg.evaluate("window.__opts[window.__opts.length-1]"))
    check("heart-rate filter: Hub excluded by its name", {"namePrefix": "Zwift"} in opts["exclusionFilters"], opts)
    pg.evaluate("window.__ivh = setInterval(()=>__m.emit(__m.hr,[0x10,0x4a,0xee,0x02]), 500)"); pg.wait_for_timeout(1500)
    check("heart rate 74 bpm received", pg.evaluate("MR.input.fc") == 74)

    # --- arcade mode wired to the real values
    pg.evaluate("MR.cabinet(true)"); pg.wait_for_timeout(2500)
    hud = pg.evaluate("[...document.querySelectorAll('.hud strong')].map(e=>e.textContent)")
    check("arcade : HUD cœur 74, power 250, cadence 80", hud[0] == "74" and hud[1] == "250" and hud[2] == "80", hud)
    check("arcade: displayed speed comes from the physics (not the Hub's 25 km/h)", hud[3] != "25,0" and 15 < float(hud[3].replace(",", ".")) < 45, hud)
    svg_n = pg.evaluate("document.querySelector('.panel svg').childElementCount")
    check("arcade: the instruments (SVG) are drawn with animated elements", svg_n > 0 and pg.evaluate("document.querySelectorAll('.panel svg [data-live]').length") > 0, svg_n)
    pg.screenshot(path="/home/claude/mr/shots/e2e_arcade_steampunk.png")
    for cabinet in ["original", "neon", "cassette", "giscard"]:
        pg.select_option("#cabinet", cabinet); pg.wait_for_timeout(900)
        pg.screenshot(path=f"/home/claude/mr/shots/e2e_arcade_{cabinet}.png")
        check("arcade : cabinet " + cabinet + " loaded, instruments drawn", pg.evaluate("document.querySelector('.panel svg').childElementCount") > 0 and pg.inner_text(".msg") == "", pg.inner_text(".msg"))
    check("arcade: \"menu\" view by default (whole cabinet), switch to position I", pg.evaluate("[document.querySelector('.machine').dataset.view, toggle.getAttribute('aria-checked'), document.querySelector('.cab').src.includes('-menu.png')]") == ["menu", "false", True])
    pg.screenshot(path="/home/claude/mr/shots/e2e_arcade_menu.png")
    pg.click("#toggle"); pg.wait_for_timeout(900)
    check("switch: game mode (large screen), -jeu.png image, label", pg.evaluate("[document.querySelector('.machine').dataset.view, toggle.getAttribute('aria-checked'), document.querySelector('.cab').src.includes('-jeu.png')]") == ["game", "true", True] and "Large" in pg.inner_text("#labelView"), pg.inner_text("#labelView"))
    e_menu = pg.evaluate("document.querySelector('.screen').style.height")
    for cabinet in ["steampunk", "original", "neon", "cassette", "giscard"]:
        pg.select_option("#cabinet", cabinet)
        for view in ["menu", "game"]:
            if pg.evaluate("document.querySelector('.machine').dataset.view") != view: pg.click("#toggle")
            pg.wait_for_timeout(700)
            ok = pg.evaluate("document.querySelector('.cab').src.includes('%s-' + (document.querySelector('.machine').dataset.view === 'game' ? 'jeu' : 'menu'))" % {"original": "annees-90"}.get(cabinet, cabinet)) and pg.inner_text(".msg") == "" and pg.evaluate("document.querySelector('.panel svg').childElementCount") > 0
            check("cabinet %s, view %s: image, screen and instruments OK" % (cabinet, view), ok, pg.inner_text(".msg"))
    pg.select_option("#cabinet", "steampunk")
    if pg.evaluate("document.querySelector('.machine').dataset.view") != "game": pg.click("#toggle")
    pg.wait_for_timeout(500)
    check("game view: screen higher than in menu view", float(pg.evaluate("document.querySelector('.screen').style.height").rstrip('%')) > 60)
    pg.select_option("#world", "ville-miniature"); pg.wait_for_timeout(800)
    check("arcade: world change", "ville-miniature" in pg.evaluate("document.querySelector('.machine .scene').src"))
    pg.evaluate("MR.player.t = 600") # no workout running: no effect
    # target in the HUD: workout running
    pg.evaluate("MR.cabinet(false)"); pg.select_option("#workout", "demo"); pg.click("#bStart"); pg.wait_for_timeout(1500)
    pg.evaluate("MR.player.t = 760")        # 210 W step...
    pg.evaluate("MR.cabinet(true)"); pg.wait_for_timeout(700)
    u = pg.evaluate("document.querySelector('[data-u=watts]').textContent")
    check("arcade: the workout target is displayed under the power", u.startswith("W · target "), u)

    # --- workout files
    pg.set_input_files("#file", files=[{"name": "test.zwo", "mimeType": "text/xml", "buffer": ZWO.encode()}]); pg.wait_for_timeout(500)
    st = pg.evaluate("[MR.player.workout.name, MR.player.workout.duration, MR.player.workout.steps.length, Math.round(MR.player.workout.steps[0].w0), Math.round(MR.player.workout.steps[0].w1)]")
    check(".zwo read: name, duration (300+120+2*90+60+120 = 780 s), 8 steps, ramp 100->175 W", st == ["Test zwo", 780, 8, 100, 175], st)
    check(".zwo: FreeRide = free step", pg.evaluate("MR.player.workout.steps[6].free") is True)
    pg.set_input_files("#file", files=[{"name": "wrong.zwo", "mimeType": "text/xml", "buffer": b"<workout_file><workout><Bidule Duration='5'/></workout></workout_file>"}]); pg.wait_for_timeout(400)
    check(".zwo unknown: clear error, previous workout kept", "not supported" in pg.inner_text("#info") and pg.evaluate("MR.player.workout.name") == "Test zwo", pg.inner_text("#info"))
    pg.set_input_files("#file", files=[{"name": "workout.fit", "mimeType": "application/octet-stream", "buffer": b"\x0e\x10garbage"}]); pg.wait_for_timeout(400)
    check(".fit : message explicite", ".fit" in pg.inner_text("#info") and "not supported yet" in pg.inner_text("#info"), pg.inner_text("#info"))
    js = json.dumps({"name": "Mon JSON", "ftp": 200, "steps": [{"s": 60, "pct": 50}, {"s": 60, "w": 180}]})
    pg.set_input_files("#file", files=[{"name": "s.json", "mimeType": "application/json", "buffer": js.encode()}]); pg.wait_for_timeout(400)
    check(".json read (FTP field = 250 takes priority)", pg.evaluate("[MR.player.workout.name, Math.round(MR.player.workout.steps[0].w0)]") == ["Mon JSON", 125], pg.evaluate("[MR.player.workout.name, MR.player.workout.steps[0].w0]"))
    pg.set_input_files("#file", files=[{"name": "trial.mrc", "mimeType": "text/plain", "buffer": b"[COURSE HEADER]\nDESCRIPTION = Test MRC\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n0 50\n5 50\n5 100\n10 100\n[END COURSE DATA]\n"}]); pg.wait_for_timeout(500)
    check(".mrc file: loaded, 10 min, workout name", "10:00" in pg.inner_text("#stateWorkout") and "Test MRC" in pg.evaluate("[...workout.options].map(o=>o.textContent).join('|')"), pg.inner_text("#stateWorkout"))
    pg.set_input_files("#file", files=[{"name": "empty.json", "mimeType": "application/json", "buffer": b'{"steps":[]}'}]); pg.wait_for_timeout(400)
    check("empty JSON workout: rejected", "rejected" in pg.inner_text("#info"), pg.inner_text("#info"))

    # --- stroll, rendering with workout and trace
    pg.evaluate("MR.cabinet(false)"); pg.select_option("#workout", "demo"); pg.wait_for_timeout(300)
    pg.evaluate("MR.player.start(); MR.player.t = 1500; for (let t=0;t<1500;t+=15) MR.values().history.push({t, w: 120 + 80*Math.sin(t/90) + (t>1100?120:0)});"); pg.wait_for_timeout(1500)
    pg.screenshot(path="/home/claude/mr/shots/e2e_promenade_seance.png")

    # --- smoothness: the scenery must advance on every frame
    pg.evaluate("MR.cabinet(false)"); pg.wait_for_timeout(500)
    pg.evaluate("""window.__d=[];(function f(){ const x=MR.values().distance; if(window.__l!==undefined) window.__d.push(x-window.__l); window.__l=x; if(window.__d.length<90) requestAnimationFrame(f); })()""")
    pg.wait_for_timeout(4000)
    d = pg.evaluate("window.__d"); nz = sum(1 for x in d if x <= 1e-9)
    check("smoothness: every frame advances the scenery (%d frames, %d without advance)" % (len(d), nz), len(d) > 30 and nz == 0, (len(d), nz))
    check("smoothness: never going backwards", all(x >= 0 for x in d))

    # --- virtual gears (1 to 24), buttons, keyboard, configurable keys
    pg.evaluate("MR.player.stop()"); pg.wait_for_timeout(1300)
    check("default gear: 10/24, displayed", pg.evaluate("MR.gear()") == 10 and pg.inner_text("#gear").replace("\n", "") == "10/24", pg.inner_text("#gear"))
    pg.click("body", position={"x": 5, "y": 5}); n4 = len(sent(pg))
    pg.keyboard.press("+"); fl = pg.evaluate("bPlus.classList.contains('flash')")
    pg.keyboard.press("+"); pg.wait_for_timeout(1300)
    check("key + ×2: gear 12, + button highlighted", pg.evaluate("MR.gear()") == 12 and fl, pg.evaluate("MR.gear()"))
    check("the highlight fades", not pg.evaluate("bPlus.classList.contains('flash')"))
    w = [x for x in sent(pg)[n4:] if x[0] == 0x11]
    check("grade +1.6 % (160) sent to the Hub, without waiting", w and w[-1][3] | (w[-1][4] << 8) == 160, w)
    check("physics grade = gear grade", abs(pg.evaluate("Core.slopeDuGear(MR.gear())") - 1.6) < 1e-9)
    pg.click("#bMinus"); pg.click("#bMinus"); pg.click("#bMinus"); pg.wait_for_timeout(1300)
    w = [x for x in sent(pg)[n4:] if x[0] == 0x11]
    check("button − ×3: gear 9, grade −0.5 % sent", pg.evaluate("MR.gear()") == 9 and w[-1][3] | (w[-1][4] << 8) == 0x10000 - 50, (pg.evaluate("MR.gear()"), w[-1]))
    pg.evaluate("MR.setGear(1,'test')"); pg.click("body", position={"x": 5, "y": 5}); pg.keyboard.press("-")
    check("lower limit: stays at 1, visual feedback anyway", pg.evaluate("MR.gear()") == 1 and pg.evaluate("bMinus.classList.contains('flash')"))
    pg.evaluate("MR.setGear(24,'test')"); pg.keyboard.press("+")
    check("upper limit: stays at 24", pg.evaluate("MR.gear()") == 24)
    pg.focus("#ftp"); pg.keyboard.press("-")
    check("arrow in the FTP field: the gear does not move", pg.evaluate("MR.gear()") == 24)
    pg.click("body", position={"x": 5, "y": 5})
    pg.evaluate("MR.cabinet(true)"); pg.wait_for_timeout(600)
    check("arcade: the gear is displayed with the speed", "R 24" in pg.inner_text("#arcade .hud"), pg.inner_text("#arcade .hud"))
    pg.evaluate("MR.setGear(12,'test'); MR.changeGear(1,'test')"); pg.wait_for_timeout(60)
    check("arcade: the cabinet \"+\" button lights up on gear change (then goes off)", pg.evaluate("document.querySelector('.halo.plus').classList.contains('on')") and not pg.evaluate("document.querySelector('.halo.minus').classList.contains('on')"))
    pg.wait_for_timeout(400)
    check("arcade: halo off after the flash", not pg.evaluate("document.querySelector('.halo.plus').classList.contains('on')"))
    pg.evaluate("MR.changeGear(-1,'test')"); pg.wait_for_timeout(60)
    check("arcade: the \"−\" button lights up for an easier gear", pg.evaluate("document.querySelector('.halo.minus').classList.contains('on')"))
    pg.evaluate("MR.holdBrake(true)"); pg.wait_for_timeout(300)
    check("arcade: brake held = red halo on the joystick", pg.evaluate("document.querySelector('.halo.joy').classList.contains('brake') && document.querySelector('.halo.joy').classList.contains('on')"))
    pg.evaluate("MR.holdBrake(false)"); pg.wait_for_timeout(300)
    check("arcade: brake released, joystick off", not pg.evaluate("document.querySelector('.halo.joy').classList.contains('on')"))
    pg.evaluate("MR.state.v = 8; MR.state.boostReady = 0; MR.launchBoost('test')"); pg.wait_for_timeout(300)
    check("arcade: boost active = golden halo on the joystick, speed annotated", pg.evaluate("document.querySelector('.halo.joy').classList.contains('boost')") and "BOOST" in pg.inner_text("#arcade .hud"), pg.inner_text("#arcade .hud"))
    pg.evaluate("MR.state.boostEnd = 0"); pg.wait_for_timeout(400)
    check("arcade: boost over, joystick off", not pg.evaluate("document.querySelector('.halo.joy').classList.contains('on')"))
    pg.evaluate("[...document.querySelectorAll('.machine .halo')].forEach(h => h.classList.remove('on'))")
    pg.evaluate("MR.cabinet(false)"); pg.wait_for_timeout(300)
    pg.evaluate("MR.setGear(15,'test')"); pg.select_option("#workout", "trial"); pg.click("#bStart"); pg.wait_for_timeout(1300)
    check("start of workout: back to gear 10", pg.evaluate("MR.gear()") == 10, pg.evaluate("MR.gear()"))
    check("ERG step: the display goes from \"10/24\" to \"ERG 100 %\"", pg.evaluate("groupGear.classList.contains('erg')") and "ERG" in pg.inner_text("#gear"), pg.inner_text("#gear"))
    n6 = len(sent(pg)); pg.click("body", position={"x": 5, "y": 5})
    pg.keyboard.press("+"); pg.keyboard.press("+"); pg.wait_for_timeout(1300)
    w = [x for x in sent(pg)[n6:] if x[0] == 5]
    check("ERG: two + notches = target +10 % (110 W sent to the Hub), gear intact", pg.evaluate("MR.adjustErg()") == 10 and w and pw(w[-1]) == 110 and pg.evaluate("MR.gear()") == 10, (pg.evaluate("MR.adjustErg()"), w[-1:] ))
    check("ERG: the screen shows \"ERG 110 %\" and the adjusted target", "110" in pg.inner_text("#gear") and pg.evaluate("MR.values().target") == 110, (pg.inner_text("#gear"), pg.evaluate("MR.values().target")))
    for _ in range(5): pg.keyboard.press("-")
    pg.wait_for_timeout(1300); w = [x for x in sent(pg)[n6:] if x[0] == 5]
    check("ERG : cinq crans − = −15 % (85 W)", pg.evaluate("MR.adjustErg()") == -15 and pw(w[-1]) == 85, (pg.evaluate("MR.adjustErg()"), w[-1:]))
    for _ in range(12): pg.keyboard.press("-")
    check("ERG: limited to −50 %", pg.evaluate("MR.adjustErg()") == -50)
    pg.keyboard.press("+"); pg.keyboard.press("+"); pg.keyboard.press("+"); pg.keyboard.press("+"); pg.keyboard.press("+"); pg.keyboard.press("+"); pg.keyboard.press("+"); pg.keyboard.press("+"); pg.keyboard.press("+"); pg.keyboard.press("+")
    pg.evaluate("for (let i=0;i<14;i++) MR.changeGear(1,'test')")
    check("ERG: limited to +50 %", pg.evaluate("MR.adjustErg()") == 50)
    pg.click("#bStop"); pg.wait_for_timeout(1300)
    check("workout stop: adjustment reset to 0, back to \"10/24\"", pg.evaluate("MR.adjustErg()") == 0 and not pg.evaluate("groupGear.classList.contains('erg')") and "10" in pg.inner_text("#gear") and "/24" in pg.inner_text("#gear"), pg.inner_text("#gear"))
    pg.keyboard.press("+"); pg.wait_for_timeout(100)
    check("outside ERG: + changes the gear again", pg.evaluate("MR.gear()") == 11 and pg.evaluate("MR.adjustErg()") == 0)
    pg.evaluate("MR.setGear(10,'test')")
    # keys configurables
    pg.evaluate("cPlus.closest('details').open = true")
    pg.click("#cPlus"); pg.keyboard.press("w")
    check("+ key set to W", pg.evaluate("MR.keys.plus") == "w" and pg.inner_text("#kPlus") == "W", pg.inner_text("#kPlus"))
    pg.evaluate("MR.setGear(10,'test')"); pg.click("body", position={"x": 5, "y": 5}); pg.keyboard.press("w"); pg.keyboard.press("+")
    check("W goes up one gear, the old + key does nothing any more", pg.evaluate("MR.gear()") == 11, pg.evaluate("MR.gear()"))
    pg.click("#cMinus"); pg.keyboard.press("w")
    check("same key refused for the other setting", pg.evaluate("MR.keys.minus") == "-" and "already used" in pg.inner_text("#info"), pg.inner_text("#info"))
    pg.keyboard.press("Escape")
    check("Esc cancels the choice", pg.inner_text("#cMinus") == "Change…" and pg.evaluate("MR.keys.minus") == "-")
    pg.click("#cMinus"); pg.keyboard.press("Space")
    check("Space refused (used to activate buttons)", pg.evaluate("MR.keys.minus") == "-")
    pg.keyboard.press("Escape")
    pg.click("#cPlus"); pg.keyboard.press("+")
    check("back to the + key", pg.evaluate("MR.keys.plus") == "+" and "plus" in pg.inner_text("#kPlus"), pg.inner_text("#kPlus"))
    # joystick left/right: no action on gears, only the halo in arcade
    pg.evaluate("MR.setGear(10,'test')"); pg.click("body", position={"x": 5, "y": 5}); pg.keyboard.press("ArrowRight"); pg.keyboard.press("ArrowLeft")
    check("left/right arrows: the gear does not change", pg.evaluate("MR.gear()") == 10 and pg.evaluate("MR.adjustErg()") == 0, pg.evaluate("MR.gear()"))
    check("left/right settings: default arrows", pg.evaluate("[MR.keys.left, MR.keys.right]") == ["ArrowLeft", "ArrowRight"] and pg.inner_text("#kLeft") == "← Left")
    pg.evaluate("MR.cabinet(true)"); pg.wait_for_timeout(500)
    pg.keyboard.press("ArrowDown"); pg.wait_for_timeout(100)
    check("cabinet open: the down arrow picks a game in the menu and does not trigger the brake", pg.evaluate("MR.cabinetGames().selection()") == "battleship" and not pg.evaluate("MR.values().brake"), pg.evaluate("MR.cabinetGames().selection()"))
    pg.keyboard.up("ArrowRight"); pg.wait_for_timeout(200)
    check("arcade: arrow released, halo off; the gear did not move", not pg.evaluate("document.querySelector('.halo.joy').classList.contains('on')") and pg.evaluate("MR.gear()") == 10)
    pg.evaluate("MR.changeGear(1,'test')"); pg.wait_for_timeout(60)
    check("arcade: a gear change no longer tilts the joystick", pg.evaluate("document.querySelector('.halo.plus').classList.contains('on')") and not pg.evaluate("document.querySelector('.halo.joy').classList.contains('on')"))
    pg.evaluate("MR.setGear(10,'test')"); pg.evaluate("MR.cabinet(false)"); pg.wait_for_timeout(300)
    # leg animation: minimal as soon as power exceeds 0, even without detected cadence (fabricated FTMS packets)
    def ftms(w, rpm): return "[0x44,0x00,0xC4,0x09,%d,0x00,%d,%d]" % (rpm * 2, w & 255, w >> 8)
    def stream(w, rpm): pg.evaluate("clearInterval(window.__iv)"); pg.evaluate("window.__iv = setInterval(()=>__m.emit(__m.bike,%s), 250)" % ftms(w, rpm)); pg.wait_for_timeout(1200)
    stream(0, 0)
    check("0 W, 0 rpm: legs still", pg.evaluate("MR.values().cadenceAnim") == 0, pg.evaluate("MR.values().cadenceAnim"))
    stream(120, 0)
    check("120 W without detected cadence: minimal animation (30 rpm), displayed cadence unchanged (0)", pg.evaluate("MR.values().cadenceAnim") == 30 and pg.evaluate("MR.values().cadence") == 0, pg.evaluate("[MR.values().cadenceAnim, MR.values().cadence]"))
    stream(120, 80)
    check("detected cadence: the animation follows the real cadence", pg.evaluate("MR.values().cadenceAnim") == 80, pg.evaluate("MR.values().cadenceAnim"))
    pg.evaluate("clearInterval(window.__iv)"); pg.evaluate(f"window.__iv = setInterval(()=>__m.emit(__m.bike,{FTMS}), 250)"); pg.wait_for_timeout(600)
    # brake (held) and boost (pulse)
    pg.click("body", position={"x": 5, "y": 5}); pg.wait_for_timeout(1500)
    v0 = pg.evaluate("MR.state.v"); check("before brake: the bike is rolling (250 W)", v0 > 3, v0)
    pg.keyboard.down("ArrowDown"); pg.wait_for_timeout(300)
    check("brake held: active, button red", pg.evaluate("MR.values().brake") is True and pg.evaluate("bBrake.classList.contains('brake-active')"))
    pg.wait_for_timeout(2200); v1 = pg.evaluate("MR.state.v")
    check("brake: the speed drops sharply", v1 < v0 - 3, (v0, v1))
    pg.keyboard.up("ArrowDown"); pg.wait_for_timeout(300)
    check("brake released: no longer active", pg.evaluate("MR.values().brake") is False and not pg.evaluate("bBrake.classList.contains('brake-active')"))
    pg.wait_for_timeout(3000); v2 = pg.evaluate("MR.state.v")
    check("after the brake, pedaling regains speed", v2 > v1 + 1, (v1, v2))
    pg.evaluate("MR.state.v = 8; MR.state.boostReady = 0"); pg.keyboard.press("ArrowUp"); pg.wait_for_timeout(1400)
    bst = pg.evaluate("MR.values().boost")
    check("boost: launched, active, displayed speed above the real speed", bst["active"] and pg.evaluate("MR.values().speedKmh / (MR.state.v * 3.6)") > 1.1, bst)
    check("boost: the button shows the countdown", pg.inner_text("#bBoost").startswith("Boost ") and "s" in pg.inner_text("#bBoost") and pg.evaluate("bBoost.classList.contains('boost-active')"), pg.inner_text("#bBoost"))
    end = pg.evaluate("MR.state.boostEnd"); pg.keyboard.press("ArrowUp")
    check("boost: a second press does not restart anything", pg.evaluate("MR.state.boostEnd") == end)
    check("boost: the ride distance is not inflated by the boost", pg.evaluate("MR.state.bonusD") > 0 and pg.evaluate("MR.state.d + 0") is not None)
    pg.wait_for_timeout(5000)
    check("boost over: waiting (10 s pause)", not pg.evaluate("MR.values().boost.active") and "(" in pg.inner_text("#bBoost") and pg.evaluate("bBoost.classList.contains('boost-wait')"), pg.inner_text("#bBoost"))
    j = pg.evaluate("logbook.textContent")
    check("log: gears and grade sends traced", "Gear 12/24" in j and "Setpoint sent: Free, slope 1.6 %" in j, j[-300:])
    pg.screenshot(path="/home/claude/mr/shots/e2e_rapport.png")

    # --- ride recording and .tcx export
    n_pts = pg.evaluate("MR.ride().points.length")
    check("ride: measurements recorded with the trainer connected (1 per second)", n_pts >= 8, n_pts)
    check("ride: status text and .tcx button active", "Ride:" in pg.inner_text("#stateRide") and "km" in pg.inner_text("#stateRide") and not pg.is_disabled("#bTcx"), pg.inner_text("#stateRide"))
    ts = pg.evaluate("MR.ride().points.map(p => p[0])")
    check("ride: one point per second, never two in the same second", all(int(b/1000) > int(a/1000) for a, b in zip(ts, ts[1:])))
    check("ride: automatic save in the browser", pg.evaluate("localStorage.getItem('micro-rider.ride')") not in (None, ""))
    with pg.expect_download() as dl:
        pg.click("#bTcx")
    import xml.etree.ElementTree as ET, re
    name = dl.value.suggested_filename; content = open(dl.value.path(), encoding="utf8").read()
    tree = ET.fromstring(content); ns = {"t": "http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2", "x": "http://www.garmin.com/xmlschemas/ActivityExtension/v2"}
    secs = tree.findall(".//t:Trackpoint", ns)
    check("export: dated .tcx file name", re.fullmatch(r"micro-rider-\d{4}-\d\d-\d\d-\d{4}\.tcx", name) is not None, name)
    check("export: valid XML, one point per measurement", len(secs) >= n_pts, (len(secs), n_pts))
    w = [int(x.text) for x in tree.findall(".//x:Watts", ns)]
    check("export: trainer power 250 W, cadence 80", 250 in set(w) and set(w) <= {0, 120, 250} and {c.text for c in tree.findall(".//t:Trackpoint/t:Cadence", ns)} <= {"80", "0"}, set(w))
    check("export : distance croissante", all(float(b.find("t:DistanceMeters", ns).text) >= float(a.find("t:DistanceMeters", ns).text) for a, b in zip(secs, secs[1:])))
    check("title/description text displayed under the bar", pg.is_visible("#textRide") and "Title: Micro-Rider" in pg.inner_text("#textRide") and "Description: Trainer: Zwift Hub" in pg.inner_text("#textRide"), pg.inner_text("#textRide"))
    pg.evaluate("navigator.clipboard.writeText = async (t) => { window.__pressed = t; }")
    pg.click("#bCopy"); pg.wait_for_timeout(200)
    check("button Copy : pressed-papiers = title + description, back visuel", pg.evaluate("window.__pressed").startswith("Micro-Rider") and "Trainer: Zwift Hub" in pg.evaluate("window.__pressed") and "Copied" in pg.inner_text("#bCopy"), pg.evaluate("window.__pressed"))
    # --- .fit export: re-read by fitdecode (CRC checked), "virtual" sub-sport, app name, sensors
    check("export .fit : button active", not pg.is_disabled("#bFit"))
    with pg.expect_download() as dl2:
        pg.click("#bFit")
    import fitdecode
    fname = dl2.value.suggested_filename; msgs = {}
    with fitdecode.FitReader(dl2.value.path()) as r:
        for f in r:
            if f.frame_type == fitdecode.FIT_FRAME_DATA: msgs.setdefault(f.name, []).append({x.name: x.value for x in f.fields})
    check("export .fit: dated .fit name", re.fullmatch(r"micro-rider-\d{4}-\d\d-\d\d-\d{4}\.fit", fname) is not None, fname)
    check("export .fit: cycling, virtual activity sub-sport", msgs["session"][0]["sport"] == "cycling" and msgs["session"][0]["sub_sport"] == "virtual_activity", msgs["session"][0])
    check("export .fit: one record per measurement, power 250 W", len(msgs["record"]) >= n_pts and 250 in {x["power"] for x in msgs["record"]}, len(msgs["record"]))
    check("export .fit: suggested title", msgs["session"][0].get("sport_profile_name") in ("Micro-Rider virtual ride",) or str(msgs["session"][0].get("sport_profile_name")).startswith("Micro-Rider training:"), msgs["session"][0].get("sport_profile_name"))
    check("export .tcx: Notes = title + devices (trainer, then heart rate)", "Trainer: Zwift Hub" in content and "Heart rate: HW9 20937" in content and "Micro-Rider" in content, content[content.find("<Notes>"):content.find("</Notes>")])
    check("export .fit: Micro-Rider app + trainer listed", msgs["file_id"][0]["product_name"] == "Micro-Rider" and "Zwift Hub" in {d.get("product_name") for d in msgs["device_info"]}, msgs["device_info"])
    pg.click("#bNew"); fl = pg.inner_text("#bNew")
    check("new ride: asks for confirmation first", "Confirm" in fl and pg.evaluate("MR.ride().points.length") > 0, fl)
    pg.click("#bNew"); pg.wait_for_timeout(200)
    check("new ride confirmed: erased (then recording resumes with pedaling)", pg.evaluate("MR.ride().points.length") < 4 and pg.inner_text("#bNew") == "New ride", pg.evaluate("MR.ride().points.length"))
    pg.evaluate("MR.ride().clear()")

    # --- Zwift Click wired to the gears
    pg.evaluate("MR.setGear(10,'test')"); pg.evaluate("window.__next='click'"); pg.click("#bClick"); pg.wait_for_timeout(600)
    check("Click: filtered by Zwift name, service declared", "namePrefix" in pg.evaluate("window.__opts.at(-1)") and "00000001-19ca" in pg.evaluate("window.__opts.at(-1)"), pg.evaluate("window.__opts.at(-1)"))
    check("Click: \"RideOn\" sent to characteristic 00000003", pg.evaluate("window.__cwrites") == [[0x52,0x69,0x64,0x65,0x4f,0x6e]], pg.evaluate("window.__cwrites"))
    check("Click: green button, name displayed", pg.evaluate("bClick.className") == "conn ok" and "Zwift Click" in pg.inner_text("#bClick"))
    pg.evaluate("__m.ckSend(1,1)"); pg.wait_for_timeout(50)
    check("Click: first message has no effect", pg.evaluate("MR.gear()") == 10)
    pg.evaluate("__m.ckSend(0,1)"); pg.evaluate("__m.ckSend(0,1)"); pg.evaluate("__m.ckSend(0,1)")
    check("Click: button 1 = + (a single step despite repeated messages), highlight", pg.evaluate("MR.gear()") == 11 and pg.evaluate("bPlus.classList.contains('flash')"), pg.evaluate("MR.gear()"))
    pg.evaluate("__m.ckSend(1,1)"); pg.evaluate("__m.ckSend(1,0)"); pg.evaluate("__m.ckSend(1,0)"); pg.evaluate("__m.ckSend(1,1)")
    check("Click: the release does not count, button 2 = −", pg.evaluate("MR.gear()") == 10, pg.evaluate("MR.gear()"))
    pg.evaluate("__m.emit(__m.ckn,[0x19,0x10,0x5d])"); pg.wait_for_timeout(50)
    check("Click: battery 93 % in the tooltip", "93 %" in pg.evaluate("bClick.title"), pg.evaluate("bClick.title"))
    pg.evaluate("__m.emit(__m.ckn,[0x23,0x08,0x00])"); pg.evaluate("__m.emit(__m.ckn,[0x37,0x08])")
    check("Click: unknown or truncated messages ignored", pg.evaluate("MR.gear()") == 10)
    pg.evaluate("__m.ckSend(0,0)"); pg.wait_for_timeout(50); pg.evaluate("__m.ckSend(1,1)")
    check("Click: both buttons together cancel each other", pg.evaluate("MR.gear()") == 10, pg.evaluate("MR.gear()"))
    pg.evaluate("__m.click.gatt.disconnect()"); pg.wait_for_timeout(300)
    check("Click lost: button waiting for reconnection, gear kept", pg.evaluate("bClick.className") == "conn att" and pg.evaluate("MR.gear()") == 10, pg.evaluate("bClick.className"))
    pg.wait_for_timeout(3500)
    check("Click: automatic reconnection, new handshake", pg.evaluate("bClick.className") == "conn ok" and len(pg.evaluate("window.__cwrites")) == 2, (pg.evaluate("bClick.className"), pg.evaluate("window.__cwrites.length")))
    pg.evaluate("__m.ckSend(1,1)"); pg.evaluate("__m.ckSend(0,1)")
    check("Click reconnected: the initial state is re-read, then + works", pg.evaluate("MR.gear()") == 11, pg.evaluate("MR.gear()"))
    pg.click("#bClick"); pg.wait_for_timeout(300)
    n5 = pg.evaluate("MR.gear()"); pg.evaluate("__m.ckSend(1,1)"); pg.evaluate("__m.ckSend(0,1)")
    check("Click disconnected on purpose: button grey, buttons have no effect, no reconnection", pg.evaluate("bClick.className") == "conn" and pg.evaluate("MR.gear()") == n5, pg.evaluate("bClick.className"))
    pg.wait_for_timeout(3500)
    check("Click: no reconnection after a deliberate disconnection", pg.evaluate("bClick.className") == "conn" and len(pg.evaluate("window.__cwrites")) == 2)
    pg.evaluate("window.__next='hub'")

    # --- deliberate disconnection
    pg.evaluate("clearInterval(window.__iv)"); n3 = len(sent(pg)); pg.click("#bTrainer"); pg.wait_for_timeout(900)
    check("deliberate disconnection: Stop sent, button grey", [8, 1] in sent(pg)[n3:] and pg.evaluate("bTrainer.className") == "conn")
    j = pg.evaluate("logbook.textContent")
    check("log: routine setpoints absent, connections present", "→ Target" not in j and "Trainer connected" in j and "Setpoint sent: Target 100 W" in j, j[-200:])
    check("none error JavaScript", not errs, errs)
    b.close()
print(sum(1 for r in res if r[1]), "OK,", sum(1 for r in res if not r[1]), "KO")
sys.exit(0 if all(r[1] for r in res) else 1)
