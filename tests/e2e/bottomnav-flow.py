# Phones: the pages are in a bottom bar that stays in place (no burger), except on the review page. Desktop keeps the top menu.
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
    check('there is no burger', pg.locator('.mobile-burger').count() == 0)
    tabs = pg.locator('.guest-tabs button'); labels = [tabs.nth(i).inner_text().strip() for i in range(tabs.count())]
    check('Home, Rooms and Explore are there', all(x in labels for x in ('Home', 'Rooms', 'Explore')), str(labels))
    check('the current page is marked', pg.locator('.guest-tabs button[aria-current=page]').get_attribute('data-tab') == 'rooms')
    nb = pg.locator('.guest-tabs').bounding_box(); check('the bar sits on the bottom edge', abs(nb['y'] + nb['height'] - 667) <= 1, str(nb))
    pg.wait_for_selector('.room-tile'); pg.mouse.wheel(0, 900); pg.evaluate('window.scrollTo(0, 500)'); pg.wait_for_timeout(100); pg.evaluate('window.scrollTo(0, 900)'); pg.wait_for_timeout(500)
    nb = pg.locator('.guest-tabs').bounding_box(); check('it stays in place while scrolling down', abs(nb['y'] + nb['height'] - 667) <= 1, str(nb))
    pg.evaluate('window.scrollTo(0, 300)'); pg.wait_for_timeout(400)
    nb = pg.locator('.guest-tabs').bounding_box(); check('and while scrolling up', abs(nb['y'] + nb['height'] - 667) <= 1, str(nb))
    pg.locator('.guest-tabs button[data-tab=explore]').click(); pg.wait_for_timeout(500)
    check('a tab opens its page', pg.evaluate('location.hash') == '#/explore' and pg.locator('.guest-tabs button[aria-current=page]').get_attribute('data-tab') == 'explore')
    pg.screenshot(path='/tmp/bottomnav.png')
    pg.evaluate("sessionStorage.setItem('atelevi-search-v1', JSON.stringify({checkIn:'2027-01-13',checkOut:'2027-01-15',adults:2,kids:[],rooms:1,guestsSeen:true}))")
    pg.goto(B + '/#/review'); pg.wait_for_timeout(800)
    check('the review page has no bottom bar', pg.locator('.guest-tabs').count() == 0)
    pg.goto(B + '/#/'); pg.wait_for_timeout(500)
    check('it is back on the home page', pg.locator('.guest-tabs').is_visible())
    d = br.new_page(viewport={'width': 1280, 'height': 800}); d.goto(B + '/#/rooms'); d.wait_for_selector('.desktop-nav'); d.wait_for_timeout(300)
    check('desktop keeps the top menu and shows no bottom bar', d.locator('.desktop-nav').is_visible() and not d.locator('.guest-tabs').is_visible())
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
