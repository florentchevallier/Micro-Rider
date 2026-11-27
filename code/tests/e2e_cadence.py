from playwright.sync_api import sync_playwright
MOCK = open('/home/claude/mr/tests/mock_ble.js').read()
URL = "http://localhost:8765/code/micro-rider.html"
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))
FTMS = lambda w, rpm: "[0x44,0x00,0xC4,0x09,%d,0x00,%d,%d]" % (rpm * 2, w & 255, w >> 8)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1400, "height": 900}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script(MOCK); pg.goto(URL); pg.wait_for_timeout(1000)
    pg.evaluate("window.__next='hub'"); pg.click("#bTrainer"); pg.wait_for_timeout(1200)
    pg.evaluate("window.__iv = setInterval(()=>__m.emit(__m.bike,%s), 250)" % FTMS(150, 60)); pg.wait_for_timeout(1500)
    check("without sensor: Hub cadence (60)", abs(pg.evaluate("MR.values().cadence") - 60) < 1, pg.evaluate("MR.values().cadence"))
    check("\"Connect cadence\" button present", "cadence" in pg.inner_text("#bCad").lower())
    # --- cadence sensor connection
    pg.evaluate("window.__next='cad'"); pg.click("#bCad"); pg.wait_for_timeout(1000)
    check("sensor connected: green button with its name", pg.evaluate("bCad.className") == "conn ok" and "Wahoo CADENCE" in pg.inner_text("#bCad"), pg.inner_text("#bCad"))
    check("the request asks for the speed/cadence service 0x1816", '"services":[6166]' in pg.evaluate("window.__opts[window.__opts.length-1]").replace(" ", ""), pg.evaluate("window.__opts[window.__opts.length-1]"))
    check("simulated cadence slider greyed out", pg.evaluate("sC.disabled"))
    check("device kept in memory", pg.text_content("#mCadence") == "Wahoo CADENCE" and not pg.is_disabled("#oCadence"), pg.text_content("#mCadence"))
    # 2 turns per 1.5 s = 80 rpm: packets every 400 ms with consistent counters
    pg.evaluate("""window.__t = 0; window.__rev = 100; window.__tm = 1000;
      window.__ivc = setInterval(()=>{ window.__rev += 1; window.__tm = (window.__tm + 768) % 65536; __m.emit(__m.csc,[0x02, window.__rev & 255, window.__rev >> 8, window.__tm & 255, window.__tm >> 8]); }, 500)""")
    pg.wait_for_timeout(2600)
    v = pg.evaluate("MR.values().cadence")
    check("priority sensor: cadence 80 (the Hub says 60)", abs(v - 80) < 1, v)
    check("the animation follows the sensor cadence", abs(pg.evaluate("MR.values().cadenceAnim") - 80) < 1)
    pg.evaluate("clearInterval(window.__ivc)"); pg.wait_for_timeout(3200)
    check("sensor silent > 2.5 s: cadence 0 (pedaling stop detected)", pg.evaluate("MR.values().cadence") == 0, pg.evaluate("MR.values().cadence"))
    check("power still the Hub's", abs(pg.evaluate("MR.values().power") - 150) < 1)
    # --- disconnection: the Hub takes over again
    pg.click("#bCad"); pg.wait_for_timeout(500)
    check("disconnected: button back to \"Connect\"", pg.evaluate("bCad.className") == "conn", pg.evaluate("bCad.className"))
    check("disconnected: the Hub cadence resumes (60)", abs(pg.evaluate("MR.values().cadence") - 60) < 1, pg.evaluate("MR.values().cadence"))
    # --- wheel speed sensor alone: refused
    pg.evaluate("document.getElementById('optDevices').open = true"); pg.click("#oCadence"); pg.wait_for_timeout(100)
    pg.evaluate("window.__next='cadroue'"); pg.click("#bCad"); pg.wait_for_timeout(1000)
    check("wheel sensor alone: refused with a clear message", pg.evaluate("bCad.className") == "conn" and "wheel speed" in pg.inner_text("#info"), (pg.evaluate("bCad.className"), pg.inner_text("#info")))
    # --- automatic reconnection after reload
    pg.evaluate("localStorage.length"); pg.wait_for_timeout(300)
    pg.evaluate("window.__next='cad'"); pg.click("#bCad"); pg.wait_for_timeout(800)
    check("manual reconnection through the list (after forgetting)", pg.evaluate("bCad.className") == "conn ok" and pg.text_content("#mCadence") == "Wahoo CADENCE", (pg.evaluate("bCad.className"), pg.text_content("#mCadence"), pg.inner_text("#info")))
    pg.evaluate("localStorage.length"); pg.wait_for_timeout(400)
    pg.goto(URL); pg.wait_for_timeout(3000)
    check("reload: cadence sensor reconnected by itself", pg.evaluate("bCad.className") == "conn ok", pg.evaluate("bCad.className"))
    check("none error JavaScript", not errs, errs)
    b.close()
print(sum(res), "OK,", len(res) - sum(res), "KO")
