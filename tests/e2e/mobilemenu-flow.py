# Phones: the pages are in a burger menu at the top (no bottom bar); the header slides away on scroll down and returns on scroll up.
# Desktop keeps the top menu. Needs the package that packages-flow creates.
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
    pg.goto(B + '/#/rooms'); pg.wait_for_selector('.mobile-burger'); pg.wait_for_timeout(500)
    check('there is no bottom bar', pg.locator('.guest-tabs').count() == 0)
    check('the burger sits in the header next to the Messenger icon', pg.locator('.site-header .mobile-burger').is_visible() and pg.locator('.mobile-msg').is_visible())
    pg.locator('.mobile-burger').click(); pg.wait_for_selector('.mobile-menu')
    tabs = pg.locator('.mobile-menu > button[data-tab]')
    labels = [tabs.nth(i).inner_text().strip() for i in range(tabs.count())]
    check('every page is in the menu', labels == ['Home', 'Rooms', 'Packages', 'Transfers', 'Explore'], str(labels))
    check('the current page is marked', tabs.nth(1).get_attribute('aria-current') == 'page')
    check('the menu also has the Messenger button', pg.locator('.mobile-menu__msg').is_visible())
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200); check('Escape closes it', pg.locator('.mobile-menu').count() == 0)
    pg.locator('.mobile-burger').click(); pg.wait_for_selector('.mobile-menu'); pg.mouse.click(20, 300); pg.wait_for_timeout(200)
    check('a tap outside closes it', pg.locator('.mobile-menu').count() == 0)
    pg.locator('.mobile-burger').click(); pg.wait_for_selector('.mobile-menu'); pg.locator('.mobile-menu > button[data-tab]').nth(2).click(); pg.wait_for_selector('.offers-grid')
    check('Packages opens Tour Packages and the menu closes', pg.evaluate('location.hash') == '#/packages' and pg.locator('.mobile-menu').count() == 0)
    pg.locator('.mobile-burger').click(); pg.wait_for_selector('.mobile-menu'); pg.locator('.mobile-menu > button[data-tab]').nth(3).click(); pg.wait_for_timeout(500)
    check('Transfers opens the transfers page', pg.evaluate('location.hash') == '#/transfers')
    pg.goto(B + '/#/rooms'); pg.wait_for_selector('.room-tile'); pg.wait_for_timeout(400)
    pg.mouse.wheel(0, 900); pg.evaluate('window.scrollTo(0, 400)'); pg.wait_for_timeout(100); pg.evaluate('window.scrollTo(0, 700)'); pg.wait_for_timeout(500)
    hb = pg.locator('.site-header').bounding_box(); check('the header slides away while scrolling down', hb['y'] + hb['height'] <= 2, str(hb))
    pg.evaluate('window.scrollTo(0, 560)'); pg.wait_for_timeout(500)
    hb = pg.locator('.site-header').bounding_box(); check('the header returns on scrolling up', hb['y'] >= -1, str(hb))
    d = br.new_page(viewport={'width': 1280, 'height': 800}); d.goto(B + '/#/rooms'); d.wait_for_selector('.desktop-nav'); d.wait_for_timeout(300)
    check('desktop keeps the top menu and has no burger', d.locator('.desktop-nav').is_visible() and not d.locator('.mobile-burger').is_visible())
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
