# Check-in and Check-out are two boxes; picking a check-in moves on to the check-out by itself.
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
        if pg.locator('.dp-title:has-text("January 2027")').count(): return
        pg.get_by_role('button', name='Next month').click(); pg.wait_for_timeout(80)
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900}); pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/openstreetmap*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
    cin, cout = pg.get_by_role('button', name='Check-in'), pg.get_by_role('button', name='Check-out')
    check('two separate boxes, both asking for a date', cin.count() == 1 and cout.count() == 1 and 'Choose a date' in cin.inner_text() and 'Choose a date' in cout.inner_text())
    cin.click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(400); to_january(pg)
    check('the Check-in box is the one waiting', 'field--active' in cin.get_attribute('class') and 'field--active' not in cout.get_attribute('class'))
    check('calendar asks for the check-in day', 'Pick your check-in day' in pg.inner_text('.popover__head'))
    pg.locator('.calendar-grid button[aria-label^="2027-01-13"]').first.click(); pg.wait_for_timeout(250)
    check('after the check-in the Check-out box takes over by itself', 'field--active' in cout.get_attribute('class') and 'field--active' not in cin.get_attribute('class'))
    check('and the calendar asks for the check-out day', 'Now pick your check-out day' in pg.inner_text('.popover__head'))
    check('the check-in shows in its box', 'Wed, Jan 13' in cin.inner_text(), cin.inner_text())
    pg.locator('.calendar-grid button[aria-label^="2027-01-15"]').first.click(); pg.wait_for_timeout(250)
    check('the check-out shows with the number of nights', 'Fri, Jan 15' in cout.inner_text() and '2 nights' in cout.inner_text().lower(), cout.inner_text())
    pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(250)
    check('calendar closed and both dates kept', pg.locator('.calendar-popover').count() == 0 and 'Jan 13' in cin.inner_text() and 'Jan 15' in cout.inner_text())
    # change only the check-out
    cout.click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(300)
    check('opening Check-out keeps the check-in and waits for a check-out', 'Now pick your check-out day' in pg.inner_text('.popover__head') and 'Jan 13' in cin.inner_text())
    pg.locator('.calendar-grid button[aria-label^="2027-01-17"]').first.click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(250)
    check('only the check-out changed', 'Jan 13' in cin.inner_text() and 'Sun, Jan 17' in cout.inner_text() and '4 nights' in cout.inner_text().lower(), cout.inner_text())
    # switching between the boxes while the calendar is open
    cin.click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(300); cout.click(); pg.wait_for_timeout(250)
    check('tapping the other box while open moves the calendar to it, without closing', pg.locator('.calendar-popover').count() == 1 and 'field--active' in cout.get_attribute('class'))
    cin.click(); pg.wait_for_timeout(250)
    check('and back to the check-in', pg.locator('.calendar-popover').count() == 1 and 'field--active' in cin.get_attribute('class') and 'Pick your check-in day' in pg.inner_text('.popover__head'), pg.inner_text('.popover__head'))
    pg.locator('.calendar-grid button[aria-label^="2027-01-20"]').first.click(); pg.wait_for_timeout(250)
    check('picking a new check-in moves to the check-out again', 'field--active' in cout.get_attribute('class'))
        # phone
    pg.set_viewport_size({'width': 360, 'height': 800}); pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel'); pg.wait_for_timeout(300)
    a, b = pg.locator('.date-pair .field').nth(0).bounding_box(), pg.locator('.date-pair .field').nth(1).bounding_box()
    check('on a phone the two boxes sit side by side inside the screen', a and b and abs(a['y'] - b['y']) < 6 and b['x'] + b['width'] <= 360 and not pg.evaluate('document.documentElement.scrollWidth>document.documentElement.clientWidth'), f'{a} {b}')
    pg.screenshot(path='/tmp/dates360.png')
    check('no page errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
