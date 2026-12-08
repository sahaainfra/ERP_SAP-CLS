import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';

// PACK-34 (ff.site.pack34), built on the 14.02 browser fixtures: the DPR on the phone timed under 5 minutes of scripted input, then shared.
// Part 14.02 in the browser (development-header mode, port 3100): the site engineer fills the daily progress report on the phone step by step (prefilled from the work authorisation, the attendance, the stores and the
// plant log; the masons reported above the attendance need a reason; a photo from the camera), sends it, and it reaches the server with its photo; the construction manager approves it from the report; the register
// shows the day with no report; the report of the day adds it up and exports; the compliance page shows the missing day; and a report of yesterday made with no signal waits on the phone and goes when it returns.
const H = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}` });
function watch(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|status of (400|401|403|404|409|410|422|429)|WebSocket|socket\.io|ERR_INTERNET_DISCONNECTED|Cannot reach the server|net::ERR/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const api = async (request, c, roles, user, method, path, data) => {
  const res = await request[method](`/api/v1${path}`, { headers: H(roles, c, user), data });
  expect(res.status(), `${method} ${path}: ${await res.text()}`).toBeLessThan(300);
  return (await res.json()).data;
};
async function company(request, code) {
  const id = (await api(request, 1, 'SYSADM', 'e2e-setup', 'post', '/iam/org/companies', { code, legalName: `${code} Infra Pvt Ltd`, shortName: code })).id;
  const get = await request.get('/api/v1/core/company-settings', { headers: H('SYSADM', id, 'e2e-setup') });
  const version = get.ok() ? (await get.json()).data?.version : undefined;
  await api(request, id, 'SYSADM', 'e2e-setup', 'put', '/core/company-settings', { legalName: `${code} Infra Pvt Ltd`, reason: 'initial set-up', ...(version ? { version } : {}) });
  await api(request, id, 'SYSADM', 'e2e-setup', 'post', '/core/financial-years', { startDate: '2026-04-01' });
  return id;
}
const open = async (browser, info, c, roles, user, path) => {
  const { baseURL, viewport, hasTouch } = info.project.use;
  const context = await browser.newContext({ baseURL, viewport, hasTouch, acceptDownloads: true });
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept()); // P386-P390: submit, approve, close and issue are asked first
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user, roles, company: String(c) });
  await page.goto(path);
  return { page, context };
};
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const OUT = 'test-results/pack34';
const shot = async (page, name, info) => page.screenshot({ path: `${OUT}/${info.project.name}-${name}.png`, fullPage: true });
const ist = (n) => new Date(Date.now() + 19_800_000 - n * 86_400_000).toISOString().slice(0, 10);
const TODAY = ist(0); const Y = ist(1);

function seed(c, t) {
  const db = new DatabaseSync('data/e2e.sqlite'); db.exec('PRAGMA busy_timeout = 8000;');
  for (const [n, roles] of [['plan', ['PLAN']], ['pcm', ['PCMGR']], ['se', ['SE']], ['cm', ['CM']], ['pm', ['PM']]]) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, `${t}-${n}`, `${n} ${t}`, JSON.stringify(roles), `${t}-${n}@example.com`);
  const T = t.toUpperCase(); const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower R', 'BUILDING', 'ACTIVE')").run(c, `${T}-R`).lastInsertRowid);
  const site = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Tower R site', 'ACTIVE')").run(c, pid, `${T}-S1`).lastInsertRowid);
  const zone = Number(db.prepare("INSERT INTO proj_locations (company_id, project_id, loc_type, code, name, created_by) VALUES (?, ?, 'ZONE', 'ZA', 'Zone A', 'e2e')").run(c, pid).lastInsertRowid);
  const crew = Number(db.prepare("INSERT INTO hr_crews (company_id, crew_site_id, code, name, trade) VALUES (?, ?, ?, 'Masons', 'Mason')").run(c, site, `${T}-M1`).lastInsertRowid);
  const cat = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, ?, 'DPR e2e', ?, '[]', '[]', 'EST', 'ACTIVE')").run(c, `${T}C`, `R${T.slice(-4)}`).lastInsertRowid);
  const cement = Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status) VALUES (?, ?, 'Cement', 'MATERIAL', ?, 'BAG', '2026-01-01', 'ACTIVE')").run(c, `${T}-CEM`, cat).lastInsertRowid);
  const contractor = Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, name_key, constitution, partner_status, steward_role, created_by, source_type) VALUES (?, ?, 'Ace Labour', ?, 'PRIVATE_LIMITED', 'ACTIVE', 'COMMGR', 'e2e', 'e2e')").run(c, `${T}-ACE`, `ace labour ${T}`).lastInsertRowid);
  const workers = [1, 2, 3, 4].map((i) => { const id = Number(db.prepare("INSERT INTO lab_workers (company_id, doc_no, doc_date, worker_code, name, dob, gender, trade_code, skill_category, contractor_id, status, created_by, source_type) VALUES (?, ?, '2026-01-01', ?, ?, '1990-01-01', 'MALE', 'Mason', 'SKILLED', ?, 'APPROVED', 'e2e', 'e2e')").run(c, `LW/${T}${i}`, `${T}W${i}`, `Worker ${i}`, contractor).lastInsertRowid); db.prepare('UPDATE lab_workers SET root_id = id WHERE id = ?').run(id); return id; });
  const desig = Number(db.prepare("INSERT INTO org_designations (company_id, code, name) VALUES (?, ?, 'Site Engineer')").run(c, `${T}D`).lastInsertRowid);
  const emp = Number(db.prepare("INSERT INTO hr_employees (company_id, emp_code, first_name, full_name, name_key, gender, dob, mobile, employment_type, doj, designation_id, created_by, source_type) VALUES (?, ?, 'Ravi', 'Ravi Kumar', ?, 'MALE', '1990-01-01', ?, 'PERMANENT', '2026-01-01', ?, 'e2e', 'e2e')").run(c, `${T}E1`, `ravi ${T}`, `9${String(c).padStart(9, '0')}`, desig).lastInsertRowid);
  const att = (type, id, date, status) => db.prepare("INSERT INTO att_daily (company_id, person_type, person_id, work_date, daily_site_id, status, worked_minutes, paid_day, computed_at, period_start, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, 480, 1, ?, ?, 'e2e', 'e2e')").run(c, type, id, date, site, status, new Date().toISOString(), `${date.slice(0, 8)}01`);
  for (const date of [TODAY, Y]) { for (const w of workers.slice(0, 3)) att('WORKER', w, date, 'PRESENT'); att('WORKER', workers[3], date, 'HALF_DAY'); att('EMPLOYEE', emp, date, 'PRESENT'); }
  db.close(); return { u: (k) => `${t}-${k}`, pid, site, zone, crew, cement, T };
}
function plan(s, sid, c) {
  const db = new DatabaseSync('data/e2e.sqlite'); db.exec('PRAGMA busy_timeout = 8000;');
  const a10 = db.prepare("SELECT id FROM plan_activities WHERE schedule_id = ? AND code = 'A10'").get(sid).id;
  db.prepare("UPDATE plan_activities SET qty = 100000, uom = 'm3', location_id = ? WHERE id = ?").run(s.zone, a10);
  db.prepare("INSERT INTO plan_activity_resources (company_id, schedule_id, activity_id, resource_type, item_id, res_key, label, uom, basis, qty_total, qty_per_day) VALUES (?, ?, ?, 'MATERIAL', ?, ?, 'Cement', 'BAG', 'TOTAL', 200000, 40000)").run(c, sid, a10, s.cement, `item:${s.cement}`);
  db.close(); return a10;
}
async function approveWa(request, c, s, id) {
  const sub = await api(request, c, 'SE', s.u('se'), 'post', `/site/work-authorisations/${id}/submit`, {}); const inst = sub.workflowInstanceId;
  for (const [roles, user] of [['CM', s.u('cm')], ['PM', s.u('pm')]]) { const task = (await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === inst); expect(task, `${user} has the task`).toBeTruthy(); await api(request, c, roles, user, 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'checked' }); }
}

test('PACK-34 a DPR is made on the phone in under 5 minutes of scripted input from the prefilled day, then shared as a PDF and as a WhatsApp message', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const t = `r${info.project.name[0]}${Date.now().toString(36).slice(-5)}`; const c = await company(request, t.toUpperCase()); const s = seed(c, t);
  const P = (m, path, data) => api(request, c, 'PLAN', s.u('plan'), m, path, data);
  const cal = await P('post', '/plan/calendars', { code: 'SIX', name: 'Six-day week', workWeek: '1111110', reason: 'The site works Monday to Saturday' }); await api(request, c, 'PCMGR', s.u('pcm'), 'post', `/plan/calendars/${cal.id}/activate`, {});
  const sch = await P('post', '/plan/schedules', { projectId: s.pid, name: 'Tower R schedule', calendarId: cal.id, startDate: '2026-04-06' });
  await P('post', `/plan/schedules/${sch.id}/import`, { rows: [{ code: 'A10', name: 'Excavation', duration: 5 }, { code: 'A20', name: 'Raft concrete', duration: 3, predecessors: 'A10' }] }); await P('post', `/plan/schedules/${sch.id}/calculate`, {}); const a10 = plan(s, sch.id, c);
  const SE = (m, path, data) => api(request, c, 'SE', s.u('se'), m, path, data);
  // today's work: an emergency WA (usable at once); yesterday's: a WA approved by the construction manager and the project manager, with no report yet
  const waBody = (date, extra = {}) => ({ siteId: s.site, planDate: date, activityId: a10, plannedQty: 10, startTime: '08:00', endTime: '17:00', ...extra });
  const wt = await SE('post', '/site/work-authorisations', waBody(TODAY, { emergency: true, emergencyReason: 'The pump failed and the pit floods' }));
  const wy = await SE('post', '/site/work-authorisations', waBody(Y, { crews: [{ crewId: s.crew }] })); await approveWa(request, c, s, wy.id);
  await SE('post', '/site/wa-uses', { projectId: s.pid, waId: wt.id, kind: 'MATERIAL_ISSUE', srcEntity: 'inv_issue', srcId: `${t}-MI1`, itemId: s.cement, qty: 12, date: TODAY });
  const dbw = new DatabaseSync('data/e2e.sqlite'); dbw.exec('PRAGMA busy_timeout = 8000;'); dbw.prepare("UPDATE pcs_control_points SET mode = 'WARN' WHERE company_id = ? AND code = 'CP-SITE-02'").run(c); dbw.close();
  await SE('post', '/site/wa-uses', { projectId: s.pid, waId: wt.id, kind: 'PLANT_LOG', srcEntity: 'plant_log', srcId: `${t}-PL1`, trade: 'Tower crane', qty: 8, date: TODAY });

  // ---- the phone: step by step, timed (PACK-34: under 5 minutes of scripted input) ----
  { const dbf = new DatabaseSync('data/e2e.sqlite'); dbf.exec('PRAGMA busy_timeout = 8000;'); dbf.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.site.pack34', ?, 'PACK-34 browser fixture', 0, 1)").run(c); dbf.close(); }
  const started = Date.now();
  const r = await open(browser, info, c, 'SE', s.u('se'), '/site/dpr-entry'); const errors = watch(r.page); const page = r.page;
  await expect(page.getByTestId('site-dpr-entry')).toBeVisible(); await expect(page.getByTestId('dpr-site')).toHaveValue(String(s.site)); await expect(page.getByTestId('dpr-net')).toContainText('Online');
  await shot(page, '01-entry-day', info); await noOverflow(page); await page.getByTestId('dpr-start').click();
  await expect(page.getByTestId('dpr-work-line')).toHaveCount(1); await expect(page.getByTestId('dpr-work-qty')).toHaveValue('10'); await shot(page, '02-entry-work', info); await noOverflow(page); await page.getByTestId('dpr-next').click();
  const labour = page.getByTestId('dpr-labour-line'); await expect(labour).toHaveCount(2); const masons = labour.filter({ hasText: 'Mason' }); await expect(masons.getByTestId('dpr-labour-md')).toHaveValue('3.5');
  await masons.getByTestId('dpr-labour-md').fill('5'); await expect(masons.getByTestId('dpr-reason-labour')).toBeVisible(); await masons.getByTestId('dpr-reason-labour').fill('Two masons worked a long day to finish the pit'); await shot(page, '03-entry-labour', info); await noOverflow(page); await page.getByTestId('dpr-next').click();
  await expect(page.getByTestId('dpr-material-line')).toHaveCount(1); await expect(page.getByTestId('dpr-equipment-line')).toHaveCount(1); await page.getByTestId('dpr-next').click();
  await page.getByTestId('dpr-weather').selectOption('RAIN'); await page.getByTestId('dpr-note-kind').selectOption('HINDRANCE'); await page.getByTestId('dpr-add-note').click(); await page.getByTestId('dpr-note-line').locator('textarea').fill('Rain stopped the pour for two hours'); await page.getByTestId('dpr-nextday').fill('Raft concrete on zone A'); await shot(page, '04-entry-notes', info); await page.getByTestId('dpr-next').click();
  await page.getByTestId('dpr-photo-input').setInputFiles([{ name: 'pit.png', mimeType: 'image/png', buffer: PNG }]); await expect(page.getByTestId('dpr-photo-line')).toHaveCount(1); await page.getByTestId('dpr-next').click();
  await expect(page.getByTestId('dpr-summary')).toContainText('6 man-days'); await shot(page, '05-entry-send', info); await noOverflow(page); await page.getByTestId('dpr-submit').click();
  await expect(page.getByTestId('dpr-queued')).toHaveAttribute('data-state', 'sent', { timeout: 40_000 });
  const seconds = (Date.now() - started) / 1000; expect(seconds, `the report took ${seconds} s on the phone`).toBeLessThan(300);
  // ---- share: the PDF (downloaded where the browser cannot share files) and the message (WhatsApp opens where there is no share sheet) ----
  const dprId = (await api(request, c, 'SE', s.u('se'), 'get', '/site/dprs'))[0].id;
  await page.goto(`/site/dprs?id=${dprId}`); await expect(page.getByTestId('dpr-object')).toBeVisible(); await page.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }); });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('dpr-share-pdf').click()]); expect(dl.suggestedFilename()).toMatch(/\.pdf$/); await expect(page.getByTestId('dpr-shared')).toHaveAttribute('data-how', 'downloaded');
  await page.evaluate(() => { globalThis.__opened = []; globalThis.open = (u) => { globalThis.__opened.push(u); return null; }; }); // the test machine has no way out to WhatsApp: the link is checked, not followed
  await page.getByTestId('dpr-share-text').click(); await expect(page.getByTestId('dpr-shared')).toHaveAttribute('data-how', 'whatsapp'); const opened = await page.evaluate(() => globalThis.__opened);
  expect(opened.length).toBe(1); expect(opened[0]).toMatch(/^https:\/\/wa\.me\/\?text=/); expect(decodeURIComponent(opened[0])).toContain('Daily progress report');
  await noOverflow(page); await shot(page, 'pack34-share', info);
  expect(errors, errors.join('\n')).toEqual([]);
});
