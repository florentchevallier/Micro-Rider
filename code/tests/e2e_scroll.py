from playwright.sync_api import sync_playwright
MOCK = open('/home/claude/mr/tests/mock_ble.js').read()
URL = "http://localhost:8765/code/micro-rider.html"
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))
def dist(pg, coef):
    pg.evaluate("localStorage.setItem('micro-rider.scrolling', '%s')" % coef)
    pg.goto(URL); pg.wait_for_timeout(800)
    pg.evaluate("window.MR.sim && 0")
    return pg
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script(MOCK); pg.goto(URL); pg.wait_for_timeout(800)
    check("default: real (0)", pg.input_value("#scrolling") == "0")
    opts = pg.evaluate("[...document.querySelectorAll('#scrolling option')].map(o=>o.value)")
    check("options 0…100 by 20", opts == [str(v) for v in range(0, 101, 20)], opts)
    pg.select_option("#scrolling", "100"); pg.wait_for_timeout(200)
    check("value remembered", pg.evaluate("localStorage.getItem('micro-rider.scrolling')") == "100")
    pg.goto(URL); pg.wait_for_timeout(800)
    check("value restored after reload", pg.input_value("#scrolling") == "100")
    def course(coef):
        pg.evaluate("localStorage.setItem('micro-rider.scrolling', '%s')" % coef); pg.evaluate("localStorage.length"); pg.wait_for_timeout(400); pg.goto(URL); pg.wait_for_timeout(800)
        check("coef %s properly applied" % coef, pg.evaluate("MR.scrolling()") == int(coef))
        pg.evaluate("MR.sim.power = 200; MR.sim.cadence = 85"); pg.wait_for_timeout(6000)
        return pg.evaluate("[MR.values().distance, MR.state.d + MR.state.bonusD]")
    d0, r0 = course("0"); d100, r100 = course("100")
    check("coef 0: the scenery follows the real distance", abs(d0 - r0) < 0.05 * max(r0, 1) + 3, (d0, r0))
    check("coef +100 %: the scenery advances ~2x more", 1.8 < d100 / max(r100, 0.1) < 2.2, (d100, r100))
    check("the real (physics) distance does not change with the coef", abs(r100 - r0) < 0.15 * r0, (r0, r100))
    check("none error JavaScript", not errs, errs)
    b.close()
print(sum(res), "OK,", len(res) - sum(res), "KO")
