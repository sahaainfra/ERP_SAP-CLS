// Parts 23.11–23.13 (briefs P671–P675): the forecast reports, project P&L, profitability, treasury and cash reports.
import { test, expect } from '@playwright/test';
import { iso, noOverflow, open } from './hse-helpers.js';
import { plWorld, userOf } from './pl-fixture.js';

// P671–P675 at desktop, tablet and phone on the fixture of e2e/pl-fixture.js (Tower A's forecast of last month approved; last month's P&L snapshot of Tower A a
// draft of the accounts manager; an HDFC account with this month's money; this week's cash forecast a draft of the accounts manager, nothing published):
// the month, the project, the column, the dates, the segment, the tab, the scenario and the week are kept in the address and survive a reload; a month or a
// range that is not one is said at its field; each report says its scope; a missing snapshot or forecast says so; the drill-down and the forms take the focus
// and give it back; the adjustment, the facility and the critical supplier check before they send with a focused summary and keep what was typed; removing
// is asked on the page; the print downloads; Export is offered with fin.cash_forecast.export only; a role without the grant is refused.
const worlds = {};
const worldOf = (request, info) => { worlds[info.project.name] ??= plWorld(request, `pl${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[info.project.name]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, userOf(w, role), path);
const later = () => { const d = new Date(`${iso(0).slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 2); return d.toISOString().slice(0, 7); };
const phoneOrTablet = (info) => info.project.name !== 'desktop';

test('P671 forecast reports: the month and the project kept in the address, a month after this one said at its field, each tab says its scope (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'QS', '/finance/forecast-reports');
  await expect(page.getByTestId('fr-scope')).toBeVisible();
  await expect(page.getByTestId('fr-variance')).toContainText('Tower A');
  // a month after this one is said at its field and the last good month stays shown
  await page.getByTestId('fr-period').fill(later());
  await expect(page.getByTestId('fr-period')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('fr-variance')).toContainText('Tower A'); await expect(page).not.toHaveURL(new RegExp(`period=${later()}`));
  // the trend: the tab and the project are kept in the address and survive a reload; Left moves back to the variance
  await page.getByTestId('fr-tab-trend').click();
  await expect(page).toHaveURL(/tab=trend/);
  await page.getByTestId('fr-project').selectOption(String(w.s.A));
  await expect(page).toHaveURL(new RegExp(`project=${w.s.A}`));
  await expect(page.getByTestId('fr-trend-scope')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('fr-tab-trend')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('fr-project')).toHaveValue(String(w.s.A));
  await expect(page.getByTestId('fr-trend')).toContainText(w.period);
  await page.getByTestId('fr-tab-trend').focus(); await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('fr-tab-variance')).toBeFocused(); await expect(page).not.toHaveURL(/tab=|project=/);
  if (phoneOrTablet(info)) await noOverflow(page);
  await context.close();
  const se = await as(browser, info, w, 'SE', '/finance/forecast-reports');
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await se.context.close();
});

test('P672 project P&L: project, month and column kept in the address; the drill-down takes the focus and gives it back; the snapshot prints; a missing snapshot says so (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/project-pl');
  await page.getByTestId('pl-project').selectOption(String(w.s.A));
  await expect(page).toHaveURL(new RegExp(`projectId=${w.s.A}`));
  await expect(page.getByTestId('pl-scope')).toContainText(w.period);
  // the drill-down: its heading takes the focus; Close gives it back to the line that opened it
  const line = page.getByTestId('pl-lines').getByRole('button').first();
  await line.click();
  await expect(page.locator('#pl-drill-h')).toBeFocused();
  await expect(page.getByTestId('pl-drill-scope')).toBeVisible();
  await page.getByTestId('pl-drill-close').click();
  await expect(page.getByTestId('pl-drill')).toHaveCount(0); await expect(line).toBeFocused();
  // the column is kept in the address and survives a reload; Right moves on
  await page.getByTestId('pl-col-ytd').click();
  await expect(page).toHaveURL(/col=ytd/);
  await page.reload();
  await expect(page.getByTestId('pl-col-ytd')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('pl-project')).toHaveValue(String(w.s.A));
  await page.getByTestId('pl-col-ytd').focus(); await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('pl-col-cumulative')).toBeFocused(); await expect(page).toHaveURL(/col=cumulative/);
  // a month after this one is said at its field; the last good month stays shown
  await page.getByTestId('pl-period').fill(later());
  await expect(page.getByTestId('pl-period')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('pl-scope')).toContainText(w.period);
  // last month's snapshot opens and prints
  await page.getByTestId('pl-snap-open').click();
  await expect(page.getByTestId('pl-snapshot')).toHaveAttribute('data-status', 'DRAFT');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pl-print').click()]);
  expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  await expect(page.getByTestId('pl-file-error')).toHaveCount(0);
  if (phoneOrTablet(info)) await noOverflow(page);
  // a missing snapshot says so (not No permission)
  await page.goto('/finance/project-pl?snapshot=999999');
  await expect(page.getByTestId('pl-missing')).toBeVisible(); await expect(page.getByTestId('no-permission')).toHaveCount(0);
  await context.close();
  // the CFO reads the P&L of Tower B but may not make its snapshot; the site engineer holds no P&L
  const cfo = await as(browser, info, w, 'CFO', `/finance/project-pl?projectId=${w.B}&period=${w.period}`);
  await expect(cfo.page.getByTestId('pl-revenue')).toBeVisible();
  await expect(cfo.page.getByTestId('pl-snap')).toHaveCount(0);
  await cfo.context.close();
  const se = await as(browser, info, w, 'SE', '/finance/project-pl');
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await se.context.close();
});

test('P673 profitability: the decision figures first, the dates and the segment kept in the address, a range that ends before it starts said at its field, a project opens its P&L (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'CFO', '/finance/profitability');
  await expect(page.getByTestId('pf-scope')).toBeVisible();
  // the figures come before the dates
  const kpi = await page.getByTestId('pf-revenue').boundingBox(); const from = await page.getByTestId('pf-from').boundingBox();
  expect(kpi.y).toBeLessThan(from.y);
  // a range that ends before it starts is said at its field and the last good range stays
  await page.getByTestId('pf-to').fill('2026-03-01');
  await expect(page.getByTestId('pf-to')).toHaveAttribute('aria-invalid', 'true');
  await expect(page).not.toHaveURL(/to=2026-03-01/);
  await page.getByTestId('pf-to').fill(iso(0));
  await expect(page.getByTestId('pf-to')).not.toHaveAttribute('aria-invalid', 'true');
  // the segment is kept in the address and survives a reload
  await page.getByTestId('pf-seg-region').click();
  await expect(page).toHaveURL(/segment=region/);
  await page.reload();
  await expect(page.getByTestId('pf-seg-region')).toHaveAttribute('aria-selected', 'true');
  if (phoneOrTablet(info)) await noOverflow(page);
  // a project opens its P&L of the same months
  await page.getByTestId('pf-projects').getByRole('link').first().click();
  await expect(page).toHaveURL(/\/finance\/project-pl\?projectId=\d+&period=\d{4}-\d{2}/);
  await expect(page.getByTestId('pl-revenue')).toBeVisible();
  await context.close();
  const se = await as(browser, info, w, 'SE', '/finance/profitability');
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await se.context.close();
});

test('P674 treasury: the tab kept in the address; the facility, the critical supplier and the adjustment check and keep values; removing is asked; export with the grant only (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/treasury');
  await expect(page.getByTestId('tr-banks')).toContainText('HDFC');
  // the facility: its heading takes the focus; nothing given and a term loan's instalment without its day are said; Not now gives the focus back
  await page.getByTestId('tr-tab-facilities').click();
  await expect(page).toHaveURL(/tab=facilities/);
  await page.reload();
  await expect(page.getByTestId('tr-tab-facilities')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('tr-facility-new').click();
  await expect(page.locator('#tr-facility-h')).toBeFocused();
  await page.getByTestId('tr-facility-close').click();
  await expect(page.getByTestId('tr-facility-new')).toBeFocused();
  await page.getByTestId('tr-facility-new').click();
  await page.getByTestId('tr-facility-save').click();
  await expect(page.getByTestId('tr-facility-errors')).toBeFocused();
  await page.getByTestId('tr-facility-bank').fill('State Bank of India');
  await page.getByTestId('tr-facility-type').selectOption('TERM_LOAN');
  await page.getByTestId('tr-facility-limit').fill('5000000');
  await page.locator('input[name="emi"]').fill('125000');
  await page.getByTestId('tr-facility-save').click();
  await expect(page.getByTestId('tr-facility-errors')).toBeFocused();
  await expect(page.locator('input[name="emiDay"]')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('tr-facility-bank')).toHaveValue('State Bank of India');
  await page.locator('input[name="emiDay"]').fill('5');
  await page.getByTestId('tr-facility-save').click();
  await expect(page.getByTestId('tr-note')).toBeVisible();
  await expect(page.getByTestId('tr-facilities')).toContainText('State Bank of India');
  // the critical supplier: nothing chosen is said; marked; removing is asked with its reason
  await page.getByTestId('tr-tab-priority').click();
  await expect(page).toHaveURL(/tab=priority/);
  await page.getByTestId('cf-critical-go').click();
  await expect(page.getByTestId('cf-prio-errors')).toBeFocused();
  await page.getByTestId('cf-critical-partner').selectOption({ index: 1 });
  await page.getByTestId('cf-critical-reason').fill('Sole supplier of ready-mix');
  await page.getByTestId('cf-critical-go').click();
  const remove = page.locator('[data-testid^="cf-uncritical-"]').first();
  await expect(remove).toBeVisible();
  await remove.click();
  await expect(page.getByTestId('cf-ask').getByRole('heading')).toBeFocused();
  await page.getByTestId('cf-ask-cancel').click();
  await expect(remove).toBeFocused();
  // this week's draft forecast: the adjustment checks the date against the weeks, the amount and the reason, and keeps what was typed
  await page.goto(`/finance/treasury?forecast=${w.cash.id}`);
  await expect(page.getByTestId('cf-forecast')).toHaveAttribute('data-status', 'DRAFT');
  await page.getByTestId('cf-adj-date').fill('2030-01-01');
  await page.getByTestId('cf-adj-amount').fill('lakh');
  await page.getByTestId('cf-adj-reason').fill('ok');
  await page.getByTestId('cf-adj-save').click();
  await expect(page.getByTestId('cf-adj-errors')).toBeFocused();
  for (const name of ['date', 'amount', 'reason']) await expect(page.getByTestId('cf-adjust').locator(`[name="${name}"]`)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('cf-adj-amount')).toHaveValue('lakh');
  await page.getByTestId('cf-adj-date').fill(w.cash.weekStart);
  await page.getByTestId('cf-adj-amount').fill('250000');
  await page.getByTestId('cf-adj-reason').fill('Mobilisation advance agreed with the client');
  await page.getByTestId('cf-adj-cat').selectOption('ADVANCE_IN');
  await page.getByTestId('cf-adj-save').click();
  await expect(page.getByTestId('cf-note')).toBeVisible();
  // the scenario and the tab are kept in the address; the week opens its lines; removing the adjustment is asked
  await page.getByTestId('cf-scenario').selectOption('DELAYED_COLLECTIONS');
  await expect(page).toHaveURL(/scenario=DELAYED_COLLECTIONS/);
  await page.getByTestId('cf-weeks').getByRole('button').first().click();
  await expect(page).toHaveURL(/view=lines/); await expect(page).toHaveURL(/week=\d{4}-\d{2}-\d{2}/);
  await page.reload();
  await expect(page.getByTestId('cf-scenario')).toHaveValue('DELAYED_COLLECTIONS');
  await expect(page.getByTestId('cf-tab-lines')).toHaveAttribute('aria-selected', 'true');
  const unadjust = page.locator('[data-testid^="cf-unadjust-"]').first();
  await unadjust.click();
  await expect(page.getByTestId('cf-ask').getByRole('heading')).toBeFocused();
  await page.getByTestId('cf-ask-ok').click();
  await expect(page.getByTestId('cf-ask-errors')).toBeFocused();
  await page.getByTestId('cf-ask-reason').fill('Advance moved to next quarter');
  await page.getByTestId('cf-ask-ok').click();
  await expect(page.locator('[data-testid^="cf-unadjust-"]')).toHaveCount(0);
  // print and export with the grant
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('cf-export').click()]);
  expect(file.suggestedFilename()).toMatch(/\.csv$/);
  if (phoneOrTablet(info)) await noOverflow(page);
  // a missing forecast says so
  await page.goto('/finance/treasury?forecast=999999');
  await expect(page.getByTestId('cf-missing')).toBeVisible(); await expect(page.getByTestId('no-permission')).toHaveCount(0);
  await context.close();
  // the director reads the forecast without Export; the site engineer holds no treasury
  const dir = await open(browser, info, w.c, 'DIR', userOf(w, 'CFO'), `/finance/treasury?forecast=${w.cash.id}`);
  await expect(dir.page.getByTestId('cf-forecast')).toBeVisible(); await expect(dir.page.getByTestId('cf-print')).toBeVisible();
  await expect(dir.page.getByTestId('cf-export')).toHaveCount(0); await expect(dir.page.getByTestId('cf-adjust')).toHaveCount(0);
  await dir.context.close();
  const se = await as(browser, info, w, 'SE', '/finance/treasury');
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await se.context.close();
});

test('P675 cash reports: the project and the tab kept in the address; the curve says its scope; the variance offered with the forecast grant only (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  // the project manager holds the curve only: no tabs; the project kept in the address survives a reload
  const pm = await as(browser, info, w, 'PM', `/finance/cash-reports?projectId=${w.s.A}`);
  await expect(pm.page.getByTestId('cr-curve')).toBeVisible();
  await expect(pm.page.getByTestId('cr-tab-variance')).toHaveCount(0);
  await expect(pm.page.getByTestId('cr-scope')).toBeVisible(); await expect(pm.page.getByTestId('cr-peak')).toBeVisible();
  await pm.page.reload();
  await expect(pm.page.getByTestId('cr-project')).toHaveValue(String(w.s.A));
  if (phoneOrTablet(info)) await noOverflow(pm.page);
  await pm.context.close();
  // the accounts manager: the project chosen goes to the address; the variance tab kept in the address; the curve's project does not follow it
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/cash-reports');
  await page.getByTestId('cr-project').selectOption(String(w.s.A));
  await expect(page).toHaveURL(new RegExp(`projectId=${w.s.A}`));
  await expect(page.getByTestId('cr-scope')).toBeVisible(); await expect(page.getByTestId('cr-peak')).toBeVisible();
  await page.getByTestId('cr-tab-variance').click();
  await expect(page).toHaveURL(/tab=variance/); await expect(page).not.toHaveURL(/projectId=/);
  await page.reload();
  await expect(page.getByTestId('cr-tab-variance')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('cr-tab-variance').focus(); await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('cr-tab-curve')).toBeFocused(); await expect(page).not.toHaveURL(/tab=/);
  await context.close();
  const se = await as(browser, info, w, 'SE', '/finance/cash-reports');
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await se.context.close();
});
