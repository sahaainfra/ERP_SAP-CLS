import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

const H = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}` });
function watch(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|status of (400|401|403|404|409|410|422|429)|WebSocket|socket\.io|ERR_INTERNET_DISCONNECTED|Cannot reach the server|net::ERR/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}
async function retryList(page, path) {
  const endpoint = '**/api/v1' + path + '?*';
  await page.route(endpoint, route => route.abort('internetdisconnected'));
  await page.goto(path);
  const error = page.getByTestId('error-state');
  await expect(error).toBeVisible();
  await page.unroute(endpoint);
  await error.getByRole('button').click();
  await expect(page.getByTestId('list-count')).toBeVisible();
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
// Part 18.03 in the browser (development-header mode, port 3100): cement waits in the inspection stock; a test of 40 bags fails and is rejected, a test of 60 bags passes and is released; the equipment is calibrated, the compliance report and
// the catalogue are opened. Desktop and mobile.
const OUT = evidence('docs/erp/screenshots/qa-tests');
const shot = async (page, name, info) => page.screenshot({ path: `${OUT}/${info.project.name}-${name}.png`, fullPage: true });
const iso = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
async function seed(c, t) {
  const db = new DatabaseSync('data/e2e.sqlite'); db.exec('PRAGMA busy_timeout = 8000;'); db.exec('PRAGMA foreign_keys = OFF;');
  for (const [n, roles] of [['sk', ['SK']], ['sm', ['STOREMGR']], ['s2', ['STOREMGR']], ['qe', ['QCE']], ['q2', ['QCE']], ['qm', ['QCMGR']]]) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, `${t}-${n}`, `${t}-${n}`, JSON.stringify(roles), `${t}-${n}@example.com`);
  const T = t.toUpperCase(); const A = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, ?, 'BUILDING', 'ACTIVE')").run(c, `${T}-A`, 'Tower A').lastInsertRowid);
  const B = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower B', 'BUILDING', 'ACTIVE')").run(c, T + '-B').lastInsertRowid);
  const site = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Site 1', 'ACTIVE')").run(c, A, `${T}-S1`).lastInsertRowid);
  const cat = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, ?, 'Cement', 'CEM', '[]', '[]', 'PROCMGR', 'ACTIVE')").run(c, `CEM${T}`).lastInsertRowid);
  const item = Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, stock_tracked, batch_tracked) VALUES (?, ?, 'Cement OPC 53', 'MATERIAL', ?, 'bag', '2026-01-01', 'ACTIVE', 1, 0)").run(c, `CEM-${T}`, cat).lastInsertRowid);
  const vendor = Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, 'Cement Ltd', 'Cement', 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'test')").run(c, `V-${T}`).lastInsertRowid);
  const po = Number(db.prepare("INSERT INTO proc_purchase_orders (company_id, doc_no, doc_date, org_project_id, po_site_id, vendor_id, status, requested_by, created_by) VALUES (?, ?, ?, ?, ?, ?, 'APPROVED', 'xic1', 'test')").run(c, `PO/${T}`, iso(-1), A, site, vendor).lastInsertRowid);
  const pol = Number(db.prepare("INSERT INTO proc_po_lines (company_id, po_id, line_no, item_id, description, qty, uom, rate, balance_qty, created_by) VALUES (?, ?, 1, ?, 'Line', 100000, 'bag', 4000, 100000, 'test')").run(c, po, item).lastInsertRowid);
  db.close(); return { u: (k) => `${t}-${k}`, T, A, B, site, po, pol, item };
}
const wfAct = async (request, c, role, user, instanceId, action = 'approve') => { const tasks = (await (await request.get('/api/v1/workflow/tasks?mine=assigned', { headers: H(role, c, user) })).json()).data.rows; const task = tasks.find((x) => x.instance.id === instanceId); expect(task, `${user} has the task`).toBeTruthy(); await api(request, c, role, user, 'post', `/workflow/tasks/${task.id}/act`, { action }); };
const decide = async (browser, info, c, user, url, act) => { const a = await open(browser, info, c, 'QCE', user, url); await expect(a.page.getByTestId('qa-decide')).toBeVisible(); await a.page.getByTestId(act).click(); await expect(a.page.getByTestId('qa-note')).toBeVisible(); await a.context.close(); };
test('Quality: receiving inspection, a failed and a passed test, calibration, compliance and the catalogue', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const t = `t${info.project.name === 'mobile' ? 'm' : 'd'}${Date.now().toString(36).slice(-4)}`; const c = await company(request, t.toUpperCase()); const s = await seed(c, t);
  const sm = (m, path, d) => api(request, c, 'STOREMGR', s.u('sm'), m, path, d); const store = await sm('post', '/inv/stores', { code: `${s.T}-ST`, name: 'Site store', type: 'SITE_STORE', projectId: s.A, siteId: s.site, keepers: [s.u('sk')] }); const ss = await sm('post', `/inv/stores/${store.id}/submit`); await wfAct(request, c, 'STOREMGR', s.u('s2'), ss.workflowInstanceId);
  const empty = await open(browser, info, c, 'QCE', s.u('qe'), '/qa/receiving');
  await expect(empty.page.getByText('Nothing is waiting for inspection')).toBeVisible();
  await empty.page.route('**/api/v1/qa/receiving', route => route.abort('internetdisconnected'));
  await empty.page.reload();
  await expect(empty.page.getByTestId('error-state')).toBeVisible();
  await empty.page.unroute('**/api/v1/qa/receiving');
  await empty.page.getByTestId('error-state').getByRole('button').click();
  await expect(empty.page.getByText('Nothing is waiting for inspection')).toBeVisible();
  await empty.context.close();
  const g = await api(request, c, 'SK', s.u('sk'), 'post', '/inv/grns', { storeId: store.id, poId: s.po, lines: [{ poLineId: s.pol, receivedQty: 100, inspectionRequired: true }] }); const gs = await api(request, c, 'SK', s.u('sk'), 'post', `/inv/grns/${g.id}/submit`); await wfAct(request, c, 'STOREMGR', s.u('sm'), gs.workflowInstanceId);
  await api(request, c, 'QCMGR', s.u('qm'), 'post', '/qa/test-catalogue', { code: 'CEM-STR', name: 'Cement compressive strength', standard: 'IS 269', materialItemId: s.item, parameters: [{ code: 'STR28', name: 'Compressive strength', unit: 'MPa', min: 53, max: null }], freqBasis: 'QTY', freqQty: 50, freqUom: 'bag', labType: 'SITE' });
  await api(request, c, 'QCE', s.u('qe'), 'post', '/qa/lab-equipment', { code: `UTM-${s.T}`, name: 'Compression machine', projectId: s.A, lastCalibrated: iso(-20), intervalDays: 365 });
  const qe = await open(browser, info, c, 'QCE', s.u('qe'), '/qa/receiving'); const p = qe.page; const errors = watch(p);
  await expect(p.getByTestId('qa-receiving')).toBeVisible(); await expect(p.getByTestId('rcv-row')).toHaveCount(1); await noOverflow(p); await shot(p, '1-receiving', info);
  await expect(p.getByTestId('qa-receiving').getByRole('status')).toContainText('Receipt lines shown: 1');
  await expect(p.getByTestId('rcv-row')).toContainText('100 bag');
  expect((await p.getByRole('link', { name: 'Request test' }).boundingBox()).height).toBeGreaterThanOrEqual(44);
  const qaMenuEntries = 'a[href="/qa/test-compliance"], a[href="/qa/lab-equipment"], a[href="/qa/test-catalogue"]';
  const nav = await menu(p);
  await expect(nav.locator(qaMenuEntries)).toHaveCount(3);
  await expect(nav.locator('a[href="/qa/receiving"], a[href="/qa/test-requests"]')).toHaveCount(2);
  if (info.project.name === 'mobile') await p.getByTestId('bottom-more').click();
  const viewer = await open(browser, info, c, 'SK', s.u('sk'), '/qa/receiving');
  await expect(viewer.page.getByTestId('rcv-row')).toHaveCount(1);
  await expect(viewer.page.getByRole('link', { name: 'Request test' })).toHaveCount(0);
  await viewer.page.goto('/qa/test-requests');
  await expect(viewer.page.getByTestId('list-count')).toHaveText('(0)');
  await expect(viewer.page.getByTestId('tr-export')).toHaveCount(0);
  await viewer.page.goto('/qa/test-requests?new=1');
  await expect(viewer.page.getByTestId('no-permission')).toContainText('qa.test_request.create');
  await viewer.context.close();
  const runTest = async (lot, value, ref, expected, extra) => {
    await p.goto('/qa/receiving'); await p.getByTestId('rcv-row').first().getByRole('link', { name: /.+/ }).last().click(); await expect(p.getByTestId('qa-test-new')).toBeVisible(); await p.getByTestId('trn-test').selectOption({ index: 1 }); await p.getByTestId('trn-lot').fill(String(lot)); await p.getByTestId('trn-sample').fill(ref); await p.getByTestId('trn-create').click();
    await expect(p.getByTestId('qa-test-object')).toBeVisible(); const url = p.url().replace(/^https?:\/\/[^/]+/, ''); await p.getByTestId('tr-visual').check(); await p.getByTestId('tr-docs').check(); await p.getByTestId('tr-value-STR28').fill(String(value)); await p.getByTestId('tr-equipment-STR28').selectOption({ index: 1 }); await p.getByTestId('tr-save').click();
    await expect(p.getByTestId('qa-test-object')).toHaveAttribute('data-result', expected); await noOverflow(p); if (extra) await extra(); await p.getByTestId('qa-submit').click(); await expect(p.getByTestId('qa-test-object')).toHaveAttribute('data-status', 'SUBMITTED'); return url;
  };
  const u1 = await runTest(40, 45, 'S-1', 'FAIL', async () => { await shot(p, '2-failed', info); }); await decide(browser, info, c, s.u('q2'), u1, 'qa-approve'); await p.goto(u1); await expect(p.getByTestId('qa-test-object')).toHaveAttribute('data-outcome', 'REJECTED');
  const u2 = await runTest(60, 55.5, 'S-2', 'PASS'); await decide(browser, info, c, s.u('q2'), u2, 'qa-approve'); await p.goto(u2); await expect(p.getByTestId('qa-test-object')).toHaveAttribute('data-outcome', 'ACCEPTED'); await shot(p, '3-passed', info);
  await p.goto('/qa/test-compliance'); await expect(p.getByTestId('tc-row')).toHaveCount(1); await expect(p.getByTestId('tc-row')).toHaveAttribute('data-status', 'OK'); await noOverflow(p); await shot(p, '4-compliance', info);
  const projectFilter = p.getByTestId('tc-project');
  await p.route('**/test-compliance?*', route => route.abort('internetdisconnected'));
  await projectFilter.selectOption(String(s.A));
  await expect(p.getByTestId('error-state')).toBeVisible();
  await expect(projectFilter).toHaveValue(String(s.A));
  await p.unroute('**/test-compliance?*');
  await p.getByTestId('error-state').getByRole('button').click();
  await expect(p.getByTestId('tc-row')).toHaveCount(1);
  const cells = await p.getByTestId('tc-row').locator('th,td').allTextContents();
  expect(cells.slice(4, 7)).toEqual(['2', '2', '0']);
  const [reportFile] = await Promise.all([p.waitForEvent('download'), p.getByTestId('tc-export').click()]);
  const reportCsv = await readFile(await reportFile.path(), 'utf8');
  expect(reportCsv.replaceAll('"', '')).toContain([cells[0], cells[1], cells[2], parseFloat(cells[3]), ...cells.slice(4, 7), 'OK'].join(','));
  await projectFilter.selectOption(String(s.B));
  await expect(p.getByText('No test has a frequency rule in use')).toBeVisible();
  await expect(p.getByTestId('tc-row')).toHaveCount(0);
  await api(request, c, 'QCE', s.u('qe'), 'post', '/qa/lab-equipment', { code: 'SIEVE', name: 'Sieve', projectId: s.A, lastCalibrated: iso(-10), intervalDays: 365 });
  await retryList(p, '/qa/lab-equipment'); await noOverflow(p); await expect(p.getByTestId('qa-equipment')).toBeVisible(); await expect(p.getByRole('link', { name: new RegExp(`UTM-${s.T}`) }).first()).toBeVisible(); await shot(p, '5-register', info);
  const equipmentSearch = p.getByTestId('qa-equipment').getByRole('searchbox');
  await equipmentSearch.fill('missing-machine');
  await expect(p.getByTestId('list-count')).toHaveText('(0)');
  await equipmentSearch.fill('UTM');
  await expect(p.getByTestId('list-count')).toHaveText('(1)');
  const [equipmentFile] = await Promise.all([p.waitForEvent('download'), p.getByTestId('le-export').click()]);
  const equipmentCsv = await readFile(await equipmentFile.path(), 'utf8');
  expect(equipmentCsv).toContain('Compression machine');
  expect(equipmentCsv).not.toContain('SIEVE');
  await p.getByRole('link', { name: new RegExp(`UTM-${s.T}`) }).first().click(); await expect(p.getByTestId('qa-equipment-object')).toHaveAttribute('data-calibration', 'OK'); await p.getByTestId('le-go').click(); await expect(p.getByTestId('le-note')).toBeVisible(); await noOverflow(p); await shot(p, '5-equipment', info);
  await p.goBack();
  await expect(equipmentSearch).toHaveValue('UTM');
  await retryList(p, '/qa/test-catalogue');
  await noOverflow(p);
  const catalogueSearch = p.getByTestId('qa-catalogue').getByRole('searchbox');
  await catalogueSearch.fill('unlisted-test');
  await expect(p.getByTestId('list-count')).toHaveText('(0)');
  await catalogueSearch.fill('CEM-STR');
  await expect(p.getByTestId('list-count')).toHaveText('(1)');
  const catalogueLink = p.getByRole('link', { name: /CEM-STR/ }).first();
  await catalogueLink.focus();
  await expect(catalogueLink).toBeFocused();
  await catalogueLink.press('Enter');
  await expect(p.getByTestId('cat-name')).toBeDisabled();
  await expect(p.getByTestId('cat-save')).toHaveCount(0);
  await p.goBack();
  await expect(catalogueSearch).toHaveValue('CEM-STR');
  const qm = await open(browser, info, c, 'QCMGR', s.u('qm'), '/qa/test-catalogue'); await expect(qm.page.getByTestId('qa-catalogue')).toBeVisible(); await expect(qm.page.getByText('CEM-STR', { exact: true }).first()).toBeVisible(); await shot(qm.page, '6-register', info); await qm.page.goto('/qa/test-catalogue?new=1'); await expect(qm.page.getByTestId('qa-catalogue-editor')).toBeVisible(); await noOverflow(qm.page); await shot(qm.page, '6-catalogue', info);
  await p.goto('/qa/test-requests'); await expect(p.getByTestId('qa-tests')).toBeVisible(); await expect(p.locator('a[href*="/qa/test-requests?id="]').first()).toBeVisible(); await shot(p, '7-register', info);
  const list = p.getByTestId('list-qa.test_requests');
  const search = list.getByRole('searchbox');
  await expect(list.getByTestId('list-count')).toHaveText('(2)');
  await search.fill('absent-sample');
  await expect(list.getByTestId('list-count')).toHaveText('(0)');
  await search.fill('S-1');
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  await list.locator(`a[href="${u1}"]`).click();
  await expect(p.getByTestId('qa-test-object')).toHaveAttribute('data-outcome', 'REJECTED');
  await p.goBack();
  await expect(search).toHaveValue('S-1');
  await list.getByTestId('export-menu').locator('summary').click();
  const [filtered] = await Promise.all([p.waitForEvent('download'), list.getByRole('button', { name: 'CSV' }).click()]);
  const filteredCsv = await readFile(await filtered.path(), 'utf8');
  await expect(list.getByTestId('list-notice')).toContainText('Exported 1 rows');
  expect(filteredCsv).toContain('S-1');
  expect(filteredCsv).not.toContain('S-2');
  const csv = p.getByTestId('tr-export');
  await p.route('**/qa/test-requests/export', route => route.abort('internetdisconnected'));
  await csv.click();
  await expect(p.getByText('The file could not be downloaded.')).toBeVisible();
  await p.unroute('**/qa/test-requests/export');
  const [download] = await Promise.all([p.waitForEvent('download'), csv.click()]);
  const register = await readFile(await download.path(), 'utf8');
  expect(register).toContain('S-1');
  expect(register).toContain('S-2');
  await p.goto('/qa/receiving');
  const closedLine = p.getByTestId('rcv-row');
  await expect(closedLine).toContainText('0 bag');
  await expect(closedLine).toContainText('0 / 2');
  await expect(closedLine.getByRole('link', { name: 'Request test' })).toHaveCount(0);
  const denied = await open(browser, info, c, 'CFO', 'denied', '/qa/receiving');
  for (const path of ['/qa/receiving', '/qa/test-requests', '/qa/test-compliance', '/qa/lab-equipment', '/qa/test-catalogue']) {
    await denied.page.goto(path);
    await expect(denied.page.getByTestId('no-permission')).toBeVisible();
  }
  await expect((await menu(denied.page)).locator(qaMenuEntries)).toHaveCount(0);
  await expect((await menu(denied.page)).locator('a[href="/qa/receiving"], a[href="/qa/test-requests"]')).toHaveCount(0);
  await api(request, c, 'SYSADM', 'flag-admin', 'patch', '/core/feature-flags/ff.qa.p1803', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify the receiving and test register rollout',
  });
  for (const path of ['/qa/receiving', '/qa/test-requests', '/qa/test-compliance', '/qa/lab-equipment', '/qa/test-catalogue']) {
    await p.goto(path);
    await expect(p.getByTestId('flag-off')).toBeVisible();
  }
  await expect((await menu(p)).locator(qaMenuEntries)).toHaveCount(0);
  await expect((await menu(p)).locator('a[href="/qa/receiving"], a[href="/qa/test-requests"]')).toHaveCount(0);
  expect(errors, errors.join('\n')).toEqual([]);
});
