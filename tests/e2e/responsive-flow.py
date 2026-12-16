# The owners' screens at phone, tablet and desktop sizes: no sideways scrolling, the right menu for each size, windows as sheets on a phone.
import _en  # noqa: F401
import urllib.request
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(n, c, x=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1; fails.append(f'{n} {x}')
urllib.request.urlopen(B + '/__test/seed-inquiry').read()
PAGES = ['inquiries', 'reports', 'rooms', 'pricing', 'content', 'people', 'log', 'system', 'account']
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    for label, (w, h) in {'phone': (390, 844), 'small phone': (340, 700), 'tablet': (820, 1100), 'laptop': (1280, 800), 'wide': (1920, 1080)}.items():
        ctx = br.new_context(viewport={'width': w, 'height': h}); pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        for u in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(u, lambda r: r.abort())
        pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('.dashboard', timeout=8000)
        for name in PAGES:
            pg.goto(B + f'/#/staff/{name}'); pg.wait_for_timeout(500)
            over = pg.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
            check(f'{label}: {name} has no sideways scrolling', over <= 0, str(over))
        phone = w <= 780
        check(f'{label}: root text is a steady 16px', pg.evaluate("getComputedStyle(document.documentElement).fontSize") == '16px')
        check(f'{label}: side menu {"hidden" if phone else "shown"}', pg.locator('.sidebar').is_visible() != phone)
        check(f'{label}: bottom bar {"shown" if phone else "hidden"}', pg.locator('.bottom-tabs').is_visible() == phone)
        if 781 <= w <= 1100: check('tablet: the side menu is an icon rail', pg.locator('.sidebar').bounding_box()['width'] < 100)
        if w > 1100: check(f'{label}: the side menu shows labels and groups', pg.locator('.sidebar .nav-group').first.is_visible() and pg.locator('.sidebar-nav button span').first.is_visible())
        if phone:
            check(f'{label}: the bottom bar has at most 5 tabs', pg.locator('.bottom-tabs button').count() <= 5, str(pg.locator('.bottom-tabs button').count()))
            tiles = pg.locator('.bottom-tabs button').all(); check(f'{label}: every tab is a big enough tap target', all(t.bounding_box()['height'] >= 44 and t.bounding_box()['width'] >= 44 for t in tiles))
            pg.locator('.bottom-tabs button').last.click(); pg.wait_for_selector('.more-sheet')
            check(f'{label}: More lists the other pages and Sign out', all(x in pg.inner_text('.more-sheet') for x in ('Change log', 'Maintenance', 'Sign out', 'Check rooms and quote')))
            pg.locator('.more-sheet').get_by_role('button', name='Change log').click(); pg.wait_for_selector('.audit-table'); check(f'{label}: More opens a page and closes itself', pg.locator('.more-sheet').count() == 0)
            pg.goto(B + '/#/staff/inquiries'); pg.wait_for_selector('text=BQ-'); pg.locator('text=BQ-').first.click(); pg.wait_for_selector('.modal')
            bb = pg.locator('.modal').bounding_box(); check(f'{label}: the inquiry opens as a full-width sheet', bb['width'] >= w - 1 and bb['y'] + bb['height'] >= h - 1, str(bb))
            check(f'{label}: and does not scroll sideways', pg.evaluate("(() => { const m = document.querySelector('.modal'); return m.scrollWidth - m.clientWidth })()") <= 0)
        ctx.close()
    check('no page errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
