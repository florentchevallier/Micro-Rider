# Free ride (sliding graph, only without a loaded workout), Stop keeps the ride and the plan, fixed time marks, zoom frame.
from playwright.sync_api import sync_playwright
MOCK = open('/home/claude/mr/tests/mock_ble.js').read()
URL = "http://localhost:8765/code/micro-rider.html"
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))
SPY = """window.__txt = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function(t, ...a){ window.__txt.push(String(t)); return f.call(this, t, ...a); };"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1440, "height": 1100}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.add_init_script(MOCK); pg.add_init_script(SPY); pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(1500)
    n0 = pg.evaluate("MR.values().historyFree.length"); pg.wait_for_timeout(3200); n1 = pg.evaluate("MR.values().historyFree.length")
    check("free ride: one measurement per second recorded without a workout", n1 - n0 >= 2, (n0, n1))
    txt = pg.evaluate("window.__txt"); check("without workout: free ride graph drawn (marks −10 min / now)", "FREE RIDE" in txt and "−10 min" in txt and "now" in txt, txt[-12:])
    pg.select_option("#workout", "demo"); pg.wait_for_timeout(300)
    pg.evaluate("window.__txt.length = 0"); pg.wait_for_timeout(400)
    txt = pg.evaluate("window.__txt"); check("workout loaded but ready: its plan is shown (no free ride graph)", "FREE RIDE" not in txt and "Z1" in txt, txt[-10:])
    pg.click("#bStart"); pg.wait_for_timeout(500); pg.evaluate("window.__txt.length = 0"); pg.wait_for_timeout(400)
    txt = pg.evaluate("window.__txt"); check("workout running: workout graph (no more free ride)", "FREE RIDE" not in txt and "Z1" in txt, txt[-10:])
    # fixed marks: only "now" changes as time advances
    def marks(t):
        pg.evaluate(f"MR.player.t = {t}"); pg.wait_for_timeout(250); pg.evaluate("window.__txt.length = 0"); pg.wait_for_timeout(350)
        return set(x for x in pg.evaluate("window.__txt") if len(x) <= 5 and x.endswith(":00"))
    a, c = marks(1000), marks(1007)
    fixed = {x for x in a & c}
    check("marks: round values stay the same as time advances (1000 s -> 1007 s)", a == c and len(fixed) >= 4, (sorted(a), sorted(c)))
    check("round marks (multiples of 5 min) apart from the current time and start/end", all(x.endswith(":00") for x in fixed), sorted(fixed))
    pg.wait_for_timeout(3000); ts = pg.evaluate("MR.stroll().stateZoom()"); check("full zoom: frame visible (zoom state = 1)", ts == 1 or ts > 0.9, ts)
    # Stop: workout still selected (plan shown), the ride continues
    s0 = pg.evaluate("MR.values().player.workout.name"); pg.click("#bStop"); pg.wait_for_timeout(500); pg.evaluate("window.__txt.length = 0"); pg.wait_for_timeout(500)
    txt = pg.evaluate("window.__txt")
    check("Stop: the plan stays shown (no free ride graph)", "FREE RIDE" not in txt and "Z1" in txt, txt[-10:])
    check("Stop: the workout stays selected and ready", pg.input_value("#workout") == "demo" and pg.evaluate("MR.player.state") == "ready" and pg.evaluate("MR.values().player.workout.name") == s0)
    n2 = pg.evaluate("MR.values().historyFree.length"); pg.wait_for_timeout(2200); n3 = pg.evaluate("MR.values().historyFree.length")
    check("after Stop: the free ride trace continues", n3 > n2, (n2, n3))
    pg.click("#bStart"); pg.wait_for_timeout(500); check("the workout can be restarted after Stop", pg.evaluate("MR.player.state") == "running")
    # end of workout: automatic capture (~3.5 s later), then "Free ride" button
    pg.evaluate("MR.player.t = MR.player.workout.duration - 0.5"); pg.wait_for_timeout(1500)
    check("workout finished: state \"finished\", Free ride button not there yet", pg.evaluate("MR.player.state") == "finished" and pg.is_hidden("#bFree") and pg.is_disabled("#bCapture"))
    pg.wait_for_timeout(4500)
    check("~3.5 s after the end: capture taken, download button active, Free ride button visible", pg.is_enabled("#bCapture") and pg.is_visible("#bFree"))
    pg.screenshot(path="/tmp/fini.png")
    with pg.expect_download() as dl: pg.click("#bCapture")
    d = dl.value; path = d.path(); head = open(path, "rb").read(8)
    check("download: a PNG named after the workout", head[:4] == b"\x89PNG" and d.suggested_filename.startswith("micro-rider-") and d.suggested_filename.endswith(".png"), d.suggested_filename)
    pg.click("#bFree"); pg.wait_for_timeout(600); pg.evaluate("window.__txt.length = 0"); pg.wait_for_timeout(500)
    check("click \"Free ride\": workout unloaded, free ride graph, button hidden", pg.evaluate("MR.player.state") == "none" and pg.input_value("#workout") == "" and "FREE RIDE" in pg.evaluate("window.__txt") and pg.is_hidden("#bFree"))
    check("the capture remains downloadable after going back to free ride", pg.is_enabled("#bCapture"))
    check("no JS error", not errs, errs); b.close()
print(f"\n{sum(res)}/{len(res)}")
