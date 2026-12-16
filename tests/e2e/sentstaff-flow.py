# Staff make an inquiry for a guest: the "Inquiry ready" page offers the quotation, "Mark quote sent" (Quoted) and a way to confirm the booking.
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(n, c, x=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1; fails.append(f'{n} {x}')
def to_january(pg):
    for _ in range(40):
        if pg.locator('.dp-title:has-text("January 2027")').count(): return
        pg.get_by_role('button', name='Next month').click(); pg.wait_for_timeout(80)
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    pg = br.new_page(viewport={'width': 1280, 'height': 900}); pg.on('pageerror', lambda e: errs.append(str(e)))
    for u in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(u, lambda r: r.abort())
    # a guest (not signed in) sees no staff card
    def make():
        pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
        pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500); to_january(pg)
        pg.locator('.calendar-grid button[aria-label^="2027-01-20"]').first.click(); pg.locator('.calendar-grid button[aria-label^="2027-01-22"]').first.click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(400)
        pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card'); pg.wait_for_timeout(400)
        pg.locator('.room-card').first.get_by_role('button', name='Select room').click(); pg.wait_for_timeout(400)
        pg.get_by_role('button', name='Review and send').first.click(); pg.wait_for_selector('.review-page'); pg.wait_for_timeout(500)
        pg.get_by_role('button', name='Send inquiry', exact=False).first.click(); pg.wait_for_url('**/sent', timeout=8000); pg.wait_for_timeout(1200)
    make()
    check('a guest sees no staff card', pg.locator('.sent-staff').count() == 0)
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=BQ-', timeout=8000)
    make(); pg.wait_for_selector('.sent-staff', timeout=6000)
    check('staff see the card with the quotation', pg.locator('.sent-staff .quotation').count() == 1 and 'New' in pg.locator('.sent-staff__status').inner_text(), pg.locator('.sent-staff').inner_text()[:200])
    pg.get_by_role('button', name='Mark quote sent').click(); pg.wait_for_timeout(900)
    check('Mark quote sent sets Quoted', 'Quoted' in pg.locator('.sent-staff__status').inner_text() and pg.get_by_role('button', name='Quote sent').is_disabled(), pg.locator('.sent-staff__status').inner_text())
    pg.get_by_role('button', name='Guest confirmed: book it').click(); pg.wait_for_selector('.inq-detail', timeout=8000)
    check('it opens that inquiry in the inbox', 'Quoted' in pg.locator('.inq-head').inner_text(), pg.locator('.inq-head').inner_text())
    pg.get_by_role('radio', name='Booked').click(); pg.wait_for_selector('.preflight', timeout=6000)
    check('booking shows the Before you book check', pg.locator('.preflight').count() == 1)
    check('no page errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
