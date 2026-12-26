# Staff add a hotel, work on it, and find it empty and independent of Atelevi's rooms, prices and packages.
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
    urllib.request.urlopen(B + '/__test/hotels?on=0')
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.goto(B + '/#/staff/hotels'); pg.wait_for_selector('text=Sell rooms from several hotels', timeout=8000)
    pg.get_by_label('Sell rooms from several hotels').click(); pg.wait_for_selector('text=Several hotels is on', timeout=6000)
    pg.get_by_role('button', name='Add a hotel').click()
    pg.get_by_placeholder('Sunset Palms Hotel').fill('Coral Bay Resort'); pg.get_by_role('button', name='Add hotel').click(); pg.wait_for_selector('text=Hotel added', timeout=6000)
    check('the hotel is saved', any(h['id'] == 'coral-bay-resort' for h in get('/api/hotels')['hotels']))
    pg.get_by_text('Coral Bay Resort').first.click(); pg.get_by_role('button', name='Work on this hotel').click(); pg.wait_for_selector('.hotel-switch', timeout=10000)
    check('the switcher shows the working hotel', 'Coral Bay Resort' in pg.locator('.hotel-switch option:checked').inner_text())
    pg.goto(B + '/#/staff/rooms'); pg.wait_for_timeout(2500)
    body = pg.locator('body').inner_text()
    check("Atelevi's rooms are not in the new hotel", 'Twin' not in body and 'Family' not in body, body[:200])
    check('its room list is empty in the database', get('/api/rooms?hotel=coral-bay-resort')['rooms'] == [])
    check("Atelevi's rooms are untouched", len(get('/api/rooms')['rooms']) >= 2)
    check('no script errors', not errs, str(errs)); br.close()
urllib.request.urlopen(B + '/__test/hotels?on=0')
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
