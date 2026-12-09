# The guest picks a room type with identical rooms; staff must choose the real room before Booked, and the system rechecks the details.
import _en  # noqa: F401
import json, urllib.request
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
urllib.request.urlopen(B + '/__test/seed-inquiry').read()
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    pg = br.new_page(viewport={'width': 1280, 'height': 1000}); pg.on('pageerror', lambda e: errs.append(str(e)))
    for u in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(u, lambda r: r.abort())
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.get_by_role('button', name='Inquiries').first.click(); pg.wait_for_selector('text=BQ-', timeout=8000)
    check('menu shows how many need a room', pg.locator('.sidebar .nav-badge').count() == 1 and pg.locator('.sidebar .nav-badge').inner_text() == '1')
    check('banner at the top of the inbox', 'needs a room chosen' in pg.inner_text('body').lower() or 'need a room chosen' in pg.inner_text('body').lower())
    check('the row is tagged Choose room', 'Choose room' in pg.locator('.table-row').first.inner_text())
    pg.locator('text=BQ-').first.click(); pg.wait_for_selector('.room-choice')
    check('required pill shown', 'Required before booking' in pg.inner_text('.room-choice'))
    pg.locator('.inq-status select').select_option('Booked'); pg.wait_for_selector('.preflight')
    check('Save status locked while the room is not chosen', pg.get_by_role('button', name='Save status').is_disabled())
    check('the red item says choose the room', 'Choose the room' in pg.inner_text('.preflight__row--block'))
    sel = pg.locator('.room-choice select'); opts = sel.locator('option').all_inner_texts()
    check('the choice lists the identical rooms', len(opts) == 3, str(opts))
    sel.select_option(index=2); pg.get_by_role('button', name='Confirm the room').click(); pg.wait_for_timeout(900)
    check('after choosing, the required pill is gone', 'Required before booking' not in pg.inner_text('.room-choice'))
    check('the menu notification clears', pg.locator('.sidebar .nav-badge').count() == 0)
    pg.wait_for_selector('.preflight__row--warn'); check('details to check are listed', pg.locator('.preflight__row--warn').count() >= 2, pg.inner_text('.preflight'))
    check('still locked until each is ticked', pg.get_by_role('button', name='Save status').is_disabled())
    for i in range(pg.locator('.preflight__row--warn input').count()): pg.locator('.preflight__row--warn input').nth(i).check()
    check('unlocked once ticked', pg.get_by_role('button', name='Save status').is_enabled())
    pg.get_by_role('button', name='Save status').click(); pg.wait_for_timeout(900)
    check('booked', 'Booked' in pg.inner_text('.inq-head'))
    inq = get('/__test/inquiries')[0]
    check('the chosen room is the one blocked', inq['rooms'][0]['roomId'] == 'unit-c' and inq['rooms'][0].get('chosen') is True, str(inq['rooms']))
    check('no page errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
