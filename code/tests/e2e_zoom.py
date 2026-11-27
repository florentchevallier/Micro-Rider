# Adjustable and progressive zoom of the workout graph; fullscreen button.
from playwright.sync_api import sync_playwright
MOCK = open('/home/claude/mr/tests/mock_ble.js').read()
URL = "http://localhost:8765/code/micro-rider.html"
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1440, "height": 900}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.add_init_script(MOCK); pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(1500)
    check("zoom: default value 50 %", pg.input_value("#zoom") == "50" and pg.text_content("#zoomVal") == "50 %")
    pg.click("[data-zoom='33']"); check("1/3 shortcut: 33 % remembered", pg.input_value("#zoom") == "35" or pg.input_value("#zoom") == "33", pg.input_value("#zoom"))
    pg.evaluate("document.getElementById('zoom').value = 60; document.getElementById('zoom').dispatchEvent(new Event('input'))")
    check("slider: 60 % displayed and remembered", pg.text_content("#zoomVal") == "60 %" and pg.evaluate("localStorage.getItem('micro-rider.zoom')") == "60")
    pg.click("[data-zoom='70']"); check("raccourci 70 %", pg.text_content("#zoomVal") == "70 %")
    pg.click("[data-zoom='50']"); check("raccourci 1/2", pg.text_content("#zoomVal") == "50 %")
    pg.reload(); pg.wait_for_timeout(1200); check("zoom remembered after reload", pg.input_value("#zoom") == "50")
    # progressive zoom: 0 before the start, rises in ~3 s, stays during pause, goes back down at the end
    pg.select_option("#workout", "demo"); pg.wait_for_timeout(300)
    z0 = pg.evaluate("MR.stroll().stateZoom()"); check("before the start: no zoom", z0 == 0, z0)
    pg.click("#bStart"); pg.wait_for_timeout(1000); z1 = pg.evaluate("MR.stroll().stateZoom()")
    pg.wait_for_timeout(3000); z2 = pg.evaluate("MR.stroll().stateZoom()")
    check("at the start: the zoom rises progressively (partial after 1 s, full after 4 s)", 0.15 < z1 < 0.6 and z2 == 1, (z1, z2))
    pg.click("#bStart"); pg.wait_for_timeout(500); check("paused: the zoom stays", pg.evaluate("MR.stroll().stateZoom()") == 1)
    pg.click("#bStart"); pg.wait_for_timeout(300)
    pg.click("#bStop"); pg.wait_for_timeout(1000); z3 = pg.evaluate("MR.stroll().stateZoom()")
    pg.wait_for_timeout(3000); check("stop: the zoom goes back down progressively to 0", 0 < z3 < 1 and pg.evaluate("MR.stroll().stateZoom()") == 0, z3)
    # fullscreen
    check("fullscreen button present", pg.is_visible("#bFullScreen") and pg.text_content("#bFullScreen") == "⤢ Full screen")
    pg.click("#bFullScreen"); pg.wait_for_timeout(600)
    full = pg.evaluate("!!document.fullscreenElement"); check("click: the page goes fullscreen, \"Exit\" button", full and "Exit" in pg.text_content("#bFullScreen"), pg.text_content("#bFullScreen"))
    pg.click("#bFullScreen"); pg.wait_for_timeout(600); check("second click: back to the window", not pg.evaluate("!!document.fullscreenElement") and pg.text_content("#bFullScreen") == "⤢ Full screen")
    check("no JS error", not errs, errs); b.close()
print(f"\n{sum(res)}/{len(res)}")
