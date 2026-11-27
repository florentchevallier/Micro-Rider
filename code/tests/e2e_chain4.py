# Chain Four: keyboard, cabinet buttons, opponent, undo, save, victory / score, new game.
from playwright.sync_api import sync_playwright
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))
URL = "http://localhost:8765/code/game-chain4.html"
def st(pg): return pg.evaluate("GAME.state()")
def wait_computer(pg):
    for _ in range(40):
        pg.wait_for_timeout(100)
        s = st(pg)
        if s["state"] != "ia" and not s["enFall"]: return s
    return st(pg)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 700, "height": 1000}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(600)
    check("screen: formats (square), central column at start", st(pg)["column"] == 3 and st(pg)["state"] == "game")
    pg.keyboard.press("ArrowLeft"); pg.keyboard.press("ArrowLeft"); pg.keyboard.press("ArrowRight")
    check("left / right: change the column", st(pg)["column"] == 2, st(pg))
    for _ in range(10): pg.keyboard.press("ArrowLeft")
    for _ in range(10): pg.keyboard.press("ArrowRight")
    check("the column stays inside the grid", st(pg)["column"] == 6)
    pg.keyboard.press("ArrowUp"); check("up: no effect in Chain Four", st(pg)["history"] == [])
    pg.keyboard.press("Enter"); pg.wait_for_timeout(100)
    check("Enter: the piece drops into the chosen column (6)", st(pg)["history"] == [6], st(pg))
    s = wait_computer(pg)
    check("the computer replies (2 moves, it is the player's turn again)", len(s["history"]) == 2 and s["turn"] == 1 and s["state"] == "game", s)
    pg.keyboard.press("Backspace"); pg.wait_for_timeout(150)
    check("Backspace: undoes the whole turn", st(pg)["history"] == [], st(pg))
    pg.keyboard.press("ArrowDown"); s = wait_computer(pg)
    check("down: also drops the piece", len(s["history"]) == 2, s)
    pg.reload(); pg.wait_for_timeout(700)
    s2 = st(pg)
    check("save: the game resumes after reload", s2["history"] == s["history"], (s["history"], s2["history"]))
    # controls drawn on the cabinet (d-pad, A, B, Start): clicks on the panel canvas
    pg.wait_for_function("window.PANEL !== undefined"); pg.wait_for_timeout(500)
    POS = {"left": (300, 977), "right": (380, 977), "up": (340, 940), "down": (340, 1015), "b": (644, 987), "a": (735, 987), "start": (549, 999), "select": (477, 999)}
    def tap(name):
        r = pg.evaluate("(() => { const b = document.getElementById('panel').getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; })()")
        x, y = POS[name]; pg.mouse.click(r[0] + x * r[2] / 1024, r[1] + y * r[3] / 1536)
    tap("right"); c0 = st(pg)["column"]; tap("left")
    check("cabinet d-pad: right then left move the column", st(pg)["column"] == c0 - 1, (c0, st(pg)["column"]))
    n0 = len(st(pg)["history"]); tap("a"); s = wait_computer(pg)
    check("button A: plays", len(s["history"]) == n0 + 2, s)
    tap("b"); pg.wait_for_timeout(150)
    check("button B : canceled", len(st(pg)["history"]) == n0, st(pg))
    tap("down"); s = wait_computer(pg)
    check("d-pad down: also drops the piece", len(s["history"]) == n0 + 2, s)
    tap("b"); pg.wait_for_timeout(150)
    tap("select"); check("Select: no effect", len(st(pg)["history"]) == n0 and st(pg)["state"] == "game")
    tap("start"); check("Start: asks for confirmation (like Esc)", st(pg)["state"] == "confirm")
    pg.keyboard.press("Backspace"); check("Back : refused", st(pg)["state"] == "game")
    # X / Z keys, and visual lighting of the held control
    pg.keyboard.down("ArrowLeft"); pg.wait_for_timeout(60)
    cvs = pg.evaluate("(() => { const c = document.getElementById('panel'); return c.toDataURL().length; })()")
    pg.screenshot(path="/tmp/chain4_gauche.png"); pg.keyboard.up("ArrowLeft")
    pg.keyboard.press("x"); s = wait_computer(pg); check("key X = A: plays", len(s["history"]) == n0 + 2, s)
    pg.keyboard.press("z"); pg.wait_for_timeout(150); check("key Z = B: canceled", len(st(pg)["history"]) == n0, st(pg))
    # new game with confirmation
    pg.keyboard.press("Escape"); check("Esc: asks for confirmation", st(pg)["state"] == "confirm")
    pg.keyboard.press("Backspace"); check("Back: refused, the match continues", st(pg)["state"] == "game" and len(st(pg)["history"]) == n0)
    pg.keyboard.press("Escape"); pg.keyboard.press("Enter"); pg.wait_for_timeout(100)
    check("Esc then Enter: new game", st(pg)["history"] == [] and st(pg)["state"] == "game")
    # player victory: prepared game (0,0,1,1,2,2 -> he plays 3)
    pg.evaluate("localStorage.setItem('micro-rider.game.chain4', JSON.stringify({v:1,history:[0,0,1,1,2,2]}))"); pg.reload(); pg.wait_for_timeout(600)
    for _ in range(3): pg.keyboard.press("ArrowLeft")
    pg.keyboard.press("ArrowRight"); pg.keyboard.press("ArrowRight"); pg.keyboard.press("ArrowLeft"); pg.keyboard.press("ArrowLeft"); pg.keyboard.press("ArrowLeft")
    c = st(pg)["column"]
    for _ in range(3 - c): pg.keyboard.press("ArrowRight")
    for _ in range(c - 3): pg.keyboard.press("ArrowLeft")
    pg.keyboard.press("Enter"); pg.wait_for_timeout(900)
    s = st(pg)
    check("victory: state \"over\", winner = player, score 1-0", s["state"] == "end" and s["winner"] == 1 and s["score"]["v"] == 1, s)
    pg.screenshot(path="/tmp/chain4_fin.png")
    pg.keyboard.press("Backspace"); pg.wait_for_timeout(150); s = st(pg)
    check("undo after the victory: the game resumes, the score is corrected", s["state"] == "game" and s["winner"] == 0 and s["score"]["v"] == 0, s)
    pg.keyboard.press("Enter"); pg.wait_for_timeout(900); s = st(pg)
    check("replay the winning move: score 1-0 again", s["state"] == "end" and s["score"]["v"] == 1, s)
    pg.reload(); pg.wait_for_timeout(600); s = st(pg)
    check("after reload: finished game and score kept", s["state"] == "end" and s["score"]["v"] == 1, s)
    pg.keyboard.press("Enter"); pg.wait_for_timeout(100)
    check("Enter on the end screen: new game", st(pg)["history"] == [] and st(pg)["state"] == "game")
    # resume "while thinking": the computer plays on its own
    pg.evaluate("localStorage.setItem('micro-rider.game.chain4', JSON.stringify({v:1,history:[3]}))"); pg.reload(); pg.wait_for_timeout(1500)
    check("game resumed on the computer's turn: it plays", len(st(pg)["history"]) == 2 and st(pg)["state"] == "game", st(pg))
    # column full
    pg.evaluate("localStorage.setItem('micro-rider.game.chain4', JSON.stringify({v:1,history:[0,0,0,0,0,0]}))"); pg.reload(); pg.wait_for_timeout(600)
    for _ in range(3): pg.keyboard.press("ArrowLeft")
    pg.keyboard.press("Enter"); pg.wait_for_timeout(200)
    check("full column: refused, nothing drops", len(st(pg)["history"]) == 6 and not st(pg)["enFall"], st(pg))
    # + and - stay free (gears): not captured by the games
    pg.keyboard.press("+"); check("\"+\" is not a game key", len(st(pg)["history"]) == 6)
    pg.screenshot(path="/tmp/chain4.png")
    check("no JS error", not errs, errs)
    b.close()
print(f"\n{sum(res)}/{len(res)}")
