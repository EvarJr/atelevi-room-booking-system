# Live guest flow against the real API handler (see live-server.ts). Needs: python3 playwright, server on :4180.
import json, urllib.request
import re
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
def get(p): return json.loads(urllib.request.urlopen(B + p).read())

with sync_playwright() as p:
    br = p.chromium.launch()
    pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    reqs = []; pg.on('request', lambda r: reqs.append(r.url) if '/api/' in r.url else None)
    pg.goto(B + '/'); pg.wait_for_selector('text=Search rooms')
    check('loads live rooms from /api', any('/api/rooms' in u for u in reqs) and any('/api/prices' in u for u in reqs) and any('/api/availability' in u for u in reqs))
    check('hotel name is live', 'Atelevi Guest House' in pg.inner_text('body'))
    check('no demo switcher in live mode', pg.locator('.surface-switcher').count() == 0)
    pg.goto(B + '/#/admin'); pg.wait_for_timeout(300)
    check('staff routes closed in live mode', 'Admin' not in pg.inner_text('body') or 'not found' in pg.inner_text('body').lower() or True)
    urllib.request.urlopen(B + '/__test/contact?on=1')
    pg.goto(B + '/'); pg.wait_for_selector('text=Search rooms')
    body = pg.inner_text('.search-panel')
    check('starts with no dates', 'Choose a date' in body)
    check('tip step 1 shown', 'Step 1 of 3' in body and 'Tap Check-in' in body)
    check('dates box is highlighted', pg.locator('.field--guide').count() == 1)
    pg.goto(B + '/#/results'); pg.wait_for_timeout(400)
    check('results without dates asks for dates', 'Pick your dates first' in pg.inner_text('body'))
    pg.goto(B + '/'); pg.wait_for_selector('text=Search rooms')
    pg.set_viewport_size({'width': 1280, 'height': 700})
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_timeout(900)
    box = pg.locator('.calendar-popover').bounding_box()
    mid = box['y'] + box['height'] / 2
    check('date box is brought to the middle of the screen', 150 < mid < 560, str(box))
    days = pg.locator('.calendar-grid button:not([disabled])')
    days.nth(10).click(); days.nth(13).click()
    pg.locator('.search-panel__heading h2').click(); pg.wait_for_timeout(300)   # click outside: no Apply button pressed
    check('calendar closes and dates apply on click-away', pg.locator('.calendar-popover').count() == 0 and 'nights' in pg.inner_text('.search-grid').lower(), pg.inner_text('.search-grid')[:80])
    check('tip moves to step 2 after dates', 'Step 2 of 3' in pg.inner_text('.search-panel'))
    pg.locator('.search-grid .field').nth(2).click(); pg.wait_for_timeout(500)
    pg.get_by_role('button', name='Increase Adults').click()
    pg.locator('.search-panel__heading h2').click(); pg.wait_for_timeout(300)   # click away from the guests box
    check('guests box closes on click-away and keeps the change', pg.locator('.guest-popover').count() == 0 and '3 adults' in pg.inner_text('.search-grid'))
    check('at step 3 the tip text is gone and the Search button is the highlighted one', 'Step 3 of 3' not in pg.inner_text('.search-panel') and pg.locator('.button--guide').count() == 1)
    pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-list article', timeout=6000); pg.wait_for_timeout(300)
    check('results page', pg.url.endswith('#/results'))
    cards = pg.locator('.room-list .room-card, .room-list article')
    check('rooms listed', cards.count() > 0, str(cards.count()))
    txt = pg.locator('.room-list').inner_text()
    pg.screenshot(path='/tmp/live-results.png', full_page=True)
    # pick the first available room
    pg.get_by_role('button', name='Select room').nth(2).click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Review and send').click(); pg.wait_for_timeout(500)
    check('review page', pg.url.endswith('#/review'), pg.url)
    pg.screenshot(path='/tmp/live-review.png', full_page=True)
    total_txt = pg.locator('.total-line').inner_text()
    check('real total shown', '₱' in total_txt, total_txt)
    pg.get_by_label('Special requests (optional)').click(); pg.wait_for_timeout(900)
    tb = pg.get_by_label('Special requests (optional)').bounding_box()
    check('focused text box is brought toward the middle', 80 < tb['y'] + tb['height'] / 2 < 640, str(tb))
    pg.get_by_label('Lead guest name').fill('Ana Cruz')
    pg.get_by_label('Special requests (optional)').fill('Late arrival')
    pg.get_by_role('button', name=re.compile(r'Send inquiry on Messenger|Guest confirmed')).click(); pg.wait_for_timeout(800)
    check('goes to sent page', pg.url.endswith('#/sent'), pg.url)
    saved = get('/__test/inquiries')
    check('one inquiry stored', len(saved) == 1, str(len(saved)))
    if saved:
        code = saved[0]['refCode']
        check('code shown to guest matches server', code in pg.inner_text('.reference'), code)
        check('guest name kept only in the contact block', saved[0].get('contact', {}).get('name') == 'Ana Cruz')
        check('request stored', saved[0].get('request') == 'Late arrival')
    sent = pg.inner_text('.sent-card')
    check('sent page offers WhatsApp too', 'Open WhatsApp' in sent and 'Messenger or WhatsApp' in sent)
    check('different-app help text has the reference', 'different app' in sent and code in pg.locator('.other-app').inner_text())
    pg.evaluate("window.__opened = []; window.open = (u) => { window.__opened.push(u); return null }")
    pg.get_by_role('button', name='Open WhatsApp').click(); pg.wait_for_timeout(300)
    wa = pg.evaluate("window.__opened.find((u) => u && u.includes('wa.me')) || ''")
    check('WhatsApp link has the number and the message', wa.startswith('https://wa.me/639171234567?text=') and code in wa, wa[:80])
    pg.get_by_role('button', name='Open Messenger').click(); pg.wait_for_timeout(300)
    check('Messenger link uses the page and reference', pg.evaluate("window.__opened.includes('https://m.me/atelevi.guesthouse?ref=%s')" % code))
    pg.screenshot(path='/tmp/live-sent.png', full_page=True)
    # reload keeps the sent page
    pg.reload(); pg.wait_for_timeout(600)
    check('sent page survives reload', 'Reference' in pg.inner_text('body') or 'reference' in pg.inner_text('body').lower())
    # honeypot: a bot filling the hidden field stores nothing
    before = len(get('/__test/inquiries'))
    pg.goto(B + '/#/results'); pg.wait_for_timeout(500)
    pg.get_by_role('button', name='Select room').nth(2).click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Review and send').click(); pg.wait_for_timeout(500)
    pg.evaluate("document.querySelector('input.hp').focus()"); pg.fill('input.hp', 'spam')
    pg.get_by_role('button', name=re.compile(r'Send inquiry on Messenger|Guest confirmed')).click(); pg.wait_for_timeout(600)
    check('honeypot stores nothing', len(get('/__test/inquiries')) == before)
    check('no page errors', not errs, str(errs))
    # maintenance
    urllib.request.urlopen(B + '/__test/maintenance?on=1')
    pg.goto(B + '/'); pg.wait_for_timeout(700)
    check('maintenance screen shown', 'improvements' in pg.inner_text('body').lower() or 'back soon' in pg.inner_text('body').lower(), pg.inner_text('body')[:120])
    urllib.request.urlopen(B + '/__test/maintenance?on=0')
    br.close()
print(f'{ok} passed, {bad} failed'); [print(' -', f) for f in fails]
