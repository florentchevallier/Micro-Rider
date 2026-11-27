# Workouts folder: choice (picker mock with a real OPFS folder), list with subfolders, remembered after reload.
from playwright.sync_api import sync_playwright
MOCK = open('/home/claude/mr/tests/mock_ble.js').read()
ZWO = '<workout_file><name>Interne</name><workout><Warmup Duration="300" PowerLow="0.4" PowerHigh="0.7"/><SteadyState Duration="120" Power="0.9"/></workout></workout_file>'
SHIM = """(() => { let _D; const opfs = async () => { const r = await navigator.storage.getDirectory(); return r.getDirectoryHandle('workouts'); };
  Object.defineProperty(window, 'Folder', { configurable: true, get() { return _D; }, set(v) { _D = v;
    v.choose = async () => { const h = await opfs(); localStorage.setItem('__poignee', '1'); return h; };
    v.restore = async () => localStorage.getItem('__poignee') ? await opfs() : null; } }); })();"""
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))
URL = "http://localhost:8765/code/micro-rider.html"
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1400, "height": 900}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script(MOCK); pg.add_init_script(SHIM); pg.goto(URL); pg.wait_for_timeout(1500)
    check("folder button visible, no \"other folder\" before the choice", pg.is_visible("#bFolder") and not pg.is_visible("#bFolderOther"))
    pg.evaluate("""async (zwo) => {
      const racine = await navigator.storage.getDirectory(); try { await racine.removeEntry('workouts', {recursive:true}); } catch(e) {}
      const d = await racine.getDirectoryHandle('workouts', {create:true}), s = await d.getDirectoryHandle('Sufferfest', {create:true}), c = await d.getDirectoryHandle('.cache', {create:true});
      const write = async (dir, name, txt) => { const f = await dir.getFileHandle(name, {create:true}); const w = await f.createWritable(); await w.write(txt); await w.close(); };
      await write(s, 'The Hunted.zwo', zwo); await write(d, 'Easy.zwo', zwo); await write(d, 'notes.txt', 'x'); await write(c, 'cache.zwo', zwo); await write(d, 'Broken.zwo', '<not xml');
    }""", ZWO)
    pg.click("#bFolder"); pg.wait_for_timeout(1200)
    names = pg.evaluate("[...document.querySelectorAll('#workout optgroup option')].map(o=>o.textContent)")
    check("list: subfolders traversed, sorted, .txt and hidden folder ignored", names == ["Broken", "Easy", "Sufferfest / The Hunted"], names)
    check("group \"Folder: seances\"", pg.evaluate("document.querySelector('#workout optgroup').label") == "Folder: workouts")
    check("buttons: re-read and other folder", "workouts" in pg.inner_text("#bFolder") and pg.is_visible("#bFolderOther"), pg.inner_text("#bFolder"))
    pg.select_option("#workout", "folder:Sufferfest/The Hunted.zwo"); pg.wait_for_timeout(500)
    check("workout from the folder loaded (name = path)", pg.evaluate("MR.player.workout && MR.player.workout.name") == "Sufferfest / The Hunted", pg.evaluate("MR.player.workout && MR.player.workout.name"))
    pg.select_option("#workout", "folder:Broken.zwo"); pg.wait_for_timeout(500)
    check("invalid file: error message, back to \"free\"", "Broken" in pg.inner_text("#info") and pg.input_value("#workout") == "", pg.inner_text("#info"))
    pg.select_option("#workout", "folder:Easy.zwo"); pg.wait_for_timeout(500)
    # reload: the folder is found again (IndexedDB) and the last workout resumed
    pg.wait_for_timeout(500); pg.goto(URL); pg.wait_for_timeout(2500)
    names = pg.evaluate("[...document.querySelectorAll('#workout optgroup option')].map(o=>o.textContent)")
    check("after reload: folder found without a new choice", len(names) == 3, names)
    check("after reload: last workout of the folder resumed", pg.input_value("#workout") == "folder:Easy.zwo" and pg.evaluate("MR.player.workout && MR.player.workout.name") == "Easy", (pg.input_value("#workout"), pg.evaluate("MR.player.workout && MR.player.workout.name")))
    # new file added -> click on ↻
    pg.evaluate("""async (zwo) => { const r = await navigator.storage.getDirectory(), d = await r.getDirectoryHandle('workouts'); const f = await d.getFileHandle('Zebra.zwo', {create:true}); const w = await f.createWritable(); await w.write(zwo); await w.close(); }""", ZWO)
    pg.click("#bFolder"); pg.wait_for_timeout(800)
    check("↻: the new file appears, the selection is kept", pg.evaluate("document.querySelectorAll('#workout optgroup option').length") == 4 and pg.input_value("#workout") == "folder:Easy.zwo")
    check("\"Load a file…\" still present", pg.is_visible(".file button"))
    check("no JS error", not errs, errs)
    b.close()
print(f"\n{sum(res)}/{len(res)}")
