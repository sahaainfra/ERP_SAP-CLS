import { auditEvidence } from './output.js';
import { mkdirSync, readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, bigEnough, loadAxe } from './cls-page-helpers.js';
import { noOverflow, open, watch } from './hse-helpers.js';
import { ctrPvcWorld } from './ctr-fixture.js';

// P610–P612 in the browser, at desktop, tablet and phone, on one world per device (ctrPvcWorld):
// P610 PVC formulas and indices: the forms are the QS's (a project manager sees the formulas and indices, not the forms); an empty
//   formula or index is named on each field with a summary and the focus on the first field, the values stay; the index filter follows the address.
// P611 Escalations: New only for who may compute; an empty computation is named field by field; the record has one print, in its bar, and a
//   failed print is said in the page; Back from a record returns to the list as it was.
// P612 LD exposure: the project comes from the address (the LD alert links with ?projectId=) and stays on reload; the CSV keeps the project;
//   a deduction is checked field by field, a refusal keeps the values; a project manager sees the exposure without the deduction form.
const dir = auditEvidence('p610-p615/result'); mkdirSync(dir, { recursive: true });
const shot = async (page, name, info) => { await page.waitForTimeout(300); await page.screenshot({ path: `${dir}/${info.project.name}-${name}.png`, fullPage: true }); };
const noDialogs = (page) => page.on('dialog', (d) => { throw new Error(`a browser dialog opened: ${d.message()}`); });
const worlds = {};
const worldOf = (request, info) => { worlds[info.project.name] ??= ctrPvcWorld(request, `p${info.project.name[0]}${Date.now().toString(36).slice(-5)}`); return worlds[info.project.name]; };

test('FR-01 FR-02 P610 PVC: the QS checks the formula and the index field by field; the filter follows the address; a reader sees no form', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/ctr/pvc'); const errors = watch(page); noDialogs(page);
  await expect(page.getByTestId('ctr-pvf')).toHaveCount(1); const form = page.getByTestId('ctr-pvf-form');
  await page.getByTestId('ctr-pvf-reason').fill('Revised by the engineer'); await page.getByTestId('ctr-pvf-save').click();
  await expect(page.getByTestId('ctr-error')).toContainText('Check the entry: 5 field(s) need attention.');
  await expect(page.getByTestId('ctr-pvf-contract')).toBeFocused(); await expect(form.locator('.field-error')).toHaveCount(5);
  await expect(form.locator('.field-error').first()).toHaveText('Choose the approved contract.'); await expect(page.getByTestId('ctr-pvf-reason')).toHaveValue('Revised by the engineer');
  await expect(page.getByTestId('ctr-pvf-contract')).toHaveAttribute('aria-invalid', 'true');
  // coefficients over 100% are named on the last coefficient
  await page.getByTestId('ctr-pvf-contract').selectOption({ index: 1 }); await page.getByTestId('ctr-pvf-base').fill('2026-04'); await page.getByTestId('ctr-pvf-ccode').fill('M'); await page.getByTestId('ctr-pvf-clabel').fill('Materials'); await page.getByTestId('ctr-pvf-cindex').fill('WPI-MAT'); await page.getByTestId('ctr-pvf-ck').fill('120');
  await page.getByTestId('ctr-pvf-save').click(); await expect(form.locator('.field-error')).toHaveText(['The coefficients add up to 120%: they may not exceed 100%.']); await expect(page.getByTestId('ctr-pvf-ck')).toBeFocused();
  await expect(page.getByTestId('ctr-pvf-cremove')).toBeDisabled(); await expect(page.getByTestId('ctr-pvf-cremove')).toHaveAttribute('aria-label', 'Remove component 1');
  await noOverflow(page); await loadAxe(page); expect(await axeScan(form)).toEqual([]); await bigEnough(form); await shot(page, 'pvc-formula-errors', info);
  await page.getByTestId('ctr-pvf-ck').fill('40'); await page.getByTestId('ctr-pvf-save').click(); await expect(page.getByTestId('ctr-note')).toBeVisible(); await expect(page.getByTestId('ctr-pvf')).toHaveCount(1); await expect(page.getByTestId('ctr-pvf')).toHaveAttribute('data-version', '2');
  // an index without its document is refused on its field; the filter of the index table follows the address and survives a reload
  const ix = page.getByTestId('ctr-pvi-form'); await page.getByTestId('ctr-pvi-code').fill('WPI-STEEL'); await page.getByTestId('ctr-pvi-value').fill('130'); await page.getByTestId('ctr-pvi-save').click();
  await expect(ix.locator('.field-error')).toHaveText(['Name the document that notifies the index (at least 3 characters).']); await expect(page.getByTestId('ctr-pvi-doc')).toBeFocused(); await expect(page.getByTestId('ctr-pvi-value')).toHaveValue('130');
  expect(await axeScan(ix)).toEqual([]); await bigEnough(ix);
  await page.getByTestId('ctr-pvi-doc').fill('Office of the Economic Adviser press release'); await page.getByTestId('ctr-pvi-save').click(); await expect(page.getByTestId('ctr-pvi-value')).toHaveValue('');
  await page.getByTestId('ctr-pvi-filter').fill('WPI-MAT'); await expect(page).toHaveURL(/[?&]code=WPI-MAT/); await expect(page.getByTestId('ctr-pvi-row')).toHaveCount(2);
  await page.reload(); await expect(page.getByTestId('ctr-pvi-filter')).toHaveValue('WPI-MAT'); await expect(page.getByTestId('ctr-pvi-row')).toHaveCount(2); await noOverflow(page); await shot(page, 'pvc', info);
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/ctr/pvc'); await expect(pm.page.getByTestId('ctr-pvf')).toHaveCount(1);
  await expect(pm.page.getByTestId('ctr-pvf-form')).toHaveCount(0); await expect(pm.page.getByTestId('ctr-pvi-form')).toHaveCount(0); await expect(pm.page.getByTestId('ctr-pvi-table')).toBeVisible(); await noOverflow(pm.page); await shot(pm.page, 'pvc-reader', info);
  await pm.context.close(); expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-03 P611 escalations: New only for who may compute, the computation checked field by field, one print that says when it fails, Back keeps the list', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), '/ctr/escalations'); const errors = watch(page); noDialogs(page);
  await expect(page.getByTestId('ctr-es-new')).toBeVisible(); await page.getByTestId('ctr-es-new').click(); const form = page.getByTestId('ctr-es-form'); await expect(form).toBeVisible();
  await page.getByTestId('ctr-es-exadd').click(); await page.getByTestId('ctr-es-examount').fill('1000'); await page.getByTestId('ctr-es-save').click();
  await expect(page.getByTestId('ctr-error')).toContainText('Check the computation: 4 field(s) need attention.'); await expect(page.getByTestId('ctr-es-formula')).toBeFocused();
  await expect(form.locator('.field-error')).toHaveText(['Choose the PVC formula.', 'Give the bill reference (at least 2 characters).', 'Give the value of work done (R), above zero.', 'Say what is excluded.']); await expect(page.getByTestId('ctr-es-examount')).toHaveValue('1000');
  await noOverflow(page); await loadAxe(page); expect(await axeScan(form)).toEqual([]); await bigEnough(form); await shot(page, 'escalation-errors', info);
  await page.getByTestId('ctr-es-exremove').click(); await page.getByTestId('ctr-es-formula').selectOption({ index: 1 }); await page.getByTestId('ctr-es-bill').fill('RA-09'); await page.getByTestId('ctr-es-period').fill('2026-09'); await page.getByTestId('ctr-es-r').fill('5000000'); await page.getByTestId('ctr-es-save').click();
  await expect(page.getByTestId('ctr-es-object')).toHaveAttribute('data-status', 'DRAFT'); await expect(page.getByTestId('ctr-es-amount')).toContainText('2,00,000');
  // the approved computation: one print, in the bar; a failed download is said in the page
  await page.goto(`/ctr/escalations?id=${w.es1.id}`); await expect(page.getByTestId('ctr-es-object')).toHaveAttribute('data-status', 'APPROVED');
  await expect(page.getByTestId('ctr-es-pdf')).toHaveCount(0); await expect(page.getByTestId('ctr-print')).toHaveCount(1);
  await page.route('**/api/v1/ctr/escalations/*/print', (r) => r.abort()); await page.getByTestId('ctr-print').click(); await expect(page.getByTestId('ctr-error').last()).toHaveText('The file could not be downloaded.'); await page.unroute('**/api/v1/ctr/escalations/*/print');
  const dl = page.waitForEvent('download'); await page.getByTestId('ctr-print').click(); expect((await dl).suggestedFilename()).toMatch(/\.pdf$/); await noOverflow(page); await shot(page, 'escalation-approved', info);
  // Back from a record opened from a searched list returns to the same list
  await page.goto('/ctr/escalations'); const es = page.getByTestId('ctr-escalations'); const rows = es.locator('tbody tr, .lr-card'); const search = es.getByRole('searchbox', { name: 'Search Escalation computations' });
  await search.fill('RA-08'); await expect(page).toHaveURL(/RA-08/); await expect(rows).toHaveCount(1); const listUrl = page.url();
  // the export is the list as shown, reachable on a phone too (the menu opens in the page, not under the bottom bar)
  const menu = es.getByTestId('export-menu'); await menu.locator('summary').click(); const [file] = await Promise.all([page.waitForEvent('download'), menu.getByRole('button', { name: 'CSV' }).click()]); const csv = readFileSync(await file.path(), 'utf8');
  expect(csv).toContain('RA-08'); expect(csv).not.toContain('RA-07'); await page.keyboard.press('Escape');
  await es.locator(`a[href="/ctr/escalations?id=${w.es2.id}"]`).first().click(); await expect(page.getByTestId('ctr-es-object')).toBeVisible();
  await page.goBack(); await expect(page).toHaveURL(listUrl); await expect(search).toHaveValue('RA-08'); await expect(rows).toHaveCount(1); await noOverflow(page); await shot(page, 'escalations', info);
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/ctr/escalations'); await expect(pm.page.getByTestId('ctr-escalations')).toBeVisible(); await expect(pm.page.getByTestId('ctr-es-new')).toHaveCount(0);
  await pm.page.goto('/ctr/escalations?new=1'); await expect(pm.page.getByTestId('no-permission')).toBeVisible(); await expect(pm.page.getByTestId('ctr-es-form')).toHaveCount(0);
  await pm.context.close(); expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-05 P612 LD exposure: the project from the address, a CSV of that project, the deduction checked field by field, none for a reader', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), `/ctr/ld-exposure?projectId=${w.s.A}`); const errors = watch(page); noDialogs(page);
  await expect(page.getByTestId('ctr-ld-project')).toHaveValue(String(w.s.A)); await expect(page.getByTestId('ctr-ld-row')).toHaveCount(1); await expect(page.getByTestId('ctr-ld-row')).toHaveAttribute('data-delay', /^(9[89]|1\d\d)$/);
  // a link to a project with no contract under liquidated damages (project B) says so and offers all projects; the choice survives a reload
  await page.goto(`/ctr/ld-exposure?projectId=${w.B}`); await expect(page.getByTestId('ctr-ld-project')).toHaveValue(String(w.B)); await expect(page.getByTestId('ctr-ld-project').locator('option:checked')).toHaveText('A project with no contract under liquidated damages');
  await expect(page.getByTestId('ctr-ld-row')).toHaveCount(0); await expect(page.getByTestId('ctr-ld-export')).toBeDisabled(); await expect(page.getByTestId('ctr-ld-form')).toHaveCount(0);
  await page.reload(); await expect(page.getByTestId('ctr-ld-project')).toHaveValue(String(w.B)); await page.getByTestId('ctr-ld-clear').click(); await expect(page).not.toHaveURL(/projectId=/); await expect(page.getByTestId('ctr-ld-row')).toHaveCount(1);
  await page.getByTestId('ctr-ld-project').selectOption(String(w.s.A));
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('ctr-ld-export').click()]); const csv = readFileSync(await file.path(), 'utf8');
  expect(file.suggestedFilename()).toMatch(/^ld-exposure-.+-A\.csv$/); expect(csv).toContain(`SHA/${w.s.u('c1').split('-')[0]}/14`); expect(csv.trim().split('\n')).toHaveLength(2);
  // a deduction: empty fields named, a refusal keeps the values (no assessment yet), then assessed and recorded
  const form = page.getByTestId('ctr-ld-form'); await page.getByTestId('ctr-ld-dsave').click();
  await expect(page.getByTestId('ctr-error')).toContainText('Check the deduction: 3 field(s) need attention.'); await expect(page.getByTestId('ctr-ld-dcontract')).toBeFocused(); await expect(form.locator('.field-error')).toHaveCount(3);
  await noOverflow(page); await loadAxe(page); expect(await axeScan(page.getByTestId('ctr-ld'))).toEqual([]); await bigEnough(form); await shot(page, 'ld-errors', info);
  await page.getByTestId('ctr-ld-dcontract').selectOption({ index: 1 }); await page.getByTestId('ctr-ld-damount').fill('100000'); await page.getByTestId('ctr-ld-dbill').fill('RA-09'); await page.getByTestId('ctr-ld-dsave').click();
  await expect(page.getByTestId('ctr-error')).toContainText('Assess the liquidated damages first'); await expect(page.getByTestId('ctr-ld-damount')).toHaveValue('100000');
  await expect(page.getByTestId('ctr-ld-assess')).toHaveAttribute('aria-label', /^Assess SHA\//); await page.getByTestId('ctr-ld-assess').click(); await expect(page.getByTestId('ctr-note')).toBeVisible();
  await page.getByTestId('ctr-ld-dsave').click(); await expect(page.getByTestId('ctr-note')).toHaveText('Deduction recorded.'); await expect(page.getByTestId('ctr-ld-row')).toContainText('1,00,000'); await expect(page.getByTestId('ctr-ld-damount')).toHaveValue('');
  await noOverflow(page); await shot(page, 'ld-exposure', info);
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/ctr/ld-exposure'); await expect(pm.page.getByTestId('ctr-ld-row')).toHaveCount(1);
  await expect(pm.page.getByTestId('ctr-ld-form')).toHaveCount(0); await expect(pm.page.getByTestId('ctr-ld-assess')).toHaveCount(0); await noOverflow(pm.page); await shot(pm.page, 'ld-reader', info);
  await pm.context.close(); expect(errors, errors.join('\n')).toEqual([]);
});
