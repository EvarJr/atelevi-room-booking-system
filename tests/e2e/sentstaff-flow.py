# Staff check rooms for a guest: they copy the quotation without saving anything; once the guest confirms they save the inquiry and mark it Booked from the Inquiries tab.
import _en  # noqa: F401
import urllib.request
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
    def to_review():
        pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
        pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500); to_january(pg)
        pg.locator('.calendar-grid button[aria-label^="2027-01-20"]').first.click(); pg.locator('.calendar-grid button[aria-label^="2027-01-22"]').first.click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(400)
        pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card'); pg.wait_for_timeout(400)
        pg.locator('.room-card').first.get_by_role('button', name='Select room').click(); pg.wait_for_timeout(400)
        pg.get_by_role('button', name='Review and send').first.click(); pg.wait_for_selector('.review-page'); pg.wait_for_timeout(1200)
    # a guest (not signed in) sees no staff quotation and the normal send button
    to_review()
    check('a guest sees no staff card', pg.locator('.sent-staff').count() == 0 and pg.get_by_role('button', name='Send inquiry on Messenger').count() == 1)
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('.sidebar-nav', timeout=8000)
    pg.get_by_role('button', name='Check rooms and quote').first.click(); pg.wait_for_selector('.search-panel')
    check('staff can exit the guest page', pg.get_by_role('button', name='Exit guest page').count() == 1)
    pg.get_by_role('button', name='Exit guest page').click(); pg.wait_for_selector('.sidebar-nav', timeout=6000)
    check('exit goes back to the Inquiries tab', pg.url.endswith('/staff/inquiries'), pg.url)
    pg.get_by_role('button', name='Check rooms and quote').first.click(); pg.wait_for_selector('.search-panel')
    to_review(); pg.wait_for_selector('.sent-staff', timeout=6000)
    check('staff get the quotation to copy', len(pg.locator('.sent-staff textarea').input_value()) > 40, pg.locator('.sent-staff textarea').input_value()[:120])
    check('nothing is sent yet: the button asks for the guest to confirm', pg.get_by_role('button', name='Guest confirmed: save the inquiry').count() == 1 and pg.get_by_role('button', name='Send inquiry on Messenger').count() == 0)
    pg.get_by_role('button', name='Copy quotation').click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Guest confirmed: save the inquiry').click(); pg.wait_for_url('**/sent', timeout=8000); pg.wait_for_selector('.sent-staff', timeout=8000)
    pg.get_by_role('button', name='Open inquiry to mark Booked').click(); pg.wait_for_selector('.inq-detail', timeout=8000)
    check('it opens that inquiry in the inbox', 'New' in pg.locator('.inq-head').inner_text(), pg.locator('.inq-head').inner_text())
    pg.get_by_role('radio', name='Booked').click(); pg.wait_for_selector('.preflight', timeout=6000)
    check('booking shows the Before you book check', pg.locator('.preflight').count() == 1)
    check('no page errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
