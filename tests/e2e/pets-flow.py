"""A super admin writes the pet policy and ticks the rooms that take pets; guests see the policy and a tag only on those rooms."""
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
    st.get_by_role('tab', name='Pets', exact=False).click(); st.wait_for_selector('[data-testid="pet-rooms"]')
    n = st.locator('[data-testid="pet-rooms"] input').count()
    check('every room is listed to tick', n >= 2, str(n))
    check('nothing is ticked at first', st.locator('[data-testid="pet-rooms"] input:checked').count() == 0)
    st.locator('input[aria-label="Pet rule 1"]').fill('Only small dogs and cats, please.')
    st.locator('[data-testid="pet-rooms"] label').first.click()
    name = st.locator('[data-testid="pet-rooms"] label').first.locator('strong').inner_text().replace(' (hidden)', '')
    st.get_by_role('button', name='Save pet policy').click(); st.wait_for_timeout(1500)
    g = page(br.new_context(viewport={'width': 1280, 'height': 900})); g.goto(B + '/#/rooms'); g.wait_for_selector('.room-tile', timeout=8000)
    check('the ticked room shows the Pets welcome tag, and only that one', g.locator('.pet-chip').count() == 1, str(g.locator('.pet-chip').count()))
    g.locator('.room-tile:has(.pet-chip) .room-tile__open').first.click(); g.wait_for_selector('.pet-policy', timeout=8000)
    check('its details show the policy the admin wrote', 'Only small dogs and cats, please.' in g.locator('.pet-policy').inner_text() and 'Pet policy' in g.locator('.pet-policy').inner_text(), g.locator('.pet-policy').inner_text()[:120])
    st.reload(); st.get_by_role('tab', name='Pets', exact=False).wait_for(timeout=8000); st.get_by_role('tab', name='Pets', exact=False).click(); st.wait_for_selector('[data-testid="pet-rooms"]')
    check('the tick and the text are still there after reload', st.locator('[data-testid="pet-rooms"] input:checked').count() == 1 and st.locator('input[aria-label="Pet rule 1"]').input_value() == 'Only small dogs and cats, please.')
    st.get_by_role('button', name='Untick all').click(); st.get_by_role('button', name='Save pet policy').click(); st.wait_for_timeout(1500)
    g.goto(B + '/#/rooms'); g.reload(); g.wait_for_selector('.room-tile', timeout=8000)
    check('unticking all removes the tag again', g.locator('.pet-chip').count() == 0)
    print(ok, 'passed', fail, 'failed'); br.close()
