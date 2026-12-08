# Room order (drag) and badges: super admin drags a room, guests and the home page follow the same order; a badge shows to guests.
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
names = lambda: [r['name'] for r in get('/api/site')['rooms'] if r['visible']]

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/openstreetmap*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.get_by_role('button', name='Rooms').first.click(); pg.wait_for_selector('.gt-row')
    rows = lambda: pg.eval_on_selector_all('.gt-row[data-room-id] strong', 'e => e.map(x => [...x.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(""))')
    before = [t.strip() for t in rows() if t.strip() and 'copy' not in t]
    check('there are rooms to order', len(before) >= 3, str(before))
    check('the first 3 shown rooms are marked for the home page', pg.locator('.home-chip').count() == 3)
    # drag the last room to the top
    handles = pg.locator('.drag-handle'); last = handles.nth(handles.count() - 1); first_row = pg.locator('.gt-row[data-room-id]').first
    a = last.bounding_box(); b = first_row.bounding_box()
    pg.mouse.move(a['x'] + a['width'] / 2, a['y'] + a['height'] / 2); pg.mouse.down()
    pg.mouse.move(b['x'] + 200, b['y'] + 6, steps=8); pg.wait_for_timeout(150)
    check('the row shows where it will land', pg.locator('.gt-row--over').count() == 1)
    pg.mouse.up(); pg.wait_for_timeout(1800)
    after = names()
    check('the dragged room is now first for guests', after[0] == before[-1] and after[1:] == before[:-1], f'{before} -> {after}')
    # keyboard: move the first room down one
    pg.locator('.drag-handle').first.focus(); pg.keyboard.press('ArrowDown'); pg.wait_for_timeout(1800)
    k = names(); check('arrow down moves it one place', k[0] == before[0] and k[1] == before[-1], str(k))
    # the home page shows the first three in that order
    g = br.new_page(viewport={'width': 1280, 'height': 900}); g.route('**/*unsplash*', lambda r: r.abort()); g.route('**/fonts.g*', lambda r: r.abort())
    g.goto(B + '/'); g.wait_for_selector('.popular-card'); home = g.eval_on_selector_all('.popular-card h3', 'e => e.map(x => x.textContent)')
    check('home favourites follow the first three', home == k[:3], f'{home} vs {k[:3]}')
    # badge
    pg.locator('.gt-row[data-room-id]').nth(1).get_by_role('button', name='Edit').click(); pg.wait_for_selector('.badge-pick')
    pg.get_by_role('button', name='Popular choice', exact=True).click(); pg.get_by_role('button', name='Save changes').first.click(); pg.wait_for_timeout(1800)
    site = get('/api/site')['rooms']; check('the badge is saved', [r.get('badge') for r in site if r['name'] == k[1]] == ['Popular choice'])
    check('the room list shows the badge', pg.locator('.badge-chip', has_text='Popular choice').count() == 1)
    g.goto(B + '/'); g.wait_for_selector('.popular-card'); g.wait_for_timeout(500)
    check('guests see the badge on the home card', g.locator('.popular-card .room-badge', has_text='Popular choice').count() == 1)
    check('only that room has a badge', g.locator('.room-badge').count() == 1)
    g.goto(B + '/#/rooms'); g.wait_for_selector('.room-tile'); check('guests see the badge on the rooms page', g.locator('.room-tile .room-badge', has_text='Popular choice').count() == 1)
    check('rooms page follows the order', g.eval_on_selector_all('.room-tile h3', 'e => e.map(x => x.textContent)')[:2] == k[:2])
    check('page had no errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
