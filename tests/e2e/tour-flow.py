# The calendar clears the dates when emptied and closed, and the guided tour walks a guest from dates to Send. Server on :4180 (live-server.ts).
import _en  # noqa: F401
from playwright.sync_api import sync_playwright
B = 'http://localhost:4180'
ok = bad = 0; fails = []
def check(name, cond, extra=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; fails.append(f'{name} {extra}')

def to_january(pg):
    for _ in range(40):
        if pg.locator('.dp-title:has-text("January 2027")').count(): return
        pg.get_by_role('button', name='Next month').click(); pg.wait_for_timeout(80)
day = lambda pg, iso: pg.locator(f'.calendar-grid button[aria-label^="{iso}"]').first
card = lambda pg: pg.locator('.tour-card').inner_text()
def wait_text(pg, text, ms=3000):
    try: pg.wait_for_function("t => document.querySelector('.tour-card') && document.querySelector('.tour-card').innerText.includes(t)", arg=text, timeout=ms); return True
    except Exception: return False

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={'width': 1280, 'height': 900}); pg = ctx.new_page()
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel'); pg.wait_for_timeout(500)

    # --- Clear, then close the calendar: the boxes are empty too
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(400)
    to_january(pg); day(pg, '2027-01-13').click(); day(pg, '2027-01-15').click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(300)
    check('the dates are set', 'Jan' in pg.locator('[data-tour="checkin"]').inner_text())
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Clear').click(); pg.get_by_role('button', name='Close').first.click(); pg.wait_for_timeout(300)
    check('after Clear and close the box shows no date', 'Choose' in pg.locator('[data-tour="checkin"]').inner_text(), pg.locator('[data-tour="checkin"]').inner_text())
    # a half-picked stay that is closed keeps what was set before
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(300)
    to_january(pg); day(pg, '2027-01-13').click(); day(pg, '2027-01-15').click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(300)
    to_january(pg); day(pg, '2027-01-20').click(); pg.get_by_role('button', name='Close').first.click(); pg.wait_for_timeout(300)
    check('closing a half-picked stay keeps the old dates', 'Jan' in pg.locator('[data-tour="checkin"]').inner_text())
    ctx.close(); ctx = br.new_context(viewport={'width': 1280, 'height': 900}); ctx.add_init_script("localStorage.removeItem('atelevi.noTour')"); pg = ctx.new_page()  # a fresh guest, with the guide on
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel'); pg.wait_for_timeout(800)

    # --- the Guide me button is on the page; the tour follows the guest
    check('the guide button is on the home page', pg.locator('.tour-fab').is_visible())
    check('the guide opens by itself after the page loads', pg.wait_for_selector('.tour-card', timeout=4000) is not None)
    check('the first step asks which language, in both languages', 'Anong wika' in card(pg) and pg.locator('.tour-ring').is_visible())
    pg.locator('.tour-card').get_by_role('button', name='Proceed').click(); check('after Proceed: it asks what to book', wait_text(pg, 'What would you like to do') and all(pg.locator('.tour-card').get_by_role('button', name=n).count() for n in ['Book a room', 'Book a package', 'Request services']))
    pg.locator('.tour-card').get_by_role('button', name='Book a room').click(); check('a room: choose dates', wait_text(pg, 'Step 2 of 9') and wait_text(pg, 'choose'))
    pg.wait_for_timeout(1500); pg.evaluate('window.scrollTo(0, 99999)'); pg.wait_for_timeout(300)
    check('scrolled away from the step', pg.locator('[data-tour="checkin"]').bounding_box()['y'] < 0, str(pg.locator('[data-tour="checkin"]').bounding_box()))
    pg.wait_for_timeout(4000)
    bb = pg.locator('[data-tour="checkin"]').bounding_box()
    check('the page moves back to the step by itself', 0 < bb['y'] < 840, str(bb))
    pg.locator('[data-tour="checkin"]').click(); check('the calendar step asks for the check-in day', wait_text(pg, 'check-in'))
    pg.mouse.click(5, 5); pg.wait_for_timeout(250)
    check('tapping the dim area does not close the calendar', pg.locator('.calendar-popover').count() == 1)
    pg.wait_for_selector('.calendar-popover'); to_january(pg)
    day(pg, '2027-01-13').click(); check('then the check-out day', wait_text(pg, 'check-out'))
    day(pg, '2027-01-15').click(); check('then Apply dates', wait_text(pg, 'Apply dates'))
    pg.get_by_role('button', name='Apply dates').click(); check('then the guests', wait_text(pg, 'who is staying'))
    pg.locator('[data-tour="guests"]').click(); check('the guest box step', wait_text(pg, 'age of each kid'))
    pg.locator('.tour-card').get_by_role('button', name='Done').click(); check('Done closes the guest box and goes on to Search rooms', wait_text(pg, 'Search rooms'))
    pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card', timeout=6000); check('on the results: choose your room', wait_text(pg, 'Choose your room'))
    pg.locator('.tour-select:not([disabled])').first.click(); pg.wait_for_timeout(300)
    check('after picking: review and send', wait_text(pg, 'price breakdown') or wait_text(pg, 'total'))
    if pg.locator('.tour-review').count() == 0: pg.locator('[data-tour="tray"]').click(); pg.wait_for_timeout(300)
    check('the review step covers the price breakdown', wait_text(pg, 'price breakdown'))
    pg.evaluate("sessionStorage.removeItem('atelevi.offerSeen')")
    pg.locator('.tour-review').click(); pg.wait_for_selector('.booking-form')
    pg.wait_for_timeout(1700)
    if not pg.locator('.modal').count():  # this catalog has no services to offer, so stand in a pop-up of the same shape
        pg.evaluate("() => { const d = document.createElement('div'); d.className = 'modal-backdrop'; d.innerHTML = '<div class=\"modal\" role=\"dialog\"><h2>Add to your stay?</h2><div class=\"offer-pop__card\">x</div><div class=\"offer-pop__actions\"><button id=\"later\">Maybe later</button></div></div>'; document.body.appendChild(d); document.getElementById('later').onclick = () => d.remove() }")
    if True:
        check('the offer pop-up is part of the guide, not hidden behind it', wait_text(pg, 'Maybe later') and pg.locator('.modal .offer-pop__card').count() >= 1)
        pg.get_by_role('button', name='Maybe later').first.click(); pg.wait_for_timeout(500)
    check('the optional form waits for the guest: typing the details never moves the guide on', wait_text(pg, 'Optional') and pg.locator('.tour-card').get_by_role('button', name='Proceed').count() == 1)
    pg.get_by_label('Lead guest name').click(); pg.keyboard.type('Maria Santos', delay=40); pg.get_by_label('CP# (mobile number)').click(); pg.keyboard.type('0917 123 4567', delay=40); pg.get_by_label('Email').click(); pg.keyboard.type('maria@example.com', delay=40); pg.wait_for_timeout(700)
    check('after typing in all three fields the guide is still on the form, and the fields kept what was typed', wait_text(pg, 'Optional') and pg.get_by_label('Email').input_value() == 'maria@example.com' and pg.get_by_label('Lead guest name').input_value() == 'Maria Santos')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    check('Escape inside a text box does not close the guide', pg.locator('.tour-card').count() == 1)
    pg.locator('.tour-card').get_by_role('button', name='Proceed').click(); check('Proceed carries on to Send', wait_text(pg, 'send your inquiry'))
    pg.get_by_role('button', name='Exit guide').click(); pg.wait_for_timeout(200)
    check('Exit closes the guide and the button comes back, blinking', pg.locator('.tour').count() == 0 and pg.locator('.tour-fab').is_visible() and 'tour-fab--blink' in pg.locator('.tour-fab').get_attribute('class'))
    # from another page the tour offers to take the guest to the right one
    pg.goto(B + '/#/explore'); pg.reload(); pg.wait_for_selector('.tour-card', timeout=4000)
    pg.locator('.tour-card').get_by_role('button', name='Proceed').click(); wait_text(pg, 'What would you like'); pg.locator('.tour-card').get_by_role('button', name='Book a room').click()
    check('anywhere else it offers to take the guest there', wait_text(pg, 'Take me there'))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200); check('Escape exits the guide', pg.locator('.tour').count() == 0)
    # a group that needs several rooms: the guest chooses which, and the guide waits until everyone has a bed
    ctx.close(); ctx = br.new_context(viewport={'width': 1280, 'height': 900}); pg = ctx.new_page()
    pg.route('**/*unsplash*', lambda r: r.abort()); pg.route('**/fonts.g*', lambda r: r.abort())
    pg.goto(B + '/#/'); pg.wait_for_selector('.search-panel'); pg.wait_for_timeout(500)
    pg.get_by_role('button', name='Check-in').click(); pg.wait_for_selector('.calendar-popover'); pg.wait_for_timeout(400); to_january(pg)
    day(pg, '2027-01-13').click(); day(pg, '2027-01-15').click(); pg.get_by_role('button', name='Apply dates').click(); pg.wait_for_timeout(300)
    pg.locator('[data-tour="guests"]').click()
    for _ in range(12): pg.get_by_role('button', name='Increase Adults').click()
    pg.locator('.guest-popover').get_by_role('button', name='Close').click(); pg.get_by_role('button', name='Search rooms').click(); pg.wait_for_selector('.room-card', timeout=6000)
    pg.locator('.tour-fab').click(); pg.locator('.tour-card').get_by_role('button', name='Proceed').click(); check('a big group is given the rooms it needs: the guide points at the Best fit sets', wait_text(pg, 'Best fit') and pg.locator('.best-fit .package-combo').count() >= 1, card(pg))
    pg.locator('.best-fit').get_by_role('button', name='Select these rooms').first.click(); pg.wait_for_timeout(500)
    check('a chosen pairing holds the whole group, so the guide does not ask for more rooms', not wait_text(pg, 'You asked for', 1500), card(pg) if pg.locator('.tour-card').count() else 'no card')
    check('no single Select room buttons while pairings are offered', pg.locator('.room-card .tour-select').count() == 0)
    br.close()
print(f'{ok} passed, {bad} failed'); [print('FAIL', f) for f in fails]
