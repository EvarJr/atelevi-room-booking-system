# A way to reach the guest: a mobile number or a Messenger name is needed before an inquiry can be sent.
import json, re, urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
def hit(path): return urllib.request.urlopen(B + path).read()
SEED = {'checkIn': '2027-01-13', 'checkOut': '2027-01-15', 'adults': 2, 'kids': [], 'rooms': 1, 'selected': ['twin'], 'split': {'twin': {'adults': 2, 'extra': 0}}}
SEND = re.compile(r'Send inquiry on Messenger|Guest confirmed')
def to_review(br):
    ctx = br.new_context(viewport={'width': 1100, 'height': 1000}); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    pg.goto(B + '/'); pg.evaluate("s => sessionStorage.setItem('atelevi-search-v1', JSON.stringify(s))", SEED)
    pg.goto(B + '/#/review'); pg.reload(); pg.wait_for_selector('.booking-form', timeout=8000); pg.wait_for_timeout(600)
    return pg, errs
with sync_playwright() as p:
    br = p.chromium.launch()
    hit('/__test/reach?on=1')
    pg, errs = to_review(br)
    check('the page asks how to reach the guest', pg.get_by_role('heading', name='How can we reach you?').count() == 1)
    check('no error is shown before they try', pg.locator('#reach .field-error').count() == 0)
    n0 = len(json.loads(hit('/__test/inquiries')))
    pg.get_by_role('button', name=SEND).click(); pg.wait_for_timeout(1200)
    check('sending with neither is stopped on the page', '/sent' not in pg.url)
    check('the missing field is pointed at', pg.locator('#reach .field-error').count() == 1 and 'Messenger name' in pg.locator('#reach .field-error').inner_text())
    check('nothing was stored', len(json.loads(hit('/__test/inquiries'))) == n0)
    # a name and an email only is still not a way to reach them
    pg.get_by_label('Lead guest name').fill('Maria Santos'); pg.get_by_role('button', name=SEND).click(); pg.wait_for_timeout(800)
    check('a name alone does not count', '/sent' not in pg.url)
    # a Messenger name alone is enough, and it reaches the team
    pg.get_by_label('Messenger name').fill('Maria on Messenger')
    check('the error clears once they fill it in', pg.locator('#reach .field-error').count() == 0)
    pg.get_by_role('button', name=SEND).click(); pg.wait_for_url('**/sent', timeout=8000); pg.wait_for_timeout(500)
    st = json.loads(hit('/__test/inquiries'))[-1]
    check('the Messenger name is stored for staff', st.get('contact', {}).get('messenger') == 'Maria on Messenger', str(st.get('contact')))
    check('no script errors (guest)', not errs, str(errs))
    # a mobile number alone is enough too
    pg2, errs2 = to_review(br)
    pg2.get_by_label('CP# (mobile number)').fill('0917 123 4567'); pg2.get_by_role('button', name=SEND).click(); pg2.wait_for_url('**/sent', timeout=8000)
    st = json.loads(hit('/__test/inquiries'))[-1]
    check('a number alone is stored', st['contact']['phone'] == '0917 123 4567' and 'messenger' not in st['contact'], str(st.get('contact')))
    # staff see it on the inquiry
    sp = br.new_context(viewport={'width': 1280, 'height': 900}).new_page(); serrs = []
    sp.on('pageerror', lambda e: serrs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): sp.route(pat, lambda r: r.abort())
    sp.goto(B + '/#/staff'); sp.get_by_role('link', name='Continue with Google').click(); sp.wait_for_selector('text=Sign out', timeout=8000); sp.wait_for_timeout(2000)
    sp.goto(B + '/#/staff/inquiries'); sp.reload(); sp.wait_for_timeout(2000)
    check('the list shows the Messenger name', sp.locator('.messenger-name', has_text='Maria on Messenger').count() >= 1)
    sp.locator('.table-row', has_text='Maria on Messenger').first.click(); sp.wait_for_timeout(1500)
    check('staff see the Messenger name in the guest form', sp.locator('.guest-form', has_text='Maria on Messenger').count() >= 1)
    check('no script errors (staff)', not serrs, str(serrs))
    # the rule can be switched off
    hit('/__test/reach?on=0')
    pg3, errs3 = to_review(br)
    check('off: it says optional', 'Optional' in pg3.locator('#reach').inner_text())
    n1 = len(json.loads(hit('/__test/inquiries')))
    pg3.get_by_role('button', name=SEND).click(); pg3.wait_for_url('**/sent', timeout=8000)
    check('off: an inquiry goes without it', len(json.loads(hit('/__test/inquiries'))) == n1 + 1)
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
