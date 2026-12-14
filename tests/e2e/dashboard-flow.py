# Dashboard: figures, period switch, and the "make the numbers true" list.
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.get_by_role('button', name='Dashboard', exact=True).first.click(); pg.wait_for_selector('.ex-tiles')
    check('the tiles are shown', pg.locator('.ex-tile').count() >= 8)
    check('today panel and make-the-numbers-true card', pg.locator('text=Make the Numbers True').count() == 1 and pg.locator('text=Live Room Availability').count() == 1)
    pg.get_by_role('button', name='Last 30 Days').click(); pg.wait_for_timeout(200)
    check('switching period keeps the tiles', pg.locator('.ex-tile').count() >= 8 and 'Last 30 Days' in pg.locator('.ex-filter b').inner_text())
    pg.get_by_role('button', name='Custom Date').click(); check('custom date shows two date fields', pg.locator('.ex-custom input').count() == 2)
    pg.get_by_text('How these figures are worked out').click(); check('definitions open', pg.locator('.ex-how li').first.is_visible())
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
