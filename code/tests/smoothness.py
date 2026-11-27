import sys
from playwright.sync_api import sync_playwright
MOCK = open('/home/claude/mr/tests/mock_ble.js').read()
FTMS = "[0x44,0x00,0xC4,0x09,0xA0,0x00,0xFA,0x00]"
JS = """() => new Promise(r => { const d=[]; let last=null, n=0; const t0=performance.now();
  function f(t){ const x = MR.values().distance; if(last!==null) d.push(x-last); last=x; if(t-t0<4000) requestAnimationFrame(f); else r(d); }
  requestAnimationFrame(f); })"""
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1400,'height':900}); pg.add_init_script(MOCK)
    pg.goto('file:///home/claude/mr/code/micro-rider.html'); pg.wait_for_timeout(2000)
    pg.evaluate("window.__next='hub'"); pg.click('#bTrainer'); pg.wait_for_timeout(800)
    pg.evaluate(f"setInterval(()=>__m.emit(__m.bike,{FTMS}), 1000)"); pg.wait_for_timeout(6000)
    d = pg.evaluate(JS)
    nz = sum(1 for x in d if x <= 1e-9); n=len(d); avg=sum(d)/n
    var=(sum((x-avg)**2 for x in d)/n)**.5
    mx=max(d)
    print(f"{n} frames in 4 s ({n/4:.0f}/s) ; images without advance : {nz} ({100*nz/n:.0f} %) ; mean advance {avg*1000:.1f} mm ; std dev/mean {var/avg:.2f} ; max/mean {mx/avg:.1f}")
    b.close()
