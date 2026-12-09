# Change log filters mixed with AND / OR / XOR.
import _en  # noqa: F401
import urllib.request
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(n, c, x=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1; fails.append(f'{n} {x}')
urllib.request.urlopen(B + '/__test/seed-inquiry').read()
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    pg = br.new_page(viewport={'width': 1280, 'height': 1000}); pg.on('pageerror', lambda e: errs.append(str(e)))
    for u in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(u, lambda r: r.abort())
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    # make two kinds of log rows: a status change and a maintenance toggle
    pg.get_by_role('button', name='Inquiries').first.click(); pg.wait_for_selector('text=BQ-'); pg.locator('text=BQ-').first.click(); pg.wait_for_selector('.inq-status')
    pg.locator('.inq-status select').select_option('Replied'); pg.get_by_role('button', name='Save status').click(); pg.wait_for_timeout(800)
    pg.get_by_role('button', name='Close').first.click() if pg.get_by_role('button', name='Close').count() else pg.keyboard.press('Escape')
    pg.get_by_role('button', name='Change log').first.click(); pg.wait_for_selector('.audit-table')
    total = pg.locator('.audit-table .gt-row').count(); check('log lists rows', total >= 2, str(total))
    pg.get_by_role('button', name='Add a filter').click()
    pg.get_by_label('Filter 1 field').select_option('what'); pg.get_by_label('Filter 1 value').select_option('inquiry.status')
    n_status = pg.locator('.audit-table .gt-row').count(); check('one filter narrows to that action', 0 < n_status < total, f'{n_status}/{total}')
    check('a plain-English line says what is shown', 'What is Changed an inquiry status' in pg.inner_text('.log-sentence'), pg.inner_text('.log-sentence'))
    pg.get_by_role('button', name='Add another filter').click()
    pg.get_by_label('Filter 2 field').select_option('what'); pg.get_by_label('Filter 2 value').select_option('staff.sign-in')
    check('AND of two different actions shows nothing', pg.locator('.audit-table .gt-row').count() == 0 and 'No action matches' in pg.inner_text('body'))
    pg.get_by_role('button', name='OR', exact=True).click()
    check('OR shows both kinds', pg.locator('.audit-table .gt-row').count() >= n_status + 1, str(pg.locator('.audit-table .gt-row').count()))
    pg.get_by_role('button', name='XOR', exact=True).click()
    check('XOR of two disjoint actions equals OR', pg.locator('.audit-table .gt-row').count() >= n_status + 1)
    pg.get_by_label('Filter 2 field').select_option('what'); pg.get_by_label('Filter 2 value').select_option('inquiry.status')
    check('XOR of the same filter twice shows nothing', pg.locator('.audit-table .gt-row').count() == 0)
    pg.get_by_role('button', name='AND', exact=True).click()
    check('AND of the same filter twice equals one', pg.locator('.audit-table .gt-row').count() == n_status)
    pg.get_by_role('button', name='Clear filters').click(); check('clearing shows everything again', pg.locator('.audit-table .gt-row').count() == total)
    check('no page errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
