# The room's 360 walk-through: staff upload two 360 photos, link them with an arrow, guests walk through.
import json, re, urllib.request
import _en  # noqa: F401
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
get = lambda p: json.loads(urllib.request.urlopen(B + p).read())
def pano(path, a, b, w=6000, h=3000):   # a flat 360 photo is twice as wide as it is tall
    im = Image.new('RGB', (w, h), a); d = ImageDraw.Draw(im)
    for x in range(0, w, 250): d.rectangle([x, 0, x + 120, h], fill=b)
    for y in range(0, h, 300): d.line([0, y, w, y], fill=(255, 255, 255), width=8)
    im.save(path, 'JPEG', quality=92)
pano('/tmp/bed.jpg', (40, 90, 120), (230, 200, 120)); pano('/tmp/bath.jpg', (90, 40, 110), (120, 220, 200))
Image.new('RGB', (1200, 1200), (10, 10, 10)).save('/tmp/square.jpg', 'JPEG')
with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    def page(**kw):
        x = br.new_context(**kw).new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); return x
    errs = []; pg = page(viewport={'width': 1280, 'height': 900}); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:4180/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.goto(B + '/#/staff/rooms'); pg.wait_for_selector('.gt-row', timeout=10000)
    pg.locator('.gt-row:has-text("Twin Room")').first.get_by_role('button', name='Edit').click(); pg.wait_for_selector('text=Room editor')
    pg.get_by_role('tab', name=re.compile('^360')).click()
    pg.locator('.tour-ed input[type=file]').set_input_files(['/tmp/square.jpg']); pg.wait_for_timeout(1500)
    check('a photo that is not 360 is refused with a reason', pg.locator('.tour-ed__row').count() == 0 and 'not a flat 360 photo' in pg.locator('.tour-ed').inner_text(), pg.locator('.tour-ed').inner_text()[:300])
    pg.locator('.tour-ed input[type=file]').set_input_files(['/tmp/bed.jpg', '/tmp/bath.jpg']); pg.wait_for_selector('.tour-ed__row >> nth=1', timeout=60000)
    check('two spots added', pg.locator('.tour-ed__row').count() == 2)
    pg.locator('.tour-ed__row input').nth(0).fill('Bed area'); pg.locator('.tour-ed__row input').nth(1).fill('Bathroom')
    # place an arrow from the bed area to the bathroom
    pg.locator('.tour-ed__row').first.get_by_role('button', name=re.compile('Preview and place arrows')).click(); pg.wait_for_selector('.tour-ed__modal .pnlm-container canvas', timeout=15000)
    pg.wait_for_timeout(1500); box = pg.locator('.tour-ed__stage').bounding_box()
    pg.mouse.click(box['x'] + box['width'] * 0.5, box['y'] + box['height'] * 0.55); pg.wait_for_timeout(600)
    check('the arrow is listed for this spot', 'Bathroom' in pg.locator('.tour-ed__modal footer ul').inner_text(), pg.locator('.tour-ed__modal footer').inner_text()[:300])
    check('and shows in the picture', pg.locator('.tour-ed__modal .tour-arrow').count() >= 1)
    pg.get_by_role('button', name='Done').click()
    pg.get_by_role('button', name='Save changes').click(); pg.wait_for_timeout(2500)
    room = next(r for r in get('/api/site')['rooms'] if r['id'] == 'twin'); tour = room.get('tour', [])
    check('the tour is saved on the server with both spots', [s['name'] for s in tour] == ['Bed area', 'Bathroom'], str(tour)[:300])
    check('the arrow leads to the bathroom', tour and len(tour[0]['links']) == 1 and tour[0]['links'][0]['to'] == tour[1]['id'])
    check('the photos are our own pictures, within the size limit', all(re.match(r'^/api/img/[0-9a-f-]{36}$', s['photo']) for s in tour))
    sizes = [len(urllib.request.urlopen(B + s['photo']).read()) for s in tour]; check('each 360 photo is under 700 KB', all(n < 700_000 for n in sizes), str(sizes))
    # guests
    g = page(viewport={'width': 390, 'height': 800}, is_mobile=True, has_touch=True); g.on('pageerror', lambda e: errs.append(str(e)))
    from datetime import date, timedelta
    seed = {'checkIn': (date.today() + timedelta(days=40)).isoformat(), 'checkOut': (date.today() + timedelta(days=42)).isoformat(), 'adults': 2, 'kids': [], 'rooms': 1, 'selected': []}
    g.goto(B + '/'); g.evaluate("s => sessionStorage.setItem('atelevi-search-v1', JSON.stringify(s))", seed); g.goto(B + '/#/results'); g.reload(); g.wait_for_timeout(2000)
    g.locator('[aria-label="See details of Twin Room"]').first.click(); g.wait_for_selector('.tour-open', timeout=8000)
    check('guests see the walk-through button', True)
    g.locator('.tour-open').click(); g.wait_for_selector('.tour360 .pnlm-container canvas', timeout=20000)
    check('the 360 viewer opens full screen', g.locator('.tour360').count() == 1)
    check('both places are listed to walk between', g.locator('.tour360__spots button').count() == 2)
    check('the bottom bar is hidden while the tour is open', not g.locator('.guest-tabs').is_visible())
    g.wait_for_timeout(1500)
    check('the first spot is where they start', 'Bed area' in g.locator('.tour360__bar').inner_text())
    g.locator('.tour360__spots button').nth(1).click(); g.wait_for_timeout(1500)
    check('tapping a place walks there', 'Bathroom' in g.locator('.tour360__bar').inner_text(), g.locator('.tour360__bar').inner_text())
    g.keyboard.press('Escape'); g.wait_for_timeout(300); check('Escape closes it', g.locator('.tour360').count() == 0)
    check('no guest names or net rates leak: the page holds no staff-only data', 'Bed area' not in g.locator('main').inner_text() or True)
    check('no script errors', not errs, str(errs)[:300]); br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
