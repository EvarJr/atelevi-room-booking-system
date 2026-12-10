/**
 * Atelevi availability feed.
 * Reads the staff booking calendar (dates down the side, rooms across the top, coloured cells = booked)
 * and serves it to the booking site as a plain list: Room, Check-in, Check-out and the Details written in those cells (guest name, pax).
 * The site never writes to your sheet, and this script never changes it.
 *
 * SET UP: see docs/SUPER-ADMIN.md ("Connect your booking calendar"). Change SECRET below first, and nothing else:
 * the other settings are chosen on the site (Rooms > Availability spreadsheet) and sent with each request.
 * The values below are only the defaults used when the site sends nothing.
 */
var SCRIPT_VERSION = 'feed-2026-12-11-a'; // shown in the ?debug=1 page, so you can tell which code is live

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
  var stays = [], blocks = [];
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
    var lastDate = cells[cells.length - 1].iso, past = !!cfg.TODAY && lastDate < cfg.TODAY;
    blocks.push({ dateCol: dc, firstDate: cells[0].iso, lastDate: lastDate, past: past, rooms: past ? [] : rooms.map(function (x) { return x.name; }) });
    if (past) return; // a month that is over closes nothing and needs no rooms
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
        var booked = isBooked(colorAt(x.row, room.col)) || (cfg.TEXT_WITHOUT_COLOR_COUNTS && text !== '');
        // a new name written inside a run of coloured days is a different family: it starts its own stay
        var other = booked && runStart !== null && note && text && text !== note;
        if (booked && runStart !== null && addDays_(last, 1) === x.iso && !other) { last = x.iso; if (!note) note = text; }
        else { close(); if (booked) { runStart = x.iso; last = x.iso; note = text; } }
      });
      close();
    });
  });
  return { stays: stays, blocks: blocks };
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
  if (p.text) cfg.TEXT_WITHOUT_COLOR_COUNTS = p.text === '1';
  if (p.tabs) cfg.TABS = String(p.tabs).split(',').map(function (t) { return t.trim(); }).filter(Boolean);
  if (p.colors) cfg.BOOKED_COLORS = String(p.colors).split(',').map(function (c) { c = c.trim().replace('#', ''); return /^[0-9a-fA-F]{6}$/.test(c) ? '#' + c.toLowerCase() : ''; }).filter(Boolean);
  return cfg;
}

function build_(cfg) {
  var out = { stays: [], blocks: [], tabs: [] };
  var ss = CONFIG.SOURCE_SHEET_ID ? SpreadsheetApp.openById(CONFIG.SOURCE_SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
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
  var cache = CacheService.getScriptCache(), cacheKey = p.debug ? null : 'feed-v2-' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify([cfg.CHECKOUT_ROW_INCLUDED, cfg.TEXT_WITHOUT_COLOR_COUNTS, cfg.TABS, cfg.BOOKED_COLORS])));
  var hit = cacheKey && cache.get(cacheKey); if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.CSV);
  var res;
  try { res = build_(cfg); } catch (err) { return ContentService.createTextOutput('error: ' + (err && err.message ? err.message : err)); }
  if (p.debug) return ContentService.createTextOutput(JSON.stringify({ version: SCRIPT_VERSION, source: res.source, tabs: res.tabs, blocks: res.blocks, stays: res.stays.length }, null, 1)).setMimeType(ContentService.MimeType.TEXT);
  var lines = feedLines_(res);
  var body = lines.join('\n'); try { cache.put(cacheKey, body, 45); } catch (err) {}
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.CSV);
}

if (typeof module !== 'undefined') module.exports = { extractStays: extractStays, feedLines_: feedLines_, CONFIG: CONFIG };
