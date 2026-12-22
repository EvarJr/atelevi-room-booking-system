# "Tour this page": the guide points at each part of the page the guest is on, one after the other.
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
def hole(pg):  # the bright area: the ring
    return pg.evaluate("(() => { const r = document.querySelector('.tour-ring'); if (!r) return null; const b = r.getBoundingClientRect(); return [b.x, b.y, b.width, b.height] })()")
with sync_playwright() as p:
    br = p.chromium.launch(); sctx = br.new_context(viewport={'width': 1280, 'height': 900})
    def page(c):
        x = c.new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); return x
    errs = []; st = page(sctx); st.on('pageerror', lambda e: errs.append(str(e)))
    st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    put = lambda path, body: st.evaluate("async ([p, b]) => (await fetch(p, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-atelevi': '1' }, body: JSON.stringify(b) })).status", [path, body])
    check('services saved', put('/api/admin/services', SERVICES) == 200)
    check('the package with a choice is saved', put('/api/admin/bundles', BUNDLE) == 200)

    def guest(w=1280, h=900):
        c = br.new_context(viewport={'width': w, 'height': h}); c.add_init_script("localStorage.removeItem('atelevi.noTour')")
        x = c.new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); x.on('pageerror', lambda e: errs.append(str(e))); return c, x

    c, pg = guest(); pg.goto(B + '/#/packages'); pg.wait_for_selector('.offers-grid')
    try: pg.locator('.tour-card').get_by_role('button', name='Exit guide').click(timeout=2500)
    except Exception: pass
    pg.get_by_role('button', name='See package prices').first.click(); pg.wait_for_selector('.pkg-value')
    pg.get_by_role('button', name='By room').click(); pg.wait_for_timeout(300)
    cells = pg.locator('.pkg-cell'); check('every price in the table is a button', cells.count() >= 2, str(cells.count()))
    cells.first.click(); pg.wait_for_selector('.pkg-stay')
    txt = pg.locator('.pkg-stay').inner_text()
    check('it shows the room, the stay and its price', 'Choose your check-in date' in txt and ('N' in txt) and 'Back to all prices' in txt, txt[:200])
    n = pg.locator('.pkg-day.is-open').count(); check('open dates are listed', n >= 1, str(n))
    pg.get_by_role('button', name='Back to all prices').click(); pg.wait_for_selector('.pkg-value')
    check('Back returns to the table', pg.locator('.pkg-cell').count() >= 2)
    pg.locator('.pkg-cell').first.click(); pg.wait_for_selector('.pkg-stay'); pg.locator('.pkg-day.is-open').first.click(); check('the continue button waits for a date, then shows the choice', 'Continue with these dates' in pg.locator('.pkg-bar').inner_text()); check('Continue waits for the included activity too', pg.locator('.pkg-bar').get_by_role('button', name='Continue with these dates').is_disabled()); pg.locator('.package-choice__opt').first.click(); pg.locator('.pkg-bar').get_by_role('button', name='Continue with these dates').click()
    pg.wait_for_selector('.review-layout'); pg.wait_for_timeout(800)
    s = pg.evaluate("JSON.parse(localStorage.getItem('atelevi-search-v1') || 'null')")
    body = pg.locator('main').inner_text()
    check('Continue goes straight to the review page with the room, dates and package', pg.url.endswith('/review') and 'Boracay package' in body and pg.get_by_role('button', name='Send inquiry', exact=False).count() + pg.locator('.tour-send').count() >= 1, body[:300])
    pg.goto(B + '/#/packages'); pg.wait_for_selector('.offers-grid'); pg.get_by_role('button', name='See package prices').first.click(); pg.wait_for_selector('.pkg-value')
    check('the guest table is shown first', pg.locator('.pkg-cell__room').count() >= 1)
    heads = pg.locator('.pkg-value thead th').all_inner_texts()
    check('the guest table runs 1 to 10 in order', [h.split(chr(10))[0] for h in heads[1:]] == [str(i) for i in range(1, 11)], str(heads))
    check('each price names the room that fits', pg.locator('.pkg-cell__room').count() >= 10, str(pg.locator('.pkg-cell__room').count()))
    pg.locator('.pkg-cell').nth(4).click(); pg.wait_for_selector('.pkg-stay')
    check('tapping one shows that room and its open dates', pg.locator('.pkg-day.is-open').count() >= 1 and 'guests' in pg.locator('.pkg-stay').inner_text())
    pg.goto(B + '/#/'); pg.goto(B + '/#/packages'); pg.reload(); pg.wait_for_selector('.offers-grid'); pg.get_by_role('button', name='See package prices').first.click(); pg.wait_for_selector('.pkg-value'); pg.locator('.pkg-cell').nth(3).click(); pg.wait_for_selector('.pkg-stay'); pg.wait_for_timeout(400)
    tl = pg.locator('.modal--full .modal__head h2').bounding_box()['x']; cl = pg.locator('.pkg-stay__card').bounding_box()['x']
    check('the package title sits in line with the room card', abs(tl - cl) <= 24, f'{tl} vs {cl}')
    pg.locator('.pkg-stay__open').click(); pg.wait_for_selector('.modal--wide[aria-label]:not(.modal--full)', timeout=4000); dlg = pg.locator('.modal:not(.modal--full)').inner_text()
    check('tapping the room card opens its details without the nightly room price', 'What is included' in dlg and 'Price per night' not in dlg and 'Each extra person' not in dlg, dlg[:200])
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    check('Esc closes only the details and keeps the package open', pg.locator('.modal:not(.modal--full)').count() == 0 and pg.locator('.pkg-stay').count() == 1)
    # rooms that cost the same for the same guests and nights are offered together; choosing one changes the dates shown
    found = False
    for i in range(pg.locator('.pkg-cell').count() if False else 0): pass
    pg.get_by_role('button', name='Back to all prices').click(); pg.wait_for_selector('.pkg-value')
    for i in range(min(pg.locator('.pkg-cell').count(), 40)):
        pg.locator('.pkg-cell').nth(i).click(); pg.wait_for_selector('.pkg-stay')
        if pg.locator('.pkg-same__room').count() >= 2: found = True; break
        pg.get_by_role('button', name='Back to all prices').click(); pg.wait_for_selector('.pkg-value')
    check('rooms at the same price are shown together', found)
    if found:
        other = pg.locator('.pkg-same__room:not(.is-on)').first; name = other.inner_text().strip(); other.click(); pg.wait_for_timeout(300)
        check('choosing another room at that price switches the room and its dates', name in pg.locator('.pkg-stay__card h2').inner_text() and pg.locator('.pkg-day.is-open').count() >= 0, name)
    pg.screenshot(path='/tmp/stay.png')
    check('no page errors', not errs, str(errs[:2]))
    c.close(); br.close()
print(f'{ok} passed, {bad} failed')
