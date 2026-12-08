# Calendar behaviour for guests: a specific room shows only its own bookings, check-out days that would run through a booked night
# are blocked, and the calendar is never cropped inside the booking pop-up. Server on :4180 (live-server.ts). The first room is booked 5-7 Jan 2027.
import re
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')

def to_january(pg):
    for _ in range(40):
        if pg.locator('.dp-title:has-text("January 2027"), .dp-title:has-text("December 2026")').count() and pg.locator('.dp-title:has-text("January 2027")').count(): return
        pg.get_by_role('button', name='Next month').click(); pg.wait_for_timeout(80)
day = lambda pg, iso: pg.locator(f'.calendar-grid button[aria-label^="{iso}"]').first

with sync_playwright() as p:
    br = p.chromium.launch()
    pg = br.new_page(viewport={'width': 1280, 'height': 800})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    pg.goto(B + '/#/rooms'); pg.wait_for_selector('.room-tile')
    names = pg.eval_on_selector_all('.room-tile h3', 'els => els.map(e => e.textContent)')
    # --- the first room (booked 5-7 Jan): its calendar shows its own bookings
    pg.locator('.room-tile').nth(0).get_by_role('button', name='Book room').click(); pg.wait_for_selector('.modal')
    pg.get_by_role('button', name='Check-in to check-out').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(700)
    modal = pg.locator('.modal').bounding_box(); pop = pg.locator('.calendar-popover').bounding_box()
    check('the calendar is not cropped by the pop-up', pop['y'] >= modal['y'] and pop['y'] + pop['height'] <= modal['y'] + modal['height'] + 2 or pg.locator('.modal').evaluate('m => m.scrollHeight > m.clientHeight'), f'{pop} {modal}')
    check('the calendar header is visible', pg.locator('.calendar-popover .popover__head').is_visible())
    to_january(pg)
    check('its own booked night is blocked', day(pg, '2027-01-06').is_disabled() and 'booked' in (day(pg, '2027-01-06').get_attribute('class') or ''))
    check('legend names this room only', 'Some rooms booked' not in pg.inner_text('.legend') and 'Booked' in pg.inner_text('.legend'))
    day(pg, '2027-01-03').click()
    check('check-out the morning of the first booked night is allowed', not day(pg, '2027-01-05').is_disabled())
    check('check-out after a booked night is blocked', day(pg, '2027-01-08').is_disabled() and day(pg, '2027-01-12').is_disabled())
    day(pg, '2027-01-05').click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(600)
    pg.get_by_role('button', name='Looks right').click(); pg.wait_for_timeout(500)
    opts = pg.eval_on_selector_all('.option strong', 'els => els.map(e => e.textContent)')
    check('the single room fits one adult, so other free rooms are suggested (never itself)', 'holds up to 1' in pg.inner_text('.modal') and len(opts) >= 1 and names[0] not in opts, str(opts))
    br.close() if False else None
    # --- a different room is open on those same nights
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    pg.locator('.room-tile').nth(1).get_by_role('button', name='Book room').click(); pg.wait_for_selector('.modal')
    pg.get_by_role('button', name='Check-in to check-out').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500); to_january(pg)
    check('another room does not show the first room bookings', not day(pg, '2027-01-06').is_disabled())
    pg.keyboard.press('Escape'); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    # --- the front page calendar covers every room: one room is free, so the stay can run through
    pg.goto(B + '/'); pg.wait_for_selector('text=Search rooms'); pg.get_by_role('button', name='Check-in to check-out').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500); to_january(pg)
    check('front page still shows other rooms as some booked', 'some rooms booked' in (day(pg, '2027-01-06').get_attribute('aria-label') or ''))
    day(pg, '2027-01-03').click()
    check('front page lets the stay run through (another room is free)', not day(pg, '2027-01-08').is_disabled())
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
