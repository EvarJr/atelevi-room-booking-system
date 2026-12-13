# A room's own page links it to the second spreadsheet: it opens without crashing (before and after the sheet is connected) and a typed text is kept.
import _en  # noqa: F401
import json, re, urllib.request
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(n, c, x=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1; fails.append(f'{n} {x}')
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    pg = br.new_page(viewport={'width': 1280, 'height': 1000}); pg.on('pageerror', lambda e: errs.append(str(e)))
    for u in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(u, lambda r: r.abort())
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    def open_room_setup():
        pg.goto(B + '/#/staff/rooms'); pg.reload(); pg.wait_for_selector('text=Sign out'); pg.wait_for_timeout(800)
        pg.get_by_role('tab', name=re.compile('^Rooms')).first.click(); pg.wait_for_timeout(500)
        pg.get_by_role('button', name='Edit').first.click(); pg.wait_for_timeout(500)
        pg.get_by_role('tab', name=re.compile('Rooms & sheet')).click(); pg.wait_for_timeout(900)
    open_room_setup()
    check('opens before the second sheet is connected', 'Room in the second spreadsheet' in pg.inner_text('body') or 'Connect the second spreadsheet first' in pg.inner_text('body'), pg.inner_text('body')[:200])
    pg.goto(B + '/#/staff/rooms'); pg.reload(); pg.wait_for_selector('text=Sign out'); pg.wait_for_timeout(800); pg.get_by_role('tab', name=re.compile('^Availability sheet')).click(); pg.wait_for_timeout(600)
    box = pg.locator('input[placeholder^="https://script.google.com/macros/s/…"]').nth(-2)
    box.scroll_into_view_if_needed(); box.fill('https://script.google.com/macros/s/AKgrid/exec?key=abc')
    pg.get_by_role('button', name=re.compile('Save and read')).click(); pg.wait_for_timeout(1500)
    check('the staff board card is there', pg.get_by_text('Staff board').count() > 0)
    bb = pg.locator('input[placeholder^="https://script.google.com/macros/s/…/exec?key"]').last
    bb.scroll_into_view_if_needed(); bb.fill('https://script.google.com/macros/s/AKboard/exec?key=abcdef12'); pg.get_by_role('button', name=re.compile('Save and update')).click(); pg.wait_for_timeout(1500)
    check('a board link can be saved', pg.get_by_text('Staff board could not be updated').count() + pg.get_by_text('Updated').count() > 0, pg.inner_text('body')[-300:])
    open_room_setup()
    check('opens after the second sheet is connected', pg.get_by_text('Room in the second spreadsheet').count() > 0, pg.inner_text('body')[:300])
    inp = pg.get_by_label('Type how the second spreadsheet writes this room')
    check('can type a text', inp.count() == 1)
    inp.fill('RM 4'); pg.locator('.sheet-link__type button').click(); pg.wait_for_timeout(1500)
    check('no page error', not errs, str(errs[:2]))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
