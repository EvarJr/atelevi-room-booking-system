/**
 * Atelevi: second staff spreadsheet (the month-grid one: a calendar page per month, guest name, pax and room written inside each day).
 * Reads it with YOUR Google account (the script runs as you, so the sheet can stay private) and serves it to the booking site as a plain list:
 *   Date,Text   (one row per day that has writing, the text exactly as written in the day's box)
 * The site never changes this sheet. It only compares it with the site's bookings and the first booking sheet, and warns about collisions.
 *
 * SET UP: see docs/SECOND-SHEET.md. Change SECRET below first. Put this script inside the second spreadsheet (Extensions > Apps Script),
 * or put it anywhere and fill in SOURCE_SHEET_ID.
 */
var SCRIPT_VERSION = 'grid-2026-12-25-a'; // shown in the ?debug=1 page

var CONFIG = {
  SECRET: 'CHANGE-THIS-TO-A-LONG-RANDOM-TEXT',
  // The spreadsheet to read, when this script is not inside it: the long text between /d/ and /edit in its address.
  SOURCE_SHEET_ID: '',
  // Tabs to read. Empty = every tab.
  TABS: []
};

var MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
var TITLE = /^\s*(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})\s*$/i;

function pad2_(n) { return (n < 10 ? '0' : '') + n; }
function iso_(y, m, d) { return y + '-' + pad2_(m) + '-' + pad2_(d); }
function text_(v) { return v === null || v === undefined ? '' : String(v).replace(/[ \t\r\f\v]+/g, ' ').replace(/ ?\n ?/g, '\n').trim(); }
function csvCell_(v) { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }

/**
 * grid: { name, values: [[...]], merges: [{row, col, rows, cols}] }   (0-based)
 * Finds "December 2026" style titles, the rows of day numbers under them, and the writing in the boxes below each number.
 * Returns { days: [{date, text}], months: [{from, to}] }
 */
function extractDays(grid, forced) { // forced: {month, year} from the tab's own name, used instead of the title written in the tab (a copied tab can keep an old title)
  var values = grid.values, merges = grid.merges || [];
  var spanOf = function (r, c) { // a merged box counts for every column it covers
    for (var i = 0; i < merges.length; i++) { var m = merges[i]; if (m.row === r && m.col === c) return m.cols; }
    return 1;
  };
  var days = [], months = [], ctx = forced || null, state = 'prev', last = 0;
  var headers = []; // { row, cells: [{col, span, day}] }, in reading order, each with its month block
  for (var r = 0; r < values.length; r++) {
    var row = values[r], nums = [];
    for (var c = 0; c < row.length; c++) {
      var t = text_(row[c]), tm = TITLE.exec(t);
      if (tm) { if (!forced) ctx = { month: MONTHS.indexOf(tm[1].toLowerCase()) + 1, year: +tm[2] }; state = 'prev'; last = 0; headers.push({ title: true, ctx: ctx }); }
      else if (/^\d{1,2}$/.test(t) && +t >= 1 && +t <= 31) nums.push({ col: c, span: spanOf(r, c), day: +t });
    }
    // a week row: at least five day numbers, each one more than the one before (or starting over after the month's end)
    // a week row: five or more day numbers, each one more than the one before (or starting over after the month's end);
    // a shorter row counts too when it carries on from the week above (a month ending on a Sunday has just "28" in its last row) or starts the month with a 1
    var ok = nums.length >= 1; for (var k = 1; ok && k < nums.length; k++) if (nums[k].day !== nums[k - 1].day + 1 && nums[k].day !== 1) ok = false;
    if (ok && nums.length < 5) {
      var before = null; for (var q = headers.length - 1; q >= 0 && !before; q--) if (headers[q].title) break; else if (headers[q].ctx === ctx) before = headers[q];
      var tail = before ? before.cells[before.cells.length - 1].day : 0;
      ok = !!ctx && (before ? nums[0].day === tail + 1 : nums.some(function (x) { return x.day === 1; }));
    }
    if (ok && ctx) headers.push({ row: r, cells: nums, ctx: ctx });
  }
  var cur = null;
  headers.forEach(function (h, i) {
    if (h.title) { cur = null; return; }
    if (cur !== h.ctx) { cur = h.ctx; state = 'prev'; last = 0; months.push({ ctx: h.ctx, any: false }); }
    // the rows under the numbers: until the next row of numbers, a row with nothing written across the week, or the legend at the bottom (at most 10 rows)
    var stop = h.row + 11; for (var j = i + 1; j < headers.length; j++) { if (!headers[j].title) stop = Math.min(stop, headers[j].row); break; }
    var lo = h.cells[0].col, hi = h.cells[h.cells.length - 1].col + h.cells[h.cells.length - 1].span;
    for (var rr0 = h.row + 1; rr0 < stop && rr0 < values.length; rr0++) {
      var any = false, legend = false;
      for (var cc0 = Math.max(0, lo - 1); cc0 < hi; cc0++) { var s0 = text_(values[rr0][cc0]); if (s0) { any = true; if (/booking status|legend/i.test(s0)) legend = true; } }
      if (!any || legend) { stop = rr0; break; }
    }
    var lines = {};
    h.cells.forEach(function (x) {
      if (state === 'prev' && x.day === 1) state = 'in';
      else if (state === 'in' && x.day < last) state = 'next';
      last = x.day;
      if (state !== 'in') return;
      var parts = [];
      for (var rr = h.row + 1; rr < stop && rr < values.length; rr++) for (var cc = x.col; cc < x.col + x.span; cc++) { var s = text_(values[rr][cc]).replace(/^\s*available\s*$/gim, '').trim(); if (s) parts.push(s); }
      var date = iso_(h.ctx.year, h.ctx.month, x.day);
      months[months.length - 1].any = true;
      if (parts.length) days.push({ date: date, text: parts.join('\n') });
    });
  });
  var covered = months.filter(function (m) { return m.any; }).map(function (m) {
    var ny = m.ctx.month === 12 ? m.ctx.year + 1 : m.ctx.year, nm = m.ctx.month === 12 ? 1 : m.ctx.month + 1;
    return { from: iso_(m.ctx.year, m.ctx.month, 1), to: iso_(ny, nm, 1) };
  });
  return { days: days, months: covered };
}

function readGrid_(sheet) {
  var range = sheet.getDataRange();
  return {
    name: sheet.getName(), values: range.getDisplayValues(),
    merges: range.getMergedRanges().map(function (m) { return { row: m.getRow() - 1, col: m.getColumn() - 1, rows: m.getNumRows(), cols: m.getNumColumns() }; })
  };
}

function openSource_() { return CONFIG.SOURCE_SHEET_ID ? SpreadsheetApp.openById(CONFIG.SOURCE_SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet(); }

function tabMonth_(name) { // "February 2027", "Feb 2027", "FEBRUARY-2027" -> {month, year}
  var m = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?[\s_-]*(\d{4})/i.exec(name);
  return m ? { month: ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[1].toLowerCase()) + 1, year: +m[2] } : null;
}

function build_(tabs) {
  var out = { days: [], months: [], tabs: [] }, ss = openSource_();
  out.source = ss.getName();
  ss.getSheets().forEach(function (sh) {
    var name = sh.getName(); if (tabs.length && tabs.indexOf(name) < 0) return;
    var r = extractDays(readGrid_(sh), tabMonth_(name)); // the tab's name decides the month when it has one
    if (!r.days.length && !r.months.length) return;
    out.tabs.push(name); out.days = out.days.concat(r.days); out.months = out.months.concat(r.months);
  });
  return out;
}

function feedLines_(res) {
  var rows = res.days.map(function (d) { return [d.date, d.text]; }).concat(res.months.map(function (m) { return ['@covered', m.from + ' ' + m.to]; }));
  return ['Date,Text'].concat(rows.map(function (row) { return row.map(csvCell_).join(','); }));
}

/** What the hourly mirror timer did last (only there when mirror-setup.gs is pasted below and has run). */
function mirrorStatus_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('mirror') || 'null'); } catch (e) { return null; } }

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (!CONFIG.SECRET || CONFIG.SECRET.indexOf('CHANGE-THIS') === 0 || p.key !== CONFIG.SECRET) return ContentService.createTextOutput('forbidden');
  var tabs = p.tabs ? String(p.tabs).split(',').map(function (t) { return t.trim(); }).filter(Boolean) : CONFIG.TABS;
  var cache = CacheService.getScriptCache(), cacheKey = p.debug ? null : 'grid-v1-' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(tabs)));
  var hit = cacheKey && cache.get(cacheKey); if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.CSV);
  var res;
  try { res = build_(tabs); } catch (err) { return ContentService.createTextOutput('error: ' + (err && err.message ? err.message : err)); }
  if (p.debug) return ContentService.createTextOutput(JSON.stringify({ version: SCRIPT_VERSION, source: res.source, tabs: res.tabs, months: res.months, days: res.days.length, sample: res.days.slice(0, 3), mirror: mirrorStatus_() }, null, 1)).setMimeType(ContentService.MimeType.TEXT);
  var body = feedLines_(res).join('\n'); try { cache.put(cacheKey, body, 45); } catch (err) {}
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.CSV);
}

if (typeof module !== 'undefined') module.exports = { extractDays: extractDays, tabMonth_: tabMonth_, feedLines_: feedLines_, CONFIG: CONFIG };
