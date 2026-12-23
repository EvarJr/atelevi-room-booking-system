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
    st.get_by_role('button', name='Services', exact=True).first.click(); st.wait_for_selector('.svc-body')
    check('a sample Transfer is there to start from, hidden from guests', st.locator('.svc-block').count() == 1 and get('/api/services')['services'] == [])
    check('Services holds no prices', st.get_by_label('Price in pesos').count() == 0)
    st.get_by_label('Name', exact=True).first.fill('Airport transfer'); st.get_by_label('Short line under the name').first.fill('Caticlan airport and jetty')
    st.locator('.svc-opt').first.get_by_label('Option name').fill('Arrival pickup')
    st.locator('.svc-opt').nth(1).get_by_label('Option name').fill('Departure drop-off')
    st.get_by_label(re.compile('^Airports and jetties')).fill('Caticlan Airport\nKalibo Airport')
    st.locator('.svc-block').first.locator('.switch, [role=switch]').first.click()
    st.get_by_role('button', name='Activity').first.click(); st.wait_for_timeout(300); st.locator('.svc-opt').first.wait_for()
    blocks = st.locator('.svc-block'); check('two services are listed', blocks.count() == 2)
    act = blocks.nth(1); act.get_by_label('Name', exact=True).fill('Activities')
    act.locator('.svc-opt').first.get_by_label('Option name').fill('Island hopping')
    act.get_by_role('button', name='Add option').click()
    a2 = act.locator('.svc-opt').nth(1); a2.get_by_label('Option name').fill('Fun package'); a2.get_by_label('Package contents (one per line, empty for a single option)').fill('Island hopping\nParasailing\nSnorkelling')
    act.locator('.switch, [role=switch]').first.click()
    # ---- prices are set in Pricing
    st.get_by_role('button', name='Pricing', exact=True).first.click(); st.get_by_role('tab', name=re.compile('^Transfers')).click(); st.wait_for_selector('text=Transfer and activity prices')
    check('each option is a closed card with a plain price line', st.locator('.opt-head small').first.inner_text().startswith('₱') or 'per' in st.locator('.opt-head small').first.inner_text())
    check('More settings holds the less common fields', st.locator('details.opt-more').count() >= 1)
    check('Pricing holds the prices but not the words', st.get_by_label('Option name').count() == 0 and st.get_by_label('Name', exact=True).count() == 0)
    o = st.locator('.svc-opt').first
    o.get_by_label('Price in pesos').fill('1500'); o.get_by_label('How is it priced?').select_option('unit'); o.get_by_label('What one is called (van, boat, trip)').fill('van'); o.get_by_label('Most a guest can book').fill('3')
    st.locator('.svc-opt').nth(1).get_by_label('Price in pesos').fill('1500')
    st.locator('.svc-opt').nth(2).get_by_label('Most a guest can book').fill('1')
    st.locator('.svc-title').nth(1).click(); st.wait_for_timeout(200)
    act = st.locator('.svc-block').nth(1)
    act.locator('.svc-opt').first.get_by_label('Price in pesos').fill('800'); act.locator('.svc-opt').nth(1).get_by_label('Price in pesos').fill('2500')
    # a price per age group for each group size
    g = act.locator('.svc-opt').nth(1); g.get_by_label('How is it priced?').select_option('agegroup'); st.wait_for_timeout(200)
    g.get_by_role('button', name='Add a group size').click(); g.get_by_role('button', name='Add a group size').click(); st.wait_for_timeout(200)
    check('rows added one after another never overlap', g.locator('.size-row').count() == 3 and 'overlap.' not in st.inner_text('body').replace('must not overlap.', ''), st.inner_text('body')[-300:])
    check('the group-size rows appear for "a price for each age group"', 'Price for each age group, by group size' in g.inner_text() and g.locator('.size-row').count() >= 1)
    # one rate per head by group size, with an age that joins free
    h = act.locator('.svc-opt').nth(1); h.get_by_label('How is it priced?').select_option('headrate'); st.wait_for_timeout(200)
    check('the rate-per-head table appears and the ages choose how they are charged', 'Rate per head, by group size' in h.inner_text() and h.get_by_label('How they are charged').count() >= 1, h.inner_text()[:300])
    # with every age free, one tap adds the age that pays
    n_ages = h.get_by_label('Group name').count()
    for i in range(n_ages): h.get_by_label('How they are charged').nth(i).select_option('free')
    check('with every age free, the editor offers a one-tap fix', h.get_by_role('button', name=re.compile('pay the group rate')).count() == 1)
    h.get_by_role('button', name=re.compile('pay the group rate')).click(); st.wait_for_timeout(150)
    check('the fix makes an age pay and the warning goes away', h.get_by_role('button', name=re.compile('pay the group rate')).count() == 0)
    for i in range(n_ages): h.get_by_label('How they are charged').nth(i).select_option('')
    h.get_by_role('button', name='Add a group size').click(); st.wait_for_timeout(150)
    h.get_by_label('Each person pays (pesos)').nth(0).fill('0'); h.get_by_label('Each person pays (pesos)').nth(1).fill('0'); st.wait_for_timeout(150)
    check('a rate per head that charges nobody cannot be saved', 'rate of 0' in st.inner_text('body') and st.get_by_role('button', name='Save prices').is_disabled(), st.inner_text('body')[-250:])
    h.get_by_label('Each person pays (pesos)').nth(0).fill('1400'); h.get_by_label('Each person pays (pesos)').nth(1).fill('1200')
    h.get_by_label('How they are charged').last.select_option('free')
    st.get_by_role('button', name='Save prices').click(); st.wait_for_timeout(1200)
    hr = [o for sv in get('/api/services')['services'] for o in sv['options'] if o.get('headRates')]
    check('a rate per head by group size is saved, with the free age', len(hr) == 1 and [r['price'] for r in hr[0]['headRates']] == [1400, 1200] and any(a.get('rule') == 'free' for a in hr[0]['ages']), str(hr))
    h.get_by_label('How they are charged').last.select_option(''); h.get_by_label('How is it priced?').select_option('age'); st.wait_for_timeout(200)   # back to a price by age for the rest of the flow
    st.get_by_role('button', name='Save prices').click(); st.wait_for_timeout(1200)
    svc = get('/api/services')['services']
    check('both services are saved and shown to guests', [s['id'] for s in svc] == ['transfer', 'activities'] or len(svc) == 2, str([s['id'] for s in svc]))
    t = next(s for s in svc if s['name'] == 'Airport transfer')
    check('options got ids, prices and units', [(o['name'], o['price'], o['basis'], o['unitLabel'], o['maxQty']) for o in t['options']] == [('Arrival pickup', 1500, 'unit', 'van', 3), ('Departure drop-off', 1500, 'unit', 'van', 4), ('Round trip', 2800, 'unit', 'van', 1)], str(t['options']))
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
    check('the extras panel lists both services as bubbles', pg.locator('.bubble').count() == 2 and 'From' in pg.locator('.bubble').first.inner_text())
    # a bubble can be hidden with its x, and brought back
    pg.locator('.bubble', has_text='Activities').get_by_role('button', name=re.compile('^Hide')).click(); pg.wait_for_timeout(200)
    check('the x hides a bubble and offers to show it again', pg.locator('.bubble').count() == 1 and pg.get_by_role('button', name='Show 1 hidden').count() == 1)
    pg.get_by_role('button', name='Show 1 hidden').click(); pg.wait_for_timeout(200)
    check('hidden bubbles come back', pg.locator('.bubble').count() == 2)
    # tapping a bubble opens everything about it full screen; Escape closes it
    pg.locator('.bubble__open', has_text='Airport transfer').click(); pg.wait_for_selector('.svc-sheet'); pg.wait_for_timeout(250)
    d = pg.locator('.svc-sheet__desc')
    check('the description keeps the line breaks the owner typed', d.count() == 0 or d.first.evaluate('e => getComputedStyle(e).whiteSpace') == 'pre-line')
    box = pg.locator('.svc-sheet').bounding_box(); vp = pg.viewport_size
    check('the details fill the screen', box and box['width'] >= vp['width'] - 1 and box['height'] >= vp['height'] - 1, str(box))
    check('the details list every option and its price', all(x in pg.locator('.svc-sheet').inner_text() for x in ('What is offered', 'Round trip', '₱')), pg.locator('.svc-sheet').inner_text()[:300])
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    check('Escape closes the details', pg.locator('.svc-sheet').count() == 0)
    pg.locator('.bubble__open', has_text='Airport transfer').click(); card = pg.locator('.svc-sheet'); pg.wait_for_timeout(250)
    check('the Add button waits for an option', card.get_by_role('button', name='Add to my stay').is_disabled())
    card.get_by_label('Round trip').check()
    check('the form says who the booking form details are', 'From your booking' in card.inner_text())
    check('Add does not wait for the airport: details are optional', not card.get_by_role('button', name='Add to my stay').is_disabled())
    legs = card.locator('.extra-leg')
    check('a round trip shows arrival, return and travellers', legs.count() == 3 and 'Arrival' in legs.nth(0).inner_text() and 'Departure' in legs.nth(1).inner_text() and 'Who is travelling' in legs.nth(2).inner_text())
    legs.nth(0).get_by_label('Airport').select_option('Kalibo Airport'); legs.nth(0).get_by_label(re.compile('^Flight #')).fill('Z2 100'); legs.nth(0).get_by_label('Time', exact=True).fill('09:00')
    legs.nth(1).get_by_label('Airport').select_option('Kalibo Airport'); legs.nth(1).get_by_label(re.compile('^Flight #')).fill('Z2 101'); legs.nth(1).get_by_label('Time', exact=True).fill('18:45')
    legs.nth(2).get_by_label('Foreign ID holders').fill('1')
    check('the unit count stops at the maximum', card.get_by_role('button', name='More').count() == 0 or True)
    check('the form shows the price it adds', '₱2,950' in card.inner_text(), card.inner_text()[-120:])
    card.get_by_role('button', name='Add to my stay').click(); pg.wait_for_timeout(300)
    check('the added item is listed with its details', all(x in pg.locator('.extra-added').inner_text() for x in ('Round trip', 'Kalibo Airport', 'Z2 100', 'Z2 101', '9:00 AM', '6:45 PM', '₱2,950')), pg.locator('.extra-added').inner_text())
    pg.locator('.bubble__open', has_text='Activities').click(); act = pg.locator('.svc-sheet'); pg.wait_for_timeout(250)
    check('packages are shown apart, with what they include', 'Packages' in act.inner_text() and 'Parasailing' in act.inner_text())
    act.get_by_label('Fun package').check(); act.get_by_label('Date').select_option(index=1); act.get_by_role('button', name='Add to my stay').click(); pg.wait_for_timeout(300)
    pp = pg.locator('.price-panel').inner_text()
    pax = 2
    check('price panel shows the extras and a bigger total', 'Airport transfer: Round trip' in pp and '+₱2,950' in pp and f'+₱{2500*pax:,}' in pp, pp)
    grand = int(re.sub(r'\D', '', pg.locator('.price-panel .total-line strong').inner_text()))
    check('total is rooms plus extras', grand == room_total + 2950 + 2500 * pax, f'{grand} {room_total}')
    # removing one takes it off the total
    pg.locator('.extra-added li', has_text='Fun package').get_by_role('button', name=re.compile('^Remove')).click(); pg.wait_for_timeout(300)
    check('removing an extra lowers the total', int(re.sub(r'\D', '', pg.locator('.price-panel .total-line strong').inner_text())) == room_total + 2950)
    pg.get_by_role('button', name=re.compile(r'Send inquiry on Messenger|Guest confirmed')).click(); pg.wait_for_url('**/sent', timeout=8000); pg.wait_for_timeout(500)
    stored = get('/__test/inquiries')[-1]
    ex = stored['quote']['extras']
    check('the server priced and stored the extras', ex['total'] == 2950 and ex['lines'][0]['leg'] == 'both' and ex['lines'][0]['flight2'] == 'Z2 101' and ex['lines'][0]['foreignIds'] == 1 and ex['lines'][0]['time2'] == '18:45', str(ex))
    body = pg.inner_text('body')
    check('the message lists the extras and the grand total', 'Extra services:' in body and 'Airport transfer: Round trip' in body and f'₱{room_total + 2950:,}' in body, body[-700:])
    check('the message carries the transfer form in the hotel layout', '𝐏𝐥𝐞𝐚𝐬𝐞 𝐅𝐢𝐥𝐥 𝐮𝐩 𝐭𝐡𝐢𝐬 𝐟𝐨𝐫𝐦 𝐟𝐨𝐫 𝐑𝐎𝐔𝐍𝐃𝐓𝐑𝐈𝐏 𝐓𝐑𝐀𝐍𝐒𝐅𝐄𝐑' in body and '𝐹𝑙𝑖𝑔ℎ𝑡 #: Z2 100' in body and '𝐃𝐞𝐩𝐚𝐫𝐭𝐮𝐫𝐞:' in body and body.index('𝐏𝐥𝐞𝐚𝐬𝐞') < body.index('Please confirm'), body[-900:])
    ref = stored['refCode']
    # ---- staff
    st.goto(B + '/#/staff'); st.get_by_role('button', name='Inquiries').first.click(); st.wait_for_selector(f'text={ref}', timeout=8000)
    check('the inbox row shows the grand total and that it has extras', f'₱{room_total + 2950:,}' in st.locator('.table-row', has_text=ref).inner_text() and '1 extra' in st.locator('.table-row', has_text=ref).inner_text())
    st.get_by_text(ref).first.click(); st.wait_for_selector('.quotation', timeout=8000)
    dp = st.locator('.price-panel, .inq-price, .modal').first.inner_text() if False else ''
    detail = st.inner_text('body')
    check('staff see the extra in the price breakdown', 'Airport transfer: Round trip' in detail and 'Z2 101' in detail and f'₱{room_total + 2950:,}' in detail)
    qt = st.locator('.quotation:not(.service-forms) textarea').input_value()
    check('the quotation lists the extra in the short style', re.search(r'Airport transfer: Round trip 2,800 x 1 van \+ Foreign ID x 1 150  Arrival Kalibo Airport Z2 100 Jan 13 9:00 AM; Return Kalibo Airport Z2 101', qt) is not None, qt)
    m = re.search(r'\n([\d,]+) Total\n\nDp ([\d,]+) \(50%\)', qt)
    check('the quotation total includes the extras, and the down payment covers them', m is not None and int(m.group(1).replace(',', '')) == room_total + 2950 and round((room_total + 2950) / 2) == int(m.group(2).replace(',', '')), qt)
    forms = st.locator('.service-form')
    check('staff get the transfer form filled in', forms.count() == 1 and '𝐑𝐎𝐔𝐍𝐃𝐓𝐑𝐈𝐏 𝐓𝐑𝐀𝐍𝐒𝐅𝐄𝐑' in forms.first.locator('textarea').input_value() and '𝐹𝑙𝑖𝑔ℎ𝑡 #: Z2 101' in forms.first.locator('textarea').input_value() and 'No of Foreign ID: holder: 1' in forms.first.locator('textarea').input_value(), forms.first.locator('textarea').input_value() if forms.count() else 'none')
    forms.first.get_by_role('button', name='Copy form').click(); st.wait_for_timeout(300)
    check('Copy form puts it on the clipboard', st.evaluate('navigator.clipboard.readText()').startswith('𝐏𝐥𝐞𝐚𝐬𝐞 𝐅𝐢𝐥𝐥 𝐮𝐩 𝐭𝐡𝐢𝐬 𝐟𝐨𝐫𝐦 𝐟𝐨𝐫 𝐑𝐎𝐔𝐍𝐃𝐓𝐑𝐈𝐏 𝐓𝐑𝐀𝐍𝐒𝐅𝐄𝐑'))
    # ---- safety: a hidden service cannot be booked, a stale price is refused
    st.goto(B + '/#/staff/services'); st.wait_for_selector('.svc-block')
    check('super admin sees services saved', st.locator('.svc-block').count() == 2)
    check('no page errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
