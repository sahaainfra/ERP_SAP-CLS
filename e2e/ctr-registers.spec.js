import { auditEvidence } from './output.js';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { noOverflow, open, watch } from './hse-helpers.js';
import { ctrWorld } from './ctr-fixture.js';

// P594–P599 in the browser at desktop, tablet and phone: what each register shows, that its export is the rows the filters show, that Back
// from a record keeps the list, that actions follow the person's grants, and the recoverable errors of the calendar and the bank-limit form.
const shot = async (page, name, info) => { const dir = auditEvidence('p594-p599/result'); mkdirSync(dir, { recursive: true }); await page.waitForTimeout(400); await page.screenshot({ path: `${dir}/${info.project.name}-${name}.png`, fullPage: true }); };
const csvLines = async (download) => (await readFile(await download.path(), 'utf8')).replace(/^\uFEFF/, '').trim().split(/\r?\n/);
async function exportCsv(page, root) {
  const menu = root.getByTestId('export-menu'); await menu.locator('summary').click();
  const [download] = await Promise.all([page.waitForEvent('download'), menu.getByRole('button', { name: 'CSV' }).click()]);
  await page.keyboard.press('Escape'); await expect(menu).not.toHaveAttribute('open', '');
  return { name: download.suggestedFilename(), lines: await csvLines(download) };
}
const rowsOf = (root) => root.locator('tbody tr, .lr-card');
const search = async (root, title, text) => { await root.getByRole('searchbox', { name: `Search ${title}` }).fill(text); };

test('FR-01 FR-06 P594 P596 contract register and amendments: columns, filtered exports, Back keeps the list, actions by grant', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const tag = `r${info.project.name[0]}${Date.now().toString(36).slice(-5)}`; const w = await ctrWorld(request, tag);
  const { page } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), '/ctr/contracts'); const errors = watch(page);
  const root = page.getByTestId('ctr-contracts'); await expect(rowsOf(root)).toHaveCount(2);
  await expect(root.getByTestId('ctr-k-new')).toBeVisible(); await noOverflow(page); await shot(page, 'contracts', info);
  const k1 = rowsOf(root).filter({ hasText: `SHA/${tag}/14` }); if (info.project.name !== 'mobile') { await expect(k1).toContainText('Item rate'); await expect(k1).toContainText('2028'); }
  await search(root, 'Contract register', `${tag}/22`); await expect(rowsOf(root)).toHaveCount(1); await expect(page).toHaveURL(/[?&]q=/);
  const csv = await exportCsv(page, root); expect(csv.name).toMatch(/^contracts-\d{4}-\d{2}-\d{2}\.csv$/); expect(csv.lines).toHaveLength(2); expect(csv.lines[1]).toContain(`SHA/${tag}/22`);
  await root.locator(`a[href="/ctr/contracts?id=${w.k2.id}"]`).first().click(); await expect(page.getByTestId('ctr-contract-object')).toBeVisible();
  await page.goBack(); await expect(root.getByRole('searchbox', { name: 'Search Contract register' })).toHaveValue(`${tag}/22`); await expect(rowsOf(root)).toHaveCount(1);
  await page.goto('/ctr/amendments'); const am = page.getByTestId('ctr-amendments'); await expect(rowsOf(am)).toHaveCount(1); await noOverflow(page); await shot(page, 'amendments', info);
  const amCsv = await exportCsv(page, am); expect(amCsv.lines).toHaveLength(2); expect(amCsv.lines[0]).toBe('Amendment,Contract,Project,No.,Kind,Value change,New completion,Status'); expect(amCsv.lines[1]).toContain(w.am.docNo);
  await search(am, 'Contract amendments', 'no such amendment'); await expect(am.getByRole('heading', { name: 'No results for these filters' })).toBeVisible();
  await am.getByRole('searchbox', { name: 'Search Contract amendments' }).fill(''); await am.locator(`a[href="/ctr/amendments?id=${w.am.id}"]`).first().click(); await expect(page.getByTestId('ctr-am-object')).toBeVisible(); await page.goBack(); await expect(rowsOf(am)).toHaveCount(1);
  // the project manager reads both registers but may neither create nor export
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/ctr/contracts'); const pr = pm.page.getByTestId('ctr-contracts'); await expect(rowsOf(pr)).toHaveCount(2);
  await expect(pr.getByTestId('ctr-k-new')).toHaveCount(0); await expect(pr.getByTestId('export-menu')).toHaveCount(0);
  await pm.page.goto('/ctr/amendments'); await expect(rowsOf(pm.page.getByTestId('ctr-amendments'))).toHaveCount(1); await expect(pm.page.getByTestId('ctr-am-new')).toHaveCount(0); await expect(pm.page.getByTestId('export-menu')).toHaveCount(0);
  await pm.context.close(); expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-03 P595 obligations calendar: the filter follows the address and Back, a failed export recovers, export by grant', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const tag = `o${info.project.name[0]}${Date.now().toString(36).slice(-5)}`; const w = await ctrWorld(request, tag);
  const { page } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), '/ctr/obligations'); const errors = watch(page);
  const root = page.getByTestId('ctr-obligations'); await expect(root.getByTestId('ctr-ob-row')).toHaveCount(3); await expect(root.getByTestId('ctr-ob-count-overdue')).toContainText('1'); await noOverflow(page); await shot(page, 'obligations', info);
  await root.getByTestId('ctr-ob-count-overdue').click(); await expect(root.getByTestId('ctr-ob-row')).toHaveCount(1); await expect(page).toHaveURL(/state=OVERDUE/); await expect(root.getByTestId('ctr-ob-state')).toHaveValue('OVERDUE');
  await page.route('**/api/v1/ctr/obligations/export**', (r) => r.abort());
  await root.getByTestId('ctr-ob-export').click(); await expect(root.getByTestId('ctr-ob-export-error')).toBeVisible(); await expect(root.getByTestId('ctr-ob-state')).toHaveValue('OVERDUE');
  await page.unroute('**/api/v1/ctr/obligations/export**');
  const [download] = await Promise.all([page.waitForEvent('download'), root.getByTestId('ctr-ob-export-retry').click()]); expect(download.suggestedFilename()).toBe('obligations.csv');
  const lines = await csvLines(download); expect(lines).toHaveLength(2); expect(lines[1]).toContain('Monthly progress report'); await expect(root.getByTestId('ctr-ob-export-error')).toHaveCount(0);
  await root.getByTestId('ctr-ob-row').getByRole('link', { name: `SHA/${tag}/14` }).click(); await expect(page.getByTestId('ctr-contract-object')).toBeVisible();
  await page.goBack(); await expect(root.getByTestId('ctr-ob-state')).toHaveValue('OVERDUE'); await expect(root.getByTestId('ctr-ob-row')).toHaveCount(1);
  await root.getByTestId('ctr-ob-state').selectOption('DONE'); await expect(root.getByText('No obligation in this view')).toBeVisible(); await expect(page).toHaveURL(/state=DONE/);
  await page.reload(); await expect(root.getByTestId('ctr-ob-state')).toHaveValue('DONE');
  // the project manager may mark an obligation done but holds no export grant: no export is offered
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/ctr/obligations?state=OVERDUE'); const pr = pm.page.getByTestId('ctr-obligations');
  await expect(pr.getByTestId('ctr-ob-row')).toHaveCount(1); await expect(pr.getByTestId('ctr-ob-done')).toBeVisible(); await expect(pr.getByTestId('ctr-ob-export')).toHaveCount(0);
  await pm.context.close(); expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-01 FR-03 P597 P598 guarantee and policy registers: Bank, Type and Expiry shown, filtered exports, Back keeps the list, actions by grant', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const tag = `g${info.project.name[0]}${Date.now().toString(36).slice(-5)}`; const w = await ctrWorld(request, tag);
  const { page } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), '/ctr/bank-guarantees'); const errors = watch(page);
  const root = page.getByTestId('ctr-bank-guarantees'); await expect(rowsOf(root)).toHaveCount(3); await noOverflow(page); await shot(page, 'bank-guarantees', info);
  await expect(rowsOf(root).filter({ hasText: `RBG-${tag}` })).toContainText('Axis Bank'); await expect(rowsOf(root).first()).toContainText(`ABG-${tag}`);
  if (info.project.name !== 'mobile') await expect(rowsOf(root).first()).toContainText('Advance');
  if (info.project.name === 'mobile') {
    // The quick chips are on the toolbar. Opening the advanced sheet must preserve the applied chip.
    const approved = root.getByRole('group', { name: 'Quick filters' }).getByRole('button', { name: 'Approved', exact: true });
    await approved.click();
    await expect(approved).toHaveAttribute('aria-pressed', 'true');
    await expect(rowsOf(root)).toHaveCount(1);
    const opener = root.getByTestId('filter-sheet-open');
    const sheet = root.getByRole('dialog', { name: 'Filters of Bank guarantee register' });
    await opener.click();
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    await expect(approved).toHaveAttribute('aria-pressed', 'true');
    await approved.click();
    await expect(rowsOf(root)).toHaveCount(3);
    await opener.click();
    await sheet.getByTestId('filter-sheet-close').click();
    await expect(opener).toBeFocused();
  }
  await search(root, 'Bank guarantee register', 'Axis'); await expect(rowsOf(root)).toHaveCount(1);
  const csv = await exportCsv(page, root); expect(csv.name).toMatch(/^bank-guarantees-/); expect(csv.lines).toHaveLength(2); expect(csv.lines[1]).toContain(`RBG-${tag}`); expect(csv.lines[1]).toContain('Axis Bank');
  await root.locator('a[href^="/ctr/bank-guarantees?id="]').first().click(); await expect(page.getByTestId('ctr-bg-object')).toBeVisible(); await page.goBack(); await expect(rowsOf(root)).toHaveCount(1); await expect(root.getByRole('searchbox', { name: 'Search Bank guarantee register' })).toHaveValue('Axis');
  await page.goto('/ctr/insurances'); const ins = page.getByTestId('ctr-insurances'); await expect(rowsOf(ins)).toHaveCount(2); await noOverflow(page); await shot(page, 'insurances', info);
  if (info.project.name !== 'mobile') await expect(rowsOf(ins).filter({ hasText: `WC-${tag}` })).toContainText('Workmen');
  await search(ins, 'Insurance policies', `WC-${tag}`); await expect(rowsOf(ins)).toHaveCount(1); const ic = await exportCsv(page, ins); expect(ic.lines).toHaveLength(2); expect(ic.lines[1]).toContain(`WC-${tag}`);
  // the project manager reads the registers but neither records nor exports guarantees and policies
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/ctr/bank-guarantees'); await expect(rowsOf(pm.page.getByTestId('ctr-bank-guarantees'))).toHaveCount(3);
  await expect(pm.page.getByTestId('ctr-bg-new')).toHaveCount(0); await expect(pm.page.getByTestId('export-menu')).toHaveCount(0);
  await pm.page.goto('/ctr/insurances'); await expect(rowsOf(pm.page.getByTestId('ctr-insurances'))).toHaveCount(2); await expect(pm.page.getByTestId('ctr-ins-new')).toHaveCount(0); await expect(pm.page.getByTestId('export-menu')).toHaveCount(0);
  await pm.context.close(); expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-05 P599 securities exposure: money figures, the period in the address, bank limits only for their managers, validation keeps the entry', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const tag = `s${info.project.name[0]}${Date.now().toString(36).slice(-5)}`; const w = await ctrWorld(request, tag);
  const { page } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), '/ctr/securities'); const errors = watch(page);
  const root = page.getByTestId('ctr-securities'); await expect(root.getByTestId('ctr-sx-given')).toContainText('₹ 2.50 Cr'); await expect(root.getByTestId('ctr-sx-sumInsured')).toContainText('₹ 50.00 Cr');
  await expect(root.getByTestId('ctr-sx-banks')).toContainText('Margin held'); await expect(root.getByTestId('ctr-sx-bank')).toContainText('₹ 25,00,000'); await expect(root.getByTestId('ctr-sx-policies')).toContainText(`CAR-${tag}`);
  await expect(root.getByTestId('ctr-limit-row')).toHaveCount(1); await expect(root.getByTestId('ctr-limit-form')).toHaveCount(0); await expect(root.getByTestId('ctr-limit-remove')).toHaveCount(0); await noOverflow(page); await shot(page, 'securities', info);
  await root.getByTestId('ctr-sx-within').selectOption('30'); await expect(page).toHaveURL(/within=30/); await expect(root.getByTestId('ctr-sx-policies')).toHaveCount(0);
  await page.reload(); await expect(root.getByTestId('ctr-sx-within')).toHaveValue('30'); await expect(root.getByTestId('ctr-sx-policies')).toHaveCount(0);
  // accounts manage the limits: an untouched or wrong entry is refused before it is sent and keeps what was typed
  const acc = await open(browser, info, w.c, 'ACCMGR', w.s.u('acc'), '/ctr/securities'); const a = acc.page.getByTestId('ctr-securities'); const form = a.getByTestId('ctr-limit-form'); await expect(form).toBeVisible();
  await a.getByTestId('ctr-limit-save').click(); await expect(a.getByTestId('ctr-error')).toContainText('Correct the highlighted fields'); await expect(a.getByTestId('ctr-limit-bank')).toBeFocused();
  await a.getByTestId('ctr-limit-bank').fill('Canara Bank'); await a.getByTestId('ctr-limit-amount').fill('-5'); await a.getByTestId('ctr-limit-save').click();
  await expect(form).toContainText('Enter a limit greater than zero.'); await expect(a.getByTestId('ctr-limit-amount')).toBeFocused(); await expect(a.getByTestId('ctr-limit-bank')).toHaveValue('Canara Bank');
  await a.getByTestId('ctr-limit-amount').fill('50000000'); await a.getByTestId('ctr-limit-save').click(); await expect(a.getByTestId('ctr-note')).toBeVisible(); await expect(a.getByTestId('ctr-limit-row')).toHaveCount(2); await expect(a.getByTestId('ctr-error')).toHaveCount(0);
  await noOverflow(acc.page); await acc.context.close();
  // a director approves guarantees but does not manage limits
  const dir = await open(browser, info, w.c, 'DIR', w.s.u('dr'), '/ctr/securities'); await expect(dir.page.getByTestId('ctr-limit-row')).toHaveCount(2); await expect(dir.page.getByTestId('ctr-limit-form')).toHaveCount(0); await dir.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('P2103 to P2107 registers: Export follows the export grant and the filtered list, and the search follows the address', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const tag = `x${info.project.name[0]}${Date.now().toString(36).slice(-5)}`; const w = await ctrWorld(request, tag);
  const routes = [['/ctr/work-orders', 'workorders'], ['/ctr/variations', 'variations'], ['/ctr/claims', 'claims'], ['/ctr/escalations', 'escalations'], ['/ctr/sub-compliance', 'subcompliance']];
  const { page } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), routes[0][0]); const errors = watch(page);
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), routes[0][0]);
  for (const [path] of routes) {
    await page.goto(path); const menu = page.getByTestId('export-menu'); await expect(menu, path).toBeVisible(); await noOverflow(page);
    await page.getByRole('searchbox').first().fill(`${tag}-none`); await expect(page).toHaveURL(/[?&]q=/);
    await menu.locator('summary').click(); await expect(menu, `${path}: the export scope is the filtered list`).toContainText('0 rows'); await expect(menu.getByRole('button', { name: 'CSV' })).toBeDisabled(); await page.keyboard.press('Escape');
    await pm.page.goto(path); await expect(pm.page.getByRole('searchbox').first(), path).toBeVisible(); await expect(pm.page.getByTestId('export-menu'), `${path}: no export grant`).toHaveCount(0);
  }
  await pm.context.close(); expect(errors, errors.join('\n')).toEqual([]);
});
