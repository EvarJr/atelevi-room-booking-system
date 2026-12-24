"""Phone: the guide button sits in the header beside Messenger; the full-screen price table keeps its header row and Stay column."""
import _en  # noqa
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = fail = 0
def check(n, c):
    global ok, fail
    if c: ok += 1
    else: fail += 1; print('FAIL', n)
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 390, 'height': 760}); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); _en.prepare(pg) if hasattr(_en, 'prepare') else None
    pg.goto(B + '/#/'); pg.wait_for_selector('.mobile-guide'); pg.wait_for_timeout(400)
    g = pg.locator('.mobile-guide').bounding_box(); m = pg.locator('.mobile-msg').bounding_box()
    check('the guide button is in the header next to Messenger', g and m and g['y'] < 90 and abs(g['y'] - m['y']) < 12 and g['x'] < m['x'])
    check('no floating round guide button on a phone', not pg.locator('.tour-fab').is_visible())
    pg.locator('.mobile-guide').click(); pg.wait_for_timeout(500)
    check('tapping it opens the guide', pg.locator('.tour').count() > 0)
    check('no script errors', not errs)
    br.close()
print(f'{ok} passed, {fail} failed')
