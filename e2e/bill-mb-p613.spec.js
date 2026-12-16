import { auditEvidence } from './output.js';
import { mkdirSync, readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, bigEnough, loadAxe } from './cls-page-helpers.js';
import { noOverflow, open, watch } from './hse-helpers.js';
import { mbWorld } from './ctr-fixture.js';

// P613–P615 in the browser, at desktop, tablet and phone, on one measurement book per device (mbWorld: one certified entry, one draft):
// P613 Record Measurement: an empty measurement is named on each field with a summary and the focus on the first; the values stay; the
//   server still works out the quantity against the BOQ; who may not record is refused.
// P614 Measurement Book: New only for who may record; export only for who may export, and the file keeps the search and the project scope;
//   withdraw and cancel ask in the page; the QS's check measurement is checked field by field; Back keeps the list.
// P615 MB Abstract: the project manager (view only) reads it; the project and period follow the address; the book prints.
const dir = auditEvidence('p610-p615/result'); mkdirSync(dir, { recursive: true });
const shot = async (page, name, info) => { await page.waitForTimeout(300); await page.screenshot({ path: `${dir}/${info.project.name}-${name}.png`, fullPage: true }); };
const noDialogs = (page) => page.on('dialog', (d) => { throw new Error(`a browser dialog opened: ${d.message()}`); });
const worlds = {};
const worldOf = (request, info) => { worlds[info.project.name] ??= mbWorld(request, `m${info.project.name[0]}${Date.now().toString(36).slice(-5)}`); return worlds[info.project.name]; };

test('FR-01 P613 record a measurement: field checks with a summary, kept values, the server quantity; refused to who may not record', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'SE', w.s.u('se'), '/bill/mb-record'); const errors = watch(page); noDialogs(page);
  const form = page.getByTestId('bill-mb-form'); await expect(form).toBeVisible(); await expect(page.getByTestId('bill-mb-save')).toBeEnabled();
  await page.getByTestId('bill-mb-drawing').fill('S-102 grid B1-B4'); await page.getByTestId('bill-mb-save').click();
  await expect(page.getByTestId('bill-error')).toContainText('Check the measurement: 6 field(s) need attention.'); await expect(page.getByTestId('bill-mb-project')).toBeFocused();
  await expect(form.locator('label .field-error')).toHaveText(['Choose the project.', 'Choose the BOQ item.', 'Describe what was measured (at least 3 characters).', 'Give the length (zero or more).', 'Give the breadth (zero or more).', 'Give the depth / height (zero or more).']);
  await expect(page.getByTestId('bill-mb-drawing')).toHaveValue('S-102 grid B1-B4'); await expect(page.getByTestId('bill-mb-project')).toHaveAttribute('aria-invalid', 'true');
  await noOverflow(page); await loadAxe(page); expect(await axeScan(form)).toEqual([]); await bigEnough(form); await shot(page, 'mb-record-errors', info);
  await page.getByTestId('bill-mb-project').selectOption(String(w.s.A)); await page.getByTestId('bill-mb-item').selectOption(String(w.l1)); await page.getByTestId('bill-mb-location').selectOption(String(w.loc));
  await page.getByTestId('bill-mb-description').fill('Footing F9 to F12'); await page.getByTestId('bill-mb-nos').fill('4'); await page.getByTestId('bill-mb-length').fill('2.5'); await page.getByTestId('bill-mb-breadth').fill('2.5'); await page.getByTestId('bill-mb-depth').fill('0.6');
  await expect(page.getByTestId('bill-mb-computed')).toContainText('15 cum'); await page.getByTestId('bill-mb-save').click();
  await expect(page.getByTestId('bill-mb-object')).toHaveAttribute('data-status', 'DRAFT'); await expect(page.getByTestId('bill-mb-qty-value')).toContainText('15'); await page.getByTestId('bill-mb-tab-values').click(); await expect(page.getByTestId('bill-mb-tab-values-body')).toContainText('S-102 grid B1-B4');
  await noOverflow(page); await shot(page, 'mb-entry', info);
  const cm = await open(browser, info, w.c, 'COMMGR', w.s.u('cm'), '/bill/mb-record'); await expect(cm.page.getByTestId('no-permission')).toBeVisible(); await expect(cm.page.getByTestId('bill-mb-form')).toHaveCount(0);
  await cm.context.close(); expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-01 FR-04 P614 measurement book: New and export by permission, the export keeps the search, withdraw and cancel ask in the page, the check is checked', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'SE', w.s.u('se'), '/bill/mb-entries'); const errors = watch(page); noDialogs(page);
  const list = page.getByTestId('bill-mb-list'); await expect(page.getByTestId('bill-mb-new')).toBeVisible();
  await expect(list.getByTestId('export-menu')).toHaveCount(0);
  // the draft: send it, withdraw it with a reason asked in the page, then cancel the question with "Not now"
  await list.locator(`a[href="/bill/mb-entries?id=${w.e2.id}"]`).first().click(); const x = page.getByTestId('bill-mb-object'); await expect(x).toHaveAttribute('data-status', 'DRAFT');
  await page.getByTestId('bill-submit').click(); await expect(x).toHaveAttribute('data-status', 'SUBMITTED');
  await page.getByTestId('bill-withdraw').click(); const ask = page.getByTestId('bill-withdraw-ask'); await expect(ask.getByTestId('bill-withdraw-ask-value')).toBeFocused(); await expect(page.getByTestId('bill-withdraw')).toHaveAttribute('aria-expanded', 'true');
  await ask.getByTestId('bill-withdraw-ask-value').fill('oops'); await ask.getByTestId('bill-withdraw-ask-ok').click(); await expect(ask.locator('.field-error')).toHaveText('Say why (at least 5 characters).'); await expect(x).toHaveAttribute('data-status', 'SUBMITTED');
  await loadAxe(page); expect(await axeScan(ask)).toEqual([]); await bigEnough(ask); await noOverflow(page); await shot(page, 'mb-withdraw-ask', info);
  await ask.getByTestId('bill-withdraw-ask-value').fill('The depth was taken from the wrong drawing'); await ask.getByTestId('bill-withdraw-ask-ok').click(); await expect(x).toHaveAttribute('data-status', 'DRAFT'); await expect(page.getByTestId('bill-note')).toHaveText('Withdrawn.');
  await page.getByTestId('bill-cancel').click(); await page.getByTestId('bill-cancel-ask').getByRole('button', { name: 'Not now' }).click(); await expect(page.getByTestId('bill-cancel-ask')).toHaveCount(0); await expect(page.getByTestId('bill-cancel')).toBeFocused();
  await page.getByTestId('bill-submit').click(); await expect(x).toHaveAttribute('data-status', 'SUBMITTED');
  // the QS: the check measurement is checked field by field; export keeps the search
  const qs = await open(browser, info, w.c, 'QS', w.s.u('qs'), `/bill/mb-entries?id=${w.e2.id}`); const q = qs.page; noDialogs(q); const check = q.getByTestId('bill-check-form'); await expect(check).toBeVisible();
  await q.getByTestId('bill-check-pct').fill('120'); await q.getByTestId('bill-check-save').click();
  await expect(q.getByTestId('bill-error').first()).toContainText('Check the check measurement: 2 field(s) need attention.'); await expect(q.getByTestId('bill-check-pct')).toBeFocused();
  await expect(check.locator('.field-error')).toHaveText(['Give the share checked, above 0 and up to 100%.', "Give the checker's name (at least 2 characters)."]);
  await loadAxe(q); expect(await axeScan(check)).toEqual([]); await bigEnough(check); await noOverflow(q); await shot(q, 'mb-check-errors', info);
  await q.getByTestId('bill-check-pct').fill('100'); await q.getByTestId('bill-check-name').fill('R. Mehta'); await q.getByTestId('bill-check-save').click(); await expect(q.getByTestId('bill-mb-object')).toHaveAttribute('data-check', 'CHECKED');
  await q.goto('/bill/mb-entries'); const ql = q.getByTestId('bill-mb-list'); const qr = ql.locator('tbody tr, .lr-card'); const search = ql.getByRole('searchbox', { name: 'Search Measurement Book' });
  await search.fill('F7'); await expect(q).toHaveURL(/F7/); await expect(qr).toHaveCount(1); const listUrl = q.url();
  const menu = ql.getByTestId('export-menu'); await menu.locator('summary').click(); const csvButton = menu.getByRole('button', { name: 'CSV' }); await expect(csvButton).toBeEnabled();
  const got = q.waitForEvent('download', { timeout: 30_000 }).then((file) => ({ file })); const notice = ql.getByTestId('list-notice').filter({ hasText: /\S/ }); const said = notice.waitFor({ timeout: 30_000 }).then(async () => ({ notice: await notice.innerText() })).catch(() => new Promise(() => {}));
  await csvButton.click(); const out = await Promise.race([got, said]); expect(out.notice, 'the export said instead of downloading').toBeUndefined(); const csv = readFileSync(await out.file.path(), 'utf8'); await q.keyboard.press('Escape');
  expect(csv).toContain('Footing F7 to F8'); expect(csv).not.toContain('Footing F1 to F6'); expect(csv).toMatch(/1 row\(s\)/);
  await ql.locator(`a[href="/bill/mb-entries?id=${w.e2.id}"]`).first().click(); await expect(q.getByTestId('bill-mb-object')).toBeVisible(); await q.goBack(); await expect(q).toHaveURL(listUrl); await expect(search).toHaveValue('F7'); await expect(qr).toHaveCount(1);
  await noOverflow(q); await shot(q, 'mb-entries', info);
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/bill/mb-entries'); await expect(pm.page.getByTestId('bill-mb-list')).toBeVisible(); await expect(pm.page.getByTestId('bill-mb-new')).toHaveCount(0); await expect(pm.page.getByTestId('bill-mb-abstract-link')).toBeVisible();
  await pm.context.close(); await qs.context.close(); expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-05 FR-06 P615 MB abstract: read by the project manager, the project and period in the address, the book in print', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info); const period = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 7);
  const { page } = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/bill/mb-abstract'); const errors = watch(page); noDialogs(page);
  const abs = page.getByTestId('bill-abstract'); await expect(abs).toBeVisible(); await expect(page.getByTestId('no-permission')).toHaveCount(0);
  await expect(page.getByTestId('bill-abs-project')).toHaveValue(String(w.s.A)); await expect(page.getByTestId('bill-abs-row')).toHaveCount(1); await expect(page.getByTestId('bill-abs-row')).toContainText('22.5');
  await page.getByTestId('bill-abs-period').fill('2026-01'); await expect(page).toHaveURL(/period=2026-01/); await page.reload(); await expect(page.getByTestId('bill-abs-period')).toHaveValue('2026-01');
  await page.getByTestId('bill-abs-period').fill(period); await page.getByTestId('bill-abs-project').selectOption(String(w.s.A)); await expect(page).toHaveURL(new RegExp(`projectId=${w.s.A}`));
  await page.goto(`/bill/mb-abstract?projectId=${w.s.A}&period=${period}`); await expect(page.getByTestId('bill-abs-row')).toHaveCount(1);
  await page.route('**/api/v1/bill/mb-book/pdf**', (r) => r.abort()); await page.getByTestId('bill-abs-pdf').click(); await expect(page.getByTestId('bill-error')).toHaveText('The file could not be downloaded.'); await page.unroute('**/api/v1/bill/mb-book/pdf**');
  const dl = page.waitForEvent('download'); await page.getByTestId('bill-abs-pdf').click(); expect((await dl).suggestedFilename()).toMatch(/^mb-.+\.pdf$/);
  await noOverflow(page); await loadAxe(page); expect(await axeScan(abs)).toEqual([]); await bigEnough(abs.locator('.form-grid, .actions-row')); await shot(page, 'mb-abstract', info);
  expect(errors, errors.join('\n')).toEqual([]);
});
