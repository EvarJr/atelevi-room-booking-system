# Whole-group prices with caps: a super admin sets how many people each price covers; guests get the price that fits their group.
import json, re, urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
def to_january(pg):
    for _ in range(40):
        if pg.locator('.dp-title:has-text("January 2027")').count(): return
        pg.get_by_role('button', name='Next month').click(); pg.wait_for_timeout(80)
def get(path): return json.loads(urllib.request.urlopen(B + path).read())
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1280, 'height': 900})
    def page():
        x = ctx.new_page(); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); return x
    errs = []
    st = page(); st.on('pageerror', lambda e: errs.append(str(e)))
    st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    st.get_by_role('button', name='Services', exact=True).first.click(); st.wait_for_selector('.svc-body')
    st.get_by_role('button', name='Activity').first.click(); st.wait_for_timeout(300); st.locator('.svc-opt').first.wait_for()
    blocks = st.locator('.svc-block'); act = blocks.nth(blocks.count() - 1)
    act.get_by_label('Name', exact=True).fill('Boat rides'); act.locator('.svc-opt').first.get_by_label('Option name').fill('Private boat')
    act.locator('.switch, [role=switch]').first.click()
    st.get_by_role('button', name='Pricing', exact=True).first.click(); st.get_by_role('tab', name=re.compile('^Transfers')).click(); st.wait_for_selector('text=Transfer and activity prices')
    boat = st.locator('.svc-block', has_text='Boat rides'); boat.locator('.svc-title').first.click(); st.wait_for_timeout(200)
    o = boat.locator('.svc-opt').first
    check('a price for the whole group has no single price box', o.get_by_label('How is it priced?').count() == 1)
    o.get_by_label('How is it priced?').select_option('flat'); st.wait_for_timeout(200)
    check('it asks for caps instead of one price', o.get_by_label('Price in pesos').count() == 0 and o.get_by_label('Covers up to (people)').count() == 1)
    o.get_by_label('Covers up to (people)').first.fill('2'); o.get_by_label('Price for the group (pesos)').first.fill('1500')
    o.get_by_role('button', name='Add a size').click(); st.wait_for_timeout(150)
    o.get_by_label('Covers up to (people)').nth(1).fill('6'); o.get_by_label('Price for the group (pesos)').nth(1).fill('2500')
    check('the first size cannot be deleted while it is the only one, a second can', o.get_by_label(re.compile('^Delete the price for')).count() == 2)
    st.get_by_role('button', name='Save prices').click(); st.wait_for_timeout(1200)
    boats = next(s for s in get('/api/services')['services'] if s['name'] == 'Boat rides')
    check('the caps are saved in order, and the base price is the lowest', boats['options'][0]['caps'] == [{'upTo': 2, 'price': 1500}, {'upTo': 6, 'price': 2500}] and boats['options'][0]['price'] == 1500, str(boats['options'][0]))
    # ---- a group of 2 pays the first cap, and sees both
    pg = page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500); to_january(pg)
    pg.locator('.calendar-grid button[aria-label^="2027-01-13"]').first.click(); pg.locator('.calendar-grid button[aria-label^="2027-01-15"]').first.click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card'); pg.wait_for_timeout(400)
    pg.locator('.room-card', has_text='Twin Room').first.get_by_role('button', name='Select room').click(); pg.wait_for_timeout(400)
    pg.get_by_role('button', name='Review and send').first.click(); pg.wait_for_selector('.extras-panel'); pg.wait_for_timeout(300)
    pg.locator('.bubble__open', has_text='Boat rides').first.click(); pg.wait_for_selector('.svc-sheet')
    sheet = pg.locator('.svc-sheet')
    check('the option lists every size and what this group pays', 'Up to 2 people: ₱1,500' in sheet.inner_text() and 'Up to 6 people: ₱2,500' in sheet.inner_text() and '₱1,500 for up to 2 people' in sheet.inner_text() and 'Your group of' not in sheet.inner_text(), sheet.inner_text()[:600])
    sheet.get_by_label('Private boat').check(); pg.wait_for_timeout(200)
    check('the form shows the cap price', 'Adds ₱1,500' in sheet.inner_text().replace('\n', ' '), sheet.inner_text()[-200:])
    check('no scripts broke', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
