/**
 * One-time helper for the MIRROR spreadsheet (see docs/SECOND-SHEET.md).
 * Paste it BELOW the rest of month-grid-feed.gs (it uses MONTHS and TITLE from there), pick setupMirror in the function list and press Run.
 * It opens the original sheet with your account, and for each month tab from FIRST to LAST makes a tab of the same name here
 * with an IMPORTRANGE formula in A1. It never changes the original, and it skips tabs that already exist, so you can run it again later.
 */
var MIRROR = {
  SOURCE_ID: '1Aq9kS1h72Dy5aWsyWXtzqykN2ltsXbr3PBrAwbVmuMk', // the original sheet
  FIRST: '2025-01', // first month to copy: set it to the oldest month you want in the books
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

function tabNamed_(ss, name) { // a tab with this name, ignoring capital letters
  var want = String(name).toLowerCase(), all = ss.getSheets();
  for (var i = 0; i < all.length; i++) if (all[i].getName().toLowerCase() === want) return all[i];
  return null;
}

function setupMirror() {
  var src = SpreadsheetApp.openById(MIRROR.SOURCE_ID), me = SpreadsheetApp.getActiveSpreadsheet();
  var url = 'https://docs.google.com/spreadsheets/d/' + MIRROR.SOURCE_ID, made = [], filled = [], had = [], other = [];
  src.getSheets().forEach(function (sh) {
    var ym = monthOf_(sh), name = sh.getName();
    if (!ym || ym < MIRROR.FIRST || ym > MIRROR.LAST) { other.push(name); return; }
    var tab = tabNamed_(me, name), a1 = tab ? tab.getRange('A1') : null;
    if (a1 && (a1.getFormula() || a1.getDisplayValue() !== '')) { had.push(name); return; } // already filled in
    var rows = Math.max(sh.getLastRow(), 40) + 5, cols = Math.max(sh.getLastColumn(), 9);
    var range = sh.getRange(1, 1, rows, cols).getA1Notation();
    var f = '=IMPORTRANGE("' + url + '","\'' + name.replace(/'/g, "''") + '\'!' + range + '")';
    if (tab) { a1.setFormula(f); filled.push(name); } else { me.insertSheet(name).getRange('A1').setFormula(f); made.push(name); }
  });
  var msg = 'Made ' + made.length + ' new tab(s): ' + made.join(', ') + '\nFilled the empty A1 of ' + filled.length + ' tab(s): ' + filled.join(', ') + '\nAlready filled in: ' + had.join(', ') + '\nNot copied (not a month in range): ' + other.join(', ');
  Logger.log(msg);
  try { SpreadsheetApp.getActive().toast((made.length + filled.length) + ' tab(s) set up. If A1 shows #REF!, click it and press Allow access.', 'Mirror', 10); } catch (e) {}
  return msg;
}
