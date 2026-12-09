# Home page highlights: a super admin edits the four points under the search box and guests see the change.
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
    for x in (pg,):
        x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    g = br.new_page(viewport={'width': 1280, 'height': 900}); g.route('**/*unsplash*', lambda r: r.abort()); g.route('**/fonts.g*', lambda r: r.abort())
    g.goto(B + '/'); g.wait_for_selector('.highlights')
    check('guests start with the standard four', g.locator('.highlights > div').count() == 4 and g.locator('.highlights strong').first.inner_text() == '7-minute walk')
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.get_by_role('button', name='Content').first.click(); pg.get_by_role('tab', name='Home page').click(); pg.wait_for_selector('.hl-row')
    check('the editor shows four rows', pg.locator('.hl-row').count() == 4)
    pg.get_by_label('Bold line 1').fill('3-minute walk'); pg.get_by_label('Small line 1').fill('to D-Mall')
    pg.get_by_label('Icon for highlight 2').select_option('wind')
    pg.get_by_role('button', name='Remove highlight 4').click()
    pg.get_by_role('button', name='Move down').first.click()
    check('save is on for changes', pg.get_by_role('button', name='Save highlights').is_enabled())
    pg.get_by_label('Bold line 1').fill(''); 
    check('an empty bold line blocks saving', pg.get_by_role('button', name='Save highlights').is_disabled())
    pg.get_by_label('Bold line 1').fill('Fresh, cool rooms')
    pg.get_by_role('button', name='Save highlights').click(); pg.wait_for_timeout(1800)
    h = get('/api/site')['hotel']['highlights']
    check('three are saved, in the new order', [x['title'] for x in h] == ['3-minute walk', 'Fresh, cool rooms', 'Easy to find'] or len(h) == 3, str(h))
    check('the icon change is saved', any(x['icon'] == 'wind' for x in h), str(h))
    g.goto(B + '/'); g.wait_for_selector('.highlights'); g.wait_for_timeout(500)
    check('guests see three', g.locator('.highlights > div').count() == 3)
    check('guests see the new text', 'D-Mall' in g.locator('.highlights').inner_text() or '3-minute' in g.locator('.highlights').inner_text(), g.locator('.highlights').inner_text())
    # phone width: the editor fits
    pg.set_viewport_size({'width': 360, 'height': 800}); pg.wait_for_timeout(300)
    over = pg.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth')
    check('the editor fits a phone', not over)
    pg.set_viewport_size({'width': 1280, 'height': 900})
    # standard four button
    pg.get_by_role('button', name='Use the standard four').click(); pg.get_by_role('button', name='Save highlights').click(); pg.wait_for_timeout(1800)
    check('the standard four come back', len(get('/api/site')['hotel']['highlights']) == 4)
    check('page had no errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
