// Parts 28.03–28.05 (briefs P734–P736): forecasts and anomalies, extraction review and vision suggestions at 1280, 768 and 360 px, with the roles each brief names.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { db, open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { adWorld } from './ad-fixture.js';

// P734 the permitted users (PROCMGR prepares and reviews, PCMGR approves and exports) and the governance reviewers (DIR, AUD: read only); PM is
// refused. The forecast's scope and totals equal the server's; no data; the anomaly review note; the model form's checks and a code in use; a
// retire reason; the back-test export; a missing model; limited connectivity. P735 the permitted users (FINEX, DOC) and the reviewer (AUD);
// PM is refused: the queue's scope and export, a search too short, an untouched accept, a valid accept, a stale reject with Reload, a missing
// extraction. P736 the permitted user (HSEE) and the reviewer (AUD); FINEX is refused: a wrong mark without a reason, a description too
// short (kept), a confirm, a stale decision with Reload, the performance total equal to the server, no data and a missing photograph.
const small = (page, root) => page.getByTestId(root).locator(':is(button, a, select, input:not([type=checkbox]):not([type=radio]), textarea, summary):visible')
  .evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => n.outerHTML.slice(0, 90)));
const noOverflow = (page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const worlds = {};
const worldOf = async (request, info) => { const w = await (worlds[info.project.name] ??= adWorld(request, `a${info.project.name[0]}${Date.now().toString(36).slice(-5)}`)); w.bind(request); return w; };
const refused = async (browser, info, w, role, path, href) => {
  const { page, context } = await open(browser, info, w.c, role, w.u(role), path);
  await expect(page.getByTestId('no-permission')).toBeVisible();
  const nav = await menu(page);
  await expect(nav.locator(`a[href="${href}"]`)).toHaveCount(0);
  await context.close();
};

test('P734 forecasts and anomalies: scope and totals, no data, review note, model checks, reason, export, missing, connectivity, refusals', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await open(browser, info, w.c, 'PROCMGR', w.u('PROCMGR'), `/ai/forecasts?itemId=${w.item}&region=TS`);
  const errors = watch(page);
  // the menu and the direct link agree
  await expect((await menu(page)).locator('a[href="/ai/forecasts"]')).toHaveCount(1);
  if (info.project.name === 'mobile') await page.keyboard.press('Escape');
  // the official forecast: its scope, unit and as-of date; the tiles equal the table and the server
  const f = await w.call('PROCMGR', w.u('PROCMGR'), 'get', `/ai/forecasts?useCase=RATE&itemId=${w.item}&region=TS`);
  const scope = page.getByTestId('af-scope');
  await expect(scope).toContainText(`${f.history.length} months recorded, ${f.history[0].period} to ${f.history.at(-1).period}`);
  await expect(scope).toContainText('forecast 6 months ahead');
  await expect(scope).toContainText('(IST) · values in ₹ per base unit');
  await expect(page.getByTestId('af-label')).toContainText('Official · model RATE_REG v1');
  await expect(page.getByTestId('af-next')).toContainText(f.next.value.toFixed(2));
  const firstForecast = page.getByTestId('af-points').locator('tr[data-kind="FORECAST"]').first();
  await expect(firstForecast).toContainText(f.next.period);
  await expect(firstForecast).toContainText(f.next.value.toFixed(2));
  await expect(page.getByTestId('af-points').locator('th').nth(2)).toHaveText('Value (₹ per base unit)');
  await expect(page.getByTestId('af-points-count')).toHaveText(`6 of ${f.history.length} recorded months and the 6 forecast months`);
  await page.getByTestId('af-all').click();
  await expect(page.getByTestId('af-points').locator('tbody tr')).toHaveCount(f.points.length);
  await expect(page.getByTestId('af-points-count')).toHaveText(`${f.history.length} of ${f.history.length} recorded months and the 6 forecast months`);
  await noOverflow(page);
  expect(await small(page, 'af-page')).toEqual([]);
  // no data: three rates of sand are not enough; the scope still says what was looked at
  await page.goto(`/ai/forecasts?itemId=${w.sand}&region=TS`);
  await expect(page.getByTestId('af-scope')).toContainText('3 months recorded');
  await expect(page.getByTestId('empty-state')).toContainText('Not enough history yet');
  // limited connectivity: the forecast request fails once, then Try again loads it
  await page.route('**/api/v1/ai/forecasts?*', (r) => r.abort('internetdisconnected'));
  await page.goto(`/ai/forecasts?itemId=${w.item}&region=TS`);
  await expect(page.getByTestId('error-state')).toBeVisible();
  await page.unroute('**/api/v1/ai/forecasts?*');
  await page.getByTestId('error-state').getByRole('button').click();
  await expect(page.getByTestId('af-next')).toContainText(f.next.value.toFixed(2));
  // anomalies: the open total equals the kinds and the server; the note is checked; the decision is said
  const server = await w.call('PROCMGR', w.u('PROCMGR'), 'get', '/ai/anomalies');
  await page.getByTestId('af-tabs').getByRole('tab', { name: 'Anomalies' }).click();
  await expect(page.locator('#af-panel')).toHaveAttribute('aria-labelledby', 'af-tab-anomalies');
  await expect(page.getByTestId('af-open-all')).toContainText(String(server.total));
  await expect(page.getByTestId('af-scope')).toContainText(`Showing ${server.total} of ${server.total} flags · To review · All kinds.`);
  await expect(page.getByTestId('af-anomaly')).toHaveCount(server.total);
  const flag = page.getByTestId('af-anomaly').filter({ hasText: '/OUT' });
  await flag.getByTestId('af-confirm').click();
  await flag.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByTestId('af-review-errors')).toBeFocused();
  await expect(page.getByTestId('af-review-errors')).toContainText('Note: Write a note of at least 5 characters');
  await flag.getByLabel('Note *').fill('Bill');
  await flag.getByRole('button', { name: 'Confirm' }).click();
  await expect(flag.getByLabel('Note *')).toHaveValue('Bill');
  await flag.getByLabel('Note *').fill('Billed above the rate contract');
  await flag.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByTestId('af-notice')).toContainText(`Confirmed: CEM-OPC on PO/AD/${w.T}/OUT`);
  await expect(page.getByTestId('af-anomaly')).toHaveCount(server.total - 1);
  // a new model: an untouched form, then a code already used for another forecast, said at the code; what was typed is kept
  await page.getByTestId('af-tabs').getByRole('tab', { name: 'Models & back-testing' }).click();
  await page.getByTestId('af-new-model').click();
  await page.getByLabel('Code *').fill('');
  await page.getByTestId('af-model-form').getByRole('button', { name: 'Save' }).click();
  const mErr = page.getByTestId('af-model-form-errors');
  await expect(mErr).toBeFocused();
  await expect(mErr).toContainText('Code: Use 2 to 40 letters');
  await expect(mErr).toContainText('Name: Name the model');
  await page.getByLabel('Code *').fill('RATE_REG');
  await page.getByLabel('Name *').fill('Collections smoothing');
  await page.getByLabel('Forecast *').selectOption('COLLECTIONS');
  await page.getByTestId('af-model-form').getByRole('button', { name: 'Save' }).click();
  await expect(mErr).toContainText('Code: The model RATE_REG is for Material rate; use another code.');
  await expect(page.getByLabel('Name *')).toHaveValue('Collections smoothing');
  await page.getByTestId('af-model-form').getByRole('button', { name: 'Cancel' }).click();
  await noOverflow(page);
  expect(await small(page, 'af-page')).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();

  // the approver: a retire without a reason is said (nothing retired); the back-test export shows its outcome; a missing model is said
  const p2 = await open(browser, info, w.c, 'PCMGR', w.u('PCMGR'), `/ai/forecasts?tab=models&id=${w.model}`);
  await p2.page.getByTestId('af-retire').click();
  await expect(p2.page.getByTestId('af-model-errors')).toContainText('Give a reason of at least 5 characters.');
  await expect(p2.page.getByTestId('af-model')).toContainText('Official');
  const rows = await p2.page.getByTestId('af-backtest-rows').locator('tbody tr').count();
  await expect(p2.page.locator('#af-bt-export-note')).toContainText(`The file holds the ${rows} periods above`);
  const dl = p2.page.waitForEvent('download');
  await p2.page.getByTestId('af-bt-export').click();
  expect((await dl).suggestedFilename()).toMatch(/\.xlsx$/);
  await expect(p2.page.getByTestId('af-bt-export-outcome')).toHaveText(`Saved the back-test: ${rows} periods as XLSX.`);
  await p2.page.goto('/ai/forecasts?tab=models&id=999999');
  await expect(p2.page.getByTestId('ai-missing')).toContainText('This model does not exist');
  await p2.page.getByTestId('ai-missing').getByRole('button', { name: 'Back to the list' }).click();
  await expect(p2.page.getByTestId('af-models')).toBeVisible();
  // the approver may not see purchase orders: no flag is shown, and the page says why
  await p2.page.goto('/ai/forecasts?tab=anomalies');
  await expect(p2.page.getByTestId('af-scope')).toContainText('Only flags whose source record you may see are listed');
  await expect(p2.page.getByTestId('af-anomaly')).toHaveCount(0);
  await p2.context.close();
  // the governance reviewer reads the model: no back-test, no export, no retire
  const p3 = await open(browser, info, w.c, 'AUD', w.u('AUD'), `/ai/forecasts?tab=models&id=${w.model}`);
  await expect(p3.page.getByTestId('af-model')).toContainText('Official');
  await expect(p3.page.getByTestId('af-bt-export')).toHaveCount(0);
  await expect(p3.page.getByTestId('af-retire')).toHaveCount(0);
  await expect(p3.page.getByTestId('af-provenance')).toContainText('never post, approve or change actuals');
  await p3.context.close();
  await refused(browser, info, w, 'PM', '/ai/forecasts', '/ai/forecasts');
});

test('P735 extraction review: scope and export, search, untouched accept, valid accept, stale reject, missing, refusals', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await open(browser, info, w.c, 'FINEX', w.u('FINEX'), '/ai/documents');
  const errors = watch(page);
  const server = await w.call('FINEX', w.u('FINEX'), 'get', '/ai/documents');
  await expect(page.getByTestId('di-scope')).toContainText(`Showing ${server.total} of ${server.total} · To review · All types`);
  await expect(page.getByTestId('di-open-all')).toContainText(String(Object.values(server.open).reduce((a, b) => a + b, 0)));
  await expect(page.getByTestId('di-row')).toHaveCount(server.total);
  // the export holds the listed extractions and says so
  await expect(page.locator('#di-export-note')).toContainText(`The file holds the ${server.total} extractions of these filters`);
  await page.locator('#di-format').selectOption('csv');
  const dl = page.waitForEvent('download');
  await page.getByTestId('di-export').click();
  const file = readFileSync(await (await dl).path(), 'utf8').trim().split('\n');
  expect(file.filter((l) => /DIX\//.test(l))).toHaveLength(server.total);
  await expect(page.getByTestId('di-export-outcome')).toHaveText(`Saved ${server.total} extractions as CSV.`);
  // a search of one character is said at the field; a real one narrows the list and the scope says it
  await page.getByRole('searchbox', { name: /^Search the text/ }).fill('R');
  await page.getByTestId('di-find').click();
  await expect(page.getByTestId('di-page')).toContainText('Type at least 2 characters');
  await page.getByRole('searchbox', { name: /^Search the text/ }).fill('RB/EE');
  await page.getByTestId('di-find').click();
  await expect(page.getByTestId('di-row')).toHaveCount(1);
  await expect(page.getByTestId('di-scope')).toContainText('text “RB/EE”');
  // no data: nothing accepted yet
  await page.goto('/ai/documents?status=ACCEPTED');
  await expect(page.getByTestId('empty-state')).toContainText('No extraction matches');
  await expect(page.getByTestId('di-export')).toBeDisabled();
  // the invoice: an untouched accept says each missing thing and creates nothing; a correction typed is kept
  await page.goto(`/ai/documents?id=${w.invoice}`);
  await expect(page.getByTestId('di-review')).toContainText('Vendor found by its GSTIN: Shree Cement Traders Pvt Ltd');
  await expect(page.getByTestId('di-provenance')).toContainText('Accepting creates a draft only');
  await page.getByTestId('di-accept').click();
  const sum = page.getByTestId('di-errors');
  await expect(sum).toBeFocused();
  await expect(sum).toContainText('Vendor: Tick “I checked this” or correct the value.');
  await expect(sum).toContainText('Purchase order: Choose the purchase order this invoice is against.');
  await sum.getByRole('link', { name: /Purchase order/ }).click();
  await expect(page.getByLabel('Purchase order *')).toBeFocused();
  await expect(page.getByLabel('Purchase order *')).toHaveAttribute('aria-invalid', 'true');
  let d = db(); try { expect(d.prepare('SELECT COUNT(*) AS n FROM bill_vendor_invoices WHERE company_id = ?').get(w.c).n).toBe(0); } finally { d.close(); }
  await page.getByLabel('Invoice number').fill('INV-2026/0458');
  await page.getByTestId('di-confirm-vendorName').check();
  await page.getByLabel('Purchase order *').selectOption(String(w.po));
  await page.getByTestId('di-accept').click();
  await expect(page.getByTestId('di-notice')).toContainText('Accepted. A draft was created');
  await expect(page.getByTestId('di-applied')).toContainText('Draft created');
  d = db(); try { expect(d.prepare('SELECT status FROM bill_vendor_invoices WHERE company_id = ?').get(w.c).status).toBe('DRAFT'); } finally { d.close(); }
  await noOverflow(page);
  expect(await small(page, 'di-page')).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();
  // the letter: changed elsewhere (re-read), a reject is refused with Reload; then the reason is checked and the rejection said
  const p2 = await open(browser, info, w.c, 'DOC', w.u('DOC'), `/ai/documents?id=${w.letter}`);
  await expect(p2.page.getByTestId('di-review')).toContainText('rb-notice.pdf');
  d = db(); try { d.prepare('UPDATE di_extractions SET version = version + 1 WHERE id = ?').run(w.letter); } finally { d.close(); }
  await p2.page.getByLabel('Reason to reject').fill('Not addressed to us');
  await p2.page.getByTestId('di-reject').click();
  await expect(p2.page.getByTestId('di-errors')).toContainText('changed');
  await expect(p2.page.getByLabel('Reason to reject')).toHaveValue('Not addressed to us');
  // Keep the previous version on screen until the reviewer can see that decisions are locked.
  const detail = '/api/v1/ai/documents/' + w.letter;
  const reload = Promise.withResolvers();
  await p2.page.route('**' + detail, async route => {
    await reload.promise;
    await route.fallback();
  }, { times: 1 });
  const isDetail = r => r.request().method() === 'GET' && new URL(r.url()).pathname === detail;
  const [reloaded] = await Promise.all([
    p2.page.waitForResponse(isDetail),
    (async () => {
      try {
        await p2.page.getByTestId('di-reload').click();
        await expect(p2.page.getByTestId('di-reject')).toBeDisabled();
        await expect(p2.page.getByLabel('Reason to reject')).toHaveValue('Not addressed to us');
      } finally { reload.resolve(); }
    })(),
  ]);
  expect(reloaded.status()).toBe(200);
  await reloaded.finished();
  await expect(p2.page.getByTestId('di-reject')).toBeEnabled();
  await expect(p2.page.getByTestId('di-errors')).toHaveCount(0);
  await p2.page.getByLabel('Reason to reject').fill('No');
  await p2.page.getByTestId('di-reject').click();
  await expect(p2.page.getByTestId('di-errors')).toContainText('Reason to reject: Give a reason of at least 5 characters.');
  await p2.page.getByLabel('Reason to reject').fill('Not addressed to us');
  const [rejection, refreshed] = await Promise.all([
    p2.page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === detail + '/reject'),
    p2.page.waitForResponse(isDetail),
    p2.page.getByTestId('di-reject').click(),
  ]);
  expect(rejection.status()).toBe(200);
  expect(refreshed.status()).toBe(200);
  await refreshed.finished();
  await expect(p2.page.getByTestId('di-notice')).toHaveText('Rejected: rb-notice.pdf. Nothing was created.');
  await expect(p2.page.getByTestId('di-rejected')).toContainText('Not addressed to us');
  await p2.page.goto('/ai/documents?id=999999');
  await expect(p2.page.getByTestId('ai-missing')).toContainText('This extraction does not exist');
  await p2.context.close();
  // the reviewer reads: no accept, no reject
  const p3 = await open(browser, info, w.c, 'AUD', w.u('AUD'), `/ai/documents?id=${w.invoice}`);
  await expect(p3.page.getByTestId('di-review')).toContainText('shree-invoice.pdf');
  await expect(p3.page.getByTestId('di-accept')).toHaveCount(0);
  await expect(p3.page.getByTestId('di-reject')).toHaveCount(0);
  await p3.context.close();
  await refused(browser, info, w, 'PM', '/ai/documents', '/ai/documents');
});

test('P736 vision suggestions: wrong without a reason, short description kept, confirm, stale, performance total, no data, missing, refusals', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await open(browser, info, w.c, 'HSEE', w.u('HSEE'), '/ai/vision');
  const errors = watch(page);
  await expect(page.getByTestId('cv-scope')).toContainText('Showing 1 of 1 · To review');
  await expect(page.getByTestId('cv-row')).toHaveCount(1);
  await page.getByTestId('cv-row').getByRole('link').click();
  await expect(page.getByTestId('cv-scope')).toContainText('3 suggestions · 3 to decide');
  // marked wrong without a reason: said at the field; then with one
  const slab = page.getByTestId('cv-sug').filter({ hasText: 'Slab cast' });
  await slab.getByTestId('cv-wrong').click();
  await slab.getByTestId('cv-wrong-go').click();
  await expect(slab.getByTestId('cv-errors')).toBeFocused();
  await expect(slab.getByTestId('cv-errors')).toContainText('What is wrong: Say what is wrong in at least 3 characters.');
  await slab.getByLabel('What is wrong *').fill('Formwork only, not cast yet');
  await slab.getByTestId('cv-wrong-go').click();
  await expect(page.getByTestId('cv-notice')).toContainText('Slab cast marked wrong');
  await expect(slab).toContainText('Wrong');
  // a description too short is said (it used to be dropped silently) and kept; then the observation is created
  const ppe = page.getByTestId('cv-sug').filter({ hasText: 'No helmet' });
  await ppe.getByTestId('cv-confirm').click();
  await expect(ppe).toContainText('naming nobody');
  await ppe.getByLabel('Description (optional)').fill('Pier');
  await ppe.getByTestId('cv-confirm-go').click();
  await expect(ppe.getByTestId('cv-errors')).toContainText('Write at least 5 characters, or leave the description empty.');
  await expect(ppe.getByLabel('Description (optional)')).toHaveValue('Pier');
  await ppe.getByLabel('Description (optional)').fill('Worker at the pier P12 cap without a helmet; crew to be briefed.');
  await ppe.getByTestId('cv-confirm-go').click();
  await expect(page.getByTestId('cv-notice')).toContainText('No helmet confirmed:');
  await expect(ppe.getByRole('link')).toBeVisible();
  // the result changed elsewhere: the decision is refused with Reload; the crack stays to decide
  let d = db(); try { d.prepare('UPDATE cv_results SET version = version + 1 WHERE id = ?').run(w.photo); } finally { d.close(); }
  const crack = page.getByTestId('cv-sug').filter({ hasText: 'Crack' });
  await crack.getByTestId('cv-wrong').click();
  await crack.getByLabel('What is wrong *').fill('A shadow');
  await crack.getByTestId('cv-wrong-go').click();
  await expect(crack.getByTestId('cv-errors')).toContainText('changed');
  await crack.getByTestId('cv-reload').click();
  await expect(crack.getByTestId('cv-wrong')).toBeVisible();
  await expect(crack).toContainText('To decide');
  await noOverflow(page);
  expect(await small(page, 'cv-page')).toEqual([]);
  // no data and a missing photograph
  await page.goto('/ai/vision?status=FAILED');
  await expect(page.getByTestId('empty-state')).toContainText('No photographs: Not analysed');
  await page.goto('/ai/vision?id=999999');
  await expect(page.getByTestId('ai-missing')).toContainText('This photograph does not exist');
  expect(errors).toEqual([]);
  await context.close();
  // the reviewer: the performance total equals the server; tabs name their panel; no decisions offered
  const perf = await w.call('AUD', w.u('AUD'), 'get', '/ai/vision/performance');
  const p2 = await open(browser, info, w.c, 'AUD', w.u('AUD'), '/ai/vision?tab=performance');
  await expect(p2.page.locator('#cv-panel')).toHaveAttribute('aria-labelledby', 'cv-tab-performance');
  const total = p2.page.getByTestId('cv-perf-total');
  await expect(total).toContainText(String(perf.reduce((a, p) => a + p.suggested, 0)));
  await expect(total.locator('td').nth(1)).toHaveText('1');
  await expect(total.locator('td').nth(2)).toHaveText('1');
  await expect(total.locator('td').nth(3)).toHaveText('50.0%');
  await p2.page.goto(`/ai/vision?id=${w.photo}`);
  await expect(p2.page.getByTestId('cv-detail')).toContainText('Faces blurred');
  await expect(p2.page.getByTestId('cv-confirm')).toHaveCount(0);
  expect(await small(p2.page, 'cv-page')).toEqual([]);
  await p2.context.close();
  await refused(browser, info, w, 'FINEX', '/ai/vision', '/ai/vision');
});
