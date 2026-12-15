import { withDashboardFilters } from './dashboard-filters.js';
// Parts 23.14–23.15 (briefs P676–P680): the period close, financial statements, finance dashboard, year-end and inter-company pages.
import { test, expect } from '@playwright/test';
import { api, iso, noOverflow, open } from './hse-helpers.js';
import { clWorld, userOf } from './cl-fixture.js';

// P676–P680 at desktop, tablet and phone on the fixture of e2e/cl-fixture.js (the close of the month before last approved with a reopen waiting; last
// month's close in progress; the year 2025-26 with every month closed; a subsidiary with one posted, one waiting and one draft charge): starting a close
// checks the month and says the server's duplicate in its summary; a task's evidence is as long as its check asks, the form takes the focus and Not now
// gives it back; reopening a task, a month and closing the year are asked on the page with their reason; the statements' month, period and tab and the
// dashboard's month are kept in the address; the dashboard's decision figures come first with their date and agree with the exact table, the chart's table
// and the profit and loss they open; a month with nothing posted or outside the years says so; the new transaction, the acceptance and a relationship
// check before they send and keep what was typed; deleting, disputing and dropping are asked; a missing record says so; actions only with their grant.
const worlds = {};
const worldOf = (request, info) => { worlds[info.project.name] ??= clWorld(request, `cl${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[info.project.name]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, userOf(w, role), path);
const phoneOrTablet = (info) => info.project.name !== 'desktop';
const phone = (info) => info.project.name === 'mobile';
const later = () => { const d = new Date(`${iso(0).slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 2); return d.toISOString().slice(0, 7); };
const status = (page, text) => page.getByRole('status').filter({ hasText: text });
const download = async (page, testid, ext) => { const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testid).click()]); expect(file.suggestedFilename()).toMatch(ext); };

test('P676 period close: the month checked and a duplicate said in the summary; the evidence its check asks for; reopening asked on the page; a missing close says so (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/close');
  await expect(page.locator('[data-testid^="pc-open-"]')).toHaveCount(2);
  // this month has not ended: said at its field, the month kept
  const now = iso(0).slice(0, 7);
  await page.getByTestId('pc-period').fill(now);
  await page.getByTestId('pc-create').click();
  await expect(page.getByTestId('pc-start-errors')).toBeFocused();
  await expect(page.getByTestId('pc-period')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('pc-period')).toHaveValue(now);
  // last month is already in progress: the server's answer in the same summary, nothing new started
  await page.getByTestId('pc-period').fill(w.last);
  await page.getByTestId('pc-create').click();
  await expect(page.getByTestId('pc-start-errors')).toContainText('already in progress');
  await expect(page).toHaveURL(/\/finance\/close$/); await expect(page.locator('[data-testid^="pc-open-"]')).toHaveCount(2);
  // last month's close: three columns, or one at a time on a phone with arrow keys between them
  await page.getByTestId(`pc-open-${w.open.id}`).click();
  await expect(page.getByTestId('pc-close')).toHaveAttribute('data-state', 'IN_PROGRESS');
  const column = async (k) => { if (phone(info)) await page.getByTestId(`pc-pill-${k}`).click(); };
  if (phone(info)) {
    await expect(page.getByTestId('pc-col-DONE')).toHaveCount(0);
    await page.getByTestId('pc-pill-DONE').click();
    await expect(page.getByTestId('pc-col-DONE')).toContainText('Depreciation of the month run');
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByTestId('pc-pill-IN_PROGRESS')).toBeFocused(); await expect(page.getByTestId('pc-col-IN_PROGRESS')).toContainText('Payroll');
    await column('OPEN');
  } else for (const k of ['OPEN', 'IN_PROGRESS', 'DONE']) await expect(page.getByTestId(`pc-col-${k}`)).toBeVisible();
  // the stores task: its check fails, so the evidence says why in 10 characters; the form takes the focus and Not now gives it back, nothing changed
  const stores = page.getByTestId('pc-task-STORES');
  await expect(page.getByTestId('pc-check-STORES')).toContainText('inventory is still open');
  await page.getByTestId('pc-done-STORES').click();
  await expect(page.locator('#pc-done-h-STORES')).toBeFocused();
  await page.getByTestId('pc-cancel-STORES').click();
  await expect(page.getByTestId('pc-done-STORES')).toBeFocused(); await expect(stores).toHaveAttribute('data-status', 'OPEN');
  await page.getByTestId('pc-done-STORES').click();
  await page.getByTestId('pc-note-STORES').fill('Agreed');
  await page.getByTestId('pc-save-STORES').click();
  await expect(page.getByTestId('pc-errors-STORES')).toBeFocused();
  await expect(page.getByTestId('pc-note-STORES')).toHaveAttribute('aria-invalid', 'true'); await expect(page.getByTestId('pc-note-STORES')).toHaveValue('Agreed');
  await page.getByTestId('pc-note-STORES').fill('Stores count agreed; the inventory lock follows with the close');
  await page.getByTestId('pc-save-STORES').click();
  await expect(status(page, 'Task done.')).toBeVisible();
  await column('DONE');
  await expect(stores).toHaveAttribute('data-status', 'DONE');
  // reopening it is asked on the page with its reason
  await page.getByTestId('pc-reopen-task-STORES').click();
  await expect(page.getByTestId('pc-ask-STORES').getByRole('heading')).toBeFocused();
  await page.getByTestId('pc-ask-STORES-ok').click();
  await expect(page.getByTestId('pc-ask-STORES-errors')).toBeFocused();
  await page.getByTestId('pc-ask-STORES-reason').fill('Count sheet of the main store missing');
  await page.getByTestId('pc-ask-STORES-ok').click();
  await expect(status(page, 'Task reopened.')).toBeVisible();
  if (phoneOrTablet(info)) await noOverflow(page);
  // the closed month: its reopen is asked with 10 characters; a second request while one waits is said by the server in the panel; it prints
  await page.goto(`/finance/close?id=${w.closed.id}`);
  await expect(page.getByTestId('pc-close')).toHaveAttribute('data-state', 'CLOSED');
  await page.getByTestId('pc-reopen-btn').click();
  await expect(page.getByTestId('pc-ask').getByRole('heading')).toBeFocused();
  await page.getByTestId('pc-ask-cancel').click();
  await expect(page.getByTestId('pc-reopen-btn')).toBeFocused();
  await page.getByTestId('pc-reopen-btn').click();
  await page.getByTestId('pc-ask-reason').fill('Late');
  await page.getByTestId('pc-ask-ok').click();
  await expect(page.getByTestId('pc-ask-errors')).toBeFocused();
  await page.getByTestId('pc-ask-reason').fill('A second supplier credit note arrived late');
  await page.getByTestId('pc-ask-ok').click();
  await expect(page.getByTestId('pc-ask-errors')).toContainText('already asked for');
  await page.getByTestId('pc-ask-cancel').click();
  await download(page, 'pc-print', /\.pdf$/);
  await expect(page.getByTestId('pc-file-error')).toHaveCount(0);
  // a missing close or reopen says so (not No permission)
  for (const at of ['/finance/close?id=999999', '/finance/close?reopen=999999']) {
    await page.goto(at);
    await expect(page.getByTestId('pc-missing')).toBeVisible(); await expect(page.getByTestId('no-permission')).toHaveCount(0);
  }
  await context.close();
  // the accounts executive completes only their own task and is offered nothing else; the auditor reads; the site engineer is refused
  const fin = await as(browser, info, w, 'FINEX', `/finance/close?id=${w.open.id}`);
  await expect(fin.page.getByTestId('pc-done-GST_RECON')).toBeVisible();
  for (const id of ['pc-done-REVREC', 'pc-lock', 'pc-add', 'pc-submit', 'pc-print']) await expect(fin.page.getByTestId(id)).toHaveCount(0);
  await expect(fin.page.getByTestId('pc-start')).toHaveCount(0);
  await fin.context.close();
  const aud = await as(browser, info, w, 'AUD', `/finance/close?id=${w.closed.id}`);
  await expect(aud.page.getByTestId('pc-close')).toBeVisible();
  for (const id of ['pc-reopen-btn', 'pc-lock']) await expect(aud.page.getByTestId(id)).toHaveCount(0);
  await aud.page.goto('/finance/close'); await expect(aud.page.getByTestId('pc-list')).toBeVisible(); await expect(aud.page.getByTestId('pc-start')).toHaveCount(0);
  await aud.context.close();
  const se = await as(browser, info, w, 'SE', '/finance/close');
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await se.context.close();
});

test('P677 statements: month, period and tab kept in the address; a later month said at its field; a line opens its accounts; a month outside the years says so; export with the grant (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', `/finance/statements?period=${w.last}`);
  await expect(page.getByTestId('st-scope')).toContainText(`${w.last}-01`);
  await expect(page.getByTestId('st-balanced')).toHaveText('Balanced');
  // a month after this one is said at its field; the last good month stays shown
  await page.getByTestId('st-period').fill(later());
  await expect(page.getByTestId('st-period')).toHaveAttribute('aria-invalid', 'true');
  await expect(page).not.toHaveURL(/period=/); await expect(page.getByTestId('st-scope')).toContainText(`${w.last}-01`);
  await page.getByTestId('st-period').fill(w.last);
  // the period and the tab are kept in the address and survive a reload; Right moves to the next statement
  await page.getByTestId('st-basis').selectOption('YTD');
  await expect(page).toHaveURL(/basis=YTD/);
  await page.getByTestId('st-tab-PL').click();
  await expect(page).toHaveURL(/tab=PL/);
  await page.reload();
  await expect(page.getByTestId('st-basis')).toHaveValue('YTD');
  await expect(page.getByTestId('st-tab-PL')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('st-PL')).toContainText('Revenue from operations');
  await page.getByTestId('st-tab-PL').focus(); await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('st-tab-CF')).toBeFocused(); await expect(page.getByTestId('st-CF')).toBeVisible(); await expect(page).toHaveURL(/tab=CF/);
  // a balance sheet line opens its accounts, each a link to its ledger
  await page.getByTestId('st-tab-BS').click();
  const line = page.getByTestId('st-BS').locator('button.st-line:not([disabled])').first();
  await line.click();
  await expect(line).toHaveAttribute('aria-expanded', 'true');
  const notes = page.locator(`#${await line.getAttribute('aria-controls')}`);
  await expect(notes.getByRole('link').first()).toHaveAttribute('href', /\/finance\/ledger\?accountId=\d+/);
  if (phoneOrTablet(info)) await noOverflow(page);
  await download(page, 'st-print', /\.pdf$/);
  await download(page, 'st-export', /\.csv$/);
  await expect(page.getByTestId('st-file-error')).toHaveCount(0);
  // a month of no financial year says so, not an error
  await page.getByTestId('st-period').fill('2024-06');
  await expect(page.getByTestId('st-no-year')).toContainText('2024-06'); await expect(page.getByTestId('error-state')).toHaveCount(0);
  await context.close();
  // the director prints but does not export; the accounts executive holds no statements
  const dir = await as(browser, info, w, 'DIR', `/finance/statements?period=${w.last}`);
  await expect(dir.page.getByTestId('st-print')).toBeVisible(); await expect(dir.page.getByTestId('st-export')).toHaveCount(0);
  await dir.context.close();
  const fin = await as(browser, info, w, 'FINEX', '/finance/statements');
  await expect(fin.page.getByTestId('no-permission')).toBeVisible();
  await fin.context.close();
});

test('P678 dashboard: the decision figures first with their date; the tiles, the exact table, the chart table and the profit and loss agree when the month changes; nothing posted and no year say so (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'CFO', '/finance/dashboard');
  await expect(page.getByTestId('db-asof')).toContainText(w.last); await expect(page.getByTestId('db-asof')).toContainText('2026-27');
  // the decision figures come before the month and the working capital
  const first = await page.getByTestId('db-decision').boundingBox(); const month = await page.getByTestId(page.viewportSize().width < 600 ? 'dashboard-filters-button' : 'db-period').boundingBox();
  expect(first.y).toBeLessThan(month.y);
  // the tile's exact value (its tooltip) is the value of the exact table
  const revenue = page.getByTestId('db-revenue');
  await expect(revenue).toHaveAttribute('title', '₹ 80,00,000.00');
  await page.getByTestId('db-exact').locator('summary').click();
  await expect(page.getByTestId('db-exact').getByRole('row', { name: /Revenue \(year to date\)/ })).toContainText('₹ 80,00,000.00');
  // the chart's table ends at the month
  await page.getByTestId('chart-show-table').first().click();
  await expect(page.getByTestId('chart-table-view').first()).toContainText(w.last);
  // another month: kept in the address; the date, the tile, the exact table and the chart's table follow it
  await withDashboardFilters(page, () => page.getByTestId('db-period').fill(w.before));
  await expect(page).toHaveURL(new RegExp(`period=${w.before}`));
  await expect(page.getByTestId('db-asof')).toContainText(w.before);
  await expect(revenue).toHaveAttribute('title', '₹ 50,00,000.00');
  await expect(page.getByTestId('db-exact').getByRole('row', { name: /Revenue \(year to date\)/ })).toContainText('₹ 50,00,000.00');
  await expect(page.getByTestId('chart-table-view').first()).toContainText(w.before); await expect(page.getByTestId('chart-table-view').first()).not.toContainText(w.last);
  if (phoneOrTablet(info)) await noOverflow(page);
  // the revenue opens the year-to-date profit and loss of the same month, with the same total
  await revenue.click();
  await expect(page).toHaveURL(new RegExp(`/finance/statements\\?period=${w.before}&basis=YTD&tab=PL`));
  await expect(page.getByTestId('st-PL').getByRole('button').first()).toContainText('₹ 50,00,000.00');
  // a month of a year with nothing posted says so instead of nils; a month of no year says so
  await page.goto('/finance/dashboard?period=2025-05');
  await expect(page.getByTestId('db-empty')).toContainText('Nothing posted'); await expect(page.getByTestId('db-decision')).toHaveCount(0);
  await page.goto('/finance/dashboard?period=2024-06');
  await expect(page.getByTestId('db-no-year')).toBeVisible();
  await context.close();
  // the director reads the same figures; the accounts executive holds no dashboard
  const dir = await as(browser, info, w, 'DIR', '/finance/dashboard');
  await expect(dir.page.getByTestId('db-revenue')).toHaveAttribute('title', '₹ 80,00,000.00');
  await dir.context.close();
  const fin = await as(browser, info, w, 'FINEX', '/finance/dashboard');
  await expect(fin.page.getByTestId('no-permission')).toBeVisible();
  await fin.context.close();
});

test('P679 year end: the closing entries made by the finance maker and approved; closing the year asked with its note; a missing year says so (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const at = `/finance/year-end?fy=${w.fy0.id}`;
  // the accounts manager alone makes no journal, so is not offered the closing entries
  const acc = await as(browser, info, w, 'ACCMGR', at);
  await expect(acc.page.getByTestId('ye-steps')).toContainText('12 of 12');
  await expect(acc.page.getByTestId('ye-carry')).toHaveCount(0);
  await acc.context.close();
  // the finance maker (accounts manager and executive) makes them; they wait for approval
  const mk = await open(browser, info, w.c, 'ACCMGR,FINEX', w.maker, at);
  await expect(mk.page.getByTestId('ye-fy')).toHaveValue(String(w.fy0.id));
  await mk.page.getByTestId('ye-carry').click();
  await expect(status(mk.page, 'Closing entries made')).toBeVisible();
  await expect(mk.page.getByTestId('ye-journal')).toBeVisible(); await expect(mk.page.getByTestId('ye-carry')).toHaveCount(0);
  if (phoneOrTablet(info)) await noOverflow(mk.page);
  await mk.context.close();
  // the journal is sent and approved through the API, as on the journals page
  const ye = await api(request, w.c, 'ACCMGR,FINEX', w.maker, 'get', `/fin/year-end?fyId=${w.fy0.id}`);
  await api(request, w.c, 'ACCMGR,FINEX', w.maker, 'post', `/fin/journals/${ye.carryForward.id}/submit`);
  for (let round = 0; round < 3; round += 1) {
    let acted = 0;
    for (const [role, user] of [['ACCMGR', userOf(w, 'ACCMGR')], ['CFO', userOf(w, 'CFO')]]) {
      const tasks = (await api(request, w.c, role, user, 'get', '/workflow/tasks?mine=assigned')).rows.filter((x) => x.instance?.docType === 'FIN_JOURNAL');
      for (const x of tasks) { await api(request, w.c, role, user, 'post', `/workflow/tasks/${x.id}/act`, { action: 'approve', comment: 'Closing entries checked' }); acted += 1; }
    }
    if (!acted) break;
  }
  // the CFO closes the year: asked on the page, the note checked first
  const cfo = await as(browser, info, w, 'CFO', at);
  await cfo.page.getByTestId('ye-close').click();
  await expect(cfo.page.getByTestId('ye-ask').getByRole('heading')).toBeFocused();
  await cfo.page.getByTestId('ye-ask-ok').click();
  await expect(cfo.page.getByTestId('ye-ask-errors')).toBeFocused();
  await cfo.page.getByTestId('ye-ask-reason').fill('Audited accounts of 2025-26 signed');
  await cfo.page.getByTestId('ye-ask-ok').click();
  await expect(status(cfo.page, 'The year is closed.')).toBeVisible();
  await expect(cfo.page.getByTestId('ye-steps').locator('li').last()).toHaveAttribute('data-done', 'true');
  await expect(cfo.page.getByTestId('ye-close')).toHaveCount(0);
  // a missing year says so and offers the current one
  await cfo.page.goto('/finance/year-end?fy=999999');
  await expect(cfo.page.getByTestId('ye-missing')).toBeVisible(); await expect(cfo.page.getByTestId('no-permission')).toHaveCount(0);
  await cfo.page.getByTestId('ye-missing').getByRole('button').click();
  await expect(cfo.page.getByTestId('ye-steps')).toBeVisible(); await expect(cfo.page).not.toHaveURL(/fy=/);
  await cfo.context.close();
  const se = await as(browser, info, w, 'SE', '/finance/year-end');
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await se.context.close();
});

test('P680 inter-company: the new transaction checks and keeps values; deleting, disputing and dropping are asked; tab and direction kept; relationships and export with their grant; a missing one says so (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/inter-company');
  await expect(page.getByTestId('ic-list').locator('li')).toHaveCount(3);
  // the form takes the focus with the only group company chosen; Not now gives it back and nothing is made
  await page.getByTestId('ic-new-btn').click();
  await expect(page.locator('#ic-new-h')).toBeFocused();
  await expect(page.getByTestId('ic-new-cp')).toHaveValue(String(w.sub));
  await page.getByTestId('ic-new-close').click();
  await expect(page.getByTestId('ic-new-btn')).toBeFocused(); await expect(page.getByTestId('ic-list').locator('li')).toHaveCount(3);
  // an amount that is not one, no account and no description are said together; what was typed stays
  await page.getByTestId('ic-new-btn').click();
  await page.getByTestId('ic-new-amount').fill('lakh');
  await page.getByTestId('ic-new-save').click();
  await expect(page.getByTestId('ic-new-errors')).toBeFocused();
  for (const name of ['amount', 'accountId', 'description']) await expect(page.getByTestId('ic-new').locator(`[name="${name}"]`)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('ic-new-amount')).toHaveValue('lakh');
  await page.getByTestId('ic-new-amount').fill('60000');
  await page.getByTestId('ic-new-account').selectOption(await page.getByTestId('ic-new-account').locator('option', { hasText: '420001' }).getAttribute('value'));
  await page.getByTestId('ic-new-desc').fill('Quarterly IT support');
  await page.getByTestId('ic-new-save').click();
  await expect(page.getByTestId('ic-txn')).toHaveAttribute('data-state', 'DRAFT');
  await expect(page.getByTestId('ic-amount')).toContainText('60,000');
  // deleting the draft is confirmed on the page; Cancel gives the focus back
  const doc = (await page.locator('#ict-h').textContent()).split(' · ')[0];
  await page.getByTestId('ic-delete').click();
  await expect(page.getByTestId('ic-ask').getByRole('heading')).toBeFocused();
  await page.getByTestId('ic-ask-cancel').click();
  await expect(page.getByTestId('ic-delete')).toBeFocused();
  await page.getByTestId('ic-delete').click();
  await page.getByTestId('ic-ask-ok').click();
  await expect(page).toHaveURL(/\/finance\/inter-company$/);
  await expect(page.getByTestId('ic-list')).not.toContainText(doc);
  // the direction and the tab are kept in the address and survive a reload; the accounts manager adds no relationship
  await page.getByTestId('ic-side-out').click();
  await expect(page).toHaveURL(/side=out/);
  await page.reload();
  await expect(page.getByTestId('ic-side-out')).toHaveAttribute('aria-selected', 'true');
  await download(page, 'ic-export', /\.csv$/);
  await page.getByTestId('ic-tab-rels').click();
  await expect(page).toHaveURL(/tab=rels/);
  await expect(page.getByTestId('ic-rels')).toBeVisible(); await expect(page.getByTestId('ic-rel-form')).toHaveCount(0);
  if (phoneOrTablet(info)) await noOverflow(page);
  await context.close();
  // the CFO's relationship: a company number and a holding that are not ones are said; what was typed stays
  const cfo = await as(browser, info, w, 'CFO', '/finance/inter-company?tab=rels');
  await cfo.page.getByTestId('ic-rel-company').fill('abc');
  await cfo.page.getByTestId('ic-rel-holding').fill('120');
  await cfo.page.getByTestId('ic-rel-save').click();
  await expect(cfo.page.getByTestId('ic-rel-errors')).toBeFocused();
  for (const id of ['ic-rel-company', 'ic-rel-holding']) await expect(cfo.page.getByTestId(id)).toHaveAttribute('aria-invalid', 'true');
  await expect(cfo.page.getByTestId('ic-rel-holding')).toHaveValue('120');
  await cfo.context.close();
  // the subsidiary: accepting without its account is said; the dispute asks its reason on the page
  const sub = await open(browser, info, w.sub, 'ACCMGR', w.sacc, `/finance/inter-company?id=${w.waiting.id}`);
  await sub.page.getByTestId('ic-accept-save').click();
  await expect(sub.page.getByTestId('ic-accept-errors')).toBeFocused();
  await expect(sub.page.getByTestId('ic-accept-account')).toHaveAttribute('aria-invalid', 'true');
  await sub.page.getByTestId('ic-dispute').click();
  await expect(sub.page.getByTestId('ic-dispute-ask').getByRole('heading')).toBeFocused();
  await sub.page.getByTestId('ic-dispute-ask-ok').click();
  await expect(sub.page.getByTestId('ic-dispute-ask-errors')).toBeFocused();
  await sub.page.getByTestId('ic-dispute-ask-reason').fill('The supervision rate is not agreed');
  await sub.page.getByTestId('ic-dispute-ask-ok').click();
  await expect(sub.page.getByTestId('ic-txn')).toHaveAttribute('data-state', 'DISPUTED');
  if (phoneOrTablet(info)) await noOverflow(sub.page);
  await sub.context.close();
  // the parent drops the disputed charge, asked with its reason; a missing transaction says so
  const acc = await as(browser, info, w, 'ACCMGR', `/finance/inter-company?id=${w.waiting.id}`);
  await acc.page.getByTestId('ic-drop').click();
  await expect(acc.page.getByTestId('ic-ask').getByRole('heading')).toBeFocused();
  await acc.page.getByTestId('ic-ask-reason').fill('Raised again at the agreed rate');
  await acc.page.getByTestId('ic-ask-ok').click();
  await expect(acc.page.getByTestId('ic-txn')).toHaveAttribute('data-state', 'REVERSED');
  await acc.page.goto('/finance/inter-company?id=999999');
  await expect(acc.page.getByTestId('ic-missing')).toBeVisible(); await expect(acc.page.getByTestId('no-permission')).toHaveCount(0);
  await acc.context.close();
  // the director reads but neither raises nor exports; the accounts executive holds no inter-company
  const dir = await as(browser, info, w, 'DIR', '/finance/inter-company');
  await expect(dir.page.getByTestId('ic-list')).toBeVisible();
  for (const id of ['ic-new-btn', 'ic-export']) await expect(dir.page.getByTestId(id)).toHaveCount(0);
  await dir.context.close();
  const fin = await as(browser, info, w, 'FINEX', '/finance/inter-company');
  await expect(fin.page.getByTestId('no-permission')).toBeVisible();
  await fin.context.close();
});
