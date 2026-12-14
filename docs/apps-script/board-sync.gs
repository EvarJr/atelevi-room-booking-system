/**
 * Atelevi staff board.
 * Lives inside a NEW, empty Google Sheet. The booking site sends it every booking (the site, the booking sheet, the second sheet)
 * and this script draws them like the booking sheet: dates down the side, rooms across the top, one tab per month.
 *   - a booked room is coloured and holds the guest details; the nights of one stay are merged into ONE cell
 *   - a room with two different guests on the same night turns red and gets a note saying what collides
 *   - a second guest in the same room on the same night gets an extra column next to the room, marked in red
 * The site rewrites this sheet. Do not type in it (except the yellow column of the MOVE A STAY tab, see docs/BOARD.md): whatever is typed in a month tab is replaced the next time that month changes.
 * Month tabs that are in the past are not touched, so they stay as the history of what was booked.
 *
 * SET UP: see docs/BOARD.md. Change SECRET below first, and nothing else.
 */
var SCRIPT_VERSION = 'board-2026-12-14-l'; // shown when you open the link with &debug=1

var CONFIG = {
  SECRET: 'CHANGE-THIS-TO-A-LONG-RANDOM-TEXT',
  // Leave empty: the script lives in the sheet it draws in. Otherwise the long text between /d/ and /edit of that sheet's address.
  SPREADSHEET_ID: '',
  TIMEZONE: 'Asia/Manila',
  // Moving a stay from the "MOVE A STAY" tab (optional). Fill both in, then run setupEditing once (see docs/BOARD.md).
  // The site shows the key to super admins: Rooms > Availability sheet > Staff board > Editing in the sheet.
  SITE_URL: 'https://atelevi.com',
  EDIT_KEY: '',
  // Stop starting new month tabs after this long; the site sends the rest on its next run (a big first run takes a few minutes).
  TIME_BUDGET_MS: 240000,
  // The Atelevi colours of the website: ocean teal, sun yellow, sand, coral, and the dark navy ink.
  FONT: 'Plus Jakarta Sans',
  COLORS: {
    head: '#0b4f63',        // title bar: deep ocean
    head2: '#106880',       // column headings: ocean
    headText: '#ffffff',
    accent: '#f4a919',      // the sun: the line under the headings, and today
    ink: '#0d1321',         // text
    booked: '#ffe19a',      // a room with a guest: sun
    arrive: '#b9dde6',      // arriving today: ocean tint
    collision: '#d32f2f',   // two different guests on the same night: a clear red
    collisionText: '#ffffff',
    done: '#f0ebd8',        // finished or leaving: sand
    weekend: '#fdf6d8',     // sand
    today: '#f4a919',       // today's row: the sun
    band: '#fffdf6',        // every second table row
    line: '#d9d3bd'
  }
};

var MONTH_NAMES = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
var DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function pad2_(n) { return (n < 10 ? '0' : '') + n; }
function iso_(y, m, d) { return y + '-' + pad2_(m) + '-' + pad2_(d); }
function addDays_(isoDate, n) {
  var p = isoDate.split('-'); var t = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n));
  return iso_(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
function daysBetween_(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }
function daysIn_(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
function dow_(isoDate) { return new Date(isoDate + 'T00:00:00Z').getUTCDay(); }
function tabName_(month) { var p = month.split('-'); return MONTH_NAMES[+p[1] - 1] + ' ' + p[0]; }

/**
 * Pure layout of one month, no Google calls (so it can be tested).
 * rooms: [{id, name}] in the order to show. stays: [{key, roomId, from, to, text, src, notes[]}] (to = the day the guest leaves).
 * Returns the columns and every block (merged cell) to draw, in rows counted from the first date of the month (0-based).
 */
function layoutMonth_(month, rooms, stays) {
  var p = month.split('-'), y = +p[0], m = +p[1], days = daysIn_(y, m);
  var first = iso_(y, m, 1), next = m === 12 ? iso_(y + 1, 1, 1) : iso_(y, m + 1, 1);
  var byRoom = {};
  stays.forEach(function (s) {
    if (s.to <= first || s.from >= next || s.to <= s.from) return;
    (byRoom[s.roomId] = byRoom[s.roomId] || []).push(s);
  });
  var cols = [], blocks = [];
  rooms.forEach(function (room) {
    var list = (byRoom[room.id] || []).slice().sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : (a.to < b.to ? -1 : 1); });
    var lanesEnd = []; // the day each lane is free again
    var placed = list.map(function (s) {
      var lane = 0;
      while (lane < lanesEnd.length && lanesEnd[lane] > s.from) lane++;
      lanesEnd[lane] = s.to; return { s: s, lane: lane };
    });
    var lanes = Math.max(1, lanesEnd.length), base = cols.length;
    for (var l = 0; l < lanes; l++) cols.push({ roomId: room.id, header: l === 0 ? room.name : room.name + ' (also booked)', lane: l });
    placed.forEach(function (x) {
      var s = x.s, a = s.from < first ? first : s.from, b = s.to > next ? next : s.to;
      var text = s.text || '';
      if (s.from < first) text = '↑ from ' + s.from.slice(8) + '/' + s.from.slice(5, 7) + (text ? '\n' + text : '');
      if (s.to > next) text = text + '\n↓ continues';
      var clash = (s.notes && s.notes.length) || x.lane > 0;
      blocks.push({ col: base + x.lane, row: daysBetween_(first, a), len: daysBetween_(a, b), text: text, collision: !!clash, notes: (s.notes || []).slice(), src: s.src, key: s.key });
    });
  });
  return { days: days, first: first, cols: cols, blocks: blocks };
}

var SOURCE_NAMES = { site: 'Site', sheet: 'Booking sheet', grid: 'Second sheet', board: 'Added on the board' };
var MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var TABLE_TABS = ['TODAY', 'ALL BOOKINGS', 'COLLISIONS'];
var MOVE_TAB = 'MOVE A STAY', MOVE_FIRST = 4, MOVE_COL = 6, MOVE_RESULT = 7, MOVE_ID = 8, MOVE_OPTS = 9; // where things are on that tab

/** "Sat 19 Dec" */
function nice_(iso) { var p = iso.split('-'); return DAY_NAMES[dow_(iso)] + ' ' + (+p[2]) + ' ' + MON3[+p[1] - 1]; }

/**
 * Pure layout of the three table tabs, no Google calls (so it can be tested).
 * Each table: {title, note, head: [...], rows: [[...]], tone: [colour or '' per row]}.
 */
function layoutTables_(today, rooms, stays) {
  var order = {}, name = {};
  rooms.forEach(function (r, i) { order[r.id] = i; name[r.id] = r.name; });
  var list = stays.filter(function (s) { return s.to > s.from; }).sort(function (a, b) {
    return a.from < b.from ? -1 : a.from > b.from ? 1 : ((order[a.roomId] || 0) - (order[b.roomId] || 0));
  });
  var C = CONFIG.COLORS, nights = function (s) { return daysBetween_(s.from, s.to); };
  var guest = function (s) { return s.who || s.text.split('\n')[0] || ''; };
  var status = function (s) {
    if (s.to < today) return 'Checked out';
    if (s.to === today) return 'Leaves today';
    if (s.from > today) return 'Upcoming';
    if (s.from === today) return 'Arrives today';
    return 'Staying now';
  };
  var tone = function (s) {
    if (s.notes && s.notes.length) return C.collision;
    var st = status(s);
    return st === 'Arrives today' ? C.arrive : st === 'Staying now' ? C.booked : (st === 'Checked out' || st === 'Leaves today') ? C.done : '';
  };
  var outs = list.filter(function (s) { return s.to === today; }), ins = list.filter(function (s) { return s.from === today; });
  var inRooms = {}, outRooms = {};
  ins.forEach(function (s) { (inRooms[s.roomId] = inRooms[s.roomId] || []).push(s); });
  outs.forEach(function (s) { (outRooms[s.roomId] = outRooms[s.roomId] || []).push(s); });
  var cleanRows = outs.slice().sort(function (a, b) { return (inRooms[b.roomId] ? 1 : 0) - (inRooms[a.roomId] ? 1 : 0); });
  var stay = list.filter(function (s) { return s.from < today && s.to > today; });
  var busy = {}; list.forEach(function (s) { if (s.from <= today && s.to > today) busy[s.roomId] = true; });
  var freeRooms = rooms.filter(function (r) { return !busy[r.id]; }).map(function (r) { return r.name; });

  var todayTab = [
    { title: 'Check-outs today: rooms to clean', note: cleanRows.length ? 'Rooms marked URGENT have a new guest arriving today: clean those first.' : 'Nobody leaves today.',
      head: ['Room', 'Guest', 'Pax', 'Check-in', 'Check-out', 'Clean?'],
      rows: cleanRows.map(function (s) { return [name[s.roomId] || s.roomId, guest(s), s.pax, nice_(s.from), nice_(s.to), inRooms[s.roomId] ? 'URGENT: ' + inRooms[s.roomId].map(guest).join(', ') + ' arrives today' : 'No rush']; }),
      tone: cleanRows.map(function (s) { return inRooms[s.roomId] ? C.collision : C.done; }) },
    { title: 'Check-ins today: guests arriving', note: ins.length ? '' : 'Nobody arrives today.',
      head: ['Room', 'Guest', 'Pax', 'Check-in', 'Check-out', 'Nights', 'Room ready?'],
      rows: ins.map(function (s) { return [name[s.roomId] || s.roomId, guest(s), s.pax, nice_(s.from), nice_(s.to), nights(s), outRooms[s.roomId] ? 'Wait: ' + outRooms[s.roomId].map(guest).join(', ') + ' leaves today' : 'Free']; }),
      tone: ins.map(function (s) { return C.arrive; }) },
    { title: 'Staying tonight (arrived earlier)', note: stay.length ? '' : 'Nobody is staying over from before today.',
      head: ['Room', 'Guest', 'Pax', 'Check-in', 'Check-out', 'Nights left'],
      rows: stay.map(function (s) { return [name[s.roomId] || s.roomId, guest(s), s.pax, nice_(s.from), nice_(s.to), daysBetween_(today, s.to)]; }),
      tone: stay.map(function (s) { return tone(s) || C.booked; }) },
    { title: 'Rooms with nobody tonight', note: '', head: ['Rooms'], rows: [[freeRooms.length ? freeRooms.join(' · ') : 'Every room has a guest tonight']], tone: [''] }
  ];
  var all = [{ title: 'All bookings', note: 'One row per stay, from the site, the booking sheet and the second sheet. Use the filter arrows at the top of each column.',
    head: ['Room', 'Guest / details', 'Pax', 'Check-in', 'Check-out', 'Nights', 'Source', 'Ref', 'Status', 'Collision'],
    rows: list.map(function (s) { return [name[s.roomId] || s.roomId, guest(s), s.pax, nice_(s.from), nice_(s.to), nights(s), SOURCE_NAMES[s.src] || s.src, s.ref, status(s), fixOf_(s.notes, false)]; }),
    tone: list.map(tone) }];
  var clash = list.filter(function (s) { return s.notes && s.notes.length && s.to >= today; });
  var clashes = [{ title: 'Collisions', note: clash.length ? 'Two different guests in one room on the same night. Fix it in the sheet or on the site; this list follows.' : 'No collisions.',
    head: ['Room', 'Guest / details', 'Check-in', 'Check-out', 'Source', 'What collides', 'Suggested fix'],
    rows: clash.map(function (s) { return [name[s.roomId] || s.roomId, guest(s), nice_(s.from), nice_(s.to), SOURCE_NAMES[s.src] || s.src, fixOf_(s.notes, false), fixOf_(s.notes, true)]; }),
    tone: clash.map(function () { return C.collision; }) }];
  return { 'TODAY': todayTab, 'ALL BOOKINGS': all, 'COLLISIONS': clashes };
}

/** The notes of a collision: the clash itself, or the "To fix: ..." line that suggests rooms. */
function fixOf_(notes, fix) {
  return (notes || []).filter(function (n) { return /^To fix/.test(n) === fix; }).map(function (n) { return fix ? n.replace(/^To fix:\s*/, '') : n; }).join(' · ');
}

/** A short fingerprint of what one tab should show; the tab is only redrawn when it changes. */
var STEP = { at: '' }; // what the drawing was doing, so an error says where
function digest_(v) {
  var s = JSON.stringify(v), h = 0x811c9dc5;
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36) + ':' + s.length;
}

function spreadsheet_() {
  return CONFIG.SPREADSHEET_ID ? SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.key !== CONFIG.SECRET) return ContentService.createTextOutput('forbidden');
  var out = { ok: true, board: true, version: SCRIPT_VERSION };
  if (p.debug === '1') { try { out.sheet = spreadsheet_().getName(); out.tabs = spreadsheet_().getSheets().map(function (s) { return s.getName(); }); } catch (err) { out.error = String(err); } }
  return json_(out);
}

function doPost(e) {
  var p = (e && e.parameter) || {};
  if (p.key !== CONFIG.SECRET) return json_({ ok: false, error: 'The script refused the key. Check the key in the link matches the SECRET in the script.' });
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json_({ ok: false, error: 'The board is still being drawn. It will be tried again in a minute.' });
  try {
    var body = JSON.parse(e.postData.contents);
    return json_(run_(body));
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err).slice(0, 200) });
  } finally { lock.releaseLock(); }
}

var ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function run_(body) {
  var started = Date.now(), ss = spreadsheet_(), props = PropertiesService.getScriptProperties();
  var today = ISO_DAY.test(body.today || '') ? body.today : Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
  var months = (body.months || []).filter(function (m) { return /^\d{4}-\d{2}$/.test(m); });
  var rooms = (body.rooms || []).filter(function (r) { return r && r.id; }).map(function (r) { return { id: String(r.id), name: String(r.name || r.id) }; });
  // a booking with a date that is not a real day is left out rather than stopping the whole board
  var stays = (body.stays || []).filter(function (s) { return s && ISO_DAY.test(s.from || '') && ISO_DAY.test(s.to || '') && s.to > s.from && !isNaN(daysBetween_(s.from, s.to)); }).map(function (s) {
    return { key: s.key, roomId: s.roomId, from: s.from, to: s.to, text: String(s.text || ''), who: String(s.who || ''), pax: String(s.pax || ''), ref: String(s.ref || ''), src: s.src, notes: (s.notes || []).map(String) };
  });
  var failed = [];
  var rebuilt = 0, pending = 0;
  var tabs = layoutTables_(today, rooms, stays);
  TABLE_TABS.forEach(function (name) {
    var sig = digest_({ v: SCRIPT_VERSION, t: tabs[name], today: today, rooms: rooms.length });
    var sheet = ss.getSheetByName(name);
    if (sheet && props.getProperty('h:' + name) === sig) return;
    try {
      if (!sheet) sheet = ss.insertSheet(name);
      drawTables_(sheet, name, tabs[name], today);
      props.setProperty('h:' + name, sig);
      rebuilt++;
    } catch (err) { failed.push(name + ' (' + STEP.at + '): ' + (err && err.message ? err.message : err)); }
  });
  var movable = Array.isArray(body.movable) ? body.movable.filter(function (m) { return m && typeof m.id === 'string' && ISO_DAY.test(m.from || '') && ISO_DAY.test(m.to || ''); }).slice(0, 300) : null;
  if (movable) {
    var msig = digest_({ v: SCRIPT_VERSION, m: movable, today: today });
    var msheet = ss.getSheetByName(MOVE_TAB);
    if (!msheet || props.getProperty('h:' + MOVE_TAB) !== msig) {
      try {
        if (!msheet) msheet = ss.insertSheet(MOVE_TAB);
        drawMove_(msheet, movable, today);
        props.setProperty('h:' + MOVE_TAB, msig);
        rebuilt++;
      } catch (err) { failed.push(MOVE_TAB + ' (' + STEP.at + '): ' + (err && err.message ? err.message : err)); }
    }
  }
  months.forEach(function (month) {
    var name = tabName_(month), lay = layoutMonth_(month, rooms, stays);
    var sig = digest_({ v: SCRIPT_VERSION, lay: lay, rooms: rooms.map(function (r) { return r.name; }), today: today.slice(0, 7) === month ? today : '' });
    var sheet = ss.getSheetByName(name);
    if (sheet && props.getProperty('h:' + name) === sig) return;
    if (Date.now() - started > CONFIG.TIME_BUDGET_MS) { pending++; return; }
    try {
      if (!sheet) sheet = ss.insertSheet(name, tabIndex_(ss, month));
      draw_(sheet, month, lay, today);
      props.setProperty('h:' + name, sig);
      rebuilt++;
    } catch (err) { failed.push(name + ' (' + STEP.at + '): ' + (err && err.message ? err.message : err)); }
  });
  try { tidy_(ss); frontTabs_(ss); } catch (err) { /* the order of the tabs is not worth failing for */ }
  if (failed.length) return { ok: false, error: ('Could not draw ' + failed.slice(0, 2).join(' | ')).slice(0, 300), rebuilt: rebuilt, pending: pending, version: SCRIPT_VERSION };
  return { ok: true, rebuilt: rebuilt, pending: pending, version: SCRIPT_VERSION };
}

/** Where a new month tab goes: after the earlier months, before the later ones. */
function tabIndex_(ss, month) {
  var sheets = ss.getSheets(), idx = 0;
  for (var i = 0; i < sheets.length; i++) {
    var m = /^([A-Z]+) (\d{4})$/.exec(sheets[i].getName());
    var k = m ? MONTH_NAMES.indexOf(m[1]) : -1;
    if (k >= 0) { var t = m[2] + '-' + pad2_(k + 1); if (t < month) idx = i + 1; }
  }
  return idx;
}

/** The three table tabs go first, in this order. */
function frontTabs_(ss) {
  TABLE_TABS.concat([MOVE_TAB]).forEach(function (name, i) { var sh = ss.getSheetByName(name); if (sh) { ss.setActiveSheet(sh); ss.moveActiveSheet(i + 1); } });
}

/** Tables one under another on one tab: a title, a note, a coloured header row, then a row per booking. */
function drawTables_(sheet, tabTitle, tables, today) {
  STEP.at = 'clearing';
  var C = CONFIG.COLORS, width = 1;
  tables.forEach(function (t) { width = Math.max(width, t.head.length); });
  var height = 3; tables.forEach(function (t) { height += 3 + Math.max(1, t.rows.length) + 1; });
  var f = sheet.getFilter(); if (f) f.remove();
  sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).breakApart();
  sheet.clear(); sheet.clearNotes();
  if (sheet.getMaxColumns() < width) sheet.insertColumnsAfter(sheet.getMaxColumns(), width - sheet.getMaxColumns());
  if (sheet.getMaxRows() < height) sheet.insertRowsAfter(sheet.getMaxRows(), height - sheet.getMaxRows());
  var values = [], fmt = [];
  for (var r = 0; r < height; r++) values.push(new Array(width).fill(''));
  values[0][0] = tabTitle === 'TODAY' ? 'Today: ' + nice_(today) : tabTitle;
  values[1][0] = 'Updated ' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'EEE d MMM, HH:mm') + '. The site writes this sheet: do not type here, it is replaced when bookings change.';
  var row = 3;
  tables.forEach(function (t) {
    values[row][0] = t.title; if (t.note) values[row + 1][0] = t.note;
    var headRow = row + 2;
    t.head.forEach(function (h, i) { values[headRow][i] = h; });
    t.rows.forEach(function (rw, i) { rw.forEach(function (v, j) { values[headRow + 1 + i][j] = v; }); });
    fmt.push({ title: row, headRow: headRow, n: t.rows.length, cols: t.head.length, tone: t.tone, single: t.head.length === 1 });
    row = headRow + Math.max(1, t.rows.length) + 2;
  });
  STEP.at = 'writing the values';
  sheet.getRange(1, 1, height, width).setNumberFormat('@').setValues(values).setFontSize(10).setFontFamily(CONFIG.FONT).setFontColor(C.ink).setVerticalAlignment('middle').setWrap(true);
  sheet.getRange(1, 1, 1, width).merge().setBackground(C.head).setFontColor(C.headText).setFontSize(15).setFontWeight('bold').setBorder(null, null, true, null, null, null, C.accent, SpreadsheetApp.BorderStyle.SOLID_THICK);
  sheet.getRange(2, 1, 1, width).merge().setFontColor('#666666').setFontStyle('italic').setFontSize(9);
  sheet.setRowHeight(1, 34);
  STEP.at = 'formatting the tables';
  fmt.forEach(function (m) {
    sheet.getRange(m.title + 1, 1, 1, width).setFontSize(12).setFontWeight('bold').setFontColor(C.head);
    sheet.getRange(m.title + 2, 1, 1, width).merge().setFontColor('#555555').setFontStyle('italic');
    sheet.getRange(m.headRow + 1, 1, 1, m.cols).setBackground(C.head2).setFontColor(C.headText).setFontWeight('bold').setBorder(null, null, true, null, null, null, C.accent, SpreadsheetApp.BorderStyle.SOLID_THICK);
    if (m.n) {
      var body = sheet.getRange(m.headRow + 2, 1, m.n, m.cols);
      var bgs = []; for (var i = 0; i < m.n; i++) { var c = m.tone[i] || (i % 2 ? C.band : '#ffffff'); bgs.push(new Array(m.cols).fill(c)); }
      body.setBackgrounds(bgs);
      for (var j = 0; j < m.n; j++) if (m.tone[j] === C.collision) sheet.getRange(m.headRow + 2 + j, 1, 1, m.cols).setFontColor(C.collisionText).setFontWeight('bold');
      sheet.getRange(m.headRow + 1, 1, m.n + 1, m.cols).setBorder(true, true, true, true, true, true, C.line, SpreadsheetApp.BorderStyle.SOLID);
      if (m.single) sheet.getRange(m.headRow + 2, 1, 1, width).merge();
    } else sheet.getRange(m.headRow + 1, 1, 1, m.cols).setBorder(true, true, true, true, true, true, C.line, SpreadsheetApp.BorderStyle.SOLID);
  });
  STEP.at = 'filter and widths';
  if (tabTitle === 'ALL BOOKINGS' && fmt[0].n) sheet.getRange(fmt[0].headRow + 1, 1, fmt[0].n + 1, fmt[0].cols).createFilter();
  var widths = tabTitle === 'ALL BOOKINGS' ? [210, 260, 90, 90, 90, 60, 100, 90, 100, 300] : tabTitle === 'COLLISIONS' ? [210, 260, 90, 90, 100, 380, 420] : [210, 240, 100, 90, 90, 90, 300];
  widths.forEach(function (w, i) { if (i < width) sheet.setColumnWidth(i + 1, w); });
  try { sheet.setFrozenRows(tabTitle === 'ALL BOOKINGS' ? fmt[0].headRow + 1 : 2); } catch (err) { /* not worth failing the run */ }
}

/** The tab where staff move a stay: pick a room in the yellow column and the site moves it. Only that column can be typed in. */
function drawMove_(sheet, rows, today) {
  var C = CONFIG.COLORS, n = rows.length, width = 9;
  STEP.at = 'move tab: clearing';
  sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).breakApart();
  sheet.clear(); sheet.clearNotes();
  if (sheet.getMaxColumns() < width) sheet.insertColumnsAfter(sheet.getMaxColumns(), width - sheet.getMaxColumns());
  var height = MOVE_FIRST - 1 + Math.max(1, n);
  if (sheet.getMaxRows() < height) sheet.insertRowsAfter(sheet.getMaxRows(), height - sheet.getMaxRows());
  var values = [];
  for (var r = 0; r < height; r++) values.push(new Array(width).fill(''));
  values[0][0] = 'Move a stay to another room';
  values[1][0] = 'Pick a room in the yellow column. The site checks it is free, moves the stay on every tab and the calendar, and answers in the Result column. Stays in a collision are first. This does not change the booking sheets: change the room there too.';
  ['Room now', 'Guest / details', 'Check-in', 'Check-out', 'Source', 'Move to (pick a room)', 'Result', 'id', 'rooms'].forEach(function (h, i) { values[2][i] = h; });
  rows.forEach(function (m, i) {
    var o = (m.options || []).map(function (x) { return { id: String(x.id), name: String(x.name) }; });
    values[MOVE_FIRST - 1 + i] = [m.room || '', m.label || '', nice_(m.from), nice_(m.to), SOURCE_NAMES[m.src] || m.src || '', '', o.length ? '' : (m.clash ? 'No other room is free for all these nights' : ''), m.id, JSON.stringify(o)];
  });
  STEP.at = 'move tab: writing';
  sheet.getRange(1, 1, height, width).setNumberFormat('@').setValues(values).setFontSize(10).setFontFamily(CONFIG.FONT).setFontColor(C.ink).setVerticalAlignment('middle').setWrap(true);
  sheet.getRange(1, 1, 1, MOVE_RESULT).merge().setBackground(C.head).setFontColor(C.headText).setFontSize(15).setFontWeight('bold');
  sheet.getRange(2, 1, 1, MOVE_RESULT).merge().setFontColor('#555555').setFontStyle('italic').setFontSize(9);
  sheet.getRange(3, 1, 1, MOVE_RESULT).setBackground(C.head2).setFontColor(C.headText).setFontWeight('bold').setBorder(null, null, true, null, null, null, C.accent, SpreadsheetApp.BorderStyle.SOLID_THICK);
  STEP.at = 'move tab: rows';
  if (n) {
    var bg = [], font = [];
    rows.forEach(function (m, i) { bg.push(new Array(MOVE_RESULT).fill(m.clash ? C.collision : (i % 2 ? C.band : '#ffffff'))); });
    sheet.getRange(MOVE_FIRST, 1, n, MOVE_RESULT).setBackgrounds(bg);
    rows.forEach(function (m, i) {
      var row = MOVE_FIRST + i, o = JSON.parse(values[row - 1][MOVE_OPTS - 1] || '[]');
      if (m.clash) sheet.getRange(row, 1, 1, MOVE_RESULT).setFontColor(C.collisionText).setFontWeight('bold');
      var cell = sheet.getRange(row, MOVE_COL);
      cell.setBackground(C.booked).setFontColor(C.ink).setFontWeight('bold');
      if (o.length) cell.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(o.map(function (x) { return x.name; }), true).setAllowInvalid(false).build());
    });
    sheet.getRange(3, 1, n + 1, MOVE_RESULT).setBorder(true, true, true, true, true, true, C.line, SpreadsheetApp.BorderStyle.SOLID);
  }
  STEP.at = 'move tab: sizes';
  [150, 240, 90, 90, 100, 230, 300].forEach(function (w, i) { sheet.setColumnWidth(i + 1, w); });
  sheet.setRowHeight(1, 34);
  try { sheet.hideColumns(MOVE_ID, 2); } catch (err) { /* the helper columns just stay visible */ }
  try { sheet.setFrozenRows(3); } catch (err) { /* not worth failing */ }
  try { lockMoveTab_(sheet, n); } catch (err) { /* protection needs the owner; editing still works */ }
}

/** Only the "Move to" column can be typed in on this tab. */
function lockMoveTab_(sheet, n) {
  sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(function (p) { if (p.getDescription() === 'Atelevi board') p.remove(); });
  var p = sheet.protect().setDescription('Atelevi board');
  if (n) p.setUnprotectedRanges([sheet.getRange(MOVE_FIRST, MOVE_COL, n, 1)]);
}

/**
 * Runs when someone edits the sheet (installed once by setupEditing). A room picked on the MOVE A STAY tab is sent to the site,
 * which moves the stay and answers; the answer is written next to the row.
 */
function onBoardEdit(e) {
  var sh = e && e.range && e.range.getSheet();
  if (!sh) return;
  if (sh.getName() === MOVE_TAB) return moveTabEdit_(e, sh);
  var m = /^([A-Z]+) (\d{4})$/.exec(sh.getName()), k = m ? MONTH_NAMES.indexOf(m[1]) : -1;
  if (k >= 0) return gridEdit_(e, sh, m[2] + '-' + pad2_(k + 1));
}

/** The site's answer to one edit. */
function askSite_(path, payload) {
  try {
    var res = UrlFetchApp.fetch(CONFIG.SITE_URL.replace(/\/+$/, '') + path, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify(payload) });
    var data = {}; try { data = JSON.parse(res.getContentText()); } catch (err) { data = {}; }
    return res.getResponseCode() === 200 && data.ok ? { ok: true, text: data.text || 'Done.' } : { ok: false, text: data.message || data.error || ('The site did not accept it (' + res.getResponseCode() + ').') };
  } catch (err) { return { ok: false, text: /permission/i.test(String(err)) ? 'The script is not allowed to contact the site yet. In the script editor choose setupEditing, press Run, and allow the permissions it asks for.' : 'Could not reach the site: ' + String(err && err.message ? err.message : err).slice(0, 120) }; }
}

/**
 * Someone typed in a month tab. One cell at a time: a new stay in an empty cell (add ">3" for three nights), new words in a booked cell,
 * a cleared booked cell (removes the stay), or a stay cut and pasted into another room's column (a move). The site records it and the tab is
 * redrawn within a minute. When the site refuses, the cell goes back to what it was and the reason is shown.
 */
function gridEdit_(e, sh, month) {
  var r = e.range;
  if (r.getNumColumns() > 1) { SpreadsheetApp.getActive().toast('Edit one room column at a time.', 'Atelevi board', 6); return; }
  var col = r.getColumn(), row = r.getRow();
  if (col < 2 || row < 4) return;
  var date = addDays_(month + '-01', row - 4);
  if (date.slice(0, 7) !== month) return; // the notes under the last day
  var header = String(sh.getRange(3, col).getValue() || '');
  if (!header) return;
  var room = header.replace(/\s*\(also booked\)\s*$/, '').trim(), lane = /\(also booked\)\s*$/.test(header);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { SpreadsheetApp.getActive().toast('The board is being updated. Try that edit again in a minute.', 'Atelevi board', 8); return; }
  try {
    var oldText = e.oldValue === undefined || e.oldValue === null ? '' : String(e.oldValue);
    var newText = String(sh.getRange(row, col).getValue() || '').trim();
    // Deleting a stay that spans several nights clears a merged range, and Google then gives no old text (it only does for a single cell).
    // That is still a delete: the site finds the stay by the room and the first night that was cleared.
    var clearedRange = newText === '' && e.oldValue === undefined && r.getNumRows() > 1;
    if (oldText.trim() === newText && !clearedRange) return;
    var by = (e.user && e.user.getEmail && e.user.getEmail()) || 'staff';
    var out = askSite_('/api/staff/board-edit', { key: CONFIG.EDIT_KEY, date: date, room: room, lane: lane, oldText: oldText, newText: newText, rows: r.getNumRows(), by: by });
    if (!out.ok) {
      // put the cell back as it was, so the board never shows something the site did not accept
      if (oldText) sh.getRange(row, col).setValue(oldText); else sh.getRange(row, col).clearContent();
    }
    SpreadsheetApp.getActive().toast(out.text.slice(0, 250), out.ok ? 'Saved. The board updates within a minute.' : 'Not saved', out.ok ? 8 : 12);
  } finally { lock.releaseLock(); }
}

/** A room picked on the MOVE A STAY tab is sent to the site, which moves the stay and answers; the answer is written next to the row. */
function moveTabEdit_(e, sh) {
  var first = e.range.getRow(), last = Math.min(e.range.getLastRow(), first + 19);
  if (e.range.getColumn() > MOVE_COL || e.range.getLastColumn() < MOVE_COL) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { if (first >= MOVE_FIRST) sh.getRange(first, MOVE_RESULT).setValue('The board is being updated. Pick the room again in a minute.'); return; }
  try {
    var by = (e.user && e.user.getEmail && e.user.getEmail()) || 'staff';
    for (var row = Math.max(first, MOVE_FIRST); row <= last; row++) {
      var pick = String(sh.getRange(row, MOVE_COL).getValue() || '').trim();
      if (!pick) continue;
      var out = sh.getRange(row, MOVE_RESULT);
      var id = String(sh.getRange(row, MOVE_ID).getValue() || ''), opts = [];
      try { opts = JSON.parse(sh.getRange(row, MOVE_OPTS).getValue() || '[]'); } catch (err) { opts = []; }
      var hit = opts.filter(function (o) { return o.name === pick; })[0];
      if (!id || !hit) { out.setValue('Pick a room from the list.'); sh.getRange(row, MOVE_COL).clearContent(); continue; }
      out.setValue('Moving…'); SpreadsheetApp.flush();
      var res = askSite_('/api/staff/board-move', { key: CONFIG.EDIT_KEY, id: id, toRoom: hit.id, by: by });
      out.setValue((res.ok ? '✓ ' + res.text + ' The board updates within a minute.' : '✗ ' + res.text).slice(0, 300));
      sh.getRange(row, MOVE_COL).clearContent();
    }
  } finally { lock.releaseLock(); }
}

/**
 * Run this once from the editor (Run > setupEditing) after filling in SITE_URL and EDIT_KEY. It reaches the site (this is what makes Google
 * ask you to allow the script to connect to an external service) and installs the edit trigger.
 */
function setupEditing() {
  if (!CONFIG.EDIT_KEY) throw new Error('Paste the edit key into EDIT_KEY first (the site shows it under Staff board > Editing in the sheet).');
  var res = UrlFetchApp.fetch(CONFIG.SITE_URL.replace(/\/+$/, '') + '/api/health', { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('The site did not answer (' + res.getResponseCode() + '). Check SITE_URL.');
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'onBoardEdit') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('onBoardEdit').forSpreadsheet(spreadsheet_()).onEdit().create();
  return 'Editing is on. The site answered and the edit trigger is installed.';
}

/**
 * Run this when edits in the month tabs do not stick. It reports, in order: is the edit trigger installed, is the key pasted,
 * does the site answer, and does it accept the key. Read the result under View > Logs (or the message that pops up).
 */
function checkEditing() {
  var lines = [];
  var trig = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'onBoardEdit'; }).length;
  lines.push(trig ? 'OK: the edit trigger is installed.' : 'PROBLEM: the edit trigger is not installed. Run setupEditing once.');
  lines.push(CONFIG.EDIT_KEY ? 'OK: an edit key is pasted in the script.' : 'PROBLEM: EDIT_KEY is empty. Paste the key from the site (Staff board > Editing in the sheet).');
  if (CONFIG.EDIT_KEY) {
    var r = askSite_('/api/staff/board-ping', { key: CONFIG.EDIT_KEY });
    lines.push(r.ok ? 'OK: the site answered and accepted the key.' : 'PROBLEM: ' + r.text);
  }
  var out = lines.join('\n'); Logger.log(out);
  try { SpreadsheetApp.getActive().toast(out.replace(/\n/g, '  '), 'Atelevi board', 20); } catch (err) { /* not opened from the sheet */ }
  return out;
}

/** The empty "Sheet1" a new spreadsheet starts with is removed once there is a month tab. */
function tidy_(ss) {
  var sheets = ss.getSheets();
  if (sheets.length < 2) return;
  sheets.forEach(function (s) { if (/^(Sheet|Sheet1|Sheet 1)$/i.test(s.getName()) && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s); });
}

function draw_(sheet, month, lay, today) {
  STEP.at = 'clearing';
  var C = CONFIG.COLORS, nCols = 1 + lay.cols.length, headRows = 3, nRows = headRows + lay.days + 3;
  // start clean: merges, notes, content, formats
  sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).breakApart();
  sheet.clear(); sheet.clearNotes();
  if (sheet.getMaxColumns() < nCols) sheet.insertColumnsAfter(sheet.getMaxColumns(), nCols - sheet.getMaxColumns());
  if (sheet.getMaxRows() < nRows) sheet.insertRowsAfter(sheet.getMaxRows(), nRows - sheet.getMaxRows());
  STEP.at = 'filling the cells';
  var values = [], colors = [];
  for (var r = 0; r < nRows; r++) { values.push(new Array(nCols).fill('')); colors.push(new Array(nCols).fill(null)); }
  var p = month.split('-'), y = +p[0], m = +p[1];
  values[0][0] = tabName_(month);
  values[0][nCols > 1 ? 1 : 0] = 'Updated ' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'EEE d MMM, HH:mm');
  values[1][nCols > 1 ? 1 : 0] = 'The site writes this sheet: do not type here, it is replaced when bookings change.';
  values[2][0] = 'Date';
  lay.cols.forEach(function (c, i) { values[2][1 + i] = c.header; });
  for (var d = 0; d < lay.days; d++) {
    var iso = addDays_(lay.first, d), wd = dow_(iso);
    values[headRows + d][0] = DAY_NAMES[wd] + ' ' + (d + 1);
    if (iso === today) colors[headRows + d][0] = C.today; else if (wd === 0 || wd === 6) colors[headRows + d][0] = C.weekend;
  }
  var legend = headRows + lay.days + 1;
  values[legend][nCols > 1 ? 1 : 0] = 'Yellow: booked (framed in black). Red: two guests in one room on the same night (point at the cell for details). One merged cell = one stay; the last coloured night is the night before the guest leaves. If editing is on: type a booking in an empty cell (add > 3 for three nights), change or clear a booked cell, or cut a stay into another room.';
  lay.blocks.forEach(function (b) {
    for (var i = 0; i < b.len; i++) { values[headRows + b.row + i][1 + b.col] = i === 0 ? b.text : ''; colors[headRows + b.row + i][1 + b.col] = b.collision ? C.collision : C.booked; }
  });
  STEP.at = 'writing the values';
  var all = sheet.getRange(1, 1, nRows, nCols);
  all.setNumberFormat('@').setValues(values).setFontSize(9).setFontFamily(CONFIG.FONT).setFontColor(C.ink).setVerticalAlignment('top').setWrap(true);
  var bg = colors.map(function (row) { return row.map(function (x) { return x; }); });
  all.setBackgrounds(bg.map(function (row) { return row.map(function (x) { return x || '#ffffff'; }); }));
  // top rows
  STEP.at = 'top rows';
  // Rows that run across the sheet start in column B: a merged cell must not cross the frozen date column (Google refuses to freeze through it)
  var wide = nCols > 1 ? 2 : 1, span = nCols - wide + 1;
  sheet.getRange(1, 1, 1, nCols).setBackground(C.head).setFontColor(C.headText).setFontSize(14).setFontWeight('bold').setVerticalAlignment('middle');
  sheet.getRange(1, wide, 1, span).merge().setFontSize(10).setFontWeight('normal').setHorizontalAlignment('right');
  sheet.getRange(2, wide, 1, span).merge().setFontColor('#666666').setFontStyle('italic');
  sheet.getRange(3, 1, 1, nCols).setBackground(C.head2).setFontColor(C.headText).setFontWeight('bold').setHorizontalAlignment('center').setVerticalAlignment('middle');
  lay.cols.forEach(function (c, i) { if (c.lane > 0) sheet.getRange(3, 2 + i).setBackground(C.collision).setFontColor(C.collisionText); });
  sheet.getRange(legend + 1, wide, 1, span).merge().setFontColor('#666666').setWrap(true);
  STEP.at = 'sizes and borders';
  sheet.setRowHeight(1, 44); sheet.setRowHeight(3, 54); sheet.setRowHeight(legend + 1, 40);
  sheet.setRowHeights(headRows + 1, lay.days, 44);
  sheet.setColumnWidth(1, 80); if (lay.cols.length) sheet.setColumnWidths(2, lay.cols.length, 135);
  sheet.getRange(headRows + 1, 1, lay.days, 1).setFontWeight('bold').setVerticalAlignment('middle').setFontColor(C.ink);
  sheet.getRange(3, 1, 1 + lay.days, nCols).setBorder(true, true, true, true, true, true, C.line, SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange(3, 1, 1, nCols).setBorder(null, null, true, null, null, null, C.accent, SpreadsheetApp.BorderStyle.SOLID_THICK); // the sun under the headings
  STEP.at = 'merging the stays';
  lay.blocks.forEach(function (b) {
    if (!(b.len >= 1)) return;
    var rg = sheet.getRange(headRows + 1 + b.row, 2 + b.col, b.len, 1);
    if (b.len > 1) rg.merge();
    rg.setBorder(true, true, true, true, false, false, '#000000', SpreadsheetApp.BorderStyle.SOLID_MEDIUM); // a black frame round each stay
    if (b.collision) {
      sheet.getRange(headRows + 1 + b.row, 2 + b.col, b.len, 1).setFontColor(C.collisionText).setFontWeight('bold');
      var note = b.notes.length ? '⚠ COLLISION\n' + b.notes.join('\n') : '⚠ COLLISION: another guest is also booked in this room on these nights.';
      sheet.getRange(headRows + 1 + b.row, 2 + b.col).setNote(note);
    }
  });
  sheet.setFrozenRows(3);
  try { sheet.setFrozenColumns(1); } catch (err) { /* the date column then simply scrolls with the rest */ }
}

if (typeof module !== 'undefined') module.exports = { layoutMonth_: layoutMonth_, layoutTables_: layoutTables_, digest_: digest_, tabName_: tabName_, addDays_: addDays_ };
