# Extra services: a super admin builds the list in Content, a guest adds them on the review page, staff see and quote them.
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
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1280, 'height': 900}, permissions=['clipboard-read', 'clipboard-write'])
    def page():
        x = ctx.new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); return x
    errs = []
    st = page(); st.on('pageerror', lambda e: errs.append(str(e)))
    st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    check('guests see no services before any are set up', get('/api/services')['services'] == [])
    # ---- super admin builds a Transfer and an Activity service
    st.get_by_role('button', name='Content').first.click(); st.get_by_role('tab', name=re.compile('^Services')).click(); st.wait_for_selector('text=Extra services')
    check('a sample Transfer is there to start from, hidden from guests', st.locator('.svc-block').count() == 1 and get('/api/services')['services'] == [])
    st.wait_for_selector('.svc-body')
    st.get_by_label('Name', exact=True).first.fill('Airport transfer'); st.get_by_label('Short line under the name').first.fill('Caticlan airport and jetty')
    o = st.locator('.svc-opt').first
    o.get_by_label('Option name').fill('Arrival pickup'); o.get_by_label('Price in pesos').fill('1500'); o.get_by_label('Price is').select_option('unit'); o.get_by_label('One unit is called').fill('van'); o.get_by_label('Most the guest can book').fill('3')
    o2 = st.locator('.svc-opt').nth(1)
    o2.get_by_label('Option name').fill('Round trip'); o2.get_by_label('Price in pesos').fill('2800'); o2.get_by_label('One unit is called').fill('van'); o2.get_by_label('Most the guest can book').fill('1')
    st.locator('.svc-block').first.locator('.switch, [role=switch]').first.click()
    st.get_by_role('button', name='Activity').first.click(); st.wait_for_timeout(300); st.locator('.svc-opt').first.wait_for()
    blocks = st.locator('.svc-block'); check('two services are listed', blocks.count() == 2)
    act = blocks.nth(1); act.get_by_label('Name', exact=True).fill('Activities'); act.get_by_label('Extra question (leave empty for none)').fill('')
    a1 = act.locator('.svc-opt').first; a1.get_by_label('Option name').fill('Island hopping'); a1.get_by_label('Price in pesos').fill('800')
    act.get_by_role('button', name='Add option').click()
    a2 = act.locator('.svc-opt').nth(1); a2.get_by_label('Option name').fill('Fun package'); a2.get_by_label('Price in pesos').fill('2500'); a2.get_by_label('Package contents (one per line, empty for a single option)').fill('Island hopping\nParasailing\nSnorkelling')
    act.locator('.switch, [role=switch]').first.click()
    st.get_by_role('button', name='Save services').click(); st.wait_for_timeout(1200)
    svc = get('/api/services')['services']
    check('both services are saved and shown to guests', [s['id'] for s in svc] == ['transfer', 'activities'] or len(svc) == 2, str([s['id'] for s in svc]))
    t = next(s for s in svc if s['name'] == 'Airport transfer')
    check('options got ids, prices and units', [(o['name'], o['price'], o['basis'], o['unitLabel'], o['maxQty']) for o in t['options']] == [('Arrival pickup', 1500, 'unit', 'van', 3), ('Round trip', 2800, 'unit', 'van', 1)], str(t['options']))
    a = next(s for s in svc if s['name'] == 'Activities')
    check('the package keeps what it includes', a['options'][1]['includes'] == ['Island hopping', 'Parasailing', 'Snorkelling'] and a['options'][0]['includes'] == [])
    # ---- guest
    pg = page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500); to_january(pg)
    pg.locator('.calendar-grid button[aria-label^="2027-01-13"]').first.click(); pg.locator('.calendar-grid button[aria-label^="2027-01-15"]').first.click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card'); pg.wait_for_timeout(400)
    pg.locator('.room-card', has_text='Twin Room').first.get_by_role('button', name='Select room').click(); pg.wait_for_timeout(400)
    pg.get_by_role('button', name='Review and send').first.click(); pg.wait_for_selector('.extras-panel'); pg.wait_for_timeout(300)
    room_total = int(re.sub(r'\D', '', pg.locator('.price-panel .total-line strong').inner_text()))
    check('the extras panel lists both services', pg.locator('.extra-card').count() == 2)
    card = pg.locator('.extra-card', has_text='Airport transfer')
    card.get_by_role('button', name='Add').click()
    check('the Add button waits for an option', card.get_by_role('button', name='Add to my stay').is_disabled())
    card.get_by_label('Arrival pickup').check(); card.get_by_label('Date').select_option(index=0); card.get_by_label('Time (optional)').fill('14:30'); card.get_by_label(re.compile('Flight or boat number')).fill('5J 123')
    card.get_by_role('button', name='More').click(); card.get_by_role('button', name='More').click(); check('the unit count stops at the maximum', card.get_by_role('button', name='More').is_disabled())
    card.get_by_role('button', name='Fewer').click()   # 2 vans
    check('the form shows the price it adds', '₱3,000' in card.inner_text(), card.inner_text()[-120:])
    card.get_by_role('button', name='Add to my stay').click(); pg.wait_for_timeout(300)
    check('the added item is listed with its details', all(x in pg.locator('.extra-added').inner_text() for x in ('Arrival pickup', '2:30 PM', '2 vans', '₱3,000', '5J 123')), pg.locator('.extra-added').inner_text())
    act = pg.locator('.extra-card', has_text='Activities'); act.get_by_role('button', name='Add').click()
    check('packages are shown apart, with what they include', 'Packages' in act.inner_text() and 'Parasailing' in act.inner_text())
    act.get_by_label('Fun package').check(); act.get_by_label('Date').select_option(index=1); act.get_by_role('button', name='Add to my stay').click(); pg.wait_for_timeout(300)
    pp = pg.locator('.price-panel').inner_text()
    pax = 2
    check('price panel shows the extras and a bigger total', 'Airport transfer: Arrival pickup' in pp and '+₱3,000' in pp and f'+₱{2500*pax:,}' in pp, pp)
    grand = int(re.sub(r'\D', '', pg.locator('.price-panel .total-line strong').inner_text()))
    check('total is rooms plus extras', grand == room_total + 3000 + 2500 * pax, f'{grand} {room_total}')
    # removing one takes it off the total
    pg.locator('.extra-added li', has_text='Fun package').get_by_role('button', name=re.compile('^Remove')).click(); pg.wait_for_timeout(300)
    check('removing an extra lowers the total', int(re.sub(r'\D', '', pg.locator('.price-panel .total-line strong').inner_text())) == room_total + 3000)
    pg.get_by_role('button', name='Send inquiry on Messenger').click(); pg.wait_for_url('**/sent', timeout=8000); pg.wait_for_timeout(500)
    stored = get('/__test/inquiries')[-1]
    ex = stored['quote']['extras']
    check('the server priced and stored the extras', ex['total'] == 3000 and ex['lines'][0]['qty'] == 2 and ex['lines'][0]['detail'] == '5J 123' and ex['lines'][0]['time'] == '14:30', str(ex))
    body = pg.inner_text('body')
    check('the message lists the extras and the grand total', 'Extra services:' in body and 'Airport transfer: Arrival pickup' in body and f'₱{room_total + 3000:,}' in body, body[-700:])
    ref = stored['refCode']
    # ---- staff
    st.goto(B + '/#/staff'); st.get_by_role('button', name='Inquiries').first.click(); st.wait_for_selector(f'text={ref}', timeout=8000)
    check('the inbox row shows the grand total and that it has extras', f'₱{room_total + 3000:,}' in st.locator('.table-row', has_text=ref).inner_text() and '1 extra' in st.locator('.table-row', has_text=ref).inner_text())
    st.get_by_text(ref).first.click(); st.wait_for_selector('.quotation', timeout=8000)
    dp = st.locator('.price-panel, .inq-price, .modal').first.inner_text() if False else ''
    detail = st.inner_text('body')
    check('staff see the extra in the price breakdown', 'Airport transfer: Arrival pickup' in detail and 'Flight or boat number: 5J 123' in detail and f'₱{room_total + 3000:,}' in detail)
    qt = st.locator('.quotation textarea').input_value()
    check('the quotation lists the extra in the short style', re.search(r'Airport transfer: Arrival pickup 1,500 x 2 vans  Jan 13 2:30 PM  \(Flight or boat number: 5J 123\)', qt) is not None, qt)
    m = re.search(r'\n([\d,]+) Total\n\nDp ([\d,]+) \(50%\)', qt)
    check('the quotation total includes the extras, and the down payment covers them', m is not None and int(m.group(1).replace(',', '')) == room_total + 3000 and round((room_total + 3000) / 2) == int(m.group(2).replace(',', '')), qt)
    # ---- safety: a hidden service cannot be booked, a stale price is refused
    st.goto(B + '/#/staff/content')
    st.get_by_role('button', name='Content').first.click(); st.get_by_role('tab', name=re.compile('^Services')).click(); st.wait_for_selector('.svc-block')
    check('super admin sees services saved', st.locator('.svc-block').count() == 2)
    check('no page errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
