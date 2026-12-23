# Editing the dates or guests on the results page changes nothing until the guest presses Search rooms.
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
    pg.evaluate("sessionStorage.setItem('atelevi-search-v1', JSON.stringify({checkIn:'2027-01-13',checkOut:'2027-01-15',adults:3,kids:[],rooms:1}))")
    pg.goto(B + '/#/results'); pg.reload(); pg.wait_for_selector('.summary-bar--search')
    bar = pg.locator('.summary-bar--search')
    guests = lambda: bar.locator('button[data-tour="guests"] strong').inner_text()
    before = guests()
    bar.get_by_role('button', name='Guests').click()
    pg.get_by_role('button', name='Increase Adults').click(); pg.wait_for_timeout(500)
    check('the box shows the change', guests() != before, guests())
    check('no loading screen while editing', pg.locator('.loading-overlay, .page-loading').count() == 0)
    stored = pg.evaluate("JSON.parse(sessionStorage.getItem('atelevi-search-v1')||'{}').adults")
    check('nothing is applied yet', stored == 3, str(stored))
    pg.get_by_role('button', name='Apply guests').click()
    stored = pg.evaluate("JSON.parse(sessionStorage.getItem('atelevi-search-v1')||'{}').adults")
    check('closing the box still does not apply it', stored == 3, str(stored))
    bar.get_by_role('button', name='Search rooms').click(); pg.wait_for_timeout(800)
    stored = pg.evaluate("JSON.parse(sessionStorage.getItem('atelevi-search-v1')||'{}').adults")
    check('Search rooms applies it', stored == 4, str(stored))
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
