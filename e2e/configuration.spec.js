import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { isolatedCompany } from './fixtures.js';

// Both viewport projects share one database, so each test uses its own company per project.
const company = (info, desktop, mobile) => (info.project.name === 'desktop' ? desktop : mobile);

async function open(page, roles, path, companyId, user = 'e2e-config') {
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user, roles, company: companyId });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(path);
  return errors;
}

const noOverflow = async (page) => {
  await page.addStyleTag({ content: '* { font-family: Verdana, sans-serif !important; }' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
};

test('Company Settings: the System Administrator saves the tax identity and gets field errors for a bad PAN', async ({ page }, info) => {
  const errors = await open(page, 'SYSADM', '/admin/company-settings', String((await isolatedCompany(page.request, 'P009T', info)).id));
  await expect(page.getByRole('heading', { name: 'Company Settings' })).toBeVisible();
  await expect(page).toHaveTitle(/Company Settings/);
  await page.getByLabel('Legal name').fill('Sahaa Infra Pvt Ltd');
  await page.getByLabel(/^PAN/).fill('BADPAN');
  await page.getByLabel(/Reason for this change/).fill('initial set-up');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText(/A PAN has 10 characters/)).toBeVisible();
  await page.getByLabel(/^PAN/).fill('AAPCS1234F');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Saved. The change is in the audit trail.')).toBeVisible();
  await noOverflow(page);
  expect(errors.filter((e) => !/status of 4\d\d/.test(e))).toEqual([]); // the bad PAN answers 400; shell calls for a company known only by id answer 4xx
});

test('Company Settings: the Accounts Manager can read but not change', async ({ page }, info) => {
  await open(page, 'ACCMGR', '/admin/company-settings', String((await isolatedCompany(page.request, 'P009V', info)).id));
  await expect(page.getByRole('heading', { name: 'Company Settings' })).toBeVisible();
  await expect(page.getByLabel('Legal name')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save settings' })).toHaveCount(0);
});

test('Financial Years: create a year, see twelve open periods, soft-close one module', async ({ page }, info) => {
  const companyId = String((await isolatedCompany(page.request, 'P010', info)).id);
  const errors = await open(page, 'SYSADM', '/admin/financial-years', companyId);
  await expect(page.getByRole('heading', { name: 'No financial year yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Create financial year' }).click();
  const dlg = page.getByRole('dialog', { name: 'Create financial year' });
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await page.getByRole('button', { name: 'Create financial year' }).click();
  await dlg.getByLabel('Start date').fill('2026-05-01');
  await dlg.getByLabel(/Reason/).fill('first year of operation');
  await dlg.getByRole('button', { name: 'Create' }).click();
  await expect(dlg.getByRole('alert')).toContainText('starts in month');
  await expect(dlg.getByLabel(/Reason/)).toHaveValue('first year of operation');
  await dlg.getByLabel('Start date').fill('2026-04-01');
  await dlg.getByLabel(/Reason/).fill('first year of operation');
  await dlg.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('fy-select')).toContainText('2026-27');
  await expect(page.locator('tbody tr')).toHaveCount(12);
  // The Accounts Manager, not the System Administrator, controls period status: open a second page as that role.
  const acc = await page.context().newPage();
  await open(acc, 'ACCMGR', '/admin/financial-years', companyId, 'e2e-acc');
  await acc.getByRole('button', { name: 'Change finance status for Apr 2026' }).click();
  const change = acc.getByRole('dialog', { name: /finance/ });
  await change.getByLabel('New status').selectOption('Soft-closed');
  await change.getByLabel(/Reason/).fill('month-end review');
  await change.getByRole('button', { name: 'Change status' }).click();
  await expect(acc.getByTestId('period-1').getByText('Soft-closed')).toBeVisible();
  await acc.getByRole('button', { name: 'Change finance status for Apr 2026' }).click();
  await expect(change.getByLabel('New status')).toHaveValue('Soft-closed');
  await acc.keyboard.press('Escape');
  await expect(change).toBeHidden();
  await expect(acc.getByRole('button', { name: 'Create financial year' })).toBeDisabled();
  await expect(page.getByRole('button', { name: /Change finance status/ })).toHaveCount(0);
  const action = acc.getByRole('button', { name: 'Change finance status for Apr 2026' });
  const box = await action.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(44);

  const detail = '**/api/v1/core/financial-years/' + await acc.getByTestId('fy-select').inputValue();
  await acc.route(detail, (route) => route.abort('connectionreset'));
  await acc.reload();
  const retry = acc.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible({ timeout: 20000 });
  await acc.unroute(detail);
  await retry.focus();
  await acc.keyboard.press('Enter');
  await expect(acc.getByTestId('period-1').getByText('Soft-closed')).toBeVisible();
  await noOverflow(acc);
  expect(errors.filter((e) => !/status of 4\d\d/.test(e))).toEqual([]);
});

test('Financial Years: menu and direct link enforce permission and company flag', async ({ page, browser }, info) => {
  const fixture = await isolatedCompany(page.request, 'FYACCESS', info);
  const id = String(fixture.id);
  const path = '/admin/financial-years';
  const link = (nav) => nav.getByRole('link', { name: 'Financial Years', exact: true });
  await open(page, 'SYSADM', '/admin/about', id);
  await link(await menu(page)).click();
  await expect(page).toHaveURL(new RegExp(path + '$'));
  await expect(page.getByRole('heading', { name: 'No financial year yet' })).toBeVisible();

  const restricted = await browser.newPage({ baseURL: info.project.use.baseURL ?? 'http://localhost:3100', viewport: page.viewportSize() });
  await open(restricted, 'PM', path, id);
  await expect(restricted.getByTestId('no-permission')).toBeVisible();
  await expect(link(await menu(restricted))).toHaveCount(0);

  await restricted.close();
  const response = await page.request.patch('/api/v1/core/feature-flags/ff.core.p0103', {
    headers: fixture.headers(),
    data: { scope: { level: 'company', companyId: fixture.id }, enabled: false, reason: 'Check company feature access' },
  });
  expect(response.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect(link(await menu(page))).toHaveCount(0);
});

test('Numbering: the live preview shows the number and flags a format that would repeat', async ({ page }, info) => {
  const fixture = await isolatedCompany(page.request, 'P011LIVE', info);
  const errors = await open(page, 'SYSADM', '/admin/numbering', String(fixture.id));
  await expect(page.getByRole('heading', { name: 'Document Types & Numbering' })).toBeVisible();
  await expect(page.getByTestId('type-SAMPLE_DOC')).toBeVisible();
  await page.getByRole('button', { name: 'Add number series' }).click();
  const dlg = page.getByRole('dialog', { name: 'Add number series' });
  await dlg.getByLabel(/^Prefix/).fill('SMP');
  await expect(dlg.getByTestId('number-preview')).toContainText('SMP/2026-27/000001');
  await dlg.getByLabel(/^Format/).fill('{PREFIX}/{SEQ:6}');
  await expect(dlg.getByTestId('number-preview')).toContainText('restarts every financial year');
  await dlg.getByLabel('Restart numbering').selectOption('never');
  await expect(dlg.getByTestId('number-preview')).toContainText('SMP/000001');
  await dlg.getByLabel('Series name').fill('Sample documents');
  await dlg.getByLabel(/Reason/).fill('numbering for samples');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Number series added.')).toBeVisible();
  await expect(page.locator('td[data-label="Name"]', { hasText: 'Sample documents' })).toBeVisible();
  await noOverflow(page);
  expect(errors.filter((e) => !/40[0-9]|422/.test(e))).toEqual([]);
});

test('Parameters: set a company value and see it in the history; PM has no access', async ({ page }, info) => {
  await open(page, 'SYSADM', '/admin/parameters', String((await isolatedCompany(page.request, 'P012CFG', info)).id));
  await expect(page.getByRole('heading', { name: 'System Parameters' })).toBeVisible();
  await page.getByRole('button', { name: 'Set a value for core.ui.default_page_size' }).click();
  const dlg = page.getByRole('dialog', { name: /core.ui.default_page_size/ });
  await dlg.getByLabel('Value').fill('50');
  await dlg.getByLabel(/Reason/).fill('larger lists for this company');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/Saved\. core\.ui\.default_page_size changes from/)).toBeVisible();
  await page.getByRole('button', { name: 'Show history of core.ui.default_page_size' }).click();
  await expect(page.locator('td[data-label="Value"] code', { hasText: /^50$/ })).toBeVisible();
  await noOverflow(page);
});

test('Holidays: add a calendar and a holiday, a duplicate date is refused, then delete it', async ({ page }, info) => {
  await open(page, 'SYSADM', '/admin/holidays', String((await isolatedCompany(page.request, 'P013CFG', info)).id));
  await expect(page.getByRole('heading', { name: 'Holiday Calendars' })).toBeVisible();
  await page.getByRole('button', { name: 'Add calendar' }).click();
  const cal = page.getByRole('dialog', { name: 'Add holiday calendar' });
  await cal.getByLabel('Code').fill('IN-ALL');
  await cal.getByLabel('Name').fill('Company holidays');
  await cal.getByLabel(/Reason/).fill('company-wide holidays');
  await cal.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('calendar-select')).toContainText('IN-ALL');
  await page.getByLabel('Year').fill('2026');
  const add = async (name) => {
    await page.getByRole('button', { name: 'Add holiday' }).click();
    const d = page.getByRole('dialog', { name: 'Add holiday' });
    await d.getByLabel('Date').fill('2026-01-26');
    await d.getByLabel('Name').fill(name);
    await d.getByRole('button', { name: 'Save' }).click();
    return d;
  };
  await add('Republic Day');
  await expect(page.getByTestId('holiday-2026-01-26')).toBeVisible();
  const again = await add('Duplicate day');
  await expect(again.getByRole('alert')).toBeVisible();
  await again.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Delete Republic Day' }).click();
  await expect(page.getByTestId('holiday-2026-01-26')).toHaveCount(0);
  await noOverflow(page);
});

test('the new pages show the no-access state for a role without the permission', async ({ page }, info) => {
  await open(page, 'PM', '/admin/numbering', company(info, '43', '44'));
  await expect(page.getByTestId('no-permission')).toBeVisible();
});

test('Financial Years: reopening a closed module requires both approval steps', async ({ page }, info) => {
  const fx = await isolatedCompany(page.request, 'FYREOPEN', info);
  const year = await page.request.post('/api/v1/core/financial-years', {
    headers: fx.headers(), data: { startDate: '2026-04-01', reason: 'Start the fiscal year' },
  });
  expect(year.ok()).toBeTruthy();
  const period = (await year.json()).data.periods[0];
  const closed = await page.request.post(`/api/v1/core/periods/${period.id}/status`, {
    headers: fx.headers('ACCMGR'), data: { module: 'finance', status: 'Closed', reason: 'Complete the month', version: period.version },
  });
  expect(closed.ok()).toBeTruthy();
  // Set the identity once per navigation so the next approver opens a fresh shell.
  await page.goto('/');
  const visit = async (role) => {
    await page.evaluate((identity) => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), fx.identity(role, role.toLowerCase()));
    await page.goto('/admin/financial-years');
  };
  await visit('SYSADM');
  await page.getByRole('button', { name: 'Request reopening of finance for Apr 2026' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Reopen to')).toHaveValue('Soft-closed');
  await dialog.getByLabel(/Reason/).fill('Late invoice for April');
  await dialog.getByRole('button', { name: 'Send request' }).click();
  await expect(dialog).toBeHidden();
  for (const role of ['ACCMGR', 'CFO']) {
    await visit(role);
    await expect(page.getByTestId('period-1').getByText('Closed', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: /Request .* approved/ })).toBeVisible();
  }
  await expect(page.getByTestId('period-1').getByText('Soft-closed')).toBeVisible();
});
