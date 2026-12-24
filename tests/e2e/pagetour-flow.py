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

    # ---- from the first choice card
    c, pg = guest(); pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel'); pg.wait_for_selector('.tour-card', timeout=5000)
    check('the language card has no Tour this page', btn(pg, 'Tour this page').count() == 0 and btn(pg, 'Proceed').count() == 1, card(pg))
    btn(pg, 'Proceed').click(); wait_text(pg, 'What would you like')
    check('the choice card has Tour this page next to Room, Package and Services', btn(pg, 'Tour this page').count() == 1 and btn(pg, 'Book a room').count() == 1, card(pg))
    btn(pg, 'Tour this page').click()
    check('the tour starts at the dates field and says what it is', wait_text(pg, 'Tour of this page: 1 of') and 'check-in and check-out' in card(pg), card(pg))
    r1 = hole(pg); btn(pg, 'Next').click(); pg.wait_for_timeout(500)
    check('Next moves the bright area to the guests and rooms', 'how many adults, kids and rooms' in card(pg) and hole(pg) != r1, card(pg))
    btn(pg, 'Back').click(); pg.wait_for_timeout(400)
    check('Back returns to the dates', 'check-in and check-out' in card(pg), card(pg))
    for _ in range(40):
        if btn(pg, 'Next').count() == 0: break
        btn(pg, 'Next').click(); pg.wait_for_timeout(250)
    check('the last stop says Back to the guide', btn(pg, 'Back to the guide').count() == 1, card(pg))
    btn(pg, 'Back to the guide').click(); pg.wait_for_timeout(400)
    check('after the tour the guide is back on its choice', wait_text(pg, 'What would you like'), card(pg))
    c.close()

    # ---- from a step of the guide, on the room list, and the guest can try things during it
    c, pg = guest(); pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel'); pg.wait_for_selector('.tour-card', timeout=5000)
    btn(pg, 'Proceed').click(); wait_text(pg, 'What would you like'); btn(pg, 'Book a room').click(); wait_text(pg, 'choose')
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(400); to_january(pg)
    pg.locator('.calendar-grid button[aria-label^="2027-01-13"]').first.click(); pg.locator('.calendar-grid button[aria-label^="2027-01-15"]').first.click(); pg.get_by_role('button', name='Apply dates').click()
    wait_text(pg, 'who is staying'); pg.locator('[data-tour="guests"]').click(); btn(pg, 'Done').click(); pg.wait_for_timeout(300)
    wait_text(pg, 'Search rooms'); pg.locator('.tour-search').click(); pg.wait_for_selector('.room-card', timeout=6000)
    check('on the room list every step has a Tour this page button', wait_text(pg, 'Choose your room') and btn(pg, 'Tour this page').count() == 1, card(pg))
    btn(pg, 'Tour this page').click(); wait_text(pg, 'Tour of this page: 1 of')
    seen = []
    for _ in range(8):
        seen.append(card(pg))
        if btn(pg, 'Next').count() == 0: break
        btn(pg, 'Next').click(); pg.wait_for_timeout(350)
    joined = ' '.join(seen)
    check('the room list tour covers search, filters, rooms and selection', all(w in joined for w in ['dates, guests or rooms', 'Filters', 'The rooms', 'Your selection']), joined[:600])
    c.close()

    # ---- the other pages
    for path, sel, word in [('/packages', '.offers-grid', 'Packages'), ('/transfers', '.svc-grid-modern', 'Airport and jetty transfers'), ('/explore', '.explore', 'Atelevi')]:
        c, pg = guest(); pg.goto(B + '/#' + path); pg.wait_for_selector(sel); pg.wait_for_selector('.tour-card', timeout=5000)
        btn(pg, 'Proceed').click(); wait_text(pg, 'What would you like') or True
        if btn(pg, 'Tour this page').count() == 0: pg.wait_for_timeout(300)
        btn(pg, 'Tour this page').first.click(); check(f'{path}: the tour has stops and a bright area', wait_text(pg, 'Tour of this page: 1 of') and hole(pg) is not None, card(pg))
        c.close()

    # ---- the whole page, sections included
    def walk(pg, path):
        pg.goto(B + '/#/'); pg.wait_for_selector('.tour-card', timeout=6000)
        btn(pg, 'Proceed').click(); wait_text(pg, 'What would you like')
        if path != '/': pg.evaluate("p => { location.hash = '#' + p }", path); pg.wait_for_timeout(1500)
        btn(pg, 'Tour this page').click(); wait_text(pg, 'Tour of this page'); seen = []; lastY = -1; maxY = 0
        for _ in range(40):
            seen.append(card(pg)); maxY = max(maxY, pg.evaluate('window.scrollY'))
            if btn(pg, 'Next').count() == 0: break
            btn(pg, 'Next').click(); pg.wait_for_timeout(350)
        return seen, maxY
    c, pg = guest(); seen, maxY = walk(pg, '/')
    check('the home tour goes down the whole page: many stops, scrolls far, and ends with Back to the guide', len(seen) >= 9 and maxY > 1500 and btn(pg, 'Back to the guide').count() == 1, f'{len(seen)} stops, scrollY {maxY}')
    check('the lower sections are explained (questions, how it works)', any('common questions' in x for x in seen) and any('How booking works' in x for x in seen), ' | '.join(x.split(chr(10))[1][:40] for x in seen))
    c.close(); c, pg = guest(); seen, maxY = walk(pg, '/explore')
    check('the Explore tour covers its sections', len(seen) >= 4 and btn(pg, 'Back to the guide').count() == 1, f'{len(seen)} stops')
    c.close()

    # ---- a phone
    c, pg = guest(390, 780); pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel'); pg.wait_for_selector('.tour-card', timeout=5000)
    btn(pg, 'Proceed').click(); wait_text(pg, 'What would you like'); btn(pg, 'Tour this page').click()
    ok_phone = wait_text(pg, 'Tour of this page: 1 of')
    for _ in range(8):
        if btn(pg, 'Next').count() == 0: break
        btn(pg, 'Next').click(); pg.wait_for_timeout(300)
    check('phone: the tour runs to the end (the menu is hidden there and is skipped)', ok_phone and btn(pg, 'Back to the guide').count() == 1 and 'The menu' not in card(pg), card(pg))
    c.close()

    # ---- Tagalog
    c, pg = guest(); pg.add_init_script("localStorage.setItem('atelevi-lang-v1', '\"tl\"')"); pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel'); pg.wait_for_selector('.tour-card', timeout=5000)
    btn(pg, 'Magpatuloy').click(); wait_text(pg, 'Ano ang gusto'); btn(pg, 'Libutin ang pahinang ito').click()
    check('Tagalog: the tour is translated', wait_text(pg, 'Libot sa pahinang ito') and 'Dito mo pipiliin' in card(pg), card(pg)); c.close()

    check('no page errors', not errs, str(errs[:3]))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
