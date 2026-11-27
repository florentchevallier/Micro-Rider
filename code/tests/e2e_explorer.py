# Zwift controls explorer (outils/explorer-zwift.html): with a fake Bluetooth device, log of services and messages.
from playwright.sync_api import sync_playwright
res = []
def check(n, c, d=""):
    res.append(bool(c)); print(("OK  " if c else "KO  ") + n + ("" if c else "   -> " + str(d)))
MOCK = """
(() => {
  const ev = () => { const l = {}; return { addEventListener: (n, f) => { (l[n] = l[n] || []).push(f); }, emit: (n, e) => (l[n] || []).forEach((f) => f(e)) }; };
  const dv = (a) => new DataView(Uint8Array.from(a).buffer);
  const mkChar = (uuid, p) => { const e = ev(); return Object.assign(e, { uuid, properties: Object.assign({ read: false, write: false, writeWithoutResponse: false, notify: false, indicate: false }, p),
    startNotifications: async () => {}, readValue: async () => dv([0x5a, 0x77, 0x69, 0x66, 0x74]), writeValueWithoutResponse: async (d) => { window.__ecrit = Array.from(d); }, writeValue: async (d) => { window.__ecrit = Array.from(d); } }); };
  const notification = mkChar('00000002-19ca-4651-86e5-fa29dcdd09d1', { notify: true }), ecr = mkChar('00000003-19ca-4651-86e5-fa29dcdd09d1', { writeWithoutResponse: true });
  const bat = mkChar('00002a19-0000-1000-8000-00805f9b34fb', { read: true, notify: true });
  const services = [{ uuid: '00000001-19ca-4651-86e5-fa29dcdd09d1', getCharacteristics: async () => [notification, ecr] }, { uuid: '0000180f-0000-1000-8000-00805f9b34fb', getCharacteristics: async () => [bat] }];
  const dev = Object.assign(ev(), { name: 'Zwift Ride (faux)', gatt: { connected: false, connect: async () => { dev.gatt.connected = true; return { getPrimaryServices: async () => services }; }, disconnect: () => { dev.gatt.connected = false; dev.emit('gattserverdisconnected', {}); } } });
  navigator.bluetooth = { requestDevice: async (o) => { window.__options = JSON.stringify(o); return dev; } };
  window.__send = (a) => notification.emit('characteristicvaluechanged', { target: { value: dv(a) } });
})();
"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.add_init_script(MOCK)
    pg.goto("file:///home/claude/mr/code/tools/explorer-zwift.html"); pg.wait_for_timeout(300)
    check("page loaded, steps not active before connection", pg.is_disabled("#bNext"))
    pg.click("#bConnect"); pg.wait_for_timeout(500)
    j = pg.text_content("#logbook")
    check("device and services listed in the log", "Zwift Ride (faux)" in j and "2 service(s)" in j and "zwift/2" in j and "properties: notify" in j, j[:600])
    check("\"RideOn\" sent to the write characteristic", pg.evaluate("window.__ecrit") == [0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e])
    check("default filters: Zwift names (not all devices)", '"filters"' in pg.evaluate("window.__options") and "acceptAllDevices" not in pg.evaluate("window.__options"))
    check("reading of the readable characteristic", "reading: 5a 77 69 66 74" in j, j[-400:])
    pg.click("#bNext"); pg.evaluate("__send([0x37, 0x08, 0x00, 0x10, 0x01])"); pg.evaluate("__send([0x23, 0x08, 0x96, 0x01, 0x12, 0x03, 0xaa, 0xbb, 0xcc])")
    pg.fill("#note", "I press the green one"); pg.press("#note", "Enter"); pg.wait_for_timeout(100)
    j = pg.text_content("#logbook")
    check("step marked in the log", "STEP 1" in j)
    check("Click message: hexadecimal + decoding (1:0 2:1)", "37 08 00 10 01" in j and "type 37 : 1:0 2:1" in j, j[-500:])
    check("message with a \"length\" field decoded (2:[aa bb cc])", "2:[aa bb cc]" in j and "1:150" in j, j[-500:])
    check("free note recorded", "NOTE: I press the green one" in j)
    check("message counter", "2 messages received" in pg.text_content("#num"))
    with pg.expect_download() as d: pg.click("#bDownload")
    t = open(d.value.path()).read()
    check("downloaded file: header + log", t.startswith("Micro-Rider · Zwift controls explorer") and "STEP 1" in t and "37 08 00 10 01" in t and d.value.suggested_filename.startswith("logbook-zwift-"), t[:200])
    # copy: modern clipboard refused (phone case) -> fallback to the old method
    pg.evaluate("navigator.clipboard.writeText = () => Promise.reject(new Error('Write permission denied.')); window.__copy = 0; document.execCommand = (c) => { window.__copy++; return true; }")
    pg.click("#bCopy"); pg.wait_for_timeout(200)
    check("copy refused by the browser: fallback to the old method, button \"Copied ✓\"", pg.evaluate("window.__copy") >= 1 and "Copied" in pg.text_content("#bCopy"), [pg.evaluate("window.__copy"), pg.text_content("#bCopy")])
    pg.click("#bDisconnect"); pg.wait_for_timeout(100); check("deliberate disconnection", "Disconnected" in pg.text_content("#logbook"))
    check("no JS error", not errs, errs); b.close()
print(f"\n{sum(res)}/{len(res)}")
