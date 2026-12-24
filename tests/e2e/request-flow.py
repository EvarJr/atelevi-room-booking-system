# Services without a room: a guest asks for a transfer (or a services-only package) from the Services page, no dates search or room, and sends it.
import datetime, json, re, urllib.request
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
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1280, 'height': 900})
    def page():
        x = ctx.new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); return x
    errs = []; st = page(); st.on('pageerror', lambda e: errs.append(str(e)))
    st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    st.get_by_role('button', name='Services', exact=True).first.click(); st.wait_for_selector('.svc-body')
    st.locator('.svc-block').first.locator('.switch').first.click(); st.get_by_role('button', name='Save services').click(); st.wait_for_timeout(1000)
    sv = get('/api/services')['services']; check('a service is shown to guests', len(sv) == 1)
    # a package made only of that service (no stay)
    st.get_by_role('button', name='Packages', exact=True).first.click(); st.wait_for_selector('text=Hotel packages')
    st.get_by_role('button', name='New package').click(); st.wait_for_selector('.svc-body')
    st.get_by_label('Name', exact=True).fill('Pickup deal')
    st.get_by_role('button', name='Add a service').click()
    st.get_by_label('Offer').select_option('save'); st.get_by_label('Pesos', exact=True).fill('200')
    st.locator('label.switch', has_text='Show this package to guests').click()
    st.locator('label.switch', has_text='Includes a stay in a room').click()  # no stay: a services-only package
    st.get_by_role('button', name='Save packages').click(); st.wait_for_timeout(1000)
    b = get('/api/services').get('bundles', [])
    check('the package has no stay in it', len(b) == 1 and [i['type'] for i in b[0]['items']] == ['service'], str(b))
    # ---- guest: no dates search, no room
    pg = page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/transfers'); pg.wait_for_selector('.offer-card')
    pg.get_by_role('button', name='Request this').click(); pg.wait_for_selector('text=When and who'); pg.wait_for_timeout(400)
    check('Request this opens that service\'s choices straight away', pg.locator('.svc-sheet').count() == 1 and 'Arrival pickup' in pg.locator('.svc-sheet').inner_text())
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    check('the request page has dates, guests and the services', pg.get_by_label('First day').count() == 1 and pg.get_by_label('Adults').count() == 1 and pg.locator('.extras-panel').count() == 1)
    check('send waits for a service', pg.get_by_role('button', name='Send request on Messenger').is_disabled())
    pg.get_by_label('Adults').select_option('3'); pg.get_by_role('button', name='+ Add a child').click()
    pg.locator('.bubble__open').first.click(); card = pg.locator('.svc-sheet'); pg.wait_for_timeout(250)
    card.get_by_label('Arrival pickup').check(); card.locator('select').filter(has=pg.locator('option', has_text='Kalibo Airport')).first.select_option('Kalibo Airport')
    card.get_by_label(re.compile('^Flight #')).fill('Z2 100'); card.get_by_label('Time', exact=True).fill('09:00')
    check('the form shows the days of the request only', datetime.date.fromisoformat(pg.get_by_label('First day').input_value()).strftime('%b ') + str(datetime.date.fromisoformat(pg.get_by_label('First day').input_value()).day) in card.inner_text())
    card.get_by_role('button', name='Add to my request').click(timeout=3000); pg.wait_for_timeout(400)
    pl = pg.locator('.price-panel').inner_text()
    check('the service is priced and no room is in the price', 'Arrival pickup' in pl and '₱1,500' in pl and 'Room' not in pl, repr(pl))
    check('the total is just the service', peso(pg.locator('.price-panel .total-line strong').inner_text()) == 1500)
    pg.get_by_label('Lead guest name').fill('Ana Cruz'); pg.get_by_label('CP# (mobile number)').fill('0917 123 4567')
    pg.get_by_label(re.compile('^Anything we should know')).fill('Flight Z2 100')
    pg.get_by_role('button', name='Send request on Messenger').click(); pg.wait_for_url('**/sent', timeout=8000); pg.wait_for_timeout(500)
    msg = pg.locator('.message-preview pre').inner_text()
    check('the message asks for services and has no rooms', 'request services' in msg and 'No room needed' in msg and 'Rooms:' not in msg and 'Arrival pickup' in msg and 'Total: ₱1,500' in msg, msg)
    row = get('/__test/inquiries')[-1]
    check('the server stored it with no rooms, the guests and the price', row['rooms'] == [] and row['adults'] == 3 and row['kids'] == [5] and row['quote']['extras']['total'] == 1500, str(row)[:300])
    # ---- the staff see it as services only
    st.get_by_role('button', name='Inquiries', exact=True).first.click(); st.wait_for_selector('.inq-table'); st.wait_for_timeout(600)
    check('staff list says Services only', 'Services only' in st.locator('.inq-table').inner_text())
    st.locator('.inq-table .table-row').first.click(); st.wait_for_selector('.inq-head'); st.wait_for_timeout(500)
    check('the detail explains it and has no room editor', 'Services only, no room' in st.locator('.modal').inner_text())
    st.screenshot(path='/tmp/rq-staff.png')
    # ---- the package without a stay: asked for without a room, with the saving
    pg.goto(B + '/#/packages'); pg.wait_for_selector('.offer-card--package')
    check('a package with no stay offers Request, not Book', pg.get_by_role('button', name='Request this package').count() == 1)
    pg.get_by_role('button', name='Request this package').click(); pg.wait_for_selector('text=When and who'); pg.wait_for_timeout(400)
    chip = pg.locator('.package-chip').inner_text(); pl = pg.locator('.price-panel').inner_text()
    check('the package adds its service and the saving', 'Pickup deal' in chip and 'Package saving' in pl and '−₱200' in pl, repr(chip + pl))
    pg.screenshot(path='/tmp/rq-pack.png')
    pg.get_by_role('button', name='Send request on Messenger').click(); pg.wait_for_url('**/sent', timeout=8000)
    row = get('/__test/inquiries')[-1]
    check('the saving is stored', row['rooms'] == [] and row['quote']['extras']['adjustments'][0]['amount'] == -200, str(row)[:300])
    # ---- going to the rooms starts a normal booking again
    pg.goto(B + '/#/transfers'); pg.get_by_role('button', name="Request services", exact=True).click(); pg.wait_for_selector('text=When and who')
    pg.goto(B + '/#/rooms'); pg.wait_for_timeout(1200)
    check('the room pages are a normal booking again', 'Request services' not in pg.inner_text('body') and pg.evaluate("JSON.parse(sessionStorage.getItem('atelevi-search-v1')||'{}').noRoom") in (False, None))
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
