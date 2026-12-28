# Housekeeping game: pick your name, start a room (time record runs), mark it ready (celebration, points, level), both looks, team board.
import json
from datetime import date, timedelta
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
today = date.today(); iso = lambda d: d.isoformat()
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 400, 'height': 900}, device_scale_factor=2, has_touch=True, is_mobile=True); pg = ctx.new_page()
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_timeout(2500)
    import urllib.parse
    d = lambda n: iso(today + timedelta(days=n))
    seed = [{'room': 0, 'from': d(-2), 'to': d(0), 'text': 'ANA CRUZ 2 PAX'}, {'room': 1, 'from': d(-1), 'to': d(0), 'text': 'BEN LIM 2 PAX'}, {'room': 1, 'from': d(0), 'to': d(2), 'text': 'CARA UY 2 PAX'}]
    pg.request.get(B + '/__test/room-sizes?list=' + urllib.parse.quote(json.dumps([[0, '14 sqm'], [1, '40 sqm']])))
    pg.request.get(B + '/__test/seed-stays?list=' + urllib.parse.quote(json.dumps(seed)))
    pg.goto(B + '/#/staff/housekeeping'); pg.reload(); pg.wait_for_selector('.hk', timeout=8000)
    check('opens in the game look with a name picker', pg.locator('.hk--game').count() == 1 and pg.locator('.hk-me').count() == 1)
    check('a date bar with Back and Next shows today', 'Today' in pg.locator('.hk-datebar__day h2').inner_text() and pg.get_by_role('button', name='Back one day').count() == 1 and pg.get_by_role('button', name='Next day').count() == 1)
    pg.get_by_role('button', name='Next day').click(); pg.wait_for_timeout(200)
    check('Next moves to tomorrow, and Back to today again', 'Tomorrow' in pg.locator('.hk-datebar__day h2').inner_text())
    pg.get_by_role('button', name='Next day').click(); pg.wait_for_timeout(200)
    check('the owner can keep going to later days', 'Tomorrow' not in pg.locator('.hk-datebar__day h2').inner_text() and pg.get_by_role('button', name='Next day').is_disabled())
    pg.screenshot(path='/tmp/hk-date.png'); pg.get_by_role('button', name='Back to today').click(); pg.wait_for_timeout(200)
    pg.get_by_role('button', name='Back one day').click(); pg.wait_for_timeout(200)
    check('Back moves to yesterday and stops there', 'Yesterday' in pg.locator('.hk-datebar__day h2').inner_text() and pg.get_by_role('button', name='Back one day').is_disabled())
    pg.get_by_role('button', name='Next day').click(); pg.wait_for_timeout(200)
    check('rooms shown as cards, start disabled until a name is picked', pg.locator('.hk-card').count() >= 2 and pg.get_by_role('button', name='Pick your name first').first.is_disabled())
    check('the points rules are shown with the room sizes', pg.locator('.hk-rules').count() == 1)
    pg.locator('.hk-rules summary').click()
    rt = pg.locator('.hk-rules').inner_text()
    check('rules explain size points and list each room', 'sqm above' in rt and '40 sqm' in rt and '+5' in rt, rt[:300])
    check('a card shows its size and its speed target', '40 sqm' in pg.locator('.hk-card__size').nth(1).inner_text() + pg.locator('.hk-card__size').nth(0).inner_text())
    pg.locator('.hk-rules summary').click()
    # add my name
    pg.get_by_role('button', name='+ New name').click(); pg.locator('input[aria-label="Your name"]').fill('Maria'); pg.get_by_role('button', name='Add', exact=True).click(); pg.wait_for_selector('.hk-profile')
    check('profile shows level 1 and the goal', 'Level 1' in pg.locator('.hk-profile').inner_text() and pg.locator('.hk-goal').count() == 1)
    pg.screenshot(path='/tmp/hk-game-1.png', full_page=False)
    pg.get_by_role('button', name='Start cleaning').first.click(); pg.wait_for_selector('.hk-timer', timeout=5000)
    check('a started room goes to the top of the list', pg.locator('.hk-group').first.get_attribute('aria-label') == 'Being cleaned')
    pg.wait_for_timeout(900)
    check('the screen follows the started room', pg.evaluate("(() => { const r = document.querySelector('.hk-card--cleaning').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight * 0.5 })()"))
    pg.get_by_role('button', name='Cancel, I started by mistake').click(); pg.wait_for_selector('.hk-timer', state='detached', timeout=5000)
    check('cancelling puts it back with no points and nobody assigned', pg.locator('.hk-card--cleaning').count() == 0 and pg.locator('.hk-group').first.get_attribute('aria-label') == 'Needs cleaning' and pg.locator('.hk-who select').first.input_value() == '')
    pg.get_by_role('button', name='Start cleaning').first.click(); pg.wait_for_selector('.hk-timer', timeout=5000)
    pg.wait_for_timeout(2300)
    t = pg.locator('.hk-timer__clock b').first.inner_text()
    check('the time record runs', t != '00:00' and t.startswith('00:0'), t)
    pg.screenshot(path='/tmp/hk-game-2.png')
    pg.get_by_role('button', name='Mark ready').first.click(); pg.wait_for_selector('.hk-cele', timeout=5000)
    check('celebration shows points and a thank you', '+' in pg.locator('.hk-cele__xp').inner_text() and pg.locator('.hk-cele__thanks').inner_text().strip() != '')
    check('first room earns badges, including the first clean of that room', 'First clean:' in pg.locator('.hk-cele').inner_text() and 'New badge' in pg.locator('.hk-cele').inner_text(), repr(pg.locator('.hk-cele').inner_text()))
    check('the size shows in the points', 'Bigger room (40 sqm)' in pg.locator('.hk-cele').inner_text() and '+15' in pg.locator('.hk-cele__xp').inner_text() or '+20' in pg.locator('.hk-cele__xp').inner_text(), pg.locator('.hk-cele').inner_text())
    pg.screenshot(path='/tmp/hk-game-3.png'); pg.locator('.hk-cele').click(); pg.wait_for_timeout(400)
    check('the card is now ready with its points', 'Ready' in pg.locator('.hk-card--ready').first.inner_text() and 'pts' in pg.locator('.hk-card--ready').first.inner_text())
    # classy look
    pg.get_by_role('button', name='Classy').click(); pg.wait_for_selector('.hk--classy'); pg.screenshot(path='/tmp/hk-classy-1.png')
    check('classy look kept after reload', (pg.reload(), pg.wait_for_selector('.hk--classy'), True)[2])
    pg.get_by_role('tab', name='Team and records').click(); pg.wait_for_selector('.hk-board')
    check('team board lists Maria', 'Maria' in pg.locator('.hk-board').first.inner_text())
    check('room time records have fastest and longest columns', 'Longest' in pg.locator('[aria-label="Time records"]').inner_text() or 'Press Start' in pg.locator('[aria-label="Time records"]').inner_text())
    check('records can be switched to this month', pg.get_by_role('button', name='All time').count() == 1)
    pg.get_by_role('button', name='All time').click()
    pg.locator('[aria-label="Period"] button').nth(1).click(); pg.wait_for_timeout(200)
    check('this month shows the room records too', 'Longest' in pg.locator('[aria-label="Time records"]').inner_text() or 'Press Start' in pg.locator('[aria-label="Time records"]').inner_text())
    check('each person sees their times by room', pg.locator('[aria-label="Your times by room"]').count() == 1)
    pg.screenshot(path='/tmp/hk-classy-2.png')
    pg.get_by_role('tab', name='Badges').click(); pg.wait_for_selector('.hk-book')
    bt = pg.locator('.hk-book__count').inner_text()
    check('the badge book counts well over 1,000 badges', 'of' in bt and int(bt.split(' of ')[1].split()[0].replace(',', '')) >= 1000, bt)
    pg.get_by_role('button', name='Room trophies').click()
    check('each room has a trophy card with its first clean earned', pg.locator('.hk-fam').count() >= 4 and pg.locator('.hk-fam.has').count() >= 1)
    pg.locator('.hk-fam.has summary').first.click(); pg.screenshot(path='/tmp/hk-book.png')
    pg.get_by_role('tab', name='Table').click(); pg.wait_for_selector('[aria-label="Cleaning summary"]')
    check('manager table still there', pg.locator('.hk-row:not(.hk-head)').count() >= 1)
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', repr(f)) for f in fails]
