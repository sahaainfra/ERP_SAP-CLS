// Parts 24.01 and 24.02 (briefs P685–P690): pay components and structures, pay assignments, statutory parameters, the payroll calendar, the payroll run and the register.
import { test, expect } from '@playwright/test';
import { H, noOverflow, open } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { payWorld, userOf } from './pay-fixture.js';

// P685–P690 at desktop, tablet and phone on the fixture of e2e/pay-fixture.js (two employees paid from April and one without pay, the month before last
// locked, last month computed in draft, professional tax of Telangana waiting for the CFO): each form checks what the server checks before sending, in a
// summary that takes the focus, puts the server's answers (a duplicate, a conflicting version, a draft in progress) in the summary or at their field and keeps
// what was typed; the tab, the status, the parameter, the year, the month and the run are kept in the address; a record that does not exist says so; the pay
// date and a hold are asked on the page; read-only roles are offered nothing to change and the server agrees; the menu and the direct link refuse the
// employee and the site engineer (M-01: nothing scrolls sideways).
const worlds = {};
const worldOf = (request, info) => { worlds[info.project.name] ??= payWorld(request, `pay${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[info.project.name]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, userOf(w, role), path);
const refused = async (request, w, role, method, path, data) => { const res = await request[method](`/api/v1${path}`, { headers: H(role, w.c, userOf(w, role)), data }); expect(res.status()).toBe(403); };
const denied = async (browser, info, w, role, path) => { const { page, context } = await as(browser, info, w, role, path); await expect(page.getByTestId('no-permission')).toBeVisible(); const nav = await menu(page); await expect(nav.locator(`a[href="${path}"]`)).toHaveCount(0); await context.close(); };

test('P685 components and structures: the tab kept; a component checked, refused as a duplicate and on a stale version, saved; a structure previewed; read-only roles (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'PAY', '/payroll/components');
  await expect(page.getByTestId('ps-list-EARNING')).toContainText('BASIC');
  await expect((await menu(page)).locator('a[href="/payroll/components"]')).toHaveCount(1);
  await page.goto('/payroll/components');
  // nothing typed: the summary takes the focus and names the code and the name
  await page.getByTestId('ps-comp-new').click();
  await page.getByTestId('ps-comp-save').click();
  await expect(page.getByTestId('ps-comp-errors')).toBeFocused();
  await expect(page.getByTestId('ps-comp-code')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('ps-comp-name')).toHaveAttribute('aria-invalid', 'true');
  // a percentage of an earning computed later: the server's answer at the field, what was typed kept
  await page.getByTestId('ps-comp-code').fill('SITE_HRA'); await page.getByTestId('ps-comp-name').fill('Site HRA');
  await page.getByTestId('ps-comp-method').selectOption('PERCENT');
  await page.getByTestId('ps-comp-save').click();
  await expect(page.getByTestId('ps-comp-percent')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('ps-comp-percent').fill('10'); await page.getByTestId('ps-comp-bases').fill('SPECIAL'); await page.getByTestId('ps-comp-seq').fill('20');
  await page.getByTestId('ps-comp-save').click();
  await expect(page.getByTestId('ps-comp-errors')).toContainText('SPECIAL is not an earning computed before this one.');
  await expect(page.getByTestId('ps-comp-bases')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('ps-comp-code')).toHaveValue('SITE_HRA');
  // valid: saved and said
  await page.getByTestId('ps-comp-bases').fill('BASIC'); await page.getByTestId('ps-comp-seq').fill('150');
  await page.getByTestId('ps-comp-save').click();
  await expect(page.getByTestId('ps-comp-note')).toHaveText('SITE_HRA saved.');
  await expect(page.getByTestId('ps-list-EARNING')).toContainText('SITE_HRA · Site HRA');
  // a code that exists is the server's conflict, said in the summary
  await page.getByTestId('ps-comp-new').click();
  await page.getByTestId('ps-comp-code').fill('basic'); await page.getByTestId('ps-comp-name').fill('Basic again');
  await page.getByTestId('ps-comp-save').click();
  await expect(page.getByTestId('ps-comp-errors')).toContainText('BASIC already exists');
  await page.getByTestId('ps-comp-cancel').click();
  // someone changes HRA meanwhile: the stale version is refused and the form offers to reload it
  await page.getByTestId('ps-comp-HRA').click();
  const hra = (await (await request.get('/api/v1/pay/components', { headers: H('PAY', w.c, userOf(w, 'PAY')) })).json()).data.components.find((c) => c.code === 'HRA');
  expect((await request.post('/api/v1/pay/components', { headers: H('PAY', w.c, userOf(w, 'PAY')), data: { id: hra.id, version: hra.version, name: 'House rent allowance' } })).status()).toBe(200);
  await page.getByTestId('ps-comp-name').fill('HRA changed');
  await page.getByTestId('ps-comp-save').click();
  await expect(page.getByTestId('ps-comp-errors')).toContainText('Someone changed this component');
  await expect(page.getByTestId('ps-comp-name')).toHaveValue('HRA changed');
  await page.getByTestId('ps-comp-reload').click();
  await expect(page.getByTestId('ps-list-EARNING')).toContainText('House rent allowance');
  // the structures tab is kept in the address; a CTC of nothing is said at its field; 9 lakh a year is 75,000 a month
  await page.getByTestId('ps-tab-structures').click();
  await expect(page).toHaveURL(/tab=structures/);
  await page.reload();
  await page.getByTestId('ps-struct-STAFF').click();
  await page.getByTestId('ps-preview-ctc').fill('0'); await page.getByTestId('ps-preview-btn').click();
  await expect(page.getByTestId('ps-preview-errors')).toBeFocused();
  await page.getByTestId('ps-preview-ctc').fill('900000'); await page.getByTestId('ps-preview-btn').click();
  await expect(page.getByTestId('ps-breakup-ctc')).toContainText('75,000');
  // a new structure without a code and with an amount that is not one
  await page.getByTestId('ps-struct-new').click();
  await page.getByLabel('CONVEYANCE monthly (₹)').fill('1,600');
  await page.getByTestId('ps-struct-save').click();
  await expect(page.getByTestId('ps-struct-errors')).toContainText('CONVEYANCE monthly: Give an amount in rupees');
  await expect(page.getByTestId('ps-struct-code')).toHaveAttribute('aria-invalid', 'true');
  await noOverflow(page);
  await context.close();
  // the auditor reads: no new button, no form, told who changes them; the server refuses its change
  const aud = await as(browser, info, w, 'AUD', '/payroll/components');
  await expect(aud.page.getByTestId('ps-readonly')).toBeVisible();
  await expect(aud.page.getByTestId('ps-comp-new')).toHaveCount(0);
  await expect(aud.page.getByTestId('ps-comp-BASIC')).toHaveCount(0);
  await aud.context.close();
  await refused(request, w, 'AUD', 'post', '/pay/components', { code: 'X_AUD', name: 'Audit', type: 'EARNING', method: 'FIXED' });
  for (const role of ['EMP', 'SE']) await denied(browser, info, w, role, '/payroll/components');
});

test('P686 pay assignments: checked before sending, a revision dated after the current one, saved, a delete asked, sent; the duplicate refused; status kept; masked and read-only roles; a missing record (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'PAY', '/payroll/assignments');
  await page.getByTestId('ps-asg-new-btn').click();
  await page.getByTestId('ps-asg-save').click();
  await expect(page.getByTestId('ps-asg-errors')).toBeFocused();
  for (const id of ['ps-asg-emp', 'ps-asg-struct', 'ps-asg-ctc-in', 'ps-asg-reason']) await expect(page.getByTestId(id)).toHaveAttribute('aria-invalid', 'true');
  // Ravi has pay from 1 April: a revision starts after it
  await page.getByTestId('ps-asg-emp').selectOption(String(w.emps[0])); await page.getByTestId('ps-asg-struct').selectOption(String(w.structure));
  await page.getByTestId('ps-asg-ctc-in').fill('660000'); await page.getByTestId('ps-asg-from').fill('2026-04-01'); await page.getByTestId('ps-asg-reason').fill('Annual revision');
  await expect(page.getByTestId('ps-asg-current')).toContainText('revision');
  await page.getByTestId('ps-asg-save').click();
  await expect(page.getByTestId('ps-asg-errors')).toContainText('after 2026-04-01');
  // Arjun joined on 1 June: an earlier date is said; a valid one is previewed and saved
  await page.getByTestId('ps-asg-emp').selectOption(String(w.emps[2])); await page.getByTestId('ps-asg-from').fill('2026-05-01');
  await page.getByTestId('ps-asg-preview-btn').click();
  await expect(page.getByTestId('ps-asg-errors')).toContainText('joined on 2026-06-01');
  await expect(page.getByTestId('ps-asg-reason')).toHaveValue('Annual revision');
  await page.getByTestId('ps-asg-from').fill('2026-06-01'); await page.getByTestId('ps-asg-ctc-in').fill('540000');
  await page.getByTestId('ps-asg-preview-btn').click();
  await expect(page.getByTestId('ps-asg-preview-ctc')).toContainText('45,000');
  await page.getByTestId('ps-asg-reason').fill('Joining structure');
  await page.getByTestId('ps-asg-save').click();
  await expect(page.getByTestId('ps-assignment')).toHaveAttribute('data-status', 'DRAFT');
  const draft = new URL(page.url()).searchParams.get('id');
  // the delete is asked on the page; Not now keeps the draft
  await page.getByTestId('ps-asg-delete').click();
  await expect(page.getByTestId('ps-asg-delete-ask')).toContainText('Delete the draft');
  await page.getByTestId('ps-asg-delete-ask-cancel').click();
  await expect(page.getByTestId('ps-asg-delete')).toBeFocused();
  await page.getByTestId('ps-asg-submit').click();
  await expect(page.getByTestId('ps-assignment')).toHaveAttribute('data-status', 'SUBMITTED');
  // a second one for Arjun is the server's conflict, said in the summary with what was typed kept
  await page.goto('/payroll/assignments');
  await page.getByTestId('ps-asg-new-btn').click();
  await page.getByTestId('ps-asg-emp').selectOption(String(w.emps[2])); await page.getByTestId('ps-asg-struct').selectOption(String(w.structure));
  await page.getByTestId('ps-asg-ctc-in').fill('560000'); await page.getByTestId('ps-asg-from').fill('2026-06-01'); await page.getByTestId('ps-asg-reason').fill('Second try');
  await page.getByTestId('ps-asg-save').click();
  await expect(page.getByTestId('ps-asg-errors')).toContainText('already has an assignment in progress');
  await expect(page.getByTestId('ps-asg-ctc-in')).toHaveValue('560000');
  // the status is kept in the address
  await page.getByTestId('ps-asg-filter-SUBMITTED').click();
  await expect(page).toHaveURL(/status=SUBMITTED/);
  await page.reload();
  await expect(page.getByTestId('ps-asg-list')).toContainText('Arjun Rao');
  await expect(page.getByTestId('ps-asg-list')).not.toContainText('Ravi Kumar');
  await noOverflow(page);
  // a record that does not exist says so, with the way back
  await page.goto('/payroll/assignments?id=999999');
  await expect(page.getByTestId('pay-missing')).toContainText('Not found');
  await context.close();
  // the HR manager approves the draft from its page
  const hr = await as(browser, info, w, 'HRMGR', `/payroll/assignments?id=${draft}`);
  await hr.page.getByTestId('ps-decide-return').click();
  await expect(hr.page.getByTestId('ps-decide-errors')).toBeFocused();
  await hr.page.getByTestId('ps-decide-approve').click();
  await expect(hr.page.getByTestId('ps-decide')).toHaveCount(0);
  await expect(hr.page.getByTestId('ps-readonly')).toHaveCount(0); // a detail page
  await hr.page.goto('/payroll/assignments');
  await expect(hr.page.getByTestId('ps-readonly')).toBeVisible();
  await expect(hr.page.getByTestId('ps-asg-new-btn')).toHaveCount(0);
  await hr.context.close();
  // the auditor sees the assignment with salaries hidden, no print and no export; the server refuses its draft
  const aud = await as(browser, info, w, 'AUD', `/payroll/assignments?id=${w.assignments[0]}`);
  await expect(aud.page.getByTestId('ps-asg-ctc')).toHaveText('hidden');
  await expect(aud.page.getByTestId('ps-masked')).toBeVisible();
  await expect(aud.page.getByTestId('ps-asg-print')).toHaveCount(0);
  await aud.page.goto('/payroll/assignments');
  await expect(aud.page.getByTestId('ps-asg-export')).toHaveCount(0);
  await aud.context.close();
  await refused(request, w, 'AUD', 'post', '/pay/assignments', { employeeId: w.emps[2], structureId: w.structure, ctcAnnual: 500000, effectiveFrom: '2026-07-01', reason: 'Auditor' });
  for (const role of ['EMP', 'SE']) await denied(browser, info, w, role, '/payroll/assignments');
});

test('P687 statutory parameters: the parameter kept; a proposal checked, the server answer at the values, saved and sent; the CFO decides; read-only roles (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'PAY', '/payroll/statutory');
  await page.getByTestId('ps-param-filter-PT').click();
  await expect(page).toHaveURL(/code=PT/);
  await page.reload();
  await expect(page.getByTestId('ps-param-list')).toContainText('PT · TS');
  await expect(page.getByTestId('ps-param-list')).not.toContainText('PF · ');
  await page.getByTestId('ps-param-new').click();
  await page.getByTestId('ps-param-values-in').fill('{ slabs: ');
  await page.getByTestId('ps-param-save').click();
  await expect(page.getByTestId('ps-param-errors')).toBeFocused();
  await expect(page.getByTestId('ps-param-errors')).toContainText('not valid JSON');
  await expect(page.getByTestId('ps-param-ref')).toHaveAttribute('aria-invalid', 'true');
  // LWF without the employer's share: the server's message at the values
  await page.getByTestId('ps-param-code').selectOption('LWF'); await page.getByTestId('ps-param-values-in').fill('{ "employee": 2 }'); await page.getByTestId('ps-param-ref').fill('Telangana LWF notification 2026');
  await page.getByTestId('ps-param-save').click();
  await expect(page.getByTestId('ps-param-errors')).toContainText('Give employer');
  await expect(page.getByTestId('ps-param-values-in')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('ps-param-ref')).toHaveValue('Telangana LWF notification 2026');
  await page.getByTestId('ps-param-values-in').fill('{ "employee": 2, "employer": 5 }');
  await page.getByTestId('ps-param-save').click();
  await expect(page.getByTestId('ps-param')).toHaveAttribute('data-status', 'DRAFT');
  await page.getByTestId('ps-param-submit').click();
  await expect(page.getByTestId('ps-param-note')).toHaveText('Sent to the CFO.');
  await noOverflow(page);
  await page.goto('/payroll/statutory?id=999999');
  await expect(page.getByTestId('pay-missing')).toBeVisible();
  await context.close();
  // the CFO approves the professional tax of the fixture; the auditor reads only and the server refuses its proposal
  const cfo = await as(browser, info, w, 'CFO', `/payroll/statutory?id=${w.pt}`);
  await expect(cfo.page.getByTestId('ps-param-values')).toContainText('"amount": 150');
  await cfo.page.getByTestId('ps-param-decide-approve').click();
  await expect(cfo.page.getByTestId('ps-param')).toHaveAttribute('data-status', 'APPROVED');
  await cfo.context.close();
  const aud = await as(browser, info, w, 'AUD', '/payroll/statutory');
  await expect(aud.page.getByTestId('ps-readonly')).toContainText('the CFO approves');
  await expect(aud.page.getByTestId('ps-param-new')).toHaveCount(0);
  await aud.context.close();
  await refused(request, w, 'AUD', 'post', '/pay/statutory-params', { code: 'PT', state: 'TS', effectiveFrom: '2027-01-01', params: { slabs: [{ upTo: null, amount: 200 }] }, legalRef: 'Auditor proposal' });
  for (const role of ['EMP', 'SE']) await denied(browser, info, w, role, '/payroll/statutory');
});

test('P688 payroll calendar: the year kept and checked; the pay date asked on the page, checked and refused on a stale version; locked months; read-only roles (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'PAY', '/payroll/calendar');
  await expect(page.getByTestId(`ps-cal-${w.prev}`)).toHaveAttribute('data-status', 'LOCKED');
  await expect(page.getByTestId(`ps-cal-change-${w.prev}`)).toHaveCount(0);
  // a year that is not one is said at its field and the periods stay
  await page.getByTestId('ps-cal-fy').fill('20');
  await expect(page.getByTestId('ps-cal-fy')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('ps-cal-list')).toBeVisible();
  // another year with nothing set up says so; it is kept in the address
  await page.getByTestId('ps-cal-fy').fill('2025');
  await expect(page).toHaveURL(/fy=2025/);
  await expect(page.getByText('No period')).toBeVisible();
  await page.getByTestId('ps-cal-payday').fill('31'); await page.getByTestId('ps-cal-generate').click();
  await expect(page.getByTestId('ps-cal-errors')).toBeFocused();
  await page.getByTestId('ps-cal-fy').fill('2026');
  // the pay date of an open month: before the month is said; a stale version is the server's conflict
  const open = (await (await request.get('/api/v1/pay/calendar?fy=2026', { headers: H('PAY', w.c, userOf(w, 'PAY')) })).json()).data.rows.find((r) => r.status === 'OPEN');
  await page.getByTestId(`ps-cal-change-${open.period}`).click();
  await page.getByTestId('ps-cal-ask-date').fill('2026-01-01');
  await page.getByTestId('ps-cal-ask-ok').click();
  await expect(page.getByTestId('ps-cal-ask-errors')).toContainText('not before the period');
  expect((await request.patch(`/api/v1/pay/calendar/${open.id}`, { headers: H('PAY', w.c, userOf(w, 'PAY')), data: { inputsCutoff: open.inputsCutoff, version: open.version } })).status()).toBe(200);
  const day = `${open.payDate.slice(0, 8)}05`;
  await page.getByTestId('ps-cal-ask-date').fill(day);
  await page.getByTestId('ps-cal-ask-ok').click();
  await expect(page.getByTestId('ps-cal-ask-errors')).toContainText('Someone changed this period');
  await page.getByTestId('ps-cal-ask-cancel').click();
  await page.getByTestId(`ps-cal-change-${open.period}`).click();
  await page.getByTestId('ps-cal-ask-date').fill(day);
  await page.getByTestId('ps-cal-ask-ok').click();
  await expect(page.getByTestId('ps-cal-note')).toHaveText(`The pay date of ${open.period} is now ${day}.`);
  await expect(page.getByTestId(`ps-cal-${open.period}`)).toContainText(`pay date ${day}`);
  await noOverflow(page);
  await context.close();
  const aud = await as(browser, info, w, 'AUD', '/payroll/calendar');
  await expect(aud.page.getByTestId('ps-readonly')).toBeVisible();
  await expect(aud.page.getByTestId('ps-cal-generate')).toHaveCount(0);
  await expect(aud.page.getByTestId(`ps-cal-change-${open.period}`)).toHaveCount(0);
  await aud.context.close();
  await refused(request, w, 'AUD', 'patch', `/pay/calendar/${open.id}`, { payDate: day });
  for (const role of ['EMP', 'SE']) await denied(browser, info, w, role, '/payroll/calendar');
});

test('P689 payroll run: the month kept and checked; the steps are not empty tabs; a hold asked on the page; the run tabs by keyboard; a locked run; read-only roles; a missing run (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'PAY', '/payroll/runs');
  await expect(page.getByTestId('pr-page').getByRole('tab')).toHaveCount(0);
  await expect(page.getByTestId('pr-open')).toBeVisible(); // last month's draft
  await page.getByTestId('pr-period').fill(w.prev);
  await expect(page).toHaveURL(new RegExp(`period=${w.prev}`));
  await expect(page.getByTestId('pr-open')).toBeVisible();
  await page.getByTestId('pr-period').fill('2099-01');
  await expect(page.getByTestId('pr-period')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('pr-ready')).toBeVisible();
  // the draft: holding Sita's salary asks the reason on the page
  await page.goto(`/payroll/runs?id=${w.draft}`);
  await expect(page.getByTestId('pr-lines').locator('> li')).toHaveCount(2);
  await page.getByTestId(`pr-hold-${w.emps[1]}`).click();
  await page.getByTestId('pr-hold-ask-reason').fill('Bank');
  await page.getByTestId('pr-hold-ask-ok').click();
  await expect(page.getByTestId('pr-hold-ask-errors')).toBeFocused();
  await page.getByTestId('pr-hold-ask-reason').fill('Bank account under change');
  await page.getByTestId('pr-hold-ask-ok').click();
  await expect(page.getByTestId(`pr-line-${w.emps[1]}`)).toHaveAttribute('data-hold', '1');
  await expect(page.getByTestId('pr-note')).toHaveText('Salary held.');
  await page.getByTestId(`pr-hold-${w.emps[1]}`).click();
  await expect(page.getByTestId(`pr-line-${w.emps[1]}`)).toHaveAttribute('data-hold', '0');
  // the steps follow the keyboard
  await page.getByTestId('pr-step-review').focus(); await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('pr-step-approve')).toBeFocused();
  await expect(page.getByTestId('pr-step-approve')).toHaveAttribute('aria-selected', 'true');
  await noOverflow(page);
  // the locked month says that a correction is a supplementary run
  await page.goto(`/payroll/runs?id=${w.locked}`);
  await expect(page.getByTestId('pr-locked')).toContainText('supplementary run');
  await page.goto('/payroll/runs?id=999999');
  await expect(page.getByTestId('pay-missing')).toContainText('Payroll run not found');
  await context.close();
  // the director reads the run: no hold, no send, no compute; the server refuses its hold
  const dir = await as(browser, info, w, 'DIR', `/payroll/runs?id=${w.draft}`);
  await expect(dir.page.getByTestId('pr-lines')).toBeVisible();
  await expect(dir.page.getByTestId(`pr-hold-${w.emps[0]}`)).toHaveCount(0);
  await expect(dir.page.getByTestId('pr-submit')).toHaveCount(0);
  await dir.page.goto('/payroll/runs');
  await expect(dir.page.getByTestId('pr-readonly')).toBeVisible();
  await dir.context.close();
  const line = (await (await request.get(`/api/v1/pay/runs/${w.draft}`, { headers: H('PAY', w.c, userOf(w, 'PAY')) })).json()).data.lines[0];
  await refused(request, w, 'DIR', 'post', `/pay/runs/${w.draft}/lines/${line.id}/hold`, { hold: true, reason: 'Director hold' });
  for (const role of ['EMP', 'SE']) await denied(browser, info, w, role, '/payroll/runs');
});

test('P690 payroll register: the run and the tab kept; the variance against the locked month; the totals; salaries hidden from the auditor; a missing run (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'PAY', `/payroll/register?run=${w.draft}`);
  await expect(page.getByTestId('rg-scope')).toContainText(w.last);
  await expect(page.getByTestId('rg-lines')).toContainText('Sita Devi');
  await expect(page.getByTestId('rg-export')).toBeVisible();
  await page.getByTestId('rg-tab-variance').click();
  await expect(page).toHaveURL(/tab=variance/);
  await page.reload();
  await expect(page.getByTestId('rg-variance')).toContainText('Against PRUN');
  await expect(page.getByTestId(`rg-var-${w.emps[1]}`)).toContainText('-');
  // the locked month is picked from the list and kept
  await page.getByTestId('rg-run').selectOption(String(w.locked));
  await expect(page).toHaveURL(new RegExp(`run=${w.locked}`));
  await expect(page.getByTestId('rg-scope')).toContainText(w.prev);
  await noOverflow(page);
  await page.goto('/payroll/register?run=999999');
  await expect(page.getByTestId('pay-missing')).toContainText('Payroll run not found');
  await page.getByRole('button', { name: 'Show the latest run' }).click();
  await expect(page.getByTestId('rg-lines')).toBeVisible();
  await context.close();
  const aud = await as(browser, info, w, 'AUD', `/payroll/register?run=${w.draft}`);
  await expect(aud.page.getByTestId('rg-net')).toHaveText('hidden');
  await expect(aud.page.getByTestId('rg-masked')).toBeVisible();
  await expect(aud.page.getByTestId('rg-export')).toHaveCount(0);
  await expect(aud.page.getByTestId('rg-print')).toHaveCount(0);
  await aud.context.close();
  for (const role of ['EMP', 'SE']) await denied(browser, info, w, role, '/payroll/register');
});
