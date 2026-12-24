"""Desktop: the price card stays in view, just below the header, while the guest scrolls the review page."""
import _en  # noqa
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = fail = 0
def check(n, c, x=''):
    global ok, fail
    if c: ok += 1
    else: fail += 1; print('FAIL', n, x)
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 700}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500)
    for _ in range(40):
        if pg.locator('.dp-title').first.inner_text() == 'January 2027': break
        pg.get_by_role('button', name='Next month').click(); pg.wait_for_timeout(120)
    for d in ('2027-01-10', '2027-01-12'): pg.locator(f'.calendar-grid button[aria-label^="{d}"]').first.click()
    pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card'); pg.wait_for_timeout(500)
    pg.get_by_role('button', name='Select room').first.click(); pg.wait_for_timeout(300); pg.evaluate("location.hash = '/review'")
    pg.wait_for_selector('.review-page .price-panel'); pg.wait_for_timeout(500)
    pg.evaluate("window.scrollTo(0, 700)"); pg.wait_for_timeout(500)
    box = pg.locator('.price-panel').bounding_box(); head = pg.locator('.site-header').bounding_box()
    check('after scrolling down the price card is still on screen, below the header', box['y'] >= head['y'] + head['height'] - 1 and box['y'] < 200, f'{box} {head}')
    check('its Send button is visible', pg.get_by_role('button', name='Send inquiry on Messenger').is_visible())
    check('no script errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {fail} failed')
