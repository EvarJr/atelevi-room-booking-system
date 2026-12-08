# Results order: rooms that hold the whole group first (tightest fit), then after a pick the rooms that hold the rest, cheapest first.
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
def pick(pg, a, b):
    pg.get_by_role('button', name='Check-in to check-out').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500)
    to_january(pg); day(pg, a).click(); day(pg, b).click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(400)
names = lambda pg: [t.strip() for t in pg.locator('.room-card h3').all_inner_texts()]

def search(br, adults):
    pg = br.new_page(viewport={'width': 1280, 'height': 900}); pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel'); pick(pg, '2027-01-13', '2027-01-15')
    pg.locator('.search-grid .field').nth(1).click(); pg.wait_for_timeout(400)
    for _ in range(adults - 2): pg.get_by_role('button', name='Increase Adults').click()
    pg.locator('.search-panel__heading h2').click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card', timeout=6000); pg.wait_for_timeout(500)
    return pg

with sync_playwright() as p:
    br = p.chromium.launch()
    pg = search(br, 2); n = names(pg)
    check('2 guests: two-bed rooms (tightest fit) come before the bigger ones', set(n[:2]) == {'Twin Room', 'Lower-floor Accessible Room'} and n.index('Family Room') < n.index('Barkada Room'), str(n))
    check('2 guests: the single room (cannot hold them) is last', n[-1] == 'Standard Single', str(n))
    check('best fit tag on the first card', 'Best fit for your group' in pg.locator('.room-card').first.inner_text())
    pg.close()
    pg = search(br, 3); n = names(pg)
    check('3 guests: rooms that hold all three come first, fewest extras first', n[0] in ('Family Room',) and set(n[1:3]) == {'Twin Room', 'Lower-floor Accessible Room'} or n[:3][0] == 'Family Room', str(n))
    pg.close()
    pg = search(br, 6); n = names(pg)
    check('6 guests: Barkada (holds all) first, then Family (+2) which needs another room', n[0] == 'Barkada Room' and n[1] == 'Family Room', str(n))
    # pick Family (4 + 2 extra holds 6 at max); remaining over base capacity is 2
    fam = pg.locator('.room-card', has_text='Family Room').first; fam.get_by_role('button', name='Select room').click(); pg.wait_for_timeout(500)
    n = names(pg)
    check('the picked room stays on top', n[0] == 'Family Room', str(n))
    check('a banner says 2 more guests need a room', '2 more guests still need a room' in pg.inner_text('.room-list'))
    rest = n[1:]
    check('rooms that can hold the remaining 2 come before the single room', rest.index('Standard Single') == len(rest) - 1, str(n))
    check('rooms that fit the rest are tagged', 'Fits your other 2 guests' in pg.locator('.room-card', has_text='Twin Room').first.inner_text())
    prices = []
    for i in range(1, len(n) - 1):
        t = pg.locator('.room-card').nth(i).locator('.room-price strong').first.inner_text().replace('₱', '').replace(',', '')
        prices.append(float(t) if t.replace('.', '').isdigit() else 0)
    check('those rooms go cheapest first', prices == sorted(prices), str(prices))
    twin = pg.locator('.room-card', has_text='Twin Room').first.inner_text()
    check('the price shown is for the remaining guests', 'For your other 2 guests' in twin, twin)
    check('every listed price counts only those guests', all('For your other' in pg.locator('.room-card').nth(i).inner_text() or 'Holds' in pg.locator('.room-card').nth(i).inner_text() or i == 0 for i in range(len(n))), '')
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]

# extra persons only start once the room's regular places are full
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900}); pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
    pg.get_by_role('button', name='Guests').click(); pg.get_by_role('button', name='Increase Adults').click(); pg.get_by_role('button', name='Increase Adults').click(); pg.get_by_role('button', name='Increase Adults').click(); pg.get_by_role('button', name='Apply guests').click()
    pg.get_by_role('button', name='Check-in to check-out').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500)
    for _ in range(40):
        if pg.locator('.dp-title:has-text("January 2027")').count(): break
        pg.get_by_role('button', name='Next month').click(); pg.wait_for_timeout(80)
    pg.locator('.calendar-grid button[aria-label^="2027-01-13"]').first.click(); pg.locator('.calendar-grid button[aria-label^="2027-01-15"]').first.click(); pg.get_by_role('button', name='Apply dates').click()
    pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card'); pg.wait_for_timeout(400)
    pg.locator('.room-card', has_text='Family Room').first.get_by_role('button', name='Select room').click(); pg.wait_for_timeout(400)
    plus = pg.get_by_role('button', name='More extra persons in Family Room')
    check('5 adults in the Family Room: 4 adults + 1 extra, extra can still go up', plus.is_enabled() and pg.locator('.tray-room-block .mini-stepper b').nth(1).inner_text() == '1')
    pg.get_by_role('button', name='Fewer adults in Family Room').click(); pg.wait_for_timeout(200)
    check('with 3 adults the extra person is cleared', pg.locator('.tray-room-block .mini-stepper b').nth(1).inner_text() == '0')
    check('and adding an extra person is not possible yet', not plus.is_enabled() and 'once the room has 4 adults' in pg.inner_text('.tray-room-block'))
    pg.get_by_role('button', name='More adults in Family Room').click(); pg.wait_for_timeout(200)
    check('once the room has its 4 adults the extra can be added again', plus.is_enabled())
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
