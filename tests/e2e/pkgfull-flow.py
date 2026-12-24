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
    pg.evaluate("(() => { const e = document.querySelector('.pkg-frame.is-full .pkg-value__scroll'); e.scrollLeft = 200; e.scrollTop = 150 })()"); pg.wait_for_timeout(200)
    pin = pg.evaluate("(() => { const s = document.querySelector('.pkg-frame.is-full .pkg-value__scroll').getBoundingClientRect(), h = document.querySelector('.pkg-frame.is-full thead th:nth-child(2)').getBoundingClientRect(), c = document.querySelector('.pkg-frame.is-full tbody th').getBoundingClientRect(); return [Math.abs(h.top - s.top), Math.abs(c.left - s.left)] })()")
    check('the guest row and the Stay column stay pinned while scrolling', pin[0] < 4 and pin[1] < 4, str(pin))
    pg.screenshot(path='/tmp/pinned.png')
    pg.get_by_role('button', name='Close full screen').click(); pg.wait_for_timeout(300)
    check('closing returns to the window', pg.locator('.pkg-frame.is-full').count() == 0 and pg.locator('.pkg-value').count() >= 1)
    pg.get_by_role('button', name='Full screen').click(); pg.wait_for_timeout(300); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    check('Esc closes only the full screen view, not the window', pg.locator('.pkg-frame.is-full').count() == 0 and pg.locator('.pkg-value').count() >= 1)
    # the room-at-this-price view scrolls on a phone (it used to be stuck)
    pg.set_viewport_size({'width': 375, 'height': 560}); pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('.pkg-cell').click()"); pg.wait_for_selector('.pkg-stay'); pg.wait_for_timeout(400)
    dims = pg.evaluate("(() => { const e = document.querySelector('.pkg-stay'); e.scrollTop = 500; return [e.scrollHeight, e.clientHeight, e.scrollTop, getComputedStyle(e).overflowY] })()")
    check('the stay view scrolls down on a phone', dims[0] > dims[1] and dims[2] > 100 and dims[3] == 'auto', str(dims))
    card = pg.evaluate("(() => { const c = document.querySelector('.pkg-stay__card').getBoundingClientRect(), p = document.querySelector('.pkg-stay__photo').getBoundingClientRect(); return [c.width, p.width] })()")
    check('the photo stays inside its card', card[1] <= card[0] + 1, str(card))
    d = br.new_page(viewport={'width': 1440, 'height': 800})
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): d.route(pat, lambda r: r.abort())
    d.goto(B + '/#/packages'); d.wait_for_selector('.offers-grid'); d.get_by_role('button', name='See package prices').first.click(); d.wait_for_selector('.pkg-frame__btn')
    check('desktop: the price table has a Full screen button', d.locator('.pkg-frame__btn').is_visible())
    d.locator('.pkg-frame__btn').click(); d.wait_for_selector('.pkg-frame.is-full'); fb = d.locator('.pkg-frame.is-full').bounding_box()
    check('desktop: it fills the whole window', fb['width'] >= 1438 and fb['height'] >= 798, str(fb))
    d.keyboard.press('Escape'); d.wait_for_timeout(300)
    check('desktop: Escape leaves full screen and keeps the package open', d.locator('.pkg-frame.is-full').count() == 0 and d.locator('.pkg-frame').count() == 1)
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
