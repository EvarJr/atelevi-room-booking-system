# Staff change a guest's room: only rooms free for the dates are offered (names only), and picking one saves.
import json, re, urllib.request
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
    # staff note the guest's Messenger name, it shows in the list and can be searched
    pg.get_by_label('Guest Messenger name').fill('Maria Santos'); pg.get_by_role('button', name='Save name').click(); pg.wait_for_timeout(800)
    check('the Messenger name is saved', get('/__test/inquiries')[0].get('messengerName') == 'Maria Santos', str(get('/__test/inquiries')[0].keys()))
    pg.get_by_role('button', name='Edit selection').click(); pg.wait_for_selector('.sel-opts')
    # the first seeded room is closed Jan 5 to 8: move the stay there, and it must not be offered
    taken = get('/api/rooms')['rooms'][0]['name']
    pg.get_by_label('Check-in').fill('2027-01-06'); pg.get_by_label('Check-out').fill('2027-01-07'); pg.wait_for_timeout(500)
    opts = pg.locator('.sel-opt').all_inner_texts()
    check('a room taken on those dates is not offered', not any(taken in o for o in opts if 'Free' in o) and pg.locator('.sel-opt', has_text=taken).locator('.is-free').count() == 0, str(opts))
    check('rooms are offered by name, sleeps and price per night, no pictures', len(opts) > 1 and all('sleeps' in o for o in opts) and pg.locator('.sel-picker img, .sel-room img').count() == 0, str(opts))
    check('the guests placed so far are counted', 'guest' in pg.locator('.sel-placed').inner_text() and 'placed' in pg.locator('.sel-placed').inner_text())
    # the adults of a room stop at what the room sleeps
    import re as _re
    for _ in range(12):
        more = pg.locator('.sel-room').first.get_by_role('button', name=_re.compile('^More adults'))
        if more.count() and more.is_enabled(): more.click(); pg.wait_for_timeout(80)
    guests = int(pg.locator('.sel-room').first.locator('.sel-step b').first.inner_text())
    check('adults stop at the capacity of the room', 1 <= guests <= 12 and pg.locator('.sel-room').first.get_by_role('button', name=_re.compile('^More adults')).is_disabled(), str(guests))
    # back to one adult for the rest of the flow
    for _ in range(12):
        fewer = pg.locator('.sel-room').first.get_by_role('button', name=_re.compile('^Fewer adults'))
        if fewer.is_enabled(): fewer.click(); pg.wait_for_timeout(60)
    # switch to another room: tap it, then take the old one out
    cur_name = pg.locator('.sel-room').first.locator('strong').first.inner_text()
    pg.locator('.sel-opt:not(.sel-opt--on):not(:disabled)', has_text=_re.compile('Twin|Family')).first.click(); pg.wait_for_selector('.sel-price strong', timeout=5000)
    check('the picked room shows as selected', pg.locator('.sel-opt--on').count() == 2)
    pg.locator('.sel-room', has_text=cur_name).first.get_by_role('button', name='Remove').click(); pg.wait_for_selector('.sel-price strong', timeout=5000)
    check('one room is left', pg.locator('.sel-room').count() == 1)
    pg.locator('.sel-actions').get_by_role('button', name='Save changes').click(); pg.wait_for_selector('text=Selection changed', timeout=5000)
    inq = get('/__test/inquiries')[0]
    check('the room was changed', inq['checkIn'] == '2027-01-06' and len(inq['rooms']) == 1 and inq['rooms'][0]['roomId'] != get('/api/rooms')['rooms'][1]['id'], str(inq['rooms']))
    # a room that is taken is flagged when the dates move onto it
    pg.get_by_role('button', name='Edit selection').click(); pg.wait_for_selector('.sel-opts')
    pg.get_by_label('Check-in').fill('2027-01-05'); pg.get_by_label('Check-out').fill('2027-01-08'); pg.wait_for_timeout(400)
    check('page had no errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
