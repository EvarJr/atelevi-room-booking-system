# Super admin content, prices and maintenance in a real browser against the real API handler (see live-server.ts). Server on :4180.
import base64, json, re, struct, urllib.request, zlib
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
def get(p, ctx=None): return json.loads(urllib.request.urlopen(B + p).read())

def png(path):  # a small real PNG, made here so the test needs no files
    raw = b''.join(b'\x00' + b'\x10\x80\xa0' * 64 for _ in range(64))
    def chunk(t, d): c = struct.pack('>I', len(d)) + t + d; return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 64, 64, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))

with sync_playwright() as p:
    br = p.chromium.launch()
    pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/openstreetmap*', lambda r: r.abort())
    # the real site sends a strict Content-Security-Policy (public/_headers); apply it here so the browser test behaves like production
    csp = re.search(r'Content-Security-Policy: (.+)', open('apps/web/public/_headers').read()).group(1).strip()
    def with_csp(r):
        resp = r.fetch(); r.fulfill(response=resp, headers={**resp.headers, 'content-security-policy': csp})
    pg.route(B + '/', with_csp)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: print('CONSOLE', m.text[:300]) if 'Refused' in m.text or 'CSP' in m.text or 'Content Security' in m.text else None)
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    nav = lambda n: (pg.get_by_role('button', name=n, exact=True).first.click(), pg.wait_for_timeout(500))

    # hotel details
    nav('Content'); pg.wait_for_selector('text=Hotel details')
    name = pg.locator('label:has-text("Hotel name") input'); name.fill('Atelevi Guest House Boracay')
    pg.locator('label:has-text("Home page line") textarea').fill('Sleep close to the beach.')
    pg.locator('label:has-text("Facebook page link") input').fill('atelevi.gh')
    pg.get_by_role('button', name='Save changes').first.click(); pg.wait_for_timeout(1500)
    site = get('/api/site'); check('hotel name saved on the server', (site['hotel'] or {}).get('name') == 'Atelevi Guest House Boracay', str(site))
    check('messenger page saved for guests', get('/api/contact')['messenger'] == 'atelevi.gh')

    # logo upload goes to the server and comes back as a short address
    pg.get_by_role('tab', name='Home page').click(); png('/tmp/logo.png')
    pg.locator('input[type=file]').first.set_input_files('/tmp/logo.png'); pg.wait_for_timeout(2000)
    site = get('/api/site'); logo = (site['hotel'] or {}).get('logo', '')
    check('logo stored as a server address', re.match(r'^/api/img/[0-9a-f-]{36}$', logo) is not None, logo)
    img = urllib.request.urlopen(B + logo); check('uploaded logo is served as a PNG with a long cache', img.headers['content-type'] == 'image/png' and 'immutable' in img.headers['cache-control'])

    # a guest (new context, signed out) sees the new name, logo and messenger
    g = br.new_context().new_page(); g.route('**/*unsplash*', lambda r: r.abort()); g.route('**/fonts.g*', lambda r: r.abort()); g.route('**/openstreetmap*', lambda r: r.abort())
    g.goto(B + '/'); g.wait_for_timeout(1500)
    check('guest page shows the new hotel name', 'Atelevi Guest House Boracay' in g.inner_text('body'))
    check('guest page uses the uploaded logo', g.locator(f'img[src="{logo}"]').count() > 0)
    check('no staff link on guest pages', 'Super admin' not in g.inner_text('body') and 'Staff sign' not in g.inner_text('body'))

    # map: tap the map, the pin moves, save, guests get the new place
    nav('Content'); pg.get_by_role('tab', name='Hotel & contact').click(); pg.wait_for_selector('.picker-map .leaflet-container, .picker-map.leaflet-container', timeout=8000)
    pg.route('**/tile.openstreetmap.org/**', lambda r: r.abort())
    before = pg.locator('.picker-readout').inner_text()
    pg.locator('.picker-map').scroll_into_view_if_needed(); pg.wait_for_timeout(300); box = pg.locator('.picker-map').bounding_box(); pg.mouse.click(box['x'] + box['width'] * 0.7, box['y'] + box['height'] * 0.3); pg.wait_for_timeout(400)
    check('tapping the map moves the pin', pg.locator('.picker-readout').inner_text() != before, before)
    pg.get_by_role('tab', name='Hotel & contact').click(); pg.locator('.map-card, .dash-content').get_by_text('Map is hidden').first.click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Save location').click(); pg.wait_for_timeout(1500)
    g.goto(B + '/'); g.wait_for_selector('.location-map iframe', timeout=8000)
    check('guests see the Google map on the home page', 'google.com/maps' in (g.locator('.location-map iframe').get_attribute('src') or ''))
    c = get('/api/contact'); check('guests get the new map point', c['map'] is not None and abs(c['map']['lat'] - 11.9615) > 0.00001, str(c['map']))

    # prices: edit, see the draft saved, publish, guests get the new price
    nav('Pricing'); pg.wait_for_selector('text=Rate cards')
    rate = pg.locator('.dash-content input').first; before = rate.input_value(); rate.fill('1777'); rate.blur(); pg.wait_for_timeout(1500)
    check('price draft saved without changing guests', get('/api/prices')['settings']['rooms'][0]['rates']['1'] == int(before), before)
    pg.get_by_role('button', name='Publish').first.click(); pg.wait_for_selector('text=Publish prices')
    pg.locator('.modal input').first.fill('Test rate'); pg.get_by_role('button', name=re.compile('Publish version')).click(); pg.wait_for_timeout(1500)
    live = get('/api/prices'); check('published price is live for guests', live['settings']['rooms'][0]['rates']['1'] == 1777, str(live['settings']['rooms'][0]['rates']))
    check('version number went up', live['version'] > 3, str(live['version']))
    nav('Pricing'); pg.get_by_role('tab', name='Versions').click() if pg.get_by_role('tab', name='Versions').count() else pg.get_by_text('Versions').first.click()
    pg.wait_for_timeout(500); check('version list shows the note', 'Test rate' in pg.inner_text('.dash-content'))

    # a minimum number of guests: prices start from 2 guests, one guest pays the 2-guest price
    nav('Pricing'); pg.get_by_text('Rate cards').first.click(); pg.wait_for_timeout(400)
    pg.locator('select[aria-label="Room"]').first.select_option(label='Twin Room'); pg.wait_for_timeout(300)
    pg.locator('select[aria-label="Fewest guests priced"]').select_option('2'); pg.wait_for_timeout(1500)
    check('the 1-guest row is gone', pg.locator('input[aria-label="Price for 1 guests"]').count() == 0 and pg.locator('input[aria-label="Price for 2 guests"]').count() == 1)
    pg.get_by_role('button', name='Publish').first.click(); pg.wait_for_selector('text=Publish prices')
    pg.locator('.modal input').first.fill('Minimum 2 guests'); pg.get_by_role('button', name=re.compile('Publish version')).click(); pg.wait_for_timeout(1500)
    r0 = [r for r in get('/api/prices')['settings']['rooms'] if r['id'] == 'twin'][0]
    pg.locator('select[aria-label="Fewest guests priced"]').select_option('10'); pg.wait_for_timeout(600)
    check('a minimum of 10 guests gives one row for 10', pg.locator('input[aria-label="Price for 10 guests"]').count() == 1 and pg.locator('input[aria-label="Price for 2 guests"]').count() == 0)
    pg.locator('select[aria-label="Fewest guests priced"]').select_option('2'); pg.wait_for_timeout(600)
    check('published prices start at 2 guests', '1' not in r0['rates'] and '2' in r0['rates'], str(r0['rates']))

    # most kids per room: set 1 for the Twin Room, publish, and the server keeps it
    nav('Pricing'); (pg.get_by_role('tab', name='Extra persons').first if pg.get_by_role('tab', name='Extra persons').count() else pg.get_by_text('Extra persons').first).click(); pg.wait_for_timeout(400)
    pg.locator('input[aria-label="Most kids in Twin Room"]').fill('1'); pg.wait_for_timeout(1500)
    pg.get_by_role('button', name='Publish').first.click(); pg.wait_for_selector('text=Publish prices')
    pg.locator('.modal input').first.fill('Twin takes 1 kid'); pg.get_by_role('button', name=re.compile('Publish version')).click(); pg.wait_for_timeout(1500)
    tw = [r for r in get('/api/prices')['settings']['rooms'] if r['id'] == 'twin'][0]
    check('most kids per room is published', tw.get('maxKids') == 1, str(tw))

    # "Open Pricing" from the room editor goes to Pricing (it used to fall back to Inquiries)
    nav('Rooms'); pg.wait_for_selector('.gt-row'); pg.locator('.gt-row:has-text("Family Room")').first.get_by_role('button', name='Edit').click(); pg.wait_for_selector('text=Room editor')
    pg.get_by_role('tab', name='Rooms & sheet').click(); pg.get_by_role('button', name='Open Pricing').click(); pg.wait_for_timeout(800)
    check('Open Pricing lands on Pricing', 'Rate cards' in pg.inner_text('.dash-content') and pg.url.endswith('/staff/pricing'), pg.url)

    # maintenance
    nav('Maintenance'); pg.locator('label:has-text("Message guests see") textarea').fill('Back tomorrow'); pg.locator('label:has-text("Message guests see") textarea').blur()
    pg.locator('.dash-content label.switch').first.click()
    pg.wait_for_timeout(1500)
    r = urllib.request.Request(B + '/api/rooms')
    try: code = urllib.request.urlopen(r).status
    except urllib.error.HTTPError as e: code = e.code
    check('guests get the maintenance notice', code == 503, str(code))
    pg.locator('.dash-content label.switch').first.click(); pg.wait_for_timeout(1500)
    check('guests are back after turning it off', urllib.request.urlopen(B + '/api/rooms').status == 200)

    # reports
    urllib.request.urlopen(B + '/__test/seed-inquiry').read(); nav('Reports'); pg.get_by_role('tab', name='Guest site').click(); pg.wait_for_selector('text=Visits per day', timeout=8000); pg.wait_for_timeout(500)
    t = pg.inner_text('.dash-content'); check('reports show inquiries and the room breakdown', 'Inquiries sent' in t and 'Inquiries by room' in t, t[:200])
    check('reports count the seeded inquiry', re.search(r'Inquiries sent\s*\n?\s*([1-9]\d*)', t) is not None, t[:300])
    pg.screenshot(path='/tmp/reports.png', full_page=True)

    # add a room, then connect the sheet: its rows close the right rooms
    nav('Rooms'); pg.get_by_role('tab', name=re.compile('^Rooms')).click(); pg.wait_for_selector('text=What guests see about each room')
    pg.get_by_role('button', name='Add room').first.click(); pg.wait_for_selector('text=Add a room')
    pg.locator('.modal input').first.fill('Garden Suite'); pg.locator('.modal input[type=number]').first.fill('3'); pg.locator('.modal label:has-text("Price per night") input').fill('2200')
    pg.locator('.modal label:has-text("Name in your spreadsheet") input').fill('Garden')
    pg.locator('.modal').get_by_role('button', name='Add room').click(); pg.wait_for_timeout(1500)
    check('new room is on the server', any(r['id'] == 'garden-suite' for r in get('/api/rooms')['rooms']))
    check('new room has live prices', any(r['id'] == 'garden-suite' and r['rates']['3'] == 2200 for r in get('/api/prices')['settings']['rooms']))
    check('new room is hidden from guests', next(r for r in get('/api/site')['rooms'] if r['id'] == 'garden-suite')['visible'] is False)
    check('editor opens for the new room', pg.locator('.drawer-head').inner_text().count('Garden Suite') == 1)
    pg.locator('.drawer-head .icon-button').click(); pg.wait_for_timeout(300)
    pg.get_by_role('tab', name='Availability sheet').click()
    pg.locator('.sheet-card input[placeholder^="https://script.google.com"]').scroll_into_view_if_needed()
    pg.locator('.sheet-card input[placeholder^="https://script.google.com"]').fill('https://script.google.com/macros/s/AKtest/exec?key=abc')
    check('sheet card lists the new room', 'Garden Suite' in pg.inner_text('.sheet-card'))
    pg.get_by_role('button', name='Save and check now').click(); pg.wait_for_selector('text=Connected', timeout=5000)
    t = pg.inner_text('.sheet-status'); check('sheet connected', '2 booked periods' in t, t)
    closed = get('/api/availability?from=2027-03-01&to=2027-05-01')['closed']
    check('sheet closes the right rooms for guests', sorted(c['roomId'] for c in closed) == ['garden-suite', 'twin'], str(closed))

    t = pg.inner_text('.sheet-card'); check('card shows the months covered and the gap', 'The calendar covers' in t and 'No calendar for these dates yet' in t and 'May 31, 2027' in t, t[-600:])
    # the room check lists the sheet's rooms; one has no room in the system, so create it from here
    rc = pg.inner_text('.room-check'); check('room check flags the sheet room with no system room', 'Penthouse' in rc and 'Cabana' in rc and '2 of 4 rooms' in rc, rc[:300])
    check('room check warns about system rooms missing from the sheet', 'not in the sheet' in rc, rc)
    # a sheet room that is one of the existing rooms: just say which
    pg.locator('.room-check-list li:has-text("Cabana") select').select_option(label='Barkada Room'); pg.wait_for_selector('.room-check-list li:has-text("Cabana"):has-text("Room: Barkada Room")', timeout=5000)
    pg.get_by_role('button', name='Create the 1 missing room').click(); pg.wait_for_selector('text=Create the missing rooms')
    pg.locator('.modal input[type=number]').first.fill('2500'); pg.wait_for_timeout(200)
    pg.locator('.modal').get_by_role('button', name=re.compile('^Create 1 room')).click(); pg.wait_for_timeout(2500)
    check('missing room created on the server', any(r['id'] == 'penthouse' for r in get('/api/rooms')['rooms']))
    closed = get('/api/availability?from=2027-03-01&to=2027-05-01')['closed']
    check('its sheet dates now close it', sorted(c['roomId'] for c in closed) == ['barkada', 'garden-suite', 'penthouse', 'twin'], str(closed))
    check('the linked room is closed by its sheet dates', any(c['roomId'] == 'barkada' and c['checkIn'] == '2027-04-10' for c in closed))
    # in a room's own editor, pick which sheet room it is; rooms already used are not offered twice
    pg.get_by_role('tab', name=re.compile('^Rooms')).click(); pg.get_by_role('button', name='Edit').first.click(); pg.get_by_role('tab', name='Rooms & sheet').click(); pg.wait_for_selector('text=Room in your spreadsheet')
    pg.wait_for_timeout(1200); opts = pg.locator('.detail-drawer select[aria-label="Room in your spreadsheet"] option').all_inner_texts()
    check('editor lists the sheet rooms and marks the taken ones', any('Cabana' in o and 'already used by Barkada Room' in o for o in opts) and any('Penthouse' in o for o in opts), str(opts))
    pg.locator('.drawer-head .icon-button').click(); pg.wait_for_timeout(300)
    pg.get_by_role('tab', name='Availability sheet').click()
    check('room check is now clean', 'have a room in the system' in pg.inner_text('.room-check') or 'has no room' not in pg.inner_text('.room-check'))

    pg.get_by_role('tab', name=re.compile('^Rooms')).click()
    # unsaved edits survive clicking another menu item, and come back with the editor open
    row = lambda name: pg.locator(f'.gt-row:has-text("{name}")').first
    row('Family Room').get_by_role('button', name='Edit').click(); pg.wait_for_selector('text=Room editor')
    pg.locator('.detail-drawer label:has-text("Short line under the name") input').fill('Typed but not saved yet')
    box = lambda: pg.locator('.detail-drawer label:has-text("Short line under the name") input')
    pg.wait_for_timeout(300); pg.mouse.click(40, 400); pg.wait_for_timeout(400)   # an accidental click outside the editor closes it
    check('click outside closed the editor', pg.locator('.detail-drawer').count() == 0)
    row('Family Room').get_by_role('button', name='Edit').click(); pg.wait_for_selector('text=Room editor')
    check('the edit is still there after closing it by accident', box().input_value() == 'Typed but not saved yet')
    pg.evaluate("location.hash = '#/staff/reports'"); pg.wait_for_timeout(600); pg.evaluate("location.hash = '#/staff/rooms'"); pg.wait_for_selector('text=Room editor', timeout=5000)
    check('and after going to another page and back (browser back button)', box().input_value() == 'Typed but not saved yet')
    pg.reload(); pg.wait_for_selector('text=Sign out', timeout=8000); pg.wait_for_selector('text=Room editor', timeout=8000)
    check('and after a refresh', box().input_value() == 'Typed but not saved yet')
    pg.get_by_role('button', name='Cancel').first.click(); pg.wait_for_timeout(300)
    row('Family Room').get_by_role('button', name='Edit').click(); pg.wait_for_selector('text=Room editor')
    check('Cancel throws the draft away', pg.locator('.detail-drawer label:has-text("Short line under the name") input').input_value() != 'Typed but not saved yet')
    pg.locator('.drawer-head .icon-button').click(); pg.wait_for_timeout(300)
    # the spreadsheet link box keeps what was typed
    pg.get_by_role('tab', name='Availability sheet').click()
    pg.locator('.sheet-card input[placeholder^="https://script.google.com"]').fill('https://script.google.com/macros/s/AKtest/exec?key=zzz'); pg.wait_for_timeout(300)
    nav('Reports'); pg.wait_for_timeout(500); nav('Rooms'); pg.get_by_role('tab', name='Availability sheet').click(); pg.wait_for_selector('.sheet-card', timeout=5000); pg.wait_for_timeout(800)
    check('typed spreadsheet link comes back', pg.locator('.sheet-card input[placeholder^="https://script.google.com"]').input_value().endswith('key=zzz'))
    pg.locator('.sheet-card input[placeholder^="https://script.google.com"]').fill('https://script.google.com/macros/s/AKtest/exec?key=abc'); pg.wait_for_timeout(300)

    # several photos at once; one bad file never loses the others; a big noisy photo is shrunk to fit
    import os, random
    for i in range(3): png(f'/tmp/room{i}.png')
    w, h = 1800, 1400; raw = b''.join(b'\x00' + bytes(random.getrandbits(8) for _ in range(w * 3)) for _ in range(h))
    def chunk(t, d): c = struct.pack('>I', len(d)) + t + d; return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    open('/tmp/big.png', 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 1)) + chunk(b'IEND', b''))
    open('/tmp/notes.png', 'w').write('this is not a picture')
    import shutil, base64; shutil.copy('/tmp/room0.png', '/tmp/Atelevi Room Bar.jpg')  # a PNG wearing a .jpg name
    open('/tmp/odd.svg', 'w').write('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#0a6"/></svg>')
    open('/tmp/odd.gif', 'wb').write(base64.b64decode('R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs='))
    pg.get_by_role('tab', name=re.compile('^Rooms')).click()
    row('Family Room').get_by_role('button', name='Edit').click(); pg.wait_for_selector('text=Room editor'); pg.get_by_role('tab', name=re.compile('^Photos')).click()
    n0 = pg.locator('.detail-drawer button[aria-label="Delete photo"]').count()
    pg.locator('.detail-drawer input[type=file]').set_input_files(['/tmp/room0.png', '/tmp/Atelevi Room Bar.jpg', '/tmp/odd.svg', '/tmp/odd.gif', '/tmp/room1.png', '/tmp/room2.png', '/tmp/big.png', '/tmp/notes.png']); pg.wait_for_timeout(9000)
    n1 = pg.locator('.detail-drawer button[aria-label="Delete photo"]').count()
    msg = pg.inner_text('.detail-drawer')
    check('seven pictures of mixed types added at once, the bad file skipped', n1 == n0 + 7, f'{n0} -> {n1}')
    check('the message names the bad file and why', 'Added 7 of 8' in msg and 'notes.png' in msg and 'cannot open that file as a picture' in msg, msg[-500:])
    urls = pg.eval_on_selector_all('.detail-drawer .photo-tile img, .detail-drawer img', 'els => els.map(e => e.getAttribute("src")).filter(s => s && s.startsWith("/api/img/"))')
    sizes = [len(urllib.request.urlopen(B + u).read()) for u in urls[-7:]]
    check('every stored picture is small (the big one was shrunk)', len(sizes) == 7 and max(sizes) < 400_000, str(sizes))
    # photo placement: choose what stays in view in the room cards
    pg.locator('.detail-drawer button[aria-label="Adjust placement"]').nth(n0).click(); pg.wait_for_selector('.placement__stage')
    bx = pg.locator('.placement__stage').bounding_box()
    pg.mouse.click(bx['x'] + bx['width'] * 0.2, bx['y'] + bx['height'] * 0.3); pg.wait_for_timeout(200)
    check('the preview follows the chosen point', '20%' in (pg.locator('.placement__box img').first.get_attribute('style') or ''), pg.locator('.placement__box img').first.get_attribute('style') or '')
    sw = pg.locator('.placement__stage').bounding_box()['width']; iw = pg.locator('.placement__stage img').bounding_box()['width']
    check('the click area is exactly the photo', abs(sw - iw) < 2, f'{sw} vs {iw}')
    pg.locator('.placement input[type=range][aria-label="Zoom percent"]').fill('60'); pg.wait_for_timeout(200)
    zs = pg.locator('.placement__box img').first.get_attribute('style') or ''
    check('zooming out below 1x shows the whole photo smaller', 'contain' in zs and 'scale(0.6)' in zs, zs)
    pg.locator('.placement input[type=range][aria-label="Zoom percent"]').fill('100'); pg.wait_for_timeout(100)
    pg.get_by_role('button', name='Save placement').click(); pg.wait_for_timeout(300)
    check('the photo tile shows the new placement', '20%' in (pg.locator('.detail-drawer .photo-tile').nth(n0).locator('img').get_attribute('style') or ''))
    pg.get_by_role('button', name='Cancel').first.click(); pg.wait_for_timeout(300)

    # delete a room: refused while an open inquiry includes it, allowed once nothing does
    row = lambda name: pg.locator(f'.gt-row:has-text("{name}")').first
    row('Twin Room').get_by_role('button', name='Edit').click(); pg.get_by_role('tab', name='Copy & delete').click(); pg.wait_for_selector('text=Delete this room')
    pg.get_by_role('button', name='Delete room').first.click(); pg.locator('.modal').get_by_role('button', name='Delete room').click(); pg.wait_for_timeout(1200)
    check('a room with an open inquiry cannot be deleted', any(r['id'] == 'twin' for r in get('/api/rooms')['rooms']) and 'open inquir' in pg.inner_text('body') and pg.locator('.modal select').count() == 1)
    check('it offers to move those inquiries to another room', pg.locator('.modal').get_by_role('button', name='Move and delete room').count() == 1)
    pg.locator('.modal').get_by_role('button', name='Cancel').click(); pg.wait_for_timeout(300)
    pg.locator('.drawer-head .icon-button').click(); pg.wait_for_timeout(300)
    row('Penthouse').get_by_role('button', name='Edit').click(); pg.get_by_role('tab', name='Copy & delete').click(); pg.wait_for_selector('text=Delete this room')
    pg.get_by_role('button', name='Delete room').first.click(); pg.locator('.modal').get_by_role('button', name='Delete room').click(); pg.wait_for_timeout(1500)
    check('room deleted on the server', not any(r['id'] == 'penthouse' for r in get('/api/rooms')['rooms']))
    check('deleted room is out of the prices', not any(r['id'] == 'penthouse' for r in get('/api/prices')['settings']['rooms']))
    check('deleted room leaves the list and the editor closes', 'Penthouse' not in pg.inner_text('.rooms-table') and pg.locator('.drawer-head').count() == 0)

    # change log
    nav('Change log'); pg.wait_for_timeout(600); t = pg.inner_text('.dash-content')
    check('change log lists what was done', 'Published prices' in t and 'Changed hotel details' in t, t[:300])
    # copy a room: same details and prices, hidden, ready to edit
    nav('Rooms'); pg.get_by_role('tab', name=re.compile('^Rooms')).click(); pg.wait_for_selector('.gt-row'); n_before = pg.locator('.gt-row').count()
    pg.locator('.gt-row:has-text("Family Room")').first.get_by_role('button', name='Copy').click(); pg.get_by_role('button', name=re.compile('^A separate room')).click(); pg.wait_for_selector('text=Room editor', timeout=6000); pg.wait_for_timeout(800)
    fam = [r for r in get('/api/prices')['settings']['rooms'] if r['id'] == 'family'][0]; cp = [r for r in get('/api/prices')['settings']['rooms'] if r['id'] == 'family-room-copy']
    check('the copy has the same prices as the original', len(cp) == 1 and cp[0]['rates'] == fam['rates'], str(cp))
    check('the copy is hidden from guests', [r.get('visible') for r in get('/api/site')['rooms'] if r['id'] == 'family-room-copy'] == [False])
    check('the copy opens in the editor', 'Family Room copy' in pg.inner_text('.detail-drawer') or pg.locator('.detail-drawer input').first.input_value() == 'Family Room copy', pg.inner_text('.detail-drawer')[:200])
    pg.get_by_role('button', name='Cancel').first.click(); pg.wait_for_timeout(300)

    # identical rooms: tick the copy as the same as Family Room; guests keep seeing one room
    nav('Rooms'); pg.get_by_role('tab', name=re.compile('^Rooms')).click(); pg.wait_for_selector('.gt-row'); pg.locator('.gt-row:has-text("Family Room")').first.get_by_role('button', name='Edit').click(); pg.get_by_role('tab', name='Rooms & sheet').click(); pg.wait_for_selector('text=Identical rooms')
    pg.locator('.option:has-text("Family Room copy") input[type=checkbox]').check(); pg.get_by_role('button', name='Save identical rooms').click(); pg.wait_for_timeout(1500)
    fam = [r for r in get('/api/prices')['settings']['rooms'] if r['id'] == 'family'][0]
    check('the identical room is saved on the listing', fam.get('units') == ['family-room-copy'], str(fam))
    check('the identical room has no price of its own', 'family-room-copy' not in [r['id'] for r in get('/api/prices')['settings']['rooms']])
    pg.get_by_role('button', name='Cancel').first.click(); pg.wait_for_timeout(300)
    check('the Rooms table shows it as the same as Family Room', 'Same as Family Room' in pg.inner_text('.rooms-table'), pg.inner_text('.rooms-table')[:300])
    tbl = pg.inner_text('.rooms-table'); check('the Rooms table shows which spreadsheet room each one is (staff only)', 'Sheet: Garden' in tbl, tbl[:400])
    check('guests never see spreadsheet names', 'Sheet:' not in g.inner_text('body'))
    g.goto(B + '/#/rooms'); g.wait_for_selector('.room-tile'); names = g.eval_on_selector_all('.room-tile h3', 'els => els.map(e => e.textContent)')
    check('guests still see Family Room once and no copy', names.count('Family Room') == 1 and not any('copy' in n for n in names), str(names))
    # copy as another identical room: it joins the group, never becomes a second original
    nav('Rooms'); pg.get_by_role('tab', name=re.compile('^Rooms')).click(); pg.wait_for_selector('.gt-row'); pg.locator('.gt-row:has-text("Family Room")').first.get_by_role('button', name='Copy').click()
    pg.get_by_role('button', name=re.compile('^Identical rooms')).click()
    pg.get_by_label('Names in your spreadsheet').fill('FR2, FR3'); pg.get_by_role('button', name='Add 2 rooms').click(); pg.wait_for_timeout(2000)
    fam = [r for r in get('/api/prices')['settings']['rooms'] if r['id'] == 'family'][0]
    check('the copies joined the group instead of becoming new originals', len(fam.get('units', [])) == 3, str(fam.get('units')))
    check('only one Family Room listing is still priced', sum(1 for r in get('/api/prices')['settings']['rooms'] if r['id'].startswith('family')) == 1)
    # staff-only label and category: shown in the Rooms list, grouped, never to guests
    nav('Rooms'); pg.get_by_role('tab', name=re.compile('^Rooms')).click(); pg.wait_for_selector('.gt-row'); pg.locator('.gt-row:has-text("Family Room")').first.get_by_role('button', name='Edit').click()
    pg.get_by_label('Admin label').fill('Top floor, left'); pg.get_by_label('Category').fill('Family'); pg.get_by_role('button', name='Save changes').click(); pg.wait_for_timeout(1500)
    nav('Rooms'); pg.get_by_role('tab', name=re.compile('^Rooms')).click(); pg.wait_for_selector('.gt-group')
    check('rooms are grouped by category with the admin label shown', pg.locator('.gt-group:has-text("Family")').count() == 1 and pg.locator('.gt-row:has-text("Top floor, left")').count() >= 1)
    check('guests never receive the admin label', 'Top floor, left' not in json.dumps(get('/api/site')) + json.dumps(get('/api/rooms')))
    check('the label is highlighted in the room list', pg.locator('.gt-row .room-label:has-text("Top floor, left")').count() >= 1)
    pg.get_by_role('button', name='Label rooms').click()
    pg.locator('.label-rooms__row').filter(has_text='Twin Room').first.locator('input').first.fill('Twin L')
    pg.get_by_role('button', name=re.compile('^Save 1 change')).click(); pg.wait_for_timeout(1500)
    check('labels for many rooms can be set in one place', pg.locator('.gt-row .room-label:has-text("Twin L")').count() >= 1)
    nav('Pricing'); pg.wait_for_selector('select[aria-label="Room"]')
    opts = pg.locator('select[aria-label="Room"] option').all_inner_texts()
    check('pricing names rooms by their admin label and groups them by category', any(o.startswith('Top floor, left') for o in opts) and pg.locator('select[aria-label="Room"] optgroup[label="Family"]').count() == 1, str(opts))
    # closed dates: close February to March 2027 for guests with a switch
    nav('Rooms'); pg.get_by_role('tab', name='Closed dates').click(); pg.wait_for_selector('text=Closed dates'); pg.get_by_role('button', name='Close dates').click(); pg.wait_for_timeout(300)
    row = pg.locator('.closed-row').last
    row.locator('input[type=date]').nth(0).fill('2027-02-01'); row.locator('input[type=date]').nth(1).fill('2027-03-31'); row.locator('input:not([type])').fill('Off season')
    pg.get_by_role('button', name='Save changes').click(); pg.wait_for_timeout(800)
    row.locator('.switch').click(); pg.wait_for_timeout(1000)
    cl = get('/api/availability?from=2027-02-01&to=2027-04-30')['closed']
    check('every room is closed Feb 1 to Mar 31 for guests', len({c['roomId'] for c in cl if c['checkIn'] == '2027-02-01' and c['checkOut'] == '2027-04-01'}) >= 4, str(cl)[:300])
    g.route('**/api/availability*', lambda r: r.continue_(headers={**r.request.headers, 'cache-control': 'no-cache'}))  # the public answer is cached for a minute
    g.goto(B + '/'); g.wait_for_selector('text=Search rooms'); g.get_by_role('button', name='Check-in').click(); g.wait_for_selector('.calendar-popover'); g.wait_for_timeout(500)
    for _ in range(40):
        if g.locator('.dp-title:has-text("February 2027")').count(): break
        g.get_by_role('button', name='Next month').click(); g.wait_for_timeout(80)
    check('guests cannot pick a closed day', g.locator('.calendar-grid button[aria-label^="2027-02-10"]').first.is_disabled() and g.locator('.calendar-grid button[aria-label^="2027-02-28"]').first.is_disabled())
    g.keyboard.press('Escape')
    check('the closed dates are summarised for staff', 'Closed to new bookings' in pg.inner_text('.dash-content'))
    row.locator('.switch').click(); pg.wait_for_timeout(1000)
    check('switching it off opens the dates again', not any(c['checkIn'] == '2027-02-01' for c in get('/api/availability?from=2027-02-01&to=2027-04-30')['closed']))
    check('no page errors', not errs, str(errs))
    br.close()

print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
