# Super admin backup card: connected, runs on demand, shows the result (the backup script is faked by live-server.ts).
import json, urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
urllib.request.urlopen(B + '/__test/seed-inquiry')
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.get_by_role('button', name='Maintenance').first.click(); pg.wait_for_selector('text=Backup sheet')
    check('the card shows it is connected', 'No backup has run yet' in pg.inner_text('body'))
    pg.get_by_role('button', name='Back up now').click(); pg.wait_for_selector('text=Last backup', timeout=8000)
    t = pg.inner_text('body'); check('shows the result', '8 tabs' in t and '1 inquiries' in t, t[t.find('Backup sheet'):][:300])
    check('page had no errors', not errs, str(errs))
    pg.set_viewport_size({'width': 360, 'height': 800}); pg.wait_for_timeout(300)
    check('fits a phone', pg.evaluate('document.documentElement.scrollWidth') <= 360)
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
