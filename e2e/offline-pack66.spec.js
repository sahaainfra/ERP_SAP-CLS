import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';

// PACK-66 (ff.field.pack66, D-674) acceptance: airplane-mode E2E for the GRN count at the gate and gang (crew) attendance, desktop and phone.
// The page is opened with a connection (the offline engine keeps the masters), the connection is cut (Playwright's offline mode: no request
// leaves the browser), the form is filled and kept on the phone; nothing reaches the server; the connection returns and the engine sends it.
const H = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}` });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
function watch(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|status of (400|401|403|404|409|410|422|429)|WebSocket|socket\.io|ERR_INTERNET_DISCONNECTED|Cannot reach the server|net::ERR|Failed to fetch/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const api = async (request, c, roles, user, method, path, data) => { const res = await request[method](`/api/v1${path}`, { headers: H(roles, c, user), data }); expect(res.status(), `${method} ${path}: ${await res.text()}`).toBeLessThan(300); return (await res.json()).data; };
async function company(request, code) {
  const id = (await api(request, 1, 'SYSADM', 'e2e-setup', 'post', '/iam/org/companies', { code, legalName: `${code} Infra Pvt Ltd`, shortName: code })).id;
  const get = await request.get('/api/v1/core/company-settings', { headers: H('SYSADM', id, 'e2e-setup') }); const version = get.ok() ? (await get.json()).data?.version : undefined;
  await api(request, id, 'SYSADM', 'e2e-setup', 'put', '/core/company-settings', { legalName: `${code} Infra Pvt Ltd`, reason: 'initial set-up', ...(version ? { version } : {}) });
  await api(request, id, 'SYSADM', 'e2e-setup', 'post', '/core/financial-years', { startDate: '2026-04-01' });
  return id;
}
const db = () => { const d = new DatabaseSync('data/e2e.sqlite'); d.exec('PRAGMA busy_timeout = 8000;'); return d; };
const open = async (browser, info, c, roles, user, path, extra = {}) => {
  const { baseURL, viewport, hasTouch } = info.project.use; const context = await browser.newContext({ baseURL, viewport, hasTouch, ...extra }); const page = await context.newPage();
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user, roles, company: String(c) }); await page.goto(path); return { page, context };
};
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });

test('PACK-66 airplane mode: the GRN count at the gate is kept on the phone and becomes the draft receipt when the connection returns', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const t = `g${info.project.name === 'mobile' ? 'm' : 'd'}${Date.now().toString(36).slice(-4)}`; const T = t.toUpperCase(); const c = await company(request, T);
  const d = db();
  d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.field.pack66', ?, 'PACK-66 e2e', 0, 1)").run(c);
  d.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, `${t}-sk`, `${t}-sk`, '["SK"]', `${t}-sk@example.com`);
  const pid = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Gate tower', 'BUILDING', 'ACTIVE')").run(c, `${T}-R`).lastInsertRowid);
  const site = Number(d.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Gate site', 'ACTIVE')").run(c, pid, `${T}-RS`).lastInsertRowid);
  const cat = Number(d.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'CEMENT', 'Cement', 'CEM', '[]', '[]', 'PROCMGR', 'ACTIVE')").run(c).lastInsertRowid);
  const item = Number(d.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, stock_tracked) VALUES (?, ?, 'Cement OPC 53', 'MATERIAL', ?, 'bag', '2026-01-01', 'ACTIVE', 1)").run(c, `${T}-CEM`, cat).lastInsertRowid);
  const vendor = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, ?, 'Gate Cement', 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'e2e')").run(c, `${T}-V`, `${T} Gate Cement Ltd`).lastInsertRowid);
  const po = Number(d.prepare("INSERT INTO proc_purchase_orders (company_id, doc_no, doc_date, org_project_id, po_site_id, vendor_id, status, requested_by, created_by) VALUES (?, ?, date('now'), ?, ?, ?, 'APPROVED', 'e2e', 'e2e')").run(c, `PO/${T}/1`, pid, site, vendor).lastInsertRowid);
  d.prepare("INSERT INTO proc_po_lines (company_id, po_id, line_no, item_id, description, qty, uom, rate, balance_qty, created_by) VALUES (?, ?, 1, ?, 'Cement 53 grade', 200000, 'bag', 4000, 200000, 'e2e')").run(c, po, item);
  const st = Number(d.prepare("INSERT INTO inv_stores (company_id, code, name, store_type, org_project_id, org_site_id, keeper_ids_json, store_status, requested_by, created_by) VALUES (?, ?, 'Gate store', 'SITE_STORE', ?, ?, ?, 'ACTIVE', 'e2e', 'e2e')").run(c, `${T}-ST`, pid, site, JSON.stringify([`${t}-sk`])).lastInsertRowid);
  d.prepare("INSERT INTO inv_bins (company_id, store_id, code, is_default, created_by) VALUES (?, ?, 'MAIN', 1, 'e2e')").run(c, st);
  d.prepare("INSERT INTO inv_gate_inward (company_id, doc_no, entry_date, org_project_id, org_site_id, vehicle_no, driver_name, material_desc, po_id, vendor_id, challan_no, unloading_store_id, status, requested_by, time_in, created_by) VALUES (?, ?, date('now'), ?, ?, 'TS09AB6606', 'Ramesh', 'OPC 53 cement', ?, ?, 'CH-66', ?, 'UNLOADING', 'e2e', strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'e2e')").run(c, `GIN/${T}/1`, pid, site, po, vendor, st);
  d.close();
  const grns = () => { const x = db(); const n = x.prepare('SELECT * FROM inv_grns WHERE company_id = ? AND deleted_at IS NULL').all(c); x.close(); return n; };

  const { page, context } = await open(browser, info, c, 'SK', `${t}-sk`, '/inv/grn-new'); const errors = watch(page);
  await expect(page.getByTestId('gn-source')).toContainText('TS09AB6606');
  await page.waitForTimeout(2500); // the offline engine keeps the masters (the vehicle and its order lines)
  await context.setOffline(true);
  await expect(page.getByTestId(/gn-pick-/).first()).toBeVisible();
  await page.getByTestId(/gn-pick-/).first().click();
  await expect(page.getByTestId('gn-line-0')).toBeVisible();
  await page.getByTestId('gn-received-0').fill('100'); await page.getByTestId('gn-accepted-0').fill('98');
  await expect(page.getByTestId('gn-rejected-0')).toHaveText('2');
  await page.getByTestId('gn-save').click();
  await expect(page.getByTestId('gn-offline-saved')).toBeVisible(); await noOverflow(page);
  expect(grns().length, 'nothing reached the server while offline').toBe(0);
  await context.setOffline(false);
  await expect.poll(() => grns().length, { timeout: 40_000 }).toBe(1);
  const g = grns()[0]; expect([g.status, g.source_type]).toEqual(['DRAFT', 'off_command']);
  const x = db(); const l = x.prepare('SELECT received_qty, accepted_qty FROM inv_grn_lines WHERE grn_id = ?').get(g.id); x.close();
  expect([l.received_qty, l.accepted_qty]).toEqual([100_000, 98_000]);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('PACK-66 airplane mode: the crew punch with its group photo is kept on the phone and recorded for every member when the connection returns', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const t = `c${info.project.name === 'mobile' ? 'm' : 'd'}${Date.now().toString(36).slice(-4)}`; const T = t.toUpperCase(); const c = await company(request, T);
  const LAT = 17.385; const LNG = 78.4867;
  const d = db(); const org = (sql, ...a) => Number(d.prepare(sql).run(...a).lastInsertRowid);
  d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.field.pack66', ?, 'PACK-66 e2e', 0, 1)").run(c);
  const ws = org('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)', c, `${t}-ws`, `${t}-ws`, '["WSUP"]', `${t}-ws@example.com`);
  const dept = org("INSERT INTO org_departments (company_id, code, name, created_by, source_type) VALUES (?, 'ENG', 'Engineering', 'e2e', 'test')", c);
  const des = org("INSERT INTO org_designations (company_id, code, name, grade, level, created_by, source_type) VALUES (?, 'SE', 'Site Engineer', 'G3', 3, 'e2e', 'test')", c);
  const p1 = org("INSERT INTO org_projects (company_id, code, name, type, status, created_by, source_type) VALUES (?, ?, 'Ring Road', 'ROAD', 'ACTIVE', 'e2e', 'test')", c, `${T}-P`);
  const s1 = org("INSERT INTO org_sites (company_id, org_project_id, code, name, status, latitude, longitude, geofence_type, geofence_radius_m, created_by, source_type) VALUES (?, ?, ?, 'Ring Road North', 'ACTIVE', ?, ?, 'CIRCLE', 200, 'e2e', 'test')", c, p1, `${T}-S`, LAT, LNG);
  let n = 0;
  const emp = (name, userId = null) => { n += 1; const id = org("INSERT INTO hr_employees (company_id, emp_code, first_name, full_name, name_key, gender, dob, mobile, department_id, designation_id, grade, employment_type, doj, location_type, employment_status, record_status, user_id, created_by, source_type) VALUES (?, ?, 'E', ?, ?, 'MALE', '1990-01-01', ?, ?, ?, 'G3', 'PERMANENT', '2026-01-01', 'SITE', 'ACTIVE', 'APPROVED', ?, 'e2e', 'test')", c, `${T}${n}`, name, `${t}${n}`, `92000${String(n).padStart(5, '0')}`, dept, des, userId);
    org("INSERT INTO hr_deployments (company_id, doc_no, doc_date, person_type, person_id, dep_project_id, dep_site_id, from_date, is_primary, status, project_id, site_id, created_by, source_type) VALUES (?, ?, '2026-01-01', 'EMPLOYEE', ?, ?, ?, '2026-01-01', 1, 'APPROVED', ?, ?, 'e2e', 'test')", c, `D-${T}-${n}`, id, p1, s1, p1, s1); return id; };
  const sup = emp('Supervisor Raju', ws);
  const crew = org("INSERT INTO hr_crews (company_id, crew_site_id, code, name, trade, supervisor_id, project_id, site_id, created_by, source_type) VALUES (?, ?, ?, 'Fitters gang', 'Fitter', ?, ?, ?, 'e2e', 'test')", c, s1, `${T}-C1`, sup, p1, s1);
  const members = ['Venkatesh', 'Lakshmi', 'Srinu'].map((name) => { const id = emp(name); org("INSERT INTO hr_crew_members (company_id, crew_id, person_type, person_id, from_date, project_id, site_id, created_by, source_type) VALUES (?, ?, 'EMPLOYEE', ?, '2026-01-01', ?, ?, 'e2e', 'test')", c, crew, id, p1, s1); return id; });
  d.close();
  const punches = () => { const x = db(); const r = x.prepare("SELECT * FROM att_punches WHERE company_id = ? AND method = 'SUPERVISOR' AND deleted_at IS NULL").all(c); x.close(); return r; };

  const { page, context } = await open(browser, info, c, 'WSUP', `${t}-ws`, '/att/crew-punch', { geolocation: { latitude: LAT, longitude: LNG, accuracy: 10 }, permissions: ['geolocation'] });
  const errors = watch(page);
  await expect(page.getByTestId('crew-punch')).toBeVisible();
  await page.waitForTimeout(2500); // the offline engine keeps the supervisor's crews
  await context.setOffline(true);
  await expect(page.getByTestId('cp-offline')).toBeVisible();
  await page.getByTestId('cp-crew-offline').selectOption(String(crew));
  await expect(page.getByTestId('cp-member')).toHaveCount(3);
  await page.getByTestId('cp-all').check();
  await page.getByTestId('cp-photo').setInputFiles({ name: 'gang.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByTestId('cp-thumb')).toBeVisible();
  await page.getByTestId('cp-send').click();
  await expect(page.getByTestId('cp-offline-saved')).toBeVisible(); await noOverflow(page);
  expect(punches().length, 'nothing reached the server while offline').toBe(0);
  await context.setOffline(false);
  await expect.poll(() => punches().length, { timeout: 40_000 }).toBe(3);
  const got = punches(); expect(got.map((p) => p.person_id).sort()).toEqual([...members].sort());
  expect(got.every((p) => p.recorded_by === `${t}-ws`)).toBe(true);
  expect(errors, errors.join('\n')).toEqual([]);
});
