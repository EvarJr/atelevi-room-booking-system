# An admin can be added with no email: username and password are enough, no code is asked.
import re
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
    pg.get_by_role('button', name='People').click(); pg.wait_for_selector('text=People who can sign in')
    pg.get_by_role('button', name='Add admin').click()
    pg.locator('.modal input').nth(0).fill('Ben Reyes')
    check('the form says email is optional', pg.get_by_text('Their email (optional)').count() == 1)
    pg.get_by_role('button', name='Add admin').last.click(); pg.wait_for_selector('text=Share these details privately')
    box = pg.inner_text('.share-box'); tmp = re.search(r'Temporary password: (\S+)', box).group(1)
    check('the share note says password only', 'username and password' in box and '6-digit' not in box, box)
    pg.get_by_role('button', name='Done').click()
    check('listed with no email', 'no email' in pg.inner_text('body'))
    pg.get_by_role('button', name='Sign out').first.click(); pg.wait_for_selector('text=Continue with Google')
    pg.get_by_label('Username').fill('ben.reyes'); pg.get_by_label('Password').fill(tmp); pg.get_by_role('button', name='Continue').click()
    pg.wait_for_selector('text=Choose your own password', timeout=8000)
    check('signed in without an email code', 'Check your email' not in pg.inner_text('body'))
    check('page had no errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
