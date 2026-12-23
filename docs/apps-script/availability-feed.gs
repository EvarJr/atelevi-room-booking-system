/**
 * Atelevi availability feed.
 * Reads the staff booking calendar (dates down the side, rooms across the top, coloured cells = booked)
 * and serves it to the booking site as a plain list: Room, Check-in, Check-out and the Details written in those cells (guest name, pax).
 * The site only reads your sheet, unless a super admin switches on "Write bookings into the sheet": then it fills in the booked
 * rooms' cells (name, pax, reference) and never changes a cell that already has something in it.
 *
 * SET UP: see docs/SUPER-ADMIN.md ("Connect your booking calendar"). Change SECRET below first, and nothing else:
 * the other settings are chosen on the site (Rooms > Availability spreadsheet) and sent with each request.
 * The values below are only the defaults used when the site sends nothing.
 */
var SCRIPT_VERSION = 'feed-2026-12-23-a'; // shown in the ?debug=1 page, so you can tell which code is live

var CONFIG = {
  SECRET: 'CHANGE-THIS-TO-A-LONG-RANDOM-TEXT',
  // The booking calendar to read, when this script lives in a different spreadsheet than the calendar.
  // It is the long text between /d/ and /edit in the calendar's address. Leave empty if the script is inside the calendar itself.
  SOURCE_SHEET_ID: '',
  // Tabs to read. Leave empty to read every tab whose name contains a year (like "2026" or "Jan-Apr 2027").
  TABS: [],
  // false: the last coloured row of a stay is its last NIGHT (guest leaves the next morning).
  // true: the last coloured row is the day the guest LEAVES.
  CHECKOUT_ROW_INCLUDED: false,
  // A cell counts as booked when it has any colour except these.
  FREE_COLORS: ['', '#ffffff', '#fff', 'white'],
  // true: a cell with writing but no colour also counts as booked.
  TEXT_WITHOUT_COLOR_COUNTS: false,
  // Empty: any colour counts as booked. Otherwise only these colours (hex, like '#ff9900').
  BOOKED_COLORS: []
};

var MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
var DATE_LABEL = /^\s*(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\.?\s*(\d{1,2})\s*$/i;

function pad2_(n) { return (n < 10 ? '0' : '') + n; }
function iso_(y, m, d) { return y + '-' + pad2_(m) + '-' + pad2_(d); }
function addDays_(isoDate, n) {
  var p = isoDate.split('-'); var t = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n));
  return iso_(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
function year0(iso) { return +iso.slice(0, 4); }
function text_(v) { return v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim(); }

/**
 * grid: { name, values: [[...]], backgrounds: [[...]], merges: [{row, col, rows, cols}] }   (0-based)
 * Returns { stays: [{room, checkIn, checkOut}], blocks: [{dateCol, firstDate, lastDate, rooms: [...]}] }
 */
function extractStays(grid, baseYear, cfg) {
  var values = grid.values, bgs = grid.backgrounds, merges = grid.merges || [];
  var free = {}; cfg.FREE_COLORS.forEach(function (c) { free[String(c).toLowerCase()] = true; });
  var only = {}, onlyOn = false; (cfg.BOOKED_COLORS || []).forEach(function (c) { only[String(c).toLowerCase()] = true; onlyOn = true; });
  var isBooked = function (color) { return onlyOn ? !!only[color] : !free[color]; };
  var mergeAt = function (r, c) {
    for (var i = 0; i < merges.length; i++) { var m = merges[i]; if (r >= m.row && r < m.row + m.rows && c >= m.col && c < m.col + m.cols) return m; }
    return null;
  };
  var valueAt = function (r, c) { var m = mergeAt(r, c); return text_(m ? values[m.row][m.col] : (values[r] || [])[c]); };
  var colorAt = function (r, c) { var m = mergeAt(r, c); return String((m ? bgs[m.row][m.col] : (bgs[r] || [])[c]) || '').toLowerCase(); };

  // 1. date columns: a column that lists many day labels such as "DEC. 1"
  var byCol = {};
  for (var r = 0; r < values.length; r++) for (var c = 0; c < values[r].length; c++) {
    var mm = DATE_LABEL.exec(text_(values[r][c])); if (!mm) continue;
    var mo = MONTHS.indexOf(mm[1].toUpperCase()) + 1, dy = +mm[2];
    if (dy < 1 || dy > 31) continue;
    (byCol[c] = byCol[c] || []).push({ row: r, month: mo, day: dy });
  }
  var stays = [], blocks = [], layouts = [];
  Object.keys(byCol).forEach(function (key) {
    var dc = +key, cells = byCol[key]; if (cells.length < 10) return;
    // dates with the year worked out (a month that goes back, like Dec then Jan, is the next year)
    var year = baseYear, prev = 0;
    cells.forEach(function (x) { if (prev && x.month < prev - 6) year++; prev = x.month; x.iso = iso_(year, x.month, x.day); });
    // a label for a day the month does not have ("SEP. 31") is not a date: leave it out
    cells = cells.filter(function (x) { var t = new Date(Date.UTC(year0(x.iso), +x.iso.slice(5, 7) - 1, x.day)); return pad2_(t.getUTCMonth() + 1) === x.iso.slice(5, 7) && t.getUTCDate() === x.day; });
    if (cells.length < 10) return;
    // 2. header row: the nearest row above the first date with a name right of the date column
    var hr = -1; for (var up = cells[0].row - 1; up >= Math.max(0, cells[0].row - 8); up--) { if (valueAt(up, dc + 1)) { hr = up; break; } }
    if (hr < 0) return;
    // a coloured spacer column with no room name (like the red one before BIG ROOM) must not end the list: keep reading until 3 blank columns in a row
    var cols = [], blanks = 0; for (var j = dc + 1; j < values[hr].length && blanks < 3; j++) { if (valueAt(hr, j)) { cols.push(j); blanks = 0; } else blanks++; }
    // 3. floor label above the header, so "ROOM 5" on two floors stays two rooms
    var fr = -1; for (var f = hr - 1; f >= Math.max(0, hr - 3); f--) { if (cols.some(function (j) { return valueAt(f, j); })) { fr = f; break; } }
    var rooms = cols.map(function (j) { var h = valueAt(hr, j), fl = fr >= 0 ? valueAt(fr, j) : ''; return { col: j, name: fl ? h + ' (' + fl + ')' : h }; });
    var lastDate = cells[cells.length - 1].iso, past = !!cfg.TODAY && lastDate < cfg.TODAY && !cfg.KEEP_PAST; // KEEP_PAST: the site asks for finished months too, to keep them in the owners' books
    blocks.push({ dateCol: dc, firstDate: cells[0].iso, lastDate: lastDate, past: past, rooms: past ? [] : rooms.map(function (x) { return x.name; }) });
    if (past) return; // a month that is over closes nothing and needs no rooms
    layouts.push({ dateCol: dc, cells: cells, rooms: rooms, grid: grid, valueAt: valueAt, colorAt: colorAt, isBooked: isBooked }); // where bookings can be written (writeBookings_)
    // 4. booked cells -> runs of nights per room
    rooms.forEach(function (room) {
      var runStart = null, last = null, note = '';
      var close = function () {
        if (runStart === null) return;
        var out = cfg.CHECKOUT_ROW_INCLUDED && last > runStart ? last : addDays_(last, 1);
        stays.push({ room: room.name, checkIn: runStart, checkOut: out, note: note }); runStart = null; last = null; note = '';
      };
      cells.forEach(function (x) {
        var text = valueAt(x.row, room.col);
        if (cfg._seen) tally_(cfg._seen, colorAt(x.row, room.col), room.name, x.iso, text, free);
        var booked = isBooked(colorAt(x.row, room.col)) || (cfg.TEXT_WITHOUT_COLOR_COUNTS && text !== '');
        // a new name written inside a run of coloured days is a different family: it starts its own stay
        var other = booked && runStart !== null && note && text && text !== note;
        if (booked && runStart !== null && addDays_(last, 1) === x.iso && !other) { last = x.iso; if (!note) note = text; }
        else { close(); if (booked) { runStart = x.iso; last = x.iso; note = text; } }
      });
      close();
    });
  });
  return { stays: stays, blocks: blocks, layouts: layouts };
}

/** For the colour list on the site: which fill colours the room cells have, how many cells each, and one example. */
function tally_(seen, color, room, iso, text, free) {
  if (!/^#[0-9a-f]{6}$/.test(color) || free[color]) return;
  var c = seen[color] || (seen[color] = { hex: color, count: 0, room: room, date: iso, text: text });
  c.count++; if (!c.text && text) { c.room = room; c.date = iso; c.text = text; }
}

function yearOfTab_(name) { var m = String(name).match(/(20\d\d)(?!.*20\d\d)/); return m ? +m[1] : null; }
function csvCell_(v) { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }

function readGrid_(sheet) {
  var range = sheet.getDataRange();
  return {
    name: sheet.getName(), values: range.getDisplayValues(), backgrounds: range.getBackgrounds(),
    merges: range.getMergedRanges().map(function (m) { return { row: m.getRow() - 1, col: m.getColumn() - 1, rows: m.getNumRows(), cols: m.getNumColumns() }; })
  };
}

/** The site sends its choices as link parameters: checkout=leave, text=1, tabs=2026,Jan-Apr 2027, colors=ff9900,ffff00 */
function settingsFrom_(p) {
  var cfg = JSON.parse(JSON.stringify(CONFIG));
  cfg.TODAY = Utilities.formatDate(new Date(), 'Asia/Manila', 'yyyy-MM-dd');
  if (p.checkout) cfg.CHECKOUT_ROW_INCLUDED = p.checkout === 'leave';
  if (p.past === '1') cfg.KEEP_PAST = true;
  if (p.text) cfg.TEXT_WITHOUT_COLOR_COUNTS = p.text === '1';
  if (p.tabs) cfg.TABS = String(p.tabs).split(',').map(function (t) { return t.trim(); }).filter(Boolean);
  if (p.colors) cfg.BOOKED_COLORS = String(p.colors).split(',').map(function (c) { c = c.trim().replace('#', ''); return /^[0-9a-fA-F]{6}$/.test(c) ? '#' + c.toLowerCase() : ''; }).filter(Boolean);
  return cfg;
}

function openSource_() { return CONFIG.SOURCE_SHEET_ID ? SpreadsheetApp.openById(CONFIG.SOURCE_SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet(); }

function build_(cfg) {
  var out = { stays: [], blocks: [], tabs: [] };
  var ss = openSource_();
  out.source = ss.getName();
  ss.getSheets().forEach(function (sh) {
    var name = sh.getName(); var year = yearOfTab_(name);
    var wanted = cfg.TABS.length ? cfg.TABS.indexOf(name) >= 0 : year !== null;
    if (!wanted) return;
    var r = extractStays(readGrid_(sh), year || new Date().getFullYear(), cfg);
    out.tabs.push(name); out.stays = out.stays.concat(r.stays); out.blocks = out.blocks.concat(r.blocks.map(function (b) { b.tab = name; return b; }));
  });
  return out;
}

/** The list the site reads. Rooms with no bookings are listed with blank dates, and "@covered" rows say which dates the calendar has been prepared for. */
function feedLines_(res) {
  var seen = {}; res.stays.forEach(function (s) { seen[s.room] = true; });
  var empty = []; res.blocks.forEach(function (b) { b.rooms.forEach(function (r) { if (!seen[r]) { seen[r] = true; empty.push([r, '', '', '']); } }); });
  var covered = res.blocks.filter(function (b) { return !b.past; }).map(function (b) { return ['@covered', b.firstDate, addDays_(b.lastDate, 1), '']; });
  var rows = res.stays.map(function (s) { return [s.room, s.checkIn, s.checkOut, s.note || '']; }).concat(empty).concat(covered);
  return ['Room,Check-in,Check-out,Details'].concat(rows.map(function (row) { return row.map(csvCell_).join(','); }));
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (!CONFIG.SECRET || CONFIG.SECRET.indexOf('CHANGE-THIS') === 0 || p.key !== CONFIG.SECRET) return ContentService.createTextOutput('forbidden');
  var cfg = settingsFrom_(p);
  if (p.scan === 'colors') { // every colour the calendar uses, for the "Colours that mean booked" picker on the site
    cfg._seen = {}; cfg.BOOKED_COLORS = [];
    try { build_(cfg); } catch (err) { return ContentService.createTextOutput('error: ' + (err && err.message ? err.message : err)); }
    var list = Object.keys(cfg._seen).map(function (k) { return cfg._seen[k]; }).sort(function (a, b) { return b.count - a.count; }).slice(0, 30);
    return ContentService.createTextOutput(JSON.stringify({ version: SCRIPT_VERSION, colors: list })).setMimeType(ContentService.MimeType.JSON);
  }
  var cache = CacheService.getScriptCache(), cacheKey = p.debug ? null : 'feed-v3-' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify([cfg.KEEP_PAST, cfg.CHECKOUT_ROW_INCLUDED, cfg.TEXT_WITHOUT_COLOR_COUNTS, cfg.TABS, cfg.BOOKED_COLORS])));
  var hit = cacheKey && cache.get(cacheKey); if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.CSV);
  var res;
  try { res = build_(cfg); } catch (err) { return ContentService.createTextOutput('error: ' + (err && err.message ? err.message : err)); }
  if (p.debug) return ContentService.createTextOutput(JSON.stringify({ version: SCRIPT_VERSION, source: res.source, tabs: res.tabs, blocks: res.blocks, stays: res.stays.length }, null, 1)).setMimeType(ContentService.MimeType.TEXT);
  var lines = feedLines_(res);
  var body = lines.join('\n'); try { cache.put(cacheKey, body, 45); } catch (err) {}
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.CSV);
}

// ---------- bookings written into the sheet ----------
// The site (when a super admin switches it on) sends the bookings staff marked Booked: { bookings: [{ref, room, checkIn, checkOut, text}], remove: [ref, ...] }.
// For each one the room's cells for those nights get the text and the booked colour, like staff do by hand. A cell that already has
// anything in it is never overwritten: that booking is reported back as a conflict. Only cells holding a BQ- reference are ever cleared.
var WRITE_COLOR = '#ff9900';

function setCells_(l, col, rows, text, color) {
  var g = l.grid, first = rows[0];
  var ms = g.merges; // changed in place: the readers in extractStays hold this same list
  for (var i = ms.length - 1; i >= 0; i--) { var m = ms[i]; if (m.col === col && rows.some(function (r) { return r >= m.row && r < m.row + m.rows; })) ms.splice(i, 1); }
  rows.forEach(function (r) { g.values[r][col] = text; g.backgrounds[r][col] = color; });
  if (text !== '' && rows.length > 1) ms.push({ row: first, col: col, rows: rows.length, cols: 1 });
}

function runsOf_(rows) { // [3,4,5,9] -> [[3,4,5],[9]]
  var out = [], cur = [];
  rows.slice().sort(function (a, b) { return a - b; }).forEach(function (r) { if (cur.length && r !== cur[cur.length - 1] + 1) { out.push(cur); cur = []; } cur.push(r); });
  if (cur.length) out.push(cur);
  return out;
}

function writeBookings_(ss, body, cfg) {
  var layouts = [];
  ss.getSheets().forEach(function (sh) {
    var name = sh.getName(), year = yearOfTab_(name);
    if (cfg.TABS.length ? cfg.TABS.indexOf(name) < 0 : year === null) return;
    extractStays(readGrid_(sh), year || new Date().getFullYear(), cfg).layouts.forEach(function (l) { l.sheet = sh; layouts.push(l); });
  });
  var color = (cfg.BOOKED_COLORS && cfg.BOOKED_COLORS[0]) || WRITE_COLOR;
  var found = function (ref) { // every place this reference is written now
    var out = [];
    layouts.forEach(function (l, k) { l.rooms.forEach(function (room) {
      var rows = l.cells.filter(function (x) { return l.valueAt(x.row, room.col).indexOf(ref) >= 0; }).map(function (x) { return x.row; });
      if (rows.length) out.push({ k: k, l: l, col: room.col, rows: rows });
    }); });
    return out;
  };
  var clear = function (f) {
    runsOf_(f.rows).forEach(function (run) {
      var rg = f.l.sheet.getRange(run[0] + 1, f.col + 1, run.length, 1); rg.breakApart(); rg.clearContent(); rg.setBackground(null);
      setCells_(f.l, f.col, run, '', '');
    });
  };

  var removed = [], results = [];
  (body.remove || []).forEach(function (ref) { if (/^BQ-[A-Z0-9]+$/.test(ref)) { found(ref).forEach(clear); removed.push(ref); } });

  (body.bookings || []).forEach(function (b) {
    var say = function (status, detail) { results.push({ ref: b.ref, room: b.room, status: status, detail: detail || '' }); };
    if (!/^BQ-[A-Z0-9]+$/.test(String(b.ref))) return say('bad', 'Not a booking reference.');
    var hasRoom = layouts.some(function (l) { return l.rooms.some(function (r) { return r.name === b.room; }); });
    if (!hasRoom) return say('no-room', 'The sheet has no column for ' + b.room + '.');
    var lastDay = cfg.CHECKOUT_ROW_INCLUDED ? b.checkOut : addDays_(b.checkOut, -1);
    var cells = [], missing = null; // { k, l, col, row, iso }
    for (var d = b.checkIn; d <= lastDay && !missing; d = addDays_(d, 1)) {
      var hit = null;
      layouts.forEach(function (l, k) {
        if (hit) return;
        var room = l.rooms.filter(function (r) { return r.name === b.room; })[0]; if (!room) return;
        var cell = l.cells.filter(function (x) { return x.iso === d; })[0]; if (cell) hit = { k: k, l: l, col: room.col, row: cell.row, iso: d };
      });
      if (hit) cells.push(hit); else missing = d;
    }
    if (missing) return say('no-dates', 'The sheet has no row for ' + missing + ' yet. Add that month to the sheet first.');

    var want = {}; cells.forEach(function (c) { want[c.k + ':' + c.col + ':' + c.row] = c; });
    var have = {}; found(b.ref).forEach(function (f) { f.rows.forEach(function (r) { have[f.k + ':' + f.col + ':' + r] = f; }); });
    var same = Object.keys(want).length === Object.keys(have).length && Object.keys(want).every(function (key) { return have[key] && cells.filter(function (c) { return c.k + ':' + c.col + ':' + c.row === key; })[0].l.valueAt(want[key].row, want[key].col) === b.text; });
    if (same) return say('present');
    found(b.ref).forEach(clear); // the dates, room or guest changed: take the old entry out first

    for (var i = 0; i < cells.length; i++) {
      var c = cells[i], v = c.l.valueAt(c.row, c.col), bg = c.l.colorAt(c.row, c.col);
      if (v !== '' || c.l.isBooked(bg)) return say('conflict', 'The sheet already has ' + (v !== '' ? '"' + v.slice(0, 40) + '"' : 'a coloured cell') + ' on ' + c.iso + '. Nothing was changed.');
    }
    // group by sheet column and contiguous rows, then write
    var groups = {};
    cells.forEach(function (c) { var key = c.k + ':' + c.col; (groups[key] = groups[key] || { l: c.l, col: c.col, rows: [] }).rows.push(c.row); });
    Object.keys(groups).forEach(function (key) {
      var g = groups[key];
      runsOf_(g.rows).forEach(function (run) {
        var rg = g.l.sheet.getRange(run[0] + 1, g.col + 1, run.length, 1);
        if (run.length > 1) { rg.breakApart(); rg.merge(); }
        rg.setValue(b.text); rg.setBackground(color); rg.setHorizontalAlignment('center'); rg.setVerticalAlignment('middle'); rg.setWrap(true);
        setCells_(g.l, g.col, run, b.text, color);
      });
    });
    say('written');
  });
  return { ok: true, results: results, removed: removed };
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function doPost(e) {
  var p = (e && e.parameter) || {};
  if (!CONFIG.SECRET || CONFIG.SECRET.indexOf('CHANGE-THIS') === 0 || p.key !== CONFIG.SECRET) return ContentService.createTextOutput('forbidden');
  var lock = LockService.getScriptLock();
  try {
    if (!lock.tryLock(20000)) return json_({ ok: false, error: 'The sheet is busy. Try again in a minute.' });
    return json_(writeBookings_(openSource_(), JSON.parse(e.postData.contents), settingsFrom_(p)));
  } catch (err) {
    return json_({ ok: false, error: 'script error: ' + String(err && err.message || err).slice(0, 160) });
  } finally { try { lock.releaseLock(); } catch (x) { /* not held */ } }
}

if (typeof module !== 'undefined') module.exports = { extractStays: extractStays, feedLines_: feedLines_, writeBookings_: writeBookings_, CONFIG: CONFIG };
