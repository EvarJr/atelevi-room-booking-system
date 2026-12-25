"""A guest who asked about a room for some dates is counted (no name) on the room card of the next guest looking at the same dates."""
import _en  # noqa
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'; ok = fail = 0
def check(n, c, x=''):
    global ok, fail
    if c: ok += 1
    else: fail += 1; print('FAIL', n, x)
with sync_playwright() as p:
    br = p.chromium.launch()
    def page():
        x = br.new_page(viewport={'width': 1280, 'height': 900}); x.route('**/*unsplash*', lambda r: r.abort()); x.route('**/fonts.g*', lambda r: r.abort()); x.route('**/openstreetmap*', lambda r: r.abort()); return x
    g = page(); g.goto(B + '/#/')
    def look(pg):
        pg.evaluate("sessionStorage.setItem('atelevi-search-v1', JSON.stringify({checkIn:'2027-01-13',checkOut:'2027-01-15',adults:2,kids:[],rooms:1,guestsSeen:true}))")
        pg.goto(B + '/#/results'); pg.reload(); pg.wait_for_selector('.room-list > .room-card'); pg.wait_for_timeout(1200)
    look(g)
    check('no note while nobody has asked', g.locator('.interest-note').count() == 0)
    res = g.evaluate("""async () => { const r = await fetch('/api/interest?from=2027-01-14&to=2027-01-16'); return await r.json() }""")
    check('the count answer holds room ids and numbers only', set(res.keys()) == {'rooms'} and all(isinstance(v, int) for v in res['rooms'].values()), str(res))
    rid = g.evaluate("fetch('/api/rooms').then(r => r.json()).then(j => j.rooms[1].id)")
    sent = g.evaluate("""async (rid) => {
      const q = await (await fetch('/api/quote', { method: 'POST', headers: { 'content-type': 'application/json', 'x-atelevi': '1' }, body: JSON.stringify({ checkIn: '2027-01-13', checkOut: '2027-01-15', rooms: [{ roomId: rid, adults: 2 }] }) })).json()
      const r = await fetch('/api/inquiries', { method: 'POST', headers: { 'content-type': 'application/json', 'x-atelevi': '1' }, body: JSON.stringify({ idempotencyKey: 'k-' + Math.random(), checkIn: '2027-01-13', checkOut: '2027-01-15', rooms: [{ roomId: rid, adults: 2 }], turnstileToken: 'ok', shownTotal: q.total, request: 'Guest name is Juan' }) })
      return r.status + ' ' + (await r.text()).slice(0, 200) }""", rid)
    check('an inquiry can be sent', str(sent).startswith('201'), str(sent))
    h = page(); h.goto(B + '/#/'); look(h)
    n = h.locator('.interest-note').count()
    check('the next guest sees a count on that room', n >= 1, str(n))
    txt = ' '.join(h.locator('.interest-note').all_inner_texts())
    check('it says how many asked, without a name', '1 guest asked about this room' in txt and 'Juan' not in txt, txt)
    print(ok, 'passed', fail, 'failed'); br.close()
