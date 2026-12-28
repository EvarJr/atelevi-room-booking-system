# "Customize your date and pax" opens the package page and then glides down to the date picker. (needs the package that packages-flow creates)
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = bad = 0; fails = []
def check(n, c, x=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1; fails.append(f'{n} {x}')
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 800}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    pg.goto(B + '/#/packages'); pg.wait_for_selector('.offer-card--package')
    pg.locator('.offer-card--package').first.get_by_role('button', name='Customize your date and pax for this package').click(); pg.wait_for_selector('.package-page')
    pg.wait_for_timeout(300)
    y0 = pg.evaluate('window.scrollY'); check('it starts at the top of the package page', y0 < 40, str(y0))
    pg.wait_for_timeout(900); y1 = pg.evaluate('window.scrollY'); check('it is gliding, not jumped', 0 < y1, str(y1))
    pg.wait_for_timeout(2200); y2 = pg.evaluate('window.scrollY')
    top = pg.evaluate("document.querySelector('[data-tour=pkgdates]').getBoundingClientRect().top")
    check('it ends with the date picker near the top', y2 > y1 and 0 <= top < 200, f'{y1} {y2} {top}')
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
