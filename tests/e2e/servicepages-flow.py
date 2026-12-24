# Transfers and activities are two pages with their own tabs; the old address leads to one of them.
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
    br = p.chromium.launch(); sctx = br.new_context(viewport={'width': 1280, 'height': 900})
    def page(c):
        x = c.new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); return x
    errs = []; st = page(sctx); st.on('pageerror', lambda e: errs.append(str(e)))
    st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    put = lambda path, body: st.evaluate("async ([p, b]) => (await fetch(p, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-atelevi': '1' }, body: JSON.stringify(b) })).status", [path, body])
    check('services saved', put('/api/admin/services', SERVICES) == 200)
    g = page(br.new_context(viewport={'width': 1280, 'height': 900})); g.on('pageerror', lambda e: errs.append(str(e)))
    g.goto(B + '/#/transfers'); g.wait_for_selector('.offer-card--service')
    names = lambda: [g.locator('.offer-card--service h2').nth(i).inner_text() for i in range(g.locator('.offer-card--service').count())]
    check('the transfers page lists only transfers', names() == ['Transfer'], str(names()))
    check('the transfers menu shows both pages', 'Transfers' in g.locator('.desktop-nav').inner_text() and 'Activities' in g.locator('.desktop-nav').inner_text())
    g.locator('.desktop-nav').get_by_role('button', name='Activities').click(); g.wait_for_selector('.offer-card--service'); g.wait_for_timeout(300)
    check('the activities page lists only activities', names() == ['Tours'] and g.evaluate('location.hash') == '#/activities', str(names()))
    g.goto(B + '/#/services'); g.wait_for_timeout(700)
    check('the old services address leads to a page with something on it', g.evaluate('location.hash') in ('#/transfers', '#/activities'))
    g.goto(B + '/#/transfers'); g.wait_for_selector('.offer-card--service'); g.get_by_role('button', name='Request services', exact=True).click(); g.wait_for_selector('.review-page'); g.get_by_role('button', name='Back to services').click(); g.wait_for_timeout(400)
    check('Back to services returns to the page the guest came from', g.evaluate('location.hash') == '#/transfers', g.evaluate('location.hash'))
    put('/api/admin/services', {'services': [SERVICES['services'][1]]})
    g.goto(B + '/#/transfers'); g.reload(); g.wait_for_timeout(900)
    check('with no transfers, the transfers page sends the guest to the activities page', g.evaluate('location.hash') == '#/activities', g.evaluate('location.hash'))
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
