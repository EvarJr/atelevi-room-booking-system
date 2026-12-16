# Prices for every age: a super admin sets age groups on an option, a guest chooses how many people are in each.
import json, re, urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
def to_january(pg):
    for _ in range(40):
        if pg.locator('.dp-title:has-text("January 2027")').count(): return
        pg.get_by_role('button', name='Next month').click(); pg.wait_for_timeout(80)
def get(path): return json.loads(urllib.request.urlopen(B + path).read())
num = lambda s: int(re.sub(r'\D', '', s))
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1280, 'height': 900})
    def page():
        x = ctx.new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); return x
    errs = []; st = page(); st.on('pageerror', lambda e: errs.append(str(e)))
    st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    st.get_by_role('button', name='Services', exact=True).first.click(); st.wait_for_selector('.svc-block')
    st.locator('.svc-block').first.locator('.switch, [role=switch]').first.click()
    st.get_by_role('button', name='Activity').first.click(); st.locator('.svc-opt').first.wait_for()
    act = st.locator('.svc-block').nth(1)
    act.get_by_label('Name', exact=True).fill('Activities'); act.locator('.svc-opt').first.get_by_label('Option name').fill('Island hopping')
    act.locator('.switch, [role=switch]').first.click()
    st.get_by_role('button', name='Pricing', exact=True).first.click(); st.get_by_role('tab', name=re.compile('^Transfers')).click(); st.wait_for_selector('text=Transfer and activity prices')
    st.locator('.svc-title').nth(1).click(); st.wait_for_timeout(200); act = st.locator('.svc-block').nth(1)
    o = act.locator('.svc-opt').first; o.get_by_label('How is it priced?').select_option('age')
    rows = o.locator('.age-row')
    check('choosing "by age" starts with the three standard groups', rows.count() == 3 and rows.nth(0).get_by_label('Group name').input_value() == 'Adults')
    rows.nth(0).get_by_label('Price in pesos').fill('800'); rows.nth(1).get_by_label('Price in pesos').fill('400'); rows.nth(2).get_by_label('Price in pesos').fill('0')
    o.get_by_role('button', name='Add age group').click(); o.locator('.age-row').nth(3).get_by_label('Group name').fill('Seniors'); o.locator('.age-row').nth(3).get_by_label('From age').fill('60'); o.locator('.age-row').nth(3).get_by_label('Price in pesos').fill('600')
    check('an overlapping group is flagged and blocks saving', 'overlap' in st.inner_text('.dashboard') and st.get_by_role('button', name='Save prices').is_disabled())
    o.locator('.age-row').nth(0).get_by_label('To age').fill('59')
    check('fixing the overlap lets it save', st.get_by_role('button', name='Save prices').is_enabled())
    o.locator('.age-row').nth(2).get_by_role('button', name=re.compile('^Delete')).click()
    check('a group can be deleted', o.locator('.age-row').count() == 3)
    st.get_by_role('button', name='Save prices').click(); st.wait_for_timeout(1200)
    svc = get('/api/services')['services']; opt = next(s for s in svc if s['name'] == 'Activities')['options'][0]
    check('the age groups are saved with their prices', opt['basis'] == 'age' and [(a['label'], a['from'], a['to'], a['price']) for a in opt['ages']] == [('Adults', 6, 59, 800), ('Kids (4-5 years old)', 4, 5, 400), ('Seniors', 60, None, 600)], str(opt['ages']))
    # ---- guest: 2 adults and a 5-year-old
    pg = page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500); to_january(pg)
    pg.locator('.calendar-grid button[aria-label^="2027-01-13"]').first.click(); pg.locator('.calendar-grid button[aria-label^="2027-01-15"]').first.click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card'); pg.wait_for_timeout(400)
    pg.locator('.room-card', has_text='Twin Room').first.get_by_role('button', name='Select room').click(); pg.wait_for_timeout(400)
    pg.get_by_role('button', name='Review and send').first.click(); pg.wait_for_selector('.extras-panel'); pg.wait_for_timeout(300)
    base = num(pg.locator('.price-panel .total-line strong').inner_text())
    pg.locator('.bubble__open', has_text='Activities').click(); card = pg.locator('.svc-sheet'); pg.wait_for_timeout(400); card.locator('.extra-opt', has_text='Island hopping').click()
    check('each group is listed with its price', all(x in card.inner_text() for x in ('Adults', '₱800', 'Seniors', '₱600')))
    check('people start from the booking (2 adults)', card.locator('.extra-age', has_text='Adults').locator('b').inner_text() == '2' and '₱1,600' in card.inner_text())
    card.locator('.extra-age', has_text='Kids (4-5').get_by_role('button', name='More').click()
    check('more people than the booking is refused', card.get_by_role('button', name='Add to my stay').is_disabled() and 'more people than your booking' in card.inner_text())
    card.locator('.extra-age', has_text='Adults').get_by_role('button', name='Fewer').click()
    check('1 adult and 1 kid is priced by group', '₱1,200' in card.inner_text(), card.inner_text()[-150:])
    card.get_by_role('button', name='Add to my stay').click(); pg.wait_for_timeout(300)
    pp = pg.locator('.price-panel').inner_text()
    open('/tmp/pp.txt','w').write(pp)
    check('the price panel shows each group', '1 Adults x ₱800' in pp and '1 Kids (4-5 years old) x ₱400' in pp and '+₱1,200' in pp, pp)
    check('the total includes it', num(pg.locator('.price-panel .total-line strong').inner_text()) == base + 1200)
    pg.get_by_role('button', name=re.compile(r'Send inquiry on Messenger|Guest confirmed')).click(); pg.wait_for_url('**/sent', timeout=8000); pg.wait_for_timeout(500)
    line = get('/__test/inquiries')[-1]['quote']['extras']['lines'][0]
    check('the server stored the groups as sold', line['amount'] == 1200 and line['qty'] == 2 and [(g['label'], g['n'], g['price']) for g in line['groups']] == [('Adults', 1, 800), ('Kids (4-5 years old)', 1, 400)], str(line))
    check('the chat message names the groups', 'Adults' in pg.inner_text('body') and '₱1,200' in pg.inner_text('body'))
    # ---- staff
    st.goto(B + '/#/staff'); st.get_by_role('button', name='Inquiries').first.click(); st.wait_for_selector('.table-row'); st.locator('.table-row').first.click(); st.wait_for_selector('.service-form', timeout=8000)
    f = st.locator('.service-form textarea').first.input_value()
    check('the activity form lists who joins by group', 'No. of person: 2 (Adults 1, Kids (4-5 years old) 1)' in f and 'Activity: Island hopping' in f, f)
    qt = st.locator('.quotation:not(.service-forms) textarea').input_value()
    check('the quotation lists the groups', re.search(r'Activities: Island hopping 800 x 1 Adults \+ 400 x 1 Kids \(4-5 years old\)', qt) is not None, qt)
    check('no page errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
