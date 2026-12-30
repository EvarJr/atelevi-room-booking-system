# When every room is taken on the dates, the guest is offered the closest dates that have a room, and can switch with one tap.
import urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
urllib.request.urlopen(B + '/__test/block-all?from=2027-02-10&to=2027-02-13').read()
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1100, 'height': 1000}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    def search(a, b):
        pg.goto(B + '/'); pg.evaluate("s => sessionStorage.setItem('atelevi-search-v1', JSON.stringify(s))", {'checkIn': a, 'checkOut': b, 'adults': 2, 'kids': [], 'rooms': 1})
        pg.goto(B + '/#/results'); pg.reload(); pg.wait_for_timeout(2000)
    search('2027-02-10', '2027-02-12')
    box = pg.locator('.nearby-dates')
    check('nearby dates are offered', box.count() == 1, pg.inner_text('body')[:200])
    btns = box.locator('button')
    check('up to three suggestions', 1 <= btns.count() <= 3, str(btns.count()))
    check('each shows a price', all('₱' in btns.nth(i).inner_text() for i in range(btns.count())), box.inner_text())
    txt = box.inner_text()
    check('the days that are taken are not suggested', 'Feb 10' not in txt.split('have a room:')[-1] and 'Feb 11' not in txt.split('have a room:')[-1], txt)
    btns.first.click(); pg.wait_for_timeout(1500)
    check('one tap switches the dates and shows rooms', pg.locator('.nearby-dates').count() == 0 and pg.locator('.room-card').count() >= 1, pg.inner_text('body')[:200])
    search('2027-03-10', '2027-03-12')
    check('nothing is offered when rooms are free', pg.locator('.nearby-dates').count() == 0)
    check('no script errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
