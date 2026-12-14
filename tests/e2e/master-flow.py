# Master switch: the site becomes the final truth, then the sheets are read again.
import re, json, urllib.request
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
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/openstreetmap*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.get_by_role('button', name='Rooms', exact=True).first.click(); pg.wait_for_selector('.gt-row')
    pg.get_by_role('tab', name=re.compile('^Availability sheet')).click(); pg.wait_for_selector('text=Who decides what is booked')
    check('starts with the sheets counting', pg.get_by_text('The sheets still count').count() == 1)
    # no staff board yet: refused with a reason
    pg.get_by_role('button', name='Make the site the final truth').first.click()
    pg.locator('.modal').get_by_role('button', name='Make the site the final truth').click(); pg.wait_for_timeout(700)
    check('refused until the board is connected', 'Connect the staff board first' in pg.inner_text('body'))
    # connect a board link, then switch on
    pg.get_by_label('Script link').last.fill('https://script.google.com/macros/s/AKboard/exec?key=abcdef123456')
    pg.get_by_role('button', name='Save and update').last.click(); pg.wait_for_timeout(1500)
    pg.get_by_role('button', name='Make the site the final truth').first.click()
    pg.locator('.modal').get_by_role('button', name='Make the site the final truth').click(); pg.wait_for_selector('text=The site is the final truth', timeout=8000)
    check('the card says the site is the final truth', pg.get_by_text('Typing in Sheet 1 or Sheet 2 no longer changes anything').count() == 1)
    pg.reload(); pg.wait_for_selector('text=Sign out'); pg.get_by_role('tab', name=re.compile('^Availability sheet')).click(); pg.wait_for_selector('text=Who decides what is booked')
    check('it stays on after a reload', pg.get_by_text('The site is the final truth').count() >= 1)
    pg.get_by_role('button', name='Read the sheets again').first.click()
    pg.locator('.modal').get_by_role('button', name='Read the sheets again').click(); pg.wait_for_selector('text=The sheets still count', timeout=8000)
    check('and switches back', pg.get_by_text('The sheets still count').count() == 1)
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
