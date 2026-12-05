/**
 * Atelevi backup receiver: keeps a readable copy of the booking data in THIS spreadsheet.
 * Setup is in docs/BACKUP.md. Put this code in the backup sheet itself (Extensions > Apps Script).
 * The secret lives in Project Settings > Script properties as BACKUP_SECRET, never in this file.
 * Each request replaces one tab; nothing else in the spreadsheet is touched, and nothing is ever read back out.
 */
var TABS = ['Backup info', 'Inquiries', 'Rooms', 'Rates', 'Settings', 'People', 'Change log'];
var MAX_ROWS = 20000, MAX_COLS = 30;

function doPost(e) {
  try {
    var secret = PropertiesService.getScriptProperties().getProperty('BACKUP_SECRET');
    var d = JSON.parse(e.postData.contents);
    if (!secret || typeof d.secret !== 'string' || !same_(d.secret, secret)) return reply_({ ok: false, error: 'wrong secret' });
    // only the tabs the system knows; a leaked secret cannot make arbitrary sheets
    var name = String(d.name || '');
    if (TABS.indexOf(name) < 0 && !/^Prices v\d{1,6}$/.test(name)) return reply_({ ok: false, error: 'unknown tab' });
    if (!Array.isArray(d.header) || !Array.isArray(d.rows) || d.rows.length > MAX_ROWS || d.header.length > MAX_COLS) return reply_({ ok: false, error: 'bad data' });

    var book = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = book.getSheetByName(name) || book.insertSheet(name);
    // older price tabs ("Prices v3") are removed so only the live one remains
    if (/^Prices v/.test(name)) book.getSheets().forEach(function (s) { if (/^Prices v/.test(s.getName()) && s.getName() !== name && book.getSheets().length > 1) book.deleteSheet(s); });

    var cols = d.header.length, rows = d.rows.length;
    sheet.clearContents();
    sheet.getRange(1, 1, 1, cols).setValues([d.header]).setFontWeight('bold').setBackground('#e4f3f6');
    sheet.setFrozenRows(1);
    for (var i = 0; i < rows; i += 2000) {
      var chunk = d.rows.slice(i, i + 2000).map(function (r) { var o = r.slice(0, cols); while (o.length < cols) o.push(''); return o; });
      sheet.getRange(2 + i, 1, chunk.length, cols).setValues(chunk);
    }
    if (rows === 0) sheet.getRange(2, 1).setValue('(none yet)');
    return reply_({ ok: true, rows: rows });
  } catch (err) {
    return reply_({ ok: false, error: 'script error' });
  }
}
// compares without stopping at the first different character
function same_(a, b) {
  if (a.length !== b.length) return false;
  var x = 0;
  for (var i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}
function reply_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
