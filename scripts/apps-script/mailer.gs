/**
 * Atelevi mail sender: sends staff sign-in codes from your own Gmail, for free (about 100 a day).
 * Setup is in docs/STAFF-SIGN-IN.md. The secret lives in Project Settings > Script properties as MAIL_SECRET, never in this file.
 */
function doPost(e) {
  try {
    var secret = PropertiesService.getScriptProperties().getProperty('MAIL_SECRET');
    var d = JSON.parse(e.postData.contents);
    if (!secret || d.secret !== secret) return reply_(false);
    // Only sign-in mail to one plain address: a leaked secret cannot turn this into a spam machine.
    if (typeof d.to !== 'string' || !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(d.to)) return reply_(false);
    if (typeof d.subject !== 'string' || d.subject.indexOf('Your Atelevi sign-in code') !== 0) return reply_(false);
    if (typeof d.text !== 'string' || d.text.length > 1000) return reply_(false);
    MailApp.sendEmail({ to: d.to, subject: d.subject, body: d.text, name: 'Atelevi Guest House' });
    return reply_(true);
  } catch (err) {
    return reply_(false);
  }
}
function reply_(ok) {
  return ContentService.createTextOutput(JSON.stringify({ ok: ok })).setMimeType(ContentService.MimeType.JSON);
}
