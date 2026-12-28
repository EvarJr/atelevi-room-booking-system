# Reports > Dates & lead time: which dates guests ask for and how early.
import urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
urllib.request.urlopen(B + '/__test/seed-inquiry').read()
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.goto(B + '/#/staff/reports'); pg.reload()
    pg.get_by_role('tab', name='Dates & lead time').click()
    pg.wait_for_selector('text=How early guests inquire', timeout=8000)
    check('lead time chart', pg.locator('text=Days between sending the inquiry and the check-in').count() == 1)
    check('top dates chart', pg.locator('text=Dates guests ask for most').count() == 1)
    check('record table has rows', pg.locator('.daily-table .table-row').count() >= 1)
    check('the seeded dates show', pg.locator('.daily-table').inner_text().count('10 Mar 2027') + pg.locator('.daily-table').inner_text().count('Mar 10, 2027') >= 1, pg.locator('.daily-table').inner_text()[:200])
    with pg.expect_download() as d: pg.get_by_role('button', name='Download CSV').click()
    check('csv file name', d.value.suggested_filename == 'atelevi-inquiry-dates.csv')
    check('no page errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
