"""Best fit pairings can use the same room setup several times when identical rooms are free (three Standard Singles)."""
import _en  # noqa
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = fail = 0
def check(n, c, x=''):
    global ok, fail
    if c: ok += 1
    else: fail += 1; print('FAIL', n, x)
with sync_playwright() as p:
    br = p.chromium.launch(); sctx = br.new_context(viewport={'width': 1280, 'height': 900}); errs = []
    def page(c):
        x = c.new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); x.on('pageerror', lambda e: errs.append(str(e))); return x
    st = page(sctx); st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    status = st.evaluate("async () => (await fetch('/api/admin/rooms/single/units', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-atelevi': '1' }, body: JSON.stringify({ units: ['twin', 'access'] }) })).status")
    check('three identical Standard Singles saved', status == 200, str(status))
    g = page(br.new_context(viewport={'width': 1280, 'height': 900}))
    g.goto(B + '/#/'); g.wait_for_selector('.search-panel')
    def to_jan():
        for _ in range(40):
            if g.locator('.dp-title').first.inner_text() == 'January 2027': return
            g.get_by_role('button', name='Next month').click(); g.wait_for_timeout(80)
    g.get_by_role('button', name='Check-in').click(); g.wait_for_selector('.calendar-popover'); g.wait_for_timeout(400); to_jan()
    for d in ('2027-01-13', '2027-01-15'): g.locator(f'.calendar-grid button[aria-label^="{d}"]').first.click()
    g.get_by_role('button', name='Apply dates').click(); g.wait_for_timeout(300)
    g.locator('[data-tour="guests"]').click()
    for _ in range(1): g.get_by_role('button', name='Increase Adults').click()
    for _ in range(2): g.get_by_role('button', name='Increase Rooms').click()
    g.locator('.search-panel__heading h2').click(); g.wait_for_timeout(300)
    g.get_by_role('button', name='Search rooms').click(); g.wait_for_selector('.package-combo', timeout=8000); g.wait_for_timeout(500)
    sets = [[s.strip() for s in c.locator('.package-combo__room strong').all_inner_texts()] for c in g.locator('.package-combo').all()]
    check('a pairing of three of the same room is suggested', any(len(s) == 3 and len(set(s)) == 1 for s in sets), str(sets))
    check('pairings with different rooms are still suggested', any(len(set(s)) > 1 for s in sets), str(sets))
    # the package page does the same: a package that only includes the Standard Single still suggests three of them for three guests
    st.evaluate("""async () => { const r = await (await fetch('/api/admin/bundles')).json(); const bundles = r.bundles.map((b) => ({ ...b, items: b.items.map((i) => i.type === 'room' ? { ...i, roomIds: ['single'] } : i) }));
      await fetch('/api/admin/bundles', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-atelevi': '1' }, body: JSON.stringify({ bundles }) }) }""")
    pk = page(br.new_context(viewport={'width': 1280, 'height': 900}))
    pk.goto(B + '/#/packages'); pk.evaluate("sessionStorage.setItem('atelevi-search-v1', JSON.stringify({checkIn:'2027-01-13',checkOut:'2027-01-15',adults:3,kids:[],rooms:1}))")
    pk.reload(); pk.wait_for_selector('.offers-grid'); pk.get_by_role('button', name='Customize your date and pax for this package').first.click(); pk.wait_for_selector('.package-page', timeout=8000); pk.wait_for_timeout(1500)
    psets = [[s.strip() for s in c.locator('.package-combo__room strong').all_inner_texts()] for c in pk.locator('.package-combo').all()]
    check('the package page suggests the same room more than once', any(len(s) >= 2 and len(set(s)) == 1 for s in psets), str(psets))
    pk.locator('.package-combo').first.get_by_role('button', name='Select these rooms').click(); pk.wait_for_timeout(400)
    check('choosing it selects every one of those rooms', pk.locator('.package-combo.room-card--selected').count() == 1 and 'Selected' in pk.locator('.package-combo').first.inner_text())
    # a group the package rooms cannot hold even together: a plain red note, and a way to see every room
    p2 = page(br.new_context(viewport={'width': 1280, 'height': 900}))
    p2.goto(B + '/#/packages'); p2.evaluate("sessionStorage.setItem('atelevi-search-v1', JSON.stringify({checkIn:'2027-01-13',checkOut:'2027-01-15',adults:6,kids:[],rooms:1}))")
    p2.reload(); p2.wait_for_selector('.offers-grid'); p2.get_by_role('button', name='Customize your date and pax for this package').first.click(); p2.wait_for_selector('.package-page', timeout=8000); p2.wait_for_timeout(1500)
    check('a group the package cannot hold gets a red note', p2.locator('.package-page .capacity-alert').is_visible() and 'cannot hold' in p2.locator('.package-page .capacity-alert').inner_text())
    check('the room card no longer points to suggestions that are not there', 'see the suggested rooms above' not in p2.locator('.package-page').inner_text())
    p2.get_by_role('button', name='See all rooms for these dates').click(); p2.wait_for_timeout(2500)
    p2.wait_for_selector('.results-page', timeout=8000)
    check('the button shows every room for the dates', p2.evaluate('location.hash') == '#/results')
    check('no script errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {fail} failed')
