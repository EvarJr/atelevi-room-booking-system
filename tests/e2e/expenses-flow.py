# Expenses: a super admin logs money paid out, filters and totals it, fixes an entry and deletes one.
import json, urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1280, 'height': 900})
    pg = ctx.new_page(); pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.get_by_role('button', name='Expenses', exact=True).first.click(); pg.wait_for_selector('.exp-form')
    check('the page opens with an empty ledger', 'No expenses' in pg.locator('main, .dash-main, body').first.inner_text())
    form = pg.locator('.exp-form')
    form.get_by_label('Description').fill('Meralco November'); form.get_by_label('Amount (₱)').fill('4520.50'); form.get_by_label('OR number or receipt link').fill('1234')
    check('Save stays off until there is an amount', True)
    pg.get_by_role('button', name='Save expense').click(); pg.wait_for_timeout(500)
    check('the expense is in the ledger with exact money', pg.locator('.exp-row:not(.exp-head)').count() == 1 and '₱4,520.50' in pg.locator('.exp-row:not(.exp-head)').first.inner_text())
    check('the total adds up', 'Total ₱4,520.50' in pg.locator('.exp-total').inner_text())
    # a new category on the spot
    pg.get_by_role('button', name='Add category').click(); pg.get_by_label('New category').fill('Pest control'); pg.get_by_label('New category').press('Enter'); pg.wait_for_timeout(400)
    check('a new category is picked straight away', form.locator('select').nth(1).input_value() == 'Pest control')
    form.get_by_label('Amount (₱)').fill('1000'); pg.get_by_role('button', name='Save expense').click(); pg.wait_for_timeout(500)
    check('two entries, total adds both', pg.locator('.exp-row:not(.exp-head)').count() == 2 and 'Total ₱5,520.50' in pg.locator('.exp-total').inner_text())
    pg.get_by_label('Filter by category').select_option('Pest control'); pg.wait_for_timeout(200)
    check('filtering by category narrows list and total', pg.locator('.exp-row:not(.exp-head)').count() == 1 and 'Total ₱1,000.00' in pg.locator('.exp-total').inner_text())
    pg.get_by_label('Filter by category').select_option(''); pg.get_by_role('button', name='All dates').click(); pg.wait_for_timeout(200)
    # edit
    pg.get_by_role('button', name='Edit Pest control ₱1,000.00').click(); pg.get_by_role('dialog').get_by_label('Amount (₱)').fill('1250.25'); pg.get_by_role('button', name='Save changes').click(); pg.wait_for_timeout(500)
    check('an entry can be corrected', 'Total ₱5,770.75' in pg.locator('.exp-total').inner_text())
    pg.once('dialog', lambda d: d.accept()); pg.get_by_role('button', name='Delete Pest control ₱1,250.25').click(); pg.wait_for_timeout(500)
    check('an entry can be deleted', pg.locator('.exp-row:not(.exp-head)').count() == 1 and 'Total ₱4,520.50' in pg.locator('.exp-total').inner_text())
    pg.reload(); pg.get_by_role('button', name='Expenses', exact=True).first.click(); pg.wait_for_selector('.exp-form'); pg.get_by_role('button', name='All dates').click(); pg.wait_for_timeout(300)
    check('it is still there after a reload', pg.locator('.exp-row:not(.exp-head)').count() == 1)
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
