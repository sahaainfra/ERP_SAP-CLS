import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';
import { test, expect } from '@playwright/test';
import { readWorkbook, templateWorkbook } from '../src/server/modules/eng/xl-xlsx.js';

// Development-header mode (port 3100). Part 04.13: the Import Center (download a template, upload a filled file with a duplicate, a bad code and a formula, read the preview and the errors, download the error file,
// import only the correct rows), the import job page, the template designer (a change waits for approval) and a person without the right.
const H = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}` });
function watch(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|status of (400|401|403|404|409|410|422|429)|WebSocket|socket\.io/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}
const noOverflow = (page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const as = async (browser, info, company, roles, user, path) => {
  const { baseURL, viewport, hasTouch } = info.project.use;
  const context = await browser.newContext({ baseURL, viewport, hasTouch });
  const page = await context.newPage();
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user, roles, company: String(company) });
  await page.goto(path);
  return page;
};
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
async function company(request, code) {
  const post = async (path, data) => {
    const res = await request.post(`/api/v1${path}`, { headers: H('SYSADM', 1, 'e2e-setup'), data });
    expect(res.status(), `${path}: ${await res.text()}`).toBeLessThan(300);
    return (await res.json()).data;
  };
  const id = (await post('/iam/org/companies', { code, legalName: `${code} Infra Pvt Ltd`, shortName: code })).id;
  const get = await request.get('/api/v1/core/company-settings', { headers: H('SYSADM', id, 'e2e-setup') });
  const version = get.ok() ? (await get.json()).data?.version : undefined;
  expect((await request.put('/api/v1/core/company-settings', { headers: H('SYSADM', id, 'e2e-setup'), data: { legalName: `${code} Infra Pvt Ltd`, reason: 'initial set-up', ...(version ? { version } : {}) } })).status()).toBeLessThan(300);
  return id;
}
const api = async (request, c, roles, user, method, path, data, ok = true) => {
  const res = await request[method](`/api/v1${path}`, { headers: H(roles, c, user), data });
  if (ok) expect(res.status(), `${method} ${path}: ${await res.text()}`).toBeLessThan(300);
  return ok ? (await res.json()).data : res;
};
const filled = async (request, c, rows) => {
  const cols = (await api(request, c, 'SYSADM', 'e2e-hr', 'get', '/xl/templates')).types.find((t) => t.code === 'ORG_DESIGNATION').columns;
  return Buffer.from(templateWorkbook({ importType: 'ORG_DESIGNATION', version: 0, title: 'x', columns: cols.map((x) => ({ key: x.key, label: x.label, required: x.required, type: x.type })), instructions: [], rowsRaw: true, rows: rows.map((r) => cols.map((x) => r[x.key] ?? null)) }));
};

test('AC-01 AC-02 FR-01 FR-02 FR-03 FR-04 FR-05 the Import Center end to end: template, upload, preview, row errors, error file, commit of the correct rows, history', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const c = await company(request, `IMP${info.project.name === 'mobile' ? 'M' : 'D'}`);
  const hr = await as(browser, info, c, 'SYSADM', 'e2e-hr', '/import');
  const errors = watch(hr);
  await expect(hr.getByRole('heading', { name: 'Import Center', level: 1 })).toBeVisible();
  await expect(hr.getByTestId('type-ORG_DESIGNATION')).toContainText('Designations');
  await expect(hr.getByTestId('download-ENG_SAMPLE_DOC')).toHaveCount(0);
  await noOverflow(hr);
  const [master] = await Promise.all([hr.waitForEvent('download'), hr.getByTestId('type-ORG_DESIGNATION').getByRole('button', { name: 'Export the data' }).click()]);
  expect(master.suggestedFilename()).toBe('org_designation-data.xlsx');
  const [dl] = await Promise.all([hr.waitForEvent('download'), hr.getByTestId('download-ORG_DESIGNATION').click()]);
  expect(dl.suggestedFilename()).toBe('org_designation-template-v0.xlsx');
  // a file with a duplicate, a bad code, a formula and a missing name, and two good rows
  const file = await filled(request, c, [
    { code: 'SE-1', name: 'Site Engineer', grade: 'G3', level: 4 },
    { code: 'SE-1', name: 'Site Engineer again' },
    { code: '!!', name: 'Bad code' },
    { code: 'SE-2', name: '=HYPERLINK("http://evil.example")' },
    { code: 'SE-3', name: 'Project Engineer', level: 6 },
    { code: 'SE-4' },
  ]);
  await hr.getByTestId('upload-type').selectOption('ORG_DESIGNATION');
  await hr.getByTestId('upload-file').setInputFiles({ name: 'designations.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: file });
  await hr.getByTestId('upload-go').click();
  await expect(hr.getByTestId('import-job')).toHaveAttribute('data-status', 'PREVIEW', { timeout: 30_000 });
  await expect(hr.getByTestId('count-errors')).toHaveText('4');
  await expect(hr.getByTestId('preview-table')).toContainText('Will create');
  await noOverflow(hr);
  await hr.getByTestId('tab-errors').click();
  const table = hr.getByTestId('errors-table');
  await expect(table).toContainText('Duplicate of row 2');
  await expect(table).toContainText('Code: use letters, digits');
  await expect(table).toContainText('holds a formula'.replace('holds a formula', 'starts with "="'));
  await expect(table).toContainText('Name is required');
  const [ef] = await Promise.all([hr.waitForEvent('download'), hr.getByTestId('error-file').click()]);
  expect(ef.suggestedFilename()).toBe('designations-errors.xlsx');
  // errors block the commit unless the correct rows alone are chosen
  await expect(hr.getByTestId('commit')).toBeDisabled();
  await hr.getByTestId('skip-invalid').check();
  await hr.getByTestId('commit').click();
  await expect(hr.getByTestId('import-job')).toHaveAttribute('data-status', 'COMMITTED', { timeout: 30_000 });
  await expect(hr.getByTestId('job-result')).toContainText('2 created');
  const got = await api(request, c, 'SYSADM', 'e2e-hr', 'get', '/iam/org/designations?limit=50');
  const made = Array.isArray(got) ? got : got.rows ?? got.items ?? [];
  expect(made.map((r) => r.code).sort()).toEqual(['SE-1', 'SE-3']);
  await hr.goto('/import');
  await expect(hr.getByTestId('jobs-table')).toContainText('Imported');
  await expect(hr.getByTestId('jobs-table')).toContainText('designations.xlsx');
  await noOverflow(hr);
  expect(errors).toEqual([]);
});

test('AC-04 AC-03 the template designer: a change waits for a second person, takes effect when a director approves it; a person without the right sees nothing', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const c = await company(request, `IMD${info.project.name === 'mobile' ? 'M' : 'D'}`);
  const sys = await as(browser, info, c, 'SYSADM', 'e2e-sys', '/admin/import-templates');
  const errors = watch(sys);
  await expect(sys.getByRole('heading', { name: 'Import Template Designer', level: 1 })).toBeVisible();
  await sys.getByTestId('designer-type').selectOption('ORG_DESIGNATION');
  await sys.getByLabel('Label of name').fill('Designation name');
  await sys.getByLabel('grade is required').check();
  await noOverflow(sys);
  await expect(sys.getByTestId('designer-send')).toBeDisabled();
  await sys.getByTestId('designer-reason').fill('Our wording and a mandatory grade');
  await sys.getByTestId('designer-send').click();
  await expect(sys.getByTestId('designer-sent')).toBeVisible();
  await expect(sys.getByTestId('designer-pending')).toBeVisible({ timeout: 20_000 });
  const t = (await api(request, c, 'SYSADM', 'e2e-sys', 'get', '/xl/designer')).types.find((x) => x.code === 'ORG_DESIGNATION');
  const task = (await api(request, c, 'DIR', 'e2e-dir', 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === t.pending.instanceId);
  expect(task).toBeTruthy();
  await api(request, c, 'DIR', 'e2e-dir', 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'Checked' });
  await sys.goto('/admin/import-templates');
  await sys.getByTestId('designer-type').selectOption('ORG_DESIGNATION');
  await expect(sys.getByTestId('designer-history')).toContainText('Active');
  await expect(sys.getByLabel('Label of name')).toHaveValue('Designation name');
  await noOverflow(sys);
  const emp = await as(browser, info, c, 'EMP', 'e2e-emp', '/import');
  await expect(emp.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(emp)).locator('a[href="/import"]')).toHaveCount(0);
  const emp2 = await as(browser, info, c, 'EMP', 'e2e-emp', '/admin/import-templates');
  await expect(emp2.getByTestId('no-permission')).toBeVisible();
  expect(errors).toEqual([]);
});

test('FR-01 FR-02 FR-06 BR-01 P113 Import Center responsive draft and retry', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This test covers three explicit viewports.');
  test.setTimeout(120_000);
  const c = await company(request, 'P113');
  const page = await as(browser, info, c, 'SYSADM', 'fixture-admin', '/import');
  await expect(page.getByTestId('template-table')).toBeVisible();
  await page.getByTestId('upload-type').selectOption('ORG_DESIGNATION');
  await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await noOverflow(page);
    const center = page.getByTestId('import-center');
    const violations = await center.evaluate(async (root) => (await window.axe.run(root, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })).violations.map((issue) => [issue.id, issue.nodes.map((node) => node.target)]));
    expect(violations).toEqual([]);
    for (const control of await center.locator('button:visible, input:visible, select:visible').all()) {
      const box = await control.boundingBox();
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    if (process.env.P113_CAPTURE) await page.screenshot({ path: process.env.P113_CAPTURE + '-' + width + '.png', fullPage: true });
  }
  await expect(page.getByTestId('upload-go')).toBeDisabled();
  await page.getByTestId('type-ORG_DESIGNATION').getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.getByTestId('upload-file')).toBeFocused();

  const file = page.getByTestId('upload-file');
  await file.setInputFiles({ name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('invalid') });
  await page.getByTestId('upload-go').click();
  await expect(file).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('upload-form')).toContainText('must be an .xlsx file');
  await file.setInputFiles({ name: 'retry.xlsx', mimeType: 'application/octet-stream', buffer: await filled(request, c, [{ code: 'TEST', name: 'Fixture' }]) });
  await page.route('**/xl/jobs?type=*', async (route) => {
    expect((await route.fetch()).status()).toBe(202);
    await route.abort();
  }, { times: 1 });
  await page.getByTestId('upload-go').click();
  await expect(page.getByTestId('upload-error')).toBeVisible();
  await expect(file).toHaveValue(/retry.xlsx$/);
  await page.getByTestId('upload-go').click();
  await expect(page.getByTestId('import-job')).toHaveAttribute('data-status', 'PREVIEW');
  const history = await api(request, c, 'SYSADM', 'fixture-admin', 'get', '/xl/jobs');
  expect(history.total).toBe(1);

  await page.goto('/');
  await (await menu(page)).locator('a[href="/import"]').first().click();
  await expect(page.getByTestId('jobs-table')).toContainText('retry.xlsx');
  await page.getByRole('searchbox', { name: 'File or person', exact: true }).fill('no-match');
  await expect(page.getByTestId('jobs-table')).toHaveCount(0);
  await expect(page.getByTestId('empty-state')).toContainText('No matching imports');
  await page.route('**/exports/xl.jobs?*', (route) => route.abort(), { times: 1 });
  await page.getByRole('button', { name: 'Export CSV' }).click();
  await expect(page.getByTestId('ic-error')).toBeVisible();
  for (const format of ['csv', 'xlsx', 'pdf']) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: new RegExp('Export.*' + format, 'i') }).click()]);
    expect(download.suggestedFilename()).toBe('import-history.' + format);
    if (format === 'csv') expect(await readFile(await download.path(), 'utf8')).not.toContain('retry.xlsx');
  }

  await api(request, c, 'SYSADM', 'fixture-admin', 'patch', '/core/feature-flags/ff.eng.p0413', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify Import Center access' });
  await page.goto('/import');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/import"]')).toHaveCount(0);
});

test('FR-03 FR-04 BR-01 P114 Import Job scope, report and recovery', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(120_000);
  const c = await company(request, 'P114');
  const actor = 'fixture-maker';
  const upload = await request.post('/api/v1/xl/jobs?type=ORG_DESIGNATION&fileName=p114.xlsx', {
    headers: { ...H('HRMGR', c, actor), 'content-type': 'application/octet-stream' },
    data: await filled(request, c, [{ code: 'P114-A', name: 'Engineer' }, { code: 'P114-B' }]),
  });
  expect(upload.status(), await upload.text()).toBe(202);
  const { id } = (await upload.json()).data;
  const path = '/import/job?id=' + id;
  const page = await as(browser, info, c, 'HRMGR', actor, path);
  const job = page.getByTestId('import-job');
  await expect(job).toHaveAttribute('data-status', 'PREVIEW', { timeout: 30_000 });
  await expect(page.getByTestId('preview-table')).toContainText('P114-A');
  await expect(job.getByTestId('job-counts').locator('.kpi-value')).toHaveText(['2', '1', '1', '1', '0', '0']);
  await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await noOverflow(page);
    for (const target of await job.locator('button:visible, label:visible, a:visible').all()) {
      const box = await target.boundingBox();
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    const issues = await job.evaluate(async (root) => (await window.axe.run(root, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]));
    expect(issues).toEqual([]);
    if (process.env.P114_CAPTURE) await page.screenshot({ path: process.env.P114_CAPTURE + '-' + width + '.png', fullPage: true });
  }

  await page.getByTestId('tab-preview').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('tab-errors')).toBeFocused();
  await expect(job.getByRole('tabpanel')).toHaveAccessibleName('Errors (1)');
  await expect(page.getByTestId('errors-table')).toContainText('Name is required');
  await page.route('**/errors?format=xlsx', (route) => route.abort(), { times: 1 });
  await page.getByTestId('error-file').click();
  await expect(page.getByTestId('ij-error')).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('error-file').click()]);
  expect(download.suggestedFilename()).toBe('p114-errors.xlsx');
  const workbook = await readWorkbook(await readFile(await download.path()));
  const [header, ...rows] = workbook.sheets[0].rows;
  expect(header[0]).toBe('Row');
  expect(rows).toHaveLength(1);
  expect(rows[0][0]).toBe(3);
  expect(rows[0]).toContain('P114-B');
  expect(rows[0].at(-1)).toMatch(/Name is required/);
  await page.getByTestId('tab-details').click();
  await expect(page.getByTestId('job-details')).toContainText('p114.xlsx');

  const auditor = await as(browser, info, c, 'AUD', 'fixture-auditor', path);
  await expect(auditor.getByTestId('preview-table')).toBeVisible();
  await expect(auditor.getByTestId('commit')).toHaveCount(0);
  const outsider = await as(browser, info, c, 'HRMGR', 'another-maker', path);
  await expect(outsider.getByTestId('error-state')).toContainText('does not exist');
  await expect(outsider.getByTestId('job-counts')).toHaveCount(0);
  const deniedExport = await request.get('/api/v1/xl/jobs/' + id + '/errors?format=xlsx', { headers: H('HRMGR', c, 'another-maker') });
  expect(deniedExport.status()).toBe(404);
  const director = await as(browser, info, c, 'DIR', 'fixture-approver', path);
  await expect(director.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(director)).locator('a[href="/import/job"]')).toHaveCount(0);

  await expect(page.getByTestId('commit')).toBeDisabled();
  await page.getByTestId('skip-invalid').check();
  // A lost acknowledgement must recover the accepted job and its actual outcome.
  await page.route('**/xl/jobs/' + id + '/commit', async (route) => {
    expect((await route.fetch()).status()).toBe(202);
    await route.abort();
  }, { times: 1 });
  await page.getByTestId('commit').click();
  await expect(job).toHaveAttribute('data-status', 'COMMITTED');
  await expect(page.getByTestId('job-result')).toContainText('1 created');
  await expect(page.getByTestId('job-details')).toContainText(actor);
  await expect(page.getByTestId('ij-error')).toHaveCount(0);

  await page.goto('/');
  await (await menu(page)).locator('a[href="/import/job"]').first().click();
  await expect(job.getByTestId('empty-state')).toContainText('No job chosen');
  await api(request, c, 'SYSADM', 'fixture-admin', 'patch', '/core/feature-flags/ff.eng.p0413', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify Import Job access' });
  await page.goto(path);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/import/job"]')).toHaveCount(0);
});

test('FR-03 FR-04 P114 Import Job pagination, date boundary and cancellation', async ({ browser, request }, info) => {
  const c = await company(request, info.project.name === 'desktop' ? 'PJD' : 'PJM');
  const actor = 'p114-maker';
  const rows = Array.from({ length: 51 }, (_, i) => ({ code: 'J-' + i, name: 'Designation ' + i }));
  const upload = await request.post('/api/v1/xl/jobs?type=ORG_DESIGNATION&fileName=pages.xlsx', {
    headers: { ...H('HRMGR', c, actor), 'content-type': 'application/octet-stream' },
    data: await filled(request, c, rows),
  });
  expect(upload.status()).toBe(202);
  const { id } = (await upload.json()).data;
  const path = '/import/job?id=' + id;
  const page = await as(browser, info, c, 'HRMGR', actor, path);
  const job = page.getByTestId('import-job');
  await expect(job).toHaveAttribute('data-status', 'PREVIEW', { timeout: 30_000 });
  await job.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByTestId('preview-table').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('row-52')).toContainText('Designation 50');
  await expect(job.getByRole('button', { name: 'Next' })).toBeDisabled();
  await page.getByTestId('tab-errors').click();
  await expect(job.getByTestId('empty-state')).toContainText('No errors');
  await expect(job.getByTestId('error-file')).toHaveCount(0);

  // Exercise the report at the IST year boundary and the partial-job dialog without changing any job records.
  const snapshot = await api(request, c, 'HRMGR', actor, 'get', '/xl/jobs/' + id);
  const endpoint = '**/api/v1/xl/jobs/' + id;
  await page.route(endpoint, (route) => route.fulfill({ json: { data: {
    ...snapshot, status: 'PARTIAL', mode: 'CHUNKED', committedRows: 1,
    startedAt: '2026-12-31T18:29:00Z', validatedAt: '2026-12-31T18:30:00Z',
  } } }));
  await page.reload();
  await expect(job).toContainText('31-Dec-2026');
  await page.getByTestId('tab-details').click();
  await expect(page.getByTestId('job-details')).toContainText('01-Jan-2027');
  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('Rows already saved (1) will be kept');
    await dialog.dismiss();
  });
  await page.getByTestId('cancel').click();
  await expect(job).toHaveAttribute('data-status', 'PARTIAL');
  await page.unroute(endpoint);
  await page.reload();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByTestId('cancel').click();
  await expect(job).toHaveAttribute('data-status', 'CANCELLED');
  await expect(job.getByTestId('empty-state')).toContainText('This job was cancelled.');
  await expect(page.getByTestId('commit')).toHaveCount(0);
  await page.getByTestId('tab-details').click();
  await expect(page.getByTestId('job-details')).toContainText('Cancelled');
});

test('FR-01 BR-01 P115 Import Template Designer draft, validation, retry and maker-checker', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const c = await company(request, 'P115' + info.project.name[0].toUpperCase());
  const maker = 'p115-maker';
  const page = await as(browser, info, c, 'SYSADM', maker, '/');
  await (await menu(page)).locator('a[href="/admin/import-templates"]').first().click();
  const designer = page.getByTestId('template-designer');
  await expect(designer.getByRole('heading', { name: 'Import Template Designer', level: 1 })).toBeVisible();
  await page.getByTestId('designer-type').selectOption('ORG_DESIGNATION');
  await expect(page.getByTestId('designer-scope')).toContainText('Version 0 is in force');
  // an untouched draft cannot be sent, even with a reason
  await page.getByTestId('designer-reason').fill('No real change');
  await expect(page.getByTestId('designer-send')).toBeDisabled();
  await expect(page.getByTestId('designer-unchanged')).toBeVisible();
  await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await noOverflow(page);
    for (const target of await designer.locator('button:visible, select:visible, input:not([type="checkbox"]):visible, textarea:visible, label.dt-check:visible, a:visible').all()) {
      const box = await target.boundingBox();
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    const issues = await designer.evaluate(async (root) => (await window.axe.run(root, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]));
    expect(issues).toEqual([]);
    if (process.env.P115_CAPTURE) await page.screenshot({ path: process.env.P115_CAPTURE + '-' + width + '.png', fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });

  // negative validation: every problem at once, a link to each field, and nothing typed is lost
  await page.getByLabel('Label of name').fill('=Name');
  await page.getByLabel('Label of grade').fill('code');
  await page.getByTestId('designer-chunk-size').fill('3');
  await expect(page.getByTestId('designer-send')).toBeEnabled();
  await page.getByTestId('designer-send').click();
  const summary = page.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Column name: Label in the template: A label cannot start with = + - or @.');
  await expect(summary).toContainText('Two columns have the same label');
  await expect(page.getByLabel('Label of name')).toHaveAttribute('aria-invalid', 'true');
  await summary.getByRole('link', { name: /Column name/ }).click();
  await expect(page.getByLabel('Label of name')).toBeFocused();
  await expect(page.getByLabel('Label of grade')).toHaveValue('code');
  await expect(page.getByTestId('designer-reason')).toHaveValue('No real change');

  const other = await as(browser, info, c, 'SYSADM', 'p115-other', '/admin/import-templates');
  await other.getByTestId('designer-type').selectOption('ORG_DESIGNATION');
  await other.getByLabel('Label of level').fill('Seniority');
  await other.getByTestId('designer-reason').fill('A clearer level column');

  // the valid change: its answer is lost once, and sending again records exactly one version
  await page.getByLabel('Label of name').fill('Designation name');
  await page.getByLabel('Label of grade').fill('Grade');
  await page.getByLabel('grade is required').check();
  await page.getByTestId('designer-chunk-size').fill('500');
  await page.getByTestId('designer-reason').fill('Our wording and a mandatory grade');
  await page.route('**/xl/designer/changes', async (route) => {
    expect((await route.fetch()).status()).toBe(202);
    await route.abort();
  }, { times: 1 });
  await page.getByTestId('designer-send').click();
  await expect(summary).toBeVisible();
  await expect(page.getByTestId('designer-pending')).toBeVisible();
  let t = (await api(request, c, 'SYSADM', maker, 'get', '/xl/designer')).types.find((x) => x.code === 'ORG_DESIGNATION');
  expect(t.history.map((h) => h.status)).toEqual(['PENDING']);
  await expect(page.getByLabel('Label of name')).toBeDisabled();

  // the second maker's page was opened before the first change was sent: the conflict is reported and the typed values stay
  await other.getByTestId('designer-send').click();
  await expect(other.getByTestId('error-summary')).toContainText('already waiting for approval');
  await expect(other.getByTestId('error-summary')).toContainText('What you typed is kept below.');
  await expect(other.getByLabel('Label of level')).toHaveValue('Seniority');
  await expect(other.getByTestId('designer-pending')).toBeVisible();

  // the approver: reads the template, cannot change it, returns the change; the maker sends it again and it is approved
  const approver = await as(browser, info, c, 'DIR', 'p115-approver', '/admin/import-templates');
  await approver.getByTestId('designer-type').selectOption('ORG_DESIGNATION');
  await expect(approver.getByTestId('designer-readonly')).toBeVisible();
  await expect(approver.getByTestId('designer-send')).toHaveCount(0);
  const act = async (action, comment) => {
    const cur = (await api(request, c, 'SYSADM', maker, 'get', '/xl/designer')).types.find((x) => x.code === 'ORG_DESIGNATION');
    const task = (await api(request, c, 'DIR', 'p115-approver', 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === cur.pending.instanceId);
    expect(task).toBeTruthy();
    await api(request, c, 'DIR', 'p115-approver', 'post', `/workflow/tasks/${task.id}/act`, { action, comment });
  };
  await act('return', 'Please explain the grade rule');
  await page.reload();
  await page.getByTestId('designer-type').selectOption('ORG_DESIGNATION');
  await expect(page.getByTestId('designer-history')).toContainText('Rejected');
  await expect(page.getByTestId('designer-pending')).toHaveCount(0);
  await page.getByLabel('Label of name').fill('Designation name');
  await page.getByLabel('grade is required').check();
  await page.getByTestId('designer-reason').fill('Grade is mandatory for the pay structure');
  await page.getByTestId('designer-send').click();
  await expect(page.getByTestId('designer-sent')).toBeVisible();
  await expect(page.getByTestId('designer-pending')).toBeVisible();
  await act('approve', 'Checked');
  await page.reload();
  await page.getByTestId('designer-type').selectOption('ORG_DESIGNATION');
  await expect(page.getByTestId('designer-scope')).toContainText('Version 2 is in force');
  await expect(page.getByLabel('Label of name')).toHaveValue('Designation name');
  await expect(page.getByLabel('grade is required')).toBeChecked();
  t = (await api(request, c, 'SYSADM', maker, 'get', '/xl/designer')).types.find((x) => x.code === 'ORG_DESIGNATION');
  expect(t.history.map((h) => [h.version, h.status])).toEqual([[2, 'ACTIVE'], [1, 'REJECTED']]);

  // an unrelated requester, and the company flag
  const emp = await as(browser, info, c, 'EMP', 'p115-employee', '/admin/import-templates');
  await expect(emp.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(emp)).locator('a[href="/admin/import-templates"]')).toHaveCount(0);
  await api(request, c, 'SYSADM', 'fixture-admin', 'patch', '/core/feature-flags/ff.eng.p0413', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify Import Template Designer access' });
  await page.goto('/admin/import-templates');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/admin/import-templates"]')).toHaveCount(0);
});
