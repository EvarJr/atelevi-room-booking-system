/**
 * Atelevi: booked rooms in Google Calendar.
 *
 * The site sends the list of booked rooms; this script makes the calendars match it:
 *   - one calendar per room, named "Atelevi · <room name>"
 *   - one calendar named "Atelevi · All rooms" with every booked room
 *   - one calendar named "Atelevi · Check-ins & check-outs": each day lists the rooms to clean (check-out) and the guests arriving (check-in)
 * Each stay is an all-day event "Room · BQ-AB12" from check-in to the morning of check-out (the check-out day stays free).
 * Events show the lead guest, pax and rooms (these calendars are for staff only). Events this script made carry a hidden tag, so it never touches events you add yourself.
 * Changed or cancelled bookings move or disappear on their own. Nothing is read back into the site.
 *
 * Setup: see docs/CALENDAR.md. Set the script's time zone to Asia/Manila (Project Settings).
 */

var TAG = 'atelevi';
var ALL = '*';
var MAX_MS = 35 * 1000; // default working time; the site sends its own time (budgetMs), longer each time an update does not finish, up to 4 minutes
var VERSION = 2; // 2 = understands "changes": the site sends only what changed, so Google's daily limit on calendar calls lasts

// colours of the daily lists: check-ins blue, check-outs red, so they tell apart at a glance
function colorOf(v) { return v.color === 'in' ? CalendarApp.EventColor.BLUE : v.color === 'out' ? CalendarApp.EventColor.RED : ''; }

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function secret() { return PropertiesService.getScriptProperties().getProperty('CALENDAR_SECRET'); }
function ids() { return JSON.parse(PropertiesService.getScriptProperties().getProperty('CALENDARS') || '{}'); }
function saveIds(m) { PropertiesService.getScriptProperties().setProperty('CALENDARS', JSON.stringify(m)); }

function doGet() { return ContentService.createTextOutput('Atelevi calendar sync is deployed.'); }

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var body = JSON.parse(e.postData.contents);
    if (!secret() || body.secret !== secret()) return out({ ok: false, error: 'wrong secret' });
    if (!lock.tryLock(20000)) return out({ ok: true, v: VERSION, created: 0, updated: 0, removed: 0, applied: 0, pending: 1 }); // another run is busy; the site tries again
    return out(sync(body));
  } catch (err) {
    return out({ ok: false, error: 'script error: ' + String(err && err.message || err).slice(0, 160) });
  } finally { try { lock.releaseLock(); } catch (x) { /* not held */ } }
}

function tz() { return Session.getScriptTimeZone(); }
function day(s) { return Utilities.parseDate(s, tz(), 'yyyy-MM-dd'); }
function fmt(d) { return Utilities.formatDate(d, tz(), 'yyyy-MM-dd'); }

/** The calendar for a room (or for all rooms), created on first use and renamed when the room is renamed. */
function calendarFor(map, id, name) {
  var cal = map[id] ? CalendarApp.getCalendarById(map[id]) : null;
  if (!cal) { cal = CalendarApp.createCalendar(name, { timeZone: tz() }); map[id] = cal.getId(); saveIds(map); }
  else if (cal.getName() !== name) cal.setName(name);
  return cal;
}

function limit(body) { var b = Number(body && body.budgetMs); return b > 5000 ? Math.min(b, 270 * 1000) : MAX_MS; }

/** The changes since the last update: the site lists what to add, change or remove. Reads each calendar once, and only the dates involved. */
function applyChanges(body) {
  var t0 = Date.now(), max = limit(body), map = ids(), ops = body.ops || [];
  var rooms = {}; (body.rooms || []).forEach(function (r) { rooms[r.id] = r.name; });
  var created = 0, updated = 0, removed = 0, applied = 0;
  function calOf(roomId) { return roomId === '' ? { id: '#moves', name: 'Atelevi · Check-ins & check-outs' } : { id: roomId, name: 'Atelevi · ' + (rooms[roomId] || roomId) }; }
  function allCal() { return { id: ALL, name: 'Atelevi · All rooms' }; }
  function homes(roomId) { return roomId === '' ? [calOf('')] : [calOf(roomId), allCal()]; }
  // the dates each calendar has to look at
  var span = {};
  function widen(c, a, b) { var s = span[c.id] || (span[c.id] = { c: c, a: a, b: b }); if (a < s.a) s.a = a; if (b > s.b) s.b = b; }
  ops.forEach(function (o) {
    if (o.op === 'put') { var a = o.search.from, b = o.search.to; homes(o.event.roomId).forEach(function (c) { widen(c, a, b); }); }
    else { (o.all ? homes(o.roomId) : [calOf(o.roomId)]).forEach(function (c) { widen(c, o.from, o.to); }); }
  });
  var have = {}; // calendar id -> key -> event
  function look(c) {
    if (have[c.id]) return have[c.id];
    var s = span[c.id], cal = calendarFor(map, c.id, c.name), m = {};
    cal.getEvents(day(s.a), new Date(day(s.b).getTime() + 86400000)).forEach(function (ev) { var k = ev.getTag(TAG); if (k) { if (m[k]) { ev.deleteEvent(); removed++; } else m[k] = ev; } });
    return (have[c.id] = { cal: cal, m: m });
  }
  try {
    for (var i = 0; i < ops.length; i++) {
      if (Date.now() - t0 > max) break;
      var o = ops[i];
      if (o.op === 'del') {
        (o.all ? homes(o.roomId) : [calOf(o.roomId)]).forEach(function (c) { var h = look(c), ev = h.m[o.key]; if (ev) { ev.deleteEvent(); delete h.m[o.key]; removed++; } });
      } else {
        var v = o.event, s = day(v.from), e = day(v.to);
        homes(v.roomId).forEach(function (c) {
          var h = look(c), ev = h.m[v.key];
          if (!ev) { var made = h.cal.createAllDayEvent(v.title, s, e, { description: v.description || '' }); made.setTag(TAG, v.key); if (v.color) made.setColor(colorOf(v)); h.m[v.key] = made; created++; }
          else if (ev.getTitle() !== v.title || (ev.getDescription() || '') !== (v.description || '') || (v.color && ev.getColor() !== colorOf(v)) || !ev.isAllDayEvent() || fmt(ev.getAllDayStartDate()) !== v.from || fmt(ev.getAllDayEndDate()) !== v.to) {
            ev.setTitle(v.title); ev.setDescription(v.description || ''); ev.setAllDayDates(s, e); if (v.color) ev.setColor(colorOf(v)); updated++;
          }
        });
      }
      applied++;
    }
  } catch (err) {
    // what was done stays done: tell the site how far it got
    return { ok: false, error: 'script error: ' + String(err && err.message || err).slice(0, 160), v: VERSION, created: created, updated: updated, removed: removed, applied: applied };
  }
  return { ok: true, v: VERSION, created: created, updated: updated, removed: removed, applied: applied, pending: ops.length - applied };
}

function sync(body) {
  if (body.mode === 'changes') return applyChanges(body);
  var t0 = Date.now(), map = ids(), max = limit(body);
  var created = 0, updated = 0, removed = 0, pending = 0;
  var from = day(body.from), far = new Date(from.getTime() + 800 * 86400000);
  var rooms = body.rooms || [], events = body.events || [];
  var targets = rooms.map(function (r) { return { id: r.id, name: 'Atelevi · ' + r.name, want: events.filter(function (v) { return v.roomId === r.id; }) }; });
  targets.push({ id: ALL, name: 'Atelevi · All rooms', want: events });
  // one "Check-out" and one "Check-in" event per day, for housekeeping and the front office
  targets.push({ id: '#moves', name: 'Atelevi · Check-ins & check-outs', want: body.moves || [] });

  targets.forEach(function (t) {
    if (Date.now() - t0 > max) { pending += t.want.length || 1; return; }
    var cal = calendarFor(map, t.id, t.name), have = {};
    cal.getEvents(from, far).forEach(function (ev) { var k = ev.getTag(TAG); if (k) { if (have[k]) { ev.deleteEvent(); removed++; } else have[k] = ev; } });
    var wanted = {};
    t.want.forEach(function (v) {
      wanted[v.key] = true;
      var ev = have[v.key], s = day(v.from), e = day(v.to);
      if (!ev) {
        if (Date.now() - t0 > max) { pending++; return; }
        var made = cal.createAllDayEvent(v.title, s, e, { description: v.description || '' }); made.setTag(TAG, v.key); if (v.color) made.setColor(colorOf(v)); created++;
      } else if (ev.getTitle() !== v.title || (ev.getDescription() || '') !== (v.description || '') || (v.color && ev.getColor() !== colorOf(v)) || !ev.isAllDayEvent() || fmt(ev.getAllDayStartDate()) !== v.from || fmt(ev.getAllDayEndDate()) !== v.to) {
        ev.setTitle(v.title); ev.setDescription(v.description || ''); ev.setAllDayDates(s, e); if (v.color) ev.setColor(colorOf(v)); updated++;
      }
    });
    Object.keys(have).forEach(function (k) { if (!wanted[k]) { have[k].deleteEvent(); removed++; } });
  });
  return { ok: true, v: VERSION, created: created, updated: updated, removed: removed, pending: pending };
}
