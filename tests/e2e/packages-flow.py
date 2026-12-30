# Packages: staff build one (stay + a service + a saving); guests see it in the menu, pick it, and the saving is in the price they send.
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
peso = lambda t: int(re.sub(r'\D', '', t))
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1280, 'height': 900})
    def page():
        x = ctx.new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); return x
    errs = []; st = page(); st.on('pageerror', lambda e: errs.append(str(e)))
    # ---- before anything is set up, guests see no Packages or Services in the menu
    g0 = page(); g0.goto(B + '/#/'); g0.wait_for_selector('.search-panel'); g0.wait_for_timeout(500)
    nav0 = g0.locator('.desktop-nav').inner_text()
    check('no Packages or Services in the menu while there is nothing to show', 'Packages' not in nav0 and 'Activities' not in nav0, nav0)
    # ---- staff: show the Transfer service, then build the package
    st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    st.get_by_role('button', name='Services', exact=True).first.click(); st.wait_for_selector('.svc-body')
    st.locator('.svc-block').first.locator('.switch').first.click(); st.get_by_role('button', name='Save services').click(); st.wait_for_timeout(1000)
    check('the transfer is visible to guests', len(get('/api/services')['services']) == 1)
    st.get_by_role('button', name='Packages', exact=True).first.click(); st.wait_for_selector('text=Hotel packages')
    st.get_by_role('button', name='New package').click(); st.wait_for_selector('.svc-body')
    st.get_by_label('Name', exact=True).fill('Island escape'); st.get_by_label('Fewest days').fill('3')
    st.get_by_role('button', name='Add a service').click()
    st.get_by_label('Offer').select_option('save'); st.get_by_label('Pesos', exact=True).fill('500')
    st.locator('label.switch', has_text='Show this package to guests').click()
    st.get_by_role('button', name='Save packages').click(); st.wait_for_timeout(1000)
    b = get('/api/services').get('bundles', [])
    check('the package is saved and visible to guests', len(b) == 1 and b[0]['name'] == 'Island escape' and b[0]['offer'] == {'kind': 'save', 'value': 500}, str(b))
    check('it holds the stay and the service', [i['type'] for i in b[0]['items']] == ['room', 'service'] if b else False)
    # ---- home: packages and services are presented, and a bubble offers the packages
    hctx = br.new_context(viewport={'width': 1280, 'height': 900}); hp = hctx.new_page(); hp.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): hp.route(pat, lambda r: r.abort())
    hp.goto(B + '/#/'); hp.wait_for_selector('.home-pkg'); hp.wait_for_timeout(300)
    ht = hp.locator('.home-pkg').first.inner_text()
    check('the home page presents the package with its saving, what is in it and a from price', 'Island escape' in ht and 'Save' in ht and 'From' in ht and '₱' in ht, ht)
    check('the home page lists the services with a from price', hp.locator('.home-svc').count() >= 1 and 'Transfer' in hp.locator('.home-svc').first.inner_text() and 'From' in hp.locator('.home-svc').first.inner_text())
    check('the bubble waits a moment before it appears', hp.locator('.pkg-bubble').count() == 0)
    hp.wait_for_selector('.pkg-bubble', timeout=6000)
    check('the bubble names the saving', 'Save' in hp.locator('.pkg-bubble').inner_text(), hp.locator('.pkg-bubble').inner_text())
    hp.locator('.pkg-bubble__main').click(); hp.wait_for_selector('.pkg-pop')
    check('tapping the bubble lists the packages', 'Island escape' in hp.locator('.pkg-pop').inner_text())
    hp.keyboard.press('Escape'); hp.wait_for_selector('.pkg-pop', state='detached')
    hp.goto(B + '/#/rooms'); hp.wait_for_timeout(3200); hp.wait_for_selector('.pkg-bubble', timeout=3000)
    check('the bubble also shows while a guest browses rooms', hp.locator('.pkg-bubble').count() == 1)
    hp.locator('.pkg-bubble__x').click(); hp.wait_for_timeout(300)
    check('the x hides the bubble for the visit', hp.locator('.pkg-bubble').count() == 0)
    hp.goto(B + '/#/'); hp.wait_for_selector('.home-pkg'); hp.wait_for_timeout(2800)
    check('and it stays hidden on other pages', hp.locator('.pkg-bubble').count() == 0)
    # a room chosen on the package page before any dates sends the guest to pick dates, then selects the room
    hp.locator('.home-pkg').first.click(); hp.wait_for_selector('.package-page')
    hp.locator('.package-room', has_text='Twin Room').first.get_by_role('button', name='Select room').click(); hp.wait_for_selector('.calendar-popover'); hp.wait_for_timeout(400)
    check('without dates, Select room asks the guest to pick them', 'Pick your dates first' in hp.locator('.package-page').inner_text() and hp.locator('.calendar-popover').count() == 1)
    to_january(hp); hp.locator('.calendar-grid button[aria-label^="2027-01-13"]').first.click(); hp.locator('.calendar-grid button[aria-label^="2027-01-15"]').first.click(); hp.get_by_role('button', name='Apply dates').click(); hp.locator('.package-dates').get_by_role('button', name='Search dates').click(); hp.wait_for_timeout(900)
    check('once the dates suit the package the room is selected for them', hp.locator('.package-proceed').count() == 1 and 'Selected' in hp.locator('.package-room', has_text='Twin Room').first.inner_text(), hp.locator('.package-page').inner_text()[:500])
    # ---- guest: dates, then the package
    pg = page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500); to_january(pg)
    pg.locator('.calendar-grid button[aria-label^="2027-01-13"]').first.click(); pg.locator('.calendar-grid button[aria-label^="2027-01-15"]').first.click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(300)
    check('Tour Packages and Transfers are in the menu now', 'Packages' in pg.locator('.desktop-nav').inner_text() and 'Transfers' in pg.locator('.desktop-nav').inner_text() and 'Activities' not in pg.locator('.desktop-nav').inner_text())
    pg.locator('.desktop-nav').get_by_role('button', name='Transfers').click(); pg.wait_for_selector('.offer-card')
    check('the Services page lists the transfer with a price', 'Transfer' in pg.locator('.offer-card').first.inner_text() and '₱' in pg.locator('.offer-card').first.inner_text())
    pg.locator('.desktop-nav').get_by_role('button', name='Tour Packages').click(); pg.wait_for_selector('.offer-card--package')
    card = pg.locator('.offer-card--package').first; t = card.inner_text()
    check('the package card shows the saving and what is in it', 'Island escape' in t and 'Save ₱500' in t and '3D2N or longer stay in a room' in t and 'Transfer: Arrival pickup' in t, t)
    check('the value table stays closed until the package is tapped', card.locator('.pkg-value').count() == 0)
    card.locator('.offer-card__tap').click(); pg.wait_for_selector('.modal--full .pkg-value'); pg.wait_for_timeout(200)
    bx = pg.locator('.modal--full').bounding_box(); check('the price table fills the whole screen', bx and bx['width'] >= 1270 and bx['y'] + bx['height'] >= 895 and bx['y'] <= 110, str(bx))
    hb = pg.locator('.site-header').bounding_box(); check('the site header stays visible above the price table', hb and hb['y'] >= 0 and hb['height'] > 40 and abs(bx['y'] - (hb['y'] + hb['height'])) <= 2, str(hb))
    pg.get_by_role('button', name='By room').click(); pg.wait_for_timeout(200)
    vt = pg.locator('.modal--full .pkg-value')
    check('the card lists the package value by room and nights', vt.count() == 1 and '3D2N' in vt.inner_text() and vt.locator('thead th').count() >= 2 and '₱' in vt.locator('tbody td').first.inner_text(), vt.inner_text() if vt.count() else 'no table')
    check('each value cell shows the saving in pesos and percent', re.search(r'Save ₱\d[\d,]* \(\d+%\)', vt.inner_text()) is not None, vt.inner_text() if vt.count() else '')
    pg.keyboard.press('Escape'); pg.wait_for_selector('.modal--full', state='detached')
    card.get_by_role('button', name='Customize your date and pax for this package').click(); pg.wait_for_selector('.package-page')
    check('Customize your date and pax opens the package\'s own page', pg.url.endswith('/package') and 'Island escape' in pg.locator('.package-hero').inner_text())
    pr = pg.locator('.package-room'); fit = pg.locator('.package-room:not(.package-room--small)'); check('the page lists the rooms with their open dates (a room too small alone is a quiet row)', pr.count() >= 2 and fit.count() >= 1 and all('Open dates' in fit.nth(i).inner_text() for i in range(fit.count())), pr.first.inner_text())
    check('open dates are offered as chips', pr.first.locator('.free-runs .chip-link').count() >= 1)
    pg.locator('.package-dates button.field', has_text='Guests').click(); pg.get_by_role('button', name='Increase Kids').click(); pg.wait_for_timeout(200)
    pg.locator('.package-dates button.field', has_text='Guests').click(); pg.wait_for_timeout(300)
    pg.locator('.package-dates').get_by_role('button', name='Search dates').click(); pg.wait_for_timeout(600)
    tw = pg.locator('.package-room', has_text='Twin Room').first
    tw.locator('.free-runs .chip-link').first.click(); pg.wait_for_timeout(500)
    tt = pg.locator('.package-room', has_text='Twin Room').first.inner_text()
    check('choosing an open date shows the package total and the saving', 'Package total' in tt and re.search(r'You save ₱\d[\d,]* \(\d+%\)', tt) is not None, tt)
    check('a stay-length row lists every length the package allows', pg.locator('.package-lengths .chip-link').count() >= 2 and pg.locator('.package-lengths .chip-link').first.inner_text() == '3D2N', pg.locator('.package-lengths').inner_text() if pg.locator('.package-lengths').count() else 'none')
    check('selecting needs a second step: no Proceed bar yet', pg.locator('.package-proceed').count() == 0)
    pg.locator('.package-room', has_text='Twin Room').first.get_by_role('button', name='Details', exact=True).click(); pg.wait_for_selector('[role=dialog]'); pg.wait_for_timeout(300)
    check('Details opens the whole room', pg.locator('[role=dialog]').count() >= 1)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    if pg.locator('[role=dialog]').count(): pg.locator('[role=dialog] .icon-button').first.click(); pg.wait_for_timeout(300)
    pg.locator('.package-room', has_text='Twin Room').first.get_by_role('button', name='Select room').click(); pg.wait_for_timeout(400)
    check('the room is selected and a Proceed bar shows the total and saving', pg.locator('.package-proceed').count() == 1 and 'You save' in pg.locator('.package-proceed').inner_text() and '3D2N' in pg.locator('.package-proceed').inner_text(), pg.locator('.package-proceed').inner_text() if pg.locator('.package-proceed').count() else 'none')
    pg.locator('.package-proceed').get_by_role('button', name='Proceed').click(); pg.wait_for_selector('.price-panel'); pg.wait_for_timeout(400)
    chip = pg.locator('.package-chip').inner_text()
    check('the review shows the package and its saving', 'Island escape' in chip and re.search(r'Saves ₱500 \(\d+%\) in all', chip) is not None, repr(chip))
    pl = pg.locator('.price-panel').inner_text()
    check('a package shows the price per person, not the room and the services', 'Package price per person' in pl and 'per adult' in pl and 'Transfer: Arrival pickup' not in pl and 'Rooms and stay' not in pl and 'Twin Room' not in pl and 'Extra services' not in pl, repr(pl))
    check('children are listed on their own, with what they add', '1 child' in pl and 'Age 8' in pl, repr(pl))
    check('the saving is still shown', 'Package saving included' in pl and 'You save' in pl, repr(pl))
    total = peso(pg.locator('.price-panel .total-line strong').inner_text())
    lines = [peso(x) for x in pg.locator('.price-panel .price-line strong').all_inner_texts() if '₱' in x and '−' not in x]
    check('the per-person lines add up to the total', sum(lines) == total, f'{total} {lines}')
    # ---- send: the server must agree with the price shown, and keep the saving
    pg.get_by_role('button', name=re.compile(r'Send inquiry on Messenger|Guest confirmed')).click(); pg.wait_for_url('**/sent', timeout=8000); pg.wait_for_timeout(500)
    check('the inquiry is accepted (the server agrees with the price)', pg.url.endswith('/sent'))
    ex = get('/__test/inquiries')[-1]['quote']['extras']
    check('the server stored the saving and the total includes it', len(ex['adjustments']) == 1 and ex['adjustments'][0]['id'] == 'bundle:island-escape' and ex['adjustments'][0]['amount'] < 0 and ex['total'] == 1500 + ex['adjustments'][0]['amount'], str(ex))
    # ---- the package leaves the search once sent, and a package that does not fit says why
    pg.goto(B + '/#/packages'); pg.wait_for_selector('.offer-card--package')
    pg.get_by_role('button', name='Customize your date and pax for this package').click(); pg.wait_for_selector('.package-page')
    # ---- the guest chooses how many rooms: exactly that many are suggested, or it says none is free
    def set_party(adults_up, rooms_up):
        pg.get_by_role('button', name=re.compile(r'Guests')).first.click(); pg.wait_for_selector('.guest-popover')
        for _ in range(adults_up): pg.get_by_role('button', name='Increase Adults').click()
        for _ in range(rooms_up): pg.get_by_role('button', name='Increase Rooms').click()
        pg.get_by_role('button', name='Apply guests').click(); pg.locator('.tour-apply').click(); pg.wait_for_timeout(1500)
    set_party(0, 1)
    check('the package page has a Rooms counter and shows the choice', '2 rooms' in pg.locator('.package-page').inner_text(), pg.locator('.package-page').inner_text()[:300])
    two = pg.locator('.package-combo')
    check('two rooms asked: only sets of two rooms, or a note that none is free', (two.count() >= 1 and all('2 rooms' in two.nth(i).inner_text() for i in range(two.count()))) or pg.get_by_text('No set of 2 rooms').count() == 1, pg.locator('.package-page').inner_text()[:500])
    check('two rooms asked: the heading says so', pg.get_by_text('Best fit for 2 rooms').count() == 1 or pg.get_by_text('No set of 2 rooms').count() == 1)
    set_party(2, 1)
    three = pg.locator('.package-combo')
    check('three rooms asked: only sets of three, or a note', (three.count() >= 1 and all('3 rooms' in three.nth(i).inner_text() for i in range(three.count()))) or pg.get_by_text('No set of 3 rooms').count() == 1, pg.locator('.package-page').inner_text()[:500])
    pg.screenshot(path='/tmp/pk-guest.png'); st.screenshot(path='/tmp/pk-staff.png')
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
