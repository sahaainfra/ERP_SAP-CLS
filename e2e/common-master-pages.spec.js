import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';
import { api, company, everySize, open, people, watch } from './cls-page-helpers.js';

// Part 06.02 (briefs P145–P150): the common master pages.
// Development-header mode (port 3100). P145-P150, the common master pages served by CommonMasterPage.jsx (part 06.02): GST rates (a change proposed from a later date, waiting, approved, and the rate as of the day
// before and the day of the change), HSN/SAC codes (filter and search in the address, an export that matches the total), TDS/TCS sections (a viewer without the tax right), States with Districts (the second
// register's filter and open row in the address with Back), Currencies with Exchange rates (an empty register, a rate added and filtered by currency) and Banks (an invalid IFSC in the summary, one bank after a
// lost answer, a refresh that fails keeps the rows). Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const IST = (n = 0) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const lostAnswer = (page, url, method = 'POST') => page.route(url, async (route) => { if (route.request().method() !== method) { await route.fallback(); return; } await route.fetch(); await route.abort('connectionreset'); }, { times: 1 });
const act = async (request, c, roles, user, instanceId) => {
  const rows = await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned');
  const task = rows.rows.find((x) => x.instance.id === instanceId);
  expect(task, `${user} has the task`).toBeTruthy();
  await api(request, c, roles, user, 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'checked against the notification' });
};
async function setup(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase();
  const u = { acc: `${t}-acc`, acc2: `${t}-acc2`, cfo: `${t}-cfo`, proc: `${t}-proc`, emp: `${t}-emp` };
  people(c, [[u.acc, ['ACCMGR'], 'Anita Accounts'], [u.acc2, ['ACCMGR'], 'Arjun Accounts'], [u.cfo, ['CFO'], 'Chitra CFO'], [u.proc, ['PROCMGR'], 'Pramod Purchase'], [u.emp, ['EMP'], 'Esha Employee']]);
  return { c, u };
}
const csvLines = async (page, testId) => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testId).click()]);
  return (await readFile(await file.path(), 'utf8')).trim().split('\n');
};
const viaMenu = async (page, path) => {
  await page.goto(path);
  await menu(page);
  await expect(page.locator(`nav a[href="${path}"]`).first()).toBeAttached();
};

test('FR-01 P145 GST Rates: a change from a later date waits, is approved, and the rate is shown as of the day before and the day of the change', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const { c, u } = await setup(request, 'P145');
  const { page } = await open(browser, info, c, 'ACCMGR', u.acc, '/admin/master-data/common/gst-rates');
  const errors = watch(page);
  const root = page.getByTestId('cm-page-gst-rates');
  await expect(page.getByTestId('cm-row-gst-rates').first()).toBeVisible();
  const total = Number(await page.getByTestId('cm-total-gst-rates').textContent());
  await expect(page.getByTestId('cm-row-gst-rates')).toHaveCount(total);
  await expect(page.getByTestId('cm-inforce-gst-rates')).not.toBeEmpty();
  await expect(page.getByTestId('cm-summary-gst-rates')).toHaveText('None');
  expect(await csvLines(page, 'cm-csv-gst-rates')).toHaveLength(total + 1);
  await everySize(page, root, 'p145-after');

  // a proposal checked on the page: a date in the past and a short justification are refused, the values stay
  await page.getByTestId('cm-q-gst-rates').fill('GST28');
  await expect(page.getByTestId('cm-row-gst-rates')).toHaveCount(1);
  await page.getByTestId('cm-open-gst-rates').click();
  await page.getByTestId('cmr-change').click();
  const form = page.getByTestId('cm-form-gst-rates');
  await form.getByTestId('cmf-cessPct').fill('1');
  await form.getByTestId('cmf-from').fill('2020-01-01');
  await form.getByTestId('cmf-why').fill('short');
  await form.getByTestId('cmf-submit').click();
  const summary = form.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('past');
  await expect(summary).toContainText('10 characters');
  await expect(form.getByTestId('cmf-cessPct')).toHaveValue('1');
  await everySize(page, form, 'p145-after-form');
  await form.getByTestId('cmf-from').fill(IST(5));
  await form.getByTestId('cmf-why').fill('Compensation cess notified on the 28% slab');
  await form.getByTestId('cmf-submit').click();
  await expect(form.getByTestId('cmf-done')).toContainText('Sent for approval');
  await form.getByRole('button', { name: 'Close' }).click();

  // waiting for approval: the filter says so in the address and in the summary
  await page.getByTestId('cm-status-gst-rates').selectOption('pending');
  await expect(page).toHaveURL(/status=pending/);
  await expect(page.getByTestId('cm-summary-gst-rates')).toContainText('Waiting for approval');
  await expect(page.getByTestId('cm-inforce-gst-rates')).toHaveCount(0);
  await expect(page.getByTestId('cm-row-gst-rates')).toHaveCount(1);
  const req = (await api(request, c, 'ACCMGR', u.acc2, 'get', '/mdm/change-requests?view=review')).rows.find((r) => r.masterType === 'GST_RATE');
  await act(request, c, 'ACCMGR', u.acc2, req.instanceId);
  await act(request, c, 'CFO', u.cfo, req.instanceId);

  // the date boundary: the day before keeps 0% cess, the day of the change has 1%
  await page.goto(`/admin/master-data/common/gst-rates?q=GST28&asOf=${IST(4)}`);
  await expect(page.getByTestId('cm-row-gst-rates')).toHaveCount(1);
  await expect(page.getByTestId('cm-row-gst-rates')).toContainText(/0%01-Jul-2017 onwards/);
  await page.goto(`/admin/master-data/common/gst-rates?q=GST28&asOf=${IST(5)}`);
  await expect(page.getByTestId('cm-row-gst-rates')).toHaveCount(1);
  await expect(page.getByTestId('cm-row-gst-rates')).toContainText(/1%\d{2}-\w{3}-\d{4} onwards/);
  await expect(page.getByTestId('cm-inforce-gst-rates')).toContainText(IST(5).slice(8, 10));
  await viaMenu(page, '/admin/master-data/common/gst-rates');
  expect(errors).toEqual([]);
});

test('FR-02 P146 HSN/SAC Codes: kind and search in the address, an export that matches the total, an empty result, a row and its history with Back', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const { c, u } = await setup(request, 'P146');
  const { page } = await open(browser, info, c, 'ACCMGR', u.acc, '/admin/master-data/common/hsn-sac?filter=SAC');
  const errors = watch(page);
  const root = page.getByTestId('cm-page-hsn-sac');
  await expect(page.getByTestId('cm-filter-hsn-sac')).toHaveValue('SAC');
  await expect(page.getByTestId('cm-row-hsn-sac').first()).toBeVisible();
  const sac = Number(await page.getByTestId('cm-total-hsn-sac').textContent());
  const server = await api(request, c, 'ACCMGR', u.acc, 'get', '/mdm/common/hsn-sac?codeType=SAC&limit=1');
  expect(sac).toBe(server.total);
  await expect(page.getByTestId('cm-summary-hsn-sac')).toContainText(/SAC/);
  expect(await csvLines(page, 'cm-csv-hsn-sac')).toHaveLength(sac + 1);
  await everySize(page, root, 'p146-after');

  // nothing matches: the page says so and clears in one press
  await page.getByTestId('cm-q-hsn-sac').fill('no-such-code');
  await expect(page.getByText('Nothing matches these filters.')).toBeVisible();
  await expect(page).toHaveURL(/q=no-such-code/);
  await page.getByRole('button', { name: 'Clear filters' }).first().click();
  await expect(page.getByTestId('cm-filter-hsn-sac')).toHaveValue('');
  await page.getByTestId('cm-q-hsn-sac').fill('2523');
  await expect(page.getByTestId('cm-row-hsn-sac')).toHaveCount(1);
  await page.getByTestId('cm-open-hsn-sac').click();
  await expect(page.locator('#cmr-title')).toBeFocused();
  await expect(page).toHaveURL(/row=\d+/);
  await page.goBack();
  await expect(page.getByTestId('cm-panel')).toHaveCount(0);
  await expect(page.getByTestId('cm-q-hsn-sac')).toHaveValue('2523');
  await viaMenu(page, '/admin/master-data/common/hsn-sac');
  expect(errors).toEqual([]);
});

test('FR-03 P147 TDS/TCS Sections: kind in the address, totals, a viewer without the tax right sees no change and an employee is refused', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const { c, u } = await setup(request, 'P147');
  const acc = await open(browser, info, c, 'ACCMGR', u.acc, '/admin/master-data/common/tds-sections');
  await expect(acc.page.getByTestId('cm-new-tds-sections')).toBeVisible();
  const { page } = await open(browser, info, c, 'PROCMGR', u.proc, '/admin/master-data/common/tds-sections?filter=TDS');
  const errors = watch(page);
  await expect(page.getByTestId('cm-filter-tds-sections')).toHaveValue('TDS');
  await expect(page.getByTestId('cm-row-tds-sections').first()).toBeVisible();
  const server = await api(request, c, 'PROCMGR', u.proc, 'get', '/mdm/common/tds-sections?taxKind=TDS&limit=1');
  await expect(page.getByTestId('cm-total-tds-sections')).toHaveText(String(server.total));
  await expect(page.getByTestId('cm-new-tds-sections')).toHaveCount(0);
  await page.getByTestId('cm-open-tds-sections').first().click();
  await expect(page.getByTestId('cmr-readonly')).toBeVisible();
  await expect(page.getByTestId('cmr-change')).toHaveCount(0);
  await everySize(page, page.getByTestId('cm-page-tds-sections'), 'p147-after');
  const emp = await open(browser, info, c, 'EMP', u.emp, '/admin/master-data/common/tds-sections');
  await expect(emp.page.getByRole('heading', { name: /You do not have access/ })).toBeVisible();
  await expect(emp.page.getByTestId('cm-row-tds-sections')).toHaveCount(0);
  await viaMenu(page, '/admin/master-data/common/tds-sections');
  expect(errors).toEqual([]);
});

test('FR-04 P148 States & Places of Supply: the districts register keeps its own state filter and open row in the address; Back closes the row', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const { c, u } = await setup(request, 'P148');
  await api(request, c, 'ACCMGR', u.acc, 'post', '/mdm/common/districts', { data: { stateCode: 'MH', code: 'PUNE', name: 'Pune' } });
  await api(request, c, 'ACCMGR', u.acc, 'post', '/mdm/common/districts', { data: { stateCode: 'KA', code: 'MYSURU', name: 'Mysuru' } });
  const { page } = await open(browser, info, c, 'ACCMGR', u.acc, '/admin/master-data/common/states?q=Maharashtra');
  const errors = watch(page);
  await expect(page.getByTestId('cm-row-states')).toHaveCount(1);
  await expect(page.getByTestId('cm-row-states')).toContainText('27');
  // the districts register: a state chosen from the list, its own keys in the address next to the states' search
  await page.getByTestId('cm-filter-districts').selectOption('MH');
  await expect(page).toHaveURL(/districts\.filter=MH/);
  await expect(page).toHaveURL(/[?&]q=Maharashtra/);
  const server = await api(request, c, 'ACCMGR', u.acc, 'get', '/mdm/common/districts?stateCode=MH&limit=1');
  await expect(page.getByTestId('cm-total-districts')).toHaveText(String(server.total));
  await page.reload();
  await expect(page.getByTestId('cm-filter-districts')).toHaveValue('MH');
  await expect(page.getByTestId('cm-q-states')).toHaveValue('Maharashtra');
  expect(server.total).toBe(1);
  await expect(page.getByTestId('cm-row-districts')).toHaveCount(1);
  await expect(page.getByTestId('cm-row-districts')).toContainText('Pune');
  await page.getByTestId('cm-open-districts').click();
  await expect(page).toHaveURL(/districts\.row=\d+/);
  await expect(page.getByTestId('cmr-name')).toHaveText('Pune');
  await page.goBack();
  await expect(page.getByTestId('cm-panel')).toHaveCount(0);
  await expect(page.getByTestId('cm-filter-districts')).toHaveValue('MH');
  await everySize(page, page.getByTestId('cm-page-states'), 'p148-after');
  await viaMenu(page, '/admin/master-data/common/states');
  expect(errors).toEqual([]);
});

test('FR-05 P149 Currencies & Exchange Rates: an empty register, a rate added in rupees, filtered by currency in the address and exported', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const { c, u } = await setup(request, 'P149');
  const { page } = await open(browser, info, c, 'ACCMGR', u.acc, '/admin/master-data/common/currencies');
  const errors = watch(page);
  await expect(page.getByTestId('cm-row-currencies').first()).toBeVisible();
  await expect(page.getByTestId('cm-total-exchange-rates')).toHaveText('0');
  await expect(page.getByTestId('cm-csv-exchange-rates')).toBeDisabled();
  await page.getByTestId('cm-new-exchange-rates').click();
  const form = page.getByTestId('cm-form-exchange-rates');
  await form.getByTestId('cmf-submit').click();
  await expect(form.getByTestId('error-summary')).toContainText('Currency');
  await form.getByTestId('cmf-currencyCode').selectOption('USD');
  await form.getByTestId('cmf-rateDate').fill(IST(0));
  await form.getByTestId('cmf-rateToInr').fill('83.25');
  await form.getByTestId('cmf-submit').click();
  await expect(form.getByTestId('cmf-done')).toHaveText('Saved.');
  await form.getByRole('button', { name: 'Close' }).click();
  await page.getByTestId('cm-filter-exchange-rates').selectOption('USD');
  await expect(page).toHaveURL(/exchange-rates\.filter=USD/);
  await expect(page.getByTestId('cm-row-exchange-rates')).toHaveCount(1);
  await expect(page.getByTestId('cm-row-exchange-rates')).toContainText('83.25');
  await expect(page.getByTestId('cm-summary-exchange-rates')).toContainText('USD');
  const lines = await csvLines(page, 'cm-csv-exchange-rates');
  expect(lines).toHaveLength(2);
  expect(lines[1]).toContain('83.25');
  await page.getByTestId('cm-filter-exchange-rates').selectOption('EUR');
  await expect(page.getByTestId('cm-total-exchange-rates')).toHaveText('0');
  await everySize(page, page.getByTestId('cm-page-currencies'), 'p149-after');
  await viaMenu(page, '/admin/master-data/common/currencies');
  expect(errors).toEqual([]);
});

test('FR-06 P150 Banks & IFSC: an invalid IFSC in the summary with the values kept, one bank after a lost answer, a failed refresh keeps the rows', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const { c, u } = await setup(request, 'P150');
  const { page } = await open(browser, info, c, 'ACCMGR', u.acc, '/admin/master-data/common/banks');
  const errors = watch(page);
  await expect(page.getByTestId('cm-total-banks')).toHaveText('0');
  await page.getByTestId('cm-new-banks').click();
  const form = page.getByTestId('cm-form-banks');
  await form.getByTestId('cmf-submit').click();
  const summary = form.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('IFSC');
  await form.getByTestId('cmf-ifsc').fill('HDFC001234');
  await form.getByTestId('cmf-bankName').fill('HDFC Bank');
  await form.getByTestId('cmf-branch').fill('Baner');
  await form.getByTestId('cmf-submit').click();
  await expect(summary).toContainText(/not a valid IFSC/);
  await expect(form.getByTestId('cmf-branch')).toHaveValue('Baner');
  await everySize(page, form, 'p150-after-form');
  await form.getByTestId('cmf-ifsc').fill('HDFC0001234');
  await lostAnswer(page, '**/api/v1/mdm/common/banks');
  await form.getByTestId('cmf-submit').click();
  await expect(summary).toContainText('No answer arrived');
  await form.getByTestId('cmf-submit').click();
  await expect(form.getByTestId('cmf-done')).toHaveText('Saved.');
  await form.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('cm-total-banks')).toHaveText('1');
  expect((await api(request, c, 'ACCMGR', u.acc, 'get', '/mdm/common/banks?q=HDFC0001234&status=all')).total).toBe(1);

  // a refresh that fails: the row stays, the page says when it was fetched and offers to try again
  await page.route('**/api/v1/mdm/common/banks?*', (route) => route.abort('connectionreset'));
  await page.getByTestId('cm-q-banks').fill('Baner');
  // the client tries a failed read again a few times before it gives up
  await expect(page.getByTestId('cm-retry-banks')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('cm-row-banks')).toHaveCount(1);
  await expect(page.getByTestId('cm-status-line-banks')).toContainText('Could not refresh');
  await page.unroute('**/api/v1/mdm/common/banks?*');
  await page.getByTestId('cm-retry-banks').click();
  await expect(page.getByTestId('cm-retry-banks')).toHaveCount(0);
  await expect(page.getByTestId('cm-row-banks')).toHaveCount(1);
  await everySize(page, page.getByTestId('cm-page-banks'), 'p150-after');
  await viaMenu(page, '/admin/master-data/common/banks');
  expect(errors).toEqual([]);
});
