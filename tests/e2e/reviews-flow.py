# Reviews: a super admin adds a review under Content, guests see it on the home page with no name, and a hidden one stays hidden.
import json, urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
def get(path): return json.loads(urllib.request.urlopen(B + path).read())
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1280, 'height': 900})
    def page():
        x = ctx.new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); return x
    errs = []; st = page(); st.on('pageerror', lambda e: errs.append(str(e)))
    pg = page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/'); pg.wait_for_selector('.hero'); pg.wait_for_timeout(500)
    check('no reviews section until there is a review', pg.locator('.reviews').count() == 0)
    st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    st.get_by_role('button', name='Content', exact=True).first.click(); st.get_by_role('tab', name='Reviews').click(); st.wait_for_selector('text=Guest reviews')
    check('the editor says guest names are never shown', 'never shown' in st.inner_text('body'))
    st.get_by_role('button', name='Add a review').click(); st.get_by_label('What the guest wrote').first.fill('Lovely rooms and a friendly team.')
    st.get_by_label('Label (optional)').first.fill('Couple, 4 nights'); st.get_by_label('Month (optional)').first.fill('2026-11')
    st.get_by_role('button', name='Add a review').click(); st.get_by_label('What the guest wrote').first.fill('Hidden from guests.')
    st.locator('.rev-block').first.locator('.switch').first.click()
    st.get_by_role('button', name='Save reviews').click(); st.wait_for_timeout(1000)
    got = get('/api/reviews')['reviews']
    check('only the visible review is public', [r['text'] for r in got] == ['Lovely rooms and a friendly team.'], str(got))
    pg.goto(B + '/'); pg.wait_for_selector('.reviews', timeout=6000)
    t = pg.inner_text('.reviews')
    check('guests see the words, label and month', 'Lovely rooms' in t and 'Couple, 4 nights' in t and 'November 2026' in t, t)
    check('the hidden review is not shown', 'Hidden from guests' not in t)
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
