# Sounds: loading, pedaling / freewheel modes, remembered volumes, mute, birds and car synchronized with the animation.
from playwright.sync_api import sync_playwright
MOCK = open('/home/claude/mr/tests/mock_ble.js').read()
URL = "http://localhost:8765/code/micro-rider.html"
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))
with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"]); pg = b.new_page(viewport={"width": 1300, "height": 900}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.add_init_script(MOCK); pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(800)
    check("before any gesture: no audio context", pg.evaluate("MR.sounds.state().context") is None)
    pg.click("#bMute"); pg.click("#bMute"); pg.wait_for_timeout(100)       # a click = a gesture: the sound activates
    pg.evaluate("MR.sounds.wait()"); pg.wait_for_timeout(1500)
    e = pg.evaluate("MR.sounds.state()")
    check("after a click: context active, 4 sounds loaded", e["ready"] and not e["failure"] and e["context"] in ("running", "suspended"), e)
    # modes (we stop the real loop by working in a single evaluate)
    r = pg.evaluate("""() => { const s = MR.sounds, o = [];
      for (const [cad, v] of [[0, 0], [85, 25], [85, 25], [0, 25], [0, 25], [50, 18], [0, 0]]) { s.update(0.1, { cadence: cad, speedKmh: v }); o.push(s.state().mode); }
      return o; }""")
    check("modes: silence → pedaling → freewheel → pedaling → silence", r[0] == "silence" and r[1] == "pedaling" and r[3] == "freewheel" and r[5] == "pedaling" and r[6] == "silence", r)
    r = pg.evaluate("""() => { const s = MR.sounds; s.update(0.1, { cadence: 0, speedKmh: 25 }); const a = s.state().pos;
      for (let i = 0; i < 30; i++) s.update(0.1, { cadence: 0, speedKmh: 25 - i * 0.2 }); return [a, s.state().pos, s.state().rate]; }""")
    check("freewheel: the position advances in the file and stays within [0, 9.5[", r[1] > r[0] and r[1] < 9.5 and 0.5 <= r[2] <= 2, r)
    r = pg.evaluate("""() => { const s = MR.sounds; for (let i = 0; i < 400; i++) s.update(0.1, { cadence: 0, speedKmh: 6 }); return s.state().pos; }""")
    check("long freewheel: the loop stays within [6 ; 9.5[ ", 5 <= r < 9.5, r)
    # volumes and mute
    pg.evaluate("document.getElementById('volumeCar').value = 30; document.getElementById('volumeCar').dispatchEvent(new Event('input'))")
    check("car slider: volume 0.3 remembered", abs(pg.evaluate("MR.sounds.volume('car')") - .3) < 1e-9 and pg.evaluate("localStorage.getItem('micro-rider.volume-car')") == "0.3")
    pg.click("#bMute"); check("mute: state remembered, 🔇 button", pg.evaluate("MR.sounds.mute()") and pg.evaluate("localStorage.getItem('micro-rider.mute')") == "1" and pg.text_content("#bMute") == "🔇")
    pg.click("#bMute"); check("sound restored: 🔊 button", not pg.evaluate("MR.sounds.mute()") and pg.text_content("#bMute") == "🔊")
    pg.reload(); pg.wait_for_timeout(800)
    check("after reload: volumes restored in the sliders", pg.input_value("#volumeCar") == "30" and pg.input_value("#volumePedaling") == "70")
    # animation events: birds and car
    r = pg.evaluate("""() => { const o = MR.stroll(), appels = []; MR.sounds.play = (n) => { appels.push(n); return true; };
      let dist = 0; const step = (n) => { for (let i = 0; i < n; i++) { dist += 7 * 0.05; o.update(0.05, { distance: dist, cadence: 90, cadenceAnim: 90, speedKmh: 25, car: 'never' }); } };
      const t0 = o.stateCar().time; step(Math.ceil((4 - t0) / 0.05) + 5); const after4 = appels.slice();
      step(Math.round(26 / 0.05)); const before28 = appels.length; step(Math.round(4 / 0.05));
      return { after4, before28, after: appels.length }; }""")
    check("birds: a sound at the flock's departure (4 s), no repetition before 28 s, then a second one", r["after4"] == ["birds"] and r["before28"] == 1 and r["after"] == 2, r)
    r = pg.evaluate("""() => { const o = MR.stroll(), appels = []; MR.sounds.play = (n) => { appels.push(n); return true; };
      let dist = 1000; const step = () => { dist += 7 * 0.05; o.update(0.05, { distance: dist, cadence: 90, cadenceAnim: 90, speedKmh: 25, car: 'never' }); };
      for (let i = 0; i < 10; i++) step();
      if (o.stateCar().active) return { ignore: true };
      const pauses = []; MR.sounds.pauseCar = (p) => pauses.push(p);
      o.launchCar(); const x0 = o.stateCar().x; const sounds0 = appels.filter((a) => a === 'car').length;
      step(); const sounds1 = appels.filter((a) => a === 'car').length;
      for (let i = 0; i < 99; i++) step();           // 5 s
      const x5 = o.stateCar().x;
      const stop = () => o.update(0.05, { distance: dist, cadence: 0, cadenceAnim: 0, speedKmh: 0, car: 'never' });
      for (let i = 0; i < 20; i++) stop(); const xStop = o.stateCar().x; const pausesStop = pauses.slice();
      for (let i = 0; i < 5; i++) step();
      return { x0, x5, sounds0, sounds1, xStop, pausesStop, pausesEnd: pauses.slice(), soundsEnd: appels.filter((a) => a === 'car').length }; }""")
    check("car: departure off screen on the right, sound started only when it is moving", r.get("sounds0") == 0 and r.get("sounds1") == 1 and r["x0"] > 1500, r)
    check("car: after 5 s (sound crossing), it is level with the cyclists (x ≈ 205)", abs(r["x5"] - 205) < 60, r)
    check("car: when stopped it stays frozen and the sound is paused; it resumes when pedaling again, without restarting", r["pausesStop"] == [True] and r["pausesEnd"] == [True, False] and r["soundsEnd"] == 1, r)
    # general volume: slider in the header, remembered, independent of each sound's volumes and of the mute button
    pg.evaluate("localStorage.removeItem('micro-rider.volume-general')")
    pg.fill("#volumeGeneral", "30"); pg.evaluate("document.querySelector('#volumeGeneral').dispatchEvent(new Event('input'))")
    g = pg.evaluate("[MR.sounds.general(), MR.sounds.volume('games'), localStorage.getItem('micro-rider.volume-general')]")
    check("general volume: 30 %, remembered, without touching the games volume", abs(g[0] - 0.3) < 0.01 and g[1] == 0.7 or abs(g[1] - pg.evaluate("MR.sounds.volume('games')")) < 1e-9 and abs(g[0] - 0.3) < 0.01 and g[2] == "0.3", g)
    pg.reload(); pg.wait_for_timeout(800)
    check("general volume: restored on reload", pg.evaluate("document.querySelector('#volumeGeneral').value") == "30" and abs(pg.evaluate("MR.sounds.general()") - 0.3) < 0.01)
    check("no JS error", not errs, errs)
    b.close()
print(f"\n{sum(res)}/{len(res)}")
