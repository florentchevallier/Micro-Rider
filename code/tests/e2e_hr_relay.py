# Heart rate relayed by the trainer (Indoor Bike Data): used when no sensor is connected; a connected sensor takes priority.
from playwright.sync_api import sync_playwright
URL = "http://localhost:8765/code/micro-rider.html"
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))
with sync_playwright() as p:
    b = p.chromium.launch(); page = b.new_page(); errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL); page.evaluate("localStorage.clear()"); page.reload(); page.wait_for_timeout(800)
    read = lambda: page.evaluate("BLE.read(performance.now())")
    page.evaluate("BLE.TR.connect = true; BLE.TR.last = performance.now(); BLE.TR.ftms = { power: 100, cadence: 80 }")
    check("trainer without heart rate in its data: no fc field (unchanged)", "fc" not in read(), read())
    page.evaluate("BLE.TR.last = performance.now(); BLE.TR.ftms = { power: 100, cadence: 80, fc: 123 }")
    check("trainer relays heart rate: used", read().get("fc") == 123, read())
    page.evaluate("BLE.TR.last = performance.now() - 9000")
    check("stale trainer data: not used", "fc" not in read() or read()["fc"] != 123, read())
    page.evaluate("BLE.TR.last = performance.now(); BLE.FC.connect = true; BLE.FC.hr = { fc: 150 }; BLE.FC.last = performance.now()")
    check("a sensor connected directly takes priority", read().get("fc") == 150, read())
    check("no JS error", not errors, errors); b.close()
print("%d ok, %d ko" % (sum(res), len(res) - sum(res)))
