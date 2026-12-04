from playwright.sync_api import sync_playwright
MOCK = open('/home/claude/mr/tests/mock_ble.js').read()
URL = "http://localhost:8765/code/micro-rider.html"
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))
FTMS = lambda w, rpm: "[0x44,0x00,0xC4,0x09,%d,0x00,%d,%d]" % (rpm * 2, w & 255, w >> 8)
# JS that emits a power packet of the separate power meter, with or without crank data (1 turn per 768/1024 s = 80 rpm)
EMIT = """window.__rev = window.__rev || 100; window.__tm = window.__tm || 1000;
  window.__pw = (w, crank) => { let b = [crank ? 0x20 : 0x00, 0x00, w & 255, w >> 8];
    if (crank) { window.__rev += 1; window.__tm = (window.__tm + 768) % 65536; b = b.concat([window.__rev & 255, window.__rev >> 8, window.__tm & 255, window.__tm >> 8]); }
    __m.emit(__m.pm, b); }"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1400, "height": 900}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script(MOCK); pg.goto(URL); pg.wait_for_timeout(1000)
    pg.evaluate(EMIT)
    pg.evaluate("window.__next='hub'"); pg.click("#bTrainer"); pg.wait_for_timeout(1200)
    pg.evaluate("window.__iv = setInterval(()=>__m.emit(__m.bike,%s), 250)" % FTMS(150, 60)); pg.wait_for_timeout(1500)
    check("without sensor: Hub power (150) and cadence (60)", abs(pg.evaluate("MR.values().power") - 150) < 1 and abs(pg.evaluate("MR.values().cadence") - 60) < 1, pg.evaluate("[MR.values().power, MR.values().cadence]"))
    check("button reads \"Connect power/cadence\"", "power/cadence" in pg.inner_text("#bCad").lower(), pg.inner_text("#bCad"))

    # --- power meter with crank data (like the Assioma pedals)
    pg.evaluate("window.__next='pedals'"); pg.click("#bCad"); pg.wait_for_timeout(1000)
    check("pedals connected: green button with their name", pg.evaluate("bCad.className") == "conn ok" and "Assioma DUO" in pg.inner_text("#bCad"), pg.inner_text("#bCad"))
    opt = pg.evaluate("window.__opts[window.__opts.length-1]").replace(" ", "")
    check("the picker accepts cadence (0x1816) and power (0x1818) devices", '"services":[6166]' in opt and '"services":[6168]' in opt, opt)
    check("device kept in memory", pg.text_content("#mCadence") == "Assioma DUO" and not pg.is_disabled("#oCadence"), pg.text_content("#mCadence"))
    check("simulated power slider greyed out (the sensor provides it)", pg.evaluate("sP.disabled"))
    pg.evaluate("window.__ivp = setInterval(()=>__pw(200, true), 500)"); pg.wait_for_timeout(3200)
    v = pg.evaluate("[MR.values().power, MR.values().cadence]")
    check("steady 200 W from the pedals: power 200 (the Hub says 150)", abs(v[0] - 200) < 3, v)
    check("cadence from the pedals' crank data: 80 (the Hub says 60)", abs(v[1] - 80) < 1, v)
    check("the animation follows the pedals' cadence", abs(pg.evaluate("MR.values().cadenceAnim") - 80) < 1)
    check("the log says what the sensor provides", "power" in pg.text_content("#logbook").lower() and "cadence" in pg.text_content("#logbook").lower())

    # --- smoothing: 200 W -> 300 W, one second later the value is between the two
    pg.evaluate("clearInterval(window.__ivp); window.__ivp = setInterval(()=>__pw(300, true), 500)"); pg.wait_for_timeout(1100)
    mid = pg.evaluate("MR.values().power")
    check("smoothed: 1 s after a jump 200 -> 300 W, the value is in between", 205 < mid < 295, mid)
    pg.wait_for_timeout(3500)
    check("then it reaches 300 W", abs(pg.evaluate("MR.values().power") - 300) < 3, pg.evaluate("MR.values().power"))

    # --- sensor silent but still connected: 0, not the Hub
    pg.evaluate("clearInterval(window.__ivp)"); pg.wait_for_timeout(4600)
    v = pg.evaluate("[MR.values().power, MR.values().cadence]")
    check("sensor silent > 4 s: power 0 and cadence 0 (not the Hub's values)", v[0] == 0 and v[1] == 0, v)

    # --- disconnection: the Hub takes over again
    pg.click("#bCad"); pg.wait_for_timeout(600)
    check("disconnected: button back to \"Connect\"", pg.evaluate("bCad.className") == "conn", pg.evaluate("bCad.className"))
    v = pg.evaluate("[MR.values().power, MR.values().cadence]")
    check("disconnected: the Hub's power (150) and cadence (60) resume", abs(v[0] - 150) < 1 and abs(v[1] - 60) < 1, v)
    check("the log mentions the trainer taking over", "trainer takes over" in pg.text_content("#logbook"))

    # --- power meter without crank data: power from it, cadence stays the Hub's
    pg.evaluate("window.__next='pedals'"); pg.click("#bCad"); pg.wait_for_timeout(1000)
    pg.evaluate("window.__ivp = setInterval(()=>__pw(250, false), 500)"); pg.wait_for_timeout(3200)
    v = pg.evaluate("[MR.values().power, MR.values().cadence]")
    check("power meter without cadence: power 250, cadence still the Hub's (60)", abs(v[0] - 250) < 3 and abs(v[1] - 60) < 1, v)
    pg.evaluate("clearInterval(window.__ivp)"); pg.click("#bCad"); pg.wait_for_timeout(400)

    # --- speed sensor alone is still refused; cadence sensor alone still works (the former button)
    pg.evaluate("document.getElementById('optDevices').open = true"); pg.click("#oCadence"); pg.wait_for_timeout(100)
    pg.evaluate("window.__next='cadroue'"); pg.click("#bCad"); pg.wait_for_timeout(1000)
    check("wheel speed sensor alone: refused with a clear message", pg.evaluate("bCad.className") == "conn" and "wheel speed" in pg.inner_text("#info"), (pg.evaluate("bCad.className"), pg.inner_text("#info")))
    pg.evaluate("window.__next='cad'"); pg.click("#bCad"); pg.wait_for_timeout(1000)
    check("cadence sensor alone: connected, provides cadence only", pg.evaluate("bCad.className") == "conn ok" and pg.evaluate("BLE.CAD.hasCadence") and not pg.evaluate("BLE.CAD.hasPower"), pg.inner_text("#bCad"))
    pg.evaluate("window.__ivc = setInterval(()=>{ window.__rev += 1; window.__tm = (window.__tm + 768) % 65536; __m.emit(__m.csc,[0x02, window.__rev & 255, window.__rev >> 8, window.__tm & 255, window.__tm >> 8]); }, 500)"); pg.wait_for_timeout(2600)
    v = pg.evaluate("[MR.values().power, MR.values().cadence]")
    check("cadence sensor alone: cadence 80, power still the Hub's", abs(v[0] - 150) < 1 and abs(v[1] - 80) < 1, v)
    pg.evaluate("clearInterval(window.__ivc)"); pg.click("#bCad"); pg.wait_for_timeout(400)

    # --- no trainer at all: the pedals alone give the power
    pg.evaluate("clearInterval(window.__iv)"); pg.click("#bTrainer"); pg.wait_for_timeout(500)
    pg.click("#oCadence"); pg.wait_for_timeout(100)          # forget the cadence sensor: the page would otherwise reconnect to it without asking
    pg.evaluate("window.__next='pedals'"); pg.click("#bCad"); pg.wait_for_timeout(1000)
    pg.evaluate("window.__ivp = setInterval(()=>__pw(180, true), 500)"); pg.wait_for_timeout(3200)
    v = pg.evaluate("[MR.values().power, MR.values().cadence]")
    check("pedals without trainer: power 180, cadence 80", abs(v[0] - 180) < 3 and abs(v[1] - 80) < 1, v)
    check("without trainer, sliders power/cadence and \"follow the target\" are greyed out by the pedals", pg.evaluate("sP.disabled && sC.disabled && follow.disabled"))
    pg.evaluate("clearInterval(window.__ivp)"); pg.click("#bCad"); pg.wait_for_timeout(500)
    check("pedals disconnected, no trainer: sliders usable again", pg.evaluate("!sP.disabled && !sC.disabled && !follow.disabled"))
    check("none error JavaScript", not errs, errs)
    b.close()
print(sum(res), "OK,", len(res) - sum(res), "KO")
