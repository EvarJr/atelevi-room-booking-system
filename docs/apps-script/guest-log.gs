/**
 * Atelevi: guest check-in/out log helper  (version guest-log-2026-12-15-a)
 *
 * What it does, from a menu called "Atelevi" in the sheet:
 *   1. Set up the log  - backs up every month tab, adds the columns "Extra / kids", "Ref code" and "Notes",
 *                        makes the dates real dates (dd/mm/yyyy), splits "4+2" pax into number + extra,
 *                        adds dropdowns for Status and Room, and creates a "Rooms" tab to map your room codes.
 *   2. Check for problems - writes a "Needs fixing" tab listing every row the site could not read.
 *   3. Split multi-room rows - turns "1&2" into one row per room (asks first, backs up first).
 * And it serves the log, read-only, to the Atelevi site at  <web app URL>?key=SECRET
 *
 * It never deletes a guest row and never changes a name. Anything it changes it also notes in the cell.
 * Install: Extensions > Apps Script > paste this file > set SECRET below > Deploy > New deployment > Web app
 *          (Execute as: Me, Who has access: Anyone) > copy the URL. Reload the sheet, use the Atelevi menu.
 * Keep the URL and SECRET private: anyone holding both can read guest names.
 */
var CONFIG = {
  SECRET: '',                // REQUIRED: a long random value (16+ characters). The site link must end ?key=<this>
  MAX_NIGHTS: 45,            // a stay longer than this is flagged as "check the dates"
  STATUSES: ['Reserved', 'Checked-In', 'Checked-Out', 'Cancelled', 'No-show'],
  NEW_COLS: ['Extra / kids', 'Ref code', 'Notes']
}

var HEAD = { name: 'guest name', pax: '# of pax', room: 'room / unit', inD: 'check-in date', inT: 'check-in time', outD: 'check-out date', outT: 'check-out time', status: 'status', extra: 'extra / kids', ref: 'ref code', notes: 'notes' }

/* ---------------------------------------------------------------- menu */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Atelevi')
    .addItem('1. Set up the log (makes a backup first)', 'setupLog')
    .addItem('2. Check for problems', 'checkProblems')
    .addItem('3. Split multi-room rows (asks first)', 'splitRooms')
    .addToUi()
}

/* ------------------------------------------------- pure helpers (no Google calls) */
function norm_(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim() }
function pad_(n) { return (n < 10 ? '0' : '') + n }
/** "17/12/2026" or "2026-12-17" (text) -> {y,m,d}; text is read the Philippine way, day first. Returns null if not a date. */
function textDate_(s) {
  s = norm_(s); var m
  if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/))) return valid_({ y: +m[3], m: +m[2], d: +m[1] })
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return valid_({ y: +m[1], m: +m[2], d: +m[3] })
  return null
}
function valid_(p) {
  if (p.m < 1 || p.m > 12 || p.d < 1 || p.d > 31) return null
  var t = new Date(Date.UTC(p.y, p.m - 1, p.d)); return t.getUTCMonth() === p.m - 1 ? p : null
}
function iso_(p) { return p.y + '-' + pad_(p.m) + '-' + pad_(p.d) }
function days_(a, b) { return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000) }
/** swap day and month ("2026-10-12" typed as 10/12 in a US-style sheet is really 10 December) */
function swap_(p) { return valid_({ y: p.y, m: p.d, d: p.m }) }
/** "4+2", "2&1", "8 + 1" -> {pax:4, extra:2}. A plain number or empty is left alone. */
function paxParts_(v) {
  if (typeof v === 'number') return { pax: v, extra: null }
  var s = norm_(v), m = s.match(/^(\d{1,2})\s*[+&]\s*(\d{1,2})$/)
  if (m) return { pax: +m[1], extra: +m[2] }
  if (/^\d{1,2}$/.test(s)) return { pax: +s, extra: null }
  return { pax: null, extra: null }
}
function timeText_(s) { var m = norm_(s).match(/^(\d{1,2}):(\d{2})/); return m && +m[1] < 24 && +m[2] < 60 ? pad_(+m[1]) + ':' + m[2] : '' }
function roomKey_(s) { return norm_(s).toUpperCase().replace(/^ROOM\s*/, '') }
/** split "B3&B4", "1&2", "R1 & R2", "B1, B3, B4" into codes that exist in `known` (a map code->true); null when not splittable */
function roomParts_(raw, known) {
  var s = roomKey_(raw)
  if (!s || known[s]) return null
  var parts = s.split(/\s*(?:&|\+|,|\/|\bAND\b)\s*/).filter(String)
  if (parts.length < 2) return null
  var out = parts.map(function (p) { return known[p] ? p : (known[p.replace(/^R(?=\d)/, '')] ? p.replace(/^R(?=\d)/, '') : null) })
  return out.indexOf(null) >= 0 ? null : out
}

/* ---------------------------------------------------------------- sheet plumbing */
function tz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone() || 'Asia/Manila' }
/** every tab that has a "Guest Name" header in its first 15 rows -> [{sheet, headerRow, col:{key:1-based}}] */
function logTabs_() {
  var out = []
  SpreadsheetApp.getActive().getSheets().forEach(function (sh) {
    if (/^(backup|needs fixing|rooms)/i.test(sh.getName())) return
    var lr = Math.min(15, sh.getLastRow()), lc = sh.getLastColumn(); if (lr < 1 || lc < 1) return
    var top = sh.getRange(1, 1, lr, lc).getValues()
    for (var r = 0; r < top.length; r++) {
      var col = {}, row = top[r].map(function (c) { return norm_(c).toLowerCase() })
      if (row.indexOf(HEAD.name) < 0) continue
      Object.keys(HEAD).forEach(function (k) { var i = row.indexOf(HEAD[k]); if (i >= 0) col[k] = i + 1 })
      if (col.name && col.inD && col.outD && col.room) { out.push({ sheet: sh, headerRow: r + 1, col: col }); break }
    }
  })
  return out
}
function roomsMap_() {
  var sh = SpreadsheetApp.getActive().getSheetByName('Rooms'), map = {}
  if (!sh || sh.getLastRow() < 2) return map
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) { var k = roomKey_(r[0]); if (k) map[k] = norm_(r[1]) || true })
  return map
}
function backup_(tab) {
  var stamp = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HHmm'), ss = SpreadsheetApp.getActive()
  var name = ('Backup ' + stamp + ' ' + tab.sheet.getName()).slice(0, 99)
  if (!ss.getSheetByName(name)) { var c = tab.sheet.copyTo(ss); c.setName(name); c.hideSheet() }
}
function ensureCols_(tab) {
  var sh = tab.sheet, last = sh.getLastColumn()
  CONFIG.NEW_COLS.forEach(function (h) {
    var key = Object.keys(HEAD).filter(function (k) { return HEAD[k] === h.toLowerCase() })[0]
    if (tab.col[key]) return
    last += 1; sh.getRange(tab.headerRow, last).setValue(h)
    sh.getRange(tab.headerRow, tab.col.status || last - 1).copyTo(sh.getRange(tab.headerRow, last), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false)
    tab.col[key] = last
  })
}
function lastDataRow_(tab) {
  var sh = tab.sheet, n = sh.getLastRow(); if (n <= tab.headerRow) return tab.headerRow
  var v = sh.getRange(tab.headerRow + 1, tab.col.name, n - tab.headerRow, 1).getValues(), last = tab.headerRow
  for (var i = 0; i < v.length; i++) if (norm_(v[i][0])) last = tab.headerRow + 1 + i
  return last
}

/* ---------------------------------------------------------------- 1. set up */
function setupLog() {
  var ui = SpreadsheetApp.getUi(), tabs = logTabs_()
  if (!tabs.length) return ui.alert('I could not find a tab with the headers Guest Name, Room / Unit, Check-In Date and Check-Out Date.')
  if (ui.alert('Set up the log', 'This backs up each month tab first (hidden tabs named "Backup ..."), then tidies dates, pax, status and room cells. Guest names are never changed. Continue?', ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return
  var ss = SpreadsheetApp.getActive(), tzn = tz_(), changed = 0, review = 0
  tabs.forEach(backup_)
  // the Rooms tab: your room codes on the left, the site's room name on the right
  var rooms = ss.getSheetByName('Rooms')
  if (!rooms) {
    rooms = ss.insertSheet('Rooms'); rooms.getRange(1, 1, 1, 3).setValues([['Room code (as typed in the log)', 'Site room name', 'Note']]).setFontWeight('bold')
    var seen = {}
    tabs.forEach(function (t) {
      var n = lastDataRow_(t); if (n <= t.headerRow) return
      t.sheet.getRange(t.headerRow + 1, t.col.room, n - t.headerRow, 1).getValues().forEach(function (r) { var k = roomKey_(r[0]); if (/^[A-Z]{0,2}\d{1,2}$/.test(k) || k === 'BIGROOM') seen[k] = true })
    })
    var codes = Object.keys(seen).sort(function (a, b) { return a.localeCompare(b, 'en', { numeric: true }) })
    if (codes.length) rooms.getRange(2, 1, codes.length, 1).setValues(codes.map(function (c) { return [c] }))
    rooms.setColumnWidth(1, 220); rooms.setColumnWidth(2, 220); rooms.setFrozenRows(1)
    rooms.getRange(1, 5).setValue('Fill the middle column with the room name used on the site (for example Twin Room). One code per row.')
  }
  tabs.forEach(function (t) {
    var sh = t.sheet; ensureCols_(t)
    var n = lastDataRow_(t), c = t.col; if (n <= t.headerRow) return
    var h = n - t.headerRow, r0 = t.headerRow + 1
    var pax = sh.getRange(r0, c.pax, h, 1), paxV = pax.getValues(), extra = sh.getRange(r0, c.extra, h, 1), extraV = extra.getValues()
    var inR = sh.getRange(r0, c.inD, h, 1), outR = sh.getRange(r0, c.outD, h, 1), inV = inR.getValues(), outV = outR.getValues()
    var inN = inR.getNotes(), outN = outR.getNotes(), paxN = pax.getNotes()
    var inBg = inR.getBackgrounds(), outBg = outR.getBackgrounds(), names = sh.getRange(r0, c.name, h, 1).getValues()
    for (var i = 0; i < h; i++) {
      if (!norm_(names[i][0])) continue
      // pax: "4+2" -> 4 and 2 extra
      var raw = paxV[i][0], pp = paxParts_(raw)
      if (pp.pax != null && (typeof raw !== 'number')) { paxV[i][0] = pp.pax; if (pp.extra != null && extraV[i][0] === '') extraV[i][0] = pp.extra; paxN[i][0] = 'Was "' + raw + '"'; changed++ }
      // dates: text -> real dates; a Date that cannot be right is fixed by swapping day and month, and marked
      var a = toParts_(inV[i][0], tzn), b = toParts_(outV[i][0], tzn)
      if (a && b && (days_(a, b) < 0 || days_(a, b) > CONFIG.MAX_NIGHTS)) {
        var sb = swap_(b), sa = swap_(a)
        if (sb && days_(a, sb) >= 1 && days_(a, sb) <= CONFIG.MAX_NIGHTS) { outN[i][0] = 'Was ' + iso_(b) + ' (day and month swapped)'; outBg[i][0] = '#fff3cf'; b = sb; changed++ }
        else if (sa && days_(sa, b) >= 1 && days_(sa, b) <= CONFIG.MAX_NIGHTS) { inN[i][0] = 'Was ' + iso_(a) + ' (day and month swapped)'; inBg[i][0] = '#fff3cf'; a = sa; changed++ }
        else review++
      }
      if (a) inV[i][0] = Utilities.parseDate(iso_(a), tzn, 'yyyy-MM-dd')
      if (b) outV[i][0] = Utilities.parseDate(iso_(b), tzn, 'yyyy-MM-dd')
    }
    pax.setValues(paxV); pax.setNotes(paxN); extra.setValues(extraV)
    inR.setValues(inV).setNotes(inN).setBackgrounds(inBg).setNumberFormat('dd/mm/yyyy')
    outR.setValues(outV).setNotes(outN).setBackgrounds(outBg).setNumberFormat('dd/mm/yyyy')
    if (c.inT) sh.getRange(r0, c.inT, sh.getMaxRows() - t.headerRow, 1).setNumberFormat('HH:mm')
    if (c.outT) sh.getRange(r0, c.outT, sh.getMaxRows() - t.headerRow, 1).setNumberFormat('HH:mm')
    // dropdowns: they warn instead of blocking, so existing odd values stay untouched
    var rows = sh.getMaxRows() - t.headerRow
    if (c.status) sh.getRange(r0, c.status, rows, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(CONFIG.STATUSES, true).setAllowInvalid(true).build())
    sh.getRange(r0, c.room, rows, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(rooms.getRange('A2:A200'), true).setAllowInvalid(true).build())
    sh.getRange(r0, c.pax, rows, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireNumberBetween(1, 60).setAllowInvalid(true).setHelpText('Numbers only. Put kids or extras in "Extra / kids".').build())
    sh.getRange(r0, c.inD, rows, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(true).setHelpText('A real date, day/month/year').build())
    sh.getRange(r0, c.outD, rows, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(true).setHelpText('A real date, day/month/year').build())
    var rules = sh.getConditionalFormatRules()
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Cancelled').setBackground('#e6c3c5').setRanges([sh.getRange(r0, c.status, rows, 1)]).build())
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('No-show').setBackground('#d9d9d9').setRanges([sh.getRange(r0, c.status, rows, 1)]).build())
    sh.setConditionalFormatRules(rules)
  })
  ui.alert('Done', changed + ' cells were tidied (each has a note saying what it was). ' + review + ' rows have dates I could not fix by myself.\n\nNext: fill the "Rooms" tab, then run "Check for problems".', ui.ButtonSet.OK)
}
/** a cell (Date or text) -> {y,m,d} or null */
function toParts_(v, tzn) {
  if (v instanceof Date && !isNaN(v)) { var s = Utilities.formatDate(v, tzn, 'yyyy-MM-dd').split('-'); return { y: +s[0], m: +s[1], d: +s[2] } }
  return textDate_(v)
}

/* ---------------------------------------------------------------- read the log (for checks and the site) */
function readLog_() {
  var tzn = tz_(), known = roomsMap_(), out = []
  logTabs_().forEach(function (t) {
    var sh = t.sheet, n = lastDataRow_(t), c = t.col; if (n <= t.headerRow) return
    var h = n - t.headerRow, r0 = t.headerRow + 1, w = sh.getLastColumn()
    var val = sh.getRange(r0, 1, h, w).getValues(), disp = sh.getRange(r0, 1, h, w).getDisplayValues()
    val.forEach(function (row, i) {
      var name = norm_(row[c.name - 1]); if (!name) return
      var pp = paxParts_(row[c.pax - 1]), extra = c.extra ? row[c.extra - 1] : '', rawRoom = norm_(row[c.room - 1])
      var a = toParts_(row[c.inD - 1], tzn), b = toParts_(row[c.outD - 1], tzn)
      var rooms = roomParts_(rawRoom, known) || (rawRoom ? [roomKey_(rawRoom)] : [])
      out.push({
        tab: sh.getName(), row: r0 + i, name: name, pax: pp.pax, extra: pp.extra != null ? pp.extra : (typeof extra === 'number' ? extra : null),
        room: rawRoom, rooms: rooms, siteRooms: rooms.map(function (r) { return typeof known[r] === 'string' ? known[r] : '' }),
        roomKnown: rooms.length > 0 && rooms.every(function (r) { return !!known[r] }),
        checkIn: a ? iso_(a) : '', checkOut: b ? iso_(b) : '', inRaw: disp[i][c.inD - 1], outRaw: disp[i][c.outD - 1],
        inTime: c.inT ? timeText_(disp[i][c.inT - 1]) : '', outTime: c.outT ? timeText_(disp[i][c.outT - 1]) : '',
        status: c.status ? norm_(row[c.status - 1]) : '', ref: c.ref ? norm_(row[c.ref - 1]) : '', notes: c.notes ? norm_(row[c.notes - 1]) : ''
      })
    })
  })
  return out
}

/* ---------------------------------------------------------------- 2. problems */
function problems_(rows) {
  var out = [], today = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'), seenRoom = {}
  function add(r, what, fix) { out.push([r.tab, r.row, r.name, what, fix]) }
  rows.forEach(function (r) {
    if (!r.checkIn) add(r, 'Check-in date is missing or not a date (' + (r.inRaw || 'empty') + ')', 'Type it as day/month/year')
    if (!r.checkOut) add(r, 'Check-out date is missing or not a date (' + (r.outRaw || 'empty') + ')', 'Type it as day/month/year')
    if (r.checkIn && r.checkOut) {
      var n = days_(textDate_(r.checkIn), textDate_(r.checkOut))
      if (n < 1) add(r, 'Check-out is not after check-in', 'Check both dates (day and month may be swapped)')
      else if (n > CONFIG.MAX_NIGHTS) add(r, n + ' nights is very long', 'Check the dates, or ignore if it is a real long stay')
    }
    if (r.pax == null) add(r, 'Pax is empty or not a number', 'Enter the number of guests')
    if (!r.room) add(r, 'No room', 'Pick a room from the dropdown')
    else if (!r.roomKnown) add(r, 'Room "' + r.room + '" is not in the Rooms tab', 'Add the code to Rooms, or run "Split multi-room rows" if it names several rooms')
    if (!r.status) add(r, 'No status', 'Pick Reserved, Checked-In, Checked-Out, Cancelled or No-show')
    else if (CONFIG.STATUSES.indexOf(r.status) < 0) add(r, 'Status "' + r.status + '" is not one of the list', 'Pick from the dropdown')
    if (r.status === 'Checked-Out' && r.checkOut > today) add(r, 'Marked Checked-Out but the check-out date is in the future', 'Fix the date or the status')
    if (r.status === 'Reserved' && r.checkOut && r.checkOut < today) add(r, 'Still Reserved but the stay is over', 'Mark it Checked-Out, Cancelled or No-show')
    if (r.checkIn && r.checkOut && r.status !== 'Cancelled' && r.status !== 'No-show') r.rooms.forEach(function (rm) { (seenRoom[rm] = seenRoom[rm] || []).push(r) })
  })
  Object.keys(seenRoom).forEach(function (rm) {
    var l = seenRoom[rm].slice().sort(function (a, b) { return a.checkIn < b.checkIn ? -1 : 1 })
    for (var i = 1; i < l.length; i++) for (var j = i - 1; j >= 0; j--) if (l[j].checkOut > l[i].checkIn && l[j].checkIn < l[i].checkOut) { add(l[i], 'Room ' + rm + ' is also booked by ' + l[j].name + ' (' + l[j].checkIn + ' to ' + l[j].checkOut + ', row ' + l[j].row + ')', 'One of the two is in the wrong room or dates'); break }
  })
  return out
}
function checkProblems() {
  var ss = SpreadsheetApp.getActive(), rows = readLog_(), list = problems_(rows)
  var sh = ss.getSheetByName('Needs fixing') || ss.insertSheet('Needs fixing'); sh.clear()
  sh.getRange(1, 1, 1, 5).setValues([['Tab', 'Row', 'Guest', 'What is wrong', 'What to do']]).setFontWeight('bold').setBackground('#106880').setFontColor('#ffffff')
  if (list.length) sh.getRange(2, 1, list.length, 5).setValues(list)
  else sh.getRange(2, 1).setValue('Nothing to fix. Every row can be read by the site.')
  sh.setFrozenRows(1); sh.autoResizeColumns(1, 5)
  SpreadsheetApp.getUi().alert(rows.length + ' guest rows read. ' + (list.length ? list.length + ' things to fix, listed in the "Needs fixing" tab.' : 'No problems found.'))
}

/* ---------------------------------------------------------------- 3. split multi-room rows */
function splitRooms() {
  var ui = SpreadsheetApp.getUi(), known = roomsMap_()
  if (!Object.keys(known).length) return ui.alert('Fill in the "Rooms" tab first (run step 1), so I know which codes are rooms.')
  var jobs = []
  logTabs_().forEach(function (t) {
    var n = lastDataRow_(t); if (n <= t.headerRow) return
    t.sheet.getRange(t.headerRow + 1, t.col.room, n - t.headerRow, 1).getValues().forEach(function (r, i) { var p = roomParts_(r[0], known); if (p) jobs.push({ t: t, row: t.headerRow + 1 + i, parts: p }) })
  })
  if (!jobs.length) return ui.alert('No rows need splitting.')
  if (ui.alert('Split rows', jobs.length + ' rows name more than one room. Each becomes one row per room. The pax stays on the first row only, so guests are not counted twice. A backup is made first. Continue?', ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return
  var done = {}; jobs.forEach(function (j) { var k = j.t.sheet.getName(); if (!done[k]) { backup_(j.t); done[k] = true } })
  // bottom to top so row numbers above stay valid
  jobs.sort(function (a, b) { return a.t.sheet.getName() === b.t.sheet.getName() ? b.row - a.row : (a.t.sheet.getName() < b.t.sheet.getName() ? -1 : 1) })
  jobs.forEach(function (j) {
    var sh = j.t.sheet, c = j.t.col, extraRows = j.parts.length - 1
    sh.insertRowsAfter(j.row, extraRows)
    for (var k = 1; k <= extraRows; k++) {
      sh.getRange(j.row, 1, 1, sh.getLastColumn()).copyTo(sh.getRange(j.row + k, 1, 1, sh.getLastColumn()))
      sh.getRange(j.row + k, c.room).setValue(j.parts[k])
      if (c.pax) sh.getRange(j.row + k, c.pax).clearContent()
      if (c.extra) sh.getRange(j.row + k, c.extra).clearContent()
      if (c.notes) sh.getRange(j.row + k, c.notes).setValue('Same booking as row ' + j.row + ' (pax counted there)')
    }
    sh.getRange(j.row, c.room).setValue(j.parts[0])
    if (c.notes) sh.getRange(j.row, c.notes).setValue('Split from "' + j.parts.join(' & ') + '"')
  })
  ui.alert('Done', jobs.length + ' rows were split. Run "Check for problems" to confirm.', ui.ButtonSet.OK)
}

/* ---------------------------------------------------------------- the feed for the site */
function doGet(e) {
  var key = e && e.parameter && e.parameter.key || ''
  if (!CONFIG.SECRET || CONFIG.SECRET.length < 16) return json_({ ok: false, error: 'not-configured' })
  if (!same_(key, CONFIG.SECRET)) return json_({ ok: false, error: 'forbidden' })
  try {
    var rows = readLog_(), bad = problems_(rows).length
    return json_({ ok: true, version: 'guest-log-2026-12-15-a', generated: Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd'T'HH:mm:ssXXX"), rowCount: rows.length, problemCount: bad,
      rows: rows.map(function (r) { return { tab: r.tab, row: r.row, name: r.name, pax: r.pax, extra: r.extra, rooms: r.rooms, siteRooms: r.siteRooms, checkIn: r.checkIn, checkOut: r.checkOut, inTime: r.inTime, outTime: r.outTime, status: r.status, ref: r.ref } }) })
  } catch (err) { return json_({ ok: false, error: 'read-failed' }) }
}
function same_(a, b) { a = String(a); b = String(b); if (a.length !== b.length) return false; var d = 0; for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0 }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON) }
