# Calendar: month grid, click a day for its details, switch to rooms view, move months.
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
    pg.get_by_role('button', name='Calendar', exact=True).first.click(); pg.wait_for_selector('.cal-month')
    check('a month of days is shown', pg.locator('.cal-cell:not(.is-blank)').count() >= 28)
    check('today is selected and the panel shows rooms occupied', 'rooms occupied' in pg.locator('.cal-panel').inner_text())
    pg.locator('.cal-cell:not(.is-blank)').nth(14).click(); pg.wait_for_timeout(150)
    check('clicking a day updates the panel', 'Free rooms' in pg.locator('.cal-panel').inner_text())
    h = pg.locator('.cal-nav h2').inner_text(); pg.get_by_role('button', name='Next month').click(); check('next month changes the heading', pg.locator('.cal-nav h2').inner_text() != h)
    pg.get_by_role('button', name='By room').click(); pg.wait_for_selector('table.rc-grid'); check('by-room grid opens', pg.locator('table.rc-grid tbody tr').count() >= 1)
    pg.get_by_role('button', name='Today').click(); pg.get_by_role('button', name='Month', exact=True).click(); check('back to month view', pg.locator('.cal-month').count() == 1)
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
