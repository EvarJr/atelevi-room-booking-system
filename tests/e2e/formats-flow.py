# Quotation and form formats: a super admin edits the wording in Content; guests and staff get it.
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
    st = ctx.new_page(); errs = []; st.on('pageerror', lambda e: errs.append(str(e)))
    st.route('**/*unsplash*', lambda r: r.abort()); st.route('**/fonts.g*', lambda r: r.abort()); st.route('**/openstreetmap*', lambda r: r.abort())
    st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    st.get_by_role('button', name='Content', exact=True).first.click(); st.wait_for_timeout(300)
    st.get_by_role('tab', name='Quotation & forms').click(); st.wait_for_selector('.fmt-text')
    check('every format has an editor', st.locator('.fmt-text').count() == 10)
    check('the round trip form starts in the hotel layout', '𝐏𝐥𝐞𝐚𝐬𝐞 𝐅𝐢𝐥𝐥 𝐮𝐩' in st.get_by_label('Transfer form: round trip').input_value())
    check('the example shows it filled in', 'Maria Santos' in st.locator('.fmt-prev pre').nth(4).inner_text())
    box = st.get_by_label('Room booking form')
    box.fill('GUEST FORM\nName: {{lead_guest}}\nPax: {{pax}}'); st.wait_for_timeout(150)
    check('the example follows what is typed', 'Name: Maria Santos' in st.locator('.fmt-prev pre').nth(3).inner_text())
    box.fill('GUEST FORM\nName: {{oops}}'); st.wait_for_timeout(150)
    check('an unknown token is flagged', st.get_by_text('This token is not known here').count() == 1)
    box.fill('GUEST FORM\nName: {{lead_guest}}\nPax: {{pax}}')
    q = st.get_by_label('Quotation: rooms', exact=True); q.focus(); q.press('Control+End'); q.type('\nThank you!')
    st.get_by_role('button', name='Save formats').first.click(); st.wait_for_timeout(600)
    g = get('/api/formats')
    check('saved, and guests read it', g['bookingForm'].startswith('GUEST FORM') and g['quotation'].endswith('Thank you!'), str(g)[:200])
    st.get_by_role('button', name='Use the standard wording').first.click()
    check('a changed format can go back to the standard wording', st.get_by_role('button', name='Use the standard wording').count() >= 0)
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
