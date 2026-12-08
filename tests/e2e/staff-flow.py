# Staff sign-in in a real browser against the real API handler (see live-server.ts). Needs: python3 playwright, server on :4180.
import json, re, urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
def get(p): return json.loads(urllib.request.urlopen(B + p).read())

with sync_playwright() as p:
    br = p.chromium.launch()
    pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/openstreetmap*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    seeded = json.loads(urllib.request.urlopen(B + '/__test/seed-inquiry').read()); check('seeded an inquiry', 'refCode' in seeded, str(seeded))

    # signed out: staff pages ask to sign in, guests never see them
    pg.goto(B + '/#/staff'); pg.wait_for_selector('text=Staff sign in')
    check('signed-out staff url shows sign in', 'Continue with Google' in pg.inner_text('body'))

    # super admin: Google
    pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    check('super admin lands in staff area', '/#/staff' in pg.url or pg.url.endswith('#/staff'), pg.url)
    check('address bar token cleared', 'access_token' not in pg.url)
    cookies = br.contexts[0].cookies(); ck = [c for c in cookies if c['name'] == '__Host-atelevi' or c['name'].endswith('atelevi')]
    check('session cookie is HttpOnly', bool(ck) and ck[0]['httpOnly'], str(ck))
    check('inbox shows seeded inquiry', seeded['refCode'] in pg.inner_text('body'))
    pg.get_by_text(seeded['refCode']).first.click(); pg.wait_for_selector('text=Late arrival please')
    check('guest request visible to staff', True)
    check('no guest name field in detail', 'First name' not in pg.inner_text('.modal') )
    # the guest's selection is shown, and staff can add a room to it
    check('selection shown to staff', 'Guest selection' in pg.inner_text('.modal'))
    before = get('/__test/inquiries')[0]; n0 = len(before['rooms'])
    pg.get_by_role('button', name='Edit selection').click()
    pg.get_by_label('Add a room').select_option(index=1); pg.wait_for_selector('.sel-price strong', timeout=5000)
    pg.locator('.sel-actions').get_by_role('button', name='Save changes').click(); pg.wait_for_selector('text=Selection changed', timeout=5000)
    after = get('/__test/inquiries')[0]
    check('room added to the inquiry', len(after['rooms']) == n0 + 1, str(after.get('rooms')))
    check('price recalculated on the server', after['quote']['total'] != before['quote']['total'], f"{before['quote']['total']} -> {after['quote']['total']}")
    pg.locator('.modal select').first.select_option(label='Replied'); pg.locator('.modal').get_by_role('button', name=re.compile('^(?!Save name)(Save|Update|Change)')).first.click(); pg.wait_for_timeout(600)
    check('status changed on the server', get('/__test/inquiries')[0]['status'] == 'Replied', str(get('/__test/inquiries')[0].get('status')))
    pg.keyboard.press('Escape')

    # people: add an admin
    pg.get_by_role('button', name='People').click(); pg.wait_for_selector('text=People who can sign in')
    pg.get_by_role('button', name='Add admin').click()
    pg.locator('.modal input').nth(0).fill('Joy Cruz'); pg.locator('.modal input[type=email]').fill('joy@example.com')
    check('username suggested from name', pg.locator('.modal input').nth(1).input_value() == 'joy.cruz')
    pg.get_by_role('button', name='Add admin').last.click(); pg.wait_for_selector('text=Share these details privately')
    box = pg.inner_text('.share-box'); m = re.search(r'Temporary password: (\S+)', box); tmp = m.group(1); check('temporary password shown once', bool(m))
    pg.get_by_role('button', name='Done').click()
    check('admin listed', 'Joy Cruz' in pg.inner_text('body'))
    pg.get_by_role('button', name='Sign out').first.click(); pg.wait_for_selector('text=Continue with Google')

    # admin: password then email code, then forced password change
    pg.get_by_label('Username').fill('joy.cruz'); pg.get_by_label('Password').fill('wrong-password-123'); pg.get_by_role('button', name='Continue').click(); pg.wait_for_timeout(600)
    check('wrong password gives a plain error', 'do not match' in pg.inner_text('body'))
    pg.get_by_label('Password').fill(tmp); pg.get_by_role('button', name='Continue').click(); pg.wait_for_selector('text=Check your email')
    mail = get('/__test/lastmail'); code = re.search(r'code is (\d{6})', mail['text']).group(1); check('code emailed to the admin', mail['to'] == 'joy@example.com')
    pg.locator('.code-input').fill('000000'); pg.get_by_role('button', name='Sign in').click(); pg.wait_for_timeout(500)
    check('wrong code refused', 'Check your email' in pg.inner_text('body'))
    pg.locator('.code-input').fill(code); pg.get_by_role('button', name='Sign in').click(); pg.wait_for_selector('text=Choose your own password')
    f = pg.locator('.login-card input[type=password]'); f.nth(0).fill(tmp); f.nth(1).fill('harbor-copper-maple-77'); f.nth(2).fill('harbor-copper-maple-77')
    pg.get_by_role('button', name='Change password').click(); pg.wait_for_selector('text=Inquiries')
    check('admin reaches the inbox', 'Inquiries' in pg.inner_text('body'))
    check('admin has no People menu', pg.get_by_role('button', name='People').count() == 0)
    pg.goto(B + '/#/staff/people'); pg.wait_for_timeout(400)
    check('admin cannot open People', 'People who can sign in' not in pg.inner_text('body'))
    check('no page errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
raise SystemExit(1 if bad else 0)
