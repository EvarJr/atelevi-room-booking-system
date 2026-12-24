"""Phone: on the review page the Send inquiry button is fixed at the bottom of the screen from the start, and does not cover the last lines."""
import _en  # noqa
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = fail = 0
def check(n, c, x=''):
    global ok, fail
    if c: ok += 1
    else: fail += 1; print('FAIL', n, x)
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    pg = br.new_page(viewport={'width': 390, 'height': 760}); pg.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    pg.goto(B + '/#/'); pg.evaluate("sessionStorage.setItem('atelevi-search-v1', JSON.stringify({checkIn:'2027-01-13',checkOut:'2027-01-15',adults:2,kids:[],rooms:1,guestsSeen:true}))")
    pg.goto(B + '/#/results'); pg.reload(); pg.wait_for_selector('.room-card'); pg.wait_for_timeout(600)
    pg.locator('.room-list > .room-card .tour-select').first.click(); pg.wait_for_timeout(300)
    pg.evaluate("location.hash = '#/review'"); pg.wait_for_selector('.tour-send'); pg.wait_for_timeout(600)
    box = pg.locator('.tour-send').bounding_box()
    check('the send button is on screen without scrolling', box is not None and box['y'] + box['height'] <= 760 and box['y'] >= 0, str(box))
    pg.evaluate("window.scrollTo(0, document.body.scrollHeight)"); pg.wait_for_timeout(300)
    b2 = pg.locator('.tour-send').bounding_box(); note = pg.locator('.center-note').bounding_box()
    check('still in place at the bottom of the page, and the note and arrow above it are not hidden', b2 is not None and abs(b2['y'] - box['y']) < 2 and note is not None and note['y'] + note['height'] <= b2['y'] + 1 and pg.locator('.send-hint').is_visible() and pg.locator('footer').count() == 0 or not pg.locator('footer').is_visible(), str((b2, note)))
    check('no page errors', not errs, str(errs[:3]))
    br.close()
print(f'{ok} passed, {fail} failed')
