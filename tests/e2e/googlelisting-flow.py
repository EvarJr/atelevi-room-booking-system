"""A super admin edits how the home page shows in Google; the preview follows and the text is still there after a refresh."""
import _en  # noqa
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = fail = 0
def check(n, c, x=''):
    global ok, fail
    if c: ok += 1
    else: fail += 1; print('FAIL', n, x)
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_context(viewport={'width': 1280, 'height': 900}).new_page()
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.evaluate("location.hash = '#/staff/rooms'"); pg.wait_for_selector('text=Rooms sections', timeout=8000) if False else pg.wait_for_timeout(800)
    pg.get_by_role('tab', name='Google search').click(); pg.wait_for_selector('.listing-preview', timeout=8000)
    auto = pg.locator('.listing-preview__title').inner_text()
    check('shows the automatic title first', len(auto) > 5, auto)
    pg.locator('label:has-text("Title") input').fill('Atelevi · Stays and tours in Boracay'); pg.locator('label:has-text("Description") textarea').fill('Book rooms and tours at White Beach with a local team.')
    check('preview follows the typing', pg.locator('.listing-preview__title').inner_text() == 'Atelevi · Stays and tours in Boracay')
    pg.get_by_role('button', name='Save').click(); pg.wait_for_timeout(1200)
    pg.reload(); pg.wait_for_selector('text=Sign out', timeout=8000); pg.get_by_role('tab', name='Google search').click(); pg.wait_for_selector('.listing-preview')
    check('still there after a refresh', pg.locator('label:has-text("Title") input').input_value() == 'Atelevi · Stays and tours in Boracay')
    pg.get_by_role('button', name='Use the automatic text').click(); pg.get_by_role('button', name='Save').click(); pg.wait_for_timeout(1000)
    check('back to automatic', pg.locator('.listing-preview__title').inner_text() == auto)
    print(ok, 'passed'); br.close()
