import { expect, test } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/admin/sod/violations';
test.use({ serviceWorkers: 'block' });
async function open(page, fixture, role, suffix = '') {
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), fixture.identity(role));
  await page.goto(path + suffix);
}

test('AC-04 P038 records the IT administrator report in its role shell', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P038', info);
  await open(page, fixture, 'ITADM');
  await expect(page.getByRole('heading', { name: 'No violations' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Scan now' })).toHaveCount(0);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p038/' + info.project.name + '.png') });
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
});

test('AC-03 P038 exports the filtered server page and logs its actual row count', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P038X', info);
  const raised = await request.post('/api/v1/iam/sod-rules', { headers: fixture.headers('SYSADM', 'test-maker'), data: {
    rule: { code: 'SOD-81', name: 'Expense conflict', description: 'Synthetic rule', kind: 'PERMISSION', severity: 'WARN', setA: ['claim.prepare'], setB: ['claim.verify'] },
    reason: 'Exercise independent review',
  } });
  expect(raised.status(), await raised.text()).toBe(201);
  const refusal = await request.post('/api/v1/core/change-requests/' + (await raised.json()).data.id + '/act', {
    headers: fixture.headers('AUD', 'test-maker'), data: { action: 'approve', comment: 'Exercise the maker restriction' },
  });
  expect(refusal.status()).toBe(403);
  const apiPath = '/api/v1/iam/sod-violations';
  const result = await (await request.get(apiPath + '?filter[status]=BLOCKED', { headers: fixture.headers('ITADM') })).json();
  expect(result.meta.total).toBe(1);
  const [row] = result.data;
  await open(page, fixture, 'ITADM', '?page=9&ruleId=' + row.ruleId);
  await expect(page).not.toHaveURL(/[?&]page=9/);
  const phone = page.viewportSize().width < 768;
  if (phone) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByLabel('Status', { exact: true }).selectOption('BLOCKED');
  await page.getByLabel('Detection order').selectOption('detectedAt');
  if (phone) await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByTestId('violation-' + row.id)).toContainText(row.user);
  await expect(page.getByText('1 violations, page 1 of 1')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Open violation/ })).toHaveCount(0);
  const [download, audit] = await Promise.all([
    page.waitForEvent('download'), page.waitForRequest(r => r.url().endsWith('/core/audit/export-log')),
    page.getByRole('button', { name: 'Export CSV' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('sod-violations.csv');
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  expect(Buffer.concat(chunks).toString()).toBe('Detected,Person,Rule,Severity,Source,Outcome,Status,Document\r\n' +
    [row.detectedAt, row.user, row.ruleCode + ' ' + row.ruleName, row.severity, row.source, row.outcome, row.status, row.documentType + ' ' + row.documentId].join(',') + '\r\n');
  expect(audit.postDataJSON()).toMatchObject({ rows: 1, sensitive: true, filters: { status: 'BLOCKED', sort: 'detectedAt' } });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('AC-03 P038 retains a record and filters on reload and Back and recovers after a detail error', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P038D', info);
  const record = { id: 42, ruleId: 1, ruleCode: 'SOD-01', ruleName: 'Synthetic conflict', severity: 'WARN', user: 'sample-user', status: 'OPEN', source: 'TRANSACTION', outcome: 'WARNED', detail: { did: 'prepare', doing: 'approve' }, detectedAt: '2026-01-01T00:00:00Z' };
  await page.route('**/iam/sod-violations?**', route => route.fulfill({ json: {
    data: [record], meta: { total: 1, page: 1, totalPages: 1 }, summary: { open: 1, resolved: 0, blocked: 0, accepted: 0 },
  } }));
  let offline = true;
  await page.route('**/iam/sod-violations/42', route => offline
    ? route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Unavailable', correlationId: 'p038-offline' } } })
    : route.fulfill({ json: { data: { ...record, holdings: [] } } }));
  await open(page, fixture, 'ITADM', '?q=sample&severity=WARN');
  const opener = page.getByRole('button', { name: 'Open violation 42' });
  await opener.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('correlation-id')).toHaveText('p038-offline');
  offline = false;
  await dialog.getByRole('button', { name: 'Try again' }).click();
  await expect(dialog).toContainText('sample-user');
  await expect(dialog.locator('button[type=submit]')).toHaveCount(0);
  const delayedList = Promise.withResolvers();
  await page.route('**/iam/sod-violations?**', async route => {
    await delayedList.promise;
    await route.fallback();
  }, { times: 1 });
  try {
    await page.reload();
    await expect(dialog).toContainText('sample-user');
    await page.goBack();
    await expect(dialog).toHaveCount(0);
    await expect(opener).toHaveCount(0);
  } finally { delayedList.resolve(); }
  await expect(page.getByRole('searchbox')).toHaveValue('sample');
  await expect(opener).toBeFocused();
  expect((await opener.boundingBox()).height).toBeGreaterThanOrEqual(44);
});

test('AC-04 P038 checks denied menu and direct links and the company flag', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P038F', info);
  await open(page, fixture, 'PM');
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
  const flag = await request.patch('/api/v1/core/feature-flags/ff.iam.p0205', { headers: fixture.headers(), data: {
    scope: { level: 'company', companyId: fixture.id }, enabled: false, reason: 'Verify the SoD violations report flag',
  } });
  expect(flag.ok()).toBeTruthy();
  const tab = await page.context().newPage();
  await open(tab, fixture, 'ITADM');
  await expect(tab.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(tab)).locator('a[href="' + path + '"]')).toHaveCount(0);
});

test('AC-04 P038 sends only the remedy available to the signed-in role', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P038A', info);
  const record = { id: 61, user: 'test-person', userId: 75, ruleCode: 'SOD-10', status: 'OPEN', source: 'ASSIGNMENT', detail: { a: ['prepare'], b: ['approve'] }, holdings: [{ role: 'CFO', assignmentId: 7, scopeType: 'COMPANY' }] };
  for (const role of ['SYSADM', 'AUD']) {
    const tab = await page.context().newPage();
    await tab.route('**/iam/sod-violations/61', route => route.fulfill({ json: { data: record } }));
    let payload;
    await tab.route('**/iam/sod-violations/61/resolve', route => {
      payload = route.request().postDataJSON();
      return route.fulfill({ json: { data: record } });
    });
    await open(tab, fixture, role, '?violation=61');
    const dialog = tab.getByRole('dialog');
    if (role === 'SYSADM') {
      await expect(dialog.getByRole('radio', { name: /take a role away/i })).toBeChecked();
      await dialog.locator('select[name=role]').selectOption('CFO|7');
    } else {
      await expect(dialog.getByRole('radio', { name: /accept the risk/i })).toBeChecked();
      await expect(dialog.locator('select[name=role]')).toHaveCount(0);
    }
    const reason = 'Separate incompatible duties';
    await dialog.locator('textarea').fill(reason);
    await dialog.locator('button[type=submit]').click();
    await expect(dialog).toHaveCount(0);
    expect(payload).toEqual(role === 'SYSADM' ? { action: 'REMOVE_ROLE', assignmentId: 7, reason } : { action: 'ACCEPT', reason });
    await tab.close();
  }
});

test('AC-03 P038 restores the dormant account search after opening the user', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P038U', info);
  const user = { id: 81, username: 'sample', displayName: 'Sample Person', days: 100, roles: ['EMP'], lifecycle: 'ACTIVE', neverSignedIn: true };
  await page.route('**/iam/dormant-accounts?**', route => route.fulfill({ json: {
    data: [user], policy: { days: 90, action: 'report' }, meta: { total: 1, totalPages: 1, page: 1 },
  } }));
  await open(page, fixture, 'ITADM');
  await page.getByRole('tab', { name: 'Violations', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Dormant accounts' })).toBeFocused();
  await page.getByRole('searchbox').fill('sample');
  await page.getByRole('link', { name: user.displayName }).click();
  await expect(page).toHaveURL(/\/admin\/users\?user=81$/);
  await page.goBack();
  await expect(page.getByRole('tab', { name: 'Dormant accounts' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('searchbox')).toHaveValue('sample');
  await expect(page.getByTestId('dormant-sample')).toBeVisible();
});
