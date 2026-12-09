# Home page "Good to know": a super admin edits the questions and guests see them.
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(n, c, x=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1; fails.append(f'{n} {x}')
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def mk():
        pg = br.new_page(viewport={'width': 1280, 'height': 900}); pg.on('pageerror', lambda e: errs.append(str(e)))
        for u in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(u, lambda r: r.abort())
        return pg
    g, pg = mk(), mk()
    g.goto(B + '/'); g.wait_for_selector('.faq')
    check('guests start with the standard questions', 'Do I pay online?' in g.inner_text('.faq'))
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.get_by_role('button', name='Content').first.click(); pg.get_by_role('tab', name='Home page').click(); pg.wait_for_selector('.xp-group')
    check('the editor lists the questions', pg.get_by_label('Question 1', exact=True).input_value() == 'Do I pay online?')
    pg.get_by_label('Question 1', exact=True).fill('Is breakfast included?'); pg.get_by_label('Answer 1').fill('Yes, coffee and pan de sal every morning.')
    pg.get_by_role('button', name='Add a question').last.click()
    check('an empty new question blocks saving', pg.get_by_role('button', name='Save the page').is_disabled())
    pg.get_by_label('Question 5', exact=True).fill('Parking?'); pg.get_by_label('Answer 5').fill('Street parking nearby.')
    pg.get_by_role('button', name='Remove Question 2').click()
    pg.get_by_role('button', name='Save the page').click(); pg.wait_for_timeout(1800)
    g.reload(); g.wait_for_selector('.faq'); t = g.inner_text('.faq')
    check('guests see the new question and answer', 'Is breakfast included?' in t and 'pan de sal' in t and 'Parking?' in t, t)
    check('the removed one is gone', 'How fast will staff reply?' not in t)
    check('no page errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
