# The "Developed by" credit: hidden without a link, shown in the footer after a super admin sets it with the credit password.
import json, urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/'); pg.wait_for_selector('footer')
    check('no credit without a link', pg.locator('.dev-credit').count() == 0)
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.goto(B + '/#/staff/system'); pg.reload(); pg.wait_for_selector('text=Developer credit', timeout=8000)
    pg.locator('.fold-head', has_text='Developer credit').click()
    pg.get_by_label('Link to the portfolio').fill('https://example.com/me')
    pg.locator('.fold-body input[type=password]').first.fill('not-the-password')
    pg.get_by_role('button', name='Save credit').click(); pg.wait_for_selector('text=Wrong password')
    check('wrong password refused', pg.locator('text=Wrong password').count() >= 1)
    pg.goto(B + '/'); urllib.request.urlopen(B + '/__test/credit').read(); pg.reload(); pg.wait_for_selector('.dev-credit', timeout=8000)
    a = pg.locator('.dev-credit')
    check('credit link text', 'Developed by Test Dev' in a.inner_text())
    check('credit opens the portfolio in a new tab, safely', a.get_attribute('href') == 'https://example.com/me' and a.get_attribute('target') == '_blank' and 'noopener' in a.get_attribute('rel'))
    check('no page errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
