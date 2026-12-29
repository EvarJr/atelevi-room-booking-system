"""A page that breaks shows a plain message with a reload button (never a blank screen); the sent page works for a guest without loading any staff code; an out-of-date site reloads itself once."""
import _en  # noqa
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = fail = 0
def check(n, c, x=''):
    global ok, fail
    if c: ok += 1
    else: fail += 1; print('FAIL', n, x)
with sync_playwright() as p:
    br = p.chromium.launch()
    g = br.new_page(viewport={'width': 1000, 'height': 800}); loads = []
    g.on('request', lambda r: loads.append(r.url))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): g.route(pat, lambda r: r.abort())
    g.goto(B + '/#/'); g.wait_for_selector('.search-panel')
    # a page whose saved search is broken
    g.evaluate("sessionStorage.setItem('atelevi-search-v1', JSON.stringify({checkIn:'2027-01-13',checkOut:'2027-01-15',adults:2,kids:null,rooms:1}))")
    g.goto(B + '/#/review'); g.reload(); g.wait_for_timeout(1500)
    txt = g.locator('body').inner_text()
    check('a broken page shows the message, not a blank screen', 'This page did not open' in txt, txt[:200])
    check('with a reload button', g.get_by_role('button', name='Reload the page').count() == 1)
    g.get_by_role('button', name='Reload the page').click(); g.wait_for_timeout(800)
    g.evaluate("sessionStorage.clear()"); g.goto(B + '/#/'); g.reload(); g.wait_for_selector('.search-panel')
    check('after clearing the broken saved search the site opens again', g.locator('.search-panel').count() == 1)
    # the sent page for a guest does not load the staff code
    g.evaluate("sessionStorage.clear()"); loads.clear()
    g.goto(B + '/#/sent'); g.reload(); g.wait_for_timeout(1000)
    check('the sent page opens', g.locator('.sent-card').count() == 1)
    check('a guest never loads the staff inquiry code', not any('SentStaff' in u for u in loads), str([u for u in loads if 'Staff' in u]))
    # a page from an older version of the site: a missing piece reloads the page once
    g.evaluate("sessionStorage.removeItem('atelevi-reloaded'); window.__stay = 1")
    g.evaluate("window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }))"); g.wait_for_timeout(1500)
    check('it reloaded itself once', g.evaluate("window.__stay") is None)
    g.evaluate("window.__stay = 1; window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }))"); g.wait_for_timeout(1200)
    check('and not a second time (no loop)', g.evaluate("window.__stay") == 1)
    br.close()
print(f'{ok} passed, {fail} failed')
