import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

test.use({ serviceWorkers: 'block' });
const path = '/admin/operations/schedules';

async function enter(page, co, role, url = path) {
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), co.identity(role, 'p021-' + role));
  await page.goto(url);
}

function seed(co) {
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite');
  try {
    db.exec('PRAGMA busy_timeout=8000');
    const code = 'fixture.schedule_' + co.id;
    const id = Number(db.prepare(`INSERT INTO core_schedules(code, company_id, description, cron, job_type, enabled)
      VALUES(?, ?, 'Synthetic scheduled check', '0 3 * * *', 'core.housekeeping', 0)`).run(code, co.id).lastInsertRowid);
    return { id, code };
  } finally { db.close(); }
}

test('maker keeps the draft through validation and service failure, checker applies the versioned decision', async ({ page, request, context }, info) => {
  const co = await isolatedCompany(request, 'P021', info);
  const { id, code } = seed(co);
  await enter(page, co, 'ITADM');
  const change = page.getByRole('button', { name: 'Request a change to ' + code });
  await change.click();
  const dialog = page.getByRole('dialog');
  const cron = dialog.getByLabel(/^Cron expression/);
  const reason = dialog.getByLabel(/Reason/);
  const send = dialog.getByRole('button', { name: 'Send for approval' });
  await expect(cron).toHaveValue('0 3 * * *');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await change.click();
  await reason.fill('Move the synthetic check');
  const writes = [];
  page.on('request', req => {
    if (req.method() === 'POST' && req.url().endsWith('/schedules/' + id + '/change-requests')) writes.push(req.postDataJSON());
  });
  await send.click();
  await expect(dialog.getByRole('alert')).toContainText('Change the cron expression');
  await expect(cron).toBeFocused();
  await cron.fill('nonsense');
  await expect(dialog.getByTestId('cron-preview')).toContainText('five fields');
  await send.click();
  await expect(cron).toHaveAttribute('aria-invalid', 'true');
  expect(writes).toEqual([]);
  await cron.fill('15 4 * * *');
  await expect(dialog.getByTestId('cron-preview').getByRole('listitem')).toHaveCount(5);
  await dialog.getByLabel('Enabled').check();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p021/draft-' + info.project.name + '.png') });
  const action = '**/schedules/' + id + '/change-requests';
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(action, async route => {
    await gate;
    await route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Try again later', correlationId: 'p021-recovery' } } });
  });
  await send.click();
  try { await expect(dialog.getByRole('button', { name: /saving/i })).toBeDisabled(); }
  finally { release(); }
  await expect(dialog.getByRole('alert')).toContainText('p021-recovery');
  await expect(reason).toHaveValue('Move the synthetic check');
  await expect(cron).toHaveValue('15 4 * * *');
  await expect(dialog.getByLabel('Enabled')).toBeChecked();
  await page.unroute(action);
  const submitted = page.waitForResponse(r => r.url().endsWith('/schedules/' + id + '/change-requests'));
  await send.click();
  const response = await submitted;
  expect(response.ok()).toBe(true);
  const requestId = (await response.json()).data.id;
  await expect(dialog).toBeHidden();
  expect(writes[1]).toEqual({ changes: { cron: '15 4 * * *', enabled: true }, reason: 'Move the synthetic check' });
  await expect(page.getByTestId('schedule-' + code)).toContainText('Disabled');
  const pending = page.getByTestId('schedule-request-' + requestId);
  await expect(pending).toBeVisible();
  await expect(pending.getByRole('button')).toHaveCount(0);

  await change.click();
  await cron.fill('30 4 * * *');
  await reason.fill('Second pending request');
  await send.click();
  await expect(dialog.getByRole('alert')).toContainText(/open change request/);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();

  const sys = await context.newPage();
  await enter(sys, co, 'SYSADM', '/admin/about');
  await (await menu(sys)).locator('a[href="' + path + '"]').click();
  const sysRow = sys.getByTestId('schedule-' + code);
  await expect(sysRow.getByRole('button')).toHaveCount(0);
  const decision = sys.getByTestId('schedule-request-' + requestId);
  await expect(decision).toContainText('Move the synthetic check');
  await decision.scrollIntoViewIfNeeded();
  expect(await sys.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await sys.screenshot({ path: evidence('docs/erp/screenshots/p021/after-' + info.project.name + '.png') });
  await decision.getByRole('button', { name: 'Approve' }).click();
  await expect(sysRow).toContainText('15 4 * * *');
  await expect(sysRow).toContainText('Enabled');
  await expect(decision).toHaveCount(0);
});

test('empty schedules, read recovery, missing permission and company flag', async ({ page, request, context }, info) => {
  const co = await isolatedCompany(request, 'P021E', info);
  await page.route('**/api/v1/core/schedules', route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Unavailable', correlationId: 'p021-read' } } }));
  await enter(page, co, 'SYSADM');
  await expect(page.getByRole('alert')).toContainText('p021-read');
  await page.unroute('**/api/v1/core/schedules');
  await page.route('**/api/v1/core/schedules', route => route.fulfill({ json: { data: [] } }));
  await page.getByRole('button', { name: /retry|try again/i }).click();
  await expect(page.getByRole('heading', { name: 'No schedules' })).toBeVisible();
  const denied = await context.newPage();
  await enter(denied, co, 'PM');
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect(denied.getByRole('button', { name: /Account menu for p021-PM/i })).toBeVisible();
  await expect((await menu(denied)).locator('a[href="' + path + '"]')).toHaveCount(0);
  const flag = await request.patch('/api/v1/core/feature-flags/ff.core.p0104', { headers: co.headers(), data: { scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Check disabled schedule route' } });
  expect(flag.ok()).toBe(true);
  const disabled = await context.newPage();
  await enter(disabled, co, 'SYSADM');
  await expect(disabled.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(disabled)).locator('a[href="' + path + '"]')).toHaveCount(0);
});

test('rejecting an enabled-only request preserves the original schedule', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P021R', info);
  const { id, code } = seed(co);
  const asked = await request.post('/api/v1/core/schedules/' + id + '/change-requests', {
    headers: co.headers('ITADM', 'p021-maker'),
    data: { changes: { enabled: true }, reason: 'Enable the scheduled check' },
  });
  expect(asked.ok()).toBe(true);
  const { data: change } = await asked.json();
  await enter(page, co, 'SYSADM');
  const pending = page.getByTestId('schedule-request-' + change.id);
  await pending.getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByText('Request ' + change.id + ' rejected.')).toBeVisible();
  await expect(pending).toHaveCount(0);
  const row = page.getByTestId('schedule-' + code);
  await expect(row).toContainText('Disabled');
  await expect(row).toContainText('0 3 * * *');
});
