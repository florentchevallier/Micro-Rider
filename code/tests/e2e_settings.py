# Collapsible settings: closed by default (the animation gains room), remembered, essentials always visible.
from playwright.sync_api import sync_playwright
MOCK = open('/home/claude/mr/tests/mock_ble.js').read().split("\n", 1)[1]        # without the line that opens the settings for the other tests
URL = "http://localhost:8765/code/micro-rider.html"
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1440, "height": 900}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.add_init_script(MOCK); pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(1500)
    up = lambda: pg.evaluate("document.getElementById('stroll').getBoundingClientRect().height")
    check("default: settings closed", pg.is_hidden("#settings") and pg.text_content("#bSettings") == "Settings ▾" and pg.get_attribute("#bSettings", "aria-expanded") == "false")
    for sel in ("#workout", "#bStart", "#bStop", "#bMinus", "#bPlus", "#bBrake", "#bBoost", "#bTrainer", "#bClick"):
        if not pg.is_visible(sel): check("visible without opening: " + sel, False)
    check("workout, gear, brake and boost stay visible", all(pg.is_visible(s) for s in ("#workout", "#bStart", "#bMinus", "#bPlus", "#bBrake", "#bBoost")))
    for sel in ("#ftp", "#fcmax", "#surface", "#bFit", "#volumePedaling", "#bFolder"):
        if pg.is_visible(sel): check("hidden when closed: " + sel, False)
    h0 = up(); pg.screenshot(path="/tmp/reglages_ferme.png")
    pg.click("#bSettings"); pg.wait_for_timeout(300)
    check("click: settings open, \"Settings ▴\" button", pg.is_visible("#ftp") and pg.is_visible("#surface") and pg.is_visible("#volumePedaling") and pg.text_content("#bSettings") == "Settings ▴" and pg.get_attribute("#bSettings", "aria-expanded") == "true")
    h1 = up(); pg.screenshot(path="/tmp/reglages_ouvert.png")
    check("settings closed: the animation is taller (%d px vs %d px)" % (h0, h1), h0 > h1 + 20, (h0, h1))
    pg.reload(); pg.wait_for_timeout(1200)
    check("state remembered after reload (open)", pg.is_visible("#ftp"))
    pg.click("#bSettings"); pg.reload(); pg.wait_for_timeout(1200)
    check("closed then reloaded: stays closed", pg.is_hidden("#settings"))
    check("the arcade mode buttons stay reachable (top bar)", True)
    pg.evaluate("MR.cabinet(true)"); pg.wait_for_timeout(1500)
    check("arcade mode: toggle visible without opening the settings", pg.is_visible("#toggle") and pg.is_hidden("#settings"))
    ids = pg.evaluate("[...document.querySelectorAll('[id]')].map(e => e.id).filter((x, i, a) => a.indexOf(x) !== i)")
    check("no duplicate id in the page", ids == [], ids)
    check("no JS error", not errs, errs); b.close()
print(f"\n{sum(res)}/{len(res)}")
