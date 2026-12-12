import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { open } from './hse-helpers.js';
import { ledgerWorld } from './ctr-fixture.js';

// P633–P637 at desktop, tablet and phone on the ledger world (e2e/ctr-fixture.js): the figures reconcile with their tables, the page state lives in
// the address, the actions follow the grants, exports download what is shown, failed reads recover and the forms check before they send.
let shared;
const worldOf = (request, info) => { shared ??= ledgerWorld(request, `lp${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return shared; };
const download = async (page, button) => { const [file] = await Promise.all([page.waitForEvent('download'), button.click()]); return readFileSync(await file.path()).toString(); };
const rupees = (text) => Number(text.replace(/[^\d.-]/g, ''));

test('P633 control tower: figures reconcile, project kept in the address, export only with its grant', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await open(browser, info, w.c, 'COMMGR', w.s.u('cm'), '/bill/control-tower?view=detail');
  const tower = page.getByTestId('bill-tower');
  await expect(tower.getByTestId('bill-ct-row')).toHaveCount(1);
  const held = rupees(await tower.getByTestId('bill-ct-t-retention').textContent());
  expect(held).toBe(60000);
  await expect(tower.getByTestId('bill-ct-row')).toContainText('60,000.00');
  await expect(tower.getByTestId('bill-ct-row').getByRole('link', { name: `SHA/${w.tag}` })).toHaveAttribute('href', `/ctr/contracts?id=${w.k}`);
  const csv = await download(page, tower.getByTestId('bill-ct-export'));
  expect(csv).toContain(`SHA/${w.tag}`);
  await tower.getByTestId('bill-ct-project').selectOption(String(w.B));
  await expect(page).toHaveURL(new RegExp(`projectId=${w.B}`));
  await expect(tower.getByText(/no contract/i).first()).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('bill-ct-project')).toHaveValue(String(w.B));
  await page.getByTestId('bill-ct-project').selectOption('');
  const pattern = '**/api/v1/bill/control-tower';
  await page.route(pattern, (r) => r.abort());
  await page.reload();
  await expect(page.getByTestId('error-state')).toBeVisible();
  await page.unroute(pattern);
  await page.getByTestId('error-state').getByRole('button').first().click();
  await expect(page.getByTestId('bill-ct-row')).toHaveCount(1);
  await context.close();
  // the QS sees the tower without its export; the CFO without the QS dashboard link
  const qs = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/control-tower?view=detail');
  await expect(qs.page.getByTestId('bill-ct-row')).toHaveCount(1);
  await expect(qs.page.getByTestId('bill-ct-export')).toHaveCount(0);
  await expect((await menu(qs.page)).locator('a[href="/bill/control-tower"]')).toHaveCount(1);
  await qs.context.close();
  const cfo = await open(browser, info, w.c, 'CFO', w.s.u('cfo'), '/bill/control-tower?view=detail');
  await expect(cfo.page.getByTestId('bill-ct-row')).toHaveCount(1);
  await expect(cfo.page.getByTestId('bill-tower').locator('a[href^="/bill/qs-dashboard"]')).toHaveCount(0);
  await cfo.context.close();
});

test('P634 QS dashboard: drill-down in the address, focus moves and returns, export only with its grant', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await open(browser, info, w.c, 'QS', w.s.u('qs'), `/bill/qs-dashboard?view=detail&projectId=${w.s.A}`);
  const board = page.getByTestId('bill-qs-dashboard');
  await expect(board.getByTestId('bill-qd-project')).toHaveValue(String(w.s.A));
  const opener = board.getByTestId('bill-qd-open-mbPending');
  await expect(opener).toHaveAccessibleName(/Records: /);
  await opener.click();
  await expect(page).toHaveURL(/drill=mbPending/);
  await expect(board.getByTestId('bill-qd-drill').getByRole('heading')).toBeFocused();
  await page.reload();
  await expect(page.getByTestId('bill-qd-drill')).toHaveAttribute('data-kind', 'mbPending');
  await page.getByTestId('bill-qd-drill-close').click();
  await expect(page.getByTestId('bill-qd-drill')).toHaveCount(0);
  await expect(page.getByTestId('bill-qd-open-mbPending')).toBeFocused();
  await expect(page).not.toHaveURL(/drill=/);
  const csv = await download(page, page.getByTestId('bill-qd-export'));
  expect(csv).toContain('Project,Name');
  await context.close();
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/bill/qs-dashboard?view=detail');
  await expect(pm.page.getByTestId('bill-qs-dashboard')).toBeVisible();
  await expect(pm.page.getByTestId('bill-qd-export')).toHaveCount(0);
  await pm.context.close();
});

test('P635 retention: totals reconcile, side and ledger kept in the address, release request carries the project', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/retention');
  const rt = page.getByTestId('bill-retention');
  await rt.getByTestId('bill-rt-side').selectOption('SUBCONTRACTOR');
  await expect(page).toHaveURL(/side=SUBCONTRACTOR/);
  await expect(rt.getByTestId('bill-rt-row')).toHaveCount(2);
  // the balance held is the sum of the rows
  const balances = await rt.getByTestId('bill-rt-row').evaluateAll((rows) => rows.map((r) => r.children[6].textContent));
  expect(rupees(await rt.getByTestId('bill-rt-t-balance').textContent())).toBeCloseTo(balances.reduce((n, b) => n + Number(b.replace(/[^\d.-]/g, '')), 0), 2);
  const csv = await download(page, rt.getByTestId('bill-rt-export'));
  expect(csv).toContain(`WO-${w.tag}-1`);
  await rt.getByTestId('bill-rt-open').first().click();
  await expect(page).toHaveURL(/scopeId=/);
  const entries = '**/api/v1/bill/retention/entries?**';
  await page.route(entries, (r) => r.abort());
  await page.reload();
  const panel = page.getByTestId('bill-rt-entries');
  await expect(panel.getByTestId('error-state')).toBeVisible();
  await page.unroute(entries);
  await panel.getByTestId('error-state').getByRole('button').first().click();
  await expect(panel.getByTestId('bill-rt-entry').first()).toBeVisible();
  await expect(panel.getByTestId('bill-rt-release')).toHaveAttribute('href', new RegExp(`projectId=${w.s.A}`));
  await panel.getByTestId('bill-rt-release').click();
  await expect(page.getByTestId('bill-rel-project')).toHaveValue(String(w.s.A));
  await expect(page.getByTestId('bill-rel-scope')).toHaveValue(String(w.w1.id));
  await page.goBack();
  await expect(page.getByTestId('bill-rt-entries')).toBeVisible();
  await context.close();
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), `/bill/retention?side=SUBCONTRACTOR&kind=RETENTION&scopeId=${w.w1.id}`);
  await expect(pm.page.getByTestId('bill-rt-entries')).toBeVisible();
  await expect(pm.page.getByTestId('bill-rt-release')).toHaveCount(0);
  await pm.context.close();
  const dir = await open(browser, info, w.c, 'DIR', w.s.u('dr'), '/bill/retention');
  await expect(dir.page.getByTestId('bill-retention')).toBeVisible();
  await expect(dir.page.getByTestId('bill-rt-export')).toHaveCount(0);
  await dir.context.close();
});

test('P636 P637 advances and releases: list state, export, missing record, checked form and the create grant', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/advances');
  const list = page.getByTestId('bill-advances');
  await expect(list.getByTestId('list-count')).toContainText('(2)');
  const exports = list.getByTestId('export-menu');
  if (!(await exports.locator('button').first().isVisible())) await exports.locator('summary').click();
  const csv = await download(page, exports.getByRole('button', { name: 'CSV' }));
  expect(csv).toContain(`ADV-${w.tag}-1`);
  await page.keyboard.press('Escape');
  const search = list.getByRole('searchbox').first();
  await search.fill(`ADV-${w.tag}-2`);
  await expect(list.getByTestId('list-count')).toContainText('(1)');
  const url = page.url();
  await list.locator(`a[href="/bill/advances?id=${w.a2.id}"]`).first().click();
  await expect(page.getByTestId('bill-adv-object')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(url);
  await expect(search).toHaveValue(`ADV-${w.tag}-2`);
  await page.goto('/bill/advances?id=999999');
  await expect(page.getByTestId('bill-adv-missing')).toBeVisible();
  await page.goto('/bill/advances?new=1');
  await page.getByTestId('bill-adv-save').click();
  await expect(page.getByTestId('bill-adv-form').locator('[name="projectId"]')).toBeFocused();
  await expect(page.getByTestId('bill-error')).toContainText('highlighted');
  await page.goto('/bill/releases');
  await expect(page.getByTestId('bill-releases').getByTestId('list-count')).toContainText('(1)');
  await page.goto('/bill/releases?id=999999');
  await expect(page.getByTestId('bill-rel-missing')).toBeVisible();
  await context.close();
  for (const path of ['/bill/advances', '/bill/releases']) {
    const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), path);
    await expect(pm.page.getByTestId('list-count')).toBeVisible();
    await expect(pm.page.locator('[data-testid="bill-adv-new"], [data-testid="bill-rel-new"]')).toHaveCount(0);
    await expect(pm.page.getByTestId('export-menu')).toHaveCount(0);
    await pm.page.goto(`${path}?new=1`);
    await expect(pm.page.getByTestId('no-permission')).toBeVisible();
    await pm.context.close();
  }
});
