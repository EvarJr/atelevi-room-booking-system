# The optional Room booking form on the review page, and the quotation staff copy to paste in Messenger.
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
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1280, 'height': 900}, permissions=['clipboard-read', 'clipboard-write'])
    pg = ctx.new_page(); pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/openstreetmap*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500); to_january(pg)
    pg.locator('.calendar-grid button[aria-label^="2027-01-13"]').first.click(); pg.locator('.calendar-grid button[aria-label^="2027-01-15"]').first.click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card'); pg.wait_for_timeout(400)
    pg.locator('.room-card', has_text='Twin Room').first.get_by_role('button', name='Select room').click(); pg.wait_for_timeout(400)
    pg.get_by_role('button', name='Review and send').first.click(); pg.wait_for_selector('.booking-form'); pg.wait_for_timeout(300)
    bf = pg.inner_text('.booking-form')
    check('the form shows its title and says it is optional', 'Room booking form' in bf and 'Optional' in bf)
    check('pax, rooms and dates are filled in for the guest', all(x in bf for x in ('No. of pax', 'No. of rooms', 'Arrival date', 'Return date', 'Wed, Jan 13', 'Fri, Jan 15')), bf)
    pg.get_by_label('Lead guest name').fill('Maria Santos'); pg.get_by_label('CP# (mobile number)').fill('0917 123 4567'); pg.get_by_label('Email').fill('maria@')
    check('a bad email is flagged', pg.get_by_text('Check the email address.').count() == 1)
    pg.get_by_label('CP# (mobile number)').fill('call me'); check('a bad phone is flagged', pg.get_by_text('Use numbers only').count() == 1)
    pg.get_by_label('CP# (mobile number)').fill('0917 123 4567'); pg.get_by_label('Email').fill('Maria@Example.com')
    check('the first-name box is gone (the form replaces it)', pg.get_by_label('First name (optional)').count() == 0)
    pg.get_by_role('button', name=re.compile(r'Send inquiry on Messenger|Guest confirmed')).click(); pg.wait_for_url('**/sent', timeout=8000); pg.wait_for_timeout(500)
    stored = json.loads(urllib.request.urlopen(B + '/__test/inquiries').read())[-1]
    check('the server kept the form, tidied', stored.get('contact') == {'name': 'Maria Santos', 'phone': '0917 123 4567', 'email': 'maria@example.com'}, str(stored.get('contact')))
    check('the guest message includes the form details', 'Lead guest: Maria Santos' in pg.inner_text('body') and 'CP#: 0917 123 4567' in pg.inner_text('body'))
    # the form is cleared after sending
    pg.goto(B + '/#/review'); pg.wait_for_timeout(500)
    # a second guest who leaves the form empty
    pg2 = ctx.new_page(); pg2.route('**/*unsplash*', lambda r: r.abort()); pg2.route('**/fonts.g*', lambda r: r.abort())
    ref = stored['refCode']
    # --- staff
    st = ctx.new_page(); st.route('**/*unsplash*', lambda r: r.abort()); st.route('**/fonts.g*', lambda r: r.abort()); st.route('**/openstreetmap*', lambda r: r.abort())
    st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    st.get_by_role('button', name='Inquiries').first.click(); st.wait_for_selector(f'text={ref}', timeout=8000); st.get_by_text(ref).first.click(); st.wait_for_selector('.quotation', timeout=8000)
    gf = st.inner_text('.guest-form')
    check('staff see the guest details', 'Maria Santos' in gf and '0917 123 4567' in gf and 'maria@example.com' in gf, gf)
    qt = st.locator('.quotation textarea').input_value()
    check('quotation is the short style: rate x nights for pax', re.match(r'^[\d,]+ x 2 nights for \d+ pax', qt) is not None, qt[:80])
    check('quotation has the total and the 50% down payment', re.search(r'\n([\d,]+) Total\n\nDp ([\d,]+) \(50%\)', qt) is not None, qt)
    m = re.search(r'\n([\d,]+) Total\n\nDp ([\d,]+) \(50%\)', qt); check('the down payment is half the total', m is not None and round(int(m.group(1).replace(',', '')) / 2) == int(m.group(2).replace(',', '')), qt)
    check('quotation ends with the prefilled booking form', 'ROOM BOOKING FORM' in qt and 'LEAD GUEST NAME: Maria Santos' in qt and 'CP#: 0917 123 4567' in qt and 'EMAIL: maria@example.com' in qt and 'NO OF ROOMS: 1' in qt and 'ARRIVAL DATE: Jan 13, 2027' in qt, qt[-420:])
    st.get_by_role('button', name='Copy quotation').click(); st.wait_for_timeout(400)
    clip = st.evaluate('navigator.clipboard.readText()')
    check('Copy puts the quotation on the clipboard', clip == qt and 'Total' in clip)
    st.get_by_label('Include the booking form').uncheck(); st.wait_for_timeout(200)
    check('the form can be left out', 'ROOM BOOKING FORM' not in st.locator('.quotation textarea').input_value())
    st.get_by_label('Include the booking form').check()
    st.locator('.quotation textarea').fill(qt + '\nSee you soon!'); st.get_by_role('button', name='Copy quotation').click(); st.wait_for_timeout(300)
    check('staff can edit the text before copying', st.evaluate('navigator.clipboard.readText()').endswith('See you soon!'))
    st.get_by_role('button', name='Copy booking form only').click(); st.wait_for_timeout(300)
    form = st.evaluate('navigator.clipboard.readText()')
    check('the booking form can be copied on its own, in the hotel layout', form.splitlines()[0] == 'ROOM BOOKING FORM' and 'NO OF PAX: 2' in form and 'RETURN DATE: Jan 15, 2027' in form, form)
    check('no page errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
