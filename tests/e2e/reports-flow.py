# Reports: business health, room calendars, and the Excel download.
import zipfile, io
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(accept_downloads=True, viewport={'width': 1280, 'height': 900}); pg = ctx.new_page()
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.get_by_role('button', name='Reports', exact=True).first.click(); pg.wait_for_selector('text=Money in and out')
    check('business tab shows the verdict and charts', pg.locator('svg.fin-chart').count() == 2 and pg.locator('.stat-card').count() >= 4)
    pg.get_by_label('Capital (₱)').fill('250000'); pg.get_by_role('button', name='Save capital').click(); pg.wait_for_timeout(500)
    check('capital saved and shown', 'Capital' in pg.locator('svg.fin-chart').nth(1).text_content() and '250,000' in pg.locator('svg.fin-chart').nth(1).text_content())
    pg.get_by_role('tab', name='Excel download').click(); pg.get_by_role('checkbox', name='Room calendars').check()
    pg.get_by_role('button', name='Preview', exact=True).click(); pg.wait_for_selector('.xl-table')
    check('preview shows sheet tabs and a table before download', pg.locator('.xl-tabs button').count() >= 3 and pg.locator('.xl-table tbody tr').count() >= 1)
    with pg.expect_download(timeout=20000) as d: pg.get_by_role('button', name='Download Excel').click()
    path = d.value.path(); z = zipfile.ZipFile(path); wb = z.read('xl/workbook.xml').decode()
    check('xlsx is a valid zip with the ticked sheets', 'Monthly summary' in wb and 'Payments' in wb and 'Stays' in wb, wb[:300])
    check('xlsx name', d.value.suggested_filename.endswith('.xlsx'))
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
