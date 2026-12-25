/**
 * The MIRROR spreadsheet, kept up to date by itself.
 *
 * The mirror is a copy of your original month-grid spreadsheet: one tab per month, each with an IMPORTRANGE formula in A1 that pulls the
 * same tab from the original. month-grid-feed.gs reads the mirror. This file makes and repairs those tabs on a timer, so nobody has to run it.
 *
 * SET UP (once): paste this BELOW the rest of month-grid-feed.gs (it uses MONTHS and TITLE from there), pick `setupMirror` in the function list
 * and press Run. Google asks you to allow the script once (it needs to read your original sheet and set a timer). That run also starts the timer.
 * From then on `autoMirror` runs every hour by itself:
 *   - a new month tab in the original gets its mirror tab (the window always reaches MONTHS_AHEAD months past this month),
 *   - a mirror tab whose formula points at the wrong range is corrected,
 *   - a mirror tab that holds a typed or pasted copy instead of the formula, or shows an error, is cleared and set up again
 *     (REPAIR is on): the mirror only ever holds copies, and the original is never changed.
 * To stop the timer, run `removeMirrorTimer`. The last run is shown in the ?debug=1 page of the script.
 */
var MIRROR = {
  SOURCE_ID: '1Aq9kS1h72Dy5aWsyWXtzqykN2ltsXbr3PBrAwbVmuMk', // the original sheet
  FIRST: '2026-08',      // the oldest month to keep in the books
  MONTHS_AHEAD: 12,      // how many months past this one to prepare
  EVERY_HOURS: 1,        // how often the timer runs (1, 2, 4, 6, 8 or 12)
  REPAIR: true           // clear and rebuild a mirror tab that is not a clean copy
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

function lastMirrorMonth_() { // this month in Manila plus MONTHS_AHEAD, as "2027-12"
  var now = Utilities.formatDate(new Date(), 'Asia/Manila', 'yyyy-MM').split('-'), n = +now[0] * 12 + (+now[1] - 1) + MIRROR.MONTHS_AHEAD;
  var y = Math.floor(n / 12), m = n % 12 + 1;
  return y + '-' + (m < 10 ? '0' : '') + m;
}

/** Make or repair every mirror tab. Returns what it did. */
function syncMirror_() {
  var src = SpreadsheetApp.openById(MIRROR.SOURCE_ID), me = SpreadsheetApp.getActiveSpreadsheet(), last = lastMirrorMonth_();
  var url = 'https://docs.google.com/spreadsheets/d/' + MIRROR.SOURCE_ID;
  var r = { made: [], repaired: [], updated: [], ok: [], skipped: [], other: [] };
  src.getSheets().forEach(function (sh) {
    var ym = monthOf_(sh), name = sh.getName();
    if (!ym || ym < MIRROR.FIRST || ym > last) { r.other.push(name); return; }
    var rows = Math.max(sh.getLastRow(), 40) + 5, cols = Math.max(sh.getLastColumn(), 9);
    var f = '=IMPORTRANGE("' + url + '","\'' + name.replace(/'/g, "''") + '\'!' + sh.getRange(1, 1, rows, cols).getA1Notation() + '")';
    var tab = tabNamed_(me, name);
    if (!tab) { me.insertSheet(name).getRange('A1').setFormula(f); r.made.push(name); return; }
    var a1 = tab.getRange('A1'), cur = a1.getFormula();
    var mine = /^=\s*IMPORTRANGE\(/i.test(cur) && cur.indexOf(MIRROR.SOURCE_ID) >= 0;
    var empty = !cur && a1.getDisplayValue() === '' && tab.getLastRow() <= 1 && tab.getLastColumn() <= 1;
    if (empty) { a1.setFormula(f); r.made.push(name); return; }
    if (mine) {
      if (String(a1.getDisplayValue()).charAt(0) === '#') { // an error: the old values may be blocking the formula, or access was never allowed
        if (!MIRROR.REPAIR) { r.skipped.push(name + ' (shows an error)'); return; }
        tab.clear(); a1.setFormula(f); r.repaired.push(name); return;
      }
      if (cur !== f) { a1.setFormula(f); r.updated.push(name); return; }
      r.ok.push(name); return;
    }
    // something typed or pasted instead of the formula: not a clean copy of the original
    if (!MIRROR.REPAIR) { r.skipped.push(name + ' (a typed copy, not the formula)'); return; }
    tab.clear(); a1.setFormula(f); r.repaired.push(name + ' (was a typed copy)');
  });
  return r;
}

function mirrorSummary_(r) {
  return 'Made ' + r.made.length + ': ' + r.made.join(', ') + '\nRebuilt ' + r.repaired.length + ': ' + r.repaired.join(', ') + '\nRange updated ' + r.updated.length + ': ' + r.updated.join(', ') +
    '\nAlready fine ' + r.ok.length + '\nLeft alone ' + r.skipped.length + ': ' + r.skipped.join(', ') + '\nNot in range: ' + r.other.join(', ');
}

/** The timer calls this. It never throws: the outcome is kept for the ?debug=1 page. */
function autoMirror() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  var out;
  try { var r = syncMirror_(); out = { at: new Date().toISOString(), ok: true, made: r.made.length, rebuilt: r.repaired.length, updated: r.updated.length, fine: r.ok.length, skipped: r.skipped, rebuiltTabs: r.repaired, madeTabs: r.made }; }
  catch (err) { out = { at: new Date().toISOString(), ok: false, error: String(err && err.message ? err.message : err).slice(0, 300) }; }
  finally { lock.releaseLock(); }
  try { PropertiesService.getScriptProperties().setProperty('mirror', JSON.stringify(out)); } catch (e) {}
}

/** Starts the hourly timer (replacing any older one). */
function installMirrorTimer() {
  removeMirrorTimer();
  ScriptApp.newTrigger('autoMirror').timeBased().everyHours(MIRROR.EVERY_HOURS).create();
}

function removeMirrorTimer() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'autoMirror') ScriptApp.deleteTrigger(t); });
}

/** Run this once by hand: it sets everything up now and starts the timer. */
function setupMirror() {
  var r = syncMirror_(), msg = mirrorSummary_(r);
  installMirrorTimer();
  try { PropertiesService.getScriptProperties().setProperty('mirror', JSON.stringify({ at: new Date().toISOString(), ok: true, made: r.made.length, rebuilt: r.repaired.length, updated: r.updated.length, fine: r.ok.length, skipped: r.skipped, rebuiltTabs: r.repaired, madeTabs: r.made })); } catch (e) {}
  Logger.log(msg + '\nThe hourly timer is on.');
  try { SpreadsheetApp.getActive().toast((r.made.length + r.repaired.length) + ' tab(s) set up. The hourly timer is on. If A1 shows #REF!, click it and press Allow access.', 'Mirror', 10); } catch (e) {}
  return msg;
}
