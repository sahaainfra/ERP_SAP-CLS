// Parts 23.02–23.03 (briefs P646–P650): the posting engine and AP bill pages.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { api, open } from './hse-helpers.js';
import { peWorld, userOf } from './pe-fixture.js';

// P646–P650 at desktop, tablet and phone on the posting engine and payables fixture (e2e/pe-fixture.js: a replay of two goods receipts and an
// unregistered supplier's invoice, approved, with the invoice waiting in Failed Postings; a draft replay; three direct expense bills of ₹59,000
// approved, ₹23,600 waiting and ₹11,800 draft): the lists keep their search in the address and export with the grant, the forms check before they
// send with a focused error summary, the actions ask on the page, a missing record says so, and the reconciliation keeps its date.
let shared;
const worldOf = (request, info) => { shared ??= peWorld(request, `pw${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return shared; };
const download = async (page, button) => { const [file] = await Promise.all([page.waitForEvent('download'), button.click()]); return readFileSync(await file.path()).toString(); };
const csvOf = async (page, root) => {
  const exports = root.getByTestId('export-menu');
  if (!(await exports.getByRole('button', { name: 'CSV' }).isVisible())) await exports.locator('summary').click();
  const text = await download(page, exports.getByRole('button', { name: 'CSV' })); await page.keyboard.press('Escape'); return text;
};
// a row's link: the code alone in a table, the code then the card's fields on a phone
const row = (root, code) => root.getByRole('link', { name: new RegExp(`^${code.replace(/[/.-]/g, '\\$&')}(?![0-9_/-]|[A-Z](?![a-z]))`) });
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, userOf(w, role), path);

test('P646 posting rules: search in the address and kept on Back, export for who reads them, the editor checks before it sends, a missing rule says so', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'AUD', '/finance/posting-rules');
  const list = page.getByTestId('pe-rules');
  await expect(row(list, 'GRN').first()).toBeVisible();
  if (info.project.name === 'mobile') {
    const boxes = list.getByTestId('list-card').getByRole('checkbox');
    await expect(boxes.first()).toBeVisible();
    for (const box of await boxes.all()) {
      const bounds = await box.boundingBox();
      expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44);
    }
  }
  expect(await csvOf(page, list)).toContain('Goods receipt');
  await list.getByRole('searchbox').first().fill('RTV');
  await expect(page).toHaveURL(/q=RTV/);
  await expect(row(list, 'GRN')).toHaveCount(0);
  await row(list, 'RTV').first().click();
  await expect(page.getByTestId('pe-rule')).toHaveAttribute('data-status', 'APPROVED');
  await page.goBack();
  await expect(page.getByTestId('pe-rules').getByRole('searchbox').first()).toHaveValue('RTV');
  await page.goto('/finance/posting-rules?id=999999');
  await expect(page.getByTestId('pe-rule-missing')).toBeVisible();
  await context.close();

  const acc = await as(browser, info, w, 'ACCMGR', `/finance/posting-rules?id=${w.grnRule.id}`);
  await acc.page.getByTestId('pe-change').click();
  const editor = acc.page.getByTestId('pe-rule-editor');
  await editor.locator('[name="name"]').fill('GR');
  await editor.locator('[name="lines.0.account"]').fill('');
  await acc.page.getByTestId('pe-save').click();
  const summary = acc.page.getByTestId('pe-rule-errors');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Enter a name of at least 3 characters');
  await expect(summary).toContainText('Say why the rule changes');
  await expect(summary).toContainText('Enter the account code');
  await summary.getByRole('link', { name: /Account code/ }).click();
  await expect(editor.locator('[name="lines.0.account"]')).toBeFocused();
  await expect(editor.locator('[name="name"]')).toHaveValue('GR');
  await expect(editor.locator('[name="name"]')).toHaveAttribute('aria-invalid', 'true');
  await acc.context.close();
  const qs = await as(browser, info, w, 'QS', '/finance/posting-rules');
  await expect(qs.page.getByTestId('no-permission')).toBeVisible();
  await qs.context.close();
});

test('P647 failed postings: post all again asks first and says how many posted, closing checks what was done, the list exports and keeps its search', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/failed-postings');
  const root = page.getByTestId('pe-failed');
  await expect(page.getByTestId('pe-failed-count')).toHaveText('1');
  const all = page.getByTestId('pe-repost-all');
  await all.click();
  await expect(page.locator('#pe-repost-ask-h')).toBeFocused();
  await expect(page.getByTestId('pe-repost-ask')).toContainText('1 failed posting');
  await page.getByTestId('pe-repost-ask-cancel').click();
  await expect(all).toBeFocused();
  await all.click(); await page.getByTestId('pe-repost-ask-ok').click();
  await expect(page.getByText('0 of 1 posted again.')).toBeVisible();
  const csv = await csvOf(page, root);
  expect(csv).toContain(`GS/${w.s.T}/77`); expect(csv).toContain(`GRN/${w.s.T}/1`);
  await root.getByRole('searchbox').first().fill(`GS/${w.s.T}`);
  await expect(page).toHaveURL(/q=GS/);
  await root.getByRole('link', { name: `GS/${w.s.T}/77` }).first().click();
  await expect(page.getByTestId('pe-error')).toContainText('SUPPLY_UNKNOWN');
  await page.getByTestId('pe-resolve').click();
  const summary = page.getByTestId('pe-close-errors');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Say what was done'); await expect(summary).toContainText('Enter the number of the posted journal');
  await page.getByTestId('pe-note-input').fill('Unregistered supplier: booked by a manual journal');
  await page.getByTestId('pe-ignore').click();
  await expect(page.getByTestId('pe-posting')).toHaveAttribute('data-status', 'IGNORED');
  await page.goBack();
  await expect(page.getByTestId('pe-failed').getByRole('searchbox').first()).toHaveValue(`GS/${w.s.T}`);
  await page.goto(`/finance/failed-postings?id=${w.failed[0].id + 100000}`);
  await expect(page.getByTestId('pe-posting-missing')).toBeVisible();
  await context.close();
  const cfo = await as(browser, info, w, 'CFO', '/finance/failed-postings');
  await expect(cfo.page.getByTestId('pe-failed-count')).toHaveText('0');
  await expect(cfo.page.getByTestId('pe-repost-all')).toHaveCount(0);
  await cfo.context.close();
});

test('P648 replays: a List Report with search and export, the dry run checks its events and dates, cancel asks for the reason on the page', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ITADM', '/finance/posting-replay');
  const runs = page.getByTestId('pe-runs');
  await expect(runs.getByRole('link', { name: 'RPL/00002' }).first()).toBeVisible();
  expect(await csvOf(page, runs)).toContain('RPL/00001');
  await page.getByTestId('pe-to-date').fill('2026-03-01');
  await page.getByTestId('pe-dry-run').click();
  const summary = page.getByTestId('pe-dry-errors');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Choose at least one event'); await expect(summary).toContainText('The first date is on or before the last');
  await expect(page.getByTestId('pe-to-date')).toHaveValue('2026-03-01');
  await runs.getByRole('searchbox').first().fill('RPL/00002');
  await expect(page).toHaveURL(/q=RPL/);
  await runs.getByRole('link', { name: 'RPL/00002' }).first().click();
  await expect(page.getByTestId('pe-run')).toHaveAttribute('data-status', 'DRAFT');
  await page.getByTestId('pe-run-cancel').click();
  await page.getByTestId('pe-run-ask-ok').click();
  await expect(page.getByTestId('pe-run-ask-errors')).toContainText('Say why in at least 5 characters');
  await page.getByTestId('pe-run-ask-reason').fill('Dry run made by mistake');
  await page.getByTestId('pe-run-ask-ok').click();
  await expect(page.getByTestId('pe-run')).toHaveAttribute('data-status', 'CANCELLED');
  await page.goto('/finance/posting-replay?id=999999');
  await expect(page.getByTestId('pe-run-missing')).toBeVisible();
  await context.close();
  const cfo = await as(browser, info, w, 'CFO', '/finance/posting-replay');
  await expect(cfo.page.getByTestId('pe-runs').getByRole('link', { name: 'RPL/00001' }).first()).toBeVisible();
  await expect(cfo.page.getByTestId('pe-dry-form')).toHaveCount(0);
  await cfo.context.close();
  const fin = await as(browser, info, w, 'FINEX', '/finance/posting-replay');
  await expect(fin.page.getByTestId('no-permission')).toBeVisible();
  await fin.context.close();
});

test('P649 reconciliation: the date is read from and kept in the address, the checks are counted, an empty date is said on the page', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'CFO', '/finance/reconciliation?asOf=2026-05-31');
  const state = page.getByTestId('pe-recon-state');
  await expect(state).toHaveAttribute('data-asof', '2026-05-31');
  await expect(page.getByTestId('pe-recon-asof')).toHaveValue('2026-05-31');
  await expect(page.getByTestId('pe-recon-GRNI')).toHaveAttribute('data-diff', '0');
  await expect(page.getByTestId('pe-recon-INVENTORY')).toHaveAttribute('data-diff', '0');
  await expect(page.getByTestId('pe-recon-checks')).not.toHaveText('0');
  await page.getByTestId('pe-recon-asof').fill('2026-04-30'); await page.getByTestId('pe-recon-show').click();
  await expect(state).toHaveAttribute('data-asof', '2026-04-30');
  await expect(page).toHaveURL(/asOf=2026-04-30/);
  await page.reload();
  await expect(page.getByTestId('pe-recon-state')).toHaveAttribute('data-asof', '2026-04-30');
  await page.getByTestId('pe-recon-asof').fill(''); await page.getByTestId('pe-recon-show').click();
  await expect(page.getByTestId('pe-recon-errors')).toBeFocused();
  await expect(page.getByTestId('pe-recon-state')).toHaveAttribute('data-asof', '2026-04-30');
  await context.close();
  const qs = await as(browser, info, w, 'QS', '/finance/reconciliation');
  await expect(qs.page.getByTestId('no-permission')).toBeVisible();
  await qs.context.close();
});

test('P650 AP bills: search in the address, export only with fin.bill.export, the direct bill form only for its maker and checked before it sends, hold asks on the page, an approval completes on the page', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/ap-bills');
  const list = page.getByTestId('ap-bills');
  await expect(row(list, 'APB/000003').first()).toBeVisible();
  const csv = await csvOf(page, list);
  expect(csv).toContain('CFS/2207'); expect(csv).toContain('CFS/2260');
  await list.getByRole('searchbox').first().fill('CFS/2207');
  await expect(page).toHaveURL(/q=CFS/);
  await expect(row(list, 'APB/000003')).toHaveCount(0);
  await row(list, 'APB/000001').first().click();
  await expect(page.getByTestId('ap-bill')).toHaveAttribute('data-status', 'APPROVED');
  await page.getByTestId('ap-hold').click();
  await expect(page.locator('#ap-ask-h')).toBeFocused();
  await page.getByTestId('ap-ask-reason').fill('Quality of the June service disputed'); await page.getByTestId('ap-ask-ok').click();
  await expect(page.getByTestId('ap-bill')).toHaveAttribute('data-hold', 'yes');
  await page.goBack();
  await expect(page.getByTestId('ap-bills').getByRole('searchbox').first()).toHaveValue('CFS/2207');
  await page.goto('/finance/ap-bills?id=999999');
  await expect(page.getByTestId('ap-bill-missing')).toBeVisible();
  // the ₹23,600 bill: the head of the maker's department approves (by the API), then the accounts manager on the page; returning it needs a reason
  const head = (await api(request, w.c, 'PM', userOf(w, 'PM'), 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance?.docType === 'FIN_AP_DIRECT');
  await api(request, w.c, 'PM', userOf(w, 'PM'), 'post', `/workflow/tasks/${head.id}/act`, { action: 'approve' });
  await page.goto(`/finance/ap-bills?id=${w.b2.id}`);
  await page.getByTestId('ap-decide').getByRole('button', { name: 'Return' }).click();
  await expect(page.getByTestId('ap-decide-errors')).toBeFocused();
  await page.getByTestId('ap-approve').click();
  await expect(page.getByTestId('ap-bill')).toHaveAttribute('data-status', 'APPROVED');
  await expect(page.getByTestId('ap-decide')).toHaveCount(0);
  await context.close();

  const dir = await as(browser, info, w, 'DIR', '/finance/ap-bills');
  await expect(dir.page.getByTestId('ap-bills').getByRole('link', { name: 'APB/000001' }).first()).toBeVisible();
  await expect(dir.page.getByTestId('export-menu')).toHaveCount(0);
  await dir.context.close();
  const cfo = await as(browser, info, w, 'CFO', '/finance/ap-bills?new=1');
  await expect(cfo.page.getByTestId('no-permission')).toBeVisible();
  await expect(cfo.page.getByTestId('ap-direct-form')).toHaveCount(0);
  await cfo.context.close();

  const fin = await as(browser, info, w, 'FINEX', '/finance/ap-bills?new=1');
  await fin.page.getByTestId('ap-amount').fill('12,000');
  await fin.page.getByTestId('ap-save').click();
  const summary = fin.page.getByTestId('ap-form-errors');
  await expect(summary).toBeFocused();
  for (const text of ['Choose the vendor', 'Say what the bill is for', 'Choose the expense account', 'Enter an amount above zero']) await expect(summary).toContainText(text);
  await summary.getByRole('link', { name: /Vendor/ }).click();
  await expect(fin.page.getByTestId('ap-partner')).toBeFocused();
  await expect(fin.page.getByTestId('ap-amount')).toHaveValue('12,000');
  await fin.context.close();
  const qs = await as(browser, info, w, 'QS', '/finance/ap-bills');
  await expect(qs.page.getByTestId('no-permission')).toBeVisible();
  await qs.context.close();
});
