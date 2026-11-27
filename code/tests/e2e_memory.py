import sys
from playwright.sync_api import sync_playwright
MOCK = open('/home/claude/mr/tests/mock_ble.js').read()
URL = "http://localhost:8765/code/micro-rider.html"
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 1400, "height": 900}); pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.add_init_script(MOCK); pg.goto(URL); pg.wait_for_timeout(1500)
    check("first launch: no device remembered", pg.text_content("#mTrainer") == "no" and pg.is_disabled("#oTrainer"))
    check("first launch: no automatic reconnection", pg.evaluate("window.__opts.length") == 0 and not pg.evaluate("MR.click.CK.connect"))
    # --- first connections through the picker list
    pg.evaluate("window.__next='hub'"); pg.click("#bTrainer"); pg.wait_for_timeout(800)
    pg.evaluate("window.__next='hr'"); pg.click("#bFc"); pg.wait_for_timeout(800)
    pg.evaluate("window.__next='click'"); pg.click("#bClick"); pg.wait_for_timeout(800)
    check("connections through the list: 3 picker requests", pg.evaluate("window.__opts.length") == 3, pg.evaluate("window.__opts.length"))
    check("remembered names displayed in the options", pg.text_content("#mTrainer") == "Zwift Hub" and pg.text_content("#mCardio") == "HW9 20937" and pg.text_content("#mClick") == "Zwift Click", (pg.text_content("#mTrainer"), pg.text_content("#mCardio")))
    # --- one-click reconnection, without the list
    pg.click("#bTrainer"); pg.wait_for_timeout(500)                       # disconnect
    check("deliberate trainer disconnection", pg.evaluate("bTrainer.className") == "conn")
    n = pg.evaluate("window.__opts.length"); pg.click("#bTrainer"); pg.wait_for_timeout(900)
    check("one-click reconnection: without reopening the picker list", pg.evaluate("window.__opts.length") == n and pg.evaluate("bTrainer.className") == "conn ok", (pg.evaluate("window.__opts.length"), n))
    check("log: reconnection to the remembered device", "Reconnecting to the remembered trainer" in pg.evaluate("logbook.textContent"))
    # --- reload: automatic reconnection of everything
    pg.goto(URL); pg.wait_for_timeout(3500)
    check("reload: trainer, heart rate and Click reconnected by themselves", pg.evaluate("[bTrainer.className, bFc.className, bClick.className]") == ["conn ok", "conn ok", "conn ok"], pg.evaluate("[bTrainer.className, bFc.className, bClick.className]"))
    check("reload: no picker list opened", pg.evaluate("window.__opts.length") == 0)
    j = pg.evaluate("logbook.textContent")
    check("log: authorized devices counted", "already authorised for this page: 3" in j, j[:400])
    # --- device absent: direct reconnection fails, the next click opens the list
    pg.click("#bTrainer"); pg.wait_for_timeout(500)
    pg.evaluate("localStorage.setItem('__fail', 'id-Zwift Hub')")
    pg.click("#bTrainer"); pg.wait_for_timeout(900)
    check("remembered device silent: clear message, no connection", pg.evaluate("bTrainer.className") == "conn" and "remembered device does not respond" in pg.inner_text("#info"), pg.inner_text("#info"))
    pg.evaluate("localStorage.removeItem('__fail')"); pg.evaluate("window.__next='hub'"); n = pg.evaluate("window.__opts.length")
    pg.click("#bTrainer"); pg.wait_for_timeout(900)
    check("next click: the picker list opens", pg.evaluate("window.__opts.length") == n + 1 and pg.evaluate("bTrainer.className") == "conn ok", (pg.evaluate("window.__opts.length"), n))
    # --- forget
    pg.evaluate("document.getElementById('optDevices').open = true")
    pg.click("#oTrainer"); pg.wait_for_timeout(100)
    check("forget: name erased", pg.text_content("#mTrainer") == "no" and pg.is_disabled("#oTrainer"))
    pg.click("#bTrainer"); pg.wait_for_timeout(400); n = pg.evaluate("window.__opts.length"); pg.click("#bTrainer"); pg.wait_for_timeout(900)
    check("after forgetting: the click reopens the list", pg.evaluate("window.__opts.length") == n + 1, (pg.evaluate("window.__opts.length"), n))
    # --- automatic reconnection setting
    pg.evaluate("document.getElementById('optDevices').open = true"); pg.uncheck("#btAuto"); pg.evaluate("Object.keys(localStorage).length"); pg.wait_for_timeout(300); pg.goto(URL); pg.wait_for_timeout(3000)
    check("automatic reconnection disabled: nothing connects", pg.evaluate("[bFc.className, bClick.className]") == ["conn", "conn"], pg.evaluate("[bFc.className, bClick.className]"))
    check("the box stays unticked after reload", not pg.evaluate("btAuto.checked"), pg.evaluate("[btAuto.checked, localStorage.getItem('micro-rider.btAuto'), Object.keys(localStorage)]"))
    # --- browser without getDevices
    pg.evaluate("localStorage.setItem('__nogd', '1')"); pg.evaluate("document.getElementById('optDevices').open = true"); pg.check("#btAuto"); pg.evaluate("Object.keys(localStorage).length"); pg.wait_for_timeout(300); pg.goto(URL); pg.wait_for_timeout(2000)
    check("without getDevices: information message, no crash", "cannot reconnect without asking again" in pg.text_content("#infoDevices") and "cannot find" in pg.evaluate("logbook.textContent"), pg.text_content("#infoDevices"))
    n = pg.evaluate("window.__opts.length"); pg.evaluate("window.__next='hr'"); pg.click("#bFc"); pg.wait_for_timeout(800)
    check("without getDevices: the click opens the list as before", pg.evaluate("window.__opts.length") == n + 1 and pg.evaluate("bFc.className") == "conn ok")
    check("none error JavaScript", not errs, errs)
    b.close()
print(sum(res), "OK,", len(res) - sum(res), "KO"); sys.exit(0 if all(res) else 1)
