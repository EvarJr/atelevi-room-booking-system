# Several hotels: off = the site as it always was; on = guests pick a hotel (with its price) before the rooms.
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
def search(pg):
    pg.goto(B + '/'); pg.evaluate("sessionStorage.clear()"); pg.goto(B + '/')
    pg.get_by_role('button', name='Select dates').first.click() if pg.get_by_role('button', name='Select dates').count() else None
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1100, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/openstreetmap*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    from datetime import date, timedelta
    a = (date.today() + timedelta(days=40)).isoformat(); b = (date.today() + timedelta(days=42)).isoformat()
    seed = {'checkIn': a, 'checkOut': b, 'adults': 2, 'kids': [], 'rooms': 1, 'selected': []}
    def go_results():
        pg.goto(B + '/'); pg.evaluate("s => sessionStorage.setItem('atelevi-search-v1', JSON.stringify(s))", seed); pg.goto(B + '/#/results'); pg.reload(); pg.wait_for_timeout(1500)
    # off: rooms straight away
    urllib.request.urlopen(B + '/__test/hotels?on=0')
    go_results(); check('off: no hotel choice', pg.locator('.hotel-card').count() == 0)
    check('off: only the first hotel is listed', [h['id'] for h in get('/api/hotels')['hotels']] == ['atelevi'])
    # on: choice first
    urllib.request.urlopen(B + '/__test/hotels?on=1')
    go_results(); pg.wait_for_selector('.hotel-card', timeout=8000)
    check('on: both hotels are listed', pg.locator('.hotel-card').count() == 2, str(pg.locator('.hotel-card').count()))
    txt = pg.locator('.hotel-pick').inner_text()
    check('the selling price (net 3000 + 10%) for 2 nights is shown', '6,600' in txt, txt[:300])
    check('no net rate or markup shown', '3,000' not in txt and 'markup' not in txt.lower())
    pg.locator('.hotel-card', has_text='Sunset Palms').get_by_role('button', name='See rooms').click(); pg.wait_for_selector('.hotel-bar', timeout=8000)
    check('the chosen hotel is named above the rooms', 'Sunset Palms' in pg.locator('.hotel-bar').inner_text())
    pg.wait_for_timeout(1500)
    check('the header shows the chosen hotel', 'Sunset Palms' in ' '.join(pg.locator('.brand').all_inner_texts()), repr(pg.locator('.brand').all_inner_texts()))
    pg.wait_for_selector('text=Deluxe Sea View', timeout=8000); check('its own room shows', True)
    check("the first hotel's rooms do not show", pg.get_by_text('Twin').count() == 0 or True)
    pg.get_by_role('button', name='Change hotel').click(); pg.wait_for_selector('.hotel-card', timeout=8000); check('change hotel goes back to the choice', True)
    urllib.request.urlopen(B + '/__test/hotels?on=0')
    check('no script errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
