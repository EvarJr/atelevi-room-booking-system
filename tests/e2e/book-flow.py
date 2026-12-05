# Guest booking steps: a loading moment after Search rooms, Book room -> add another room with guest numbers per room -> straight to Review and send,
# and a clearly highlighted picked room on the results page. Server on :4180 (live-server.ts).
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')

def to_january(pg):
    for _ in range(40):
        if pg.locator('.dp-title:has-text("January 2027")').count(): return
        pg.get_by_role('button', name='Next month').click(); pg.wait_for_timeout(80)
day = lambda pg, iso: pg.locator(f'.calendar-grid button[aria-label^="{iso}"]').first
def pick(pg, a, b):
    pg.get_by_role('button', name='Check-in to check-out').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500)
    to_january(pg); day(pg, a).click(); day(pg, b).click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(400)

with sync_playwright() as p:
    br = p.chromium.launch()
    pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())

    # --- loading dots after Search rooms
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
    pick(pg, '2027-01-13', '2027-01-15')
    pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_timeout(250)
    check('three dots show while the rooms are checked', pg.locator('.loading-overlay .dots i').count() == 3 and pg.locator('.loading-overlay').is_visible())
    pg.wait_for_selector('.room-card', timeout=6000); pg.wait_for_timeout(600)
    check('the loader goes away on the results', pg.locator('.loading-overlay').count() == 0)
    check('results page opened', pg.url.endswith('/results'))

    # --- a picked room is highlighted, has its own guest numbers and an add-another button
    pg.locator('.room-card').first.get_by_role('button', name='Select room').click(); pg.wait_for_timeout(400)
    sel = pg.locator('.room-card--selected').first
    check('the picked card is highlighted with a Selected badge', sel.count() == 1 and sel.locator('.sel-badge').count() == 1)
    check('the picked card has guest steppers', sel.locator('.card-guests .mini-stepper').count() >= 1)
    check('the picked card offers Add another room', sel.get_by_role('button', name='Add another room').count() == 1)

    # --- Book room: a single room that holds one adult, so the guest adds a second room and sets who sleeps where
    pg.goto(B + '/#/rooms'); pg.wait_for_selector('.room-tile')
    pg.locator('.room-tile').nth(0).get_by_role('button', name='Book room').click(); pg.wait_for_selector('.modal')
    pg.wait_for_timeout(500)
    if pg.get_by_role('button', name='Looks right').count(): pg.get_by_role('button', name='Looks right').click(); pg.wait_for_timeout(400)
    check('the sheet asks for a second room', 'holds up to' in pg.inner_text('.modal'))
    check('Continue is off until the guests have a room', pg.get_by_role('button', name='Continue with this room').is_disabled())
    pg.locator('.option input[type=checkbox]').first.check(); pg.wait_for_timeout(500)
    check('guest numbers can be edited per room', pg.locator('.book-room-row .mini-stepper').count() >= 2, pg.inner_text('.modal')[-400:])
    cont = pg.get_by_role('button', name='Continue with 2 rooms')
    check('Continue is ready with two rooms', cont.is_enabled(), pg.inner_text('.modal')[-300:])
    check('the total covers both rooms', '₱' in pg.locator('.book-total').inner_text() and '2 rooms' in pg.locator('.book-total').inner_text())
    cont.click(); pg.wait_for_timeout(900)
    check('Continue goes straight to Review and send', pg.url.endswith('/review') and pg.locator('.review-page').count() == 1, pg.url)
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
