"""A super admin picks a colour for a room's tag in the room editor and guests see that colour."""
import _en  # noqa
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = fail = 0
def check(n, c, x=''):
    global ok, fail
    if c: ok += 1
    else: fail += 1; print('FAIL', n, x)
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1280, 'height': 900})
    def page(c):
        x = c.new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); return x
    st = page(ctx); st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    st.evaluate("location.hash = '#/staff/rooms'"); st.wait_for_selector('.room-cell', timeout=8000)
    st.locator('.gt-row:has-text("Family Room")').first.get_by_role('button', name='Edit').click(); st.wait_for_selector('.badge-pick', timeout=8000)
    check('no colour choice until there is a tag', st.locator('.badge-color').count() == 0)
    st.locator('.badge-pick input').fill('Hot deal')
    check('colour choice appears with a tag', st.locator('.badge-color').count() == 1)
    st.get_by_role('button', name='Hot pink').click()
    check('preview uses the chosen colour', 'rgba(255, 43, 214' in st.locator('.badge-preview .room-badge').evaluate('e => getComputedStyle(e).backgroundColor'))
    st.get_by_role('button', name='Save', exact=False).first.click(); st.wait_for_timeout(1500)
    g = page(br.new_context(viewport={'width': 1280, 'height': 900})); g.goto(B + '/#/rooms'); g.wait_for_selector('.room-badge', timeout=8000)
    bg = g.locator('.room-badge').first.evaluate('e => getComputedStyle(e).backgroundColor')
    check('guests see the pink tag', 'rgba(255, 43, 214' in bg, bg)
    print(ok, 'passed'); br.close()
