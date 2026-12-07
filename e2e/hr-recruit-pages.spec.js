import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, everySize, open, watch } from './cls-page-helpers.js';
import { hrCompany, hrRecruit } from './hr-seed.js';

// Development-header mode (port 3100; ff.hr.p0701, ff.hr.p0702 and ff.hr.p0714 are on in test). The CLS checks of P176 Gate (GatePages.jsx), P177 Employee Directory, P178 Employee 360, P179 New
// Employee, P180 Manpower Requisitions, P181 Requisition, P182 New Requisition, P183 Candidate Pipeline, P184 Candidate and P185 Offers: each figure and count the server's own, the state of each page in
// the address (kept on reload and Back), the export of a list the same rows as the list, every form's problems said before anything is sent and nothing sent twice, the role that may not, and three sizes.
// Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const rows = (page, root) => page.locator(`[data-testid="${root}"] tbody tr[data-testid^="row-"]`);
/** A list's total as the server counts it for this person and query. */
const total = async (request, h, roles, user, path) => (await (await api(request, h.c, roles, user, 'get', path, undefined, false)).json()).meta.total;
const viaMenu = async (page, path) => {
  await menu(page);
  await expect(page.locator(`nav a[href="${path}"]`).first()).toBeAttached();
};
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

test('FR-16 P176 Gate: the counts the server\'s, the criteria filter in the address kept on reload and Back, what is shown said with the time read, a filter no criterion has, the report, a reader, a role without access and the parent link', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P176${run}`);
  const g0 = await api(request, h.c, 'ITADM', h.u.it, 'get', '/hr/gates/G2');
  // the parent action: the gate is opened from Programme Gates; the gate itself is not in the menu
  const { page } = await open(browser, info, h.c, 'ITADM', h.u.it, '/admin/gates');
  const errors = watch(page);
  await viaMenu(page, '/admin/gates');
  await expect(page.locator('nav a[href="/admin/gate"]')).toHaveCount(0);
  await page.getByTestId('gate-G2').getByRole('link').click();
  await expect(page).toHaveURL(/\/admin\/gate\?code=G2$/);
  // the header's counts are the server's; what is shown is said with the time it was read
  await expect(page.getByTestId('gate-met')).toContainText(`${g0.counts.met} of ${g0.counts.total}`);
  await expect(page.getByTestId('gate-notmet')).toContainText(String(g0.counts.notMet));
  await expect(page.getByTestId('gate-open')).toContainText(String(g0.counts.open));
  await expect(page.getByTestId('gate-asof')).toContainText('Read on');
  await expect(page.getByTestId('gate-asof')).toContainText(`showing ${g0.criteria.length} of ${g0.criteria.length} criteria`);
  // a criterion reviewed as met, then the Met filter: in the address, the server's criteria of that status
  const first = page.getByTestId(`criterion-${g0.criteria[0].code}`);
  await first.getByRole('button', { name: 'Met', exact: true }).click();
  await expect(first).toHaveAttribute('data-status', 'MET');
  const g1 = await api(request, h.c, 'ITADM', h.u.it, 'get', '/hr/gates/G2');
  const met = g1.criteria.filter((c) => c.status === 'MET').length;
  await expect(page.getByTestId('gate-met')).toContainText(`${g1.counts.met} of ${g1.counts.total}`);
  await page.getByTestId('gate-filter-MET').click();
  await expect(page).toHaveURL(/criteria=MET/);
  await expect(page.locator('[data-testid^="criterion-G2"]')).toHaveCount(met);
  await expect(page.getByTestId('gate-asof')).toContainText(`showing ${met} of ${g1.criteria.length} criteria`);
  await everySize(page, page.getByTestId('gate'), 'p176-after');
  // a reload keeps it; the gates opened and Back comes to the same filter
  await page.reload();
  await expect(page.getByTestId('gate-filter-MET')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-testid^="criterion-G2"]')).toHaveCount(met);
  await page.getByTestId('gate-back').click();
  await expect(page).toHaveURL(/\/admin\/gates/);
  await page.goBack();
  await expect(page).toHaveURL(/criteria=MET/);
  await expect(page.locator('[data-testid^="criterion-G2"]')).toHaveCount(met);
  // a filter no criterion has: said, with all criteria back
  const empty = ['NOT_MET', 'OPEN', 'MET'].find((k) => !g1.criteria.some((c) => c.status === k));
  if (empty) {
    await page.getByTestId(`gate-filter-${empty}`).click();
    await expect(page.getByTestId('gate-criteria-none')).toContainText('No criterion of G2 is');
    await page.getByTestId('gate-criteria-all').click();
    await expect(page.locator('[data-testid^="criterion-G2"]')).toHaveCount(g1.criteria.length);
    await expect(page).not.toHaveURL(/criteria=/);
  }
  // the PDF report: its own name, the same scope as before
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('gate-report').click()]);
  expect(download.suggestedFilename()).toBe('gate-G2-report.pdf');
  await expect(page.getByTestId('gate-report')).toBeEnabled();
  // the HR manager reads the same criteria from a link, without review or sign-off
  const hr = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/admin/gate?code=G2&criteria=MET');
  await expect(hr.page.locator('[data-testid^="criterion-G2"]')).toHaveCount(met);
  await expect(hr.page.getByTestId('gate-submit')).toHaveCount(0);
  await expect(hr.page.getByRole('button', { name: 'Met', exact: true })).toHaveCount(0);
  // no gate chosen: said, with the way to the gates; a site engineer may not
  await hr.page.goto('/admin/gate');
  await expect(hr.page.getByTestId('gate-none-chosen')).toContainText('Open a gate from the list');
  const se = await open(browser, info, h.c, 'SE', h.u.se, '/admin/gate?code=G2');
  await expect(se.page.locator('main')).toContainText('hr.gate.view');
  await expect(se.page.locator('[data-testid^="criterion-"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('FR-17 P177 Employee Directory: the count the server\'s, quick filters and search in the address kept on reload and Back from an employee, the export the same rows, no match said with Clear, a supervisor\'s team, and an employee without access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P177${run}`);
  await h.active();
  await h.active({ departmentId: h.dept.acc });
  await h.active({ locationType: 'SITE', siteId: h.site });
  await h.pending();
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr/employees');
  const errors = watch(page);
  await viaMenu(page, '/hr/employees');
  const all = await total(request, h, 'HRMGR', h.u.hr, '/hr/employees?page=1&pageSize=25');
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows(page, 'employee-directory')).toHaveCount(all);
  // a quick filter: in the address, the server's rows for it, said in words; the export holds the same rows
  await page.getByTestId('ed-location').selectOption('SITE');
  await expect(page).toHaveURL(/location=SITE/);
  const site = await total(request, h, 'HRMGR', h.u.hr, '/hr/employees?page=1&pageSize=25&filter[locationType]=SITE');
  expect(site).toBe(1);
  await expect(rows(page, 'employee-directory')).toHaveCount(site);
  await expect(page.getByTestId('list-count')).toHaveText(` (${site})`);
  await expect(page.getByTestId('ed-said')).toContainText('Site');
  const exp = await api(request, h.c, 'HRMGR', h.u.hr, 'get', '/hr/employees/export?format=csv&filter[locationType]=SITE', undefined, false);
  expect(exp.status()).toBe(200);
  expect(Number(exp.headers()['x-export-rows'])).toBe(site);
  await everySize(page, page.getByTestId('employee-directory'), 'p177-after');
  // the search too; a reload keeps both; an employee opened and Back opens the same list
  await page.getByTestId('ed-clear').click();
  await expect(page).not.toHaveURL(/location=/);
  await page.getByRole('searchbox', { name: /Search Employee Directory/ }).fill('Venkat');
  await expect(page).toHaveURL(/q=Venkat/);
  await expect(rows(page, 'employee-directory')).toHaveCount(1);
  await page.getByTestId('ed-type').selectOption('PERMANENT');
  await expect(page).toHaveURL(/type=PERMANENT/);
  await page.reload();
  await expect(page.getByTestId('ed-type')).toHaveValue('PERMANENT');
  await expect(rows(page, 'employee-directory')).toHaveCount(1);
  await rows(page, 'employee-directory').first().getByRole('link').first().click();
  await expect(page.getByTestId('employee-page')).toContainText('Venkat');
  await page.goBack();
  await expect(page).toHaveURL(/q=Venkat/);
  await expect(page).toHaveURL(/type=PERMANENT/);
  await expect(rows(page, 'employee-directory')).toHaveCount(1);
  // nothing matches the quick filters: said, with Clear back to every employee
  await page.getByRole('searchbox', { name: /Search Employee Directory/ }).fill('');
  await expect(page).not.toHaveURL(/q=/);
  await page.getByTestId('ed-type').selectOption('CONTRACT');
  await expect(page.getByText('No employee matches these filters')).toBeVisible();
  await page.getByTestId('ed-clear').click();
  await expect(rows(page, 'employee-directory')).toHaveCount(all);
  // a supervisor sees their own team as the server scopes it; an employee may not open the directory
  const se = await open(browser, info, h.c, 'SE', h.u.se, '/hr/employees');
  const team = await total(request, h, 'SE', h.u.se, '/hr/employees?page=1&pageSize=25');
  await expect(se.page.getByTestId('list-count')).toHaveText(` (${team})`);
  await expect(se.page.getByRole('button', { name: 'New employee' })).toHaveCount(0);
  const emp = await open(browser, info, h.c, 'EMP', h.u.emp, '/hr/employees');
  await expect(emp.page.locator('main')).toContainText('hr.employee.team.view');
  expect(errors).toEqual([]);
});

test('FR-18 P178 Employee 360: the header the server\'s record, the tab in the address kept on reload and Back, the time read, a tab the person may not see, the record of another for an employee, and their own record not linked', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P178${run}`);
  const e1 = await h.active();
  const server = await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/employees/${e1.id}`);
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr/employees');
  const errors = watch(page);
  await viaMenu(page, '/hr/employees/employee');
  await page.goto(`/hr/employees/employee?id=${e1.id}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${server.code} · ${server.name}`);
  await expect(page.getByTestId('e3-department')).toHaveText(server.department);
  await expect(page.getByTestId('e3-designation')).toContainText(server.designation);
  await expect(page.getByTestId('e3-asof')).toContainText('Read on');
  // the tab: in the address, kept on reload and on Back from another page
  await page.getByTestId('e3-tab-employment').click();
  await expect(page).toHaveURL(/tab=employment/);
  await everySize(page, page.getByTestId('employee-page'), 'p178-after');
  await page.reload();
  await expect(page.getByTestId('e3-tab-employment')).toHaveAttribute('aria-selected', 'true');
  await page.locator('.hr-back a').click();
  await expect(page).toHaveURL(/\/hr\/employees(\?|$)/);
  await page.goBack();
  await expect(page.getByTestId('e3-tab-employment')).toHaveAttribute('aria-selected', 'true');
  // a tab that is not there opens the first
  await page.goto(`/hr/employees/employee?id=${e1.id}&tab=nothing`);
  await expect(page.getByTestId('e3-tab-personal')).toHaveAttribute('aria-selected', 'true');
  // an employee: another person's record is not revealed (the server answers as for an id that is not there); their own, with no record linked, is said
  const emp = await open(browser, info, h.c, 'EMP', h.u.emp, `/hr/employees/employee?id=${e1.id}`);
  await expect(emp.page.locator('main')).toContainText('That employee does not exist');
  await expect(emp.page.locator('main')).not.toContainText(server.name);
  await emp.page.goto('/hr/employees/employee?me=1');
  await expect(emp.page.locator('main')).toContainText('not linked to an employee record');
  expect(errors).toEqual([]);
});

test('FR-19 P179 New Employee: an untouched form keeps nothing, a kept draft offered with Resume and Start again, the summary of what is missing with links to the fields, values kept after an error, a valid draft saved once, and a role that may not', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P179${run}`);
  const before = await total(request, h, 'HRMGR', h.u.hr, '/hr/employees?page=1&pageSize=25');
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr/employees');
  const errors = watch(page);
  await viaMenu(page, '/hr/employees/new');
  await page.goto('/hr/employees/new');
  // untouched: nothing is kept in the browser, and Cancel leaves without asking
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => localStorage.getItem('erp.hr.employee-draft'))).toBeNull();
  // Next with nothing: the summary names each missing field and moves to it
  await page.getByTestId('ne-next').click();
  const summary = page.getByTestId('ne-summary');
  for (const f of ['First name', 'Gender', 'Date of birth', 'Mobile']) await expect(summary).toContainText(f);
  await summary.getByRole('link', { name: /Mobile/ }).click();
  await expect(page.locator('#ne-f-mobile')).toBeFocused();
  await everySize(page, page.getByTestId('new-employee'), 'p179-after');
  // what was typed stays after the error, and is kept in this browser; a reload offers it instead of filling it in
  await page.getByTestId('ne-first').fill('Kiran');
  await page.getByTestId('ne-next').click();
  await expect(page.getByTestId('ne-first')).toHaveValue('Kiran');
  await expect(summary).not.toContainText('First name');
  await page.reload();
  await expect(page.getByTestId('ne-kept')).toContainText('Kiran');
  await expect(page.getByTestId('ne-first')).toHaveValue('');
  await page.getByTestId('ne-resume').click();
  await expect(page.getByTestId('ne-first')).toHaveValue('Kiran');
  await page.reload();
  await page.getByTestId('ne-fresh').click();
  await expect(page.getByTestId('ne-kept')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('erp.hr.employee-draft'))).toBeNull();
  // a valid draft, saved with one press even when pressed twice
  await page.getByTestId('ne-first').fill('Kiran');
  await page.getByTestId('ne-last').fill('Bhosale');
  await page.getByTestId('ne-gender').selectOption('MALE');
  await page.getByTestId('ne-dob').fill('1993-03-14');
  await page.getByTestId('ne-mobile').fill('9833300011');
  await page.getByTestId('ne-next').click();
  await page.locator('#emp-department').click();
  await page.getByRole('option', { name: /Engineering/ }).click();
  await page.locator('#emp-designation').click();
  await page.getByRole('option', { name: /Site Engineer/ }).first().click();
  await page.getByTestId('ne-doj').fill('2026-12-01');
  await page.getByTestId('ne-next').click();
  await page.getByTestId('ne-pan').fill('CCCPB3333C');
  await page.getByTestId('ne-acct').fill('50100099988877');
  await page.getByTestId('ne-ifsc').fill('HDFC0000240');
  await page.getByTestId('ne-acct-name').fill('Kiran Bhosale');
  await page.getByTestId('ne-next').click();
  await page.getByTestId('contact-name').first().fill('Lata Bhosale');
  await page.getByTestId('contact-relation').first().fill('Mother');
  await page.getByTestId('contact-phone').first().fill('9833300022');
  await page.getByTestId('ne-next').click();
  await page.getByTestId('ne-save').dblclick();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('New Employee: ');
  await expect.poll(() => total(request, h, 'HRMGR', h.u.hr, '/hr/employees?page=1&pageSize=25&filter[recordStatus]=DRAFT')).toBe(1);
  expect(await total(request, h, 'HRMGR', h.u.hr, '/hr/employees?page=1&pageSize=25')).toBe(before + 1);
  expect(await page.evaluate(() => localStorage.getItem('erp.hr.employee-draft'))).toBeNull();
  // a site engineer may not add an employee
  const se = await open(browser, info, h.c, 'SE', h.u.se, '/hr/employees/new');
  await expect(se.page.locator('main')).toContainText('hr.employee.create');
  await expect(se.page.getByTestId('ne-next')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('FR-20 P180 Manpower Requisitions: the count the server\'s for HR and for the hiring manager, search in the address kept on reload and Back from a requisition, the export the same rows, and a role without access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P180${run}`);
  const r = await hrRecruit(request, h, { candidates: false });
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr/requisitions');
  const errors = watch(page);
  await viaMenu(page, '/hr/requisitions');
  const all = await total(request, h, 'HRMGR', h.u.hr, '/hr/requisitions?page=1&pageSize=25');
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows(page, 'requisitions')).toHaveCount(all);
  const exp = await api(request, h.c, 'HRMGR', h.u.hr, 'get', '/hr/requisitions/export?format=csv', undefined, false);
  expect(Number(exp.headers()['x-export-rows'])).toBe(all);
  await everySize(page, page.getByTestId('requisitions'), 'p180-after');
  // the search: in the address, kept on reload and on Back from the requisition
  await page.getByRole('searchbox', { name: /Search Manpower Requisitions/ }).fill('REQ-00001');
  await expect(page).toHaveURL(/q=REQ-00001/);
  const one = await total(request, h, 'HRMGR', h.u.hr, '/hr/requisitions?page=1&pageSize=25&q=REQ-00001');
  await expect(rows(page, 'requisitions')).toHaveCount(one);
  await page.reload();
  await expect(rows(page, 'requisitions')).toHaveCount(one);
  await rows(page, 'requisitions').first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/hr/requisitions/requisition\\?id=${r.req}`));
  await page.goBack();
  await expect(page).toHaveURL(/q=REQ-00001/);
  await expect(rows(page, 'requisitions')).toHaveCount(one);
  // the hiring manager sees their own, as the server counts them; a site engineer may not
  const cm = await open(browser, info, h.c, 'CM', h.u.cm, '/hr/requisitions');
  await expect(cm.page.getByTestId('list-count')).toHaveText(` (${await total(request, h, 'CM', h.u.cm, '/hr/requisitions?page=1&pageSize=25')})`);
  const se = await open(browser, info, h.c, 'SE', h.u.se, '/hr/requisitions');
  await expect(se.page.locator('main')).toContainText('hr.requisition.view');
  expect(errors).toEqual([]);
});

test('FR-21 P181 Requisition: the figures the server\'s, the tab in the address, a draft sent once, a short reason refused on the page before anything is sent, a withdrawal with a reason, and a role without access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P181${run}`);
  const r = await hrRecruit(request, h);
  const server = await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/requisitions/${r.req}`);
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, `/hr/requisitions/requisition?id=${r.req}`);
  const errors = watch(page);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(server.docNo);
  await expect(page.getByTestId('rp-positions')).toContainText(String(server.positions));
  await expect(page.getByTestId('rp-asof')).toContainText('Read on');
  // the candidates tab: in the address, each stage's count the server's, kept on reload
  await page.getByTestId('rp-tab-candidates').click();
  await expect(page).toHaveURL(/tab=candidates/);
  for (const n of Object.values(server.candidates)) if (n) await expect(page.getByTestId('rp-candidates')).toContainText(String(n));
  await everySize(page, page.getByTestId('requisition-page'), 'p181-after');
  await page.reload();
  await expect(page.getByTestId('rp-tab-candidates')).toHaveAttribute('aria-selected', 'true');
  // the hiring manager's draft: sent with one press even when pressed twice
  const cm = await open(browser, info, h.c, 'CM', h.u.cm, `/hr/requisitions/requisition?id=${r.draft}`);
  const cerrors = watch(cm.page);
  await cm.page.getByTestId('rp-submit').dblclick();
  await expect(cm.page.getByTestId('rp-note')).toContainText('Sent for approval');
  await expect(cm.page.getByTestId('rp-submit')).toHaveCount(0);
  expect((await api(request, h.c, 'CM', h.u.cm, 'get', `/hr/requisitions/${r.draft}`)).status).toBe('SUBMITTED');
  // a withdrawal: a short reason is said on the page and nothing is sent; a real reason withdraws it
  await cm.page.getByTestId('rp-withdraw').click();
  await cm.page.getByTestId('rp-reason').fill('no');
  await cm.page.getByTestId('rp-reason-go').click();
  await expect(cm.page.getByTestId('rp-reason-form')).toContainText('at least 5 characters');
  expect((await api(request, h.c, 'CM', h.u.cm, 'get', `/hr/requisitions/${r.draft}`)).status).toBe('SUBMITTED');
  await cm.page.getByTestId('rp-reason').fill('The second shift is not starting this quarter');
  await cm.page.getByTestId('rp-reason-go').click();
  await expect(cm.page.getByTestId('rp-note')).toContainText('Withdrawn');
  expect((await api(request, h.c, 'CM', h.u.cm, 'get', `/hr/requisitions/${r.draft}`)).status).toBe('DRAFT');
  // a site engineer may not
  const se = await open(browser, info, h.c, 'SE', h.u.se, `/hr/requisitions/requisition?id=${r.req}`);
  await expect(se.page.locator('main')).toContainText('hr.requisition.view');
  expect(errors).toEqual([]);
  expect(cerrors).toEqual([]);
});

test('FR-22 P182 New Requisition: untouched Cancel leaves, every problem said in a summary with links before anything is sent, values kept, a valid requisition sent once with the plan check, and a role that may not', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P182${run}`);
  await api(request, h.c, 'HRMGR', h.u.hr, 'put', '/hr/plans', { departmentId: h.dept.eng, designationId: h.desig, approvedPositions: 5, validFrom: '2026-04-01', reason: 'Approved headcount of the year' });
  const count = () => total(request, h, 'CM', h.u.cm, '/hr/requisitions?page=1&pageSize=25');
  const { page } = await open(browser, info, h.c, 'CM', h.u.cm, '/hr/requisitions');
  const errors = watch(page);
  await viaMenu(page, '/hr/requisitions/new');
  await page.goto('/hr/requisitions/new');
  // untouched: Cancel leaves without asking
  const asked = [];
  const onDialog = (d) => { asked.push(d.message()); d.dismiss(); };
  page.on('dialog', onDialog);
  await page.getByTestId('nr-cancel').click();
  await expect(page).toHaveURL(/\/hr\/requisitions$/);
  page.off('dialog', onDialog);
  expect(asked, 'an untouched form leaves without asking').toEqual([]);
  await page.goto('/hr/requisitions/new');
  // the problems the page can see, before anything is sent: one summary, each line a link to its field
  await page.getByTestId('nr-ctc-min').fill('900000');
  await page.getByTestId('nr-ctc-max').fill('600000');
  await page.getByTestId('nr-required').fill('2026-01-15');
  await page.getByTestId('nr-send').click();
  const summary = page.getByTestId('nr-summary');
  await expect(summary).toContainText('Department: required');
  await expect(summary).toContainText('Designation: required');
  await expect(summary).toContainText('must not be below the CTC from');
  await expect(summary).toContainText('must not be before today');
  expect(await count()).toBe(0);
  await summary.getByRole('link', { name: /Required by/ }).click();
  await expect(page.locator('#nr-f-requiredBy')).toBeFocused();
  await expect(page.getByTestId('nr-ctc-min')).toHaveValue('900000');
  await everySize(page, page.getByTestId('new-requisition'), 'p182-after');
  // typed and Cancel: it asks; staying keeps the values
  page.once('dialog', (d) => d.dismiss());
  await page.getByTestId('nr-cancel').click();
  await expect(page.getByTestId('nr-ctc-max')).toHaveValue('600000');
  // valid: the plan check, then sent once even when pressed twice
  await page.locator('#nr-department').click(); await page.getByRole('option', { name: /Engineering/ }).click();
  await page.locator('#nr-designation').click(); await page.getByRole('option', { name: /Site Engineer/ }).first().click();
  await page.getByTestId('nr-ctc-min').fill('600000');
  await page.getByTestId('nr-ctc-max').fill('900000');
  await page.getByTestId('nr-required').fill(today());
  await page.getByTestId('nr-why').fill('A new package of work needs two more site engineers');
  await expect(page.getByTestId('nr-plan')).toContainText('Within the headcount plan');
  await page.getByTestId('nr-send').dblclick();
  await expect(page.getByTestId('rp-sent')).toBeVisible();
  expect(await count()).toBe(1);
  // a site engineer may not raise one
  const se = await open(browser, info, h.c, 'SE', h.u.se, '/hr/requisitions/new');
  await expect(se.page.locator('main')).toContainText('hr.requisition.create');
  expect(errors).toEqual([]);
});

test('FR-23 P183 Candidate Pipeline: the count the server\'s board, the requisition and the search in the address kept on reload and Back from a candidate, a move, a rejection with its reason asked on the page, and a role without access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P183${run}`);
  const r = await hrRecruit(request, h);
  const board = await api(request, h.c, 'HRMGR', h.u.hr, 'get', '/hr/candidates/board');
  const n = board.stages.reduce((s, x) => s + x.candidates.length, 0);
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr/recruitment');
  const errors = watch(page);
  await viaMenu(page, '/hr/recruitment');
  await expect(page.getByTestId('cp-count')).toContainText(`${n} candidates shown`);
  for (const s of board.stages) await expect(page.getByTestId(`cp-col-${s.stage}`).locator('h2 .num')).toHaveText(String(s.candidates.length));
  await everySize(page, page.getByTestId('pipeline'), 'p183-after');
  // the requisition and the name: in the address, kept on reload and on Back from the candidate
  await page.getByTestId('cp-requisition').selectOption(String(r.req));
  await expect(page).toHaveURL(new RegExp(`requisitionId=${r.req}`));
  await page.getByTestId('cp-search').fill('Vikram');
  await expect(page).toHaveURL(/q=Vikram/);
  await expect(page.getByTestId('cp-card')).toHaveCount(1);
  await expect(page.getByTestId('cp-count')).toContainText('1 candidates shown');
  await page.reload();
  await expect(page.getByTestId('cp-search')).toHaveValue('Vikram');
  await expect(page.getByTestId('cp-card')).toHaveCount(1);
  await page.getByTestId('cp-card').getByRole('link').click();
  await expect(page.getByTestId('candidate-page')).toContainText('Vikram Joshi');
  await page.goBack();
  await expect(page).toHaveURL(/q=Vikram/);
  await expect(page.getByTestId('cp-card')).toHaveCount(1);
  // a move one step on
  await page.getByTestId('cp-move').selectOption('SCREENED');
  await expect(page.getByTestId('cp-col-SCREENED')).toContainText('Vikram Joshi');
  // a rejection: the reason asked on the page, a short one refused before anything is sent
  await page.getByTestId('cp-search').fill('Prakash');
  await expect(page).toHaveURL(/q=Prakash/);
  await expect(page.getByTestId('cp-card')).toHaveCount(1);
  await expect(page.getByTestId('cp-card')).toContainText('Prakash Nair');
  await page.getByTestId('cp-move').selectOption('REJECTED');
  await expect(page.getByTestId('cp-reject-form')).toContainText('Why is Prakash Nair rejected?');
  await page.getByTestId('cp-reject-reason').fill('no');
  await page.getByTestId('cp-reject-go').click();
  await expect(page.getByTestId('cp-reject-form')).toContainText('at least 5 characters');
  expect((await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/candidates/${r.cand.screened}`)).stage).toBe('SCREENED');
  await page.getByTestId('cp-reject-reason').fill('Did not clear the site safety test');
  await page.getByTestId('cp-reject-go').click();
  await expect(page.getByTestId('cp-col-REJECTED')).toContainText('Prakash Nair');
  expect((await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/candidates/${r.cand.screened}`)).stage).toBe('REJECTED');
  // a construction manager may not see the pipeline
  const cm = await open(browser, info, h.c, 'CM', h.u.cm, '/hr/recruitment');
  await expect(cm.page.locator('main')).toContainText('hr.candidate.view');
  expect(errors).toEqual([]);
});

test('FR-24 P184 Candidate: the header the server\'s, the tab in the address, the panel member without pay or HR tabs, a short reason refused on the page, an interview cancelled with its reason, and a role without access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P184${run}`);
  const r = await hrRecruit(request, h);
  const server = await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/candidates/${r.cand.selected}`);
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, `/hr/recruitment/candidate?id=${r.cand.selected}`);
  const errors = watch(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(server.name);
  await expect(page.getByTestId('cd-asof')).toContainText('Read on');
  // the offer tab: in the address, the server's offer, kept on reload
  await page.getByTestId('cd-tab-offer').click();
  await expect(page).toHaveURL(/tab=offer/);
  await expect(page.getByTestId('cd-offers')).toContainText(server.offers[0].docNo);
  await everySize(page, page.getByTestId('candidate-page'), 'p184-after');
  await page.reload();
  await expect(page.getByTestId('cd-tab-offer')).toHaveAttribute('aria-selected', 'true');
  // the panel member: no pay, no HR tabs; a link to an HR tab opens the first
  const cm = await open(browser, info, h.c, 'CM', h.u.cm, `/hr/recruitment/candidate?id=${r.cand.selected}&tab=offer`);
  await expect(cm.page.getByTestId('cd-tab-details')).toHaveAttribute('aria-selected', 'true');
  await expect(cm.page.getByTestId('cd-tab-offer')).toHaveCount(0);
  await expect(cm.page.getByTestId('candidate-page')).not.toContainText('8,50,000');
  await expect(cm.page.getByTestId('cd-actions')).toHaveCount(0);
  // a rejection with a short reason: said on the page, nothing sent
  await page.goto(`/hr/recruitment/candidate?id=${r.cand.applied}`);
  await page.getByTestId('cd-reject').click();
  await page.getByTestId('cd-reject-reason').fill('no');
  await page.getByTestId('cd-reject-go').click();
  await expect(page.getByTestId('cd-reject-form')).toContainText('at least 5 characters');
  expect((await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/candidates/${r.cand.applied}`)).stage).toBe('APPLIED');
  // an interview cancelled with its reason asked on the page
  await api(request, h.c, 'HRMGR', h.u.hr, 'post', `/hr/candidates/${r.cand.applied}/interviews`, { scheduledAt: '2027-01-20T10:30', panel: [h.u.cm] });
  await page.goto(`/hr/recruitment/candidate?id=${r.cand.applied}&tab=interviews`);
  await page.getByTestId('cd-iv-cancel').click();
  await page.getByTestId('cd-iv-cancel-reason').fill('no');
  await page.getByTestId('cd-iv-cancel-go').click();
  await expect(page.getByTestId('cd-iv-cancel-form')).toContainText('at least 5 characters');
  await page.getByTestId('cd-iv-cancel-reason').fill('The candidate asked for another date');
  await page.getByTestId('cd-iv-cancel-go').click();
  await expect(page.getByTestId('cd-iv-note')).toContainText('cancelled');
  expect((await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/candidates/${r.cand.applied}`)).interviews[0].result).toBe('CANCELLED');
  // a site engineer, not on any panel, is not told the candidate exists (the server answers as for any id it does not hold for them)
  const se = await open(browser, info, h.c, 'SE', h.u.se, `/hr/recruitment/candidate?id=${r.cand.selected}`);
  await expect(se.page.locator('main')).toContainText('That candidate does not exist');
  await expect(se.page.locator('main')).not.toContainText(server.name);
  expect(errors).toEqual([]);
});

test('FR-25 P185 Offers: the count the server\'s, search in the address kept on reload and Back from an offer, the export the same rows, the auditor reading, and a role without access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P185${run}`);
  const r = await hrRecruit(request, h);
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr/offers');
  const errors = watch(page);
  await viaMenu(page, '/hr/offers');
  const all = await total(request, h, 'HRMGR', h.u.hr, '/hr/offers?page=1&pageSize=25');
  expect(all).toBe(1);
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows(page, 'offers')).toHaveCount(all);
  const exp = await api(request, h.c, 'HRMGR', h.u.hr, 'get', '/hr/offers/export?format=csv', undefined, false);
  expect(Number(exp.headers()['x-export-rows'])).toBe(all);
  await everySize(page, page.getByTestId('offers'), 'p185-after');
  // the search: in the address, kept on reload and on Back from the offer
  await page.getByRole('searchbox', { name: /Search Offers/ }).fill('Ramesh');
  await expect(page).toHaveURL(/q=Ramesh/);
  await expect(rows(page, 'offers')).toHaveCount(await total(request, h, 'HRMGR', h.u.hr, '/hr/offers?page=1&pageSize=25&q=Ramesh'));
  await page.reload();
  await rows(page, 'offers').first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/hr/offers/offer\\?id=${r.offer}`));
  await page.goBack();
  await expect(page).toHaveURL(/q=Ramesh/);
  await expect(rows(page, 'offers')).toHaveCount(1);
  // the auditor reads the same offers; a construction manager may not
  const aud = await open(browser, info, h.c, 'AUD', h.u.aud, '/hr/offers');
  await expect(aud.page.getByTestId('list-count')).toHaveText(` (${await total(request, h, 'AUD', h.u.aud, '/hr/offers?page=1&pageSize=25')})`);
  const cm = await open(browser, info, h.c, 'CM', h.u.cm, '/hr/offers');
  await expect(cm.page.locator('main')).toContainText('hr.offer.view');
  expect(errors).toEqual([]);
});
