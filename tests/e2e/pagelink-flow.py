# Facebook page link: a super admin pastes a normal Facebook address and the guest Messenger button opens that page's chat.
import json, urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
get = lambda p: json.loads(urllib.request.urlopen(B + p).read())
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/openstreetmap*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.get_by_role('button', name='Content').first.click(); inp = pg.locator('label:has-text("Facebook page link") input'); inp.wait_for()
    inp.fill('https://l.example.com/atelevi')
    check('another website is refused', pg.get_by_text('That is not a Facebook page link').count() == 1 and pg.get_by_role('button', name='Save changes').is_disabled())
    inp.fill('https://www.facebook.com/AteleviGuestHouse/?mibextid=abc')
    check('a pasted link shows where guests go', pg.get_by_text('https://m.me/AteleviGuestHouse').count() >= 1)
    pg.get_by_role('button', name='Save changes').click(); pg.wait_for_timeout(1800)
    check('the page name is saved, not the link', get('/api/contact')['messenger'] == 'AteleviGuestHouse', str(get('/api/contact')))
    check('the field now shows the clean name', inp.input_value() == 'AteleviGuestHouse', inp.input_value())
    g = br.new_page(viewport={'width': 1280, 'height': 900}); g.route('**/*unsplash*', lambda r: r.abort()); g.route('**/fonts.g*', lambda r: r.abort()); g.route('**/openstreetmap*', lambda r: r.abort())
    g.goto(B + '/#/privacy'); g.reload(); g.wait_for_selector('a:has-text("Contact us on Messenger")'); g.wait_for_timeout(600)
    check('the guest button opens that chat', g.get_attribute('a:has-text("Contact us on Messenger")', 'href') == 'https://m.me/AteleviGuestHouse', g.get_attribute('a:has-text("Contact us on Messenger")', 'href'))
    check('page had no errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
