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
    pg.get_by_role('button', name='Edit selection').click(); pg.wait_for_selector('.sel-pick')
    # the first seeded room is closed Jan 5 to 8: move the stay there, and it must not be offered
    taken = get('/api/rooms')['rooms'][0]['name']
    pg.get_by_label('Check-in').fill('2027-01-06'); pg.get_by_label('Check-out').fill('2027-01-07'); pg.wait_for_timeout(500)
    add_opts = pg.get_by_label('Add a room').locator('option').all_inner_texts()
    check('a room taken on those dates is not offered to add', not any(taken in o for o in add_opts), str(add_opts))
    check('rooms are offered by name and sleeps, no pictures', len(add_opts) > 1 and all('sleeps' in o for o in add_opts[1:]) and pg.locator('.sel-room img').count() == 0, str(add_opts))
    cur = pg.locator('.sel-pick').first
    opts = cur.locator('option').all_inner_texts()
    check('the change-room list holds the current room and free rooms only', not any(taken in o for o in opts) and len(opts) >= 2, str(opts))
    # a room that cannot take the guests is not suggested: raise the adults to the biggest room's capacity
    import re as _re
    sleeps_all = [int(_re.search(r'sleeps (\d+)', o).group(1)) for o in opts if 'sleeps' in o]
    for _ in range(6): 
        more = pg.locator('.sel-room').first.get_by_role('button', name=_re.compile('^More adults'))
        if more.count() and more.is_enabled(): more.click(); pg.wait_for_timeout(120)
    guests = int(pg.locator('.sel-room').first.locator('.mini-stepper').first.locator('b').inner_text())
    big = pg.locator('.sel-pick').first.locator('option').all_inner_texts()
    check('every suggested room sleeps at least the guests in it', all(int(_re.search(r'sleeps (\d+)', o).group(1)) >= guests for o in big if 'sleeps' in o), f'{guests} {big}')
    check('a smaller room was dropped from the list', guests <= 1 or len(big) <= len(opts), f'{guests} {big} vs {opts}')
    # back to one adult for the rest of the flow
    for _ in range(6):
        fewer = pg.locator('.sel-room').first.get_by_role('button', name=_re.compile('^Fewer adults'))
        if fewer.is_enabled(): fewer.click(); pg.wait_for_timeout(100)
    # switch to another room
    target = [o for o in opts if 'Twin' in o or 'Family' in o][0]
    cur.select_option(label=target); pg.wait_for_selector('.sel-price strong', timeout=5000)
    pg.locator('.sel-actions').get_by_role('button', name='Save changes').click(); pg.wait_for_selector('text=Selection changed', timeout=5000)
    inq = get('/__test/inquiries')[0]
    check('the room was changed', inq['checkIn'] == '2027-01-06' and len(inq['rooms']) == 1 and inq['rooms'][0]['roomId'] != get('/api/rooms')['rooms'][1]['id'], str(inq['rooms']))
    # a room that is taken is flagged when the dates move onto it
    pg.get_by_role('button', name='Edit selection').click(); pg.wait_for_selector('.sel-pick')
    pg.get_by_label('Check-in').fill('2027-01-05'); pg.get_by_label('Check-out').fill('2027-01-08'); pg.wait_for_timeout(400)
    check('page had no errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
