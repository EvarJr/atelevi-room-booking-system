# Phones: the five main pages are a bottom bar (no burger menu); it slides away on scroll down, returns on scroll up,
# is gone while reviewing a booking and while a window is open; desktop keeps the top menu. Needs the package that packages-flow creates.
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = bad = 0; fails = []
def check(n, c, x=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1; fails.append(f'{n} {x}')
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    pg = br.new_page(viewport={'width': 375, 'height': 667}, has_touch=True, is_mobile=True)
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    pg.goto(B + '/#/rooms'); pg.wait_for_selector('.guest-tabs'); pg.wait_for_timeout(500)
    tabs = pg.locator('.guest-tabs button')
    labels = [tabs.nth(i).inner_text().strip() for i in range(tabs.count())]
    check('five tabs with short names', labels == ['Home', 'Rooms', 'Packages', 'Transfers', 'Explore'], str(labels))
    check('every tab has an icon (Transfers: a van with a boat)', all(tabs.nth(i).locator('svg').count() >= 1 for i in range(tabs.count())) and tabs.nth(3).locator('svg').count() == 2)
    check('there is no burger menu', pg.locator('.menu-button').count() == 0 and pg.locator('.mobile-msg').is_visible())
    check('the current page is marked', 'on' in (tabs.nth(1).get_attribute('class') or '') and tabs.nth(1).get_attribute('aria-current') == 'page')
    box = pg.locator('.guest-tabs').bounding_box(); check('the bar sits on the bottom edge', abs(box['y'] + box['height'] - 667) < 2, str(box))
    tabs.nth(2).click(); pg.wait_for_selector('.offers-grid'); check('Packages opens Tour Packages', pg.evaluate('location.hash') == '#/packages')
    tabs.nth(3).click(); pg.wait_for_timeout(500); check('Transfers opens the transfers page', pg.evaluate('location.hash') == '#/transfers')
    pg.goto(B + '/#/services'); pg.wait_for_timeout(600); check('the old services address leads to a page that has something', pg.evaluate('location.hash') in ('#/transfers', '#/activities'))
    pg.goto(B + '/#/rooms'); pg.wait_for_selector('.room-tile'); pg.wait_for_timeout(400)
    pg.mouse.wheel(0, 900); pg.evaluate('window.scrollTo(0, 400)'); pg.wait_for_timeout(100); pg.evaluate('window.scrollTo(0, 700)'); pg.wait_for_timeout(500)
    check('it slides away while scrolling down', 'guest-tabs--hidden' in (pg.locator('.guest-tabs').get_attribute('class') or ''))
    hb = pg.locator('.site-header').bounding_box(); check('the top header slides away with it', hb['y'] + hb['height'] <= 2, str(hb))
    pg.evaluate('window.scrollTo(0, 560)'); pg.wait_for_timeout(500)
    hb = pg.locator('.site-header').bounding_box(); check('the top header returns on scrolling up', hb['y'] >= -1, str(hb))
    check('it comes back on scrolling up', 'guest-tabs--hidden' not in (pg.locator('.guest-tabs').get_attribute('class') or ''))
    pg.evaluate("sessionStorage.setItem('atelevi-search-v1', JSON.stringify({checkIn:'2027-01-13',checkOut:'2027-01-15',adults:2,kids:[],rooms:1}))")
    pg.goto(B + '/#/review'); pg.reload(); pg.wait_for_timeout(800)
    check('it is hidden while reviewing a booking', not pg.locator('.guest-tabs').is_visible() or 'guest-tabs--hidden' in (pg.locator('.guest-tabs').get_attribute('class') or ''))
    pg.goto(B + '/#/rooms'); pg.wait_for_selector('.room-tile'); pg.wait_for_timeout(400)
    pg.locator('.room-tile').first.get_by_role('button', name='Details', exact=True).click(); pg.wait_for_selector('.modal-backdrop'); pg.wait_for_timeout(300)
    check('it is hidden while a window is open', not pg.locator('.guest-tabs').is_visible())
    d = br.new_page(viewport={'width': 1280, 'height': 800}); d.goto(B + '/#/rooms'); d.wait_for_selector('.desktop-nav'); d.wait_for_timeout(300)
    check('desktop keeps the top menu and has no bottom bar', d.locator('.desktop-nav').is_visible() and not d.locator('.guest-tabs').is_visible())
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
