# Privacy policy and terms: every topic is covered, both pages link to each other and the footer, and Tagalog has no English left.
import re
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1100, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/*openstreetmap*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/privacy'); pg.reload(); pg.wait_for_selector('.doc-page')
    t = pg.inner_text('.doc-page')
    for topic in ['What we collect when you send an inquiry', 'What we collect while you browse', 'Messenger and WhatsApp', 'Companies that help us run the site', 'How long we keep it', 'Cookies and storage', 'Your choices and rights', 'National Privacy Commission', 'Cloudflare', 'Supabase', 'OpenStreetMap', '90 days', 'Republic Act 10173']:
        check('privacy covers ' + topic, topic in t)
    check('no sample-text note', 'Sample text' not in t and 'Last updated Dec 29, 2026.' in t)
    check('the contents list has every section', pg.locator('.doc-toc a').count() >= 13)
    pg.screenshot(path='/tmp/legal-privacy.png', full_page=True)
    pg.locator('.doc-links').get_by_role('button', name='Terms of use and booking').click(); pg.wait_for_selector('h1:has-text("Terms of use and booking")')
    t = pg.inner_text('.doc-page')
    for topic in ['An inquiry is not a booking', 'Prices', 'Availability', 'Payment, changes and cancellation', 'Photos and descriptions', 'Using the website', 'laws of the Philippines']:
        check('terms cover ' + topic, topic in t)
    pg.goto(B + '/'); pg.wait_for_selector('footer')
    check('the footer links both', pg.locator('footer').get_by_role('button', name='Privacy policy').count() == 1 and pg.locator('footer').get_by_role('button', name='Terms of use and booking').count() == 1)
    pg.locator('footer').get_by_role('button', name='Terms of use and booking').click(); pg.wait_for_selector('h1:has-text("Terms of use and booking")')
    check('the terms page has its own address', pg.url.endswith('/terms'))
    # Tagalog: switch language and make sure the long texts were translated
    for path, must in (('/#/privacy', 'Patakaran sa privacy'), ('/#/terms', 'Mga tuntunin sa paggamit at pag-book')):
        pg.goto(B + path); pg.wait_for_selector('.doc-page')
        pg.get_by_role('button', name='Tagalog').first.click(); pg.wait_for_timeout(300)
        tx = pg.inner_text('.doc-page')
        check(f'{path} is in Tagalog', must in tx and 'We keep' not in tx and 'Our staff' not in tx and 'not a booking' not in tx and 'Last updated' not in tx, tx[:200])
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', repr(f)) for f in fails]
