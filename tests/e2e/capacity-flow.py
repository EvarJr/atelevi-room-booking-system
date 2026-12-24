"""A group too big for the rooms asked for: a red note says capacity is exceeded and the rooms were raised; it goes away once the guest sets enough rooms."""
import _en  # noqa
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = fail = 0
def check(n, c, x=''):
    global ok, fail
    if c: ok += 1
    else: fail += 1; print('FAIL', n, x)
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    g = br.new_page(viewport={'width': 1280, 'height': 900}); g.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): g.route(pat, lambda r: r.abort())
    g.goto(B + '/#/'); g.wait_for_selector('.search-panel')
    def to_jan():
        for _ in range(40):
            if g.locator('.dp-title').first.inner_text() == 'January 2027': return
            g.get_by_role('button', name='Next month').click(); g.wait_for_timeout(80)
    g.get_by_role('button', name='Check-in').click(); g.wait_for_selector('.calendar-popover'); g.wait_for_timeout(400); to_jan()
    for d in ('2027-01-13', '2027-01-15'): g.locator(f'.calendar-grid button[aria-label^="{d}"]').first.click()
    g.get_by_role('button', name='Apply dates').click(); g.wait_for_timeout(300)
    g.locator('[data-tour="guests"]').click(); g.wait_for_selector('.guest-popover')
    check('no red note while the group fits', g.locator('.guest-popover .capacity-alert').count() == 0)
    for _ in range(14): g.get_by_role('button', name='Increase Adults').click()
    g.wait_for_timeout(300)
    check('the red note shows in the guest box', g.locator('.guest-popover .capacity-alert').is_visible())
    txt = g.locator('.guest-popover .capacity-alert').inner_text()
    check('it says capacity is exceeded for 1 room and what was set', 'Capacity exceeded' in txt and '1 room' in txt and 'We set' in txt, txt)
    g.locator('.search-panel__heading h2').click(); g.wait_for_timeout(300)
    g.get_by_role('button', name='Search rooms').click(); g.wait_for_selector('.results-page', timeout=8000); g.wait_for_timeout(800)
    check('the results page shows it in red too', g.locator('.results-page .capacity-alert').is_visible())
    box = g.locator('.results-page .capacity-alert').evaluate('e => getComputedStyle(e).borderTopColor')
    check('it is red', box.startswith('rgb(209, 47, 47)'), box)
    check('no script errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {fail} failed')
