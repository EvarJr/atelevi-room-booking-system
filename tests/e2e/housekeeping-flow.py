# Housekeeping and linens: every staff member can see turnovers and keep stock; the numbers add up.
import urllib.request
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
    pg.get_by_role('button', name='Housekeeping', exact=True).first.click(); pg.get_by_role('tab', name='Table').click(); pg.wait_for_selector('[aria-label="Cleaning summary"]')
    check('housekeeping opens with its summary and a range filter', pg.get_by_role('button', name='Next 7 days').count() == 1 and pg.locator('.attention__tile').count() == 4)
    pg.get_by_role('button', name='All upcoming').click(); pg.wait_for_timeout(200)
    check('it shows turnovers or says there are none', pg.locator('.hk-row:not(.hk-head)').count() > 0 or 'No checkouts' in pg.locator('body').inner_text())
    # stock
    pg.get_by_role('button', name='Linens and stock', exact=True).first.click(); pg.wait_for_selector('[aria-label="Stock summary"]')
    pg.get_by_role('button', name='Add item').first.click()
    d = pg.get_by_role('dialog'); d.get_by_label('Item', exact=True).fill('Bath towels'); d.get_by_label('Category').fill('Linens'); d.get_by_label('Where it is kept').fill('Linen closet')
    d.get_by_label('On hand now').fill('24'); d.get_by_label('Par level').fill('12'); d.get_by_role('button', name='Add item').click(); pg.wait_for_timeout(500)
    row = pg.locator('.st-row:not(.st-head)').first
    check('the item is listed as OK', 'Bath towels' in row.inner_text() and '24' in row.inner_text() and 'OK' in row.inner_text())
    row.get_by_role('button', name='Adjust').click(); d = pg.get_by_role('dialog'); d.get_by_role('button', name='Stock out').click(); d.get_by_label('How many').fill('18'); d.get_by_label('Note (optional)').fill('to laundry'); d.get_by_role('button', name='Update stock').click(); pg.wait_for_timeout(500)
    row = pg.locator('.st-row:not(.st-head)').first
    check('taking 18 out leaves 6 and marks it Low', '6' in row.inner_text() and 'Low' in row.inner_text(), row.inner_text())
    check('the change is in the log', 'to laundry' in pg.locator('section[aria-label="Recent changes"]').inner_text())
    row.get_by_role('button', name='Adjust').click(); d = pg.get_by_role('dialog'); d.get_by_role('button', name='Stock out').click(); d.get_by_label('How many').fill('9'); d.get_by_role('button', name='Update stock').click(); pg.wait_for_timeout(500)
    check('taking out more than is there is refused', 'Only 6' in pg.locator('body').inner_text())
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
