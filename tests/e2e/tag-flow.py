# "Booked by": tagged to an admin, only that admin and super admins edit; other admins view.
import _en  # noqa: F401
import json, re, urllib.request
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
get = lambda p: json.loads(urllib.request.urlopen(B + p).read())
def page(ctx):
    pg = ctx.new_page(); pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/openstreetmap*', lambda r: r.abort()); return pg
def add_admin(pg, name, email):
    pg.get_by_role('button', name='Add admin').click()
    pg.locator('.modal input').nth(0).fill(name); pg.locator('.modal input[type=email]').fill(email)
    pg.get_by_role('button', name='Add admin').last.click(); pg.wait_for_selector('text=Share these details privately')
    tmp = re.search(r'Temporary password: (\S+)', pg.inner_text('.share-box')).group(1); pg.get_by_role('button', name='Done').click(); return tmp
def sign_in(pg, user, tmp, new):
    pg.goto(B + '/#/login'); pg.get_by_label('Username').fill(user); pg.get_by_label('Password').fill(tmp); pg.get_by_role('button', name='Continue').click(); pg.wait_for_selector('text=Check your email')
    code = re.search(r'code is (\d{6})', get('/__test/lastmail')['text']).group(1)
    pg.locator('.code-input').fill(code); pg.get_by_role('button', name='Sign in').click(); pg.wait_for_selector('text=Choose your own password')
    f = pg.locator('.login-card input[type=password]'); f.nth(0).fill(tmp); f.nth(1).fill(new); f.nth(2).fill(new)
    pg.get_by_role('button', name='Change password').click(); pg.wait_for_selector('text=Inquiries')
def open_first(pg):
    pg.get_by_role('button', name='Inquiries').first.click(); pg.wait_for_selector('text=BQ-', timeout=8000); pg.locator('text=BQ-').first.click(); pg.wait_for_selector('.booked-by')
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    urllib.request.urlopen(B + '/__test/seed-inquiry').read()
    sup = page(br.new_context(viewport={'width': 1280, 'height': 900})); sup.on('pageerror', lambda e: errs.append(str(e)))
    sup.goto(B + '/#/staff'); sup.get_by_role('link', name='Continue with Google').click(); sup.wait_for_selector('text=Sign out', timeout=8000)
    sup.get_by_role('button', name='People').first.click(); sup.wait_for_selector('text=Add admin')
    tj = add_admin(sup, 'Joy Cruz', 'joy@example.com'); ts = add_admin(sup, 'Sam Reyes', 'sam@example.com')
    joy = page(br.new_context(viewport={'width': 1280, 'height': 900})); sam = page(br.new_context(viewport={'width': 1280, 'height': 900}))
    for pg in (joy, sam): pg.on('pageerror', lambda e: errs.append(str(e)))
    sign_in(joy, 'joy.cruz', tj, 'harbor-copper-maple-77'); sign_in(sam, 'sam.reyes', ts, 'harbor-copper-maple-88')

    open_first(joy)
    check('untagged: shows "Not tagged yet" and a Tag me button', 'Not tagged yet' in joy.inner_text('.booked-by') and joy.get_by_role('button', name='Tag me').count() == 1)
    check('untagged: Joy can edit', joy.get_by_role('button', name='Save status').is_disabled() is True and joy.get_by_role('button', name='Edit selection').count() == 1)
    joy.get_by_role('button', name='Tag me').click(); joy.wait_for_timeout(600)
    check('Joy is tagged', 'Joy Cruz' in joy.inner_text('.booked-by') and joy.get_by_role('button', name='Remove my tag').count() == 1)
    joy.locator('.inq-status select').select_option('Replied'); check('Joy can change the status', joy.get_by_role('button', name='Save status').is_enabled())
    joy.get_by_role('button', name='Save status').click(); joy.wait_for_timeout(700)
    check('and it saves', 'Marked Replied' in joy.inner_text('body') or 'Replied' in joy.inner_text('.inq-head'))

    sam.reload(); sam.wait_for_selector('text=Inquiries'); sam.get_by_role('button', name='Inquiries').first.click(); sam.wait_for_selector('text=BQ-', timeout=8000)
    rt = sam.locator('.table-row').first.inner_text(); check('Sam sees the tag in the list', 'joy cruz' in rt.lower(), rt)
    sam.locator('text=BQ-').first.click(); sam.wait_for_selector('.booked-by'); sam.wait_for_timeout(400)
    bb = sam.inner_text('.booked-by')
    check('Sam sees who it is tagged to and that it is view only', 'Joy Cruz' in bb and 'View only' in bb, bb)
    check('Sam cannot change the status, selection, name or the tag', sam.get_by_role('button', name='Save status').is_disabled() and sam.locator('.inq-status select').is_disabled() and sam.get_by_role('button', name='Edit selection').count() == 0 and sam.get_by_role('button', name='Save name').is_disabled() and sam.get_by_role('button', name='Tag me').count() == 0)
    check('Sam can still read the quotation and copy it', sam.get_by_role('button', name='Copy quotation').is_enabled() and ' Total' in sam.locator('.quotation textarea').input_value())

    open_first(sup)
    check('the super admin can edit a tagged inquiry', sup.get_by_role('button', name='Edit selection').count() == 1 and sup.locator('.inq-status select').is_enabled())
    check('the super admin sees a selector with Joy chosen', sup.locator('.booked-by select').input_value() != '')
    sup.locator('.booked-by select').select_option(label='Sam Reyes'); sup.wait_for_timeout(700)
    check('the super admin moved the tag to Sam', 'Sam Reyes' in sup.inner_text('.booked-by__row'))
    sam.reload(); sam.wait_for_selector('text=Inquiries'); open_first(sam); sam.wait_for_timeout(300)
    check('now Sam can edit', 'Sam Reyes' in sam.inner_text('.booked-by') and sam.locator('.inq-status select').is_enabled())
    joy.reload(); joy.wait_for_selector('text=Inquiries'); open_first(joy); joy.wait_for_timeout(300)
    check('and Joy is view only', 'View only' in joy.inner_text('.booked-by') and joy.locator('.inq-status select').is_disabled())
    check('no page errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
