# The inbox tells staff what needs attention, and the inquiry window says what to do next and moves through the list.
import _en  # noqa: F401
import urllib.request
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(n, c, x=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1; fails.append(f'{n} {x}')
for _ in range(3): urllib.request.urlopen(B + '/__test/seed-inquiry').read()
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    pg = br.new_page(viewport={'width': 1280, 'height': 900}); pg.on('pageerror', lambda e: errs.append(str(e)))
    for u in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(u, lambda r: r.abort())
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=BQ-', timeout=8000); pg.wait_for_timeout(600)
    check('the strip counts the new inquiries', pg.locator('.attention__tile').first.inner_text().startswith('3'), pg.inner_text('.attention'))
    check('the New chip shows its count', pg.locator('.chip-filters').get_by_role('button', name='New').inner_text().replace('\n', '') .endswith('3'), pg.locator('.chip-filters').get_by_role('button', name='New').inner_text())
    check('rows say when the guest arrives', 'Arrives in' in pg.locator('.table-row').first.inner_text())
    pg.locator('.attention__tile').first.click(); pg.wait_for_timeout(500); check('the tile filters the list', pg.locator('.chip-filters').get_by_role('button', name='New').get_attribute('aria-pressed') == 'true')
    pg.locator('.table-row').first.click(); pg.wait_for_selector('.inq-detail')
    check('the window says what to do next', 'Reply to the guest' in pg.inner_text('.next-step'), pg.inner_text('.next-step'))
    check('status is a row of choices', pg.get_by_role('radio').count() == 6 and pg.get_by_role('radio', name='New').get_attribute('aria-checked') == 'true')
    check('nothing to save until another status is chosen', pg.locator('.inq-save').is_disabled())
    first = pg.locator('.modal__head h2').inner_text(); check('position shown', '1 of 3' in pg.inner_text('.inq-nav'), pg.inner_text('.inq-nav'))
    pg.get_by_role('button', name='Next inquiry').click(); pg.wait_for_timeout(700)
    check('Next opens the following inquiry', pg.locator('.modal__head h2').inner_text() != first and '2 of 3' in pg.inner_text('.inq-nav'))
    pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(700); check('the right arrow key moves on too', '3 of 3' in pg.inner_text('.inq-nav'))
    check('and Next is off at the end', pg.get_by_role('button', name='Next inquiry').is_disabled())
    pg.get_by_role('radio', name='Replied').click(); pg.locator('.inq-save').click(); pg.wait_for_timeout(900)
    check('after Replied the next step changes', 'Waiting for the guest' in pg.inner_text('.next-step'), pg.inner_text('.next-step'))
    check('no page errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
