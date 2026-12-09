# Explore the hotel page: a super admin edits every part of its words and guests see the change.
import json, urllib.request
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
get = lambda p: json.loads(urllib.request.urlopen(B + p).read())

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort()); pg.route('**/openstreetmap*', lambda r: r.abort())
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    g = br.new_page(viewport={'width': 1280, 'height': 900}); g.route('**/*unsplash*', lambda r: r.abort()); g.route('**/fonts.g*', lambda r: r.abort()); g.route('**/openstreetmap*', lambda r: r.abort())
    g.goto(B + '/#/explore'); g.wait_for_selector('.explore-hero')
    check('guests start with the standard page', 'Slow mornings' in g.inner_text('.explore-hero') and 'family-run' in g.inner_text('.explore-body'))
    check('the sample-text note is gone', 'Sample text' not in g.inner_text('main'))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.get_by_role('button', name='Content').first.click(); pg.get_by_role('tab', name='Explore page').click(); pg.wait_for_selector('.xp-group')
    check('the save button waits for a change', pg.get_by_role('button', name='Save the page').is_disabled())
    pg.get_by_label('Title', exact=True).fill('Barefoot days on Boracay')
    pg.locator('textarea').filter(has_text='family-run').fill('Family run.\nSecond line.')
    pg.get_by_label('Room feature 1', exact=True).fill('Cold air-con')
    pg.get_by_role('button', name='Remove Room feature 2').click()
    pg.get_by_role('button', name='Add a feature').click(); pg.get_by_label('Room feature 6', exact=True).fill('Safe box')
    pg.get_by_label('Distance 1', exact=True).fill('4 min to the beach')
    pg.get_by_label('Icon for Distance 1').select_option('sun')
    pg.get_by_role('button', name='Add a rule').click(); pg.get_by_label('Rule 4', exact=True).fill('')
    check('an empty row blocks saving', pg.get_by_role('button', name='Save the page').is_disabled())
    pg.get_by_label('Rule 4', exact=True).fill('Be kind to neighbours')
    pg.get_by_role('button', name='Move Tip 1 down').click()
    pg.get_by_label('Heading').nth(5).fill('Before you come')
    pg.get_by_role('button', name='Save the page').click(); pg.wait_for_timeout(1800)
    ex = get('/api/site')['hotel']['explore']
    check('the title is saved', ex['heroTitle'] == 'Barefoot days on Boracay', str(ex)[:200])
    check('lists changed', ex['amenities']['items'][0] == 'Cold air-con' and 'Safe box' in ex['amenities']['items'] and len(ex['amenities']['items']) == 6)
    check('the distance and its icon are saved', ex['location']['chips'][0] == {'icon': 'sun', 'text': '4 min to the beach'})
    check('the tip order changed', ex['tips']['items'][0].startswith('The ferry'))
    check('a new rule was added', ex['rules']['items'][-1] == 'Be kind to neighbours')
    g.goto(B + '/#/explore'); g.reload(); g.wait_for_selector('.explore-hero'); g.wait_for_timeout(600)
    t = g.inner_text('main')
    check('guests see the new title', 'Barefoot days on Boracay' in t)
    check('guests see the new story with its line break', g.locator('.explore-body p.keep-lines').first.inner_text() == 'Family run.\nSecond line.')
    check('guests see the new list and distance', 'Cold air-con' in t and 'Safe box' in t and '4 min to the beach' in t)
    check('guests see the rule', 'Be kind to neighbours' in t)
    # phone width
    pg.set_viewport_size({'width': 360, 'height': 800}); pg.wait_for_timeout(300)
    check('the editor fits a phone', not pg.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth'))
    pg.set_viewport_size({'width': 1280, 'height': 900})
    pg.get_by_role('button', name='Use the standard text').click(); pg.get_by_role('button', name='Save the page').click(); pg.wait_for_timeout(1800)
    check('the standard text comes back', get('/api/site')['hotel']['explore']['heroTitle'].startswith('Slow mornings'))
    check('page had no errors', not errs, str(errs))
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
