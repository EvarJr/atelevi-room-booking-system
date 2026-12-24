# The guide button can be dragged anywhere, stays where it is left, and a plain tap still opens the guide.
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = bad = 0; fails = []
def check(n, c, x=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1; fails.append(f'{n} {x}')
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 900, 'height': 760}); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    pg.goto(B + '/#/'); pg.wait_for_selector('.tour-fab', state='attached'); pg.wait_for_timeout(400)
    fab = pg.locator('.tour-fab'); b0 = fab.bounding_box(); cx, cy = b0['x'] + b0['width'] / 2, b0['y'] + b0['height'] / 2
    pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx + 60, cy - 200, steps=8); pg.mouse.move(300, 300, steps=6); pg.mouse.up(); pg.wait_for_timeout(200)
    b1 = fab.bounding_box()
    check('dragging moves the button', abs(b1['x'] - b0['x']) > 100 and abs(b1['y'] - b0['y']) > 100, f'{b0} -> {b1}')
    check('and does not open the guide', pg.locator('.tour-card').count() == 0)
    pg.mouse.move(b1['x'] + 5, b1['y'] + 5); pg.mouse.down(); pg.mouse.move(-500, -500, steps=5); pg.mouse.up(); pg.wait_for_timeout(200)
    b2 = fab.bounding_box()
    check('it cannot be dragged off the screen', b2['x'] >= 0 and b2['y'] >= 0, str(b2))
    pg.reload(); pg.wait_for_selector('.tour-fab', state='attached'); pg.wait_for_timeout(400)
    b3 = pg.locator('.tour-fab').bounding_box()
    check('it stays where it was left after a reload', abs(b3['x'] - b2['x']) < 2 and abs(b3['y'] - b2['y']) < 2, f'{b2} {b3}')
    pg.locator('.tour-fab').click(); pg.wait_for_timeout(500)
    check('a plain tap still opens the guide', pg.locator('.tour-card').count() == 1)
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
