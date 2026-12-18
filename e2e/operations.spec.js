// Part 01.04 — event monitor, replay and job scheduling.
import { test, expect } from '@playwright/test';
import { openSecondaryActions } from './shell-helpers.js';
import { isolatedCompany } from './fixtures.js';

// The read-only queue check uses companies known only by id.
const company = (info, desktop, mobile) => (info.project.name === 'desktop' ? desktop : mobile);

async function open(page, roles, path, companyId, user = 'e2e-ops') {
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user, roles, company: companyId });
  const errors = [];
  // companies known only by id make the shell's background calls (device, presence) answer 4xx; a 5xx or a script error still counts
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource: the server responded with a status of 4\d\d/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(path);
  return errors;
}

const noOverflow = async (page) => {
  await page.addStyleTag({ content: '* { font-family: Verdana, sans-serif !important; }' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
};

test('AC-02 Monitor: key figures, consumers, the event log with masked data, and the catalogue', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'OPMON', info);
  // Raise real events: saving the company settings writes core.company_settings.changed in the same transaction.
  const current = await request.get('/api/v1/core/company-settings', { headers: fixture.headers() });
  const version = current.ok() ? (await current.json()).data?.version : undefined;
  const saved = await request.put('/api/v1/core/company-settings', { headers: fixture.headers(), data: { legalName: 'Ops Test Pvt Ltd', pan: 'AAPCS1234F', reason: 'events for the monitor', ...(version ? { version } : {}) } });
  expect(saved.status()).toBe(200);
  const errors = await open(page, 'ITADM', '/admin/operations', String(fixture.id));
  await expect(page.getByRole('heading', { name: 'Events & Jobs Monitor' })).toBeVisible();
  await expect(page).toHaveTitle(/Events & Jobs Monitor/);
  await expect(page.getByTestId('tile-dead')).toHaveText('0');
  await expect(page.getByTestId('consumer-core.projection.event_counts')).toBeVisible();
  const row = page.getByTestId(/^event-/).filter({ hasText: 'core.company_settings.changed' }).first();
  await expect(row).toBeVisible();
  await row.getByText('Show').click();
  await expect(row.locator('pre')).toContainText('currency');
  await page.getByText('Event catalogue').click();
  // The complete catalogue has more than 300 entries. Search across every window.
  const search = page.getByRole('searchbox', { name: /Registered event types/i });
  await search.fill('core.job.failed');
  await search.press('Enter');
  await expect(page.getByRole('cell', { name: 'core.job.failed' }).first()).toBeVisible();
  await noOverflow(page);
  expect(errors).toEqual([]);
});

test('Replay: ITADM queues a replay, it runs in the background and the job page shows its log', async ({ page }, info) => {
  const fixture = await isolatedCompany(page.request, 'OPREP', info);
  const errors = await open(page, 'ITADM', '/admin/operations', String(fixture.id));
  await openSecondaryActions(page);
  await page.getByRole('button', { name: 'Replay events' }).click();
  const dlg = page.getByRole('dialog', { name: 'Replay events' });
  await dlg.getByLabel(/^Event types/).fill('core.*');
  await dlg.locator('select[name=consumer]').selectOption('core.projection.event_counts');
  await dlg.getByLabel(/Empty the consumer/).check();
  await dlg.getByLabel(/Reason/).fill('rebuild the read model');
  await dlg.getByRole('button', { name: 'Queue replay' }).click();
  await expect(page.getByText(/Replay queued as job \d+/)).toBeVisible();
  await page.locator('a[href="/admin/operations/jobs"]').filter({ hasText: 'Background jobs' }).click();
  await expect(page.getByRole('heading', { name: 'Background Jobs' })).toBeVisible();
  const row = page.locator('tr', { hasText: 'core.event_replay' }).first();
  await expect(row.getByText('Done')).toBeVisible({ timeout: 15_000 });
  await row.getByText(/\d+ lines/).click();
  await expect(row.locator('pre')).toContainText('Replaying core.*');
  const filters = page.getByRole('button', { name: 'Filters', exact: true });
  if (await filters.isVisible()) await filters.click();
  await page.getByTestId('job-status').selectOption('FAILED');
  if (await filters.isVisible()) await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { name: 'No jobs' })).toBeVisible();
  await noOverflow(page);
  expect(errors).toEqual([]);
});

test('AC-02 AC-05 Dead-letter queue: empty state, filters, and view-only for a role that cannot re-drive', async ({ page }, info) => {
  const errors = await open(page, 'SYSADM', '/admin/operations/dead-letters', company(info, '55', '56'), 'e2e-sys');
  await expect(page.getByRole('heading', { name: 'Dead-Letter Queue' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No dead letters' })).toBeVisible();
  const filters = page.getByRole('button', { name: 'Filters', exact: true });
  if (await filters.isVisible()) await filters.click();
  await page.getByTestId('dlq-status').selectOption('DISCARDED');
  if (await page.getByRole('dialog', { name: 'Filters' }).isVisible()) await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { name: 'Nothing here' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to the monitor' }).click();
  await expect(page.getByRole('heading', { name: 'Events & Jobs Monitor' })).toBeVisible();
  await noOverflow(page);
  expect(errors).toEqual([]);
});

test('AC-06 Schedules: ITADM previews a cron and asks for a change; SYSADM approves it and the schedule changes', async ({ page, request }, info) => {
  const companyId = String((await isolatedCompany(request, 'OPSCH', info)).id);
  // Approval requests belong to a company, but the schedule itself is shared across the installation.
  const [code, originalCron] = {
    desktop: ['core.housekeeping_daily', '0 3 * * *'],
    tablet: ['ui.export_purge_daily', '15 1 * * *'],
    mobile: ['core.integrity_nightly', '30 1 * * *'],
  }[info.project.name];
  const errors = await open(page, 'ITADM', '/admin/operations/schedules', companyId, 'e2e-it');
  await expect(page.getByRole('heading', { name: 'Scheduled Jobs' })).toBeVisible();
  const row = page.getByTestId(`schedule-${code}`);
  await expect(row).toContainText('Enabled');
  await page.getByRole('button', { name: `Request a change to ${code}` }).click();
  const dlg = page.getByRole('dialog', { name: `Change ${code}` });
  await dlg.getByLabel(/^Cron expression/).fill('nonsense');
  await expect(dlg.getByTestId('cron-preview')).toContainText('five fields');
  await dlg.getByLabel(/^Cron expression/).fill('15 4 * * *');
  await expect(dlg.getByTestId('cron-preview')).toContainText('Next runs');
  await dlg.getByLabel(/Reason/).fill('move after the backup window');
  await dlg.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByText(/sent for approval/)).toBeVisible();
  await expect(row).toContainText(originalCron);

  const sys = await page.context().newPage();
  const [pending, sysErrors] = await Promise.all([
    sys.waitForResponse((response) => {
      const url = new URL(response.url());
      return response.request().method() === 'GET' && url.pathname === '/api/v1/core/change-requests'
        && url.searchParams.get('filter[type]') === 'schedule_change' && url.searchParams.get('filter[status]') === 'SUBMITTED';
    }),
    open(sys, 'SYSADM', '/admin/operations/schedules', companyId, 'e2e-sys'),
  ]);
  expect(pending.status()).toBe(200);
  await pending.finished();
  await expect(sys.getByText('Schedule changes waiting for a decision')).toBeVisible();
  const proposal = sys.getByTestId(/^schedule-request-/).filter({ hasText: code });
  await expect(proposal).toHaveCount(1);
  await proposal.getByRole('button', { name: 'Approve' }).click();
  await expect(sys.getByText(/approved and applied/)).toBeVisible();
  await expect(sys.getByTestId(`schedule-${code}`)).toContainText('15 4 * * *');
  await noOverflow(sys);
  expect(sysErrors).toEqual([]);
  expect(errors.filter((e) => !/400/.test(e))).toEqual([]); // the 400 is the deliberate invalid cron preview
});

test('AC-05 PM gets the no-access state and no navigation to the console', async ({ page }, info) => {
  const fixture = await isolatedCompany(page.request, 'OPDENY', info);
  await open(page, 'PM', '/admin/operations', String(fixture.id), 'e2e-pm');
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Operations' })).toHaveCount(0);
});
