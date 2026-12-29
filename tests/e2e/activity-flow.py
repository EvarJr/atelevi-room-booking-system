# Guest activity: searched dates, rooms looked at, pages reached; admin searches labelled; Do Not Track respected.
import json
from datetime import date, timedelta
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
a = (date.today() + timedelta(days=40)).isoformat(); b = (date.today() + timedelta(days=42)).isoformat()
seed = {'checkIn': a, 'checkOut': b, 'adults': 2, 'kids': [], 'rooms': 1, 'selected': []}
def guest_ctx(br, dnt=False):
    ctx = br.new_context(viewport={'width': 1100, 'height': 900})
    if dnt: ctx.add_init_script("Object.defineProperty(navigator, 'doNotTrack', { get: () => '1' })")
    pg = ctx.new_page(); pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/openstreetmap*', lambda r: r.abort())
    return ctx, pg
def results(pg):
    pg.goto(B + '/'); pg.evaluate("s => sessionStorage.setItem('atelevi-search-v1', JSON.stringify(s))", seed); pg.goto(B + '/#/results'); pg.reload(); pg.wait_for_timeout(1500)
with sync_playwright() as p:
    br = p.chromium.launch()
    # a guest who searches and looks at a room, then leaves
    ctx, pg = guest_ctx(br); posts = []
    pg.on('request', lambda r: posts.append(r.post_data) if r.url.endswith('/api/activity') or '/api/activity?' in r.url else None)
    results(pg)
    pg.locator('[aria-label^="See details of"]').first.click(); pg.wait_for_timeout(600)
    pg.goto(B + '/#/explore'); pg.wait_for_timeout(500)
    pg.evaluate("window.dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(800)
    body = ' '.join(x for x in posts if x)
    check('a search was reported', '"kind":"search"' in body and a in body, body[:200])
    check('a room look was reported', '"kind":"room_view"' in body)
    check('pages were reported', '"page":"explore"' in body, body[:600])
    check('no personal fields', not any(k in body.lower() for k in ('name', 'phone', 'email', 'message')))
    ctx.close()
    # Do Not Track: nothing is sent
    ctx, pg = guest_ctx(br, dnt=True); posts2 = []
    pg.on('request', lambda r: posts2.append(1) if '/api/activity' in r.url else None)
    results(pg); pg.evaluate("window.dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(800)
    check('Do Not Track sends nothing', not posts2)
    ctx.close()
    # staff: the report, then an admin search shows with its label
    ctx = br.new_context(viewport={'width': 1280, 'height': 900}); pg = ctx.new_page()
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/openstreetmap*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    results(pg); pg.evaluate("window.dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(800)
    pg.goto(B + '/#/staff/reports'); pg.reload(); pg.get_by_role('tab', name='Guest activity').click()
    pg.wait_for_selector('text=How far guests went', timeout=8000)
    check('guest counted', pg.locator('.stat-card', has_text='Visitors').inner_text().split('\n')[1].strip() == '1', pg.locator('.stat-card').first.inner_text())
    check('searched dates listed', pg.locator('text=Dates guests searched').count() == 1)
    check('rooms card', pg.locator('text=Rooms: looked at and chosen').count() == 1)
    pg.locator('.table-row--button').first.click()
    check('journey opens', pg.locator('.journey').count() == 1 and 'Explore' in pg.locator('.journey').inner_text())
    pg.get_by_label('Whose activity').select_option('only'); pg.wait_for_timeout(1500)
    pg.wait_for_selector('.tag--staff', timeout=8000)
    check('admin search is labelled', pg.locator('.tag--staff').count() >= 1)
    pg.get_by_label('Period').select_option('0'); pg.wait_for_timeout(1200)
    check('Today is a period and shows this morning\'s visitors', 'Today' in pg.get_by_label('Period').evaluate("e => e.selectedOptions[0].textContent") and pg.locator('text=How far guests went').count() >= 1)
    check('no page errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
