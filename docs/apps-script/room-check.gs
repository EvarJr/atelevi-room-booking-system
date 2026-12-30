/**
 * Atelevi room check sheet.
 * Lives inside a NEW, empty Google Sheet. The booking site sends it what the front desk checked each day, and this script writes one row
 * for every room and day, in three groups side by side:
 *   - SYSTEM VERIFIED : what the site's records say (occupied by whom, how many guests, check-in and check-out, or vacant, or closed)
 *   - MANUAL VERIFIED : what the front desk found and wrote down by hand. This is the basis.
 *   - FINAL RECORD    : the proofed record, kept when the manual and the system records agree (or after staff corrected one of them)
 * A row is green when the two agree, red when they do not (staff must correct the manual record or the system record on the site),
 * amber when the system changed after the record was proofed, and grey while nobody has checked that room yet.
 * One tab per month. The site rewrites the rows: do not type in this sheet, what is typed is replaced the next time the row changes.
 *
 * SET UP: see docs/ROOM-CHECK.md. Change SECRET below first, and nothing else.
 */
var SCRIPT_VERSION = 'roomcheck-2026-12-31-b'; // shown when you open the link with &debug=1

var CONFIG = {
  SECRET: 'CHANGE-THIS-TO-A-LONG-RANDOM-TEXT',
  // Leave empty: the script lives in the sheet it writes in. Otherwise the long text between /d/ and /edit of that sheet's address.
  SPREADSHEET_ID: '',
  TIMEZONE: 'Asia/Manila',
  FONT: 'Arial',
  COLORS: {
    // the look of the staff's own transient check-in sheet: navy title, teal headings, white rows, soft status colours
    head: '#1f2a44', head2: '#13917f', headText: '#ffffff', band: '#2f3e5e', line: '#c9ced6',
    agreed: '#d9ead3', agreedText: '#274e13', mismatch: '#f4cccc', mismatchText: '#990000', changed: '#ffe599', changedText: '#7f6000', unchecked: '#d9d9d9', uncheckedText: '#434343'
  }
};

var MONTH_NAMES = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
var ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
var HEAD_ROW = 4, FIRST_ROW = 5;
var STATE_TEXT = { agreed: '✓ Agreed', mismatch: '✗ Does not match', changed: '⚠ System changed after it was proofed', unchecked: 'Not checked yet' };
var FIELD_TEXT = { status: 'status', guest: 'guest', pax: 'number of guests', checkIn: 'check-in', checkOut: 'check-out' };
var STATUS_TEXT = { occupied: 'Occupied', vacant: 'Vacant', closed: 'Closed' };

// The columns, in order. group: which coloured band they belong to.
var COLUMNS = [
  { h: 'Key', w: 60, hidden: true },
  { h: 'Date', w: 95 }, { h: 'Room', w: 150 }, { h: 'Result', w: 200 }, { h: 'What differs', w: 170 },
  { h: 'Status', w: 85, g: 'system' }, { h: 'Guest', w: 170, g: 'system' }, { h: 'Guests', w: 60, g: 'system' }, { h: 'Check-in', w: 95, g: 'system' }, { h: 'Check-out', w: 95, g: 'system' },
  { h: 'Status', w: 85, g: 'manual' }, { h: 'Guest', w: 170, g: 'manual' }, { h: 'Guests', w: 60, g: 'manual' }, { h: 'Check-in', w: 95, g: 'manual' }, { h: 'Check-out', w: 95, g: 'manual' }, { h: 'Checked by', w: 110, g: 'manual' }, { h: 'Checked at', w: 130, g: 'manual' }, { h: 'Note', w: 200, g: 'manual' },
  { h: 'Status', w: 85, g: 'final' }, { h: 'Guest', w: 170, g: 'final' }, { h: 'Guests', w: 60, g: 'final' }, { h: 'Check-in', w: 95, g: 'final' }, { h: 'Check-out', w: 95, g: 'final' }, { h: 'Proofed by', w: 110, g: 'final' }, { h: 'Proofed at', w: 130, g: 'final' }, { h: 'How', w: 80, g: 'final' }
];

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function spreadsheet_() { return CONFIG.SPREADSHEET_ID ? SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet(); }
function tabName_(day) { return 'ROOM CHECK ' + MONTH_NAMES[+day.slice(5, 7) - 1] + ' ' + day.slice(0, 4); }
function when_(ms) { return ms ? Utilities.formatDate(new Date(ms), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm') : ''; }
function s_(v) { return v === null || v === undefined ? '' : String(v); }

/** One mark (system, manual or final) as the five cells every group starts with. Pure: no Google calls. */
function markCells_(m) {
  if (!m) return ['', '', '', '', ''];
  var occ = m.status === 'occupied';
  return [STATUS_TEXT[m.status] || s_(m.status), occ ? s_(m.guest) : '', occ && m.pax !== null && m.pax !== undefined ? m.pax : '', occ ? s_(m.checkIn) : '', occ ? s_(m.checkOut) : ''];
}

/** One sheet row for one room on one day. Pure: no Google calls (so it can be tested). */
function rowOf_(day, r) {
  var differs = (r.differs || []).map(function (f) { return FIELD_TEXT[f] || f; }).join(', ');
  var man = r.manual, fin = r.final;
  return [day + '|' + r.roomId, day, s_(r.room), STATE_TEXT[r.state] || s_(r.state), differs]
    .concat(markCells_(r.system))
    .concat(markCells_(man), [man ? s_(man.by) : '', man ? when_(man.at) : '', man ? s_(man.note) : ''])
    .concat(markCells_(fin), [fin ? s_(fin.by) : '', fin ? when_(fin.at) : '', fin ? (fin.how === 'fixed' ? 'Corrected' : 'Agreed') : '']);
}

function stateColor_(state) { return CONFIG.COLORS[state] || CONFIG.COLORS.unchecked; }
function stateTextColor_(state) { return CONFIG.COLORS[(CONFIG.COLORS[state] ? state : 'unchecked') + 'Text']; }

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.key !== CONFIG.SECRET) return ContentService.createTextOutput('forbidden');
  var out = { ok: true, roomcheck: true, version: SCRIPT_VERSION };
  if (p.debug === '1') { try { out.sheet = spreadsheet_().getName(); out.tabs = spreadsheet_().getSheets().map(function (s) { return s.getName(); }); } catch (err) { out.error = String(err); } }
  return json_(out);
}

function doPost(e) {
  var p = (e && e.parameter) || {};
  if (p.key !== CONFIG.SECRET) return json_({ ok: false, error: 'The script refused the key. Check the key in the link matches the SECRET in the script.' });
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json_({ ok: false, error: 'The sheet is busy. It will be tried again in a few minutes.' });
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.kind !== 'roomcheck') return json_({ ok: false, error: 'This script only takes room check updates.' });
    return json_(run_(body));
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err).slice(0, 200) });
  } finally { lock.releaseLock(); }
}

function run_(body) {
  var ss = spreadsheet_(), written = 0;
  (body.days || []).forEach(function (d) {
    if (!d || !ISO_DAY.test(d.day || '')) return;
    var sheet = sheetFor_(ss, d.day), rows = (d.rows || []).filter(function (r) { return r && r.roomId; });
    var last = sheet.getLastRow(), keys = last >= FIRST_ROW ? sheet.getRange(FIRST_ROW, 1, last - FIRST_ROW + 1, 1).getValues() : [], at = {};
    keys.forEach(function (k, i) { at[String(k[0])] = FIRST_ROW + i; });
    rows.forEach(function (r) {
      var values = rowOf_(d.day, r), row = at[values[0]];
      if (!row) { row = Math.max(sheet.getLastRow() + 1, FIRST_ROW); at[values[0]] = row; }
      if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 200);
      sheet.getRange(row, 1, 1, COLUMNS.length).setValues([values]).setBackground('#ffffff').setFontColor('#000000');
      styleRow_(sheet, row, r.state);
      written++;
    });
  });
  (body.days || []).forEach(function (d) { if (d && ISO_DAY.test(d.day || '')) summary_(spreadsheet_().getSheetByName(tabName_(d.day))); });
  return { ok: true, rows: written };
}

/** Rows are white with thin borders, centred like the staff's own sheet; the room is bold and only the Result cell carries the state colour. */
function styleRow_(sheet, row, state) {
  var n = COLUMNS.length, full = sheet.getRange(row, 1, 1, n);
  full.setHorizontalAlignment('center').setFontSize(10).setBorder(true, true, true, true, true, true, CONFIG.COLORS.line, SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange(row, 3, 1, 1).setFontWeight('bold');
  sheet.getRange(row, 4, 1, 1).setBackground(stateColor_(state)).setFontColor(stateTextColor_(state)).setFontWeight('bold');
}

function sheetFor_(ss, day) {
  var name = tabName_(day), sheet = ss.getSheetByName(name);
  if (sheet) return sheet;
  sheet = ss.insertSheet(name);
  var n = COLUMNS.length;
  sheet.getRange(1, 1, 1, n).merge().setValue('ROOM CHECK / ' + MONTH_NAMES[+day.slice(5, 7) - 1] + ' ' + day.slice(0, 4))
    .setBackground(CONFIG.COLORS.head).setFontColor(CONFIG.COLORS.headText).setFontWeight('bold').setFontSize(14).setHorizontalAlignment('center').setVerticalAlignment('middle').setFontFamily(CONFIG.FONT);
  sheet.getRange(2, 1, 1, n).merge().setValue('Manual verified is the basis. A red row means the manual record and the system record differ: staff correct the manual record or the system record on the site. The final record is what was proofed. The site rewrites this sheet: do not type in it.')
    .setBackground(CONFIG.COLORS.head).setFontColor('#c9ced6').setFontSize(9).setHorizontalAlignment('center').setWrap(true).setFontFamily(CONFIG.FONT);
  var bands = [['SYSTEM VERIFIED', 'system'], ['MANUAL VERIFIED', 'manual'], ['FINAL RECORD', 'final']];
  bands.forEach(function (b) {
    var idx = []; COLUMNS.forEach(function (c, i) { if (c.g === b[1]) idx.push(i + 1); });
    sheet.getRange(3, idx[0], 1, idx.length).merge().setValue(b[0]).setHorizontalAlignment('center').setFontWeight('bold').setBackground(CONFIG.COLORS.band).setFontColor(CONFIG.COLORS.headText).setFontFamily(CONFIG.FONT);
  });
  sheet.getRange(HEAD_ROW, 1, 1, n).setValues([COLUMNS.map(function (c) { return c.h; })])
    .setBackground(CONFIG.COLORS.head2).setFontColor(CONFIG.COLORS.headText).setFontWeight('bold').setFontSize(10).setFontFamily(CONFIG.FONT).setWrap(true).setHorizontalAlignment('center').setVerticalAlignment('middle');
  COLUMNS.forEach(function (c, i) { sheet.setColumnWidth(i + 1, c.w); });
  sheet.hideColumns(1);
  sheet.setFrozenRows(HEAD_ROW); // rows only: the title and notes are merged across every column, and Google cannot freeze columns through a merged cell
  var rowsLeft = sheet.getMaxRows() - HEAD_ROW + 1;
  sheet.getRange(FIRST_ROW, 1, rowsLeft - 1, n).setFontFamily(CONFIG.FONT).setVerticalAlignment('middle').setHorizontalAlignment('center');
  sheet.getRange(HEAD_ROW, 1, rowsLeft, n).createFilter();
  // a warning if someone starts to type in it (the site would replace it anyway)
  sheet.protect().setWarningOnly(true).setDescription('The site writes this sheet');
  // newest month first among the tabs, so the front desk opens the current one
  ss.setActiveSheet(sheet); ss.moveActiveSheet(1);
  var blank = ss.getSheetByName('Sheet1'); if (blank && ss.getSheets().length > 1 && blank.getLastRow() <= 1) ss.deleteSheet(blank);
  return sheet;
}

/** A line of counts under the title: how many rooms agree, differ, changed or are still unchecked on this tab. */
function summary_(sheet) {
  if (!sheet) return;
  var last = sheet.getLastRow(); if (last < FIRST_ROW) return;
  var res = sheet.getRange(FIRST_ROW, 4, last - FIRST_ROW + 1, 1).getValues(), n = { agreed: 0, mismatch: 0, changed: 0, unchecked: 0 };
  res.forEach(function (r) { var t = String(r[0]); if (t === STATE_TEXT.agreed) n.agreed++; else if (t === STATE_TEXT.mismatch) n.mismatch++; else if (t === STATE_TEXT.changed) n.changed++; else n.unchecked++; });
  sheet.getRange(2, 1, 1, COLUMNS.length).breakApart();
  sheet.getRange(2, 1, 1, COLUMNS.length).merge().setValue('Agreed ' + n.agreed + ' · Does not match ' + n.mismatch + ' · Changed after proofed ' + n.changed + ' · Not checked ' + n.unchecked + '. Manual verified is the basis. Staff correct the manual record or the system record on the site. Do not type in this sheet.');
}
