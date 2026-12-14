# Payments: the Cashier page counts the drawer and saves a Z-reading; Balances opens.
import time
import _en  # noqa: F401
NAME = 'Walk In ' + str(int(time.time()))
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
    pg.wait_for_selector('text=Add a booking by hand')
    check('balances page opens with the booking list', pg.locator('text=Every booking').count() >= 1)
    pg.get_by_role('button', name='Add a booking').click(); pg.get_by_label('Guest', exact=True).fill(NAME); pg.get_by_label('Check-in', exact=True).fill('2026-01-10'); pg.get_by_label('Check-out', exact=True).fill('2026-01-12'); pg.locator('.pay-form').first.get_by_label('Price charged (₱)').fill('3000')
    pg.get_by_role('button', name='Add booking').click(); pg.wait_for_timeout(700)
    pg.get_by_label('Search').fill(NAME); pg.wait_for_timeout(200)
    check('the typed-in booking is listed with its price', 'Total ₱3,000' in pg.locator('.bal-item').first.inner_text(), pg.locator('body').inner_text()[-300:])
    pg.locator('.bal-main').first.click(); pg.get_by_label('Amount received').fill('1000'); pg.get_by_role('button', name='Add payment').click(); pg.wait_for_timeout(600)
    check('payment recorded and the balance drops', 'received ₱1,000' in pg.locator('.bal-item').first.inner_text() and '₱2,000' in pg.locator('.bal-item').first.inner_text(), pg.locator('.bal-item').first.inner_text())
    pg.get_by_role('button', name='Mark verified').click(); pg.wait_for_timeout(500)
    check('it can be verified', 'Verified by' in pg.locator('.bal-item').first.inner_text())
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
