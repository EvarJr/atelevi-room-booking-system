# The guide follows what the guest wants to book: a package (with a choice), or services with no room.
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

card = lambda pg: pg.locator('.tour-card').inner_text()
def wait_text(pg, text, ms=4000):
    try: pg.wait_for_function("t => document.querySelector('.tour-card') && document.querySelector('.tour-card').innerText.includes(t)", arg=text, timeout=ms); return True
    except Exception: return False
btn = lambda pg, n: pg.locator('.tour-card').get_by_role('button', name=n)
with sync_playwright() as p:
    br = p.chromium.launch(); sctx = br.new_context(viewport={'width': 1280, 'height': 900})
    def page(c):
        x = c.new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); return x
    errs = []; st = page(sctx); st.on('pageerror', lambda e: errs.append(str(e)))
    st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    put = lambda path, body: st.evaluate("async ([p, b]) => (await fetch(p, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-atelevi': '1' }, body: JSON.stringify(b) })).status", [path, body])
    check('services saved', put('/api/admin/services', SERVICES) == 200)
    check('the package with a choice is saved', put('/api/admin/bundles', BUNDLE) == 200)

    def guest():
        c = br.new_context(viewport={'width': 1280, 'height': 900}); c.add_init_script("localStorage.removeItem('atelevi.noTour')")  # a fresh guest with the guide on
        x = page(c); x.on('pageerror', lambda e: errs.append(str(e))); return c, x

    # ---- a package
    c, pg = guest(); pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel'); pg.wait_for_selector('.tour-card', timeout=5000)
    btn(pg, 'Proceed').click(); check('after the language it asks what to book', wait_text(pg, 'What would you like to do'))
    btn(pg, 'Book a package').click(); pg.wait_for_selector('.offers-grid')
    check('the packages page: choose a package', wait_text(pg, 'Choose a package') and 'Step 2 of 10' in card(pg), card(pg))
    pg.locator('.offer-card--package').first.get_by_role('button', name='Book this package').click(); pg.wait_for_selector('.package-page')
    check('the package page: dates first', wait_text(pg, 'check-in and check-out') and 'Step 3 of 10' in card(pg), card(pg))
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500); to_january(pg)
    pg.locator('.calendar-grid button[aria-label^="2027-01-13"]').first.click(); pg.locator('.calendar-grid button[aria-label^="2027-01-15"]').first.click(); pg.get_by_role('button', name='Apply dates').click()
    check('then the guests', wait_text(pg, 'who is staying'), card(pg))
    pg.locator('[data-tour="guests"]').click(); check('the guest box: Done button', wait_text(pg, 'Tap Done'))
    btn(pg, 'Done').click()
    check('dates may be old: the guide asks to recheck them', wait_text(pg, 'Check that your dates') and pg.locator('.package-dates .notice, .package-dates [role=status]').count() >= 1 and btn(pg, 'Proceed').count() == 1, card(pg))
    pg.locator('[data-tour="guests"]').click(); pg.locator('.guest-popover').get_by_role('button', name='Increase Adults').click(timeout=3000)
    check('recheck: the guest box opened inside the highlighted panel works, and its Close too', pg.locator('.guest-popover').count() == 1); pg.locator('.guest-popover').get_by_role('button', name='Close').click(timeout=3000)
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(300); pg.locator('.calendar-popover').get_by_role('button', name='Close').click(timeout=3000)
    check('recheck: the calendar opens and closes under the guide', wait_text(pg, 'Check that your dates'), card(pg))
    btn(pg, 'Proceed').click()
    check('the package asks for the choice', wait_text(pg, 'choose what is included') and pg.locator('[data-tour="pkgchoice"]').count() == 1, card(pg))
    pg.locator('.package-choice__opt', has_text='ATV ride').click()
    check('then the room, with group help', wait_text(pg, 'suggested rooms'), card(pg))
    pg.locator('.package-room', has_text='Twin Room').first.get_by_role('button', name='Select room').click()
    check('then Proceed on the package bar', wait_text(pg, 'Check the package total'), card(pg))
    pg.locator('.package-proceed').get_by_role('button', name='Proceed').click(); pg.wait_for_selector('.price-panel')
    check('the form waits: typing a name and a phone does not move the guide on', wait_text(pg, 'Optional') and btn(pg, 'Proceed').count() == 1, card(pg))
    pg.get_by_label('Lead guest name').fill('Juan'); pg.get_by_label('CP# (mobile number)').fill('0917'); pg.wait_for_timeout(600)
    check('still on the form with both filled', wait_text(pg, 'Optional'), card(pg))
    btn(pg, 'Proceed').click(); check('then Send', wait_text(pg, 'send your inquiry'), card(pg))
    c.close()

    # ---- the same, in Tagalog, on the packages page
    c, pg = guest(); pg.add_init_script("localStorage.setItem('atelevi-lang-v1', '\"tl\"')"); pg.goto(B + '/#/packages'); pg.wait_for_selector('.offers-grid'); pg.wait_for_selector('.tour-card', timeout=5000)
    btn(pg, 'Magpatuloy').click(); check('Tagalog: the packages step is translated', wait_text(pg, 'Pumili ng package'), card(pg)); c.close()

    # ---- services with no room
    c, pg = guest(); pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel'); pg.wait_for_selector('.tour-card', timeout=5000)
    btn(pg, 'Proceed').click(); wait_text(pg, 'What would you like'); btn(pg, 'Request services').click(); pg.wait_for_selector('.svc-grid-modern')
    check('the services page: choose a service', wait_text(pg, 'Request this') and 'Step 2 of 7' in card(pg), card(pg))
    pg.locator('.offer-card--service').first.get_by_role('button', name='Request this').click(); pg.wait_for_selector('.review-layout')
    # "Request this" opens that service's window at once: the guide shows it and says what to tap, with no Proceed button
    pg.wait_for_selector('.svc-sheet'); check('the service window stays usable and the guide says what to tap', wait_text(pg, 'Choose your options') and 'Add to my request' in card(pg) and btn(pg, 'Proceed').count() == 0, card(pg))
    pg.locator('.svc-sheet__close').click(); pg.wait_for_timeout(400)
    check('closing the window goes back: when and who, with Proceed', wait_text(pg, 'first and last day') and btn(pg, 'Proceed').count() == 1, card(pg))
    pg.get_by_role('button', name='Check-in').first.click(); pg.wait_for_selector('.calendar-popover'); pg.locator('.calendar-popover').get_by_role('button', name='Close').click(timeout=3000)
    pg.locator('[data-tour="guests"]').first.click(); pg.locator('.guest-popover').get_by_role('button', name='Increase Adults').click(timeout=3000); pg.locator('.guest-popover').get_by_role('button', name='Close').click(timeout=3000)
    check('when and who: the calendar and the guest box can be used under the guide', wait_text(pg, 'first and last day'), card(pg))
    btn(pg, 'Proceed').click(); check('then the guest picks a service', wait_text(pg, 'Tap a service'), card(pg))
    pg.locator('.bubble__open').first.click(); pg.wait_for_selector('.svc-sheet'); check('opening one shows the window guidance', wait_text(pg, 'Choose your options'), card(pg))
    c.close()

    check('no page errors', not errs, str(errs[:3]))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
