// Parts 24.03 and 24.04 (briefs P691–P695): the wage run, the wage register, contractor wage verification, the statutory calendar and the registers.
import { test, expect } from '@playwright/test';
import { H, iso, noOverflow, open } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { wageWorld } from './wage-fixture.js';

// P691–P695 at desktop, tablet and phone on the fixture of e2e/wage-fixture.js (a Telangana site with the departmental gang's approved and draft weekly
// runs, two contractors' wage sheets waiting for verification and one being compiled, last month's payroll locked and its ECR prepared): each form checks
// what the server checks before sending, in a summary that takes the focus, puts the server's answers (a run that overlaps, a check that exists, a stale
// version, a month that is not locked, a sheet with bad rows) in the summary or at their field and keeps what was typed; the register's dates, the year,
// the tab and the board's column are kept in the address; a run or a check that does not exist says so; deleting a run and returning a sheet are asked
// on the page; read-only roles are offered nothing to change and the server agrees; the menu and the direct link refuse the roles without the grant,
// the employee among them (M-01: nothing scrolls sideways).
const worlds = {};
const worldOf = (request, info) => { worlds[info.project.name] ??= wageWorld(request, `wg${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[info.project.name]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, w.u(role), path);
const refused = async (request, w, role, method, path, data) => { const res = await request[method](`/api/v1${path}`, { headers: H(role, w.c, w.u(role)), data }); expect(res.status()).toBe(403); };
const denied = async (browser, info, w, role, path) => { const { page, context } = await as(browser, info, w, role, path); await expect(page.getByTestId('no-permission')).toBeVisible(); const nav = await menu(page); await expect(nav.locator(`a[href="${path}"]`)).toHaveCount(0); await context.close(); };
// a task of the workflow decided by a role, with this test's own request context
const decide = async (request, w, role, docId) => { const res = await request.get('/api/v1/workflow/tasks?mine=assigned', { headers: H(role, w.c, w.u(role)) }); const task = (await res.json()).data.rows.find((x) => x.instance?.docId === String(docId)); expect(task, `${role} task of ${docId}`).toBeTruthy(); expect((await request.post(`/api/v1/workflow/tasks/${task.id}/act`, { headers: H(role, w.c, w.u(role)), data: { action: 'approve' } })).status()).toBe(200); };
const fyNow = () => { const d = iso(0); const y = Number(d.slice(5, 7)) >= 4 ? Number(d.slice(0, 4)) : Number(d.slice(0, 4)) - 1; return `${y}-${String((y + 1) % 100).padStart(2, '0')}`; };

test('P691 wage run: a new run checked, refused where it overlaps, computed; a worker\'s wages checked and refused on a stale version; delete asked on the page; the payment checked and recorded; read-only roles (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'PAY', '/payroll/wage-runs');
  await expect(page.getByTestId('wr-list')).toContainText(w.T);
  await expect((await menu(page)).locator('a[href="/payroll/wage-runs"]')).toHaveCount(1);
  if (await page.locator('.sh-drawer[open]').isVisible()) await page.keyboard.press('Escape');
  // the steps of the list page are a list, not tabs that do nothing
  await expect(page.getByTestId('wr-page').getByRole('tab')).toHaveCount(0);
  // nothing chosen: the summary takes the focus and names the site and the contractor
  await page.getByTestId('wr-create').click();
  await expect(page.getByTestId('wr-new-errors')).toBeFocused();
  await expect(page.getByTestId('wr-site')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('wr-contractor')).toHaveAttribute('aria-invalid', 'true');
  // a first day in the future: said at the field, the choices kept
  await page.getByTestId('wr-site').selectOption(String(w.site)); await page.getByTestId('wr-contractor').selectOption(String(w.dept));
  await page.getByTestId('wr-from').fill(iso(7)); await page.getByTestId('wr-create').click();
  await expect(page.getByTestId('wr-from')).toHaveAttribute('aria-invalid', 'true');
  // the week of the draft: the server's conflict in the summary, what was chosen kept
  await page.getByTestId('wr-from').fill(w.weeks[1]); await page.getByTestId('wr-create').click();
  await expect(page.getByTestId('wr-new-errors')).toContainText('already covers');
  await expect(page.getByTestId('wr-site')).toHaveValue(String(w.site));
  // last week: computed, and the run opens
  await page.getByTestId('wr-from').fill(w.weeks[2]); await page.getByTestId('wr-create').click();
  await expect(page.getByTestId('wr-run')).toHaveAttribute('data-status', 'DRAFT');
  await expect(page.getByTestId('wr-lines').locator(':scope > li')).toHaveCount(2);
  const id = Number(new URL(page.url()).searchParams.get('id'));
  // a worker's wages: an amount that is not one, a correction without its reason, then saved
  await page.getByTestId(`wr-line-${w.w1}`).locator('button.pay-open').click();
  await page.getByTestId('wr-edit-allowances').fill('abc'); await page.getByTestId('wr-edit-days').fill('1');
  await page.getByTestId('wr-edit-save').click();
  await expect(page.getByTestId('wr-edit-errors')).toBeFocused();
  await expect(page.getByTestId('wr-edit-allowances')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('wr-edit-reason')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('wr-edit-allowances').fill('150'); await page.getByTestId('wr-edit-reason').fill('Muster corrected from the gate register');
  await page.getByTestId('wr-edit-save').click(); await expect(page.getByTestId('wr-edit')).toHaveCount(0);
  await expect(page.getByTestId('wr-note')).toBeVisible();
  // the helper's wages changed by someone else meanwhile: the conflict with Reload; after it the save goes through
  await page.getByTestId(`wr-line-${w.w2}`).locator('button.pay-open').click(); await page.getByTestId('wr-edit-canteen').fill('40');
  const run = (await (await request.get(`/api/v1/pay/wage-runs/${id}`, { headers: H('PAY', w.c, w.u('PAY')) })).json()).data; const helper = run.lines.find((l) => l.workerCode === w.w2);
  expect((await request.patch(`/api/v1/pay/wage-runs/${id}/lines/${helper.id}`, { headers: H('PAY', w.c, w.u('PAY')), data: { advance: 10, version: helper.version } })).status()).toBe(200);
  await page.getByTestId('wr-edit-save').click();
  await expect(page.getByTestId('wr-reload')).toBeVisible(); await expect(page.getByTestId('wr-edit-canteen')).toHaveValue('40');
  await page.getByTestId('wr-reload').click(); await page.getByTestId('wr-edit-save').click(); await expect(page.getByTestId('wr-edit')).toHaveCount(0);
  // deleting the draft is asked on the page; Not now leaves it
  await page.getByTestId('wr-delete').click(); await expect(page.getByTestId('wr-delete-ask')).toBeVisible();
  await page.getByTestId('wr-delete-ask-cancel').click(); await expect(page.getByTestId('wr-delete-ask')).toHaveCount(0); await expect(page.getByTestId('wr-run')).toHaveAttribute('data-status', 'DRAFT');
  // AskPanel restores the recreated Delete button on the next animation frame.
  await expect(page.getByTestId('wr-delete')).toBeFocused();
  // keyboard: the steps are tabs that the arrow keys move between
  await page.getByTestId('wr-step-muster').focus(); await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('wr-step-review')).toHaveAttribute('aria-selected', 'true'); await expect(page.getByTestId('wr-step-review')).toBeFocused();
  // a run that does not exist says so, with the way back
  await page.goto('/payroll/wage-runs?id=999999'); await expect(page.getByTestId('pay-missing')).toBeVisible();
  await noOverflow(page); await context.close();
  // the payment by the site accountant: nothing chosen, a bank payment without its reference, then the helper paid in cash
  const sacc = await as(browser, info, w, 'SACC', `/payroll/wage-runs?id=${w.approved}`);
  await expect(sacc.page.getByTestId('wr-step-pay')).toHaveAttribute('aria-selected', 'true');
  await sacc.page.getByTestId('wr-pay-go').click(); await expect(sacc.page.getByTestId('wr-pay-errors')).toBeFocused(); await expect(sacc.page.getByTestId('wr-pay-errors')).toContainText(/Choose the workers/);
  await sacc.page.getByTestId(`wr-pick-${w.w2}`).check(); await sacc.page.getByTestId('wr-mode').selectOption('BANK'); await sacc.page.getByTestId('wr-pay-go').click();
  await expect(sacc.page.getByTestId('wr-reference')).toHaveAttribute('aria-invalid', 'true');
  await sacc.page.getByTestId('wr-mode').selectOption('CASH'); await sacc.page.getByTestId('wr-pay-go').click();
  await expect(sacc.page.getByTestId('wr-paid')).toContainText('2 / 2'); await noOverflow(sacc.page); await sacc.context.close();
  // the director reads: told who prepares and pays, no send, no slips; the server agrees
  const dir = await as(browser, info, w, 'DIR', `/payroll/wage-runs?id=${w.draft}`);
  await expect(dir.page.getByTestId('wr-readonly')).toBeVisible(); await expect(dir.page.getByTestId('wr-submit')).toHaveCount(0); await expect(dir.page.getByTestId('wr-slips')).toHaveCount(0);
  await dir.page.goto('/payroll/wage-runs'); await expect(dir.page.getByTestId('wr-readonly')).toBeVisible(); await expect(dir.page.getByTestId('wr-new')).toHaveCount(0);
  await noOverflow(dir.page); await dir.context.close();
  await refused(request, w, 'DIR', 'post', `/pay/wage-runs/${w.draft}/compute`, {});
  await denied(browser, info, w, 'EMP', '/payroll/wage-runs'); await denied(browser, info, w, 'SUBCO', '/payroll/wage-runs');
});

test('P692 wage register: the run of the link marked, the dates kept in the address and checked, the export downloaded; a role without export told so (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'PAY', `/payroll/wage-register?run=${w.approved}`);
  await expect(page.getByTestId('wg-scope')).toContainText('1 run(s)');
  await expect(page.getByTestId('wg-rows').locator('[data-picked="1"]')).toHaveCount(2);
  // a first day after the last: said at the field, the register kept, the address unchanged
  await page.getByTestId('wg-from').fill('2099-01-01');
  await expect(page.getByTestId('wg-from')).toHaveAttribute('aria-invalid', 'true'); await expect(page.getByTestId('wg-rows')).toBeVisible();
  expect(page.url()).not.toContain('2099');
  // a good first day goes into the address and a reload keeps it
  await page.getByTestId('wg-from').fill(w.weeks[0]); await expect(page).toHaveURL(new RegExp(`from=${w.weeks[0]}`));
  await page.reload(); await expect(page.getByTestId('wg-from')).toHaveValue(w.weeks[0]); await expect(page.getByTestId('wg-scope')).toContainText(w.weeks[0]);
  // the export says it is working and downloads
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('wg-export').click()]);
  expect(download.suggestedFilename()).toContain('wage-register');
  await noOverflow(page); await context.close();
  const dir = await as(browser, info, w, 'DIR', '/payroll/wage-register');
  await expect(dir.page.getByTestId('wg-no-export')).toBeVisible(); await expect(dir.page.getByTestId('wg-export')).toHaveCount(0);
  await noOverflow(dir.page); await dir.context.close();
  await refused(request, w, 'DIR', 'get', `/pay/wage-register/export?from=${w.weeks[0]}&to=${iso(0)}`);
  await denied(browser, info, w, 'EMP', '/payroll/wage-register'); await denied(browser, info, w, 'SUBCO', '/payroll/wage-register');
});

test('P693 contractor wages: return asked on the page, a clean sheet verified, a hold needs its reason; a new check checked and refused as a duplicate; a sheet\'s rows and documents checked by the server; read-only roles (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'HRMGR', '/payroll/contractor-wages');
  await expect(page.getByTestId(`wc-approve-${w.short}`)).toBeDisabled();
  // returning is asked on the page: a reason too short is said there; Not now keeps the card
  await page.getByTestId(`wc-return-${w.short}`).click(); await page.getByTestId('wc-return-ask-reason').fill('no'); await page.getByTestId('wc-return-ask-ok').click();
  await expect(page.getByTestId('wc-return-ask-errors')).toBeVisible();
  await page.getByTestId('wc-return-ask-cancel').click(); await expect(page.getByTestId('wc-return-ask')).toHaveCount(0);
  // the sheet that matches the attendance is verified from its card
  await page.getByTestId(`wc-approve-${w.clean}`).click(); await expect(page.getByTestId('wc-note')).toBeVisible(); await expect(page.getByTestId(`wc-card-${w.clean}`)).toHaveCount(0);
  await expect(page.getByTestId('wc-new')).toHaveCount(0);
  await noOverflow(page);
  // the detail: a hold without its reason, then held
  await page.getByTestId(`wc-card-${w.short}`).locator('a').click(); await expect(page.getByTestId('wc-list')).toContainText('not on the sheet');
  await page.getByTestId('wc-hold').click(); await expect(page.getByTestId('wc-decide-errors')).toBeFocused(); await expect(page.getByTestId('wc-decide').locator('textarea')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('wc-decide').locator('textarea').fill('A worker is missing and one is paid short'); await page.getByTestId('wc-hold').click();
  await expect(page.getByTestId('wc-detail')).toHaveAttribute('data-status', 'VARIANCE');
  await page.goto('/payroll/contractor-wages?id=999999'); await expect(page.getByTestId('pay-missing')).toBeVisible();
  await context.close();
  // the subcontractor coordinator: a new check with nothing chosen, then a duplicate of the month
  const sub = await as(browser, info, w, 'SUBCO', '/payroll/contractor-wages');
  await sub.page.getByTestId('wc-new').locator('summary').click(); await sub.page.getByTestId('wc-create').click();
  await expect(sub.page.getByTestId('wc-new-errors')).toBeFocused(); await expect(sub.page.getByTestId('wc-site')).toHaveAttribute('aria-invalid', 'true');
  await sub.page.getByTestId('wc-site').selectOption(String(w.site)); await sub.page.getByTestId('wc-contractor').selectOption(String(w.sub)); await sub.page.getByTestId('wc-period').fill(w.last);
  await sub.page.getByTestId('wc-create').click(); await expect(sub.page.getByTestId('wc-new-errors')).toContainText('exists already'); await expect(sub.page.getByTestId('wc-contractor')).toHaveValue(String(w.sub));
  await noOverflow(sub.page);
  // the check being compiled: sent without a sheet or documents, the server's three answers in the summary; a CSV with a bad row, then a good one
  await sub.page.goto(`/payroll/contractor-wages?id=${w.compiling}`);
  await sub.page.getByTestId('wc-submit').click(); await expect(sub.page.getByTestId('wc-errors')).toBeFocused(); await expect(sub.page.getByTestId('wc-errors').locator('li')).toHaveCount(3);
  await sub.page.getByTestId('wc-csv').setInputFiles({ name: 'sheet.csv', mimeType: 'text/csv', buffer: Buffer.from(`worker code,days,gross,net,paid on\n${w.w1},abc,10,10,${w.last}-10\n`) });
  await expect(sub.page.getByTestId('wc-errors')).toContainText('Row 2');
  await sub.page.getByTestId('wc-csv').setInputFiles({ name: 'sheet.csv', mimeType: 'text/csv', buffer: Buffer.from(`worker code,days,gross,net,paid on\n${w.w1},3,2400,2400,${w.last}-10\n`) });
  await expect(sub.page.getByTestId('wc-note')).toBeVisible(); await expect(sub.page.getByTestId('wc-errors')).toHaveCount(0);
  await noOverflow(sub.page); await sub.context.close();
  // the director reads: told who compiles and verifies, nothing to decide; the server agrees
  const dir = await as(browser, info, w, 'DIR', '/payroll/contractor-wages');
  await expect(dir.page.getByTestId('wc-readonly')).toBeVisible(); await expect(dir.page.getByTestId('wc-new')).toHaveCount(0);
  await dir.page.goto(`/payroll/contractor-wages?id=${w.short}`); await expect(dir.page.getByTestId('wc-decide')).toHaveCount(0); await expect(dir.page.getByTestId('wc-edit')).toHaveCount(0);
  await dir.context.close();
  await refused(request, w, 'DIR', 'post', `/pay/wage-checks/${w.compiling}/decide`, { decision: 'VERIFY' });
  await denied(browser, info, w, 'EMP', '/payroll/contractor-wages'); await denied(browser, info, w, 'SE', '/payroll/contractor-wages');
});

test('P694 statutory calendar: the year and the column kept and checked; the ECR sent, approved and opened from its link; the challan checked and recorded; files, BOCW and rules checked; read-only roles (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info); const fy = fyNow();
  const { page, context } = await as(browser, info, w, 'PAY', '/payroll/compliance');
  const item = page.getByTestId(`st-item-ECR-${w.last}`); await expect(item).toBeVisible();
  await expect((await menu(page)).locator('a[href="/payroll/compliance"]')).toHaveCount(1);
  if (await page.locator('.sh-drawer[open]').isVisible()) await page.keyboard.press('Escape');
  // a year that is not one: said at its field, the board kept
  await page.getByTestId('st-fy').fill('20'); await expect(page.getByTestId('st-fy')).toHaveAttribute('aria-invalid', 'true'); await expect(item).toBeVisible();
  await page.getByTestId('st-fy').fill(fy); await expect(page.getByTestId('st-fy')).not.toHaveAttribute('aria-invalid', 'true');
  // the columns are keyboard tabs and the one shown is kept in the address
  await page.getByTestId('st-col-TO_FILE').focus(); await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('st-col-IN_APPROVAL')).toHaveAttribute('aria-selected', 'true'); await expect(page).toHaveURL(/col=IN_APPROVAL/);
  await page.reload(); await expect(page.getByTestId('st-col-IN_APPROVAL')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('st-col-TO_FILE').click();
  // sent; approved by the accounts manager and the CFO; the link of the notification opens the year, the column and the filing
  await page.getByTestId(`st-submit-${w.ecr}`).click(); await expect(page.getByTestId('st-note')).toBeVisible();
  await decide(request, w, 'ACCMGR', w.ecr); await decide(request, w, 'CFO', w.ecr);
  await page.goto(`/payroll/compliance?id=${w.ecr}`);
  await expect(page.getByTestId('st-focus')).toBeVisible(); await expect(page.getByTestId('st-col-TO_PAY')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-focus="1"]')).toHaveAttribute('data-testid', `st-item-ECR-${w.last}`);
  // the challan: nothing typed, a payment before the challan, then recorded
  await page.getByTestId(`st-record-${w.ecr}`).click(); await page.getByTestId('st-challan-save').click();
  await expect(page.getByTestId('st-challan-errors')).toBeFocused(); await expect(page.getByTestId('st-challan-ref')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('st-challan-ref').fill('CH-001'); await page.getByTestId('st-challan-date').fill(iso(0)); await page.getByTestId('st-challan-paid').fill(iso(-1)); await page.getByTestId('st-challan-save').click();
  await expect(page.getByTestId('st-challan-paid')).toHaveAttribute('aria-invalid', 'true'); await expect(page.getByTestId('st-challan-ref')).toHaveValue('CH-001');
  await page.getByTestId('st-challan-paid').fill(iso(0)); await page.getByTestId('st-challan-save').click(); await expect(page.getByTestId('st-challan')).toHaveCount(0);
  await expect(page.getByTestId('st-col-PAID')).toContainText('(1)');
  // a link to a filing that does not exist says so and keeps the board
  await page.goto('/payroll/compliance?id=999999'); await expect(page.getByTestId('st-focus-missing')).toBeVisible(); await expect(page.getByTestId('st-board')).toBeVisible();
  // files: a state that is not one; a month whose payroll is not locked, refused by the server in the summary
  await page.getByTestId('st-tab-files').click(); await expect(page).toHaveURL(/tab=files/);
  await page.getByTestId('st-file-type').selectOption('PT_REPORT'); await page.getByTestId('st-state').fill('T1'); await page.getByTestId('st-generate').click();
  await expect(page.getByTestId('st-state')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('st-state').fill('TS'); await page.getByTestId('st-period').fill('2026-04'); await page.getByTestId('st-generate').click();
  await expect(page.getByTestId('st-gen-errors')).toContainText('not locked'); await expect(page.getByTestId('st-period')).toHaveValue('2026-04');
  await expect(page.getByTestId('st-file-list')).toBeVisible();
  // BOCW: nothing typed, then the cost of the project recorded
  await page.getByTestId('st-tab-bocw').click(); await page.getByTestId('st-bocw-save').click();
  await expect(page.getByTestId('st-bocw-errors')).toBeFocused(); await expect(page.getByTestId('st-bocw-source')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('st-bocw-project').selectOption(String(w.project)); await page.getByTestId('st-bocw-cost').fill('2500000'); await page.getByTestId('st-bocw-source').fill('Certified bills of the month');
  await page.getByTestId('st-bocw-save').click(); await expect(page.getByTestId('st-bocw-note')).toBeVisible();
  // the rules are the CFO's
  await page.getByTestId('st-tab-rules').click(); await expect(page.getByTestId('st-rules-readonly')).toBeVisible(); await expect(page.getByTestId('st-rule-form')).toHaveCount(0);
  await noOverflow(page); await context.close();
  const cfo = await as(browser, info, w, 'CFO', '/payroll/compliance?tab=rules');
  await cfo.page.getByTestId('st-rule-day').fill('40'); await cfo.page.getByTestId('st-rule-ref').fill('short'); await cfo.page.getByTestId('st-rule-save').click();
  await expect(cfo.page.getByTestId('st-rule-errors')).toBeFocused(); await expect(cfo.page.getByTestId('st-rule-day')).toHaveAttribute('aria-invalid', 'true'); await expect(cfo.page.getByTestId('st-rule-ref')).toHaveAttribute('aria-invalid', 'true');
  await cfo.page.getByTestId('st-rule-day').fill('20'); await cfo.page.getByTestId('st-rule-ref').fill('Telangana PT Act section 7 (e2e)'); await cfo.page.getByTestId('st-rule-save').click();
  await expect(cfo.page.getByTestId('st-rule-note')).toBeVisible(); await noOverflow(cfo.page); await cfo.context.close();
  // the director reads: told who prepares and approves, nothing to prepare; the server agrees
  const dir = await as(browser, info, w, 'DIR', '/payroll/compliance');
  await expect(dir.page.getByTestId('st-readonly')).toBeVisible(); await expect(dir.page.locator('[data-testid^="st-prepare-"]')).toHaveCount(0);
  await dir.page.getByTestId('st-tab-files').click(); await expect(dir.page.getByTestId('st-files-readonly')).toBeVisible(); await expect(dir.page.locator('[data-testid^="st-download-"]')).toHaveCount(0);
  await noOverflow(dir.page); await dir.context.close();
  await refused(request, w, 'DIR', 'post', '/pay/stat/filings', { type: 'ESI', period: w.last });
  await denied(browser, info, w, 'EMP', '/payroll/compliance'); await denied(browser, info, w, 'SE', '/payroll/compliance');
});

test('P695 registers: the year and the tab kept and checked; a site register checked and generated from a list of sites; the Form 16 batch; bonus and gratuity checked, hidden from a role without salaries; read-only roles (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info); const fy = fyNow();
  const { page, context } = await as(browser, info, w, 'PAY', '/payroll/registers');
  await expect((await menu(page)).locator('a[href="/payroll/registers"]')).toHaveCount(1);
  if (await page.locator('.sh-drawer[open]').isVisible()) await page.keyboard.press('Escape');
  // a year that is not one, then one after this year: said at the field
  await page.getByTestId('rg-fy').fill('2026'); await expect(page.getByTestId('rg-fy')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('rg-fy').fill('2099-00'); await expect(page.getByTestId('rg-fy')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('rg-fy').fill(fy); await expect(page.getByTestId('rg-fy')).not.toHaveAttribute('aria-invalid', 'true');
  // a site register: nothing chosen, then the site from the list
  await page.getByTestId('rg-generate').click(); await expect(page.getByTestId('rg-gen-errors')).toBeFocused(); await expect(page.getByTestId('rg-site')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('rg-site').selectOption(String(w.site)); await page.getByTestId('rg-period').fill(w.last); await page.getByTestId('rg-generate').click();
  await expect(page.getByTestId('rg-note')).toBeVisible(); await expect(page.getByTestId('rg-list')).toBeVisible();
  // the tab is kept in the address
  await page.getByTestId('rg-tab2-bonus').click(); await expect(page).toHaveURL(/tab=bonus/); await page.reload();
  await expect(page.getByTestId('rg-tab2-bonus')).toHaveAttribute('aria-selected', 'true');
  // a bonus percentage that is not one, then one below the Act's minimum, refused by the server at the field
  await page.getByTestId('rg-pct').fill('abc'); await expect(page.getByTestId('rg-pct')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('rg-pct').fill('5'); await expect(page.getByTestId('rg-pct')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('rg-pct').fill('8.33'); await expect(page.getByTestId('rg-eligible')).toBeVisible();
  // gratuity: the employee from the list
  await page.getByTestId('rg-tab2-gratuity').click(); await page.getByTestId('rg-emp').selectOption(String(w.emps[0]));
  await expect(page.getByTestId('rg-grat-result')).toContainText('Ravi Kumar');
  // the Form 16 batch
  await page.getByTestId('rg-tab2-form16').click(); await page.getByTestId('rg-form16-generate').click(); await expect(page.getByTestId('rg-form16-note')).toBeVisible();
  await noOverflow(page); await context.close();
  // the auditor reads: no register to generate, no Form 16, the amounts said hidden; the server agrees
  const aud = await as(browser, info, w, 'AUD', '/payroll/registers');
  await expect(aud.page.getByTestId('rg-readonly')).toBeVisible(); await expect(aud.page.locator('[data-testid^="rg-download-"]')).toHaveCount(0);
  await aud.page.getByTestId('rg-tab2-form16').click(); await expect(aud.page.getByTestId('rg-form16-readonly')).toBeVisible();
  await aud.page.getByTestId('rg-tab2-bonus').click(); await expect(aud.page.getByTestId('rg-masked')).toBeVisible();
  await noOverflow(aud.page); await aud.context.close();
  await refused(request, w, 'AUD', 'post', '/pay/stat/registers', { registerType: 'WORKMEN_REGISTER', siteId: w.site, period: w.last });
  await refused(request, w, 'AUD', 'get', `/pay/stat/bonus?fy=${fy}`);
  await denied(browser, info, w, 'EMP', '/payroll/registers'); await denied(browser, info, w, 'SE', '/payroll/registers');
});
