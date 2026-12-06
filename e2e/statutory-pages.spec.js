import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';
import { api, company, everySize, open, people, watch } from './cls-page-helpers.js';

// Development-header mode (port 3100; ff.mdm.p16608 is on in test). P151 Payment & Delivery Terms, P152 Lookup Lists, P154 TDS Forms and P155 Statutory Calendar (the shared CommonMasterPage.jsx, part 06.02 and
// 166.8) and P153 Statutory Changes (StatutoryPage.jsx, part 166.8): terms checked on the page (numbers and milestones) and kept, an export that matches the total; the lookup values filtered by list in the address,
// read-only for the accounts manager; the question "on a date" in the address, checked, the answer for the date before and of the GST change, a failed question that keeps the last answer; the forms in force the day
// before and the day of the Income-tax Act; a calendar change proposed from a later date and waiting. Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const IST = (n = 0) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
async function setup(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase();
  const u = { acc: `${t}-acc`, proc: `${t}-proc`, sys: `${t}-sys`, emp: `${t}-emp` };
  people(c, [[u.acc, ['ACCMGR'], 'Anita Accounts'], [u.proc, ['PROCMGR'], 'Pramod Purchase'], [u.sys, ['SYSADM'], 'Sam Admin'], [u.emp, ['EMP'], 'Esha Employee']]);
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

test('FR-01 P151 Payment & Delivery Terms: kind in the address, totals and export, a term checked on the page with its values kept, a viewer without the finance right', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const { c, u } = await setup(request, 'P151');
  const { page } = await open(browser, info, c, 'ACCMGR', u.acc, '/admin/master-data/common/payment-terms?filter=PAYMENT');
  const errors = watch(page);
  await expect(page.getByTestId('cm-filter-payment-terms')).toHaveValue('PAYMENT');
  await expect(page.getByTestId('cm-row-payment-terms').first()).toBeVisible();
  const server = await api(request, c, 'ACCMGR', u.acc, 'get', '/mdm/common/payment-terms?termKind=PAYMENT&limit=1');
  await expect(page.getByTestId('cm-total-payment-terms')).toHaveText(String(server.total));
  await expect(page.getByTestId('cm-summary-payment-terms')).toContainText('Payment term');
  expect(await csvLines(page, 'cm-csv-payment-terms')).toHaveLength(server.total + 1);
  await everySize(page, page.getByTestId('cm-page-payment-terms'), 'p151-after');

  // a new term: words in a number and milestones that are not a list are refused on the page; the values stay
  const code = `N45-${Date.now().toString(36).toUpperCase().slice(-5)}`;
  await page.getByTestId('cm-new-payment-terms').click();
  const form = page.getByTestId('cm-form-payment-terms');
  await form.getByTestId('cmf-code').fill(code);
  await form.getByTestId('cmf-termKind').selectOption('PAYMENT');
  await form.getByTestId('cmf-description').fill('45 days after the bill');
  await form.getByTestId('cmf-creditDays').fill('forty-five');
  await form.getByTestId('cmf-milestones').fill('on delivery');
  await form.getByTestId('cmf-submit').click();
  const summary = form.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Credit days must be a number');
  await expect(summary).toContainText('Milestones');
  await expect(form.getByTestId('cmf-description')).toHaveValue('45 days after the bill');
  await everySize(page, form, 'p151-after-form');
  await form.getByTestId('cmf-creditDays').fill('45');
  await form.getByTestId('cmf-milestones').fill('[{"label":"On the bill","pct":100,"days":45}]');
  await form.getByTestId('cmf-submit').click();
  await expect(form.getByTestId('cmf-done')).toHaveText('Saved.');
  await form.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('cm-total-payment-terms')).toHaveText(String(server.total + 1));

  // the purchase manager reads the terms and has nothing to change
  const p = await open(browser, info, c, 'PROCMGR', u.proc, `/admin/master-data/common/payment-terms?q=${code}`);
  await expect(p.page.getByTestId('cm-row-payment-terms')).toHaveCount(1);
  await expect(p.page.getByTestId('cm-new-payment-terms')).toHaveCount(0);
  await p.page.getByTestId('cm-open-payment-terms').click();
  await expect(p.page.getByTestId('cmr-readonly')).toBeVisible();
  await viaMenu(page, '/admin/master-data/common/payment-terms');
  expect(errors).toEqual([]);
});

test('FR-02 P152 Lookup Lists: the values filtered by list in the address, totals that match, read-only for the accounts manager, the list manager for the administrator', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const { c, u } = await setup(request, 'P152');
  const { page } = await open(browser, info, c, 'ACCMGR', u.acc, '/admin/master-data/common/lookups?lookups.filter=WEATHER');
  const errors = watch(page);
  await expect(page.getByTestId('cm-filter-lookups')).toHaveValue('WEATHER');
  const lists = await api(request, c, 'ACCMGR', u.acc, 'get', '/mdm/common/lookup-lists?limit=1');
  const weather = await api(request, c, 'ACCMGR', u.acc, 'get', '/mdm/common/lookups?listCode=WEATHER&limit=1');
  await expect(page.getByTestId('cm-total-lookup-lists')).toHaveText(String(lists.total));
  await expect(page.getByTestId('cm-total-lookups')).toHaveText(String(weather.total));
  await expect(page.getByTestId('cm-row-lookups')).toHaveCount(weather.total);
  await expect(page.getByTestId('cm-new-lookups')).toHaveCount(0);
  await page.getByTestId('cm-open-lookups').first().click();
  await expect(page).toHaveURL(/lookups\.row=\d+/);
  await expect(page.getByTestId('cmr-readonly')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('cm-panel')).toHaveCount(0);
  await expect(page.getByTestId('cm-filter-lookups')).toHaveValue('WEATHER');
  expect(await csvLines(page, 'cm-csv-lookups')).toHaveLength(weather.total + 1);
  await everySize(page, page.getByTestId('cm-page-lookups'), 'p152-after');
  // the system administrator keeps the lists: the page points to the list manager
  const s = await open(browser, info, c, 'SYSADM', u.sys, '/admin/master-data/common/lookups');
  await expect(s.page.getByRole('link', { name: 'Open the Lookup List Manager' })).toBeVisible();
  await expect(s.page.getByTestId('cm-new-lookups')).toBeVisible();
  const emp = await open(browser, info, c, 'EMP', u.emp, '/admin/master-data/common/lookups');
  await expect(emp.page.getByRole('heading', { name: /You do not have access/ })).toBeVisible();
  await viaMenu(page, '/admin/master-data/common/lookups');
  expect(errors).toEqual([]);
});

test('FR-03 P153 Statutory Changes: the question in the address, checked with an error summary, the GST change on its boundary, changed entries said, a failed question keeps the answer', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const { c, u } = await setup(request, 'P153');
  const { page } = await open(browser, info, c, 'ACCMGR', u.acc, '/admin/master-data/statutory?date=2025-09-21&hsn=2523&nature=CONTRACTOR&payee=PARTNERSHIP');
  const errors = watch(page);
  const look = page.getByTestId('st-lookup');
  await expect(look.getByTestId('st-gst')).toContainText('28%');
  await expect(look.getByTestId('st-asked')).toContainText('21-Sep-2025');
  await expect(page.getByTestId('st-cal-total')).not.toBeEmpty();
  await expect(page.getByTestId('st-report-count')).toBeVisible();
  await everySize(page, page.getByTestId('statutory'), 'p153-after');

  // the entries change: the answer still says its date until Show is pressed; then the address follows
  await look.getByTestId('st-date').fill('2025-09-22');
  await expect(look.getByTestId('st-changed')).toContainText('21-Sep-2025');
  await look.getByTestId('st-go').click();
  await expect(look.getByTestId('st-gst')).toContainText('18%');
  await expect(look.getByTestId('st-changed')).toHaveCount(0);
  await expect(page).toHaveURL(/date=2025-09-22/);
  await page.reload();
  await expect(look.getByTestId('st-date')).toHaveValue('2025-09-22');
  await expect(look.getByTestId('st-gst')).toContainText('18%');

  // a code that is too short and no date: the summary is focused, links to the field, the entries stay
  await look.getByTestId('st-hsn').fill('25');
  await look.getByTestId('st-date').fill('');
  await look.getByTestId('st-go').click();
  const summary = look.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('4 to 8 digits');
  await expect(summary).toContainText('date of the document');
  await summary.getByRole('link').filter({ hasText: 'HSN' }).click();
  await expect(look.locator('#f-hsn')).toBeFocused();
  await expect(look.getByTestId('st-hsn')).toHaveValue('25');
  await everySize(page, look, 'p153-after-errors');

  // the TDS of a contractor under the 2025 Act from 01-04-2026, for an individual payee
  await look.getByTestId('st-hsn').fill('2523');
  await look.getByTestId('st-date').fill('2026-04-01');
  await look.getByTestId('st-payee').selectOption('INDIVIDUAL');
  await look.getByTestId('st-go').click();
  await expect(look.getByTestId('st-tds')).toContainText('Form 131');
  await expect(page).toHaveURL(/payee=INDIVIDUAL/);

  // a question that fails: the last answer stays, said to be for its date, and Try again asks again
  await page.route('**/api/v1/mdm/statutory/lookup?*', (route) => route.abort('connectionreset'));
  await look.getByTestId('st-date').fill('2025-09-21');
  await look.getByTestId('st-go').click();
  await expect(look.getByTestId('st-stale')).toBeVisible({ timeout: 30_000 });
  await expect(look.getByTestId('st-stale')).toContainText('01-Apr-2026');
  await expect(look.getByTestId('st-tds')).toContainText('Form 131');
  await page.unroute('**/api/v1/mdm/statutory/lookup?*');
  await look.getByTestId('st-retry').click();
  await expect(look.getByTestId('st-gst')).toContainText('28%');
  await expect(look.getByTestId('st-stale')).toHaveCount(0);
  await look.getByTestId('st-reset').click();
  await expect(look.getByTestId('st-date')).toHaveValue(IST(0));

  const emp = await open(browser, info, c, 'EMP', u.emp, '/admin/master-data/statutory');
  await expect(emp.page.getByRole('heading', { name: /You do not have access/ })).toBeVisible();
  await viaMenu(page, '/admin/master-data/statutory');
  expect(errors).toEqual([]);
});

test('FR-04 P154 TDS Forms: the forms in force the day before and the day of the Income-tax Act, 2025 match the server, purpose in the address, a viewer without the tax right', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const { c, u } = await setup(request, 'P154');
  const { page } = await open(browser, info, c, 'PROCMGR', u.proc, '/admin/master-data/common/tds-forms?asOf=2026-03-31');
  const errors = watch(page);
  for (const date of ['2026-03-31', '2026-04-01']) {
    if (date !== '2026-03-31') await page.getByTestId('cm-asof-tds-forms').fill(date);
    const server = await api(request, c, 'PROCMGR', u.proc, 'get', `/mdm/common/tds-forms?asOf=${date}&limit=50`);
    await expect(page.getByTestId('cm-total-tds-forms')).toHaveText(String(server.total));
    await expect(page.getByTestId('cm-inforce-tds-forms')).toContainText(date === '2026-03-31' ? '31-Mar-2026' : '01-Apr-2026');
    await expect(page.getByTestId('cm-row-tds-forms')).toHaveCount(server.rows.length);
    for (const [i, r] of server.rows.entries()) await expect(page.getByTestId('cm-row-tds-forms').nth(i)).toContainText(r.formCode);
  }
  await expect(page).toHaveURL(/asOf=2026-04-01/);
  const purpose = (await api(request, c, 'PROCMGR', u.proc, 'get', '/mdm/common/tds-forms?asOf=2026-04-01&limit=1')).rows[0].purpose;
  await page.getByTestId('cm-filter-tds-forms').selectOption(purpose);
  await expect(page).toHaveURL(new RegExp(`filter=${purpose}`));
  const forPurpose = await api(request, c, 'PROCMGR', u.proc, 'get', `/mdm/common/tds-forms?asOf=2026-04-01&purpose=${purpose}&limit=50`);
  await expect(page.getByTestId('cm-total-tds-forms')).toHaveText(String(forPurpose.total));
  await expect(page.getByTestId('cm-row-tds-forms')).toHaveCount(forPurpose.rows.length);
  expect(forPurpose.rows.every((r) => r.purpose === purpose)).toBe(true);
  await expect(page.getByTestId('cm-new-tds-forms')).toHaveCount(0);
  await everySize(page, page.getByTestId('cm-page-tds-forms'), 'p154-after');
  await viaMenu(page, '/admin/master-data/common/tds-forms');
  expect(errors).toEqual([]);
});

test('FR-05 P155 Statutory Calendar: period in the address, totals and export, a change proposed from a later date waits and is not yet in force', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const { c, u } = await setup(request, 'P155');
  const { page } = await open(browser, info, c, 'ACCMGR', u.acc, '/admin/master-data/common/statutory-calendar?filter=QUARTER');
  const errors = watch(page);
  await expect(page.getByTestId('cm-filter-statutory-calendar')).toHaveValue('QUARTER');
  const server = await api(request, c, 'ACCMGR', u.acc, 'get', '/mdm/common/statutory-calendar?periodKind=QUARTER&limit=1');
  await expect(page.getByTestId('cm-total-statutory-calendar')).toHaveText(String(server.total));
  expect(await csvLines(page, 'cm-csv-statutory-calendar')).toHaveLength(server.total + 1);
  await expect(page.getByText(/keeps the value \(rate, section, form or due date\)/)).toBeVisible();
  await everySize(page, page.getByTestId('cm-page-statutory-calendar'), 'p155-after');

  // GSTR-3B moved to the 22nd from a date five days ahead: refused without a justification, then waiting for approval
  await page.goto('/admin/master-data/common/statutory-calendar?q=GSTR3B');
  await expect(page.getByTestId('cm-row-statutory-calendar')).toHaveCount(1);
  await page.getByTestId('cm-open-statutory-calendar').click();
  await page.getByTestId('cmr-change').click();
  const form = page.getByTestId('cm-form-statutory-calendar');
  await form.getByTestId('cmf-dueDay').fill('22');
  await form.getByTestId('cmf-submit').click();
  await expect(form.getByTestId('error-summary')).toContainText('10 characters');
  await expect(form.getByTestId('cmf-dueDay')).toHaveValue('22');
  await form.getByTestId('cmf-from').fill(IST(5));
  await form.getByTestId('cmf-why').fill('CBIC extended the GSTR-3B due date to the 22nd');
  await form.getByTestId('cmf-submit').click();
  await expect(form.getByTestId('cmf-done')).toContainText('Sent for approval');
  await form.getByRole('button', { name: 'Close' }).click();
  await page.getByTestId('cm-status-statutory-calendar').selectOption('pending');
  await expect(page.getByTestId('cm-row-statutory-calendar')).toHaveCount(1);
  await expect(page.getByTestId('cm-summary-statutory-calendar')).toContainText('Waiting for approval');
  await page.getByTestId('cm-status-statutory-calendar').selectOption('current');
  await expect(page.getByTestId('cm-row-statutory-calendar')).toContainText('20');
  await viaMenu(page, '/admin/master-data/common/statutory-calendar');
  expect(errors).toEqual([]);
});
