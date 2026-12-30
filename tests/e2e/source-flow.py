# Where guests came from: a link name or the site they came from is reported as one word; the team sees it, and can make a link for a post.
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')
def guest(br, url, referer=None):
    ctx = br.new_context(viewport={'width': 1100, 'height': 900}); pg = ctx.new_page(); posts = []
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    pg.on('request', lambda r: posts.append(r.post_data) if '/api/activity' in r.url and r.post_data else None)
    pg.goto(url, referer=referer) if referer else pg.goto(url)
    pg.wait_for_timeout(800); pg.goto(B + '/#/explore'); pg.wait_for_timeout(400)
    pg.evaluate("window.dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(800)
    ctx.close(); return ' '.join(posts)
with sync_playwright() as p:
    br = p.chromium.launch()
    a = guest(br, B + '/?src=fbpost#/')
    check('a link name is reported as that word', '"src":"fbpost"' in a, a[:300])
    b = guest(br, B + '/#/', referer='https://l.facebook.com/l.php?u=secret-value')
    check('a Facebook visit is reported as facebook, and the address stays out', '"src":"facebook"' in b and 'secret-value' not in b, b[:300])
    c = guest(br, B + '/#/')
    check('a visit with no link is direct', '"src":"direct"' in c, c[:300])
    # staff see the table, the busy hours and the link maker
    pg = br.new_context(viewport={'width': 1280, 'height': 1000}).new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for pat in ('**/*unsplash*', '**/fonts.g*', '**/openstreetmap*'): pg.route(pat, lambda r: r.abort())
    pg.goto(B + '/#/staff'); pg.get_by_role('link', name='Continue with Google').click(); pg.wait_for_selector('text=Sign out', timeout=8000); pg.wait_for_timeout(2000)
    pg.goto(B + '/#/staff/reports'); pg.reload(); pg.get_by_role('tab', name='Guest activity').click(); pg.wait_for_selector('text=Where guests came from', timeout=8000); pg.wait_for_timeout(500)
    tbl = pg.locator('.plain-table').first.inner_text()
    check('the table lists Facebook, the named link and direct', 'Facebook' in tbl and 'Link “fbpost”' in tbl and 'Typed the address' in tbl, tbl)
    check('busy hours are shown', pg.get_by_text('Busy hours').count() == 1 and pg.locator('.hbars').count() >= 1)
    box = pg.get_by_label('Link name'); box.fill('Mother Day Post!')
    check('the link maker tidies the name', pg.locator('.link-builder code').inner_text().endswith('/?src=mother-day-post'), pg.locator('.link-builder code').inner_text())
    box.fill('fb-dec'); check('the link is ready to copy, on the real site address', pg.locator('.link-builder code').inner_text() == 'https://atelevi.com/?src=fb-dec' and pg.get_by_role('button', name='Copy link').is_enabled())
    check('no script errors', not errs, str(errs)); br.close()
print(f'{ok} passed, {bad} failed')
for f in fails: print('FAIL', f)
