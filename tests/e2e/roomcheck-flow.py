"""Room check: the front desk checks each room against the system; mismatches are flagged on the page, the menu and the dashboard."""
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 390, 'height': 844}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', state='attached', timeout=8000); pg.wait_for_timeout(2500)
    pg.goto(B + '/#/staff/roomcheck'); pg.reload(); pg.wait_for_selector('.rc-card', timeout=8000)
    n = pg.locator('.rc-card').count()
    check('every room has a card', n >= 3, n)
    check('the summary starts at zero', '0 of ' in pg.locator('.rc__summary').inner_text(), pg.locator('.rc__summary').inner_text())
    check('later day is disabled today', pg.get_by_role('button', name='Later day').is_disabled())
    check('big touch targets', pg.locator('.rc-btn').first.bounding_box()['height'] >= 47)
    pg.locator('.rc-card').first.get_by_role('button', name='It is the same as the system').click(); pg.wait_for_timeout(900)
    check('one tap agrees', 'Matches the system' in pg.locator('.rc-card').first.inner_text() and 'Final record' in pg.locator('.rc-card').first.inner_text(), pg.locator('.rc-card').first.inner_text())
    check('progress moves', '1 of ' in pg.locator('.rc__summary').inner_text())
    c2 = pg.locator('.rc-card').nth(1); c2.get_by_role('button', name='It is different').click()
    c2.locator('.rc-edit__status label', has_text='Occupied').click(); c2.get_by_label('Guest name').fill('Maria Santos'); c2.get_by_role('button', name='One more guest').click()
    c2.get_by_role('button', name='Save what I found').click(); pg.wait_for_timeout(900)
    t = pg.locator('.rc-card').nth(1).inner_text()
    check('a difference is flagged in words', 'Does not match' in t and 'Different:' in t, t)
    check('no final record while they differ', 'Final record' not in t)
    check('the mismatch count shows', '1 does not match' in pg.locator('.rc__summary').inner_text(), pg.locator('.rc__summary').inner_text())
    pg.get_by_role('radio', name='Does not match').click()
    check('filter shows only the mismatch', pg.locator('.rc-card').count() == 1)
    pg.get_by_role('radio', name='Not checked').click()
    check('filter shows the unchecked', pg.locator('.rc-card').count() == n - 2, pg.locator('.rc-card').count())
    c2b = None
    pg.get_by_role('radio', name='All rooms').click()
    pg.locator('.rc-card').nth(1).get_by_role('button', name='Correct the manual record').click()
    pg.locator('.rc-card').nth(1).locator('.rc-edit__status label', has_text='Vacant').click(); pg.locator('.rc-card').nth(1).get_by_role('button', name='Save what I found').click(); pg.wait_for_timeout(900)
    t = pg.locator('.rc-card').nth(1).inner_text()
    check('correcting the manual record to match makes it final', 'Matches the system' in t and 'after a correction' not in t or 'Final record' in t, t)
    pg.locator('.rc-card').nth(2).get_by_role('button', name='It is different').click(); pg.locator('.rc-card').nth(2).locator('.rc-edit__status label', has_text='Closed').click(); pg.locator('.rc-card').nth(2).get_by_role('button', name='Save what I found').click(); pg.wait_for_timeout(900)
    pg.wait_for_timeout(500)
    pg.goto(B + '/#/staff/dashboard'); pg.reload(); pg.wait_for_timeout(2500)
    check('dashboard warns', pg.locator('.notice', has_text='not match the system').count() == 1, pg.locator('body').inner_text()[:300])
    pg.goto(B + '/#/staff/rooms'); pg.reload(); pg.wait_for_timeout(2000)
    check('no script errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
