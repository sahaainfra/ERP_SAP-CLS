import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { closeMenu, menu } from './shell-helpers.js';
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
// After a long UI flow the connection can reset on the first read. Playwright
// retries ECONNRESET only, never HTTP errors. Do not replay inspection writes.
async function readInspections(request, companyId, user, query = '') {
  const res = await request.get(`/api/v1/qa/inspections${query}`, {
    headers: H('QCE', companyId, user),
    maxRetries: 1,
  });
  expect(res.status()).toBe(200);
  const { data } = await res.json();
  expect(Array.isArray(data)).toBe(true);
  return data;
}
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
// Part 18.01 in the browser (development-header mode, port 3100): a checklist template is designed with a numeric tolerance and a photo-required question, previewed, sent and approved; an ITP is made, approved and applied to an activity;
// an inspection is performed on the phone layout with an out-of-tolerance reading and a photograph, sent, and approved by the quality control manager. Desktop and mobile.
const OUT = evidence('docs/erp/screenshots/qa-inspect');
const shot = async (page, name, info) => page.screenshot({ path: `${OUT}/${info.project.name}-${name}.png`, fullPage: true });
function fill(db, table, vals) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all(); const sql = db.prepare('SELECT sql FROM sqlite_master WHERE name = ?').get(table).sql; const names = []; const params = [];
  const first = (name) => { const m = new RegExp(`CHECK \\(${name} IN \\(([^)]*)\\)\\)`).exec(sql); return m ? m[1].split(',')[0].trim().replace(/^'|'$/g, '') : null; };
  for (const c of cols) { if (c.name === 'id') continue; if (c.name in vals) { names.push(c.name); params.push(vals[c.name]); } else if (c.notnull && c.dflt_value == null) { names.push(c.name); params.push(first(c.name) ?? (/INT|REAL|NUM/i.test(c.type) ? 1 : `x${Math.random().toString(36).slice(2, 8)}`)); } }
  return Number(db.prepare(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(...params).lastInsertRowid);
}
async function seed(c, t) {
  const db = new DatabaseSync('data/e2e.sqlite'); db.exec('PRAGMA busy_timeout = 8000;'); db.exec('PRAGMA foreign_keys = OFF;');
  for (const [n, roles] of [['qe', ['QCE']], ['qm', ['QCMGR']]]) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, `${t}-${n}`, `${t}-${n}`, JSON.stringify(roles), `${t}-${n}@example.com`);
  const T = t.toUpperCase(); const A = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, ?, 'BUILDING', 'ACTIVE')").run(c, `${T}-A`, 'Tower A').lastInsertRowid);
  const site = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name) VALUES (?, ?, ?, 'Site 1')").run(c, A, `${T}-S1`).lastInsertRowid);
  const sch = fill(db, 'plan_schedules', { company_id: c, org_project_id: A, status: 'APPROVED', doc_no: `SCH/${T}` }); fill(db, 'plan_activities', { company_id: c, schedule_id: sch, code: `${T}-1`, name: 'Footing concrete', duration_days: 5 });
  db.close(); return { u: (k) => `${t}-${k}`, T, A, site };
}
const decide = async (browser, info, c, user, url) => { const a = await open(browser, info, c, 'QCMGR', user, url); await expect(a.page.getByTestId('qa-decide')).toBeVisible(); await a.page.getByTestId('qa-approve').click(); await expect(a.page.getByTestId('qa-note')).toBeVisible(); await a.context.close(); };
test('Quality: template designer with preview, ITP applied to an activity, an inspection performed with a failing reading and approved', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const t = `q${info.project.name === 'mobile' ? 'm' : 'd'}${Date.now().toString(36).slice(-4)}`; const c = await company(request, t.toUpperCase()); const s = await seed(c, t);
  const empty = await open(browser, info, c, 'QCMGR', s.u('qm'), '/qa/itps');
  await expect(empty.page.getByRole('heading', { name: 'No ITP yet' })).toBeVisible();
  await empty.context.close();
  const qe = await open(browser, info, c, 'QCE', s.u('qe'), '/qa/templates?new=1'); const p = qe.page; const errors = watch(p);
  await expect(p.getByTestId('qa-template-designer')).toBeVisible(); await p.getByTestId('tpl-code').fill('PRE-POUR'); await p.getByTestId('tpl-name').fill('Pre-pour check');
  await p.getByTestId('tpl-section-title').fill('Formwork and steel'); const q = p.getByTestId('tpl-question'); await p.getByTestId('tpl-add-question').click(); await p.getByTestId('tpl-add-question').click(); await expect(q).toHaveCount(3);
  await q.nth(0).getByTestId('q-text').fill('Cover blocks placed'); await q.nth(1).getByTestId('q-text').fill('Cover to steel'); await q.nth(1).getByTestId('q-type').selectOption('NUMERIC'); await q.nth(1).getByTestId('q-target').fill('40'); await q.nth(1).getByTestId('q-tolplus').fill('5'); await q.nth(1).getByTestId('q-tolminus').fill('0'); await q.nth(1).getByTestId('q-autofail').check();
  await q.nth(2).getByTestId('q-text').fill('Rebar condition'); await q.nth(2).getByTestId('q-photo').check();
  await p.getByTestId('pv-Q2').fill('48'); await p.getByTestId('pv-Q1').selectOption('YES'); await p.getByTestId('pv-Q3').selectOption('YES'); await p.getByTestId('pv-go').click(); await expect(p.getByTestId('pv-result')).toHaveAttribute('data-result', 'FAIL'); await expect(p.getByTestId('pv-failed')).toContainText('Q2'); await noOverflow(p); await shot(p, '1-designer', info);
  await p.getByTestId('tpl-save').click(); await expect(p.getByTestId('qa-template-object')).toHaveAttribute('data-status', 'DRAFT'); const tUrl = p.url().replace(/^https?:\/\/[^/]+/, ''); await p.getByTestId('qa-submit').click(); await expect(p.getByTestId('qa-template-object')).toHaveAttribute('data-status', 'SUBMITTED'); await decide(browser, info, c, s.u('qm'), tUrl);
  await p.goto(tUrl.replace('?id=', '?edit='));
  await expect(p.getByTestId('no-permission')).toContainText('qa.template.edit');
  await p.goto('/qa/itps?new=1'); await p.getByTestId('itp-code').fill('ITP-RCC'); await p.getByTestId('itp-title').fill('RCC footing'); await p.getByTestId('itp-type').selectOption('RCC'); await p.getByTestId('step-desc').first().fill('Check formwork and cover'); await p.getByTestId('itp-add-step').click(); await p.getByTestId('step-desc').nth(1).fill('Witness slump'); await p.getByTestId('step-type').nth(1).selectOption('WITNESS'); await p.getByTestId('step-code').nth(1).fill('S2');
  await p.getByTestId('itp-save').click(); await expect(p.getByTestId('qa-itp-object')).toHaveAttribute('data-status', 'DRAFT'); const iUrl = p.url().replace(/^https?:\/\/[^/]+/, ''); await p.getByTestId('qa-submit').click(); await expect(p.getByTestId('qa-itp-object')).toHaveAttribute('data-status', 'SUBMITTED'); await decide(browser, info, c, s.u('qm'), iUrl);
  await p.goto(iUrl); await expect(p.getByTestId('qa-itp-object')).toHaveAttribute('data-status', 'APPROVED'); await p.getByTestId('apply-project').selectOption(String(s.A)); await p.getByTestId('apply-activity').first().check(); await p.getByTestId('apply-go').click(); await expect(p.getByTestId('apply-note')).toBeVisible(); await noOverflow(p); await shot(p, '2-itp', info);
  await p.goto('/qa/perform'); await expect(p.getByTestId('qa-perform')).toBeVisible(); await p.getByTestId('perf-template').selectOption({ index: 1 }); await p.getByTestId('perf-project').selectOption(String(s.A)); await p.getByTestId('perf-site').selectOption(String(s.site)); await p.getByTestId('perf-subject').fill('Footing F1');
  await expect((await menu(p)).locator('a[href="/qa/perform"]')).toHaveCount(1);
  await closeMenu(p);
  await p.getByTestId('perf-send').click();
  await expect(p.getByTestId('error-summary')).toBeFocused();
  await expect(p.getByTestId('perf-subject')).toHaveValue('Footing F1');
  await p.getByTestId('error-summary').getByRole('link', { name: 'Q1: This field is required.' }).click();
  await expect(p.getByTestId('perf-Q1-YES')).toBeFocused();
  expect((await p.getByTestId('perf-send').boundingBox()).height).toBeGreaterThanOrEqual(44);
  await p.getByTestId('perf-Q1-YES').click(); await p.getByTestId('perf-Q2').fill('48'); await expect(p.getByTestId('perf-Q2-out')).toBeVisible(); await p.getByTestId('perf-Q3-YES').click(); await p.getByTestId('perf-Q3-photo').setInputFiles({ name: 'rebar.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64') }); await expect(p.getByTestId('perf-Q3-photos')).toHaveText('1'); await p.getByTestId('perf-signer').fill('QC Engineer'); await noOverflow(p);
  await expect(p.getByTestId('error-summary')).toHaveCount(0);
  await p.evaluate(() => window.scrollTo(0, 0));
  await shot(p, '3-perform', info);
  await p.getByTestId('perf-send').click(); await expect(p.getByTestId('qa-inspection-object').or(p.getByTestId('qa-perform-sent'))).toBeVisible({ timeout: 30_000 });
  let iid = null;
  for (let i = 0; i < 40 && !iid; i += 1) {
    const entries = await readInspections(request, c, s.u('qe'));
    if (entries.length) {
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ subject: 'Footing F1', projectId: s.A, siteId: s.site });
      iid = entries[0].id;
    }
    if (!iid) await p.waitForTimeout(1000);
  }
  expect(iid).toBeTruthy(); const inUrl = `/qa/inspections?id=${iid}`; await p.goto(inUrl); await expect(p.getByTestId('qa-inspection-object')).toBeVisible();
  if ((await p.getByTestId('qa-inspection-object').getAttribute('data-status')) === 'DRAFT') { await p.getByTestId('qa-submit').click(); }
  await expect(p.getByTestId('qa-inspection-object')).toHaveAttribute('data-status', 'SUBMITTED', { timeout: 15_000 }); await expect(p.getByTestId('qa-inspection-object')).toHaveAttribute('data-result', 'FAIL'); await expect(p.getByTestId('ins-defects')).toContainText('Q2'); await noOverflow(p); await shot(p, '4-inspection', info);
  await decide(browser, info, c, s.u('qm'), inUrl); await p.reload(); await expect(p.getByTestId('qa-inspection-object')).toHaveAttribute('data-status', 'APPROVED');
  await p.goto('/qa/inspections'); await expect(p.getByTestId('qa-inspections')).toBeVisible(); await noOverflow(p); await expect(p.getByTestId('list-count')).toHaveText('(1)'); await shot(p, '5-register', info); await p.goto('/qa/itps'); await expect(p.getByTestId('qa-itps')).toBeVisible(); await p.goto('/qa/templates'); await expect(p.getByTestId('qa-templates')).toBeVisible();
  const qm = await open(browser, info, c, 'QCMGR', s.u('qm'), '/qa/itps');
  const library = qm.page.getByTestId('list-qa.itps');
  const search = library.getByRole('searchbox');
  await search.fill('no matching inspection plan');
  await expect(library.getByTestId('list-count')).toHaveText('(0)');
  await search.fill('RCC footing');
  await expect(library.getByTestId('list-count')).toHaveText('(1)');
  await expect(library.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  if (info.project.name === 'mobile') {
    await expect(library.getByTestId('list-cards')).toBeVisible();
    await library.getByTestId('filter-sheet-open').click();
    await expect(library.getByTestId('filter-sheet-close')).toBeFocused();
    await qm.page.keyboard.press('Escape');
    await expect(library.getByTestId('filter-sheet-open')).toBeFocused();
  }
  await library.locator(`a[href="${iUrl}"]`).click();
  await expect(qm.page.getByTestId('qa-itp-object')).toHaveAttribute('data-status', 'APPROVED');
  await expect(qm.page.getByRole('region', { name: 'Steps' })).toContainText('Witness slump');
  await qm.page.goBack();
  await expect(search).toHaveValue('RCC footing');
  await library.getByTestId('export-menu').locator('summary').click();
  const exportCsv = library.getByRole('button', { name: 'CSV' });
  await noOverflow(qm.page);
  expect((await exportCsv.boundingBox()).height).toBeGreaterThanOrEqual(44);
  const [filtered] = await Promise.all([qm.page.waitForEvent('download', { timeout: 15_000 }), exportCsv.click()]);
  expect(await readFile(await filtered.path(), 'utf8')).toContain('RCC footing');
  await expect(library.getByTestId('list-notice')).toContainText('Exported 1 rows');
  await library.getByTestId('export-menu').locator('summary').click();
  const exportButton = qm.page.getByTestId('itp-export');
  await qm.page.route('**/qa/export?kind=itps', route => route.abort('internetdisconnected'));
  await exportButton.click();
  await expect(qm.page.getByText('The file could not be downloaded.')).toBeVisible();
  await qm.page.unroute('**/qa/export?kind=itps');
  const [report] = await Promise.all([qm.page.waitForEvent('download', { timeout: 15_000 }), exportButton.click()]);
  expect(await readFile(await report.path(), 'utf8')).toContain('ITP-RCC');
  expect((await exportButton.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await noOverflow(qm.page);
  await shot(qm.page, '6-library', info);
  await expect((await menu(qm.page)).locator('a[href="/qa/itps"]')).toHaveCount(1);

  const reader = await open(browser, info, c, 'SK', 'qa-reader', '/qa/itps');
  await expect(reader.page.getByTestId('list-qa.itps')).toBeVisible();
  await expect(reader.page.locator('a[href="/qa/itps?new=1"]')).toHaveCount(0);
  await expect(reader.page.getByTestId('itp-export')).toHaveCount(0);
  await reader.page.goto('/qa/itps?new=1');
  await expect(reader.page.getByTestId('no-permission')).toContainText('qa.itp.create');
  await reader.page.goto(iUrl.replace('?id=', '?edit='));
  await expect(reader.page.getByTestId('no-permission')).toContainText('qa.itp.edit');
  const denied = await open(browser, info, c, 'CFO', 'qa-denied', '/qa/itps');
  await expect(denied.page.getByTestId('no-permission')).toContainText('qa.itp.view');
  await expect((await menu(denied.page)).locator('a[href="/qa/itps"]')).toHaveCount(0);
  await p.goto('/qa/perform');
  await p.getByTestId('perf-template').selectOption({ index: 1 });
  await p.getByTestId('perf-project').selectOption(String(s.A));
  await p.getByTestId('perf-subject').fill('Unanswered offline draft');
  await qe.context.setOffline(true);
  await expect(p.getByText(/Offline: the inspection waits/)).toBeVisible();
  await p.getByTestId('perf-save').click();
  await expect(p.getByTestId('perf-queued')).toContainText('Saved on this phone');
  await qe.context.setOffline(false);
  await expect.poll(async () => {
    const entries = await readInspections(request, c, s.u('qe'), '?q=Unanswered%20offline%20draft');
    return entries.map(row => row.status);
  }, { timeout: 30_000 }).toEqual(['DRAFT']);

  await p.route('**/api/v1/qa/inspections?*', route => route.abort('internetdisconnected'));
  await p.goto('/qa/inspections');
  await expect(p.getByTestId('error-state')).toBeVisible();
  await p.unroute('**/api/v1/qa/inspections?*');
  await p.getByTestId('error-state').getByRole('button').click();
  const register = p.getByTestId('list-qa.inspections');
  const inspectionSearch = register.getByRole('searchbox');
  await expect(register.getByTestId('list-count')).toHaveText('(2)');
  await inspectionSearch.fill('unknown subject');
  await expect(register.getByTestId('list-count')).toHaveText('(0)');
  await inspectionSearch.fill('Unanswered offline draft');
  await expect(register.getByTestId('list-count')).toHaveText('(1)');
  const inspectionLink = register.locator('a[href*="/qa/inspections?id="]').first();
  await inspectionLink.focus();
  await expect(inspectionLink).toBeFocused();
  await inspectionLink.press('Enter');
  await expect(p.getByTestId('qa-inspection-object')).toHaveAttribute('data-status', 'DRAFT');
  const [pdf] = await Promise.all([p.waitForEvent('download'), p.getByTestId('qa-print').click()]);
  expect((await readFile(await pdf.path())).subarray(0, 5).toString()).toBe('%PDF-');
  await p.goBack();
  await expect(inspectionSearch).toHaveValue('Unanswered offline draft');
  const csvButton = p.getByTestId('ins-export');
  expect((await csvButton.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await p.route('**/qa/export?*', route => route.abort('internetdisconnected'));
  await csvButton.click();
  await expect(p.getByText('The file could not be downloaded.')).toBeVisible();
  await p.unroute('**/qa/export?*');
  const [file] = await Promise.all([p.waitForEvent('download'), csvButton.click()]);
  const rows = (await readFile(await file.path(), 'utf8')).trim().split(/\r?\n/);
  expect(rows).toHaveLength(2);
  expect(rows[1]).toMatch(/draft/i);
  const viewer = await open(browser, info, c, 'PD', 'register-reader', '/qa/inspections');
  await expect(viewer.page.getByTestId('list-count')).toHaveText('(2)');
  await expect(viewer.page.getByTestId('ins-export')).toHaveCount(0);
  await expect(viewer.page.getByTestId('export-menu')).toHaveCount(0);
  await expect(viewer.page.getByTestId('qa-inspections').locator('a[href="/qa/perform"]')).toHaveCount(0);
  const menuLink = 'a[href="/qa/inspections"]';
  await expect((await menu(p)).locator(menuLink)).toHaveCount(1);
  await denied.page.goto('/qa/inspections');
  await expect(denied.page.getByTestId('no-permission')).toContainText('qa.inspection.view');
  await expect((await menu(denied.page)).locator(menuLink)).toHaveCount(0);
  await denied.page.goto('/qa/perform');
  await expect(denied.page.getByTestId('no-permission')).toContainText('qa.inspection.create');
  await expect((await menu(denied.page)).locator('a[href="/qa/perform"]')).toHaveCount(0);
  await api(request, c, 'SYSADM', 'flag-admin', 'patch', '/core/feature-flags/ff.qa.p1801', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify the inspection rollout',
  });
  await p.goto('/qa/perform');
  await expect(p.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(p)).locator('a[href="/qa/perform"]')).toHaveCount(0);
  await p.goto('/qa/inspections');
  await expect(p.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(p)).locator(menuLink)).toHaveCount(0);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('P517 Checklist Templates list and record access', async ({ browser, request }, info) => {
  test.setTimeout(90_000);
  const c = await company(request, 'P517' + info.project.name.toUpperCase());
  const name = 'Pre-pour verification';
  const record = await api(request, c, 'QCE', 'designer', 'post', '/qa/templates', {
    code: 'P517-FORM', name, module: 'QUALITY',
    sections: [{ code: 'S1', title: 'Formwork', questions: [{ code: 'Q1', text: 'Damage visible?', textHi: 'क्षति दिखाई दे रही है?', type: 'YESNO', failOn: 'YES', required: true, weight: 1 }] }],
    scoring: { passPct: 80 },
  });
  await api(request, c, 'QCE', 'designer', 'patch', `/qa/templates/${record.id}`, { name, rowVersion: record.version });
  const { page } = await open(browser, info, c, 'QCMGR', 'reviewer', '/qa/templates');
  const list = page.getByTestId('list-qa.templates');
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  await expect(list).toContainText(name);
  if (info.project.name !== 'mobile') {
    const table = list.getByRole('table');
    const columns = await table.getByRole('columnheader').allTextContents();
    const versionIndex = columns.findIndex(label => label.includes('Version'));
    expect(versionIndex).toBeGreaterThanOrEqual(0);
    await expect(table.getByRole('row').filter({ hasText: name }).getByRole('cell').nth(versionIndex)).toHaveText('1');
  }
  await shot(page, 'p517-list', info);
  await expect(list.getByTestId('export-menu')).toHaveCount(0);
  for (let i = 1; i <= 25; i += 1) {
    await api(request, c, 'QCE', 'designer', 'post', '/qa/templates', {
      code: `Z-${String(i).padStart(2, '0')}`, name: `Receiving form ${i}`,
      module: 'STORES', sections: record.sections, scoring: record.scoring,
    });
  }
  await page.goto('/qa/templates?sort=-code&filter[status]=DRAFT&page=2');
  await expect(list.getByTestId('list-count')).toHaveText('(26)');
  const lastPage = list.locator('a[href^="/qa/templates?id="]');
  await expect(lastPage).toHaveCount(1);
  await expect(lastPage).toContainText(record.code);
  await lastPage.press('Enter');
  await expect(page.getByTestId('qa-template-object')).toBeVisible();
  await page.goBack();
  await expect(lastPage).toHaveCount(1);
  await expect(lastPage).toContainText(record.code);
  expect(new URL(page.url()).searchParams.get('sort')).toBe('-code');
  expect(new URL(page.url()).searchParams.get('filter[status]')).toBe('DRAFT');
  expect(new URL(page.url()).searchParams.get('page')).toBe('2');
  const search = list.getByRole('searchbox');
  await search.fill('Unmatched form');
  await expect(list.getByTestId('list-count')).toHaveText('(0)');
  await search.fill('Pre-pour');
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  await expect(list.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  if (info.project.name === 'mobile') {
    await expect(list.getByTestId('list-cards')).toBeVisible();
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
  }
  const views = list.getByTestId('views-menu').locator('summary');
  await views.click();
  await noOverflow(page);
  expect((await views.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Escape');
  await expect(views).toBeFocused();
  await expect(list.getByTestId('views-menu')).toHaveJSProperty('open', false);
  const url = `/qa/templates?id=${record.id}`;
  await list.locator(`a[href="${url}"]`).press('Enter');
  await expect(page.getByTestId('qa-template-object')).toHaveAttribute('data-status', 'DRAFT');
  await expect(page.getByRole('region', { name: 'Formwork' })).toContainText('Damage visible?');
  const print = page.getByTestId('qa-print');
  const endpoint = `**/qa/templates/${record.id}/print`;
  await page.route(endpoint, route => route.abort('internetdisconnected'));
  await print.click();
  await expect(page.getByTestId('qa-error')).toContainText('The file could not be downloaded.');
  await page.unroute(endpoint);
  const [pdf] = await Promise.all([page.waitForEvent('download'), print.click()]);
  expect(pdf.suggestedFilename()).toBe('P517-FORM-v1.pdf');
  expect((await readFile(await pdf.path())).subarray(0, 5).toString()).toBe('%PDF-');
  const history = await api(request, c, 'QCMGR', 'reviewer', 'get', `/qa/templates/${record.id}/history`);
  expect(history.audit.filter(event => event.action === 'print')).toHaveLength(1);
  await page.goBack();
  await expect(search).toHaveValue('Pre-pour');
  await expect((await menu(page)).locator('a[href="/qa/templates"]')).toHaveCount(1);
  const designer = await open(browser, info, c, 'QCE', 'designer', '/qa/templates');
  const detailEndpoint = `**/api/v1/qa/templates/${record.id}`;
  await designer.page.route(detailEndpoint, route => route.abort('internetdisconnected'));
  await designer.page.goto(`/qa/templates?edit=${record.id}`);
  const error = designer.page.getByTestId('error-state');
  await expect(error).toBeVisible();
  await designer.page.unroute(detailEndpoint);
  await error.getByRole('button').click();
  await expect(designer.page.getByTestId('tpl-name')).toHaveValue(name);
  await designer.page.getByTestId('tpl-pass').fill('0');
  await designer.page.getByTestId('tpl-save').click();
  await expect(designer.page.getByTestId('qa-template-object')).toHaveAttribute('data-status', 'DRAFT');
  const saved = await api(request, c, 'QCE', 'designer', 'get', `/qa/templates/${record.id}`);
  expect(saved.scoring.passPct).toBe(0);
  expect(saved.sections[0].questions[0]).toMatchObject(record.sections[0].questions[0]);
  const reader = await open(browser, info, c, 'SK', 'reader', '/qa/templates');
  await expect(reader.page.getByTestId('list-qa.templates')).toBeVisible();
  await expect(reader.page.locator('a[href="/qa/templates?new=1"]')).toHaveCount(0);
  await reader.page.goto('/qa/templates?new=1');
  await expect(reader.page.getByTestId('no-permission')).toContainText('qa.template.create');
  await reader.page.goto(`/qa/templates?edit=${record.id}`);
  await expect(reader.page.getByTestId('no-permission')).toContainText('qa.template.edit');
  const denied = await open(browser, info, c, 'CFO', 'denied', '/qa/templates');
  await expect(denied.page.getByTestId('no-permission')).toContainText('qa.template.view');
  await expect((await menu(denied.page)).locator('a[href="/qa/templates"]')).toHaveCount(0);
});
