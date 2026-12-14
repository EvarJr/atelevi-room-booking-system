# Planner: draw a booking by dragging, move it to another room by dragging, undo, open the panel, remove it.
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1400, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.get_by_role('button', name='Planner', exact=True).first.click(); pg.wait_for_selector('.pl-row')
    rows = pg.locator('.pl-row'); check('every room is a row', rows.count() >= 2)
    check('the heading shows a month', pg.locator('.pl-nav h2').inner_text().strip() != '')
    lane = pg.locator('.pl-lane').nth(1).bounding_box(); cell = pg.locator('.pl-lane').nth(1).locator('.pl-cell').nth(1).bounding_box()
    dw = cell['width']; x0 = lane['x'] + dw * 20 + 4; y = lane['y'] + lane['height'] / 2
    pg.mouse.move(x0, y); pg.mouse.down(); pg.mouse.move(x0 + dw * 2, y, steps=6); pg.wait_for_selector('.pl-ghost.ok'); pg.mouse.up()
    pg.wait_for_selector('.pl-panel'); check('dragging across free nights opens New booking', 'New booking' in pg.locator('.pl-panel').inner_text())
    pg.get_by_label('Guest name').fill('Planner Test'); pg.get_by_label('Total price (optional)').fill('4200')
    pg.get_by_role('button', name='Add booking').click(); pg.wait_for_selector('.pl-bar-s.pl-board'); 
    bar = pg.locator('.pl-bar-s', has_text='PLANNER TEST'); check('the new booking is a bar', bar.count() == 1)
    pg.screenshot(path='/tmp/planner-1.png')
    bb = bar.bounding_box(); pg.mouse.move(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2); pg.mouse.down()
    pg.mouse.move(bb['x'] + bb['width'] / 2 + dw * 3, bb['y'] + bb['height'] / 2, steps=8); pg.mouse.up(); pg.wait_for_timeout(500)
    nb = pg.locator('.pl-bar-s', has_text='PLANNER TEST').bounding_box(); check('dragging moves it three days later', abs(nb['x'] - (bb['x'] + dw * 3)) < dw / 2, str((nb['x'], bb['x'])))
    pg.get_by_role('button', name='Undo').click(); pg.wait_for_timeout(500)
    ub = pg.locator('.pl-bar-s', has_text='PLANNER TEST').bounding_box(); check('undo puts it back', abs(ub['x'] - bb['x']) < 2)
    pg.locator('.pl-bar-s', has_text='PLANNER TEST').click(); pg.wait_for_selector('.pl-panel')
    check('clicking opens the panel with its dates', 'night' in pg.locator('.pl-panel').inner_text())
    pg.screenshot(path='/tmp/planner-2.png')
    pg.get_by_role('button', name='Remove from planner').click(); pg.get_by_role('button', name='Remove booking').click(); pg.wait_for_timeout(500)
    check('removing takes the bar away', pg.locator('.pl-bar-s', has_text='PLANNER TEST').count() == 0)
    pg.get_by_role('button', name='Quarter').click(); check('quarter shows more days', pg.locator('.pl-cell').count() > 200)
    pg.set_viewport_size({'width': 390, 'height': 800}); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/planner-3.png')
    check('no script errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
