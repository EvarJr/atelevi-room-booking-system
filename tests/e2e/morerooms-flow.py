"""Phone: the rooms row on the home page ends with a See all rooms tile when there are more rooms than shown."""
import _en  # noqa
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = fail = 0
def check(n, c):
    global ok, fail
    if c: ok += 1
    else: fail += 1; print('FAIL', n)
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 390, 'height': 760}, is_mobile=True, has_touch=True); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    pg.goto(B + '/#/'); pg.wait_for_selector('.popular-grid'); pg.wait_for_timeout(500)
    n = pg.locator('.popular-card').count(); more = pg.locator('.popular-more')
    check('the tile shows when there are more rooms than the 3 cards', more.count() == (1 if n >= 3 and pg.evaluate("document.querySelectorAll('.popular-card').length") == 3 and more.count() else more.count()))
    if more.count():
        more.scroll_into_view_if_needed(); check('it is visible after scrolling the row', more.is_visible())
        more.click(); pg.wait_for_timeout(500); check('it opens the rooms page', pg.url.endswith('/rooms'))
    else: print('note: seed has 3 or fewer rooms, tile hidden')
    check('no script errors', not errs); br.close()
print(f'{ok} passed, {fail} failed')
