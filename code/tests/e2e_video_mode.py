# Video mode: floating training window (Document Picture-in-Picture), with mute and zoom buttons.
# Chromium has the real API, so the test replaces it with a mock that opens an ordinary popup.
from playwright.sync_api import sync_playwright

URL = "http://localhost:8765/code/micro-rider.html"
PIP_MOCK = """
Object.defineProperty(window, "documentPictureInPicture", { configurable: true, value: {
  async requestWindow() {
    const pip = window.open("about:blank", "micro-rider-pip", "width=900,height=230");
    if (!pip) throw new Error("popup was blocked");
    window.__pip = pip;
    return pip;
  }
} });
"""
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script(PIP_MOCK)
    page.goto(URL); page.evaluate("localStorage.clear()"); page.reload(); page.wait_for_timeout(1000)

    check("button available when the API exists", not page.is_disabled("#bVideo"))
    check("sound on before opening", page.evaluate("MR.sounds.mute()") is False)
    page.click("#bVideo")
    page.wait_for_function("window.__pip && window.__pip.document.querySelector('.metrics')")
    page.wait_for_timeout(300)
    s = page.evaluate("""() => {
      const doc = window.__pip.document;
      return {
        pressed: document.querySelector('#bVideo').getAttribute('aria-pressed'),
        metrics: doc.querySelectorAll('.metric').length,
        sections: [".current", ".rider", ".plan", ".tools"].map((q) => !!doc.querySelector(q)),
        power: doc.querySelector('.value').textContent,
        speed: Number(doc.querySelectorAll('.value')[1].textContent),
        heart: doc.querySelectorAll('.value')[3].textContent,
        columns: window.__pip.getComputedStyle(doc.querySelector('.top')).gridTemplateColumns.split(' ').length
      };
    }""")
    check("layout: A current block, B four metrics, tools column", s["pressed"] == "true" and s["metrics"] == 4 and all(s["sections"]) and s["columns"] == 3, s)
    check("live metrics", int(s["power"]) == 150 and s["speed"] > 0 and int(s["heart"]) == 130, s)

    # sound: muted while open, temporarily
    check("opening mutes the sounds", page.evaluate("MR.sounds.mute()") is True)
    check("the main mute button follows", page.text_content("#bMute").strip() == "🔇")
    check("the temporary mute is not remembered", page.evaluate("localStorage.getItem('micro-rider.mute')") in (None, "0"))
    pip_mute = lambda: page.evaluate("window.__pip.document.querySelector('#pipMute').textContent")
    check("pip mute button shows 🔇", pip_mute() == "🔇", pip_mute())
    page.evaluate("window.__pip.document.querySelector('#pipMute').click()"); page.wait_for_timeout(150)
    check("pip mute button turns the sound back on", page.evaluate("MR.sounds.mute()") is False and pip_mute() == "🔊")
    page.evaluate("window.__pip.document.querySelector('#pipMute').click()"); page.wait_for_timeout(150)
    check("and off again", page.evaluate("MR.sounds.mute()") is True)

    # plan, zoom
    page.select_option("#workout", "trial")
    page.wait_for_function("window.__pip.document.querySelector('canvas').dataset.steps !== '0'")
    plan = page.evaluate("""() => { const d = window.__pip.document; return { steps: Number(d.querySelector('canvas').dataset.steps), duration: d.querySelector('.plan-duration').textContent }; }""")
    check("plan of the short workout", plan["steps"] > 0 and plan["duration"] == "3:30", plan)
    page.click("#bStart")
    page.wait_for_function("window.__pip.document.querySelector('.goal').textContent.includes('100 W')")
    check("current block: zone 1", "ZONE 1" in page.evaluate("window.__pip.document.querySelector('.zone').textContent"))

    page.select_option("#workout", "demo"); page.wait_for_timeout(600)
    shot = lambda: page.evaluate("window.__pip.document.querySelector('canvas').toDataURL()")
    zoom_state = lambda: page.evaluate("window.__pip.document.querySelector('#pipZoom').getAttribute('aria-pressed')")
    check("zoom off by default", zoom_state() == "false")
    linear = shot()
    page.evaluate("window.__pip.document.querySelector('#pipZoom').click()"); page.wait_for_timeout(1500)
    zoomed = shot()
    check("zoom button turns on and redraws the plan", zoom_state() == "true" and zoomed != linear)
    check("the zoom choice is remembered", page.evaluate("localStorage.getItem('micro-rider.video-zoom')") == "1")
    page.evaluate("window.__pip.document.querySelector('#pipZoom').click()"); page.wait_for_timeout(1500)
    check("zoom off gives the linear plan again", zoom_state() == "false" and shot() == linear)

    # close: the sound comes back
    page.click("#bVideo")
    check("closing restores the sound", page.evaluate("MR.sounds.mute()") is False and page.get_attribute("#bVideo", "aria-pressed") == "false")
    check("main mute button back to 🔊", page.text_content("#bMute").strip() == "🔊")

    # already muted by the user: stays muted after closing
    page.click("#bMute"); page.wait_for_timeout(100)
    check("user mute is remembered", page.evaluate("localStorage.getItem('micro-rider.mute')") == "1")
    page.click("#bVideo"); page.wait_for_function("window.__pip && window.__pip.document.querySelector('.metrics')")
    page.click("#bVideo")
    check("already muted: stays muted after closing", page.evaluate("MR.sounds.mute()") is True)

    check("no JavaScript error", not errors, errors)
    browser.close()
print("%d ok, %d ko" % (sum(res), len(res) - sum(res)))
