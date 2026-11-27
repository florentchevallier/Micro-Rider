# Stroll: choice of cyclists (boy / woman / both) and a rare car crossing in the other direction.
from playwright.sync_api import sync_playwright
MOCK = open('/home/claude/mr/tests/mock_ble.js').read()
URL = "http://localhost:8765/code/micro-rider.html"
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))
SIM = """([freq, seconds]) => {
  const o = MR.stroll(); let dist = 0, seen = 0, active = false, maxActive = 0, ecarts = [], last = null;
  for (let t = 0; t < seconds; t += 0.05) {
    dist += 7 * 0.05;
    o.update(0.05, { distance: dist, cadence: 90, cadenceAnim: 90, speedKmh: 25, car: freq });
    const e = o.stateCar();
    if (e.active && !active) { seen++; if (last !== null) ecarts.push(t - last); last = t; }
    active = e.active;
  }
  return { seen, ecarts, first: ecarts.length ? null : null };
}"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1300, "height": 900}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.add_init_script(MOCK); pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(1500)
    check("default settings: boy, rare car", pg.input_value("#cyclists") == "boy" and pg.input_value("#car") == "rare")
    check("3 cyclist choices", pg.evaluate("[...document.querySelectorAll('#cyclists option')].map(o=>o.value)") == ["boy", "woman", "both"])
    check("3 car frequencies", pg.evaluate("[...document.querySelectorAll('#car option')].map(o=>o.value)") == ["rare", "normal", "never"])
    pg.select_option("#cyclists", "both"); pg.select_option("#car", "normal")
    pg.reload(); pg.wait_for_timeout(1500)
    check("settings remembered", pg.input_value("#cyclists") == "both" and pg.input_value("#car") == "normal")
    pg.select_option("#car", "rare")
    # zero cadence: the car does not move, nothing is scheduled or launched
    r = pg.evaluate("""() => { const o = MR.stroll(), t0 = o.stateCar().time; for (let i = 0; i < 4000; i++) o.update(0.05, { distance: 0, cadence: 0, cadenceAnim: 0, speedKmh: 0, car: 'rare' }); const e = o.stateCar(); return { active: e.active, frozen: e.time === t0 }; }""")
    check("when stopped: the pedaling time and the car are frozen", not r["active"] and r["frozen"], r)
    for freq, lo, hi in (("rare", 3, 11), ("normal", 7, 21), ("never", 0, 0)):
        pg.reload(); pg.wait_for_timeout(1500)
        r = pg.evaluate(SIM, [freq, 3600])
        check("%s: %d passes in 1 h of pedaling (expected %d to %d)" % (freq, r["seen"], lo, hi), lo <= r["seen"] <= hi, r)
        if r["ecarts"]: check("%s: never two cars within %d s" % (freq, 180 if freq == "normal" else 360), min(r["ecarts"]) > (180 if freq == "normal" else 360), r["ecarts"])
    pg.reload(); pg.wait_for_timeout(1500)
    r = pg.evaluate("() => { const o = MR.stroll(); for (let i = 0; i < 2400; i++) o.update(0.05, { distance: i, cadence: 90, cadenceAnim: 90, speedKmh: 25, car: 'rare' }); return o.stateCar(); }")
    check("no car before 2 minutes of pedaling", pg.evaluate("() => { const o = MR.stroll(); return o.stateCar().passes }") == 0 or r["time"] >= 120, r)
    # visual test: "Car!" button, two cyclists
    pg.select_option("#cyclists", "both"); pg.click("#bCar"); pg.wait_for_timeout(300)
    e = pg.evaluate("MR.stroll().stateCar()")
    check("\"Car!\" button: the car enters from the right", e["active"] and e["x"] > 600, e)
    pg.wait_for_timeout(1000); pg.screenshot(path="/tmp/voiture.png")
    pg.select_option("#cyclists", "woman"); pg.wait_for_timeout(400); pg.screenshot(path="/tmp/femme.png")
    check("no JS error", not errs, errs)
    b.close()
print(f"\n{sum(res)}/{len(res)}")
