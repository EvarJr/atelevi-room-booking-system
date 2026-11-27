const { chromium } = require('playwright');
const out = 'shots/after';
let pass = 0, fail = 0; const bad = [];
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; bad.push(name + (extra ? ' :: ' + extra : '')); } };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route(/images\.unsplash\.com|fonts\.googleapis|fonts\.gstatic/, r => r.abort());
  const errs = [];
  const guest = await ctx.newPage();
  guest.on('pageerror', e => errs.push('guest: ' + e)); guest.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errs.push('guest console: ' + m.text()); });
  await guest.goto('http://localhost:4173/'); await guest.waitForTimeout(400);
  await guest.screenshot({ path: `${out}/01-home.png`, fullPage: true });

  // ---- date picker ----
  await guest.getByRole('button', { name: /Check-in to check-out/ }).click();
  await guest.waitForTimeout(200);
  const dec = await guest.locator('.dp-month').first().innerText();
  ok('picker opens on a month', /2026|2027/.test(dec));
  await guest.screenshot({ path: `${out}/02-datepicker.png` });
  const partial = await guest.locator('.calendar-grid button.partial').count();
  const booked = await guest.locator('.calendar-grid button.booked').count();
  ok('picker marks partly booked days', partial > 0, String(partial));
  await guest.getByRole('button', { name: 'Close' }).first().click();

  // ---- search with the default demo stay ----
  await guest.getByRole('button', { name: /Search rooms/ }).click(); await guest.waitForTimeout(300);
  ok('results route', guest.url().endsWith('#/results'));
  const txt = await guest.locator('.room-list').innerText();
  ok('Twin is partly booked with a free-run hint', /Partly booked/.test(txt) && /Free Dec 18 to 19/.test(txt));
  ok('Accessible room partly booked, free Dec 20 to 21', /Free Dec 20 to 21/.test(txt));
  ok('Single room says it fits 1 adult', /fits up to 1 adults/.test(txt));
  await guest.screenshot({ path: `${out}/03-results.png`, fullPage: true });

  // select Family Room only
  const family = guest.locator('.room-card', { hasText: 'Family Room' });
  await family.getByRole('button', { name: 'Select room' }).click();
  const tray = await guest.locator('.selection-tray').innerText();
  ok('tray total = 10,026 (hand calculated)', /₱10,026/.test(tray), tray.replace(/\n/g, ' | '));
  ok('tray shows the promo saving', /you save ₱1,114/.test(tray));
  await guest.screenshot({ path: `${out}/04-results-selected.png`, fullPage: true });

  // ---- review ----
  await guest.getByRole('button', { name: /Review and send/ }).click(); await guest.waitForTimeout(300);
  const rev = await guest.locator('.price-panel').innerText();
  ok('review total matches tray', /Total\s*₱10,026/.test(rev.replace(/\n/g, ' ')), rev.replace(/\n/g, ' | '));
  ok('review shows the peak season split', /₱3,200 × 2 nights/.test(rev) && /₱3,840 × 1 night \(Peak season\)/.test(rev), rev.replace(/\n/g, ' | '));
  await guest.getByPlaceholder(/Arrival time/).fill('Arriving by ferry at 3 PM');
  await guest.screenshot({ path: `${out}/05-review.png`, fullPage: true });

  // promo code: valid but worse than the automatic offer
  await guest.getByPlaceholder('Try FBFAN').fill('FBFAN');
  await guest.getByRole('button', { name: 'Apply' }).click();
  ok('worse code explained, total unchanged', /saves more/.test(await guest.locator('.promo-box').innerText()) && /₱10,026/.test(await guest.locator('.price-panel').innerText()));
  await guest.getByPlaceholder('Try FBFAN').fill('NOPE'); await guest.getByRole('button', { name: 'Apply' }).click();
  ok('unknown code explained', /do not recognise/.test(await guest.locator('.promo-box').innerText()));
  await guest.getByPlaceholder('Try FBFAN').fill('');

  // ---- a price change published by staff while the guest is on the review page ----
  const staff = await ctx.newPage();
  staff.on('pageerror', e => errs.push('staff: ' + e));
  await staff.goto('http://localhost:4173/#/login'); await staff.waitForTimeout(300);
  await staff.getByRole('button', { name: 'Open as Super admin' }).click(); await staff.waitForTimeout(400);
  await staff.screenshot({ path: `${out}/10-super-overview.png`, fullPage: true });
  await staff.goto('http://localhost:4173/#/super/pricing'); await staff.waitForTimeout(300);
  await staff.locator('select[aria-label="Room"]').selectOption('family');
  await staff.getByLabel('Price for 3 guests').fill('3300');
  await staff.screenshot({ path: `${out}/11-pricing-draft.png`, fullPage: true });
  const prev = await staff.locator('.quote-preview').innerText();
  ok('preview shows guests-now vs after-publish', /10,026/.test(prev) && /10,314/.test(prev), prev.replace(/\n/g, ' | '));
  await staff.getByRole('button', { name: 'Publish prices' }).click();
  await staff.getByRole('button', { name: /Publish version 4/ }).click(); await staff.waitForTimeout(300);

  // back on the guest page: the review page should still show the old number until it is sent, and send must catch the change
  await guest.waitForTimeout(400);
  const live = await guest.locator('.price-panel').innerText();
  ok('storage sync: open guest page now shows the new total', /10,314/.test(live), live.replace(/\n/g, ' | '));

  // ---- send ----
  await guest.getByRole('button', { name: /Send inquiry on Messenger/ }).click(); await guest.waitForTimeout(400);
  ok('send goes to the sent page', guest.url().endsWith('#/sent'), guest.url());
  const sent = await guest.locator('.sent-card').innerText();
  const code = (sent.match(/BQ-[A-Z0-9]{4}/) || [])[0];
  ok('reference code created', !!code, code);
  ok('message has the total, promo and typed request', /Total: ₱10,314 \(includes 10% off Nov to Mar\)/.test(sent) && /Request: Arriving by ferry at 3 PM/.test(sent), sent.replace(/\n/g, ' | '));
  ok('message lists the room split', /Family Room: 3 adults, 1 kid \(age 8\)/.test(sent));
  await guest.screenshot({ path: `${out}/06-sent.png`, fullPage: true });

  // ---- admin sees the inquiry, with the same total ----
  await staff.goto('http://localhost:4173/#/super/inquiries'); await staff.waitForTimeout(400);
  const first = await staff.locator('.table-row').first().innerText();
  ok('new inquiry is first in the inbox with the same total', first.includes(code) && /10,314/.test(first), first.replace(/\n/g, ' | '));
  await staff.screenshot({ path: `${out}/12-inbox.png`, fullPage: true });
  await staff.locator('.table-row').first().click(); await staff.waitForTimeout(200);
  await staff.screenshot({ path: `${out}/13-inquiry-detail.png` });
  const drawer = await staff.locator('.detail-drawer').innerText();
  ok('detail shows price version 4', /price version 4/.test(drawer));
  // mark Booked -> guest availability closes
  await staff.locator('.detail-drawer select').selectOption('Booked');
  await staff.getByRole('button', { name: 'Save changes' }).click();
  await staff.getByRole('button', { name: /Yes, mark as booked/ }).click(); await staff.waitForTimeout(300);
  await guest.goto('http://localhost:4173/#/results'); await guest.waitForTimeout(400);
  await guest.getByRole('button', { name: 'Available only' }).click(); await guest.waitForTimeout(150);
  ok('booked room is hidden when Available only is on', (await guest.locator('.room-card', { hasText: 'Family Room' }).count()) === 0);
  await guest.getByRole('button', { name: 'Available only' }).click(); await guest.waitForTimeout(150);
  const after = await guest.locator('.room-card', { hasText: 'Family Room' }).innerText();
  ok('booked inquiry closes the room on the guest page', /Not available for these dates/.test(after), after.replace(/\n/g, ' | '));

  // overlap warnings (seeded: BQ-4F7K vs BQ-2H9C)
  await staff.goto('http://localhost:4173/#/super/inquiries'); await staff.waitForTimeout(300);
  ok('overlap flags exist in the inbox', (await staff.locator('.ov-flag').count()) >= 2, String(await staff.locator('.ov-flag').count()));
  await staff.goto('http://localhost:4173/#/super/calendar'); await staff.waitForTimeout(300);
  await staff.screenshot({ path: `${out}/14-calendar.png`, fullPage: true });
  for (const sec of ['rooms', 'content', 'reports', 'admins', 'audit', 'security', 'system', 'notifications', 'account']) {
    await staff.goto(`http://localhost:4173/#/super/${sec}`); await staff.waitForTimeout(250);
    await staff.screenshot({ path: `${out}/20-${sec}.png`, fullPage: true });
  }
  const audit = await (async () => { await staff.goto('http://localhost:4173/#/super/audit'); await staff.waitForTimeout(200); return staff.locator('.audit-table').innerText(); })();
  ok('audit log has the status change and the price publish', /Inquiry status/.test(audit) && /Prices published/.test(audit));

  // ---- maintenance ----
  await staff.goto('http://localhost:4173/#/super/system'); await staff.waitForTimeout(200);
  await staff.getByLabel(/Maintenance is off/).check({ force: true }); await staff.waitForTimeout(200);
  const g2 = await ctx.newPage(); await g2.goto('http://localhost:4173/'); await g2.waitForTimeout(300);
  // the staff session is stored in the same browser profile; use a fresh context for a true guest
  const ctx2 = await b.newContext({ viewport: { width: 390, height: 800 } });
  const raw = await staff.evaluate(() => localStorage.getItem('atelevi-demo-v1'));
  const gp = await ctx2.newPage(); await ctx2.route(/images\.unsplash\.com|fonts\./, r => r.abort());
  await gp.goto('http://localhost:4173/'); await gp.evaluate((r) => { const s = JSON.parse(r); s.session = null; localStorage.setItem('atelevi-demo-v1', JSON.stringify(s)); }, raw); await gp.reload(); await gp.waitForTimeout(300);
  ok('guest sees only the maintenance notice', /making improvements/.test(await gp.locator('body').innerText()));
  await gp.screenshot({ path: `${out}/30-maintenance-mobile.png` });
  ok('staff preview still sees the guest site', /Maintenance is ON/.test(await g2.locator('body').innerText()));
  await staff.getByLabel(/Maintenance is ON/).uncheck({ force: true });

  // ---- mobile guest flow ----
  const m = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await m.route(/images\.unsplash\.com|fonts\./, r => r.abort());
  const mp = await m.newPage(); mp.on('pageerror', e => errs.push('mobile: ' + e));
  await mp.goto('http://localhost:4173/'); await mp.waitForTimeout(400);
  await mp.screenshot({ path: `${out}/40-m-home.png` });
  await mp.getByRole('button', { name: /Check-in to check-out/ }).click(); await mp.waitForTimeout(200);
  await mp.screenshot({ path: `${out}/41-m-picker.png` });
  await mp.getByRole('button', { name: 'Close' }).first().click();
  await mp.getByRole('button', { name: /Search rooms/ }).click(); await mp.waitForTimeout(300);
  await mp.locator('.room-card', { hasText: 'Barkada' }).getByRole('button', { name: 'Select room' }).click();
  await mp.screenshot({ path: `${out}/42-m-results.png` });
  const noScroll = await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  ok('mobile results page has no sideways scroll', noScroll);
  await mp.getByRole('button', { name: /Edit guests per room/ }).click(); await mp.waitForTimeout(200);
  await mp.screenshot({ path: `${out}/43-m-tray.png` });
  await mp.goto('http://localhost:4173/#/super'); await mp.waitForTimeout(300);

  console.log(JSON.stringify({ pass, fail, bad, errors: errs.slice(0, 10) }, null, 1));
  await b.close();
})().catch(e => { console.error('SCRIPT ERROR', e); process.exit(1); });
