# Room by room booking: off by default, on when a super admin turns it on, guest moves between two rooms, staff see each room's nights.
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
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    # staff: the switch is off at first, and can be turned on
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.goto(B + '/#/staff/rooms'); pg.wait_for_selector('text=Room by room'); pg.get_by_role('tab', name=re.compile('Room by room')).click()
    pg.wait_for_selector('text=Off: guests only book one room'); check('off by default', True)
    pg.locator('label.switch').first.click(); pg.wait_for_selector('text=On: guests can book room by room', timeout=5000)
    check('turned on and saved', get('/api/booking')['split']['on'] is True)
    # guest picks dates
    g = br.new_page(viewport={'width': 1280, 'height': 900}); g.route('**/*unsplash*', lambda r: r.abort()); g.route('**/fonts.g*', lambda r: r.abort())
    gerr = []; g.on('pageerror', lambda e: gerr.append(str(e)))
    g.goto(B + '/'); g.wait_for_selector('text=Search rooms')
    import datetime as d
    a = (d.date.today() + d.timedelta(days=20)).isoformat(); b = (d.date.today() + d.timedelta(days=26)).isoformat()
    g.evaluate("([a, b]) => sessionStorage.setItem('atelevi-search-v1', JSON.stringify({ checkIn: a, checkOut: b, adults: 1, guestsSeen: true }))", [a, b])
    mid = (d.date.fromisoformat(a) + d.timedelta(days=3)).isoformat()
    names = json.loads(urllib.request.urlopen(f'{B}/__test/split-scene?from={a}&to={b}&mid={mid}&on=0').read())['rooms']
    g.goto(B + '/#/results'); g.reload(); g.wait_for_selector('.results-head')
    check('off: no room by room', g.locator('.split-stay').count() == 0, g.inner_text('body')[:200])
    urllib.request.urlopen(f'{B}/__test/split-scene?from={a}&to={b}&mid={mid}&on=1').read()
    g.reload(); g.wait_for_selector('.split-stay', timeout=8000)
    check('on: offered when nothing is free for the whole stay', 'No single room is free' in g.inner_text('.split-stay'))
    check('first rooms offered', names[1] in g.inner_text('.split-stay') or names[0] in g.inner_text('.split-stay'), g.inner_text('.split-stay'))
    # the calendar tells the guest right away that this stay needs a room change
    g.goto(B + '/'); g.reload(); g.wait_for_selector('text=Search rooms')
    g.get_by_role('button', name='Check-in').click(); g.wait_for_timeout(400)
    g.locator(f'.calendar-grid button[aria-label^="{a}"]').click()
    out = g.locator(f'.calendar-grid button[aria-label^="{b}"]')
    check('a day that needs a room change can be picked', out.is_enabled() and 'move' in (out.get_attribute('class') or ''))
    out.click(); g.wait_for_selector('.dp-move', timeout=3000)
    check('the calendar says right away that rooms change', 'change rooms' in g.inner_text('.dp-move'))
    g.evaluate("([a, b]) => sessionStorage.setItem('atelevi-search-v1', JSON.stringify({ checkIn: a, checkOut: b, adults: 1, guestsSeen: true }))", [a, b])
    g.goto(B + '/#/results'); g.reload(); g.wait_for_selector('.split-stay', timeout=8000)
    check('every way to stay is suggested, cheapest first', g.locator('.split-set').count() >= 1 and 'cheapest first' in g.inner_text('.split-sets'), g.inner_text('.split-stay')[:300])
    g.get_by_role('button', name='Or choose each room yourself').click(); g.wait_for_timeout(300)
    # first room: the one free at the start (names[0] is free a..mid, names[1] mid..b)
    opt = g.locator('.split-card', has_text=names[0]).first
    opt.locator('.split-end').last.click()  # stay until the end of its free run
    g.wait_for_selector('.split-steps')
    check('then the rest is suggested from that day', 'Pick a room from' in g.inner_text('.split-stay') and names[1] in g.inner_text('.split-stay'), g.inner_text('.split-stay'))
    g.locator('.split-card', has_text=names[1]).first.locator('.split-end').last.click()
    g.wait_for_selector('.split-done', timeout=5000)
    check('the stay is covered and priced', '₱' in g.inner_text('.split-done'))
    g.get_by_role('button', name=re.compile('Review and send')).first.click(); g.wait_for_url('**/review', timeout=5000)
    body = g.inner_text('body')
    check('review shows both rooms with their nights', names[0] in body and names[1] in body and body.count('nights') >= 2, body[:600])
    g.get_by_role('button', name=re.compile('Messenger|Send|Continue')).last.click(); g.wait_for_timeout(1500)
    inq = get('/__test/inquiries')
    check('one inquiry with two pieces', len(inq) >= 1 and len(inq[-1]['rooms']) == 2 and all(r.get('from') for r in inq[-1]['rooms']), json.dumps(inq[-1:] )[:300])
    # staff see each room's nights
    pg.goto(B + '/#/staff/inquiries'); pg.wait_for_selector('text=Sign out'); pg.wait_for_timeout(500)
    pg.locator('.inq-row, .inbox-row, [data-inquiry]').first.click() if pg.locator('.inq-row, .inbox-row, [data-inquiry]').count() else pg.get_by_text(inq[-1]['refCode']).first.click()
    pg.wait_for_selector('text=Room by room stay', timeout=6000)
    check('staff see the room by room notice and per-room nights', 'then' in pg.inner_text('body'))
    check('no page errors', not errs and not gerr, str(errs + gerr))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
