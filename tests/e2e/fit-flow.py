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
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500)
    to_january(pg); day(pg, a).click(); day(pg, b).click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(400)
names = lambda pg: [t.strip() for t in pg.locator('.room-card h3').all_inner_texts()]

def search(br, adults):
    pg = br.new_page(viewport={'width': 1280, 'height': 900}); pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel'); pick(pg, '2027-01-13', '2027-01-15')
    pg.locator('.search-grid .field').nth(2).click(); pg.wait_for_timeout(400)
    for _ in range(adults - 2): pg.get_by_role('button', name='Increase Adults').click()
    pg.locator('.search-panel__heading h2').click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card', timeout=6000); pg.wait_for_timeout(500)
    return pg

with sync_playwright() as p:
    br = p.chromium.launch()
    def totals(pg):
        return [int(''.join(ch for ch in pg.locator('.room-card').nth(i).locator('.room-price span').first.inner_text().split('₱')[-1] if ch.isdigit()) or 0) for i in range(pg.locator('.room-card').count())]
    pg = search(br, 2); n = names(pg)
    check('2 guests: the cheapest rooms are listed first by default', pg.locator('.filter-panel input[type=checkbox]').nth(2).is_checked() and totals(pg) == sorted(totals(pg)), str(totals(pg)))
    check('2 guests: only rooms that hold both are shown (not the single room), and only free ones', 'Standard Single' not in n and pg.locator('.filter-panel input[type=checkbox]').first.is_checked(), str(n))
    pg.close()
    pg = search(br, 3); n = names(pg)
    check('3 guests: only rooms that hold all three are shown (the single room is not)', 'Family Room' in n and 'Twin Room' in n and 'Standard Single' not in n, str(n))
    check('3 guests: cheapest first', totals(pg) == sorted(totals(pg)), str(totals(pg)))
    pg.close()
    pg = search(br, 6); n = names(pg)
    check('6 guests: only the rooms that hold all six are shown, cheapest first', n == ['Family Room', 'Barkada Room'] and totals(pg) == sorted(totals(pg)), str(n))
    pg.close()
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]

# extra persons only start once the room's regular places are full
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900}); pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
    pg.get_by_role('button', name='Guests').click(); pg.get_by_role('button', name='Increase Adults').click(); pg.get_by_role('button', name='Increase Adults').click(); pg.get_by_role('button', name='Increase Adults').click(); pg.get_by_role('button', name='Apply guests').click()
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500)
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
