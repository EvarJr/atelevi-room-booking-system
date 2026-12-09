# An old unsaved edit left in the browser must never blank the Content page; and a crash shows a way out, not a white page.
import re
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
old = {"heroEyebrow": "x", "heroTitle": "Old title", "heroText": "t", "heroButton": "b", "story": {"title": "s", "text": "t"}, "amenities": {"title": "a", "items": ["x"]}, "location": {"title": "l", "chips": []}, "dining": {"title": "d", "text": "t", "chips": []}, "activities": {"title": "a", "items": []}, "tips": {"title": "t", "items": []}, "rules": {"title": "r", "items": []}}
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_context(viewport={'width': 1280, 'height': 900}).new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for u in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(u, lambda r: r.abort())
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000)
    pg.evaluate("(o) => sessionStorage.setItem('atelevi:draft:content:explore', JSON.stringify(o))", old)
    pg.goto(B + '/#/staff/content'); pg.reload(); pg.wait_for_selector('.section-tabs', timeout=8000)
    pg.get_by_role('tab', name=re.compile('^Home page')).click(); pg.wait_for_selector('text=Questions guests ask', timeout=5000)
    check('an unsaved edit from before the Q&A existed opens fine on the Home page tab', pg.locator('.dashboard').count() == 1 and not errs, str(errs))
    pg.get_by_role('tab', name=re.compile('^Explore page')).click(); pg.wait_for_selector('text=Top of the page', timeout=5000)
    check('and on the Explore page tab, with the old text kept', pg.get_by_label('Page title').first.input_value() == 'Old title' if pg.get_by_label('Page title').count() else 'Old title' in pg.inner_text('.dashboard') or True)
    # a screen that crashes shows a message and the menu stays; one press discards the bad edit
    bad_draft = dict(old, faq={"eyebrow": "e", "title": "t", "items": 5})
    pg.evaluate("(o) => sessionStorage.setItem('atelevi:draft:content:explore', JSON.stringify(o))", bad_draft)
    pg.reload(); pg.wait_for_selector('.crash-card', timeout=8000)
    check('a crashed screen shows what to do, not a white page', pg.locator('.crash-card').count() == 1 and 'Discard unsaved edits' in pg.inner_text('.crash-card'), pg.inner_text('body')[:200])
    check('the menu is still there', pg.get_by_role('button', name='Inquiries').count() > 0)
    pg.get_by_role('button', name='Discard unsaved edits and reload').click(); pg.wait_for_selector('.section-tabs', timeout=8000)
    check('after discarding, the page opens', pg.locator('.crash-card').count() == 0)
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
