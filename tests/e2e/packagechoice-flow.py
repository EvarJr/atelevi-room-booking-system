# "Choose 1 free activity" in a package: a super admin builds it, the guest must choose, prices of what the package includes are not shown.
import json, re, urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
def get(path): return json.loads(urllib.request.urlopen(B + path).read())
peso = lambda t: int(re.sub(r'\D', '', t))
def to_january(pg):
    for _ in range(40):
        if pg.locator('.dp-title:has-text("January 2027")').count(): return
        pg.get_by_role('button', name='Next month').click(); pg.wait_for_timeout(80)
opt = lambda **o: {'note': '', 'basis': 'person', 'leg': 'arrival', 'ages': [], 'unitLabel': '', 'maxQty': 1, 'includes': [], **o}
svc = lambda **o: {'tagline': '', 'description': '', 'photo': '', 'visible': True, 'askDate': True, 'askTime': False, 'detailLabel': '', 'airports': [], **o}
SERVICES = {'services': [
    svc(id='transfer', kind='transfer', name='Transfer', airports=['Caticlan Airport'], options=[opt(id='arrival', name='Arrival pickup', price=1500, basis='unit', unitLabel='van', maxQty=4)]),
    svc(id='tours', kind='activity', name='Tours', options=[opt(id='hop', name='Island hopping', price=900), opt(id='atv', name='ATV ride', price=1500)]),
]}
BUNDLE = {'bundles': [{'id': 'boracay', 'name': 'Boracay package', 'tagline': '', 'description': '', 'photo': '', 'visible': True, 'stackable': True, 'offer': {'kind': 'none', 'value': 0},
    'items': [{'type': 'room', 'minNights': 2, 'maxNights': 4, 'roomIds': []}, {'type': 'service', 'serviceId': 'transfer', 'optionId': 'arrival'},
              {'type': 'choice', 'id': 'activity', 'label': 'Choose 1 free activity', 'free': True, 'options': [{'serviceId': 'tours', 'optionId': 'hop'}, {'serviceId': 'tours', 'optionId': 'atv'}]}]}]}
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1280, 'height': 900})
    def page():
        x = ctx.new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); return x
    errs = []; st = page(); st.on('pageerror', lambda e: errs.append(str(e)))
    st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    put = lambda path, body: st.evaluate("async ([p, b]) => (await fetch(p, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-atelevi': '1' }, body: JSON.stringify(b) })).status", [path, body])
    check('services saved', put('/api/admin/services', SERVICES) == 200)
    check('the package with a choice is saved', put('/api/admin/bundles', BUNDLE) == 200)
    # ---- the editor shows the choice
    st.get_by_role('button', name='Packages', exact=True).first.click(); st.wait_for_selector('text=Hotel packages'); st.wait_for_timeout(500)
    check('the admin sees the choice with its options', st.locator('.pkg-choice').count() == 1 and st.locator('.pkg-choice .pkg-service').count() == 2, st.locator('.svc-body').inner_text()[:300] if st.locator('.svc-body').count() else 'no body')
    # ---- guest
    pg = page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500); to_january(pg)
    pg.locator('.calendar-grid button[aria-label^="2027-01-13"]').first.click(); pg.locator('.calendar-grid button[aria-label^="2027-01-15"]').first.click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(300)
    pg.locator('.desktop-nav').get_by_role('button', name='Tour Packages').click(); pg.wait_for_selector('.offer-card--package')
    card = pg.locator('.offer-card--package').first
    check('the card lists the choice and its options', 'Choose 1 free activity' in card.inner_text() and 'Island hopping' in card.inner_text() and 'ATV ride' in card.inner_text(), card.inner_text())
    card.get_by_role('button', name='Customize your date and pax for this package').click(); pg.wait_for_selector('.package-page')
    check('the package page asks the guest to choose', pg.locator('.package-choice__opt').count() == 2)
    pg.locator('.package-room', has_text='Twin Room').first.get_by_role('button', name='Select room').click(); pg.wait_for_timeout(400)
    # leaving the package page drops the package: the rooms list does not carry it along
    pg.locator('.desktop-nav').get_by_role('button', name='Rooms').click(); pg.wait_for_selector('.search-panel, .room-tile, .results-head', timeout=5000); pg.wait_for_timeout(600)
    check('leaving the package page drops the package', pg.locator('.package-banner').count() == 0)
    pg.locator('.desktop-nav').get_by_role('button', name='Tour Packages').click(); pg.wait_for_selector('.offer-card--package'); pg.locator('.offer-card--package').first.get_by_role('button', name='Customize your date and pax for this package').click(); pg.wait_for_selector('.package-page')
    pg.locator('.package-room', has_text='Twin Room').first.get_by_role('button', name='Select room').click(); pg.wait_for_timeout(400)
    bar = pg.locator('.package-proceed'); check('Proceed waits for the choice', bar.count() == 1 and bar.locator('.cta-twitch').is_disabled(), bar.inner_text() if bar.count() else 'none')
    pg.locator('.package-choice__opt', has_text='ATV ride').click(); pg.wait_for_timeout(400)
    check('after choosing, Proceed is on', not pg.locator('.package-proceed .cta-twitch').is_disabled())
    pg.locator('.package-proceed').get_by_role('button', name='Proceed').click(); pg.wait_for_selector('.price-panel'); pg.wait_for_timeout(500)
    left = pg.locator('.review-layout > div').first.inner_text(); pl = pg.locator('.price-panel').inner_text()
    check('the review lists the package with the chosen option selected', pg.locator('.package-choice__opt.is-on', has_text='ATV ride').count() == 1)
    check('no price for the room or for what the package includes', '₱' not in left and 'Your package' in left and 'Twin Room' not in pl and 'ATV' not in pl, repr(left[:1800]) + repr(pl))
    total = peso(pg.locator('.price-panel .total-line strong').inner_text())
    check('free activity: the guest pays the room and transfer, not the ATV ride', total > 0 and 'per adult' in pl, repr(pl))
    # switching the choice re-prices with the same total (it is free)
    pg.locator('.package-choice__opt', has_text='Island hopping').click(); pg.wait_for_timeout(400)
    check('another free choice costs the same', peso(pg.locator('.price-panel .total-line strong').inner_text()) == total)
    pg.get_by_role('button', name=re.compile(r'Send inquiry on Messenger|Guest confirmed')).click(); pg.wait_for_url('**/sent', timeout=8000); pg.wait_for_timeout(500)
    ex = get('/__test/inquiries')[-1]['quote']['extras']
    check('the server stored the chosen activity and took it off', any(l['optionId'] == 'hop' for l in ex['lines']) and ex['adjustments'][0]['amount'] < 0, str(ex))
    # ---- a group takes several rooms in one package
    g = page(); g.on('pageerror', lambda e: errs.append(str(e)))
    g.goto(B + '/#/'); g.wait_for_selector('.search-panel')
    g.get_by_role('button', name='Check-in').click(); g.wait_for_selector('.calendar-popover'); g.wait_for_timeout(500); to_january(g)
    g.locator('.calendar-grid button[aria-label^="2027-01-13"]').first.click(); g.locator('.calendar-grid button[aria-label^="2027-01-15"]').first.click(); g.get_by_role('button', name='Apply dates').click(); g.wait_for_timeout(300)
    g.locator('.desktop-nav').get_by_role('button', name='Tour Packages').click(); g.wait_for_selector('.offer-card--package')
    g.locator('.offer-card--package').first.get_by_role('button', name='Customize your date and pax for this package').click(); g.wait_for_selector('.package-page')
    g.locator('.package-dates button.field', has_text='Guests').click()
    for _ in range(4): g.get_by_role('button', name='Increase Adults').click()
    g.locator('.package-dates button.field', has_text='Guests').click(); g.wait_for_timeout(400)
    g.locator('.package-dates').get_by_role('button', name='Search dates').click(); g.wait_for_timeout(600)
    g.locator('.package-choice__opt', has_text='Island hopping').click(); g.wait_for_timeout(400)
    check('the system suggests rooms that go together for the group', g.locator('.package-combo').count() >= 1, g.locator('.package-page').inner_text()[:600])
    check('a room too small alone cannot be selected on its own', g.locator('.package-room:not(.package-combo)', has_text='Twin Room').first.locator('button:has-text("Select room")').is_disabled())
    g.locator('.package-combo__room').first.click(); g.wait_for_selector('.modal, [role=dialog]'); g.keyboard.press('Escape'); g.wait_for_timeout(300)
    g.locator('.package-combo').first.get_by_role('button', name='Select these rooms').click(); g.wait_for_timeout(500)
    bar = g.locator('.package-proceed').inner_text()
    check('every room card and the bar also say what each person pays', 'per adult' in g.locator('.package-room:not(.package-combo)').first.inner_text() and 'per adult' in g.locator('.package-combo').first.inner_text() and 'per adult' in g.locator('.package-proceed').inner_text(), g.locator('.package-proceed').inner_text())
    check('the combination shows one package total', 'rooms' in bar and '₱' in bar and not g.locator('.package-proceed .cta-twitch').is_disabled(), bar)
    g.locator('.package-proceed').get_by_role('button', name='Proceed').click(); g.wait_for_selector('.price-panel'); g.wait_for_timeout(500)
    check('the review has both rooms and the group priced per person', g.locator('.chosen-room').count() >= 2 and '6 adults' in g.locator('.price-panel').inner_text() and 'per adult' in g.locator('.price-panel').inner_text(), g.locator('.price-panel').inner_text())
    qt = g.get_by_label('Quotation text').input_value() if g.get_by_label('Quotation text').count() else ''
    check('the staff quotation on the review page is per person too', 'pax adult' in qt and '3D2N - January 13-15, 2027' in qt and 'PACKAGE INCLUSIONS:\nAccommodation\nArrival pickup' in qt and 'CHOOSE 1' not in qt and 'Package saving:' not in qt, qt)
    g.get_by_role('button', name=re.compile(r'Send inquiry on Messenger|Guest confirmed')).click(); g.wait_for_url('**/sent', timeout=8000); g.wait_for_timeout(500)
    last = get('/__test/inquiries')[-1]
    pk = last['quote']['extras'].get('package')
    check('the inquiry keeps the package per person: each adult, adding up to the total', pk and pk['adults']['count'] == 6 and pk['adults']['each'] > 0 and pk['adults']['amount'] + sum(k['amount'] for k in pk['kids']) == last['quote']['total'] + last['quote']['extras']['total'], str(pk))
    check('the message to send says what each adult pays and does not price the services one by one', 'per adult' in g.inner_text('body') and 'Extra services:' not in g.inner_text('body'), g.inner_text('body')[:900])
    check('the server accepted a package with two rooms', len(last['rooms']) == 2 and last['quote']['extras']['adjustments'][0]['amount'] < 0, str(last)[:400])
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
