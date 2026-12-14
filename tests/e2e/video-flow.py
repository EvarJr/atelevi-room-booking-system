# Room video: staff paste a link, guests get a play button that loads the player only when tapped.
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
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/*youtube*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.get_by_role('button', name='Rooms', exact=True).first.click(); pg.wait_for_selector('.gt-row')
    pg.locator('.gt-row:has-text("Family Room")').first.get_by_role('button', name='Edit').click(); pg.wait_for_selector('text=Room editor')
    box = pg.get_by_label('Room video link')
    box.fill('https://example.com/not-a-video'); check('a bad link is called out', 'cannot be played' in pg.inner_text('.drawer, .modal, body'))
    box.fill('https://youtu.be/dQw4w9WgXcQ'); check('a good link says where it plays', 'YouTube' in pg.inner_text('body'))
    pg.get_by_role('button', name='Save changes').last.click(); pg.wait_for_timeout(1800)
    rooms = get('/api/site')['rooms']; fam = [r for r in rooms if r.get('video')]
    check('the link is saved for guests', len(fam) == 1 and fam[0]['video'] == 'https://youtu.be/dQw4w9WgXcQ', str(rooms)[:300])
    g = br.new_page(viewport={'width': 1280, 'height': 900}); g.route('**/*unsplash*', lambda r: r.abort()); g.route('**/fonts.g*', lambda r: r.abort()); g.route('**/*youtube*', lambda r: r.abort())
    g.goto(B + '/#/rooms'); g.wait_for_selector('.room-tile'); g.wait_for_timeout(600)
    g.get_by_label('See details of Family Room').first.click(); g.wait_for_selector('.gallery')
    check('guests see the play button, no player yet', g.locator('.room-video__play').count() == 1 and g.locator('iframe').count() == 0)
    g.locator('.room-video__play').click(); g.wait_for_timeout(300)
    check('tapping loads the player', g.locator('iframe.room-video__frame').count() == 1 and 'youtube-nocookie.com/embed/dQw4w9WgXcQ' in g.locator('iframe').first.get_attribute('src'))
    check('page had no errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
