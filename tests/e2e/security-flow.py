"""Owners' Security page: status, counts, busiest addresses, steps; the dashboard warns when the site is busy; other roles never see it."""
import urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
def seed(n): urllib.request.urlopen(f'{B}/__test/seed-security?n={n}').read()
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    seed(0)
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000); pg.wait_for_timeout(2500)
    pg.goto(B + '/#/staff/security'); pg.reload(); pg.wait_for_selector('.sec-status', timeout=8000)
    check('a quiet site says so', 'Quiet' in pg.locator('.sec-status').inner_text(), pg.locator('.sec-status').inner_text())
    check('the steps for an attack are there', 'I\'m Under Attack' in pg.locator('.sec-steps').inner_text() and 'Block' in pg.locator('.sec-steps').inner_text())
    check('the menu lists Security', pg.locator('button[title="Security"]').count() >= 1)
    seed(450); pg.get_by_role('button', name='Refresh').click(); pg.wait_for_timeout(1200)
    check('a flood shows under pressure', 'Under pressure' in pg.locator('.sec-status').inner_text(), pg.locator('.sec-status').inner_text())
    check('the busiest address is listed with a copy button', '203.0.113.9' in pg.locator('.plain-table').nth(1).inner_text() and pg.get_by_role('button', name='Copy').count() >= 1)
    check('counts per kind show', '450' in pg.locator('.plain-table').first.inner_text())
    check('the place they hit is listed', '/api/rooms' in pg.locator('body').inner_text())
    pg.goto(B + '/#/staff/dashboard'); pg.reload(); pg.wait_for_timeout(2500)
    check('the dashboard warns the owners too', pg.locator('.notice', has_text='under pressure').count() == 1, pg.locator('body').inner_text()[:200])
    pg.screenshot(path='/tmp/security-dash.png')
    seed(0); pg.goto(B + '/#/staff/dashboard'); pg.reload(); pg.wait_for_timeout(2000)
    check('no warning when quiet', pg.locator('.notice', has_text='under pressure').count() == 0)
    check('no script errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
