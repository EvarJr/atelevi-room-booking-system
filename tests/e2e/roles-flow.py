# Roles: an owner gives someone a job, edits the checklist, and that person sees only what the job allows.
import re, time
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
STAMP = str(int(time.time()))[-6:]
UNAME = 'aud' + STAMP
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)

    # the owner sees the Roles page with a column for each job
    pg.get_by_role('button', name='Roles', exact=True).first.click(); pg.wait_for_selector('text=What each job may do')
    heads = pg.locator('.roles-grid thead th').all_inner_texts()
    check('a column for each job', all(any(j in h for h in heads) for j in ['Manager', 'Front desk', 'Cashier', 'Housekeeping', 'Auditor']), str(heads))
    sel = pg.get_by_label('Dashboard for Front desk')
    check('front desk has no Dashboard by default', sel.input_value() == 'none')
    sel.select_option('view'); pg.get_by_role('button', name='Save 1 change').click(); pg.wait_for_selector('text=Roles saved')
    pg.reload(); pg.wait_for_selector('text=What each job may do')
    check('the change is kept', pg.get_by_label('Dashboard for Front desk').input_value() == 'view')
    pg.get_by_label('Dashboard for Front desk').select_option('none'); pg.get_by_role('button', name='Save 1 change').click(); pg.wait_for_selector('text=Roles saved')

    # add an auditor
    pg.get_by_role('button', name='People', exact=True).first.click(); pg.wait_for_selector('text=People who can sign in')
    pg.get_by_role('button', name='Add staff').click()
    pg.locator('.modal input').nth(0).fill('Rita Auditor ' + STAMP)
    pg.get_by_label('Job').select_option('auditor')
    pg.locator('.modal input').nth(1).fill(UNAME)
    pg.get_by_role('button', name='Add staff').last.click(); pg.wait_for_selector('text=Share these details privately')
    tmp = re.search(r'Temporary password: (\S+)', pg.inner_text('.share-box')).group(1)
    pg.get_by_role('button', name='Done').click()
    check('the list shows the job', 'Auditor' in pg.inner_text('body'))
    pg.get_by_role('button', name='Sign out').first.click(); pg.wait_for_selector('text=Continue with Google')

    # sign in as the auditor
    pg.get_by_label('Username').fill(UNAME); pg.get_by_label('Password').fill(tmp); pg.get_by_role('button', name='Continue').click()
    pg.wait_for_selector('text=Choose your own password')
    f = pg.locator('.login-card input[type=password]'); f.nth(0).fill(tmp); f.nth(1).fill('harbor-copper-maple-77'); f.nth(2).fill('harbor-copper-maple-77')
    pg.get_by_role('button', name='Change password').click(); pg.wait_for_selector('text=Inquiries')
    nav = lambda n: pg.get_by_role('button', name=n, exact=True).count() > 0
    check('auditor sees the books', nav('Reports') and nav('Balances') and nav('Calendar') and nav('Change log') and nav('Dashboard'))
    check('auditor has no Check rooms and quote button', pg.get_by_role('button', name='Check rooms and quote').count() == 0)
    check('auditor has no owner pages', not any(nav(n) for n in ['People', 'Roles', 'Rooms', 'Pricing', 'Content', 'Maintenance']))
    check('the badge names the job', 'Auditor' in pg.locator('.role-badge').first.inner_text(), pg.locator('.role-badge').first.inner_text())
    pg.get_by_role('button', name='Balances', exact=True).first.click(); pg.wait_for_selector('text=Every booking')
    check('auditor cannot add a booking', pg.get_by_role('button', name='Add a booking').count() == 0)
    pg.get_by_role('button', name='Expenses', exact=True).first.click(); pg.wait_for_selector('text=Ledger')
    check('auditor cannot add an expense', pg.get_by_role('button', name='Save expense').count() == 0)
    pg.get_by_role('button', name='Cashier', exact=True).first.click(); pg.wait_for_selector('text=Z-reading')
    check('auditor cannot save a Z-reading', pg.get_by_role('button', name='Save Z-reading').count() == 0)
    pg.goto(B + '/#/staff/people'); pg.wait_for_timeout(500)
    check('auditor cannot open People', 'People who can sign in' not in pg.inner_text('body'))
    pg.goto(B + '/#/staff/roles'); pg.wait_for_timeout(500)
    check('auditor cannot open Roles', 'What each job may do' not in pg.inner_text('body'))
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
raise SystemExit(1 if bad else 0)
