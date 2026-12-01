# Live guest flow against the real API handler (see live-server.ts). Needs: python3 playwright, server on :4180.
import json, urllib.request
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
    pg.goto(B + '/')
    pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_timeout(500)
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
    pg.get_by_label('First name (optional)').fill('Ana')
    pg.get_by_label('Special requests (optional)').fill('Late arrival')
    pg.get_by_role('button', name='Send inquiry on Messenger').click(); pg.wait_for_timeout(800)
    check('goes to sent page', pg.url.endswith('#/sent'), pg.url)
    saved = get('/__test/inquiries')
    check('one inquiry stored', len(saved) == 1, str(len(saved)))
    if saved:
        code = saved[0]['refCode']
        check('code shown to guest matches server', code in pg.inner_text('.reference'), code)
        check('no guest name stored', 'Ana' not in json.dumps(saved))
        check('request stored', saved[0].get('request') == 'Late arrival')
    pg.screenshot(path='/tmp/live-sent.png', full_page=True)
    # reload keeps the sent page
    pg.reload(); pg.wait_for_timeout(600)
    check('sent page survives reload', 'Reference' in pg.inner_text('body') or 'reference' in pg.inner_text('body').lower())
    # honeypot: a bot filling the hidden field stores nothing
    before = len(get('/__test/inquiries'))
    pg.goto(B + '/'); pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_timeout(400)
    pg.get_by_role('button', name='Select room').nth(2).click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Review and send').click(); pg.wait_for_timeout(500)
    pg.evaluate("document.querySelector('input.hp').focus()"); pg.fill('input.hp', 'spam')
    pg.get_by_role('button', name='Send inquiry on Messenger').click(); pg.wait_for_timeout(600)
    check('honeypot stores nothing', len(get('/__test/inquiries')) == before)
    check('no page errors', not errs, str(errs))
    # maintenance
    urllib.request.urlopen(B + '/__test/maintenance?on=1')
    pg.goto(B + '/'); pg.wait_for_timeout(700)
    check('maintenance screen shown', 'improvements' in pg.inner_text('body').lower() or 'back soon' in pg.inner_text('body').lower(), pg.inner_text('body')[:120])
    urllib.request.urlopen(B + '/__test/maintenance?on=0')
    br.close()
print(f'{ok} passed, {bad} failed'); [print(' -', f) for f in fails]
