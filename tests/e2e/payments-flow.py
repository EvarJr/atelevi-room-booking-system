# Payments: the Cashier page counts the drawer and saves a Z-reading; Balances opens.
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
    pg.get_by_role('button', name='Cashier', exact=True).first.click(); pg.wait_for_selector('text=Z-reading')
    pg.get_by_label('Opening float').fill('500'); pg.get_by_label('Cash counted').fill('1200'); pg.get_by_role('button', name='Save Z-reading').click(); pg.wait_for_timeout(500)
    check('the Z-reading is saved and shows Over', 'Over' in pg.locator('body').inner_text())
    pg.get_by_role('button', name='Balances', exact=True).first.click(); pg.wait_for_selector('text=Every booking')
    check('balances page opens', pg.locator('text=Every booking').count() == 1 and pg.locator('text=Who booked').count() == 1)
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
