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
// Part 18.06 in the browser (development-header mode, port 3100): a snag walk on the phone layout pins two defects on a plan with a photograph; the site engineer rectifies one with an after-photograph and the quality engineer closes it;
// status by area and party and the unit report (with its PDF) show them. Desktop and mobile.
const OUT = evidence('docs/erp/screenshots/qa-snags');
const shot = async (page, name, info) => page.screenshot({ path: `${OUT}/${info.project.name}-${name}.png`, fullPage: true });
const iso = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
async function seed(c, t) {
  const db = new DatabaseSync('data/e2e.sqlite'); db.exec('PRAGMA busy_timeout = 8000;'); db.exec('PRAGMA foreign_keys = OFF;');
  for (const [n, roles] of [['se', ['SE']], ['qe', ['QCE']], ['qm', ['QCMGR']], ['pm', ['PM']]]) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, `${t}-${n}`, `${t}-${n}`, JSON.stringify(roles), `${t}-${n}@example.com`);
  const T = t.toUpperCase(); const A = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, ?, 'BUILDING', 'ACTIVE')").run(c, `${T}-A`, 'Tower A').lastInsertRowid);
  const flat = Number(db.prepare("INSERT INTO proj_locations (company_id, project_id, code, name, loc_type, loc_status) VALUES (?, ?, 'F402', 'Flat 402', 'ZONE', 'ACTIVE')").run(c, A).lastInsertRowid);
  const room = Number(db.prepare("INSERT INTO proj_locations (company_id, project_id, parent_id, code, name, loc_type, loc_status) VALUES (?, ?, ?, 'F402-BR1', 'Bedroom 1', 'ROOM', 'ACTIVE')").run(c, A, flat).lastInsertRowid);
  db.close(); return { u: (k) => `${t}-${k}`, T, A, flat, room };
}
test('Quality: snag walk with plan pins, rectification with an after-photograph, closure by another person, status and the unit report', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const t = `s${info.project.name === 'mobile' ? 'm' : 'd'}${Date.now().toString(36).slice(-4)}`; const c = await company(request, t.toUpperCase()); const s = await seed(c, t);
  const qe = await open(browser, info, c, 'QCE', s.u('qe'), '/qa/snag-walk'); const p = qe.page; const errors = watch(p);
  await expect(p.getByTestId('qa-snag-walk')).toBeVisible(); await expect(p.getByTestId('draft-banner')).toHaveCount(0);
  await p.getByTestId('walk-save').click();
  await expect(p.getByTestId('error-summary')).toBeFocused();
  await p.getByTestId('error-summary').getByRole('link').first().click();
  await expect(p.getByTestId('walk-project')).toBeFocused();
  await p.getByTestId('walk-project').selectOption(String(s.A)); await p.getByTestId('walk-location').selectOption(String(s.room)); await p.getByTestId('walk-unit').fill('Flat 402 / Bedroom 1'); await p.getByTestId('walk-due').fill(iso(7));
  await p.getByTestId('snag-plan').click({ position: { x: 120, y: 90 } }); await expect(p.getByTestId('plan-draft')).toHaveCount(1); await p.getByTestId('walk-class').selectOption('A'); await p.getByTestId('walk-description').fill('Socket cover missing on the east wall'); await p.getByTestId('walk-photo').setInputFiles({ name: 'before.jpg', mimeType: 'image/jpeg', buffer: JPEG }); await noOverflow(p); await shot(p, '1-walk', info);
  const photoKeys = [];
  await p.route('**/api/v1/qa/snags/*/photos', async route => {
    photoKeys.push(route.request().headers()['idempotency-key']);
    if (photoKeys.length > 1) return route.continue();
    const response = await route.fetch();
    expect(response.ok()).toBeTruthy();
    await route.abort('internetdisconnected');
  });
  await p.getByTestId('walk-save').click();
  await expect(p.getByTestId('error-summary')).toBeFocused();
  await expect(p.getByTestId('walk-description')).toHaveValue('Socket cover missing on the east wall');
  await p.getByTestId('walk-save').click(); await expect(p.getByTestId('walk-done-row')).toHaveCount(1);
  expect(photoKeys).toHaveLength(2);
  expect(photoKeys[1]).toBe(photoKeys[0]);
  await p.getByTestId('snag-plan').click({ position: { x: 200, y: 140 } }); await p.getByTestId('walk-description').fill('Paint touch-up behind the door'); await p.getByTestId('walk-class').selectOption('C'); await p.getByTestId('walk-save').click(); await expect(p.getByTestId('walk-done-row')).toHaveCount(2); await expect(p.getByTestId('plan-pin')).toHaveCount(2); await noOverflow(p); await shot(p, '2-walk-done', info);
  await p.getByTestId('walk-done-row').first().getByRole('link').click(); await expect(p.getByTestId('qa-snag-object')).toHaveAttribute('data-status', 'OPEN'); await expect(p.getByTestId('plan-pin')).toHaveCount(1); const url = p.url().replace(/^https?:\/\/[^/]+/, '');
  const se = await open(browser, info, c, 'SE', s.u('se'), url); await expect(se.page.getByTestId('qa-snag-object')).toBeVisible(); await expect(se.page.getByTestId('sn-rectify-go')).toBeDisabled(); await se.page.getByTestId('sn-after').setInputFiles({ name: 'after.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([JPEG, Buffer.from('after')]) }); await expect(se.page.getByTestId('sn-rectify-go')).toBeEnabled(); await se.page.getByTestId('sn-rectify-go').click(); await expect(se.page.getByTestId('qa-snag-object')).toHaveAttribute('data-status', 'RECTIFIED'); await noOverflow(se.page); await shot(se.page, '3-rectified', info);
  await p.reload(); await expect(p.getByTestId('sn-close')).toBeVisible(); await p.getByTestId('sn-close').click(); await expect(p.getByTestId('qa-snag-object')).toHaveAttribute('data-status', 'CLOSED'); await expect(p.getByTestId('sn-closed-view')).toBeVisible(); await noOverflow(p); await shot(p, '4-closed', info);
  const pm = await open(browser, info, c, 'PM', s.u('pm'), '/qa/snag-status'); await expect(pm.page.getByTestId('qa-snag-status')).toBeVisible(); await expect(pm.page.getByTestId('ss-area-row')).toHaveCount(1); await expect(pm.page.getByTestId('ss-total')).toContainText('2'); await noOverflow(pm.page); await shot(pm.page, '5-status', info);
  await pm.page.goto('/qa/snag-report'); await pm.page.getByTestId('sr-project').selectOption(String(s.A)); await pm.page.getByTestId('sr-location').selectOption(String(s.flat)); await expect(pm.page.getByTestId('sr-row')).toHaveCount(2); await noOverflow(pm.page); await shot(pm.page, '6-report', info); const dl = pm.page.waitForEvent('download'); await pm.page.getByTestId('sr-pdf').click(); expect((await dl).suggestedFilename()).toMatch(/\.pdf$/);
  await p.goto('/qa/snags'); await expect(p.getByTestId('qa-snags')).toBeVisible(); await expect(p.locator('a[href*="/qa/snags?id="]').first()).toBeVisible(); await shot(p, '7-register', info);
  const list = p.getByTestId('list-qa.snags');
  await expect(list.getByTestId('list-count')).toHaveText('(2)');
  const search = list.getByRole('searchbox');
  await search.fill('missing-snag-fixture');
  await expect(list.getByTestId('list-count')).toHaveText('(0)');
  await search.fill('Socket cover');
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  const link = list.locator(`a[href="${url}"]`);
  const snagId = new URL(url, p.url()).searchParams.get('id');
  const record = await api(request, c, 'QCE', s.u('qe'), 'get', '/qa/snags/' + snagId);
  expect(record.beforePhotos).toHaveLength(1);
  await link.click();
  await expect(p.getByTestId('qa-snag-object')).toHaveAttribute('data-status', 'CLOSED');
  await p.goBack();
  await expect(search).toHaveValue('Socket cover');
  const [csv] = await Promise.all([p.waitForEvent('download'), p.getByTestId('snag-export').click()]);
  const rows = (await readFile(await csv.path(), 'utf8')).trim().split(/\r?\n/);
  expect(rows).toHaveLength(2);
  expect(rows[1].split(',')[0]).toBe(record.docNo);
  await list.getByTestId('export-menu').locator('summary').click();
  await Promise.all([p.waitForEvent('download'), list.getByRole('button', { name: 'CSV', exact: true }).click()]);
  await expect(list.getByTestId('list-notice')).toContainText('Exported 1 rows');
  const nav = await menu(p);
  await expect(nav.locator('a[href="/qa/snags"], a[href="/qa/snag-walk"]')).toHaveCount(2);
  await pm.page.goto('/qa/snag-walk');
  await expect(pm.page.getByTestId('no-permission')).toContainText('qa.snag.create');
  const denied = await open(browser, info, c, 'CFO', 'denied', '/qa/snags');
  await expect(denied.page.getByTestId('no-permission')).toContainText('qa.snag.view');
  await expect((await menu(denied.page)).locator('a[href="/qa/snags"], a[href="/qa/snag-walk"]')).toHaveCount(0);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('A snag walk offers the inspector their saved draft before creating a record', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const tag = 'dr' + Date.now().toString(36).slice(-5);
  const c = await company(request, tag.toUpperCase());
  const s = await seed(c, tag);
  const user = s.u('qe');
  const route = '/qa/snag-walk';
  const draftPath = '/ui/drafts/qa.snag_walk';
  const first = await open(browser, info, c, 'QCE', user, route);
  const description = 'Inspect the west wall finish';
  await first.page.getByTestId('walk-project').selectOption(String(s.A));
  await first.page.getByTestId('walk-location').selectOption(String(s.room));
  await first.page.getByTestId('walk-description').fill(description);
  await first.page.getByTestId('walk-photo').setInputFiles({ name: 'draft-before.jpg', mimeType: 'image/jpeg', buffer: JPEG });
  await first.page.getByTestId('walk-description').focus();
  await first.page.getByTestId('walk-description').blur();
  await expect.poll(async () => (await api(request, c, 'QCE', user, 'get', draftPath))?.payload?.f?.description).toBe(description);
  await first.context.close();
  const second = await open(browser, info, c, 'QCE', user, route);
  const page = second.page;
  await expect(page.getByTestId('draft-banner')).toBeVisible();
  await expect(page.getByTestId('walk-description')).toHaveValue('');
  await page.getByTestId('draft-banner').getByRole('button').first().click();
  await expect(page.getByTestId('walk-location')).toHaveValue(String(s.room));
  await expect(page.getByTestId('walk-description')).toHaveValue(description);
  await expect(page.getByText(/draft-before\.jpg/)).toBeVisible();
  await page.getByTestId('walk-photo').setInputFiles({ name: 'draft-before.jpg', mimeType: 'image/jpeg', buffer: JPEG });
  await page.getByTestId('walk-save').click();
  await expect(page.getByTestId('walk-done-row')).toHaveCount(1);
  await expect.poll(() => api(request, c, 'QCE', user, 'get', draftPath)).toBeNull();
  for (const flag of ['ff.qa.p1805', 'ff.qa.p1806']) {
    await api(request, c, 'SYSADM', 'flag-admin', 'patch', '/core/feature-flags/' + flag, {
      scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify QA route availability',
    });
  }
  const paths = ['/qa/concrete-acceptance', '/qa/concrete-traceability', '/qa/snag-walk', '/qa/snags'];
  for (const path of paths) {
    await page.goto(path);
    await expect(page.getByTestId('flag-off')).toBeVisible();
  }
  const nav = await menu(page);
  for (const path of paths) await expect(nav.locator(`a[href="${path}"]`)).toHaveCount(0);
});

test('Quality engineers reconcile snag status and download the scoped unit report', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const tag = 'rp' + Date.now().toString(36).slice(-5);
  const companyId = await company(request, tag.toUpperCase());
  const site = await seed(companyId, tag);
  const empty = await seed(companyId, tag + 'b');
  const user = site.u('qe');
  const projectId = String(site.A);
  const locationId = String(site.flat);
  const routes = ['/qa/snag-status', '/qa/snag-report'];
  const record = await api(request, companyId, 'QCE', user, 'post', '/qa/snags', {
    projectId: site.A, locationId: site.room, description: 'Report fixture at the west wall',
    category: 'FINISHING', punchClass: 'A', responsibleType: 'OWN_CREW', dueDate: iso(0),
  });
  const { page } = await open(browser, info, companyId, 'QCE', user, routes[0]);
  const nav = await menu(page);
  for (const path of routes) await expect(nav.locator(`a[href="${path}"]`)).toHaveCount(1);
  await page.goto(routes[0]);
  const filter = page.getByTestId('ss-project');
  await filter.selectOption(String(empty.A));
  await expect(page.getByTestId('empty-state')).toBeVisible();
  const fetchStatus = '**/api/v1/qa/snag-status?projectId=' + projectId;
  await page.route(fetchStatus, route => route.abort('internetdisconnected'));
  await filter.selectOption(projectId);
  await expect(page.getByTestId('error-state')).toBeVisible();
  await expect(filter).toHaveValue(projectId);
  await page.unroute(fetchStatus);
  await page.getByTestId('error-state').getByRole('button').click();
  await expect(page.getByTestId('ss-area-row')).toHaveCount(1);
  for (const [key, value] of [['total','1'], ['open','1'], ['overdue','0'], ['closed','0']]) {
    await expect(page.getByTestId('ss-' + key)).toContainText(value);
  }
  await expect(page.getByText(/Handover blocked/)).toBeVisible();
  await expect(page.getByTestId('ss-party-row')).toContainText('Own crew');
  await expect(page.getByTestId('qa-snag-status').getByRole('status').filter({ hasText: 'IST' })).toContainText(site.T + '-A');
  await page.reload();
  await expect(filter).toHaveValue(projectId);
  await noOverflow(page);
  expect((await filter.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await shot(page, 'p536-status', info);

  await page.goto(routes[1]);
  const project = page.getByTestId('sr-project');
  const unit = page.getByTestId('sr-location');
  const pdf = page.getByTestId('sr-pdf');
  await expect(unit).toBeDisabled();
  await expect(pdf).toBeDisabled();
  await expect(page.getByTestId('error-summary')).toHaveCount(0);
  await project.selectOption(projectId);
  await unit.selectOption(locationId);
  await expect(page.getByTestId('sr-row')).toHaveCount(1);
  await page.getByTestId('sr-row').getByRole('link').click();
  await expect(page.getByTestId('qa-snag-object')).toBeVisible();
  await page.goBack();
  await expect(unit).toHaveValue(locationId);
  await expect(page.getByTestId('sr-table').locator('caption')).toContainText('1 open, 0 closed');
  const exportPath = '**/api/v1/qa/snag-report/pdf?locationId=' + locationId;
  await page.route(exportPath, route => route.abort('internetdisconnected'));
  await pdf.click();
  await expect(page.getByRole('alert').filter({ hasText: 'downloaded' })).toBeVisible();
  await page.unroute(exportPath);
  const [file] = await Promise.all([page.waitForEvent('download'), pdf.click()]);
  expect(file.suggestedFilename()).toBe('unit-snag-report.pdf');
  expect(await readFile(await file.path(), 'latin1')).toContain(record.docNo);
  expect((await pdf.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await noOverflow(page);
  await page.getByTestId('qa-snag-report').getByRole('heading', { level: 1 }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'p537-report', info);

  await project.selectOption(String(empty.A));
  await expect(unit).toHaveValue('');
  await expect(pdf).toBeDisabled();
  await unit.selectOption(String(empty.flat));
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await page.goto(routes[1] + '?projectId=' + empty.A + '&locationId=' + locationId);
  const summary = page.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await summary.getByRole('link').click();
  await expect(unit).toBeFocused();
  await expect(pdf).toBeDisabled();
  await expect(page.getByTestId('sr-row')).toHaveCount(0);

  const denied = await open(browser, info, companyId, 'CFO', tag + '-denied', routes[0]);
  for (const path of routes) {
    await denied.page.goto(path);
    await expect(denied.page.getByTestId('no-permission')).toContainText('qa.snag.view');
    await expect((await menu(denied.page)).locator(`a[href="${path}"]`)).toHaveCount(0);
  }
  await api(request, companyId, 'SYSADM', tag + '-admin', 'patch', '/core/feature-flags/ff.qa.p1806', {
    scope: { level: 'company', companyId }, enabled: false, reason: 'Verify snag reporting access',
  });
  for (const path of routes) {
    await page.goto(path);
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(page)).locator(`a[href="${path}"]`)).toHaveCount(0);
  }
});
