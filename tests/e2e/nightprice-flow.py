# Staff change the price of single nights on an inquiry; the total follows and the change shows as edited.
import json, urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
get = lambda p: json.loads(urllib.request.urlopen(B + p).read())
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/openstreetmap*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    seeded = get('/__test/seed-inquiry')
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.get_by_text(seeded['refCode']).first.click(); pg.wait_for_selector('text=Guest selection')
    before = get('/__test/inquiries')[0]['quote']['total']
    pg.get_by_role('button', name='Change price per night').click(); pg.wait_for_selector('.np-edit')
    rows = pg.locator('.np-row input'); n = rows.count()
    check('every night has its own box', n >= 1, str(n))
    first = int(rows.first.input_value()); rows.first.fill(str(first - 100))
    check('the new total shows before saving', f'{before - 100:,}' in pg.locator('.np-edit .total-line').inner_text(), pg.locator('.np-edit .total-line').inner_text())
    rows.first.fill('12.5'); check('a decimal is refused', pg.get_by_role('button', name='Save 1 change').is_disabled())
    rows.first.fill(str(first - 100)); pg.get_by_role('button', name='Save 1 change').click(); pg.wait_for_selector('text=Prices changed by hand', timeout=8000)
    check('the saved total changed', get('/__test/inquiries')[0]['quote']['total'] == before - 100, str(get('/__test/inquiries')[0]['quote']['total']))
    check('no script errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
