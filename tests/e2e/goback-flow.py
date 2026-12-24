"""Back returns to the page the guest came from; with no earlier page it falls back to a sensible one."""
import _en  # noqa
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = fail = 0
def check(n, c, x=''):
    global ok, fail
    if c: ok += 1
    else: fail += 1; print('FAIL', n, x)
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    def to_january():
        for _ in range(40):
            if pg.locator('.dp-title:has-text("January 2027")').count(): return
            pg.get_by_role('button', name='Next month').click(); pg.wait_for_timeout(80)
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500); to_january()
    for d in ('2027-01-13', '2027-01-15'): pg.locator(f'.calendar-grid button[aria-label^="{d}"]').first.click()
    pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(400)
    pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card', timeout=8000); pg.wait_for_timeout(500)
    check('the results page opened', pg.evaluate('location.hash') == '#/results', pg.evaluate('location.hash'))
    pg.get_by_role('button', name='Back', exact=True).first.click(); pg.wait_for_timeout(600)
    check('Back from the results returns to Home, where the guest came from', pg.evaluate('location.hash') in ('#/', ''), pg.evaluate('location.hash'))
    # from the Rooms page the same Back returns to Rooms
    pg.evaluate("location.hash = '/rooms'"); pg.wait_for_timeout(500); pg.evaluate("location.hash = '/results'"); pg.wait_for_selector('.room-card', timeout=8000); pg.wait_for_timeout(400)
    pg.get_by_role('button', name='Back', exact=True).first.click(); pg.wait_for_timeout(600)
    check('Back returns to the Rooms page when the guest came from there', pg.evaluate('location.hash') == '#/rooms', pg.evaluate('location.hash'))
    check('no script errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {fail} failed')
