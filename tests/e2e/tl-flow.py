# The guest site opens in Tagalog, can switch to English, remembers the choice, and staff screens stay English.
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
def to_january(pg):
    for _ in range(40):
        if pg.locator('.dp-title:has-text("January 2027"), .dp-title:has-text("Enero 2027")').count(): return
        pg.get_by_role('button', name=['Next month', 'Susunod na buwan'][0] if pg.get_by_role('button', name='Next month').count() else 'Susunod na buwan').click(); pg.wait_for_timeout(80)
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1280, 'height': 900}, permissions=['clipboard-read', 'clipboard-write'])
    ctx.add_init_script("localStorage.setItem('atelevi.noTour', '1')")
    pg = ctx.new_page(); pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/openstreetmap*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel')
    check('opens in Tagalog by default', pg.locator('html').get_attribute('lang') == 'fil' and 'hanapin ang iyong kuwarto' in pg.inner_text('.search-panel').lower(), pg.inner_text('.search-panel')[:80])
    check('the TL button is on', pg.get_by_role('button', name='Tagalog').get_attribute('aria-pressed') == 'true')
    check('the menu is in Tagalog', 'Mga Kuwarto' in pg.inner_text('.desktop-nav'))
    check('highlights are translated', '7 minutong lakad' in pg.inner_text('.highlights'))
    # English
    pg.get_by_role('button', name='English').click(); pg.wait_for_timeout(300)
    check('English switch works', 'find your room' in pg.inner_text('.search-panel').lower() and pg.locator('html').get_attribute('lang') == 'en')
    pg.reload(); pg.wait_for_selector('.search-panel')
    check('the choice is remembered after a reload', 'find your room' in pg.inner_text('.search-panel').lower())
    pg.get_by_role('button', name='Tagalog').click(); pg.wait_for_timeout(300)
    check('and back to Tagalog', 'hanapin ang iyong kuwarto' in pg.inner_text('.search-panel').lower())
    # a full search in Tagalog
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(500)
    check('calendar title is in Tagalog', pg.locator('.dp-title').first.inner_text().split()[0] in ('Enero','Pebrero','Marso','Abril','Mayo','Hunyo','Hulyo','Agosto','Setyembre','Oktubre','Nobyembre','Disyembre'), pg.locator('.dp-title').first.inner_text())
    for _ in range(40):
        if pg.locator('.dp-title:has-text("Enero 2027")').count(): break
        pg.get_by_role('button', name='Susunod na buwan').click(); pg.wait_for_timeout(80)
    pg.locator('.calendar-grid button[aria-label^="2027-01-13"]').first.click(); pg.locator('.calendar-grid button[aria-label^="2027-01-15"]').first.click(); pg.get_by_role('button', name='Gamitin ang mga petsa').click(); pg.wait_for_timeout(300)
    check('dates show in Tagalog', 'Miy, Ene 13' in pg.inner_text('.search-grid') and 'Biy, Ene 15' in pg.inner_text('.search-grid') and '2 gabi' in pg.inner_text('.search-grid').lower(), pg.inner_text('.search-grid')[:160])
    pg.get_by_role('button', name='Maghanap ng kuwarto').click(); pg.wait_for_selector('.room-card'); pg.wait_for_timeout(400)
    rt = pg.inner_text('.results-head')
    check('results heading in Tagalog', 'Piliin ang iyong tuluyan sa isla' in rt and '2 gabi' in rt, rt)
    pg.locator('.room-card', has_text='Twin Room').first.get_by_role('button', name='Piliin ang kuwarto').click(); pg.wait_for_timeout(400)
    check('selection tray in Tagalog', 'ang iyong napili' in pg.inner_text('.selection-tray').lower())
    pg.get_by_role('button', name='Suriin at ipadala').first.click(); pg.wait_for_selector('.booking-form'); pg.wait_for_timeout(300)
    rv = pg.inner_text('.review-page')
    check('review page in Tagalog', 'Handa na ba ang lahat?' in rv and 'Bilang ng pax' in rv and 'Miy, Ene 13' in rv and '2 matanda' in rv, rv[:300])
    pg.get_by_label('Pangalan ng lead guest').fill('Maria Santos')
    pg.get_by_role('button', name='Ipadala ang inquiry sa Messenger').click(); pg.wait_for_url('**/sent', timeout=8000); pg.wait_for_timeout(500)
    sent = pg.inner_text('.sent-page'); msg = pg.inner_text('.message-preview pre')
    check('sent page in Tagalog', 'handa na ang inquiry' in sent.lower())
    check('message is in Tagalog with the details', 'Magandang araw po' in msg and 'Ene 13 hanggang 15, 2027 (2 gabi)' in msg and 'Lead guest: Maria Santos' in msg and 'Kabuuan:' in msg and 'Twin Room: 2 matanda' in msg, msg)
    pg.get_by_role('button', name='English').click(); pg.wait_for_timeout(400)
    msg_en = pg.inner_text('.message-preview pre')
    check('the same message in English after switching', "Hi! I'd like to inquire" in msg_en and 'Jan 13 to 15, 2027 (2 nights)' in msg_en, msg_en)
    pg.get_by_role('button', name='Tagalog').click()
    # explore + privacy pages
    pg.goto(B + '/#/explore'); pg.wait_for_selector('.explore'); pg.wait_for_timeout(300)
    ex = pg.inner_text('.explore')
    check('explore page default text is translated', 'Ang aming kuwento' in ex and 'Aircon' in ex, ex[:200])
    pg.goto(B + '/#/privacy'); pg.wait_for_selector('.doc-page'); check('privacy page is in Tagalog', 'Patakaran sa privacy' in pg.inner_text('.doc-page'))
    # a phone: the switch fits in the header
    pg.set_viewport_size({'width': 360, 'height': 800}); pg.goto(B + '/#/'); pg.wait_for_selector('.site-header'); pg.wait_for_timeout(300)
    box = pg.locator('.lang-switch').first.bounding_box(); menu = pg.locator('.menu-button').bounding_box()
    check('the switch is visible on a phone, inside the screen and clear of the menu button', box and menu and box['x'] >= 0 and box['x'] + box['width'] <= menu['x'] + 1 and not pg.evaluate('document.documentElement.scrollWidth>document.documentElement.clientWidth'), f'{box} {menu}')
    pg.screenshot(path='/tmp/tl360.png')
    # staff stay in English
    st = ctx.new_page(); st.route('**/*unsplash*', lambda r: r.abort()); st.route('**/fonts.g*', lambda r: r.abort())
    st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    check('staff area stays English although the guest site is Tagalog', 'Inquiries' in st.inner_text('body') and 'Mga Kuwarto' not in st.inner_text('body'))
    check('no page errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
