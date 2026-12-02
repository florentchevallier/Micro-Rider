# Video mode: floating window (Document Picture-in-Picture): WORKOUT block, live values (with ERG / gear) in a grid, graph without legends; mute and zoom buttons on the left.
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
    check("window: one canvas and the four buttons", pip("!!d.querySelector('.tools') && d.querySelectorAll('canvas').length") == 1 and pip("d.querySelectorAll('.tool').length") == 4)
    check("no workout: ▶️ and ⏭️ greyed", pip("d.querySelector('#pipPlay').disabled && d.querySelector('#pipNext').disabled"))
    tools_left = lambda: pip("(() => { const t = d.querySelector('.tools').getBoundingClientRect(); return t.left < 12 && t.top < 12; })()")
    check("buttons in the top left corner", tools_left())
    check("button pressed", page.get_attribute("#bVideo", "aria-pressed") == "true")

    # content: no workout yet, then a workout; the three blocks are the ones of the page
    clear(); page.wait_for_timeout(500); t = texts()
    check("values: live values", "150 W" in t and "♥ 130" in t and any(x.endswith(" RPM") for x in t) and any(x.endswith(" KM/H") for x in t), t[-12:])
    check("values: the gear is among them", any(x.startswith("R ") and x.endswith("/24") for x in t), t[-12:])
    check("graph: free ride without a workout, no legend", "FREE RIDE" in t and "−10 min" in t and not any("(last 10 min)" in x for x in t), t[-12:])
    check("no workout: no WORKOUT block", not any(x.startswith("WORKOUT") for x in t), t[-12:])
    page.select_option("#workout", "trial"); page.wait_for_timeout(400); clear(); page.wait_for_timeout(500); t = texts()
    check("workout loaded: its block (ready) and its plan, not the free ride", "WORKOUT · READY" in t and "FREE RIDE" not in t and "100 W · Z1" in t and "3:30" in t, t[-14:])
    page.click("#bStart"); page.wait_for_timeout(600); clear(); page.wait_for_timeout(500); t = texts()
    check("running: block says RUNNING, 100 W target and zone 1 on one line", "WORKOUT · RUNNING" in t and "100 W · Z1" in t, t[-14:])
    check("ERG among the values (ERG workout)", "ERG 100%" in t, t[-14:])
    check("graph without legends (no 'white: power', no zone squares)", not any(x.startswith("white: power") for x in t) and "Z3" not in t, t[-14:])

    # blinking remaining time: last 10 s of a block; first half of each second in the zone color (white from zone 4), second half in red
    blink = page.evaluate("""(() => {
      const S0 = MR.values(), c = document.createElement('canvas'); c.width = 400; c.height = 300;
      const g = c.getContext('2d'), seen = [], f = g.fillText;
      g.fillText = function (t, ...a) { seen.push([String(t), g.globalAlpha, g.fillStyle]); return f.call(this, t, ...a); };
      const at = (se, t, state) => { seen.length = 0; const S = Object.assign({}, S0, { player: { workout: se, state, t } }); MR.stroll().renderPart('block', g, S, { x: 0, y: 0, w: 204, h: 136 }, { video: true, size: [204, 136] }); return seen.find((x) => /^\\d+:\\d\\d$/.test(x[0])); };
      const se = S0.player.workout, e1 = se.steps[0], end1 = e1.t0 + e1.dur;
      const zone = (e) => Core.zoneOf((e.w0 + e.w1) / 2, se.ftp);
      g.fillStyle = Core.ZONE_COLORS[1]; const z1 = g.fillStyle;   // the color of zone 1, as the canvas writes it
      return { z1, zone1: zone(e1), visible: at(se, end1 - 5.7, 'running'), red: at(se, end1 - 5.2, 'running'), early: at(se, end1 - 20.2, 'running'), paused: at(se, end1 - 5.2, 'pause') };
    })()""")
    check("blink: first half of the second in the zone color (zone 1)", blink["zone1"] == 1 and blink["visible"][2] == blink["z1"] and blink["visible"][1] == 1, blink)
    check("blink: second half in red", blink["red"][2] == "#ff3b3b" and blink["red"][1] == 1, blink)
    check("no blink earlier in the block", blink["early"][2] == blink["z1"], blink)
    check("no blink while paused", blink["paused"][2] == blink["z1"], blink)
    # zone 4 or more: white instead of the zone color (a step at 90 % of the FTP or more, built from the loaded workout)
    hi = page.evaluate("""(() => {
      const S0 = MR.values(), base = S0.player.workout, w = base.ftp * 1.0;
      const se = Object.assign({}, base, { steps: [Object.assign({}, base.steps[0], { w0: w, w1: w })] });
      const c = document.createElement('canvas'), g = c.getContext('2d'), seen = [], f = g.fillText;
      g.fillText = function (t, ...a) { seen.push([String(t), g.fillStyle]); return f.call(this, t, ...a); };
      const e = se.steps[0], at = (t) => { seen.length = 0; MR.stroll().renderPart('block', g, Object.assign({}, S0, { player: { workout: se, state: 'running', t } }), { x: 0, y: 0, w: 204, h: 136 }, { video: true, size: [204, 136] }); return seen.find((x) => /^\\d+:\\d\\d$/.test(x[0])); };
      return { zone: Core.zoneOf(w, se.ftp), visible: at(e.t0 + e.dur - 5.7), red: at(e.t0 + e.dur - 5.2) };
    })()""")
    check("blink from zone 4: white, then red", hi["zone"] >= 4 and hi["visible"][1] == "#ffffff" and hi["red"][1] == "#ff3b3b", hi)

    # start / pause / resume and next block: buttons of the window, button of the page, shortcuts (also typed in the window)
    st = lambda: page.evaluate("MR.player.state"); tt = lambda: page.evaluate("MR.player.t")
    block = lambda: page.evaluate("Core.targetA(MR.player.workout, MR.player.t).index")
    dur = lambda: page.evaluate("MR.player.workout.duration")
    play_icon = lambda: pip("d.querySelector('#pipPlay').textContent")
    check("running: ⏸️ shown, ⏭️ active", play_icon() == "⏸️" and pip("!d.querySelector('#pipNext').disabled"), play_icon())
    pip("d.querySelector('#pipPlay').click()"); page.wait_for_timeout(250)
    check("window ⏸️: workout paused, icon ▶️", st() == "pause" and play_icon() == "▶️", (st(), play_icon()))
    t0, d0, b0 = tt(), dur(), block()
    pip("d.querySelector('#pipNext').click()"); page.wait_for_timeout(250)
    check("window ⏭️ while paused: same time, next block, shorter workout, still paused", st() == "pause" and abs(tt() - t0) < 1e-6 and block() == b0 + 1 and dur() < d0, (st(), tt(), t0, block(), b0, dur(), d0))
    pw.keyboard.press("p"); page.wait_for_timeout(250)
    check("key P typed in the window: resumed", st() == "running", st())
    b1 = block(); pw.keyboard.press("n"); page.wait_for_timeout(250)
    check("key N typed in the window: next block", block() == b1 + 1, (block(), b1))
    b2 = block(); page.click("#bNext"); page.wait_for_timeout(250)
    check("page ⏭️ Next block: next block", block() == b2 + 1, (block(), b2))
    page.keyboard.press("p"); page.wait_for_timeout(150)
    check("key P on the page: paused", st() == "pause", st())
    page.keyboard.press("p"); page.wait_for_timeout(150)
    m0 = page.evaluate("MR.sounds.mute()"); page.keyboard.press("m"); page.wait_for_timeout(150)
    check("key M: sound toggled", page.evaluate("MR.sounds.mute()") != m0)
    page.keyboard.press("m"); page.wait_for_timeout(150)
    z0 = pip("d.querySelector('#pipZoom').getAttribute('aria-pressed')"); page.keyboard.press("o"); page.wait_for_timeout(300)
    check("key O: zoom of the video window toggled", pip("d.querySelector('#pipZoom').getAttribute('aria-pressed')") != z0)
    page.keyboard.press("o"); page.wait_for_timeout(300)
    check("keys shown in the settings", page.text_content("#kStartPause") == "P" and page.text_content("#kNext") == "N" and page.text_content("#kVideo") == "V")

    # arrangement follows the shape of the window, and the blocks are stretched to fill it
    def fill():
        return pip("(() => { const c = d.querySelector('canvas'), a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let x0 = c.width, x1 = -1, y0 = c.height, y1 = -1;"
                   " for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (Math.abs(a[i] - 8) + Math.abs(a[i + 1] - 19) + Math.abs(a[i + 2] - 38) > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }"
                   " return { w: (x1 - x0 + 1) / c.width, h: (y1 - y0 + 1) / c.height }; })()")
    for (w, h, name) in [(550, 175, "stacked"), (900, 260, "stacked"), (1900, 110, "row"), (600, 700, "stacked"), (1300, 200, "row")]:
        pw.set_viewport_size({"width": w, "height": h}); page.wait_for_timeout(700)
        f = fill()
        check("%d × %d: %s, drawing fills the window, buttons top left" % (w, h, name), layout() == name and f["w"] > 0.92 and f["h"] > 0.8 and tools_left(), (layout(), f))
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
    # the graph only (lower part of the window): the values above it keep changing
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

    # V opens and closes the window; ⏭️ on the last block ends the workout
    page.keyboard.press("v"); page.wait_for_function("window.__pip && window.__pip.document.querySelector('canvas')")
    check("key V opens the window", page.get_attribute("#bVideo", "aria-pressed") == "true")
    page.select_option("#workout", "trial"); page.wait_for_timeout(300); page.click("#bStart"); page.wait_for_timeout(200)
    for _ in range(len(page.evaluate("MR.player.workout.steps"))): page.click("#bNext"); page.wait_for_timeout(80)
    check("⏭️ on the last block: workout finished now", page.evaluate("MR.player.state") == "finished" and page.is_disabled("#bNext") and page.evaluate("MR.player.t < 5"), page.evaluate("[MR.player.state, MR.player.t]"))
    page.keyboard.press("v"); page.wait_for_timeout(200)
    check("key V closes the window", page.get_attribute("#bVideo", "aria-pressed") == "false")
    check("no JavaScript error", not errors, errors)
    browser.close()
print("%d ok, %d ko" % (sum(res), len(res) - sum(res)))
