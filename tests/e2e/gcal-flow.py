# Google Calendar card: connected, pushes booked rooms (room and reference only), and removes a booking that is cancelled.
import json, re, time, urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
def get(path): return json.loads(urllib.request.urlopen(B + path).read())
seed = json.loads(urllib.request.urlopen(B + '/__test/seed-inquiry').read())
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.get_by_role('button', name='Maintenance').first.click(); pg.wait_for_selector('text=Google Calendar')
    check('the card shows it is connected', 'Nothing has been sent yet' in pg.inner_text('body'))
    pg.get_by_role('button', name='Update now').click(); pg.wait_for_selector('text=Last update', timeout=8000)
    check('a booking that is only an inquiry is not sent', '0 booked rooms' in pg.inner_text('body'), pg.inner_text('body')[-400:])
    urllib.request.urlopen(B + '/__test/set-status?to=Booked').read(); time.sleep(16)
    pg.get_by_role('button', name='Update now').click(); pg.wait_for_selector('text=1 booked room', timeout=8000)
    sent = get('/__test/lastcalendar'); ev = sent['events']
    check('the booked room is sent with room and reference', len(ev) == 1 and ev[0]['title'].endswith(' · ' + seed['refCode']) and ev[0]['from'] == '2027-03-10', str(ev))
    check('no guest details and the secret is only in the request', 'test-calendar-secret' == sent['secret'] and 'request' not in json.dumps(ev))
    check('every room gets a calendar', len(sent['rooms']) >= 3)
    check('the page never shows the secret', 'test-calendar-secret' not in pg.content())
    urllib.request.urlopen(B + '/__test/set-status?to=Replied').read(); time.sleep(16)
    pg.get_by_role('button', name='Update now').click(); pg.wait_for_selector('text=0 booked rooms', timeout=8000)
    check('a booking that is no longer booked is sent as gone', get('/__test/lastcalendar')['events'] == [])
    check('no page errors', not errs, str(errs))
    pg.set_viewport_size({'width': 360, 'height': 800}); pg.wait_for_timeout(300)
    check('fits a phone', pg.evaluate('document.documentElement.scrollWidth') <= 360)
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
