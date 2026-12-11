# Identical rooms each have their own spreadsheet link on the main room's page; the page opens and shows one block per room.
import _en  # noqa: F401
import json, re, urllib.request
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(n, c, x=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1; fails.append(f'{n} {x}')
get = lambda p: json.loads(urllib.request.urlopen(B + p).read())
lead = get('/api/prices')['settings']['rooms'][1]['id']
urllib.request.urlopen(B + f'/__test/identical?lead={lead}')
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    pg = br.new_page(viewport={'width': 1280, 'height': 1000}); pg.on('pageerror', lambda e: errs.append(str(e)))
    for u in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(u, lambda r: r.abort())
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.goto(B + '/#/staff/rooms'); pg.reload(); pg.wait_for_selector('text=Sign out'); pg.wait_for_timeout(800)
    pg.get_by_role('tab', name=re.compile('^Rooms')).first.click(); pg.wait_for_timeout(500)
    pg.locator(f'[data-room-id="{lead}"] button:has-text("Edit")').first.click(); pg.wait_for_timeout(600)
    pg.get_by_role('tab', name=re.compile('Rooms & sheet')).click(); pg.wait_for_timeout(1200)
    check('one block per identical room', pg.locator('.unit-link').count() >= 2, str(pg.locator('.unit-link').count()))
    check('says changing one never changes the others', 'never changes the others' in pg.inner_text('body'))
    pg.keyboard.press('Escape'); pg.goto(B + '/#/staff/rooms'); pg.reload(); pg.wait_for_selector('text=Sign out'); pg.wait_for_timeout(800)
    pg.get_by_role('tab', name=re.compile('^Rooms')).first.click(); pg.wait_for_timeout(500)
    row = pg.locator('.gt-row--unit').first
    check('an identical room has its own Edit button', row.get_by_role('button', name='Edit this room').count() == 1)
    row.get_by_role('button', name='Edit this room').click(); pg.wait_for_timeout(900)
    check('opens that room, not the main room', 'Only this room is changed here' in pg.inner_text('body'), pg.inner_text('body')[:200])
    check('its own spreadsheet section', 'this room only' in pg.inner_text('body'))
    check('no page error', not errs, str(errs[:2]))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
