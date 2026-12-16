// Part 06.05 (briefs P638–P640): the chart of accounts, the account and the cost codes.
import { test, expect } from '@playwright/test';
import { api, company, db, open, world } from './hse-helpers.js';

// P638–P640 at desktop, tablet and phone: the chart of accounts, the account and the cost codes keep their state in the address, their forms are
// checked before they are sent with an error summary that takes the focus, a version conflict offers to reload without losing what was typed,
// delete asks first, a missing account says so, and a reader without the edit grant gets no edit action.
let shared;
const worldOf = async (request, info) => {
  shared ??= (async () => { const t = `fm${info.project.name[0]}${Date.now().toString(36).slice(-4)}`; const c = await company(request, t.toUpperCase()); const s = world(c, t, [['acc', 'ACCMGR'], ['cfo', 'CFO'], ['pc', 'PCMGR']]); return { c, s, t }; })();
  return shared;
};

test('P638 chart of accounts: filters and tab in the address, keyboard tabs, checked form, restricted role', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const { c, s, t } = await worldOf(request, info);
  const { page, context } = await open(browser, info, c, 'ACCMGR', s.u('acc'), '/finance/chart-of-accounts');
  const coa = page.getByTestId('chart-of-accounts');
  await coa.getByTestId('coa-q').fill('Retention');
  await expect(page).toHaveURL(/q=Retention/);
  await page.reload();
  await expect(page.getByTestId('coa-q')).toHaveValue('Retention');
  await expect(page.getByTestId('coa-account').first()).toContainText('Retention');
  await page.getByTestId('coa-tab-tree').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('coa-tab-schedule')).toBeFocused();
  await expect(page.getByTestId('coa-tab-schedule')).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/tab=schedule/);
  await expect(page.getByRole('tabpanel')).toBeVisible();
  await page.getByTestId('coa-tab-tree').click();
  await page.getByTestId('coa-new-account').click();
  await page.getByTestId('coa-f-name').fill('Site imprest');
  await page.getByTestId('coa-f-save').click();
  const summary = page.getByTestId('coa-error-summary');
  await expect(summary).toBeFocused();
  await expect(summary.getByRole('link')).toHaveCount(2);
  await expect(page.getByTestId('coa-f-name')).toHaveValue('Site imprest');
  await summary.getByRole('link').first().click();
  await expect(page.getByTestId('coa-f-code')).toBeFocused();
  await page.getByTestId('coa-f-code').fill(`IMP${t.slice(-3).toUpperCase()}`);
  await page.getByTestId('coa-f-type').selectOption('GENERAL');
  await page.getByTestId('coa-f-reason').fill('Petty cash at the site office');
  await page.getByTestId('coa-f-save').click();
  await expect(page.getByTestId('coa-note')).toContainText('sent to the CFO');
  await context.close();
  const cfo = await open(browser, info, c, 'CFO', s.u('cfo'), '/finance/chart-of-accounts');
  await expect(cfo.page.getByTestId('coa-account').first()).toBeVisible();
  await expect(cfo.page.getByTestId('coa-new-account')).toHaveCount(0);
  await expect(cfo.page.getByTestId('coa-tab-import')).toHaveCount(0);
  await cfo.context.close();
});

test('P639 account: tab in the address, reason checked, delete asks first, a conflict reloads keeping the typing, a missing account says so', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const { c, s } = await worldOf(request, info);
  const chart = await api(request, c, 'ACCMGR', s.u('acc'), 'get', '/fin/accounts');
  const free = chart.accounts.find((a) => !a.isControl && a.status === 'ACTIVE' && /imprest/i.test(a.name) === false && a.code.startsWith('16'));
  const { page, context } = await open(browser, info, c, 'ACCMGR', s.u('acc'), `/finance/accounts/account?id=${free.id}`);
  await page.getByTestId('acc-tab-dimensions').click();
  await expect(page).toHaveURL(/tab=dimensions/);
  await page.reload();
  await expect(page.getByTestId('acc-tab-dimensions')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('acc-tab-properties').click();
  await page.getByTestId('acc-block').click();
  await expect(page.getByTestId('acc-error-summary')).toBeFocused();
  await expect(page.getByTestId('acc-reason')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('acc-reason').fill('Duplicate of another ledger');
  const del = page.getByTestId('acc-delete');
  if (await del.count()) {
    await del.click();
    await expect(page.getByTestId('acc-delete-confirm')).toBeVisible();
    await page.getByTestId('acc-delete-confirm').getByRole('button').last().click();
    await expect(page.getByTestId('acc-delete-confirm')).toHaveCount(0);
    await expect(page.getByTestId('account-page')).toBeVisible();
  }
  await page.getByTestId('acc-edit').click();
  await page.getByTestId('acc-f-name').fill(`${free.name} (site)`);
  await page.getByTestId('acc-f-reason').fill('Clearer name for the site teams');
  const d = db(); d.prepare('UPDATE fin_accounts SET version = version + 1 WHERE id = ?').run(free.id); d.close();
  await page.getByTestId('acc-f-save').click();
  await expect(page.getByTestId('acc-error-summary')).toContainText(/changed by someone else/i);
  await page.getByTestId('acc-reload').click();
  await expect(page.getByTestId('acc-f-name')).toHaveValue(`${free.name} (site)`);
  await page.getByTestId('acc-f-save').click();
  await expect(page.getByTestId('acc-note')).toContainText('sent to the CFO');
  await page.goto('/finance/accounts/account?id=999999');
  await expect(page.getByTestId('account-missing')).toBeVisible();
  await context.close();
});

test('P640 cost codes: chosen head in the address, named heads and changes, checked form, edit only with the grant', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const { c, s } = await worldOf(request, info);
  const { page, context } = await open(browser, info, c, 'PCMGR', s.u('pc'), '/finance/cost-codes');
  const cement = page.getByTestId('cc-head').filter({ hasText: '1.1 Cement' });
  await expect(cement).toHaveAccessibleName(/1\.1 Cement, \d+ cost code/);
  await cement.click();
  await expect(cement).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/head=\d+/);
  await page.reload();
  await expect(page.getByTestId('cc-detail')).toContainText('1.1 Cement');
  await expect(page.getByTestId('cc-code').first().getByRole('button')).toHaveAccessibleName(/^Change /);
  await page.getByTestId('cc-new-code').click();
  await page.getByTestId('cc-f-save').click();
  await expect(page.getByTestId('cc-error-summary')).toBeFocused();
  await page.getByTestId('cc-f-code').fill('1.1.90');
  await page.getByTestId('cc-f-name').fill('Cement for precast yard');
  await page.getByTestId('cc-f-uom').fill('bag');
  await page.getByTestId('cc-f-reason').fill('Precast yard opened');
  await page.getByTestId('cc-f-save').click();
  await expect(page.getByTestId('cc-note')).toContainText('sent for approval');
  await context.close();
  const cfo = await open(browser, info, c, 'CFO', s.u('cfo'), '/finance/cost-codes');
  await expect(cfo.page.getByTestId('cc-head').first()).toBeVisible();
  await expect(cfo.page.getByTestId('cc-new-top')).toHaveCount(0);
  await cfo.context.close();
});

// A retry while the current row version is still in flight must not repeat the stale write.
for (const dimensions of [false, true]) {
  test(`P639 conflict reload preserves ${dimensions ? 'dimension rules' : 'account properties'} until the fresh version arrives`, async ({ browser, request }, info) => {
    const { c, s } = await worldOf(request, info);
    const chart = await api(request, c, 'ACCMGR', s.u('acc'), 'get', '/fin/accounts');
    const account = chart.accounts.find((a) => !a.isControl && a.status === 'ACTIVE' && !a.pendingChangeId && !/imprest/i.test(a.name) && a.code.startsWith('16'));
    const { page, context } = await open(browser, info, c, 'ACCMGR', s.u('acc'), `/finance/accounts/account?id=${account.id}`);
    const field = page.getByTestId(dimensions ? 'acc-dim-PROJECT' : 'acc-f-name');
    const reason = page.getByTestId(dimensions ? 'acc-dims-reason' : 'acc-f-reason');
    const save = page.getByTestId(dimensions ? 'acc-dims-save' : 'acc-f-save');
    await page.getByTestId(dimensions ? 'acc-tab-dimensions' : 'acc-edit').click();
    const value = dimensions ? (await field.inputValue() === 'MANDATORY' ? 'OPTIONAL' : 'MANDATORY') : `${account.name} (branch)`;
    if (dimensions) await field.selectOption(value);
    else await field.fill(value);
    const explanation = 'Clarify the branch accounting requirements';
    await reason.fill(explanation);
    const d = db();
    try { d.prepare('UPDATE fin_accounts SET version = version + 1 WHERE id = ?').run(account.id); }
    finally { d.close(); }
    await save.click();
    await expect(page.getByTestId('acc-error-summary')).toContainText(/changed by someone else/i);

    const url = `**/api/v1/fin/accounts/${account.id}`;
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    await page.route(url, async (route) => { await held; await route.continue(); }, { times: 1 });
    try {
      const read = page.waitForRequest(url);
      await page.getByTestId('acc-reload').click();
      expect((await read).method()).toBe('GET');
      await expect(save).toBeDisabled();
      await expect(field).toHaveValue(value);
      await expect(reason).toHaveValue(explanation);
    } finally { release(); }
    await expect(save).toBeEnabled();
    await expect(field).toHaveValue(value);
    await expect(reason).toHaveValue(explanation);
    await save.click();
    await expect(page.getByTestId('acc-note')).toContainText('sent to the CFO');
    await context.close();
  });
}
