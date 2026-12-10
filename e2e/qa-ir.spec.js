import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';
import { DatabaseSync } from 'node:sqlite';
import { evidence } from './output.js';

const H = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}` });
function watch(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|status of (400|401|403|404|409|410|422|429)|WebSocket|socket\.io|ERR_INTERNET_DISCONNECTED|Cannot reach the server|net::ERR/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const api = async (request, c, roles, user, method, path, data) => { const res = await request[method](`/api/v1${path}`, { headers: H(roles, c, user), data }); expect(res.status(), `${method} ${path}: ${await res.text()}`).toBeLessThan(300); return (await res.json()).data; };
async function company(request, code) {
  const id = (await api(request, 1, 'SYSADM', 'e2e-setup', 'post', '/iam/org/companies', { code, legalName: `${code} Infra Pvt Ltd`, shortName: code })).id;
  const get = await request.get('/api/v1/core/company-settings', { headers: H('SYSADM', id, 'e2e-setup') }); const version = get.ok() ? (await get.json()).data?.version : undefined;
  await api(request, id, 'SYSADM', 'e2e-setup', 'put', '/core/company-settings', { legalName: `${code} Infra Pvt Ltd`, reason: 'initial set-up', ...(version ? { version } : {}) });
  await api(request, id, 'SYSADM', 'e2e-setup', 'post', '/core/financial-years', { startDate: '2026-04-01' }); return id;
}
const open = async (browser, info, c, roles, user, path) => {
  const { baseURL, viewport, hasTouch } = info.project.use; const context = await browser.newContext({ baseURL, viewport, hasTouch, acceptDownloads: true }); const page = await context.newPage();
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user, roles, company: String(c) }); await page.goto(path); return { page, context };
};
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
// Part 18.02 in the browser (development-header mode, port 3100): an ITP hold point is requested from the phone layout, approved by the quality engineer and released; a witness point is rejected with a reason and shows the re-inspection link;
// the rejection analysis counts it. Desktop and mobile.
const OUT = evidence('docs/erp/screenshots/qa-ir');
const shot = async (page, name, info) => page.screenshot({ path: `${OUT}/${info.project.name}-${name}.png`, fullPage: true });
function fill(db, table, vals) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all(); const sql = db.prepare('SELECT sql FROM sqlite_master WHERE name = ?').get(table).sql; const names = []; const params = [];
  const first = (name) => { const m = new RegExp(`CHECK \\(${name} IN \\(([^)]*)\\)\\)`).exec(sql); return m ? m[1].split(',')[0].trim().replace(/^'|'$/g, '') : null; };
  for (const c of cols) { if (c.name === 'id') continue; if (c.name in vals) { names.push(c.name); params.push(vals[c.name]); } else if (c.notnull && c.dflt_value == null) { names.push(c.name); params.push(first(c.name) ?? (/INT|REAL|NUM/i.test(c.type) ? 1 : `x${Math.random().toString(36).slice(2, 8)}`)); } }
  return Number(db.prepare(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(...params).lastInsertRowid);
}
async function seed(c, t) {
  const db = new DatabaseSync('data/e2e.sqlite'); db.exec('PRAGMA busy_timeout = 8000;'); db.exec('PRAGMA foreign_keys = OFF;');
  for (const [n, roles] of [['se', ['SE']], ['qe', ['QCE']], ['qm', ['QCMGR']], ['q2', ['QCE']]]) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, `${t}-${n}`, `${t}-${n}`, JSON.stringify(roles), `${t}-${n}@example.com`);
  const T = t.toUpperCase(); const A = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, ?, 'BUILDING', 'ACTIVE')").run(c, `${T}-A`, 'Tower A').lastInsertRowid);
  const B = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, ?, 'BUILDING', 'ACTIVE')").run(c, `${T}-B`, 'Empty project').lastInsertRowid);
  const sch = fill(db, 'plan_schedules', { company_id: c, org_project_id: A, status: 'APPROVED', doc_no: `SCH/${T}` }); const a1 = fill(db, 'plan_activities', { company_id: c, schedule_id: sch, code: `${T}-1`, name: 'Footing concrete', duration_days: 5 }); const a2 = fill(db, 'plan_activities', { company_id: c, schedule_id: sch, code: `${T}-2`, name: 'Column concrete', duration_days: 5 });
  fill(db, 'plan_dependencies', { company_id: c, schedule_id: sch, pred_id: a1, succ_id: a2 }); db.close(); return { u: (k) => `${t}-${k}`, T, A, B, a1, a2 };
}
const decide = async (browser, info, c, role, user, url, act, pick) => { const a = await open(browser, info, c, role, user, url); await expect(a.page.getByTestId('qa-ir-object')).toBeVisible(); if (pick) await a.page.getByTestId('ir-reason').selectOption(pick); await expect(a.page.getByTestId('qa-decide')).toBeVisible(); if (act !== 'qa-approve') await a.page.getByTestId('qa-comment').fill('Honeycombing at the corner'); await a.page.getByTestId(act).click(); await expect(a.page.getByTestId('qa-note')).toBeVisible(); await a.context.close(); };
test('Quality: an inspection request releases a hold point; a rejection keeps its reason and asks for a re-inspection', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const t = `r${info.project.name === 'mobile' ? 'm' : 'd'}${Date.now().toString(36).slice(-4)}`; const c = await company(request, t.toUpperCase()); const s = await seed(c, t);
  const q = (path, method = 'get', data) => api(request, c, 'QCE', s.u('qe'), method, path, data); const qm = (path, method = 'get', data) => api(request, c, 'QCMGR', s.u('qm'), method, path, data);
  const itp = await q('/qa/itps', 'post', { code: 'ITP-RCC', title: 'RCC footing', activityType: 'RCC', steps: [{ code: 'S1', seq: 1, description: 'Check formwork and cover', pointType: 'HOLD' }, { code: 'S2', seq: 2, description: 'Witness slump', pointType: 'WITNESS' }] });
  await q(`/qa/itps/${itp.id}/submit`, 'post'); const inst = (await request.get('/api/v1/workflow/tasks?mine=assigned', { headers: H('QCMGR', c, s.u('qm')) })).ok(); expect(inst).toBeTruthy();
  const tasks = (await (await request.get('/api/v1/workflow/tasks?mine=assigned', { headers: H('QCMGR', c, s.u('qm')) })).json()).data.rows; await api(request, c, 'QCMGR', s.u('qm'), 'post', `/workflow/tasks/${tasks[0].id}/act`, { action: 'approve' }); await q(`/qa/itps/${itp.id}/apply`, 'post', { projectId: s.A, activityIds: [s.a1] });
  const se = await open(browser, info, c, 'SE', s.u('se'), '/qa/inspection-requests/new'); const p = se.page; const errors = watch(p);
  await expect(p.getByTestId('qa-ir-raise')).toBeVisible();
  await expect((await menu(p)).locator('a[href="/qa/inspection-requests/new"]')).toHaveCount(1);
  if (info.project.name === 'mobile') await p.getByTestId('bottom-more').click();
  await p.getByTestId('irr-send').click();
  await expect(p.getByTestId('error-summary')).toBeFocused();
  await p.getByTestId('error-summary').getByRole('link', { name: /^Project:/ }).click();
  await expect(p.getByTestId('irr-project')).toBeFocused();
  await p.getByTestId('irr-project').selectOption(String(s.A));
  await p.getByTestId('irr-point').selectOption({ index: 1 });
  await p.getByTestId('irr-date').fill('2020-01-01');
  await p.getByTestId('irr-send').click();
  await expect(p.getByTestId('error-summary')).toContainText('in the past');
  const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  await p.getByTestId('irr-date').fill(today);
  await noOverflow(p);
  expect((await p.getByTestId('irr-send').boundingBox()).height).toBeGreaterThanOrEqual(44);
  await expect(p.getByTestId('error-summary')).toHaveCount(0);
  await p.evaluate(() => window.scrollTo(0, 0));
  await shot(p, '1-raise', info);
  const keys = [];
  await p.route('**/api/v1/qa/inspection-requests', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    keys.push(route.request().headers()['idempotency-key']);
    if (keys.length > 1) return route.continue();
    const res = await route.fetch();
    expect(res.status()).toBe(201);
    await route.abort();
  });
  await p.getByTestId('irr-send').click();
  await expect(p.getByTestId('error-summary')).toBeVisible();
  await expect(p.getByTestId('irr-date')).toHaveValue(today);
  await p.getByTestId('irr-send').click();
  await expect(p.getByTestId('qa-ir-object')).toHaveAttribute('data-status', 'SUBMITTED', { timeout: 20_000 }); const url1 = p.url().replace(/^https?:\/\/[^/]+/, '');
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
  await p.unroute('**/api/v1/qa/inspection-requests');
  const gate0 = await q(`/qa/hold-points/check?activityId=${s.a2}`); expect(gate0.eligible).toBe(false);
  await decide(browser, info, c, 'QCE', s.u('q2'), url1, 'qa-approve', null); await p.reload(); await expect(p.getByTestId('qa-ir-object')).toHaveAttribute('data-result', 'APPROVED'); await noOverflow(p); await shot(p, '2-approved', info);
  expect((await q(`/qa/hold-points/check?activityId=${s.a2}`)).eligible).toBe(true);
  await p.goto('/qa/inspection-requests/new'); await p.getByTestId('irr-project').selectOption(String(s.A)); await p.getByTestId('irr-point').selectOption({ index: 1 }); await p.getByTestId('irr-send').click(); await expect(p.getByTestId('qa-ir-object')).toHaveAttribute('data-status', 'SUBMITTED', { timeout: 20_000 }); const url2 = p.url().replace(/^https?:\/\/[^/]+/, '');
  await decide(browser, info, c, 'QCE', s.u('q2'), url2, 'qa-reject', 'WORKMANSHIP'); await p.reload(); await expect(p.getByTestId('qa-ir-object')).toHaveAttribute('data-result', 'REJECTED'); await expect(p.getByTestId('ir-needs-reinspection')).toBeVisible(); await noOverflow(p); await shot(p, '3-rejected', info);
  const rejectedId = new URL(url2, 'http://localhost').searchParams.get('id');
  await p.getByTestId('ir-needs-reinspection').getByRole('link').click();
  await expect(p.getByTestId('irr-project')).toHaveValue(String(s.A));
  await expect(p.getByTestId('irr-rejected')).toHaveValue(rejectedId);
  await expect(p.getByTestId('irr-description')).toHaveValue('');
  await p.getByTestId('irr-send').click();
  await expect(p.getByTestId('qa-ir-object')).toHaveAttribute('data-status', 'SUBMITTED', { timeout: 20_000 });
  await expect(p.getByTestId('ir-reinspection-of').getByRole('link')).toHaveAttribute('href', url2);
  expect((await q(`/qa/inspection-requests/${rejectedId}`)).status).toBe('REJECTED');
  await p.goto('/qa/inspection-requests'); await expect(p.getByTestId('qa-irs')).toBeVisible(); await noOverflow(p); await shot(p, '4-register', info);
  const register = await open(browser, info, c, 'QCMGR', s.u('qm'), '/qa/inspection-requests');
  const list = register.page.getByTestId('list-qa.inspection_requests');
  const search = list.getByRole('searchbox');
  const found = await q(`/qa/inspection-requests/${new URL(url1, 'http://localhost').searchParams.get('id')}`);
  await search.fill('no matching inspection request');
  await expect(list.getByTestId('list-count')).toHaveText('(0)');
  await search.fill(found.docNo);
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  await expect(list.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  if (info.project.name === 'mobile') {
    await expect(list.getByTestId('list-cards')).toBeVisible();
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await register.page.keyboard.press('Escape');
    await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
  }
  await list.locator(`a[href="${url1}"]`).click();
  await expect(register.page.getByTestId('qa-ir-object')).toHaveAttribute('data-result', 'APPROVED');
  await register.page.goBack();
  await expect(search).toHaveValue(found.docNo);
  await list.getByTestId('export-menu').locator('summary').click();
  const csvAction = list.getByRole('button', { name: 'CSV' });
  if (info.project.name === 'mobile') {
    const action = await csvAction.boundingBox();
    const dock = await register.page.getByTestId('bottom-nav').boundingBox();
    expect(action.height).toBeGreaterThanOrEqual(44);
    expect(action.y + action.height).toBeLessThanOrEqual(dock.y);
    await noOverflow(register.page);
  }
  const [filtered] = await Promise.all([
    register.page.waitForEvent('download', { timeout: 20_000 }),
    csvAction.click({ timeout: 15_000 }),
  ]);
  expect(await readFile(await filtered.path(), 'utf8')).toContain(found.docNo);
  await expect(list.getByTestId('list-notice')).toContainText('Exported 1 rows');
  const report = register.page.getByTestId('ir-export');
  await register.page.route('**/qa/inspection-requests/export', route => route.abort('internetdisconnected'));
  await report.click();
  await expect(register.page.getByText('The file could not be downloaded.')).toBeVisible();
  await register.page.unroute('**/qa/inspection-requests/export');
  const [csv] = await Promise.all([register.page.waitForEvent('download', { timeout: 20_000 }), report.click({ timeout: 15_000 })]);
  expect(await readFile(await csv.path(), 'utf8')).toContain(found.docNo);
  await noOverflow(register.page);

  const denied = await open(browser, info, c, 'CFO', 'qa-denied', '/qa/inspection-requests');
  await expect(denied.page.getByTestId('no-permission')).toContainText('qa.inspection_request.view');
  await denied.page.goto('/qa/inspection-requests/new');
  await expect(denied.page.getByTestId('no-permission')).toContainText('qa.inspection_request.create');
  const deniedMenu = await menu(denied.page);
  await expect(deniedMenu.locator('a[href="/qa/inspection-requests"], a[href="/qa/inspection-requests/new"]')).toHaveCount(0);
  await denied.page.goto('/qa/ir-analysis');
  await expect(denied.page.getByTestId('no-permission')).toContainText('qa.inspection_request.view');
  await denied.context.close();

  await p.goto('/qa/inspection-requests/new');
  await p.getByTestId('irr-project').selectOption(String(s.A));
  await p.getByTestId('irr-activity').selectOption(String(s.a2));
  await p.getByTestId('irr-description').fill('Verify the column installation');
  const [adhoc] = await Promise.all([
    p.waitForResponse((response) => response.url().endsWith('/api/v1/qa/inspection-requests') && response.request().method() === 'POST'),
    p.getByTestId('irr-send').click(),
  ]);
  expect(adhoc.status()).toBe(201);
  await expect(p.getByTestId('qa-ir-object')).toHaveAttribute('data-status', 'SUBMITTED', { timeout: 20_000 });

  const qmPage = await open(browser, info, c, 'QCMGR', s.u('qm'), '/qa/ir-analysis'); await expect(qmPage.page.getByTestId('qa-ir-analysis')).toBeVisible(); await expect(qmPage.page.getByTestId('ira-reason-row').first()).toContainText('Workmanship'); await noOverflow(qmPage.page); await shot(qmPage.page, '5-analysis', info);
  const analysisReport = qmPage.page.getByTestId('qa-ir-analysis');
  await expect((await menu(qmPage.page)).locator('a[href="/qa/ir-analysis"]')).toHaveCount(1);
  if (info.project.name === 'mobile') await qmPage.page.getByTestId('bottom-more').click();
  const emptyProjectPath = `**/api/v1/qa/ir-analysis?projectId=${s.B}`;
  await qmPage.page.route(emptyProjectPath, route => route.abort('internetdisconnected'));
  await analysisReport.getByTestId('ira-project').selectOption(String(s.B));
  await expect(analysisReport.getByTestId('error-state')).toBeVisible();
  await qmPage.page.unroute(emptyProjectPath);
  await analysisReport.getByTestId('error-state').getByRole('button').click();
  await expect(analysisReport.getByTestId('ira-total').locator('.tile-value')).toHaveText('0');
  await expect(analysisReport.getByText('No requests decided yet.')).toBeVisible();
  await analysisReport.getByTestId('ira-project').selectOption(String(s.A));
  const data = await qm(`/qa/ir-analysis?projectId=${s.A}`);
  await expect(analysisReport.getByTestId('ira-total').locator('.tile-value')).toHaveText(String(data.total));
  await expect(analysisReport.getByTestId('ira-rejected').locator('.tile-value')).toHaveText(String(data.rejected));
  await analysisReport.getByTestId('ira-rejected').getByRole('link').click();
  await expect(qmPage.page.getByTestId('list-count')).toHaveText(`(${data.rejected})`);
  expect(new URL(qmPage.page.url()).searchParams.get('filter[project]')).toBeTruthy();
  await qmPage.page.goBack();
  await expect(analysisReport.getByTestId('ira-project')).toHaveValue(String(s.A));
  await api(request, c, 'SYSADM', 'flag-admin', 'patch', '/core/feature-flags/ff.qa.p1802', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify the inspection request rollout',
  });
  for (const path of ['/qa/inspection-requests', '/qa/inspection-requests/new', '/qa/ir-analysis']) {
    await p.goto(path);
    await expect(p.getByTestId('flag-off')).toBeVisible();
  }
  await expect((await menu(p)).locator('a[href="/qa/inspection-requests"], a[href="/qa/inspection-requests/new"]')).toHaveCount(0);
  expect(errors, errors.join('\n')).toEqual([]); void qm;
});
