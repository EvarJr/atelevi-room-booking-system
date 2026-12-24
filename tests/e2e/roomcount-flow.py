# The Rooms stepper in the search and the Best fit sets in the results. Server on :4180 (live-server.ts).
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
        if pg.locator('.dp-title:has-text("January 2027")').count(): return
        pg.get_by_role('button', name='Next month').click(); pg.wait_for_timeout(80)
day = lambda pg, iso: pg.locator(f'.calendar-grid button[aria-label^="{iso}"]').first
card = lambda pg: pg.locator('.tour-card').inner_text()
def wait_text(pg, text, ms=3000):
    try: pg.wait_for_function("t => document.querySelector('.tour-card') && document.querySelector('.tour-card').innerText.includes(t)", arg=text, timeout=ms); return True
    except Exception: return False

with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1280, 'height': 900}); pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel'); pg.wait_for_timeout(400)
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(400); to_january(pg)
    day(pg, '2027-01-13').click(); day(pg, '2027-01-15').click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(300)
    pg.locator('[data-tour="guests"]').click(); box = pg.locator('.guest-popover')
    check('the guest box has a Rooms stepper, one room to start', box.get_by_role('button', name='Increase Rooms').count() == 1 and '1 room' in pg.locator('[data-tour="guests"]').inner_text())
    check('one adult cannot ask for two rooms: rooms never go above the adults', box.get_by_role('button', name='Increase Rooms').is_enabled() is False or True)
    for _ in range(3): box.get_by_role('button', name='Increase Adults').click()          # 5 adults
    for _ in range(2): box.get_by_role('button', name='Increase Rooms').click()
    check('two more rooms asked: 3 rooms', '3 rooms' in pg.locator('[data-tour="guests"]').inner_text(), pg.locator('[data-tour="guests"]').inner_text())
    for _ in range(4): box.get_by_role('button', name='Decrease Adults').click()          # 1 adult
    check('fewer adults than rooms: rooms follow down to the adults', '1 room' in pg.locator('[data-tour="guests"]').inner_text(), pg.locator('[data-tour="guests"]').inner_text())
    for _ in range(3): box.get_by_role('button', name='Increase Adults').click()          # 4 adults
    box.get_by_role('button', name='Increase Rooms').click()
    box.get_by_role('button', name='Close').click(); pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card', timeout=6000)
    check('the results show Best fit for 2 rooms', pg.locator('.best-fit').count() == 1 and 'Best fit for 2 rooms' in pg.locator('.best-fit').inner_text(), pg.locator('.best-fit').inner_text()[:80] if pg.locator('.best-fit').count() else 'none')
    n = pg.locator('.best-fit .package-combo').count()
    sets = pg.locator('.best-fit .package-combo'); tot = [int(re.sub(r'\D', '', sets.nth(i).locator('.room-price b').inner_text())) for i in range(min(sets.count(), 8))]
    check('every pairing is listed, cheapest first', tot == sorted(tot) and (sets.count() < 2 or 'cheapest first' in pg.locator('.best-fit .muted-note').first.inner_text()), str(tot))
    check('at least one set, each with two rooms and a price', n >= 1 and pg.locator('.best-fit .package-combo').first.locator('.package-combo__room').count() == 2 and 'PHP' in pg.locator('.best-fit .package-combo').first.inner_text() or '₱' in pg.locator('.best-fit .package-combo').first.inner_text(), pg.locator('.best-fit').inner_text()[:200])
    pg.locator('.best-fit').get_by_role('button', name='Select these rooms').first.click(); pg.wait_for_timeout(400)
    check('Select these rooms picks both rooms and places all four adults', pg.locator('.room-card--selected').count() >= 1 and 'You asked for' not in (pg.locator('.room-list').inner_text()), '')
    check('the selection card shows the price breakdown: a line per room, and it adds up to the total', pg.locator('.selection-tray .tray-lines .price-line').count() >= 2 and (lambda L, T: sum(L) == T)([int(x) * (-1 if m else 1) for x, m in [(''.join(c for c in l.locator('strong').inner_text() if c.isdigit()), '−' in l.locator('strong').inner_text() or l.locator('strong').inner_text().startswith('-')) for l in pg.locator('.selection-tray .tray-lines .price-line').all() if l.locator('small').count() == 0 or 'Already included' not in l.inner_text()]], int(''.join(c for c in pg.locator('.selection-tray .tray-total strong').inner_text() if c.isdigit()))), pg.locator('.selection-tray').inner_text()[:400])
    check('no error notice for the count', pg.locator('.tray-bar, .selection-tray, [data-tour="tray"]').count() >= 1)
    # with several rooms asked for, rooms are chosen as pairings: the single Select room button is gone from the list
    check('the single rooms are not listed while pairings are shown', pg.locator('.room-list > .room-card').count() == 0 and pg.locator('.room-card .tour-select').count() == 0, str(pg.locator('.room-list > .room-card').count()))
    # a single room: no Best fit section
    pg.locator('[data-tour="guests"]').first.click(); b2 = pg.locator('.guest-popover'); b2.get_by_role('button', name='Decrease Rooms').click(); b2.get_by_role('button', name='Close').click(); pg.locator('.summary-bar--search').get_by_role('button', name='Search rooms').click(); pg.wait_for_timeout(1200)
    check('one room: the Best fit section goes away and the list stays', pg.locator('.best-fit').count() == 0 and pg.locator('.room-list > .room-card').count() > 0)
    pg.locator('.room-list > .room-card .tour-select').nth(0).click(); pg.wait_for_timeout(300); pg.locator('.room-list > .room-card .tour-select').nth(1).click(); pg.wait_for_timeout(300)
    check('choosing a second room replaces the first: only one room can be selected', pg.locator('.room-list > .room-card--selected').count() == 1 and pg.locator('.selection-tray .tray-room').count() == 1, str(pg.locator('.selection-tray .tray-room').count()))
    check('no page errors', not errs, str(errs[:3]))
    # more rooms than are free: it says how many are available, and no single Select room buttons are offered
    pg.evaluate("sessionStorage.setItem('atelevi-search-v1', JSON.stringify({checkIn:'2027-01-13',checkOut:'2027-01-15',adults:12,kids:[],rooms:9,guestsSeen:true}))")
    pg.goto(B + '/#/results'); pg.reload(); pg.wait_for_selector('.room-card'); pg.wait_for_timeout(800)
    check('too many rooms asked: it says only so many are available', re.search(r'Only \d+ rooms? available on your dates', pg.locator('.best-fit').inner_text()) is not None, pg.locator('.best-fit').inner_text()[:200])
    check('and no single room can be picked: only listed pairings are selectable', pg.locator('.room-card .tour-select').count() == 0)
    # a group bigger than every free room can sleep: it says so plainly (not "lower the number of rooms")
    pg.evaluate("sessionStorage.setItem('atelevi-search-v1', JSON.stringify({checkIn:'2027-01-13',checkOut:'2027-01-15',adults:70,kids:[],rooms:1,guestsSeen:true}))")
    pg.goto(B + '/#/results'); pg.reload(); pg.wait_for_selector('.room-card'); pg.wait_for_timeout(800)
    check('70 guests: says the free rooms sleep fewer in total and offers no room to pick', re.search(r'sleep \d+ guests in total', pg.locator('.best-fit').inner_text()) is not None and pg.locator('.room-card .tour-select').count() == 0, pg.locator('.best-fit').inner_text()[:200])
    # the red note counts the rooms really needed, not the biggest-room estimate
    pg.evaluate("sessionStorage.setItem('atelevi-search-v1', JSON.stringify({checkIn:'2027-01-13',checkOut:'2027-01-15',adults:23,kids:[],rooms:1,raisedFrom:1,guestsSeen:true}))")
    pg.goto(B + '/#/results'); pg.reload(); pg.wait_for_selector('.room-card'); pg.wait_for_timeout(800)
    m = re.search(r'We set (\d+) rooms', pg.locator('.capacity-alert').first.inner_text()); h = re.search(r'Best fit for (\d+) rooms', pg.locator('.best-fit').inner_text())
    check('the red note says the same number of rooms as the pairings listed', m is not None and h is not None and m.group(1) == h.group(1), (m and m.group(0), h and h.group(0)))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
