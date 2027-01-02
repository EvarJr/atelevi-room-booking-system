"""Two identical rooms (a listing and one of its units) each show their own price on the review page."""
import _en  # noqa
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = fail = 0
def check(n, c, x=''):
    global ok, fail
    if c: ok += 1
    else: fail += 1; print('FAIL', n, x)
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def page(c):
        x = c.new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); x.on('pageerror', lambda e: errs.append(str(e))); return x
    st = page(br.new_context(viewport={'width': 1280, 'height': 900})); st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000); st.wait_for_timeout(2500)
    status = st.evaluate("async () => (await fetch('/api/admin/rooms/single/units', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-atelevi': '1' }, body: JSON.stringify({ units: ['twin', 'access'] }) })).status")
    check('units saved', status == 200, str(status))
    g = page(br.new_context(viewport={'width': 1280, 'height': 900})); g.goto(B + '/#/')
    g.evaluate("sessionStorage.setItem('atelevi-search-v1', JSON.stringify({checkIn:'2027-01-13',checkOut:'2027-01-15',adults:2,kids:[],rooms:2,selected:['single','twin'],split:{single:{adults:1,extra:0},twin:{adults:1,extra:0}}}))")
    g.goto(B + '/#/review'); g.reload(); g.wait_for_selector('.chosen-room', timeout=8000); g.wait_for_timeout(800)
    prices = g.locator('.chosen-room__price strong').all_inner_texts()
    check('both rooms show a price', len(prices) == 2 and all('₱0' != x.strip() and x.strip() != '' for x in prices), str(prices))
    lines = g.locator('.price-line strong').all_inner_texts()
    check('the breakdown has a price for each room', sum(1 for x in lines if '₱0' == x.strip()) == 0, str(lines))
    check('each room lists its nightly rate', g.locator('.price-line small', has_text='× 2 nights').count() == 2 or g.locator('.price-line small', has_text='2 nights').count() == 2, g.locator('.price-line small').all_inner_texts())
    check('no script errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {fail} failed')
