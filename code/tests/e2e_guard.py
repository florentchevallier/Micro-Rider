# Click guard (Hub refusal) and trainer control recovery after "not permitted".
from playwright.sync_api import sync_playwright
MOCK = open('/home/claude/mr/tests/mock_ble.js').read()
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1400, "height": 900}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script(MOCK); pg.goto("file:///home/claude/mr/code/micro-rider.html"); pg.wait_for_timeout(2000)
    pg.evaluate("window.__next='hub'"); pg.click("#bTrainer"); pg.wait_for_timeout(1500)
    # 1) the chooser returns the Hub instead of the Click
    pg.evaluate("window.__next='hub'"); pg.click("#bClick"); pg.wait_for_timeout(1200)
    j = pg.evaluate("logbook.textContent")
    check("Click request: the Hub is excluded from the picker", "exclusionFilters" in pg.evaluate("window.__opts[window.__opts.length-1]"))
    check("Hub refused as Click", "that is the trainer, not the Click" in j, j[-400:])
    check("no RideOn sent to the Hub", pg.evaluate("window.__cwrites.length") == 0)
    check("Click not connected", not pg.evaluate("Click.CK.connect"))
    # 2) then the real Click
    pg.evaluate("window.__next='click'"); pg.click("#bClick"); pg.wait_for_timeout(1200)
    check("real Click accepted after refusal", pg.evaluate("Click.CK.connect"))
    # 3) loss of control: the trainer answers 05 until a new control request
    n0 = len(pg.evaluate("window.__writes"))
    pg.evaluate("window.__deny=true"); pg.evaluate("MR.setGear(3,'test')"); pg.wait_for_timeout(3500)
    w = pg.evaluate("window.__writes")[n0:]
    ops = [x[0] for x in w]
    check("after \"not permitted\": Request Control sent again", 0 in ops, ops)
    check("then grade setpoint sent again (0x11 after 0x00)", 0 in ops and 0x11 in ops[ops.index(0):], ops)
    j = pg.evaluate("logbook.textContent")
    check("log: control regained", "Trainer control regained" in j)
    check("no JS error", not errs, errs)
    b.close()
print(f"\n{sum(res)}/{len(res)}")
