# Battleship: placement / shuffle, keyboard, shot and computer reply, undo, save, victory / score, new game.
from playwright.sync_api import sync_playwright
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))
URL = "http://localhost:8765/code/game-battleship.html"
def st(pg): return pg.evaluate("GAME.state()")
def wait_computer(pg):
    for _ in range(40):
        pg.wait_for_timeout(100)
        if st(pg)["state"] != "ia": return st(pg)
    return st(pg)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 700, "height": 1000}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(600)
    check("start: fleet placement, crosshair in the center", st(pg)["state"] == "placement" and st(pg)["slider"] == [4, 3], st(pg))
    f0 = pg.evaluate("JSON.stringify(GAME.match().fleet.j)")
    ch = False
    for _ in range(5):
        pg.keyboard.press("Backspace")
        if pg.evaluate("JSON.stringify(GAME.match().fleet.j)") != f0: ch = True; break
    check("Backspace (B) at placement: shuffles the player's fleet", ch)
    pg.keyboard.press("ArrowLeft"); check("the d-pad does not move the crosshair during placement", st(pg)["slider"] == [4, 3])
    pg.keyboard.press("Enter"); check("Enter (A): the game starts", st(pg)["state"] == "game")
    for _ in range(10): pg.keyboard.press("ArrowLeft"); pg.keyboard.press("ArrowUp")
    check("crosshair clamped at the top left", st(pg)["slider"] == [0, 0], st(pg))
    for _ in range(10): pg.keyboard.press("ArrowRight"); pg.keyboard.press("ArrowDown")
    check("crosshair clamped at the bottom right (8 rows × 6 columns)", st(pg)["slider"] == [7, 5], st(pg))
    pg.keyboard.press("Enter"); pg.wait_for_timeout(100)
    check("Enter: the shot is played", st(pg)["turns"] == 1, st(pg))
    s = wait_computer(pg)
    check("the computer replies; it is the player's turn again", s["state"] == "game" and pg.evaluate("GAME.match().turns[0].o !== null"), s)
    pg.keyboard.press("Enter"); pg.wait_for_timeout(100)
    check("firing twice at the same cell: refused", st(pg)["turns"] == 1)
    pg.reload(); pg.wait_for_timeout(600)
    check("save: the game resumes after reload", st(pg)["state"] == "game" and st(pg)["turns"] == 1, st(pg))
    pg.keyboard.press("Backspace"); pg.wait_for_timeout(100)
    check("Backspace: undoes the whole turn", st(pg)["turns"] == 0, st(pg))
    # victory: we prepare a game where only one shot is left to play
    pg.evaluate("""() => { const e = GAME.match(), cells = e.fleet.o.flatMap((b) => b.cells); const last = cells.pop();
      const free = []; for (let r = 0; r < 8; r++) for (let c = 0; c < 6; c++) if (!e.fleet.j.some((b) => b.cells.some((p) => p[0] === r && p[1] === c))) free.push([r, c]);
      cells.forEach((p, i) => e.turns.push({ j: p, o: free[i] })); window.__last = last; }""")
    d = pg.evaluate("window.__last")
    for _ in range(12): pg.keyboard.press("ArrowLeft"); pg.keyboard.press("ArrowUp")
    for _ in range(d[1]): pg.keyboard.press("ArrowRight")
    for _ in range(d[0]): pg.keyboard.press("ArrowDown")
    pg.keyboard.press("Enter"); pg.wait_for_timeout(200)
    s = st(pg)
    check("last ship sunk: victory, score +1", s["state"] == "end" and s["winner"] == 1 and s["score"]["v"] == 1, s)
    pg.keyboard.press("Backspace"); pg.wait_for_timeout(100)
    s = st(pg); check("undo the victory: the game resumes, score back to 0", s["state"] == "game" and s["winner"] == 0 and s["score"]["v"] == 0, s)
    pg.keyboard.press("Escape"); check("Esc: asks for confirmation", st(pg)["state"] == "confirm")
    pg.keyboard.press("Backspace"); check("Back: refused (no new match)", st(pg)["state"] == "game")
    pg.keyboard.press("Escape"); pg.keyboard.press("Enter"); pg.wait_for_timeout(100)
    s = st(pg); check("Enter: new game, back to placement", s["state"] == "placement" and s["turns"] == 0, s)
    # buttons drawn on the cabinet: a click on A starts the game
    pg.evaluate("localStorage.clear()")
    box = pg.locator("#panel").bounding_box()
    ax, ay = pg.evaluate("[PUPITRES.grand.a.x, PUPITRES.grand.a.y]")
    pg.mouse.click(box["x"] + box["width"] * ax / 1024, box["y"] + box["height"] * ay / 1536); pg.wait_for_timeout(200)
    check("click on the A button of the large-screen cabinet: the game starts", st(pg)["state"] == "game", st(pg))
    pg.screenshot(path="/tmp/bataille-e2e.png")
    check("no JS error", not errs, errs); b.close()
print(f"\n{sum(res)}/{len(res)}")
