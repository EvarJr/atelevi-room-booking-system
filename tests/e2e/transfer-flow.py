# Transfers: per-head prices by group size, late arrival and foreign ID charges, and the Upgrade service list.
import re, json, urllib.request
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
peso = lambda t: int(re.sub(r'\D', '', t))
def added(card):
    m = re.search(r'Adds\s*₱([\d,]+)', card.inner_text().replace('\n', ' '))
    return int(m.group(1).replace(',', '')) if m else 0
def get(path): return json.loads(urllib.request.urlopen(B + path).read())
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1280, 'height': 900})
    def page():
        x = ctx.new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); return x
    errs = []; st = page(); st.on('pageerror', lambda e: errs.append(str(e)))
    st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    st.get_by_role('button', name='Services', exact=True).first.click(); st.wait_for_selector('.svc-body')
    blk = st.locator('.svc-block').first
    blk.get_by_role('button', name='Add the standard variants and upgrades').click(); st.wait_for_timeout(300)
    opts = blk.locator('.svc-opt'); n = opts.count()
    check('the standard variants and the three upgrades are added', n == 3 + 12, str(n))
    check('it is the Caticlan Airport one way', opts.nth(3 + 1).get_by_label('Option name').input_value() == 'Caticlan One way (Arrival)')
    check('an upgrade is listed as an upgrade', opts.nth(3 + 9).locator('input[type=checkbox]').is_checked())
    check('Services holds no prices or charges', st.get_by_label('Price in pesos').count() == 0 and st.get_by_label(re.compile('^Foreign ID charge')).count() == 0)
    blk.get_by_label(re.compile('^Airports and jetties')).fill('')
    blk.locator('.switch, [role=switch]').first.click()
    st.get_by_role('button', name='Pricing', exact=True).first.click(); st.get_by_role('tab', name=re.compile('^Transfers')).click(); st.wait_for_selector('text=Transfer and activity prices')
    blk = st.locator('.svc-block').first; opts = blk.locator('.svc-opt')
    check('the sample Transfer has the late arrival and foreign ID charges', blk.get_by_label('Late arrival charge in pesos (0 for none)').input_value() == '300' and blk.get_by_label(re.compile('^Foreign ID charge')).input_value() == '150')
    one = opts.nth(3 + 1)
    one.get_by_role('button', name='Add a group size').click(); one.get_by_role('button', name='Add a group size').click()
    rows = one.locator('.size-row')
    check('group sizes can be added', rows.count() == 2)
    rows.nth(0).get_by_label('From people').fill('1'); rows.nth(0).get_by_label('To people').fill('2'); rows.nth(0).get_by_label('Adults (pesos)').fill('700')
    rows.nth(1).get_by_label('From people').fill('2')
    check('overlapping group sizes block saving', st.get_by_role('button', name='Save prices').is_disabled() and 'overlap' in st.inner_text('.dashboard'))
    rows.nth(1).get_by_label('From people').fill('3'); rows.nth(1).get_by_label('Adults (pesos)').fill('300')
    check('fixing the overlap allows saving', st.get_by_role('button', name='Save prices').is_enabled())
    check('an upgrade shows its capacity', opts.nth(3 + 9).get_by_label('People one fits (0 = not stated)').input_value() == '10')
    st.get_by_role('button', name='Save prices').click(); st.wait_for_timeout(1200)
    t = get('/api/services')['services'][0]
    o1 = next(o for o in t['options'] if o['id'] == 'caticlan-oneway-arrival')
    check('the group sizes are saved', [(z['from'], z['to'], z['prices'].get('adults')) for z in o1['sizes']] == [(1, 2, 700), (3, None, 300)], str(o1.get('sizes')))
    check('the charges and upgrades are saved', t['fees'] == {'lateAfter': '19:00', 'lateFee': 300, 'foreignIdFee': 150} and [o['id'] for o in t['options'] if o.get('upgrade')] == ['upgrade-private-van', 'upgrade-private-boat', 'upgrade-speed-boat'])
    # ---- guest: 2 adults
    pg = page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500); to_january(pg)
    pg.locator('.calendar-grid button[aria-label^="2027-01-13"]').first.click(); pg.locator('.calendar-grid button[aria-label^="2027-01-15"]').first.click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card'); pg.wait_for_timeout(400)
    pg.locator('.room-card', has_text='Twin Room').first.get_by_role('button', name='Select room').click(); pg.wait_for_timeout(400)
    pg.evaluate("sessionStorage.removeItem('atelevi.offerSeen')")  # a guest on their first visit
    pg.get_by_role('button', name='Review and send').first.click(); pg.wait_for_selector('.extras-panel'); pg.wait_for_timeout(1500)
    check('the other services pop up the first time Review opens', pg.locator('.modal .offer-pop__card').count() >= 1)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    check('Escape closes the pop-up', pg.locator('.offer-pop').count() == 0)
    base = int(re.sub(r'\D', '', pg.locator('.price-panel .total-line strong').inner_text()))
    pg.locator('.bubble__open', has_text='Transfer').click(); card = pg.locator('.svc-sheet'); pg.wait_for_timeout(300)
    check('the charges are explained', 'Late arrival 19:00 +₱300' in card.inner_text() and 'Foreign ID +₱150' in card.inner_text(), card.inner_text()[:400])
    heads = card.locator('.extra-cat__head'); names = heads.locator('b').all_inner_texts()
    check('the categories are listed as headings, each with how many options it holds', names == ['Caticlan', 'Port', 'Kalibo', 'Other options'] and all('3 options' in h for h in heads.all_inner_texts()), str(names))
    check('only one category is open at a time', card.locator('.extra-cat.is-open').count() == 1)
    heads.nth(2).click(); pg.wait_for_timeout(150)
    check('opening a category shows what is under it', 'Kalibo' in card.locator('.extra-cat.is-open').inner_text() and card.locator('.extra-cat.is-open .extra-opt').count() == 3 and card.locator('.extra-cat.is-open b').first.inner_text() == 'Kalibo')
    pg.wait_for_timeout(900); fb = card.locator('.extra-cat.is-open .extra-opt').first.bounding_box(); gb = card.locator('.extra-cat.is-open .extra-group').bounding_box(); vh = pg.viewport_size['height']
    check('opening a category brings its first option into view', fb and fb['y'] >= 0 and fb['y'] + fb['height'] <= vh, str((fb, vh)))
    check('and the group sits in the middle of the screen', gb and abs((gb['y'] + gb['height'] / 2) - vh / 2) < vh * 0.3, str((gb, vh)))
    heads.nth(2).click(); pg.wait_for_timeout(150)
    check('a category can be closed again', card.locator('.extra-cat.is-open').count() == 0)
    heads.nth(0).click(); pg.wait_for_timeout(150)
    check('upgrades are listed apart', card.get_by_role('heading', name='Upgrade service').count() == 1 and 'Private AC van' in card.inner_text())
    check('the group size prices are listed', '1 to 2 people' in card.inner_text() and '3 or more people' in card.inner_text())
    card.locator('.extra-opt', has_text='Caticlan One way (Arrival)').click(); pg.wait_for_timeout(200)
    check('2 people pay the 1-2 people price each', 'Adds ₱1,400' in card.inner_text().replace('\n', ' '), card.inner_text()[-200:])
    card.get_by_label('Time', exact=True).fill('19:30'); pg.wait_for_timeout(200)
    check('flight details are optional: Add works without the airport, flight number or contact, and the form says so', not card.get_by_role('button', name='Add to my stay').is_disabled() and 'Flight details are optional' in card.inner_text() and 'only asked for in the chat' in card.inner_text())
    card.get_by_label('Airport', exact=True).fill('Caticlan Airport'); pg.wait_for_timeout(100)
    fl = card.get_by_label(re.compile('^Flight #')); fl.click(); pg.keyboard.type('5J 111', delay=60); pg.wait_for_timeout(200)
    check('typing in a field keeps the cursor there, one key after another', fl.input_value() == '5J 111' and pg.evaluate("document.activeElement && document.activeElement.closest('.extra-leg') !== null"))
    ob = card.get_by_role('button', name='Add contact details (optional)')
    if ob.count(): ob.click(); pg.wait_for_timeout(150)
    nm = card.get_by_label('Lead guest name')
    if nm.count():
        nm.click(); pg.keyboard.type('Ana Cruz', delay=60); pg.wait_for_timeout(200)
        check('the contact name takes every letter without losing focus', nm.input_value().endswith('Ana Cruz') and pg.evaluate("document.activeElement && document.activeElement.autocomplete === 'name'"))
    card.get_by_label(re.compile('^Flight #')).fill('5J 111'); pg.wait_for_timeout(150)
    check('a late arrival adds the charge', 'Adds ₱1,700' in card.inner_text().replace('\n', ' ') and 'Late arrival' in card.locator('.extra-foot').inner_text())
    card.get_by_label('Time', exact=True).fill('18:30'); pg.wait_for_timeout(150)
    check('an earlier arrival does not', 'Adds ₱1,400' in card.inner_text().replace('\n', ' '))
    card.get_by_label('Time', exact=True).fill('21:00'); card.get_by_label('Foreign ID holders').fill('1'); pg.wait_for_timeout(200)
    check('a foreign ID holder adds the charge', 'Adds ₱1,850' in card.inner_text().replace('\n', ' '), card.locator('.extra-foot').inner_text())
    up_before = card.locator('input[name^="opt-"]:checked').count()
    card.locator('.extra-opt', has_text='Private AC van').click(); pg.wait_for_timeout(200)
    check('an upgrade keeps the chosen trip selected', up_before == 1 and card.locator('input[name^="opt-"]:checked').count() == 1 and card.locator('.extra-opt.is-on', has_text='Private AC van').count() == 1)
    # an upgrade starts with the same trip as the one chosen above (round trip: both ways, one way: one way) and the guest can change it
    main = card.locator('.extra-opt:has(input[name^="opt-"]:checked)').first.inner_text()
    sw = card.get_by_role('switch', name=re.compile('Private AC van.*Trip'))
    check('the upgrade starts with the chosen trip', sw.get_attribute('aria-checked') == ('true' if 'Roundtrip' in main else 'false'), main[:60])
    was = sw.get_attribute('aria-checked'); sw.click(); pg.wait_for_timeout(150)
    check('the guest can change it', sw.get_attribute('aria-checked') != was)
    sw.click(); pg.wait_for_timeout(150)
    card.locator('.extra-opt', has_text='Private AC van').click(); pg.wait_for_timeout(200)
    check('clicking the upgrade again removes it', card.locator('.extra-opt.is-on', has_text='Private AC van').count() == 0)
    # the van stands alone (a checkbox); the two boats are a pick-one group
    van, pb, sb = (card.locator('.extra-opt', has_text=n) for n in ('Private AC van', 'Private boat', 'Speed boat'))
    check('a stand-alone upgrade is a checkbox and the boats are radios', van.locator('input[type=checkbox]').count() == 1 and pb.locator('input[type=radio]').count() == 1 and sb.locator('input[type=radio]').count() == 1)
    van.click(); pb.click(); pg.wait_for_timeout(150)
    check('the van and a boat can be taken together', card.locator('.extra-opt.is-on', has_text='Private AC van').count() == 1 and card.locator('.extra-opt.is-on', has_text='Private boat').count() == 1)
    sb.click(); pg.wait_for_timeout(150)
    check('taking the other boat drops the first, the van stays', card.locator('.extra-opt.is-on', has_text='Speed boat').count() == 1 and card.locator('.extra-opt.is-on', has_text='Private boat').count() == 0 and card.locator('.extra-opt.is-on', has_text='Private AC van').count() == 1)
    # an upgrade priced per way starts with the chosen trip (both ways only for a round trip); the guest can flip it, and both ways costs more
    van.click(); pg.wait_for_timeout(150)
    both_on = card.get_by_role('switch').first.get_attribute('aria-checked') == 'true'
    t2 = added(card)
    card.get_by_role('switch').first.click(); pg.wait_for_timeout(150)
    t1 = added(card)
    check('per-way upgrades start with the chosen trip and both ways costs more', both_on == ('Roundtrip' in main) and (t2 > t1 > 0 if both_on else t1 > t2 > 0), f'{both_on} {t2} {t1} {main[:40]}')
    van.click(); pg.wait_for_timeout(150)
    van.click(); sb.click(); pg.wait_for_timeout(150)
    card.get_by_role('button', name='Add to my stay').click(); pg.wait_for_timeout(300)
    pp = pg.locator('.price-panel').inner_text()
    check('the added transfer is in its own breakdown group with a subtotal', 'Extra services total' in pp and pg.locator('.price-panel .price-group').count() == 1, pp)
    check('the price panel shows the charges and total', 'Late arrival' in pp and 'Foreign ID x 1' in pp and '+₱1,850' in pp, pp)
    check('the total includes it', int(re.sub(r'\D', '', pg.locator('.price-panel .total-line strong').inner_text())) == base + 1850)
    pg.get_by_role('button', name='Guest confirmed: save the inquiry').click(); pg.wait_for_url('**/sent', timeout=8000); pg.wait_for_timeout(500)
    line = get('/__test/inquiries')[-1]['quote']['extras']['lines'][0]
    check('the server stored the fees', line['amount'] == 1850 and [(f['amount']) for f in line['fees']] == [300, 150] and line['groups'][0]['price'] == 700, str(line))
    check('the message shows the charges', 'Late arrival' in pg.inner_text('body'))
    check('no page errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
