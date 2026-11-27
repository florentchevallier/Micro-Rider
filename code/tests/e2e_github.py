# .zwo workouts of a GitHub repository: button, list (mocked API), group in the list, lazy loading, memory, errors.
from playwright.sync_api import sync_playwright
URL = "http://localhost:8765/code/micro-rider.html"
ok = ko = 0
def check(name, cond, detail=""):
    global ok, ko
    if cond: ok += 1; print("OK ", name)
    else: ko += 1; print("KO ", name, "->", detail)
ZWO = "<workout_file><name>Test Pyramid</name><workout><Warmup Duration='120' PowerLow='0.5' PowerHigh='0.75'/><SteadyState Duration='300' Power='0.9'/><Cooldown Duration='60' PowerLow='0.7' PowerHigh='0.4'/></workout></workout_file>"
TREE = {"tree": [{"path": "Active_Recovery.zwo", "type": "blob"}, {"path": "Sufferfest - There Is No Try (joth).zwo", "type": "blob"}, {"path": "README.md", "type": "blob"}, {"path": "folder", "type": "tree"}]}
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); errs = []; reqs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    def api(route):
        reqs.append(route.request.url); route.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=__import__("json").dumps(TREE))
    def raw(route):
        reqs.append(route.request.url); route.fulfill(status=200, content_type="text/plain", headers={"access-control-allow-origin": "*"}, body=ZWO)
    pg.route("https://api.github.com/**", api); pg.route("https://raw.githubusercontent.com/**", raw)
    pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(1000)
    pg.evaluate("document.querySelector('#bSettings').click()"); pg.wait_for_timeout(200)
    check("\"Zwift workouts (GitHub)\" button present", pg.is_visible("#bGithub") and "GitHub" in pg.inner_text("#bGithub"))
    pg.click("#bGithub"); pg.wait_for_timeout(600)
    opts = pg.evaluate("[...document.querySelectorAll('#workout optgroup option')].map(o => o.textContent)")
    check("list: only the .zwo files, without the extension, in a GitHub group", opts == ["Active_Recovery", "Sufferfest - There Is No Try (joth)"], opts)
    check("group named after the repository", "bdcheung/zwift_workouts" in pg.evaluate("document.querySelector('#workout optgroup').label"))
    check("a single API call, no download before the choice", len(reqs) == 1 and "api.github.com" in reqs[0], reqs)
    check("button: counter displayed", "(2)" in pg.inner_text("#bGithub"), pg.inner_text("#bGithub"))
    pg.select_option("#workout", "github:Sufferfest - There Is No Try (joth).zwo"); pg.wait_for_timeout(600)
    check("choice: file downloaded (encoded name) and workout loaded", len(reqs) == 2 and "Sufferfest%20-%20There%20Is%20No%20Try%20(joth).zwo" in reqs[1] and pg.evaluate("MR.player.workout && MR.player.workout.name") != "", reqs)
    check("workout read: 8 min (120 + 300 + 60 s)", pg.evaluate("Math.round(MR.player.workout.duration)") == 480, pg.evaluate("MR.player.workout && MR.player.workout.duration"))
    check("displayed name = file name", pg.evaluate("document.querySelector('#workout').selectedOptions[0].textContent") == "Sufferfest - There Is No Try (joth)")
    pg.reload(); pg.wait_for_timeout(1500)
    check("reload: list remembered and GitHub workout reloaded", pg.evaluate("document.querySelectorAll('#workout optgroup option').length") == 2 and pg.evaluate("MR.player.workout && Math.round(MR.player.workout.duration)") == 480)
    # network errors: rate limit
    pg.unroute("https://api.github.com/**"); pg.route("https://api.github.com/**", lambda r: r.fulfill(status=403, body="{}", headers={"access-control-allow-origin": "*"}))
    pg.evaluate("document.querySelector('#bSettings').getAttribute('aria-expanded') === 'true' || document.querySelector('#bSettings').click()"); pg.click("#bGithub"); pg.wait_for_timeout(600)
    check("rate limit: clear message, button reusable", "rate limit" in pg.inner_text("#info") and not pg.is_disabled("#bGithub"), pg.inner_text("#info"))
    check("no JS error", not errs, errs)
    b.close()
print(f"\n{ok}/{ok+ko}")
