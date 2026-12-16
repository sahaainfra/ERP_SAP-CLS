// Parts 23.09–23.11 (briefs P666–P670): the asset register, asset accounting, revenue recognition, project accounts and cost forecasts.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { api, iso, noOverflow, open } from './hse-helpers.js';
import { faWorld, userOf } from './fa-fixture.js';

// P666–P670 at desktop, tablet and phone on the fixture of e2e/fa-fixture.js (an excavator in use, a mixer waiting for the CFO, a tower crane's bill not yet
// capitalised; Tower A recognised for last month and waiting for the accounts manager; Tower A's forecast of last month a draft of the quantity surveyor):
// the register keeps its search, tab and verification in the address and on Back and exports every row with the grant only; a missing record says so;
// the steps of asset accounting follow their grants; the forms check before they send with a focused summary, keep what was typed and give the focus back;
// posting, deleting, withdrawing and the decision ask on the page; a header that meets a newer version offers Reload and keeps the values typed; the month,
// the project, the dates and the tab are kept in the address and a month or a range that is not one is said at its field.
const worlds = {};
const worldOf = (request, info) => { worlds[info.project.name] ??= faWorld(request, `fa${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[info.project.name]; };
const download = async (page, button) => { const [file] = await Promise.all([page.waitForEvent('download'), button.click()]); return { name: file.suggestedFilename(), text: readFileSync(await file.path()).toString() }; };
const csvOf = async (page, root) => {
  const exports = root.getByTestId('export-menu');
  if (!(await exports.getByRole('button', { name: 'CSV' }).isVisible())) await exports.locator('summary').click();
  const { text } = await download(page, exports.getByRole('button', { name: 'CSV' })); await page.keyboard.press('Escape'); return text;
};
const esc = (s) => s.replace(/[/.\-()]/g, '\\$&');
// an asset: its number in the table; on a phone the card begins with it
const asset = (root, x) => root.getByRole('link', { name: new RegExp(`^${esc(x.docNo)}(?![0-9_/-])`) });
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, userOf(w, role), path);
const later = () => { const d = new Date(`${iso(0).slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 2); return d.toISOString().slice(0, 7); };

test('P666 assets: search, tab and verification kept in the address and on Back; export with the grant; a missing asset says so; the transfer checks and gives the focus back (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/assets');
  const list = page.getByTestId('fa-register');
  const csv = await csvOf(page, list);
  expect(csv).toContain(w.excavator.docNo); expect(csv).toContain(w.mixer.docNo);
  await list.getByRole('searchbox').first().fill('Excavator');
  await expect(page).toHaveURL(/q=Excavator/);
  await expect(asset(list, w.mixer)).toHaveCount(0);
  await asset(list, w.excavator).first().click();
  await expect(page.getByTestId('fa-asset')).toHaveAttribute('data-state', 'IN_USE');
  await page.goBack();
  await expect(page.getByTestId('fa-register').getByRole('searchbox').first()).toHaveValue('Excavator');
  // the tab is kept in the address; the list's search does not follow it; Left and Right move between the tabs
  await page.getByTestId('fa-reg-verify').click();
  await expect(page).toHaveURL(/tab=verify/); await expect(page).not.toHaveURL(/q=/);
  await expect(page.getByTestId('fa-verifications')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('fa-reg-verify')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('fa-reg-verify').focus(); await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('fa-reg-list')).toBeFocused(); await expect(page).not.toHaveURL(/tab=/);
  // a verification started is kept in the address; a scan of nothing is said at its field
  await page.getByTestId('fa-reg-verify').click();
  await page.getByTestId('fa-verify-start').click();
  await expect(page).toHaveURL(/verification=\d+/);
  await page.getByTestId('fa-scan-go').click();
  await expect(page.getByTestId('fa-verify-errors')).toBeFocused();
  await page.reload();
  await expect(page.getByTestId('fa-verification')).toBeVisible();
  // a missing asset says so (not No permission)
  await page.goto('/finance/assets?id=999999');
  await expect(page.getByTestId('fa-missing')).toBeVisible(); await expect(page.getByTestId('no-permission')).toHaveCount(0);
  // the transfer: its heading takes the focus; a short reason and a project that is not a number are said; Not now gives the focus back and changes nothing
  await page.goto(`/finance/assets?id=${w.excavator.id}`);
  await page.getByTestId('fa-transfer').click();
  await expect(page.getByRole('heading', { name: 'Transfer' }).last()).toBeFocused();
  await page.getByTestId('fa-to-project').fill('Tower B'); await page.getByTestId('fa-transfer-reason').fill('move');
  await page.getByTestId('fa-transfer-go').click();
  await expect(page.getByTestId('fa-transfer-errors')).toBeFocused();
  await expect(page.getByTestId('fa-to-project')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('fa-transfer-reason')).toHaveValue('move');
  // the server's message comes back at its field (a project that is not the company's), the values typed kept
  await page.getByTestId('fa-to-project').fill('999999'); await page.getByTestId('fa-transfer-reason').fill('Mobilised to Tower B');
  await page.getByTestId('fa-transfer-go').click();
  await expect(page.getByTestId('fa-transfer-errors')).toContainText('Choose a project of the company.');
  await expect(page.getByTestId('fa-to-project')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('fa-transfer-reason')).toHaveValue('Mobilised to Tower B');
  await page.getByTestId('fa-transfer-close').click();
  await expect(page.getByTestId('fa-transfer')).toBeFocused();
  if (info.project.name !== 'desktop') await noOverflow(page);
  await context.close();
  // the project manager reads the register: no export, no asset accounting; the site engineer holds no register
  const pm = await as(browser, info, w, 'PM', '/finance/assets');
  await expect(asset(pm.page.getByTestId('fa-register'), w.excavator).first()).toBeVisible();
  await expect(pm.page.getByTestId('export-menu')).toHaveCount(0);
  await expect(pm.page.getByRole('link', { name: 'Asset accounting' })).toHaveCount(0);
  await pm.context.close();
  const se = await as(browser, info, w, 'SE', '/finance/assets');
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await se.context.close();
});

test('P667 asset accounting: steps by grant and in the address; capitalising checks then sends; posting the depreciation is asked; a month after now is said (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/asset-accounting');
  await expect(page.getByTestId('fa-capitalise')).toBeVisible();
  // nothing chosen: the summary takes the focus and names the source
  await page.getByTestId('fa-cap-go').click();
  await expect(page.getByTestId('fa-cap-errors')).toBeFocused();
  await expect(page.getByTestId('fa-cap-errors')).toContainText('From');
  await page.getByTestId('fa-src').selectOption(`AP_BILL:${w.bills[2]}`);
  await page.getByTestId('fa-cap-go').click();
  await expect(page.getByTestId('fa-cap-errors')).toBeFocused();
  await page.getByTestId('fa-class').selectOption('PM_CONSTRUCTION');
  await page.getByTestId('fa-cost').fill('85,00,000');
  await page.getByTestId('fa-cap-go').click();
  await expect(page.getByTestId('fa-cap-errors')).toBeFocused();
  await expect(page.getByTestId('fa-class')).toHaveValue('PM_CONSTRUCTION');
  await page.getByTestId('fa-cost').fill('');
  await page.getByTestId('fa-cap-go').click();
  await expect(page.getByTestId('fa-asset')).toHaveAttribute('data-status', 'SUBMITTED');
  // the step is kept in the address; a month after this one is said at its field and the month shown stays
  await page.goto('/finance/asset-accounting?step=depreciation');
  await expect(page.getByTestId('fa-step-depreciation')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('fa-dep-scope')).toBeVisible();
  await page.getByTestId('fa-period').fill(later());
  await expect(page.getByText('Enter a month that is not after this one.')).toBeVisible();
  await expect(page).not.toHaveURL(new RegExp(`period=${later()}`));
  await page.getByTestId('fa-period').fill(w.period);
  // posting is asked on the page; Not now gives the focus back and posts nothing
  const run = page.getByTestId('fa-dep-run');
  await expect(run).toContainText(w.period);
  await run.focus();
  await expect(run).toBeFocused();
  await run.click();
  await expect(page.getByTestId('fa-ask').getByRole('heading')).toBeFocused();
  await page.getByTestId('fa-ask-cancel').click();
  await expect(page.getByTestId('fa-dep-run')).toBeFocused();
  await expect(page.getByTestId('fa-dep-done')).toHaveCount(0);
  // the year of the schedule is kept and checked
  await page.getByTestId('fa-step-sch3').click();
  await expect(page).toHaveURL(/step=sch3/);
  await page.getByTestId('fa-fy').fill('2026-29');
  await expect(page.getByText('Enter a financial year like 2026-27, not after this one.')).toBeVisible();
  if (info.project.name !== 'desktop') await noOverflow(page);
  await context.close();
  // the CFO approves but does not capitalise: the step is not offered, even by its link; the project manager has no step at all
  const cfo = await as(browser, info, w, 'CFO', '/finance/asset-accounting?step=capitalise');
  await expect(cfo.page.getByTestId('fa-dep')).toBeVisible();
  await expect(cfo.page.getByTestId('fa-step-capitalise')).toHaveCount(0);
  await cfo.context.close();
  const pm = await as(browser, info, w, 'PM', '/finance/asset-accounting');
  await expect(pm.page.getByTestId('no-permission')).toBeVisible();
  await pm.context.close();
});

test('P668 revenue recognition: the run checks the month, the project and the survey; the decision and withdraw ask; tab in the address; export by grant (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'PCMGR', `/finance/revenue-recognition?period=${w.period}`);
  await expect(page.getByTestId('rr-run')).toBeVisible();
  await page.getByTestId('rr-preview').click();
  await expect(page.getByTestId('rr-run-errors')).toBeFocused();
  await expect(page.getByTestId('rr-run-errors')).toContainText('Project');
  await page.getByTestId('rr-method').selectOption('OUTPUT');
  await page.getByTestId('rr-survey').fill('150');
  await page.getByRole('radio', { name: /Tower B/ }).check();
  await page.getByTestId('rr-preview').click();
  await expect(page.getByTestId('rr-run-errors')).toBeFocused();
  await expect(page.getByTestId('rr-survey')).toHaveValue('150');
  await page.getByTestId('rr-method').selectOption('COST_TO_COST');
  await page.getByTestId('rr-preview').click();
  await expect(page.getByTestId('rr-poc')).toBeVisible();
  await page.getByTestId('rr-send').click();
  await expect(page.getByTestId('rr-record')).toBeVisible();
  await expect(page).toHaveURL(/id=\d+/);
  // withdrawing is asked on the page with its reason; Not now gives the focus back
  await page.goto(`/finance/revenue-recognition?id=${w.recognition.id}`);
  await page.getByTestId('rr-withdraw').click();
  await expect(page.getByTestId('rr-ask').getByRole('heading')).toBeFocused();
  await page.getByTestId('rr-ask-ok').click();
  await expect(page.getByTestId('rr-ask-errors')).toBeFocused();
  await page.getByTestId('rr-ask-cancel').click();
  await expect(page.getByTestId('rr-withdraw')).toBeFocused();
  // the records tab is kept in the address; a month after now is said
  await page.goto('/finance/revenue-recognition');
  await page.getByTestId('rr-tab-list').click();
  await expect(page).toHaveURL(/tab=list/);
  await page.reload();
  await expect(page.getByTestId('rr-list')).toBeVisible();
  await page.getByTestId('rr-list-month').fill(later());
  await expect(page.getByText('Enter a month that is not after this one.')).toBeVisible();
  await expect(page.getByTestId('rr-export')).toBeVisible();
  if (info.project.name !== 'desktop') await noOverflow(page);
  await context.close();
  // the accounts manager decides: returning without a comment is said at its field; a missing record says so
  const acc = await as(browser, info, w, 'ACCMGR', `/finance/revenue-recognition?id=${w.recognition.id}`);
  await acc.page.getByTestId('rr-decide-return').click();
  await expect(acc.page.getByTestId('rr-decide-errors')).toBeFocused();
  await expect(acc.page.getByTestId('rr-record')).toBeVisible();
  await acc.page.goto('/finance/revenue-recognition?id=999999');
  await expect(acc.page.getByTestId('rr-missing')).toBeVisible(); await expect(acc.page.getByTestId('no-permission')).toHaveCount(0);
  await acc.context.close();
  // the project manager reads the records only: no run, no export; the site engineer holds none
  const pm = await as(browser, info, w, 'PM', '/finance/revenue-recognition');
  await expect(pm.page.getByTestId('rr-list')).toBeVisible();
  await expect(pm.page.getByTestId('rr-tab-run')).toHaveCount(0); await expect(pm.page.getByTestId('rr-export')).toHaveCount(0);
  await pm.context.close();
  const se = await as(browser, info, w, 'SE', '/finance/revenue-recognition');
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await se.context.close();
});

test('P669 project accounts: the project, the dates and the tab kept in the address; a range that ends before it starts is said; export by grant (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/project-accounts');
  await page.getByTestId('pa-tb-project').selectOption(String(w.s.A));
  await expect(page).toHaveURL(new RegExp(`project=${w.s.A}`));
  await expect(page.getByTestId('pa-revenue')).toBeVisible();
  await expect(page.getByTestId('pa-tb-export')).toBeVisible();
  const to = await page.getByTestId('pa-to').inputValue();
  await page.getByTestId('pa-from').fill(iso(0)); await page.getByTestId('pa-to').fill(iso(-40));
  await expect(page.getByText('The end must not be before the start.')).toBeVisible();
  await expect(page.getByTestId('pa-revenue')).toBeVisible();
  await page.getByTestId('pa-to').fill(to);
  await expect(page).toHaveURL(new RegExp(`from=${iso(0)}`));
  await page.reload();
  await expect(page.getByTestId('pa-tb-project')).toHaveValue(String(w.s.A)); await expect(page.getByTestId('pa-from')).toHaveValue(iso(0));
  // the WIP tab: kept in the address, starting from its own defaults
  await page.getByTestId('pa-tab-wip').click();
  await expect(page).toHaveURL(/tab=wip/); await expect(page).not.toHaveURL(/project=/);
  await page.getByTestId('pa-wip-month').fill(later());
  await expect(page.getByText('Enter a month that is not after this one.')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('pa-tab-wip')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('pa-tab-wip').focus(); await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('pa-tab-oh')).toBeFocused(); await expect(page.getByTestId('pa-oh')).toBeVisible();
  if (info.project.name !== 'desktop') await noOverflow(page);
  await context.close();
  // the project manager reads, without export; the site engineer holds no project ledger
  const pm = await as(browser, info, w, 'PM', `/finance/project-accounts?project=${w.s.A}`);
  await expect(pm.page.getByTestId('pa-revenue')).toBeVisible();
  await expect(pm.page.getByTestId('pa-tb-export')).toHaveCount(0);
  await pm.context.close();
  const se = await as(browser, info, w, 'SE', '/finance/project-accounts');
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await se.context.close();
});

test('P670 cost forecasts: the month in the address; the line and the header check and keep values; a newer version offers Reload; delete asks; read-only by grant (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'QS', `/finance/cost-forecasts?period=${w.period}`);
  await expect(page.getByTestId('fc-new').first()).toBeVisible();
  await page.getByTestId('fc-period').fill(later());
  await expect(page.getByText('Enter a month that is not after this one.')).toBeVisible();
  await expect(page.getByTestId('fc-new').first()).toBeVisible();
  // a missing forecast says so
  await page.goto('/finance/cost-forecasts?id=999999');
  await expect(page.getByTestId('fc-missing')).toBeVisible(); await expect(page.getByTestId('no-permission')).toHaveCount(0);
  // a manual estimate needs its amount and its justification; Not now gives the focus back
  await page.goto(`/finance/cost-forecasts?id=${w.forecast.id}`);
  await page.getByTestId('fc-line-open').first().click();
  await expect(page.getByTestId('fc-line-edit').getByRole('heading')).toBeFocused();
  await page.getByTestId('fc-line-method').selectOption('MANUAL');
  await page.getByTestId('fc-line-save').click();
  await expect(page.getByTestId('fc-line-errors')).toBeFocused();
  await expect(page.getByTestId('fc-line-errors')).toContainText('Justification');
  await page.getByTestId('fc-line-close').click();
  await expect(page.getByTestId('fc-line-open').first()).toBeFocused();
  // the header: an amount that is not one is said; someone else saves meanwhile: Reload is offered and the values typed stay
  await page.getByTestId('fc-pending').fill('two lakh');
  await page.getByTestId('fc-header-save').click();
  await expect(page.getByTestId('fc-header-errors')).toBeFocused();
  const now = await api(request, w.c, 'QS', userOf(w, 'QS'), 'get', `/fin/cost-forecasts/${w.forecast.id}`);
  await api(request, w.c, 'QS', userOf(w, 'QS'), 'patch', `/fin/cost-forecasts/${w.forecast.id}`, { commentary: 'Saved from another tab', version: now.version });
  // a pending variation needs its note: said at its field before it is sent
  await page.getByTestId('fc-pending').fill('200000');
  await page.getByTestId('fc-header-save').click();
  await expect(page.getByTestId('fc-header-errors')).toBeFocused();
  await expect(page.getByTestId('fc-pending-note')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('fc-pending-note').fill('VO-07 extra basement shoring');
  await page.getByTestId('fc-commentary').fill('Shuttering rates up 6 %');
  await page.getByTestId('fc-header-save').click();
  await expect(page.getByTestId('fc-reload')).toBeVisible();
  await expect(page.getByTestId('fc-pending')).toHaveValue('200000'); await expect(page.getByTestId('fc-commentary')).toHaveValue('Shuttering rates up 6 %');
  await page.getByTestId('fc-reload').click();
  await expect(page.getByTestId('fc-reload')).toHaveCount(0);
  await expect(page.getByTestId('fc-pending')).toHaveValue('200000');
  await page.getByTestId('fc-header-save').click();
  await expect(page.getByTestId('fc-note')).toBeVisible();
  await expect(page.getByTestId('fc-pending')).toHaveValue('200000');
  // deleting is asked on the page
  await page.getByTestId('fc-delete').click();
  await expect(page.getByTestId('fc-ask').getByRole('heading')).toBeFocused();
  await page.getByTestId('fc-ask-cancel').click();
  await expect(page.getByTestId('fc-delete')).toBeFocused();
  await expect(page.getByTestId('fc-forecast')).toHaveAttribute('data-status', 'DRAFT');
  if (info.project.name !== 'desktop') await noOverflow(page);
  await context.close();
  // the accounts manager reads forecasts only; the site engineer holds none
  const acc = await as(browser, info, w, 'ACCMGR', `/finance/cost-forecasts?period=${w.period}`);
  await expect(acc.page.getByTestId('fc-scope')).toContainText('You can read the forecasts');
  await expect(acc.page.getByTestId('fc-new')).toHaveCount(0);
  await acc.page.goto(`/finance/cost-forecasts?id=${w.forecast.id}`);
  await expect(acc.page.getByTestId('fc-forecast')).toBeVisible();
  await expect(acc.page.getByTestId('fc-line-open')).toHaveCount(0); await expect(acc.page.getByTestId('fc-header')).toHaveCount(0);
  await acc.context.close();
  const se = await as(browser, info, w, 'SE', '/finance/cost-forecasts');
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await se.context.close();
});
