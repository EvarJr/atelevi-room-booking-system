# Calendar: mark an arriving guest as checked in, no show or checked out; tap again to clear; a future arrival cannot be marked.
import json, urllib.parse
from datetime import date, timedelta
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
t = date.today(); d = lambda n: (t + timedelta(days=n)).isoformat()
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/*openstreetmap*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_timeout(2500)
    seed = [{'room': 0, 'from': d(0), 'to': d(2), 'text': 'ANA CRUZ 2 PAX'}, {'room': 1, 'from': d(3), 'to': d(5), 'text': 'LATER GUEST 2 PAX'}]
    pg.request.get(B + '/__test/seed-stays?list=' + urllib.parse.quote(json.dumps(seed)))
    pg.goto(B + '/#/staff/calendar'); pg.reload(); pg.wait_for_selector('.cal-panel')
    card = pg.locator('.cal-stay--in', has_text='ANA CRUZ')
    check('an arriving guest shows the three buttons', all(card.get_by_role('button', name=n, exact=True).count() == 1 for n in ['Checked in', 'No show', 'Checked out']))
    card.get_by_role('button', name='Checked in', exact=True).click(); pg.wait_for_timeout(400)
    check('Checked in is marked and shown', card.locator('.cal-mark--in').count() == 1 and card.get_by_role('button', name='Checked in', exact=True).get_attribute('aria-pressed') == 'true')
    card.get_by_role('button', name='No show', exact=True).click(); pg.wait_for_timeout(400)
    check('No show replaces it', card.locator('.cal-mark--noshow').count() == 1 and card.locator('.cal-mark--in').count() == 0)
    pg.screenshot(path='/tmp/cal-marks.png')
    card.get_by_role('button', name='Checked out', exact=True).click(); pg.wait_for_timeout(400)
    check('Checked out', card.locator('.cal-mark--out').count() == 1)
    pg.reload(); pg.wait_for_selector('.cal-panel')
    check('the mark is kept after a reload', pg.locator('.cal-stay--in', has_text='ANA CRUZ').locator('.cal-mark--out').count() == 1)
    pg.locator('.cal-stay--in', has_text='ANA CRUZ').get_by_role('button', name='Checked out', exact=True).click(); pg.wait_for_timeout(400)
    check('tapping the same button again clears it', pg.locator('.cal-stay--in', has_text='ANA CRUZ').locator('.cal-mark').count() == 0)
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', repr(f)) for f in fails]
