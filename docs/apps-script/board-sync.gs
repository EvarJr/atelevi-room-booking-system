/**
 * Atelevi staff board.
 * Lives inside a NEW, empty Google Sheet. The booking site sends it every booking (the site, the booking sheet, the second sheet)
 * and this script draws them like the booking sheet: dates down the side, rooms across the top, one tab per month.
 *   - a booked room is coloured and holds the guest details; the nights of one stay are merged into ONE cell
 *   - a room with two different guests on the same night turns red and gets a note saying what collides
 *   - a second guest in the same room on the same night gets an extra column next to the room, marked in red
 * The site rewrites this sheet. Do not type in it: whatever is typed in a month tab is replaced the next time that month changes.
 * Month tabs that are in the past are not touched, so they stay as the history of what was booked.
 *
 * SET UP: see docs/BOARD.md. Change SECRET below first, and nothing else.
 */
var SCRIPT_VERSION = 'board-2026-12-14-a'; // shown when you open the link with &debug=1

var CONFIG = {
  SECRET: 'CHANGE-THIS-TO-A-LONG-RANDOM-TEXT',
  // Leave empty: the script lives in the sheet it draws in. Otherwise the long text between /d/ and /edit of that sheet's address.
  SPREADSHEET_ID: '',
  TIMEZONE: 'Asia/Manila',
  // Stop starting new month tabs after this long; the site sends the rest on its next run (a big first run takes a few minutes).
  TIME_BUDGET_MS: 240000,
  COLORS: {
    booked: '#b6d7a8',      // a room with a guest
    collision: '#ea9999',   // two different guests on the same night
    head: '#1f3b4d',        // top rows
    headText: '#ffffff',
    weekend: '#f3f3f3',
    today: '#ffe599',
    line: '#b7b7b7'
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

/** A short fingerprint of what one tab should show; the tab is only redrawn when it changes. */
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

function run_(body) {
  var started = Date.now(), ss = spreadsheet_(), props = PropertiesService.getScriptProperties();
  var months = body.months || [], rooms = body.rooms || [], stays = body.stays || [], today = body.today || '';
  var rebuilt = 0, pending = 0;
  months.forEach(function (month) {
    var name = tabName_(month), lay = layoutMonth_(month, rooms, stays);
    var sig = digest_({ lay: lay, rooms: rooms.map(function (r) { return r.name; }), today: today.slice(0, 7) === month ? today : '' });
    var sheet = ss.getSheetByName(name);
    if (sheet && props.getProperty('h:' + name) === sig) return;
    if (Date.now() - started > CONFIG.TIME_BUDGET_MS) { pending++; return; }
    if (!sheet) sheet = ss.insertSheet(name, tabIndex_(ss, month));
    draw_(sheet, month, lay, today);
    props.setProperty('h:' + name, sig);
    rebuilt++;
  });
  tidy_(ss);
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

/** The empty "Sheet1" a new spreadsheet starts with is removed once there is a month tab. */
function tidy_(ss) {
  var sheets = ss.getSheets();
  if (sheets.length < 2) return;
  sheets.forEach(function (s) { if (/^(Sheet|Sheet1|Sheet 1)$/i.test(s.getName()) && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s); });
}

function draw_(sheet, month, lay, today) {
  var C = CONFIG.COLORS, nCols = 1 + lay.cols.length, headRows = 3, nRows = headRows + lay.days + 3;
  // start clean: merges, notes, content, formats
  sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).breakApart();
  sheet.clear(); sheet.clearNotes();
  if (sheet.getMaxColumns() < nCols) sheet.insertColumnsAfter(sheet.getMaxColumns(), nCols - sheet.getMaxColumns());
  if (sheet.getMaxRows() < nRows) sheet.insertRowsAfter(sheet.getMaxRows(), nRows - sheet.getMaxRows());
  var values = [], colors = [];
  for (var r = 0; r < nRows; r++) { values.push(new Array(nCols).fill('')); colors.push(new Array(nCols).fill(null)); }
  var p = month.split('-'), y = +p[0], m = +p[1];
  values[0][0] = tabName_(month);
  values[1][0] = 'Updated ' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'EEE d MMM, HH:mm') + '. The site writes this sheet: do not type here, it is replaced when bookings change.';
  values[2][0] = 'Date';
  lay.cols.forEach(function (c, i) { values[2][1 + i] = c.header; });
  for (var d = 0; d < lay.days; d++) {
    var iso = addDays_(lay.first, d), wd = dow_(iso);
    values[headRows + d][0] = DAY_NAMES[wd] + ' ' + (d + 1);
    if (iso === today) colors[headRows + d][0] = C.today; else if (wd === 0 || wd === 6) colors[headRows + d][0] = C.weekend;
  }
  var legend = headRows + lay.days + 1;
  values[legend][0] = 'Green: booked. Red: two guests in one room on the same night (point at the cell for details). One merged cell = one stay; the last coloured night is the night before the guest leaves.';
  lay.blocks.forEach(function (b) {
    for (var i = 0; i < b.len; i++) { values[headRows + b.row + i][1 + b.col] = i === 0 ? b.text : ''; colors[headRows + b.row + i][1 + b.col] = b.collision ? C.collision : C.booked; }
  });
  var all = sheet.getRange(1, 1, nRows, nCols);
  all.setValues(values).setFontSize(9).setVerticalAlignment('top').setWrap(true);
  var bg = colors.map(function (row) { return row.map(function (x) { return x; }); });
  all.setBackgrounds(bg.map(function (row) { return row.map(function (x) { return x || '#ffffff'; }); }));
  // top rows
  sheet.getRange(1, 1, 1, nCols).merge().setBackground(C.head).setFontColor(C.headText).setFontSize(14).setFontWeight('bold').setVerticalAlignment('middle');
  sheet.getRange(2, 1, 1, nCols).merge().setFontColor('#666666').setFontStyle('italic');
  sheet.getRange(3, 1, 1, nCols).setBackground(C.head).setFontColor(C.headText).setFontWeight('bold').setHorizontalAlignment('center').setVerticalAlignment('middle');
  lay.cols.forEach(function (c, i) { if (c.lane > 0) sheet.getRange(3, 2 + i).setBackground(C.collision).setFontColor('#000000'); });
  sheet.getRange(legend + 1, 1, 1, nCols).merge().setFontColor('#666666').setWrap(true);
  sheet.setRowHeight(1, 30); sheet.setRowHeight(3, 54);
  sheet.setRowHeights(headRows + 1, lay.days, 44);
  sheet.setColumnWidth(1, 80); if (lay.cols.length) sheet.setColumnWidths(2, lay.cols.length, 135);
  sheet.getRange(headRows + 1, 1, lay.days, 1).setFontWeight('bold').setVerticalAlignment('middle');
  sheet.getRange(3, 1, 1 + lay.days, nCols).setBorder(true, true, true, true, true, true, C.line, SpreadsheetApp.BorderStyle.SOLID);
  // one merged cell per stay, with a note on the ones that collide
  lay.blocks.forEach(function (b) {
    var rg = sheet.getRange(headRows + 1 + b.row, 2 + b.col, b.len, 1);
    if (b.len > 1) rg.merge();
    if (b.collision) {
      var note = b.notes.length ? '⚠ COLLISION\n' + b.notes.join('\n') : '⚠ COLLISION: another guest is also booked in this room on these nights.';
      sheet.getRange(headRows + 1 + b.row, 2 + b.col).setNote(note);
    }
  });
  sheet.setFrozenRows(3); sheet.setFrozenColumns(1);
}

if (typeof module !== 'undefined') module.exports = { layoutMonth_: layoutMonth_, digest_: digest_, tabName_: tabName_, addDays_: addDays_ };
