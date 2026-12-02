# Video mode: floating window (Document Picture-in-Picture) with the three blocks of the page, mute and zoom buttons.
# Chromium has the real API, so the test replaces it with a mock that opens an ordinary popup.
from playwright.sync_api import sync_playwright

URL = "http://localhost:8765/code/micro-rider.html"
MOCK_BLE = open("/home/claude/mr/tests/mock_ble.js").read()
PIP_MOCK = """
Object.defineProperty(window, "documentPictureInPicture", { configurable: true, value: {
  async requestWindow() {
    const pip = window.open("about:blank", "micro-rider-pip", "width=900,height=260");
    if (!pip) throw new Error("popup was blocked");
    window.__pip = pip;
    return pip;
  }
} });
"""
# Records the texts drawn on the window's canvas.
SPY = "window.__texts = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.__texts.push(String(t)); return f.call(this, t, ...a); }; 0"
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script(MOCK_BLE); page.add_init_script(PIP_MOCK)
    page.goto(URL); page.evaluate("localStorage.clear()"); page.reload(); page.wait_for_timeout(1000)

    check("button available when the API exists", not page.is_disabled("#bVideo"))
    check("sound on before opening", page.evaluate("MR.sounds.mute()") is False)
    page.click("#bVideo")
    page.wait_for_function("window.__pip && window.__pip.document.querySelector('canvas')")
    pw = [x for x in page.context.pages if x != page][0]           # the window, as a Playwright page (to resize it)
    pw.evaluate(SPY); page.wait_for_timeout(600)
    pip = lambda js: page.evaluate("(() => { const d = window.__pip.document; return " + js + "; })()")
    texts = lambda: pw.evaluate("window.__texts")
    clear = lambda: pw.evaluate("window.__texts.length = 0")
    layout = lambda: pip("d.querySelector('canvas').dataset.layout")
    check("window: one canvas and the tools column", pip("!!d.querySelector('.tools') && d.querySelectorAll('canvas').length") == 1 and pip("d.querySelectorAll('.tool').length") == 2)
    check("button pressed", page.get_attribute("#bVideo", "aria-pressed") == "true")

    # content: no workout yet, then a workout; the three blocks are the ones of the page
    clear(); page.wait_for_timeout(500); t = texts()
    check("bar: live values", "150 W" in t and any(x.startswith("♥ 130") for x in t), t[-12:])
    check("graph: free ride without a workout", "FREE RIDE" in t and "−10 min" in t, t[-12:])
    page.select_option("#workout", "trial"); page.wait_for_timeout(400); clear(); page.wait_for_timeout(500); t = texts()
    check("workout loaded: its block (ready) and its plan, not the free ride", "WORKOUT · READY" in t and "FREE RIDE" not in t and "Z1" in t, t[-14:])
    page.click("#bStart"); page.wait_for_timeout(600); clear(); page.wait_for_timeout(500); t = texts()
    check("running: block says RUNNING, 100 W target, zone 1", "WORKOUT · RUNNING" in t and "100 W" in t and "ZONE 1" in t, t[-14:])

    # arrangement follows the shape of the window, and the blocks are stretched to fill it
    def fill():
        return pip("(() => { const c = d.querySelector('canvas'), a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let x0 = c.width, x1 = -1, y0 = c.height, y1 = -1;"
                   " for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (Math.abs(a[i] - 8) + Math.abs(a[i + 1] - 19) + Math.abs(a[i + 2] - 38) > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }"
                   " return { w: (x1 - x0 + 1) / c.width, h: (y1 - y0 + 1) / c.height }; })()")
    for (w, h, name) in [(900, 260, "two-rows"), (1900, 110, "row"), (600, 700, "two-rows"), (1300, 200, "two-rows")]:
        pw.set_viewport_size({"width": w, "height": h}); page.wait_for_timeout(700)
        f = fill()
        check("%d × %d: %s, drawing fills the window" % (w, h, name), layout() == name and f["w"] > 0.92 and f["h"] > 0.8, (layout(), f))
    pw.set_viewport_size({"width": 900, "height": 260}); page.wait_for_timeout(600)

    # sound: muted while open, temporarily
    check("opening mutes the sounds", page.evaluate("MR.sounds.mute()") is True)
    check("the main mute button follows", page.text_content("#bMute").strip() == "🔇")
    check("the temporary mute is not remembered", page.evaluate("localStorage.getItem('micro-rider.mute')") in (None, "0"))
    pip_mute = lambda: pip("d.querySelector('#pipMute').textContent")
    check("pip mute button shows 🔇", pip_mute() == "🔇", pip_mute())
    pip("d.querySelector('#pipMute').click()"); page.wait_for_timeout(150)
    check("pip mute button turns the sound back on", page.evaluate("MR.sounds.mute()") is False and pip_mute() == "🔊")
    pip("d.querySelector('#pipMute').click()"); page.wait_for_timeout(150)
    check("and off again", page.evaluate("MR.sounds.mute()") is True)

    # zoom of the graph
    page.click("#bStart"); page.wait_for_timeout(300); page.select_option("#workout", "demo"); page.wait_for_timeout(700)
    # the graph only (lower half of the window): the bar above it shows live numbers that keep changing
    shot = lambda: pip("(() => { const c = d.querySelector('canvas'), t = d.createElement('canvas'); t.width = c.width; t.height = Math.round(c.height * 0.45); t.getContext('2d').drawImage(c, 0, -Math.round(c.height * 0.55)); return t.toDataURL(); })()")
    zoom_state = lambda: pip("d.querySelector('#pipZoom').getAttribute('aria-pressed')")
    check("zoom off by default", zoom_state() == "false")
    linear = shot()
    pip("d.querySelector('#pipZoom').click()"); page.wait_for_timeout(1500)
    zoomed = shot()
    check("zoom button turns on and redraws the graph", zoom_state() == "true" and zoomed != linear)
    check("the zoom choice is remembered", page.evaluate("localStorage.getItem('micro-rider.video-zoom')") == "1")
    pip("d.querySelector('#pipZoom').click()"); page.wait_for_timeout(1500)
    check("zoom off gives the linear graph again", zoom_state() == "false" and shot() == linear)
    check("the zoom of the video window leaves the page's own zoom alone", page.evaluate("MR.stroll().stateZoom()") == 0)

    # live curves on the graph during a workout
    page.click("#bStart"); page.wait_for_timeout(3500)
    px = pip("(() => { const c = d.querySelector('canvas'), a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let cyan = 0, pink = 0; for (let i = 0; i < a.length; i += 4) { if (Math.abs(a[i] - 111) < 14 && Math.abs(a[i + 1] - 232) < 14 && Math.abs(a[i + 2] - 223) < 14) cyan++; else if (Math.abs(a[i] - 255) < 14 && Math.abs(a[i + 1] - 143) < 14 && Math.abs(a[i + 2] - 143) < 14) pink++; } return { cyan, pink }; })()")
    check("live curves (cadence, heart rate) drawn on the graph", px["cyan"] > 20 and px["pink"] > 20, px)
    page.click("#bStart")

    # close: the sound comes back
    page.click("#bVideo")
    check("closing restores the sound", page.evaluate("MR.sounds.mute()") is False and page.get_attribute("#bVideo", "aria-pressed") == "false")
    check("main mute button back to 🔊", page.text_content("#bMute").strip() == "🔊")

    # already muted by the user: stays muted after closing
    page.click("#bMute"); page.wait_for_timeout(100)
    check("user mute is remembered", page.evaluate("localStorage.getItem('micro-rider.mute')") == "1")
    page.click("#bVideo"); page.wait_for_function("window.__pip && window.__pip.document.querySelector('canvas')")
    page.click("#bVideo")
    check("already muted: stays muted after closing", page.evaluate("MR.sounds.mute()") is True)

    check("no JavaScript error", not errors, errors)
    browser.close()
print("%d ok, %d ko" % (sum(res), len(res) - sum(res)))
