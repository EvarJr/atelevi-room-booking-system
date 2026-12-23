# Phone: the package price table can fill the whole screen (needs the package that packages-flow creates).
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = bad = 0; fails = []
def check(n, c, x=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1; fails.append(f'{n} {x}')
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 375, 'height': 667}, has_touch=True, is_mobile=True); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    pg.goto(B + '/#/packages'); pg.wait_for_selector('.offers-grid')
    pg.get_by_role('button', name='See package prices').first.click(); pg.wait_for_selector('.pkg-value'); pg.wait_for_timeout(500)
    small = pg.locator('.pkg-value__scroll').first.bounding_box()['height']
    pg.get_by_role('button', name='Full screen').click(); pg.wait_for_timeout(400)
    box = pg.locator('.pkg-frame.is-full .pkg-value__scroll').bounding_box()
    check('the table fills the screen', box['height'] > small + 100 and box['height'] > 500, f'{small} -> {box}')
    check('the whole page is covered (nothing above it)', pg.evaluate("document.elementFromPoint(187, 30).closest('.pkg-frame') !== null"))
    pg.get_by_role('button', name='Close full screen').click(); pg.wait_for_timeout(300)
    check('closing returns to the window', pg.locator('.pkg-frame.is-full').count() == 0 and pg.locator('.pkg-value').count() >= 1)
    pg.get_by_role('button', name='Full screen').click(); pg.wait_for_timeout(300); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    check('Esc closes only the full screen view, not the window', pg.locator('.pkg-frame.is-full').count() == 0 and pg.locator('.pkg-value').count() >= 1)
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
