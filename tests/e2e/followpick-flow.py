"""A room the guest picks moves to the top of the list and the page follows it."""
import _en  # noqa
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = fail = 0
def check(n, c, x=''):
    global ok, fail
    if c: ok += 1
    else: fail += 1; print('FAIL', n, x)
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    g = br.new_page(viewport={'width': 1280, 'height': 600}); g.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): g.route(pat, lambda r: r.abort())
    g.goto(B + '/#/'); g.evaluate("sessionStorage.setItem('atelevi-search-v1', JSON.stringify({checkIn:'2027-01-13',checkOut:'2027-01-15',adults:2,kids:[],rooms:1}))")
    g.goto(B + '/#/results'); g.reload(); g.wait_for_selector('.results-page .room-card'); g.wait_for_timeout(1200)
    cards = g.locator('.results-page .room-card'); n = cards.count()
    check('there are several rooms', n >= 3, str(n))
    last = cards.nth(n - 1); name = last.locator('h3, h2').first.inner_text()
    last.scroll_into_view_if_needed(); g.wait_for_timeout(300)
    last.get_by_role('button', name='Select').first.click(); g.wait_for_timeout(1500)
    first = g.locator('.results-page .room-card').first
    check('the picked room is now first in the list', 'room-card--selected' in (first.get_attribute('class') or '') and name in first.inner_text())
    top = first.evaluate('e => e.getBoundingClientRect().top')
    check('the page followed it to the top of the screen', 0 <= top < 250, str(top))
    check('no script errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {fail} failed')
