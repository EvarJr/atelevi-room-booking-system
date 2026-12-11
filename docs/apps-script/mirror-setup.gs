/**
 * One-time helper for the MIRROR spreadsheet (see docs/SECOND-SHEET.md).
 * Paste it BELOW the rest of month-grid-feed.gs (it uses MONTHS and TITLE from there), pick setupMirror in the function list and press Run.
 * It opens the original sheet with your account, and for each month tab from FIRST to LAST makes a tab of the same name here
 * with an IMPORTRANGE formula in A1. It never changes the original, and it skips tabs that already exist, so you can run it again later.
 */
var MIRROR = {
  SOURCE_ID: '1Aq9kS1h72Dy5aWsyWXtzqykN2ltsXbr3PBrAwbVmuMk', // the original sheet
  FIRST: '2026-12', // first month to copy
  LAST: '2027-09'   // last month to copy
};

function monthOf_(sh) { // "December 2026" in the tab name, or else as the title written at the top of the tab
  var abbr = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?[\s_-]*(\d{4})/i;
  var m = abbr.exec(sh.getName());
  if (!m) {
    var top = sh.getRange(1, 1, Math.min(8, sh.getMaxRows()), Math.min(12, sh.getMaxColumns())).getDisplayValues();
    for (var r = 0; r < top.length && !m; r++) for (var c = 0; c < top[r].length && !m; c++) { var t = TITLE.exec(String(top[r][c])); if (t) m = [t[0], t[1].slice(0, 3), t[2]]; }
  }
  if (!m) return null;
  var idx = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[1].toLowerCase().slice(0, 3)) + 1;
  return m[2] + '-' + (idx < 10 ? '0' : '') + idx;
}

function setupMirror() {
  var src = SpreadsheetApp.openById(MIRROR.SOURCE_ID), me = SpreadsheetApp.getActiveSpreadsheet();
  var url = 'https://docs.google.com/spreadsheets/d/' + MIRROR.SOURCE_ID, made = [], had = [], other = [];
  src.getSheets().forEach(function (sh) {
    var ym = monthOf_(sh), name = sh.getName();
    if (!ym) { other.push(name); return; }
    if (ym < MIRROR.FIRST || ym > MIRROR.LAST) { other.push(name); return; }
    if (me.getSheetByName(name)) { had.push(name); return; }
    var rows = Math.max(sh.getLastRow(), 40) + 5, cols = Math.max(sh.getLastColumn(), 9);
    var range = sh.getRange(1, 1, rows, cols).getA1Notation();
    me.insertSheet(name).getRange('A1').setFormula('=IMPORTRANGE("' + url + '","\'' + name.replace(/'/g, "''") + '\'!' + range + '")');
    made.push(name);
  });
  var msg = 'Made ' + made.length + ' tab(s): ' + made.join(', ') + '\nAlready there: ' + had.join(', ') + '\nNot copied (not a month in range): ' + other.join(', ');
  Logger.log(msg);
  try { SpreadsheetApp.getActive().toast(made.length + ' tab(s) made. If A1 shows #REF!, click it and press Allow access.', 'Mirror', 10); } catch (e) {}
  return msg;
}
