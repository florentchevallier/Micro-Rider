# Start page start.html: Launch button, diagnostic links, guide, copied report (with the application log).
from playwright.sync_api import sync_playwright
URL = "http://localhost:8765/code/start.html"
ok = ko = 0
def check(name, cond, detail=""):
    global ok, ko
    if cond: ok += 1; print("OK ", name)
    else: ko += 1; print("KO ", name, "->", detail)
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(permissions=["clipboard-read", "clipboard-write"]); pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://localhost:8765/code/micro-rider.html"); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(1200)
    check("the application records its log for the start page", "Page ready" in (pg.evaluate("localStorage.getItem('micro-rider.logbook')") or ""))
    pg.goto(URL); pg.wait_for_timeout(300)
    check("Launch button in the center, pointing to the app", pg.get_attribute(".go", "href") == "micro-rider.html")
    links = pg.evaluate("[...document.querySelectorAll('nav a')].map(a => a.getAttribute('href'))")
    check("diagnostic links at the top", "ble-diagnostic.html" in links and "ble-click.html" in links, links)
    check("guide collapsed, opens under the button", not pg.evaluate("document.querySelector('details').open") and pg.evaluate("document.querySelector('.go').getBoundingClientRect().bottom <= document.querySelector('details').getBoundingClientRect().top"))
    pg.click("summary"); check("tap: the guide opens", pg.evaluate("document.querySelector('details').open") and pg.is_visible("ol"))
    pg.click("#bGear"); pg.wait_for_timeout(300)
    pressed = pg.evaluate("navigator.clipboard.readText()")
    check("copied report: browser + application log", "Browser:" in pressed and "Page ready" in pressed, pressed[:200])
    check("no JS error", not errs, errs)
    b.close()
print(f"\n{ok}/{ok+ko}")
