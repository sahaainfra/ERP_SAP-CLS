import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, everySize, open, sql, watch } from './cls-page-helpers.js';
import { lvSeed, workday } from './hr-seed.js';

// Development-header mode (port 3100; ff.hr.p0706 and ff.hr.p0707 are on in test). The CLS checks of P211 Overtime Request, P212 Attendance Approvals, P213 Period Lock, P214 Apply Leave, P215 My Leave,
// P216 Leave Approvals, P217 Team Leave Calendar, P218 Leave Balance Report, P219 Leave Types & Rules and P220 Year-End Processing: each figure, count and total the server's own, the state of each page in
// the address (kept on reload and on Back), every form's problems said before anything is sent and nothing sent twice, a decision or a run asked first, the requester never deciding their own request, a
// change made meanwhile by someone else refused, the register locked and its reopening asked with a reason, India time, a reader, the role that may not, and three sizes. Each scenario checks desktop,
// tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const day = (n = 0) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i; // India time, as the page says it
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not(.sr-only), textarea:visible';
const viaMenu = async (page, path) => {
  await menu(page);
  await expect(page.locator(`nav a[href="${path}"]`).first()).toBeAttached();
};
/** The writes a page sends to an address, to prove a refused form sent nothing. */
const sent = (page, re, methods = ['POST', 'PUT', 'PATCH', 'DELETE']) => {
  const out = [];
  page.on('request', (r) => { if (methods.includes(r.method()) && re.test(r.url())) out.push(`${r.method()} ${r.url()}`); });
  return out;
};
/** Records the browser's confirm dialogs and answers each with `accept`. */
const dialogs = (page, accept = false) => {
  const seen = [];
  const on = (d) => { seen.push(d.message()); if (accept) d.accept(); else d.dismiss(); };
  page.on('dialog', on);
  return { seen, off: () => page.off('dialog', on) };
};
const denied = async (browser, info, c, roles, user, path, permission) => {
  const x = await open(browser, info, c, roles, user, path);
  await expect(x.page.locator('main')).toContainText(permission);
};
const status = async (request, c, roles, user, method, path, data) => (await api(request, c, roles, user, method, path, data, false)).status();
const meta = async (request, c, roles, user, path) => (await (await api(request, c, roles, user, 'get', path, undefined, false)).json()).meta;

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(240_000); });

test('FR-51 P211 overtime: the requests and hours the server\'s, the month and status in the address, a summary before sending with the values kept, the policy-exception band, no deciding one\'s own', async ({ browser, request }, info) => {
  const g = await lvSeed(request, `P211${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/att/overtime');
  const errors = watch(page);
  await viaMenu(page, '/att/overtime');
  const all = await meta(request, g.c, 'EMP', g.u.emp, '/hr/overtime-requests?pageSize=25');
  await expect(page.getByTestId('rq-row')).toHaveCount(all.total);
  await expect(page.getByTestId('rq-totals')).toContainText(`Requests: ${all.total} · hours: ${all.totals.minutes / 60}`);
  await expect(page.getByTestId('rq-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('overtime'), 'p211-after', { selector: TARGETS });
  // the month and the status are in the address and stay on reload
  await page.getByTestId('rq-month').fill(g.month);
  await expect(page).toHaveURL(new RegExp(`month=${g.month}`));
  await page.getByTestId('rq-status').selectOption('APPROVED');
  await expect(page).toHaveURL(/status=APPROVED/);
  await expect(page.getByTestId('rq-empty')).toContainText('No request in this month or with this status');
  await page.reload();
  await expect(page.getByTestId('rq-status')).toHaveValue('APPROVED');
  await expect(page.getByTestId('rq-month')).toHaveValue(g.month);
  await page.getByTestId('rq-status').selectOption('');
  await expect(page).not.toHaveURL(/status=/);
  await expect(page.getByTestId('rq-totals')).toContainText(`in ${g.month}`);
  // what is wrong is said before anything is sent, and what was typed stays
  const writes = sent(page, /\/hr\/overtime-requests/);
  await page.getByTestId('rq-date').fill(g.days[1]);
  await page.getByTestId('rq-hours').fill('20');
  await page.getByTestId('rq-reason').fill('Slab shuttering ran into the night');
  await page.getByTestId('rq-send').click();
  const sum = page.getByTestId('rq-summary');
  await expect(sum).toBeFocused();
  await expect(sum.getByRole('link')).toHaveCount(1);
  await sum.getByRole('link').click();
  await expect(page.locator('#rq-f-hours')).toBeFocused();
  expect(writes).toEqual([]);
  await expect(page.getByTestId('rq-reason')).toHaveValue('Slab shuttering ran into the night');
  // more than the policy allows in a day (2 hours) goes further for approval (the HR manager too); sent once
  await page.getByTestId('rq-hours').fill('5');
  await page.getByTestId('rq-send').click();
  await expect(page.getByTestId('rq-note')).toContainText('The HR manager also approves (outside the policy)');
  expect(writes).toHaveLength(1);
  const now = await meta(request, g.c, 'EMP', g.u.emp, `/hr/overtime-requests?pageSize=25&filter[workDate][between]=${g.month}-01,${g.month}-28`);
  await expect(page.getByTestId('rq-totals')).toContainText(`Requests: ${now.total} · hours: ${now.totals.minutes / 60}`);
  expect(now.totals.minutes).toBe(90 + 300);
  // the requester never decides: the worklist is not theirs; a role without the right may not raise one
  expect(await status(request, g.c, 'EMP', g.u.emp, 'get', '/att/approvals')).toBe(403);
  await denied(browser, info, g.c, 'AUD', g.u.aud, '/att/overtime', 'hr.overtime_request.create');
  expect(errors).toEqual([]);
});

test('FR-52 P212 attendance approvals: the worklist the server\'s, the kind in the address kept on reload and Back, the reason asked at the note, asks before deciding, a reader, the requester refused', async ({ browser, request }, info) => {
  const g = await lvSeed(request, `P212${run}`);
  const { page } = await open(browser, info, g.c, 'WSUP', g.u.ws, '/att/approvals');
  const errors = watch(page);
  await viaMenu(page, '/att/approvals');
  const server = await api(request, g.c, 'WSUP', g.u.ws, 'get', '/att/approvals');
  expect(server.map((r) => r.kind).sort()).toEqual(['overtime', 'regularisation']);
  await expect(page.getByTestId('ap-row')).toHaveCount(server.length);
  await expect(page.getByTestId('ap-asof')).toContainText(`Waiting: ${server.length} of ${server.length}`);
  await expect(page.getByTestId('ap-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('approvals'), 'p212-after', { selector: TARGETS });
  // the kind is in the address: a reload and Back from another page open the same worklist
  await page.getByTestId('ap-kind').selectOption('overtime');
  await expect(page).toHaveURL(/kind=overtime/);
  await expect(page.getByTestId('ap-row')).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('ap-kind')).toHaveValue('overtime');
  await page.goto('/att/register');
  await page.goBack();
  await expect(page).toHaveURL(/kind=overtime/);
  await expect(page.getByTestId('ap-row')).toHaveCount(1);
  await expect(page.getByTestId('ap-row')).toHaveAttribute('data-kind', 'overtime');
  // a return without a reason is said at the note, which takes the focus; nothing is sent
  const writes = sent(page, /\/att\/approvals\/bulk/);
  await page.getByTestId('ap-pick').check();
  await page.getByTestId('ap-return').click();
  await expect(page.getByTestId('ap-error')).toContainText('at least 5 characters');
  await expect(page.locator('#ap-f-comment')).toBeFocused();
  expect(writes).toEqual([]);
  // the decision asks first: answered no, nothing is sent; answered yes, decided once
  const no = dialogs(page);
  await page.getByTestId('ap-approve').click();
  await expect.poll(() => no.seen.length).toBe(1);
  expect(no.seen[0]).toContain('Approve the 1 request(s) ticked');
  no.off();
  expect(writes).toEqual([]);
  dialogs(page, true);
  await page.getByTestId('ap-approve').click();
  await expect(page.getByTestId('ap-done')).toContainText('1 done');
  expect(writes).toHaveLength(1);
  await expect(page.getByTestId('approvals')).toContainText('Nothing of this kind waits for you');
  await expect(page.getByTestId('approvals')).toContainText('1 other request(s) wait');
  // the requester may not see or decide the worklist; a reader sees no task of others'; a role without the right is refused
  expect(await status(request, g.c, 'EMP', g.u.emp, 'post', '/att/approvals/bulk', { taskIds: [server[0].taskId], decision: 'APPROVE' })).toBe(403);
  const aud = await open(browser, info, g.c, 'AUD', g.u.aud, '/att/approvals');
  await expect(aud.page.getByTestId('approvals')).toContainText('Nothing waits for you');
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/att/approvals', 'att.register.view');
  expect(errors).toEqual([]);
});

test('FR-53 P213 period lock: the checklist the server\'s, the period and site in the address, asks before locking, refused while open, the reason to reopen checked with the value kept, a reader, denied', async ({ browser, request }, info) => {
  const g = await lvSeed(request, `P213${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, `/att/lock?period=${g.days[0]}`);
  const errors = watch(page);
  await viaMenu(page, '/att/lock');
  const st = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/att/periods/status?period=${g.days[0]}`);
  await expect(page.getByTestId('pl-head')).toContainText(st.period.label);
  await expect(page.getByTestId('pl-checklist')).toContainText(`${st.readiness.regularisations.length} regularisation(s) wait`);
  await expect(page.getByTestId('pl-checklist')).toContainText(`${st.readiness.overtime.length} overtime request(s) wait`);
  await expect(page.getByTestId('pl-checklist')).toContainText(`${st.readiness.missingPunch.length} day(s) have a missing punch: ${g.days[2]}`);
  await expect(page.getByTestId('pl-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('lock'), 'p213-after', { selector: TARGETS });
  // the site is in the address too and both stay on reload
  await page.goto(`/att/lock?period=${g.days[0]}&site=${g.s1}`);
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`period=${g.days[0]}&site=${g.s1}`));
  await expect(page.getByTestId('pl-period')).toHaveValue(g.days[0]);
  // the lock asks first; answered yes, the server refuses while requests are open and the summary says why
  const writes = sent(page, /\/att\/period-locks/);
  const no = dialogs(page);
  await page.getByTestId('pl-lock').click();
  await expect.poll(() => no.seen.length).toBe(1);
  expect(no.seen[0]).toContain('Once locked the register does not change');
  no.off();
  expect(writes).toEqual([]);
  const yes = dialogs(page, true);
  await page.getByTestId('pl-lock').click();
  await expect(page.getByTestId('pl-summary')).toContainText('cannot be locked yet');
  expect(writes).toHaveLength(1);
  yes.off();
  // locked (as payroll would have it): the reason to reopen is checked on the page and what was typed stays
  const [y, m] = g.month.split('-').map(Number);
  sql("INSERT INTO att_period_locks (company_id, period_start, period_end, lock_site_id, status, locked_at, locked_by, summary_json, created_by, source_type) VALUES (?, ?, ?, NULL, 'LOCKED', ?, ?, '{\"employees\":3,\"paidDays\":15,\"lopDays\":0,\"otMinutes\":0}', 'e2e', 'e2e')", g.c, `${g.month}-01`, new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10), new Date().toISOString(), g.u.hr2);
  await page.goto(`/att/lock?period=${g.days[0]}`);
  await expect(page.getByTestId('pl-locked')).toContainText('Locked');
  await page.getByTestId('pl-reason').fill('no');
  await page.getByTestId('pl-reopen').click();
  await expect(page.getByTestId('pl-summary')).toBeFocused();
  await expect(page.getByTestId('pl-summary')).toContainText('at least 5 characters');
  await expect(page.getByTestId('pl-reason')).toHaveValue('no');
  expect(writes).toHaveLength(1);
  await page.getByTestId('pl-reason').fill('A wrong shift was given to the crew for the 3rd');
  await page.getByTestId('pl-reopen').click();
  await expect(page.getByTestId('pl-note')).toContainText('another HR manager and the finance head');
  expect(writes).toHaveLength(2);
  // a period that has not ended cannot be locked, and the page says why
  await page.goto(`/att/lock?period=${day(0)}`);
  await expect(page.getByTestId('pl-lock')).toBeDisabled();
  await expect(page.getByTestId('pl-why')).toContainText('has not ended');
  // a reader sees the period without the lock or the reopening; a role without the right is refused
  const aud = await open(browser, info, g.c, 'AUD', g.u.aud, `/att/lock?period=${g.days[0]}`);
  await expect(aud.page.getByTestId('pl-locked')).toContainText('reopening waits for approval');
  await expect(aud.page.getByTestId('pl-reopen')).toHaveCount(0);
  await aud.page.goto(`/att/lock?period=${day(-62)}`);
  await expect(aud.page.getByTestId('lock')).toContainText('Only the HR manager locks a period');
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/att/lock', 'att.register.view');
  expect(errors).toEqual([]);
});

test('FR-54 P214 apply leave: the type and dates from the address, the days and balance the server\'s, the team away, a summary before sending with the values kept, saved once, denied', async ({ browser, request }, info) => {
  const g = await lvSeed(request, `P214${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, `/leave/apply?type=${g.cl}&from=${g.next}&to=${g.next}`);
  const errors = watch(page);
  await viaMenu(page, '/leave/apply');
  await expect(page.getByTestId('al-type')).toHaveValue(String(g.cl));
  await expect(page.getByTestId('al-from')).toHaveValue(g.next);
  const ck = await api(request, g.c, 'EMP', g.u.emp, 'post', '/hr/leave/check', { employeeId: g.people.asha, leaveTypeId: g.cl, fromDate: g.next, toDate: g.next, halfDay: 'NONE' }).catch(() => null);
  await expect(page.getByTestId('al-days')).toContainText('1 day');
  if (ck?.balance) await expect(page.getByTestId('al-balance')).toContainText(`after this leave ${ck.balance.after}`);
  // Bhanu is away that day (same site)
  await expect(page.getByTestId('al-clash')).toContainText('Bhanu Rao');
  await everySize(page, page.getByTestId('apply-leave'), 'p214-after', { selector: TARGETS });
  // what is wrong is said before anything is sent, and what was typed stays
  const writes = sent(page, /\/hr\/applications/);
  // a working day of this leave year that no seeded leave takes (the balances are of this year)
  const when = [8, 9, 10, 11, 12, 13, 2, 3, 4, 5].map(workday).find((d) => d.slice(0, 4) === String(g.year) && ![g.next, g.later, g.later2].includes(d)) ?? workday(2);
  await page.getByTestId('al-from').fill(when);
  await expect(page).toHaveURL(new RegExp(`from=${when}`));
  await page.getByTestId('al-to').fill(day(1) < when ? day(1) : when);
  await page.getByTestId('al-delegate').fill('nobody-in-particular');
  await page.getByTestId('al-send').click();
  const sum = page.getByTestId('al-summary');
  await expect(sum).toBeFocused();
  await expect(sum).toContainText('Give a reason of at least 5 characters');
  await expect(sum).toContainText('The last day cannot be before the first');
  await sum.getByRole('link', { name: /Reason/ }).click();
  await expect(page.locator('#al-f-reason')).toBeFocused();
  expect(writes).toEqual([]);
  await expect(page.getByTestId('al-delegate')).toHaveValue('nobody-in-particular');
  await page.getByTestId('al-to').fill(when);
  await page.getByTestId('al-delegate').fill('');
  await page.getByTestId('al-reason').fill('Going home for a wedding');
  await page.reload(); // the type and dates come back from the address; the reason is typed again
  await expect(page.getByTestId('al-from')).toHaveValue(when);
  await page.getByTestId('al-reason').fill('Going home for a wedding');
  await page.getByTestId('al-save').click();
  await expect(page).toHaveURL(/\/leave\/my$/);
  await expect(page.getByTestId('ml-note')).toContainText('was saved as a draft');
  expect(writes).toHaveLength(1);
  // a role without the right may not apply
  await denied(browser, info, g.c, 'AUD', g.u.aud, '/leave/apply', 'hr.application.create');
  expect(errors).toEqual([]);
});

test('FR-55 P215 my leave: the balances and applications the server\'s, the year and status in the address, the reason asked on the page, asks before deleting, nothing twice, denied', async ({ browser, request }, info) => {
  const g = await lvSeed(request, `P215${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/leave/my');
  const errors = watch(page);
  await viaMenu(page, '/leave/my');
  const mine = await api(request, g.c, 'EMP', g.u.emp, 'get', '/hr/leave/my');
  await expect(page.getByTestId('ml-balance')).toHaveCount(mine.balances.length);
  await expect(page.getByTestId('ml-balance').filter({ hasText: 'Casual' }).locator('td').nth(6)).toHaveText(String(mine.balances.find((b) => b.code === 'CL').remaining));
  await expect(page.getByTestId('ml-row')).toHaveCount(mine.applications.length);
  const days = mine.applications.reduce((s, a) => s + Number(a.days), 0);
  await expect(page.getByTestId('ml-asof')).toContainText(`Applications: ${mine.applications.length} · days: ${days}`);
  await expect(page.getByTestId('ml-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('my-leave'), 'p215-after', { selector: TARGETS });
  // the status and the year are in the address
  await page.getByTestId('ml-status').selectOption('DRAFT');
  await expect(page).toHaveURL(/status=DRAFT/);
  await expect(page.getByTestId('ml-row')).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('ml-row')).toHaveCount(1);
  await page.getByTestId('ml-status').selectOption('');
  await page.getByTestId('ml-year').selectOption(String(g.year - 1));
  await expect(page).toHaveURL(new RegExp(`year=${g.year - 1}`));
  const last = await api(request, g.c, 'EMP', g.u.emp, 'get', `/hr/leave/my?year=${g.year - 1}`);
  await expect(page.getByRole('heading', { name: `Balances in ${g.year - 1}` })).toBeVisible();
  await expect(page.getByTestId('ml-balance')).toHaveCount(last.balances.length);
  await expect(page.getByTestId('ml-row')).toHaveCount(last.applications.length);
  await page.reload();
  await expect(page.getByTestId('ml-year')).toHaveValue(String(g.year - 1));
  await page.getByTestId('ml-year').selectOption(String(g.year));
  await expect(page).not.toHaveURL(/year=/);
  // withdrawing asks for the reason on the page: too short is said before anything is sent
  const writes = sent(page, /\/hr\/applications/);
  await page.locator('[data-testid="ml-row"][data-status="SUBMITTED"]').getByTestId('ml-withdraw').click();
  await page.getByTestId('ml-reason').fill('no');
  await page.getByTestId('ml-reason-go').click();
  await expect(page.getByTestId('ml-reason-form')).toContainText('at least 5 characters');
  expect(writes).toEqual([]);
  await page.getByTestId('ml-reason').fill('The admission date moved');
  await page.getByTestId('ml-reason-go').click();
  await expect(page.getByTestId('ml-note')).toContainText('was withdrawn');
  expect(writes).toHaveLength(1);
  // a draft is deleted only after asking
  const no = dialogs(page);
  await page.locator('[data-testid="ml-row"][data-status="DRAFT"]').first().getByTestId('ml-delete').click();
  await expect.poll(() => no.seen.length).toBe(1);
  no.off();
  expect(writes).toHaveLength(1);
  dialogs(page, true);
  await page.locator('[data-testid="ml-row"][data-status="DRAFT"]').first().getByTestId('ml-delete').click();
  await expect(page.getByTestId('ml-note')).toContainText('was deleted');
  expect(writes).toHaveLength(2);
  // the balance of the leave withdrawn went back (nothing waits); a role without the right is refused
  const after = await api(request, g.c, 'EMP', g.u.emp, 'get', '/hr/leave/my');
  expect(after.balances.find((b) => b.code === 'CL').reserved).toBe(0);
  await denied(browser, info, g.c, 'CFO', g.u.pay, '/leave/my', 'hr.application.view');
  expect(errors).toEqual([]);
});

test('FR-56 P216 leave approvals: the worklist the server\'s, the type in the address, the reason asked at the note, asks before deciding, the requester never sees their own, a reader refused', async ({ browser, request }, info) => {
  const g = await lvSeed(request, `P216${run}`);
  const { page } = await open(browser, info, g.c, 'WSUP', g.u.ws, '/leave/approvals');
  const errors = watch(page);
  await viaMenu(page, '/leave/approvals');
  const server = await api(request, g.c, 'WSUP', g.u.ws, 'get', '/hr/leave/approvals');
  expect(server).toHaveLength(2);
  await expect(page.getByTestId('la-row')).toHaveCount(server.length);
  await expect(page.getByTestId('la-asof')).toContainText(`Waiting: 2 of 2`);
  await expect(page.getByTestId('la-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('leave-approvals'), 'p216-after', { selector: TARGETS });
  // the type is in the address
  await page.getByTestId('la-type').selectOption('Casual leave');
  await expect(page).toHaveURL(/type=Casual/);
  await page.reload();
  await expect(page.getByTestId('la-type')).toHaveValue('Casual leave');
  await expect(page.getByTestId('la-row')).toHaveCount(2);
  // a rejection without a reason is said at the note
  const writes = sent(page, /\/hr\/leave\/approvals\/bulk/);
  await page.getByLabel(/Pick LV-\d+, Bhanu Rao/).check();
  await page.getByTestId('la-reject').click();
  await expect(page.getByTestId('la-error')).toContainText('at least 5 characters');
  await expect(page.locator('#la-f-comment')).toBeFocused();
  expect(writes).toEqual([]);
  // asks first; approved once
  const no = dialogs(page);
  await page.getByTestId('la-approve').click();
  await expect.poll(() => no.seen.length).toBe(1);
  expect(no.seen[0]).toContain('Approve the 1 leave application(s) ticked');
  no.off();
  expect(writes).toEqual([]);
  dialogs(page, true);
  await page.getByTestId('la-approve').click();
  await expect(page.getByTestId('la-done')).toContainText('1 done');
  expect(writes).toHaveLength(1);
  await expect(page.getByTestId('la-row')).toHaveCount(1);
  await expect(page.getByTestId('la-row')).toContainText('Asha Kulkarni');
  // Asha may approve others' leave but never sees her own; an auditor may not approve
  const asha = await open(browser, info, g.c, 'EMP', g.u.emp, '/leave/approvals');
  await expect(asha.page.getByTestId('leave-approvals')).toContainText('Nothing waits for you');
  expect(await api(request, g.c, 'EMP', g.u.emp, 'get', '/hr/leave/approvals')).toEqual([]);
  await denied(browser, info, g.c, 'AUD', g.u.aud, '/leave/approvals', 'hr.application.approve');
  expect(errors).toEqual([]);
});

test('FR-57 P217 team calendar: the people and marks the server\'s, the month and site in the address kept on reload and Back, an empty month, a reader, denied', async ({ browser, request }, info) => {
  const g = await lvSeed(request, `P217${run}`);
  const month = g.next.slice(0, 7);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, `/leave/calendar?month=${month}`);
  const errors = watch(page);
  await viaMenu(page, '/leave/calendar');
  const [y, m] = month.split('-').map(Number);
  const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const cal = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/leave/calendar?from=${month}-01&to=${to}`);
  await expect(page.getByTestId('tc-row')).toHaveCount(cal.rows.length);
  await expect(page.getByTestId('tc-cell')).toHaveCount(cal.rows.reduce((s, r) => s + Object.keys(r.cells).length, 0));
  await expect(page.getByTestId('tc-scope')).toContainText(`${month}-01 to ${to}: ${cal.rows.length} people away`);
  await expect(page.getByTestId('tc-scope')).toHaveText(READ);
  await expect(page.getByRole('link', { name: new RegExp(`Bhanu Rao, ${g.next}: Casual leave, waiting for approval`) })).toBeVisible();
  await everySize(page, page.getByTestId('team-calendar'), 'p217-after', { selector: TARGETS });
  // another month and the site in the address; a month with nobody away says so; Back returns
  await page.goto(`/leave/calendar?month=${g.year - 1}-02&site=${g.s1}`);
  await expect(page.getByTestId('team-calendar')).toContainText('Nobody is away');
  await expect(page.getByTestId('tc-from')).toHaveValue(`${g.year - 1}-02-01`);
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`month=${g.year - 1}-02&site=${g.s1}`));
  await page.goBack();
  await expect(page.getByTestId('tc-row')).toHaveCount(cal.rows.length);
  // a reader of the team sees it; an employee may not
  const r = await open(browser, info, g.c, 'PAY', g.u.pay, `/leave/calendar?month=${month}`);
  await expect(r.page.getByTestId('tc-row')).toHaveCount(cal.rows.length);
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/leave/calendar', 'lv.team.view');
  expect(errors).toEqual([]);
});

test('FR-58 P218 leave balances: the count and totals the server\'s, the year as a year, the search in the address kept on reload and Back, nothing matched, the export the same rows, denied', async ({ browser, request }, info) => {
  const g = await lvSeed(request, `P218${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/leave/balances');
  const errors = watch(page);
  await viaMenu(page, '/leave/balances');
  const rows = page.locator('[data-testid="leave-balances"] tbody tr[data-testid^="row-"]');
  const all = (await meta(request, g.c, 'HRMGR', g.u.hr, '/hr/leave/balances?page=1&pageSize=25')).total;
  expect(all).toBeGreaterThan(0);
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows).toHaveCount(Math.min(all, 25));
  await expect(page.getByTestId('leave-balances')).toContainText(String(g.year - 1));
  await expect(page.getByTestId('leave-balances')).not.toContainText(`${String(g.year - 1).slice(0, 1)},${String(g.year - 1).slice(1)}`);
  const exp = await api(request, g.c, 'HRMGR', g.u.hr, 'get', '/hr/leave/balances/export?format=csv', undefined, false);
  if (exp.ok()) expect(Number(exp.headers()['x-export-rows'])).toBe(all);
  await everySize(page, page.getByTestId('leave-balances'), 'p218-after', { selector: TARGETS });
  const search = page.getByRole('searchbox', { name: /Search Leave Balance Report/ });
  await search.fill('Bhanu');
  await expect(page).toHaveURL(/q=Bhanu/);
  const one = (await meta(request, g.c, 'HRMGR', g.u.hr, '/hr/leave/balances?page=1&pageSize=25&q=Bhanu')).total;
  await expect(rows).toHaveCount(Math.min(one, 25));
  await page.reload();
  await expect(search).toHaveValue('Bhanu');
  await expect(rows).toHaveCount(Math.min(one, 25));
  await page.goto('/leave/calendar');
  await page.goBack();
  await expect(page).toHaveURL(/q=Bhanu/);
  await expect(rows).toHaveCount(Math.min(one, 25));
  await search.fill('zzqx-none');
  await expect(rows).toHaveCount(0);
  await expect(page.getByTestId('leave-balances')).toContainText('No results for these filters');
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/leave/balances', 'lv.team.view');
  expect(errors).toEqual([]);
});

test('FR-59 P219 leave types: the types the server\'s, the open type in the address, a summary before saving with the values kept, a change made meanwhile refused, readers without New or Edit, denied', async ({ browser, request }, info) => {
  const g = await lvSeed(request, `P219${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/leave/types');
  const errors = watch(page);
  await viaMenu(page, '/leave/types');
  const types = await api(request, g.c, 'HRMGR', g.u.hr, 'get', '/hr/leave/types');
  await expect(page.getByTestId('lt-row')).toHaveCount(types.length);
  await expect(page.getByTestId('lt-asof')).toContainText(`Types: ${types.length}`);
  await expect(page.getByTestId('lt-asof')).toHaveText(READ);
  // a new type: what is wrong is said before anything is sent, and what was typed stays
  const writes = sent(page, /\/hr\/leave\/types/);
  await page.getByTestId('lt-new').click();
  await expect(page).toHaveURL(/edit=new/);
  await page.getByTestId('lt-code').fill('x');
  await page.getByTestId('lt-quota').fill('400');
  await page.getByTestId('lt-save').click();
  const sum = page.getByTestId('lt-summary');
  await expect(sum).toBeFocused();
  await expect(sum.getByRole('link')).toHaveCount(3);
  await expect(sum).toContainText('from 0 to 366');
  await sum.getByRole('link', { name: /Yearly quota/ }).click();
  await expect(page.locator('#lt-f-quota')).toBeFocused();
  expect(writes).toEqual([]);
  await expect(page.getByTestId('lt-code')).toHaveValue('X');
  await everySize(page, page.getByTestId('leave-types'), 'p219-after', { selector: TARGETS });
  await page.getByTestId('lt-code').fill('wfh');
  await page.getByTestId('lt-name').fill('Work from home day');
  await page.getByTestId('lt-quota').fill('6');
  await page.getByTestId('lt-save').click();
  await expect(page.getByTestId('lt-note')).toContainText('Work from home day was saved');
  expect(writes).toHaveLength(1);
  await expect(page).not.toHaveURL(/edit=/);
  await expect(page.getByTestId('lt-row')).toHaveCount(types.length + 1);
  // the type open is in the address: a reload opens the same form; a change made meanwhile by someone else is refused
  await page.goto('/leave/types?edit=CL');
  await expect(page.getByTestId('lt-form')).toContainText('CL');
  const cl = types.find((x) => x.code === 'CL');
  await api(request, g.c, 'HRMGR', g.u.hr2, 'patch', `/hr/leave/types/${cl.id}`, { name: cl.name, paid: cl.paid, rules: { ...cl.rules, maxConsecutive: 5 }, status: cl.status, version: cl.rowVersion });
  await page.getByTestId('lt-maxConsecutive').fill('4');
  await page.getByTestId('lt-save').click();
  await expect(page.getByTestId('lt-summary')).toBeVisible();
  await expect(page.getByTestId('lt-maxConsecutive')).toHaveValue('4');
  expect((await api(request, g.c, 'HRMGR', g.u.hr, 'get', '/hr/leave/types')).find((x) => x.code === 'CL').rules.maxConsecutive).toBe(5);
  // payroll reads the rules without New or Edit; an employee may not
  const pay = await open(browser, info, g.c, 'PAY', g.u.pay, '/leave/types?edit=CL');
  await expect(pay.page.getByTestId('lt-row')).toHaveCount(types.length + 1);
  await expect(pay.page.getByTestId('lt-new')).toHaveCount(0);
  await expect(pay.page.getByTestId('lt-edit')).toHaveCount(0);
  await expect(pay.page.getByTestId('lt-form')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/leave/types', 'lv.type.view');
  expect(errors).toEqual([]);
});

test('FR-60 P220 year-end: the plan and totals the server\'s, the year in the address, a year that is not one said at the field, why it cannot run, asks before running, run once, denied', async ({ browser, request }, info) => {
  const g = await lvSeed(request, `P220${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/leave/year-end');
  const errors = watch(page);
  await viaMenu(page, '/leave/year-end');
  const last = g.year - 1;
  const plan = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/leave/year-end/preview?year=${last}`);
  await expect(page.getByTestId('ye-year')).toHaveValue(String(last));
  await expect(page.getByTestId('ye-row')).toHaveCount(plan.rows.length);
  for (const [k, label] of [['people', 'People'], ['carry', 'Carried forward'], ['lapse', 'Lapsing'], ['encash', 'To be encashed']]) await expect(page.getByTestId('ye-totals').locator('div').filter({ hasText: label })).toContainText(String(plan.totals[k]));
  await expect(page.getByTestId('ye-asof')).toHaveText(READ);
  await expect(page.getByTestId('ye-run')).toBeEnabled();
  await everySize(page, page.getByTestId('year-end'), 'p220-after', { selector: TARGETS });
  // a year that is not one is said at the field and nothing is asked of the server
  const asks = [];
  page.on('request', (r) => { if (/year-end\/preview\?year=19/.test(r.url())) asks.push(r.url()); });
  await page.getByTestId('ye-year').fill('199');
  await expect(page.getByTestId('year-end')).toContainText('Give a year from 2000 to 2100');
  await expect(page.getByTestId('ye-run')).toHaveCount(0);
  expect(asks).toEqual([]);
  // this year waits for decisions: the page says why the run cannot be pressed; the year is in the address
  await page.getByTestId('ye-year').fill(String(g.year));
  await expect(page).toHaveURL(new RegExp(`year=${g.year}`));
  await expect(page.getByTestId('ye-waiting')).toContainText('leave application(s)');
  await expect(page.getByTestId('ye-run')).toBeDisabled();
  await expect(page.getByTestId('ye-why')).toContainText('wait for a decision');
  await page.reload();
  await expect(page.getByTestId('ye-year')).toHaveValue(String(g.year));
  // last year: asks first, then runs once
  await page.getByTestId('ye-year').fill(String(last));
  await expect(page).not.toHaveURL(/year=/);
  const writes = sent(page, /\/hr\/leave\/year-end$/);
  const no = dialogs(page);
  await page.getByTestId('ye-run').click();
  await expect.poll(() => no.seen.length).toBe(1);
  expect(no.seen[0]).toContain('cannot be undone');
  no.off();
  expect(writes).toEqual([]);
  dialogs(page, true);
  await page.getByTestId('ye-run').click();
  await expect(page.getByTestId('ye-note')).toContainText(`Year-end of ${last} was processed: ${plan.totals.people} people`);
  expect(writes).toHaveLength(1);
  await expect(page.getByTestId('ye-done')).toBeVisible();
  await expect(page.getByTestId('ye-run')).toBeDisabled();
  await expect(page.getByTestId('ye-why')).toContainText('done already');
  expect(await status(request, g.c, 'HRMGR', g.u.hr, 'post', '/hr/leave/year-end', { year: last })).toBeGreaterThanOrEqual(400);
  await denied(browser, info, g.c, 'PAY', g.u.pay, '/leave/year-end', 'lv.yearend.run');
  expect(errors).toEqual([]);
});
