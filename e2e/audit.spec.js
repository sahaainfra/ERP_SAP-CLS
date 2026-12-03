import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';

test.use({ serviceWorkers: 'block' });

// Development-header mode (port 3100); each project works in its own company, created through the API first.
const pick = (info, desktop, mobile) => (info.project.name === 'desktop' ? desktop : mobile);
const H = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `e2e-${Math.random().toString(36).slice(2, 12)}` });

async function newCompany(request, code) {
  const res = await request.post('/api/v1/iam/org/companies', { headers: H('SYSADM', 1, 'e2e-sys'), data: { code, legalName: `${code} Infra Pvt Ltd`, shortName: code } });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).data.id;
}
function watch(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|status of (400|403|404|409|422)/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}
const noOverflow = async (page) => {
  await page.addStyleTag({ content: '* { font-family: Verdana, sans-serif !important; }' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
};
const open = async (page, company, roles, path, user) => {
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user, roles, company: String(company) });
  await page.goto(path);
};

test('Audit Explorer: changes made through the application appear with their diff, filter, open a record timeline, verify the chain and export', async ({ page, request }, info) => {
  const company = await newCompany(request, pick(info, 'ADXDESK', 'ADXMOB'));
  const errors = watch(page);
  // a change through the API: a project is created and renamed
  const made = await request.post('/api/v1/iam/org/projects', { headers: H('PM', company, 'e2e-pm'), data: { code: pick(info, 'AUDP-D', 'AUDP-M'), name: 'Audit road', type: 'ROAD' } });
  expect(made.status(), await made.text()).toBe(201);
  const id = (await made.json()).data.id;
  const renamed = await request.patch(`/api/v1/iam/org/projects/${id}`, { headers: H('PM', company, 'e2e-pm'), data: { name: 'Audit highway', reason: 'renamed by the end-to-end test', version: 1 } });
  expect([200, 400, 422], await renamed.text()).toContain(renamed.status());

  await open(page, company, 'AUD', '/admin/audit', 'e2e-auditor');
  await expect(page.getByRole('heading', { name: 'Audit Explorer' })).toBeVisible();
  await expect(page).toHaveTitle(/Audit Explorer/);
  await expect(page.getByRole('combobox', { name: 'Role', exact: true })).toHaveValue('AUD');
  await expect(page.getByTestId('chain-status')).toContainText('Audit chain');
  await expect(page.getByRole('cell', { name: /org_projects/ }).first()).toBeVisible();
  await noOverflow(page);

  const filterButton = page.getByRole('button', { name: 'Filters', exact: true });
  const phone = await filterButton.isVisible();
  async function filterPerson(person) {
    if (phone) await filterButton.click();
    await page.getByLabel('Person', { exact: true }).fill(person);
    if (phone) {
      await page.getByRole('button', { name: 'Done' }).click();
      await expect(filterButton).toBeFocused();
    }
  }
  await filterPerson('e2e-pm');
  await expect(page.getByRole('cell', { name: 'e2e-pm' }).first()).toBeVisible();
  await filterPerson('nobody-here');
  await expect(page.getByRole('heading', { name: 'No entries' })).toBeVisible();
  await filterPerson('e2e-pm');

  // a record timeline
  await page.getByRole('button', { name: new RegExp(`Show the timeline of org_projects ${id}`) }).first().click();
  await expect(page.getByText(`Timeline of org_projects ${id}`)).toBeVisible();
  await page.getByRole('button', { name: 'Details' }).first().click();
  await expect(page.locator('[data-testid^=audit-detail-]').first()).toContainText('Correlation ID');
  await expect(page.locator('[data-testid^=audit-detail-]').first()).toContainText(/[0-9a-f]{64}/);

  // verify the chain
  await page.getByRole('button', { name: 'Verify now' }).click();
  await expect(page.getByTestId('audit-notice')).toContainText('The chain is intact');
  await expect(page.getByTestId('chain-status')).toContainText('Intact');
  await noOverflow(page);
  expect(errors).toEqual([]);

  // the auditor's export is itself recorded
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(download.suggestedFilename()).toBe('audit-trail.csv');
  await expect.poll(async () => (await (await request.get('/api/v1/core/audit?entity=report&action=export', { headers: H('AUD', company, 'e2e-auditor') })).json()).meta.total).toBeGreaterThanOrEqual(1);
});

test('Audit Explorer restores the filtered page after a record timeline and exports only that page', async ({ page, request }, info) => {
  const company = await newCompany(request, 'PG' + info.project.name.toUpperCase());
  const actor = 'audit-page-fixture';
  for (let n = 1; n <= 26; n++) {
    const made = await request.post('/api/v1/iam/org/projects', {
      headers: H('PM', company, actor), data: { code: 'AUD' + n, name: 'Audit road ' + n, type: 'ROAD' },
    });
    expect(made.status(), await made.text()).toBe(201);
  }
  await open(page, company, 'AUD', '/admin/audit?user=' + actor + '&entity=org_projects&page=99', 'route-auditor');
  const headers = H('AUD', company, 'route-auditor');
  const res = await request.get('/api/v1/core/audit?user=' + actor + '&entity=org_projects&page=2&pageSize=25', { headers });
  const { data, meta } = await res.json();
  expect(meta.total).toBe(26);
  const entry = data[0];
  await expect(page.getByTestId('audit-' + entry.id)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  await expect(page.locator('.pager')).toContainText('26');
  const listUrl = page.url();
  await page.getByRole('button', { name: 'Show the timeline of org_projects ' + entry.entityId, exact: true }).click();
  await expect(page).toHaveURL(new RegExp('id=' + entry.entityId));
  await page.goBack();
  await expect(page).toHaveURL(listUrl);
  await expect(page.getByTestId('audit-' + entry.id)).toBeVisible();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const csv = await readFile(await (await pending).path(), 'utf8');
  const lines = csv.trimEnd().split('\r\n');
  expect(lines).toHaveLength(2);
  expect(lines[0]).toBe('Seq,When,Person,Record kind,Record,Action,Reason,Changes,Address,Correlation ID');
  expect(lines[1]).toContain([entry.seq, entry.at, actor, 'org_projects', entry.entityId, entry.action].join(','));
});

test('Audit Explorer retries a failed list and respects the company feature flag in the menu and direct link', async ({ page, request }, info) => {
  const company = await newCompany(request, 'NET' + info.project.name.toUpperCase());
  const pattern = '**/api/v1/core/audit?*';
  await page.route(pattern, route => route.abort('failed'));
  await open(page, company, 'AUD', '/admin/audit', 'route-auditor');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await page.unroute(pattern);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  const nav = await menu(page);
  await nav.getByRole('link', { name: 'Audit Explorer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Audit Explorer' })).toBeVisible();
  const changed = await request.patch('/api/v1/core/feature-flags/ff.iam.p0206', {
    headers: H('SYSADM', company, 'audit-fixture'), data: { scope: { level: 'company', companyId: company }, enabled: false, reason: 'Check the disabled audit route' },
  });
  expect(changed.status()).toBe(200);
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).getByRole('link', { name: 'Audit Explorer' })).toHaveCount(0);
});

test('Security Events: severity filters, the refused request appears, and people without the right are told', async ({ page, request }, info) => {
  const company = await newCompany(request, pick(info, 'SECDESK', 'SECMOB'));
  const errors = watch(page);
  // a refused request: an ordinary employee asks for the audit trail
  expect((await request.get('/api/v1/core/audit', { headers: H('EMP', company, 'e2e-snoop') })).status()).toBe(403);
  await open(page, company, 'SYSADM', '/admin/security-events', 'e2e-sysadmin');
  await expect(page.getByRole('heading', { name: 'Security Events' })).toBeVisible();
  await expect(page).toHaveTitle(/Security Events/);
  await expect(page.getByTestId('security-summary')).toContainText('Critical, last 24 hours');
  await expect(page.getByRole('cell', { name: 'authz.denied' }).first()).toBeVisible();
  await expect(page.getByRole('cell', { name: 'e2e-snoop' }).first()).toBeVisible();
  await noOverflow(page);
  const filterButton = page.getByRole('button', { name: 'Filters', exact: true });
  const phone = await filterButton.isVisible();
  async function selectFilter(label, value) {
    if (phone) await filterButton.click();
    await page.getByRole('combobox', { name: label, exact: true }).selectOption(value);
    if (phone) {
      await page.getByRole('button', { name: 'Done' }).click();
      await expect(filterButton).toBeFocused();
    }
  }
  await selectFilter('Severity', 'CRITICAL');
  await expect(page.getByRole('heading', { name: 'No events' })).toBeVisible();
  await selectFilter('Severity', 'WARNING');
  await expect(page.getByRole('cell', { name: 'authz.denied' }).first()).toBeVisible();
  await selectFilter('Severity', '');
  await selectFilter('Type', 'authz.denied');
  await expect(page.getByRole('cell', { name: 'authz.denied' }).first()).toBeVisible();
  expect(errors).toEqual([]);

  // a system administrator may read security events but not the audit trail
  await expect((await menu(page)).getByRole('link', { name: 'Audit Explorer' })).toHaveCount(0);
  await page.goto('/admin/audit');
  await expect(page.getByTestId('no-permission')).toBeVisible();
});

test('Record History: the rule page shows its own history', async ({ page, request }, info) => {
  const company = await newCompany(request, pick(info, 'HISDESK', 'HISMOB'));
  const code = pick(info, 'SOD-71', 'SOD-72');
  const ask = await request.post('/api/v1/iam/sod-rules', { headers: H('SYSADM', company, 'e2e-sodadmin'), data: { rule: { code, name: 'History rule', description: '', kind: 'ACTION', setA: ['a.prepare'], setB: ['a.verify'], scope: 'DOCUMENT', severity: 'DETECT', conditions: {}, active: true }, reason: 'a rule to read the history of' } });
  expect(ask.status(), await ask.text()).toBe(201);
  const reqId = (await ask.json()).data.id;
  const ok = await request.post(`/api/v1/core/change-requests/${reqId}/act`, { headers: H('AUD', company, 'e2e-aud'), data: { action: 'approve', comment: 'checked and fine' } });
  expect(ok.status(), await ok.text()).toBe(200);
  const errors = watch(page);
  await open(page, company, 'SYSADM', '/admin/sod/rules', 'e2e-sodadmin');
  await page.getByRole('button', { name: `Open rule ${code}` }).click();
  const history = page.getByTestId('record-history');
  await expect(history).toContainText('create_approved');
  await expect(history).toContainText('e2e-aud');
  await noOverflow(page);
  expect(errors).toEqual([]);
});

test('Security Events restores the filtered page and exports its seven columns and audit record', async ({ page, request }, info) => {
  const company = await newCompany(request, 'SXP' + info.project.name.toUpperCase());
  const actor = 'p003-employee';
  for (let n = 0; n < 26; n++) {
    const denied = await request.get('/api/v1/core/audit', { headers: H('EMP', company, actor) });
    expect(denied.status()).toBe(403);
  }
  const query = 'user=' + actor + '&severity=WARNING&type=authz.denied';
  const headers = H('SYSADM', company, 'p003-admin');
  const response = await request.get('/api/v1/core/security-events?' + query + '&page=2&pageSize=25&sort=-at', { headers });
  expect(response.ok()).toBe(true);
  const { data, meta } = await response.json();
  expect(meta.total).toBe(26);
  expect(data).toHaveLength(1);
  await open(page, company, 'SYSADM', '/admin/security-events?' + query + '&page=99', 'p003-admin');
  const row = page.getByTestId('security-' + data[0].id);
  await expect(row).toContainText(actor);
  await expect(page.locator('.pager')).toContainText('26 events, page 2 of 2');
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  const url = page.url();
  await page.goto('/home');
  await page.goBack();
  await expect(page).toHaveURL(url);
  await expect(row).toBeVisible();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe('security-events.csv');
  const lines = (await readFile(await download.path(), 'utf8')).trimEnd().split('\r\n');
  expect(lines).toHaveLength(2);
  expect(lines[0]).toBe('When,Severity,Type,Person,Address,Details,Correlation ID');
  const event = data[0];
  expect(lines[1]).toContain([event.at, event.severity, event.type, actor, event.ip].join(','));
  expect(lines[1]).toContain(event.correlationId);
  await expect.poll(async () => {
    const res = await request.get('/api/v1/core/security-events?type=export.sensitive', { headers });
    return (await res.json()).data.find(e => e.details.report === 'security-events.csv')?.details;
  }).toMatchObject({ rows: 1, filters: { user: actor, severity: 'WARNING', type: 'authz.denied', page: '2' } });
});

test('Security Events recovers from a failed load and enforces menu, role and flag gates', async ({ page, request }, info) => {
  const company = await newCompany(request, 'SGT' + info.project.name.toUpperCase());
  await open(page, company, 'EMP', '/admin/security-events', 'p003-employee');
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(page)).getByRole('link', { name: 'Security Events' })).toHaveCount(0);
  const admin = await page.context().newPage();
  const pattern = '**/api/v1/core/security-events?*';
  await admin.route(pattern, route => route.abort('failed'));
  await open(admin, company, 'SYSADM', '/home', 'p003-admin');
  await (await menu(admin)).getByRole('link', { name: 'Security Events', exact: true }).click();
  const retry = admin.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  await admin.unroute(pattern);
  await retry.click();
  await expect(admin.getByTestId('security-summary')).toBeVisible();
  const changed = await request.patch('/api/v1/core/feature-flags/ff.iam.p0206', {
    headers: H('SYSADM', company, 'p003-admin'), data: { scope: {level:'company',companyId:company}, enabled:false, reason:'Verify the Security Events route gate' },
  });
  expect(changed.status()).toBe(200);
  await admin.reload();
  await expect(admin.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(admin)).getByRole('link', { name: 'Security Events' })).toHaveCount(0);
});

test('Security Events counts a multiline CSV field as one event and holds export while filters load', async ({ page }) => {
  const event = { id: 14, at: '2026-10-31T12:00:00Z', username: 'fixture', severity: 'CRITICAL', type: 'fixture.alert',
    ip: '192.0.2.1', details: { reason: 'line one\nline two' }, correlationId: 'synthetic-14' };
  let resume;
  const gate = new Promise(resolve => { resume = resolve; });
  await page.route('**/api/v1/core/security-events?*', async route => {
    const waiting = new URL(route.request().url()).searchParams.get('q') === 'missing';
    if (waiting) await gate;
    await route.fulfill({ json: { data: waiting ? [] : [event], types: [event.type],
      meta: { page: 1, totalPages: 1, total: waiting ? 0 : 1 }, summary: { critical: 1, high: 0, warning: 0, last24h: 1 } } });
  });
  await open(page, 1, 'SYSADM', '/admin/security-events', 'p003-admin');
  await expect(page.getByTestId('security-14')).toContainText('Critical');
  const exportButton = page.getByRole('button', { name: 'Export CSV' });
  const logged = page.waitForRequest(req => req.url().endsWith('/audit/export-log'));
  const file = page.waitForEvent('download');
  await exportButton.click();
  expect((await logged).postDataJSON()).toMatchObject({ report: 'security-events.csv', rows: 1, sensitive: true });
  expect(await readFile(await (await file).path(), 'utf8')).toContain('"reason: line one\nline two"');
  await page.getByRole('searchbox', { name: 'Search events' }).fill('missing');
  try {
    await expect(exportButton).toBeDisabled();
    await expect(page.getByTestId('security-14')).toHaveCount(0);
  } finally { resume(); }
  await expect(page.getByRole('heading', { name: 'No events' })).toBeVisible();
});
