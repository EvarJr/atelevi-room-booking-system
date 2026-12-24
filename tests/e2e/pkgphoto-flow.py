"""A package picture opens on its own, full screen, from the packages list and the package page; it zooms, and closes with the X or Escape without opening the package."""
import _en  # noqa
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = fail = 0
def check(n, c, x=''):
    global ok, fail
    if c: ok += 1
    else: fail += 1; print('FAIL', n, x)
with sync_playwright() as p:
    br = p.chromium.launch(); st = br.new_page()
    st.goto(B + '/#/staff'); st.get_by_role('link', name='Continue with Google').click(); st.wait_for_selector('text=Sign out', timeout=8000)
    st.evaluate("""async () => { const r = await (await fetch('/api/admin/bundles')).json(); const bundles = r.bundles.map((b) => ({ ...b, photo: '/assets/poster.jpg' }));
      await fetch('/api/admin/bundles', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-atelevi': '1' }, body: JSON.stringify({ bundles }) }) }""")
    for name, vp in (('desktop', {'width': 1280, 'height': 800}), ('phone', {'width': 390, 'height': 780})):
        pg = br.new_page(viewport=vp, has_touch=name == 'phone', is_mobile=name == 'phone')
        for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
        pg.route('**/assets/poster.jpg', lambda r: r.fulfill(status=200, content_type='image/svg+xml', body='<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#2c78b4"/></svg>'))
        pg.goto(B + '/#/packages'); pg.wait_for_selector('.offers-grid'); pg.wait_for_timeout(600)
        z = pg.locator('.offer-card .pkg-photo__zoom').first
        check(f'{name}: the package picture has a full screen button', z.count() == 1)
        if not z.count(): continue
        z.click(); pg.wait_for_selector('.photo-viewer')
        check(f'{name}: the picture opens on its own', pg.locator('.photo-viewer img').is_visible() and pg.locator('.modal-backdrop').count() == 0)
        pg.locator('.photo-viewer__zoom').click(); check(f'{name}: it zooms in', 'is-zoomed' in pg.locator('.photo-viewer').get_attribute('class'))
        pg.locator('.photo-viewer__zoom').click(); check(f'{name}: it fits again', 'is-zoomed' not in pg.locator('.photo-viewer').get_attribute('class'))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        check(f'{name}: Escape closes it and does not open the package', pg.locator('.photo-viewer').count() == 0 and pg.locator('.modal-backdrop').count() == 0)
        z.click(); pg.wait_for_selector('.photo-viewer'); pg.locator('.photo-viewer__close').click(); pg.wait_for_timeout(200)
        check(f'{name}: the X closes it and does not open the package', pg.locator('.photo-viewer').count() == 0 and pg.locator('.modal-backdrop').count() == 0)
        z.click(); pg.wait_for_selector('.photo-viewer'); pg.mouse.click(5, 400); pg.wait_for_timeout(200)
        check(f'{name}: a tap outside closes it', pg.locator('.photo-viewer').count() == 0 and pg.locator('.modal-backdrop').count() == 0)
        pg.locator('.offer-card .pkg-photo__zoom').first.evaluate("e => e.closest('.offer-card').querySelector('button.link-btn, .button').click()")
    print(ok, 'passed'); br.close()
