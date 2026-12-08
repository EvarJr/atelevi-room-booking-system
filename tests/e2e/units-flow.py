# Identical rooms: one card for the room, a Rooms counter appears once it is picked and more of the same room are free.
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

def to_january(pg):
    for _ in range(40):
        if pg.locator('.dp-title:has-text("January 2027")').count(): return
        pg.get_by_role('button', name='Next month').click(); pg.wait_for_timeout(80)
day = lambda pg, iso: pg.locator(f'.calendar-grid button[aria-label^="{iso}"]').first

lead = get('/api/prices')['settings']['rooms'][1]['id']
urllib.request.urlopen(B + '/__test/contact?on=1'); urllib.request.urlopen(B + f'/__test/identical?lead={lead}')
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/'); pg.wait_for_selector('.search-panel')
    pg.get_by_role('button', name='Check-in to check-out').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500)
    to_january(pg); day(pg, '2027-01-13').click(); day(pg, '2027-01-15').click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(400)
    pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card', timeout=6000); pg.wait_for_timeout(500)
    card = pg.locator('.room-card:has(.same-room)').first
    names = pg.eval_on_selector_all('.room-card h3', 'e => e.map(x => x.textContent)')
    check('the identical rooms are one card', len(names) == len(set(names)) and not any('unit-' in n for n in names), str(names))
    check('the card says 3 rooms like this are free', card.count() == 1 and '3 rooms like this' in card.inner_text(), card.inner_text()[:200] if card.count() else '')
    check('no counter before the room is picked', card.locator('.same-room .mini-stepper').count() == 0)
    card.get_by_role('button', name='Select room').click(); pg.wait_for_timeout(300)
    check('a Rooms counter appears once picked', card.locator('.same-room .mini-stepper').count() == 1)
    card.locator('.same-room button[aria-label^="Add one more"]').click(); pg.wait_for_timeout(300)
    check('adding one more makes 2 rooms in the selection', 'rooms' in pg.inner_text('.tray-title') and '2 rooms' in pg.inner_text('.tray-title'), pg.inner_text('.tray-title'))
    check('the card shows 2', card.locator('.same-room .mini-stepper b').inner_text() == '2')
    check('still one card for it', pg.locator('.room-card').count() == len(names))
    card.locator('.same-room button[aria-label^="Add one more"]').click(); pg.wait_for_timeout(200)
    check('cannot add more than are free', card.locator('.same-room button[aria-label^="Add one more"]').is_disabled() and card.locator('.same-room .mini-stepper b').inner_text() == '3')
    card.locator('.same-room button[aria-label^="Fewer"]').click(); pg.wait_for_timeout(200)
    check('fewer goes back to 2', card.locator('.same-room .mini-stepper b').inner_text() == '2')
    # 2 adults in 2 rooms -> review and send
    pg.get_by_role('button', name='Review and send').first.click(); pg.wait_for_selector('.chosen-room', timeout=6000); pg.wait_for_timeout(400)
    t = pg.inner_text('body')
    check('review lists the room twice under one name', pg.locator('.chosen-room').count() == 2 and 'unit-' not in t, t[:300])
    r = urllib.request.Request(B + '/api/inquiries', data=json.dumps({'idempotencyKey': 'u-' + str(id(pg)), 'checkIn': '2027-01-13', 'checkOut': '2027-01-15', 'rooms': [{'roomId': lead, 'adults': 1}, {'roomId': 'unit-b', 'adults': 1}], 'turnstileToken': 'ok'}).encode(), headers={'content-type': 'application/json'})
    code = json.loads(urllib.request.urlopen(r).read())['refCode']
    inq = [q for q in json.loads(urllib.request.urlopen(B + '/__test/inquiries').read()) if q['refCode'] == code][0]
    ids = [x['roomId'] for x in inq['rooms']]
    check('the server books two different real rooms', len(set(ids)) == 2, str(ids))
    check('page had no errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
