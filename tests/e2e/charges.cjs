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

  const staff = await ctx.newPage();
  staff.on('pageerror', e => errs.push('staff: ' + e));
  await staff.goto('http://localhost:4173/#/login'); await staff.waitForTimeout(300);
  await staff.getByRole('button', { name: 'Open as Super admin' }).click(); await staff.waitForTimeout(400);
  const before = await guest.locator('.price-panel').innerText();
  ok('review shows VAT as included, no change to total', /VAT/.test(before) && /Already included/.test(before) && /10,026/.test(before), before.replace(/\n/g, ' | '));
  await staff.goto('http://localhost:4173/#/super/pricing'); await staff.waitForTimeout(300);
  await staff.getByRole('tab', { name: 'Charges' }).click(); await staff.waitForTimeout(200);
  await staff.screenshot({ path: `${out}/20-charges-tab.png`, fullPage: true });
  await staff.locator('.edit-card').nth(1).locator('label.switch').click(); await staff.waitForTimeout(200);
  await staff.getByRole('button', { name: 'Publish prices' }).click();
  await staff.getByRole('button', { name: /Publish version 4/ }).click(); await staff.waitForTimeout(400);
  await guest.waitForTimeout(500);
  const after = await guest.locator('.price-panel').innerText();
  // service charge is 10% of the price after the promo
  ok('guest review now has Service charge and a higher total', /Service charge/.test(after) && !/Total\s*₱10,026/.test(after), after.replace(/\n/g, ' | '));
  await guest.screenshot({ path: `${out}/21-review-with-charge.png`, fullPage: true });
  await guest.getByRole('button', { name: /Send inquiry on Messenger/ }).click(); await guest.waitForTimeout(400);
  const sent = await guest.locator('.sent-card').innerText();
  ok('message lists the service charge', /Service charge: \+₱/.test(sent), sent.replace(/\n/g, ' | '));
  console.log(JSON.stringify({ pass, fail, bad, errors: errs }, null, 1));
  await b.close();
})();
