import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, everySize, open, watch } from './cls-page-helpers.js';
import { trnSeed } from './hr-seed.js';

// Development-header mode (port 3100; ff.hr.p0709, ff.hr.p0710 and ff.hr.p0711 are on in test). The CLS checks of P231 Letter Request, P232 My Team, P233 Training Calendar, P234 Training Session,
// P235 Certifications & Licences, P236 Skill Matrix, P237 Mandatory Training Compliance, P238 My Training, P239 Training Set-up and P240 My Performance: each figure and count the server's own, the
// state of each page in the address (kept on reload and on Back), every form's problems said before anything is sent with the values kept (as they are when the server refuses), nothing sent twice,
// a delete, an issue, a completion or a removal asked first, reasons asked on the page, India time, a reader who sees but may not change, the role that may not open the page, and three sizes. Each
// scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const dayIST = (n = 0) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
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
/** Answers the next browser confirm with `accept` and keeps what it asked. */
const answer = (page, accept) => new Promise((resolve) => page.once('dialog', async (d) => { const m = d.message(); if (accept) await d.accept(); else await d.dismiss(); resolve(m); }));
const denied = async (browser, info, c, roles, user, path, permission) => {
  const x = await open(browser, info, c, roles, user, path);
  await expect(x.page.locator('main')).toContainText(permission);
};
const meta = async (request, c, roles, user, path) => (await (await api(request, c, roles, user, 'get', path, undefined, false)).json()).meta;
const monthEnd = (ym) => { const [y, m] = ym.split('-').map(Number); return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`; };

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(240_000); });

test('FR-71 P231 letter request: the kind in the address, a summary before sending with nothing sent, sent once, a draft deleted only when asked, a withdrawal with its reason, HR without an employee record, issue asked, denied', async ({ browser, request }, info) => {
  const g = await trnSeed(request, `P231${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/my-hr/letters');
  const errors = watch(page);
  await viaMenu(page, '/my-hr/letters');
  const rows = page.getByTestId('lr-row');
  const mine = await api(request, g.c, 'EMP', g.u.emp, 'get', '/hr/ess/letters?scope=mine');
  expect(mine.length).toBe(2);
  await expect(rows).toHaveCount(mine.length);
  await expect(page.getByTestId('lr-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('letters'), 'p231-after', { selector: TARGETS });
  // the kind of letter is in the address
  await page.getByTestId('lr-type').selectOption('SALARY');
  await expect(page).toHaveURL(/type=SALARY/);
  await page.reload();
  await expect(page.getByTestId('lr-type')).toHaveValue('SALARY');
  // nothing said yet: the summary, and nothing sent
  const writes = sent(page, /\/api\/v1\/hr\/ess\/letters/);
  await page.getByTestId('lr-to').fill('The Manager, HDFC Bank');
  await page.getByTestId('lr-send').click();
  const summary = page.getByTestId('lr-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('What is it for: Say what the letter is for (at least 5 characters).');
  expect(writes).toEqual([]);
  await summary.getByRole('link', { name: /What is it for/ }).click();
  await expect(page.locator('#lr-f-purpose')).toBeFocused();
  await expect(page.getByTestId('lr-to')).toHaveValue('The Manager, HDFC Bank');
  await page.getByTestId('lr-purpose').fill('Car loan application');
  await page.getByTestId('lr-send').click();
  await expect(page.getByTestId('lr-note')).toContainText('was sent for approval');
  expect(writes.length).toBe(1);
  await expect(rows).toHaveCount(3);
  await expect(page.getByTestId('lr-purpose')).toHaveValue('');
  // the draft: deleted only once asked
  const draft = rows.filter({ hasText: 'Rental agreement' });
  let asked = answer(page, false);
  await draft.getByTestId('lr-delete').click();
  expect(await asked).toContain('Delete the draft');
  await expect(draft).toHaveCount(1);
  expect(writes.length).toBe(1);
  asked = answer(page, true);
  await draft.getByTestId('lr-delete').click();
  await asked;
  await expect(page.getByTestId('lr-note')).toContainText('was deleted');
  await expect(rows).toHaveCount(2);
  // a withdrawal asks its reason on the page, and keeps it when it is too short
  const fresh = rows.filter({ hasText: 'Car loan application' });
  await fresh.getByTestId('lr-withdraw').click();
  await expect(page.getByTestId('lr-reason-form')).toBeVisible();
  await page.getByTestId('lr-reason').fill('No');
  await page.getByTestId('lr-reason-go').click();
  await expect(page.getByTestId('lr-error')).toContainText('at least 5 characters');
  await expect(page.getByTestId('lr-reason')).toHaveValue('No');
  await page.getByTestId('lr-reason').fill('The bank no longer needs it');
  await page.getByTestId('lr-reason-go').click();
  await expect(page.getByTestId('lr-note')).toContainText('was withdrawn');
  await expect(page.getByTestId('lr-reason-form')).toHaveCount(0);
  // HR: no employee record of its own (said, not an error); the requests of everyone; an issue is asked first
  const hr = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/my-hr/letters');
  const hrErrors = watch(hr.page);
  await expect(hr.page.getByTestId('lr-unlinked')).toBeVisible();
  await expect(hr.page.getByTestId('lr-form')).toHaveCount(0);
  const queue = await api(request, g.c, 'HRMGR', g.u.hr, 'get', '/hr/ess/letters?scope=all');
  await expect(hr.page.getByTestId('lq-row')).toHaveCount(queue.length);
  await expect(hr.page.getByTestId('lq-asof')).toHaveText(READ);
  const approved = hr.page.getByTestId('lq-row').filter({ hasText: g.letters.ashaNo });
  asked = answer(hr.page, false);
  await approved.getByTestId('lq-issue').click();
  expect(await asked).toContain(`Issue ${g.letters.ashaNo} to Asha Kulkarni`);
  await expect(approved).toHaveAttribute('data-status', 'APPROVED');
  asked = answer(hr.page, true);
  await approved.getByTestId('lq-issue').click();
  await asked;
  await expect(hr.page.getByTestId('lr-note')).toContainText(`${g.letters.ashaNo} was issued`);
  await expect(approved).toHaveAttribute('data-status', 'ISSUED');
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/my-hr/letters', 'hr.ess.letter.create');
  expect([...errors, ...hrErrors]).toEqual([]);
});

test('FR-72 P232 my team: each figure the server\'s, the day in the address kept on reload and Back, back to today, India time, denied', async ({ browser, request }, info) => {
  const g = await trnSeed(request, `P232${run}`);
  const { page } = await open(browser, info, g.c, 'WSUP', g.u.ws, '/my-team');
  const errors = watch(page);
  await viaMenu(page, '/my-team');
  const today = await api(request, g.c, 'WSUP', g.u.ws, 'get', `/hr/ess/team?date=${dayIST(0)}`);
  expect(today.summary.total).toBe(2);
  for (const k of ['total', 'present', 'onLeave', 'absent', 'notIn', 'late']) await expect(page.getByTestId(`mt-${k}`)).toHaveText(String(today.summary[k]));
  await expect(page.getByTestId('mt-row')).toHaveCount(today.members.length);
  await expect(page.getByTestId('mt-asof')).toHaveText(READ);
  await expect(page.getByTestId('mt-today')).toHaveCount(0);
  await everySize(page, page.getByTestId('my-team'), 'p232-after', { selector: TARGETS });
  // another day: in the address, kept on reload and on Back from a page it links to
  const day = g.days[1];
  await page.getByTestId('mt-date').fill(day);
  await expect(page).toHaveURL(new RegExp(`date=${day}`));
  const then = await api(request, g.c, 'WSUP', g.u.ws, 'get', `/hr/ess/team?date=${day}`);
  await expect(page.getByTestId('mt-present')).toHaveText(String(then.summary.present));
  await page.reload();
  await expect(page.getByTestId('mt-date')).toHaveValue(day);
  await page.getByTestId('mt-approvals').getByRole('link').first().click();
  await expect(page).not.toHaveURL(/my-team/);
  await page.goBack();
  await expect(page.getByTestId('mt-date')).toHaveValue(day);
  await page.getByTestId('mt-today').click();
  await expect(page).not.toHaveURL(/date=/);
  await expect(page.getByTestId('mt-date')).toHaveValue(dayIST(0));
  await denied(browser, info, g.c, 'GUARD', `${g.u.ws}-g`, '/my-team', 'hr.ess.team');
  expect(errors).toEqual([]);
});

test('FR-73 P233 training calendar: the sessions the server\'s, the month and the open form in the address, a move only on Move and undone, a summary before saving, closing asks, a reader without Plan, denied', async ({ browser, request }, info) => {
  const g = await trnSeed(request, `P233${run}`);
  const month = g.later.slice(0, 7);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, `/training?month=${month}`);
  const errors = watch(page);
  await viaMenu(page, '/training');
  const cal = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/sessions/calendar?from=${month}-01&to=${monthEnd(month)}`);
  await expect(page.getByTestId('tcal-row')).toHaveCount(cal.length);
  await expect(page.getByTestId('tcal-month')).toHaveValue(month);
  await expect(page.getByTestId('tcal-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('training-calendar'), 'p233-after', { selector: TARGETS });
  // the month is in the address
  await page.getByTestId('tcal-next').click();
  await expect(page).not.toHaveURL(new RegExp(`month=${month}`));
  await expect(page).toHaveURL(/month=\d{4}-\d{2}/);
  await page.reload();
  await expect(page.getByTestId('tcal-month')).not.toHaveValue(month);
  await page.getByTestId('tcal-prev').click();
  await expect(page.getByTestId('tcal-month')).toHaveValue(month);
  // a move: nothing is sent while the date is typed, only on Move; then undone
  const writes = sent(page, /\/api\/v1\/hr\/sessions/);
  const row = page.getByTestId('tcal-row').filter({ hasText: g.draftNo });
  const d = Number(g.later.slice(8));
  const target = `${month}-${String(d === 1 ? 2 : d - 1).padStart(2, '0')}`;
  await row.getByTestId('tcal-move').fill(target);
  expect(writes).toEqual([]);
  await row.getByTestId('tcal-move-go').click();
  await expect(page.getByTestId('tcal-note')).toContainText(`${g.draftNo} moved to ${target}`);
  expect(writes.length).toBe(1);
  await page.getByTestId('tcal-undo').click();
  await expect(page.getByTestId('tcal-note')).toContainText('undone');
  expect((await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/sessions/${g.draftSession}`)).startAt.slice(0, 10)).toBe(g.later);
  // a new session: the open form in the address, a summary before saving, closing with changes asks
  await page.getByTestId('tcal-new').click();
  await expect(page).toHaveURL(/new=1/);
  await page.reload();
  await expect(page.getByTestId('session-form')).toBeVisible();
  const before = writes.length;
  await page.getByTestId('sf-start').fill(`${g.later}T15:00`);
  await page.getByTestId('sf-end').fill(`${g.later}T11:00`);
  await page.getByTestId('sf-save').click();
  const summary = page.getByTestId('sf-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Course: Choose the course.');
  await expect(summary).toContainText('Ends: It must end after it starts.');
  expect(writes.length).toBe(before);
  await expect(page.getByTestId('sf-start')).toHaveValue(`${g.later}T15:00`);
  const asked = answer(page, false);
  await page.getByTestId('sf-close').click();
  expect(await asked).toContain('What you typed is lost');
  await expect(page.getByTestId('session-form')).toBeVisible();
  // a site engineer sees the calendar but does not plan sessions
  const se = await open(browser, info, g.c, 'SE', g.u.se, `/training?month=${month}`);
  await expect(se.page.getByTestId('tcal-grid')).toBeVisible();
  await expect(se.page.getByTestId('tcal-new')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/training', 'hr.session.view');
  expect(errors).toEqual([]);
});

test('FR-74 P234 training session: the seats the server\'s, India time, a cancellation\'s reason on the page, a score out of range refused before sending, a removal and a delete asked first, denied', async ({ browser, request }, info) => {
  const g = await trnSeed(request, `P234${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, `/training/session?id=${g.session}`);
  const errors = watch(page);
  const s = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/sessions/${g.session}`);
  await expect(page.getByTestId('ts-seats')).toHaveText(`${s.seatsTaken}/${s.capacity}`);
  await expect(page.getByTestId('ts-row')).toHaveCount(s.attendance.length);
  await expect(page.getByTestId('ts-asof')).toHaveText(READ);
  await expect(page.getByTestId('ts-history')).toContainText(/\d{2}-[A-Z][a-z]{2}-\d{4} \d{2}:\d{2}/);
  await everySize(page, page.getByTestId('training-session'), 'p234-after', { selector: TARGETS });
  const writes = sent(page, /\/api\/v1\/hr\/sessions/);
  // cancel: the reason on the page, kept when it is too short
  await page.getByTestId('ts-cancel').click();
  await page.getByTestId('ts-reason').fill('Rain');
  await page.getByTestId('ts-reason-go').click();
  await expect(page.getByTestId('ts-reason-error')).toContainText('at least 5 characters');
  await expect(page.getByTestId('ts-reason')).toHaveValue('Rain');
  expect(writes).toEqual([]);
  await page.getByTestId('ts-reason-form').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('ts-reason-form')).toHaveCount(0);
  // a score out of range is refused before it is sent
  const asha = page.getByTestId('ts-row').filter({ hasText: 'Asha Kulkarni' });
  await asha.getByTestId('ts-score').fill('150');
  await asha.getByTestId('ts-present').click();
  await expect(page.getByTestId('ts-error')).toContainText('Asha Kulkarni must be a whole number from 0 to 100');
  expect(writes).toEqual([]);
  // removing a nomination is asked first
  const bhanu = page.getByTestId('ts-row').filter({ hasText: 'Bhanu Rao' });
  let asked = answer(page, false);
  await bhanu.getByTestId('ts-remove').click();
  expect(await asked).toContain('Remove the nomination of Bhanu Rao');
  await expect(page.getByTestId('ts-row')).toHaveCount(2);
  asked = answer(page, true);
  await bhanu.getByTestId('ts-remove').click();
  await asked;
  await expect(page.getByTestId('ts-row')).toHaveCount(1);
  await expect(page.getByTestId('ts-seats')).toHaveText(`${s.seatsTaken - 1}/${s.capacity}`);
  // a draft is deleted only once asked
  await page.goto(`/training/session?id=${g.draftSession}`);
  asked = answer(page, false);
  await page.getByTestId('ts-delete').click();
  expect(await asked).toContain(`Delete the draft session ${g.draftNo}`);
  await expect(page.getByTestId('training-session')).toHaveAttribute('data-status', 'DRAFT');
  await page.getByTestId('training-session').getByRole('link', { name: 'Training Calendar' }).click();
  await expect(page).toHaveURL(new RegExp(`/training\\?month=${g.later.slice(0, 7)}`));
  await denied(browser, info, g.c, 'PAY', g.u.pay, `/training/session?id=${g.session}`, 'hr.session.view');
  expect(errors).toEqual([]);
});

test('FR-75 P235 certifications: the count the server\'s, the search and the open form in the address, a summary before saving, a revocation\'s reason on the page, a delete asked, denied', async ({ browser, request }, info) => {
  const g = await trnSeed(request, `P235${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/training/certifications');
  const errors = watch(page);
  await viaMenu(page, '/training/certifications');
  const rows = page.locator('[data-testid="certifications"] tbody tr[data-testid^="row-"]');
  const all = (await meta(request, g.c, 'HRMGR', g.u.hr, '/hr/training/certs?page=1&pageSize=25')).total;
  expect(all).toBe(2);
  await expect(rows).toHaveCount(all);
  await everySize(page, page.getByTestId('certifications'), 'p235-after', { selector: TARGETS });
  const search = page.getByRole('searchbox', { name: /Search Certifications/ });
  await search.fill('Bhanu');
  await expect(page).toHaveURL(/q=Bhanu/);
  await page.reload();
  await expect(search).toHaveValue('Bhanu');
  await expect(rows).toHaveCount(1);
  await search.fill('');
  await expect(rows).toHaveCount(all);
  // a new certificate: the open form in the address, a summary before saving
  const writes = sent(page, /\/api\/v1\/hr\/training\/certs/);
  await page.getByRole('button', { name: 'Record certificate' }).click();
  await expect(page).toHaveURL(/new=1/);
  await page.reload();
  await expect(page.getByTestId('cert-form')).toBeVisible();
  await page.getByTestId('cf-number').fill('WLD-9');
  await page.getByTestId('cf-from').fill(dayIST(0));
  await page.getByTestId('cf-until').fill(dayIST(-5));
  await page.getByTestId('cf-save').click();
  const summary = page.getByTestId('cf-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Person: Choose the person.');
  await expect(summary).toContainText('Certificate: Choose the certificate.');
  await expect(summary).toContainText('Valid until: It cannot end before it starts.');
  await expect(page.getByTestId('cf-number')).toHaveValue('WLD-9');
  expect(writes).toEqual([]);
  let asked = answer(page, true);
  await page.getByTestId('cf-close').click();
  expect(await asked).toContain('What you typed is lost');
  await expect(page).not.toHaveURL(/new=1/);
  // revoking Asha's certificate asks its reason on the page
  const ashaRow = rows.filter({ hasText: 'Asha Kulkarni' });
  await ashaRow.locator('summary').click();
  await page.getByRole('menuitem', { name: 'Revoke' }).click();
  await page.getByTestId('cr-reason').fill('Lost');
  await page.getByTestId('cr-reason-go').click();
  await expect(page.getByTestId('cr-reason-error')).toContainText('at least 5 characters');
  expect(writes).toEqual([]);
  await page.getByTestId('cr-reason').fill('The holder failed the refresher check');
  await page.getByTestId('cr-reason-go').click();
  await expect(page.getByTestId('cr-note')).toContainText('revoked');
  expect(writes.length).toBe(1);
  // deleting Bhanu's (not verified) certificate is asked first
  await rows.filter({ hasText: 'Bhanu Rao' }).locator('summary').click();
  asked = answer(page, false);
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  expect(await asked).toContain('Delete the certificate');
  expect(writes.length).toBe(1);
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/training/certifications', 'hr.cert.view');
  expect(errors).toEqual([]);
});

test('FR-76 P236 skill matrix: people, skills and totals the server\'s, the filters in the address, one\'s own row not offered, an assessment saved and counted, the links one may open, a reader, denied', async ({ browser, request }, info) => {
  const g = await trnSeed(request, `P236${run}`);
  const { page } = await open(browser, info, g.c, 'WSUP', g.u.ws, '/training/skills');
  const errors = watch(page);
  await viaMenu(page, '/training/skills');
  const m = await api(request, g.c, 'WSUP', g.u.ws, 'get', '/hr/training/skills/matrix?kind=EMPLOYEE');
  await expect(page.getByTestId('sk-row')).toHaveCount(m.people.length);
  await expect(page.getByTestId('sk-total')).toHaveCount(m.skills.length);
  const shutter = m.totals.find((x) => x.code === 'SHUTTER');
  await expect(page.getByTestId('sk-total').nth(m.skills.findIndex((x) => x.code === 'SHUTTER'))).toHaveText(`${shutter.skilled}/${shutter.assessed}`);
  await expect(page.getByTestId('sk-asof')).toHaveText(READ);
  // Sunil's own row is shown, not offered
  const own = page.getByTestId('sk-row').filter({ hasText: 'Sunil Patil' });
  await expect(own).toHaveAttribute('data-self', 'true');
  await expect(own.getByTestId('sk-cell')).toHaveCount(0);
  await expect(page.getByTestId('sk-row').filter({ hasText: 'Bhanu Rao' }).getByTestId('sk-cell')).toHaveCount(m.skills.length);
  // the links: no Training Set-up for a supervisor
  await expect(page.getByTestId('skill-matrix').getByRole('link', { name: 'Training Set-up' })).toHaveCount(0);
  await expect(page.getByTestId('skill-matrix').getByRole('link', { name: 'Certifications & Licences' })).toBeVisible();
  await everySize(page, page.getByTestId('skill-matrix'), 'p236-after', { selector: TARGETS });
  // an assessment, counted in the totals
  const bhanuShutter = page.getByTestId('sk-row').filter({ hasText: 'Bhanu Rao' }).getByRole('combobox', { name: 'Bhanu Rao · Shuttering' });
  await bhanuShutter.selectOption('3');
  await expect(page.getByTestId('sk-note')).toContainText('Bhanu Rao: the level is saved');
  const m2 = await api(request, g.c, 'WSUP', g.u.ws, 'get', '/hr/training/skills/matrix?kind=EMPLOYEE');
  const s2 = m2.totals.find((x) => x.code === 'SHUTTER');
  expect(s2.assessed).toBe(shutter.assessed + 1);
  await expect(page.getByTestId('sk-total').nth(m.skills.findIndex((x) => x.code === 'SHUTTER'))).toHaveText(`${s2.skilled}/${s2.assessed}`);
  // the filters are in the address
  await page.getByTestId('sk-trade').selectOption('Carpentry');
  await expect(page).toHaveURL(/trade=Carpentry/);
  await page.reload();
  await expect(page.getByTestId('sk-trade')).toHaveValue('Carpentry');
  await expect(page.getByTestId('sk-total')).toHaveCount(1);
  await page.getByTestId('sk-kind').selectOption('WORKER');
  await expect(page).toHaveURL(/kind=WORKER/);
  // an auditor sees the matrix and assesses nobody
  const aud = await open(browser, info, g.c, 'AUD', g.u.aud, '/training/skills');
  await expect(aud.page.getByTestId('sk-table')).toBeVisible();
  await expect(aud.page.getByTestId('sk-cell')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/training/skills', 'hr.skill.view');
  expect(errors).toEqual([]);
});

test('FR-77 P237 compliance: the figures the server\'s, a figure that shows its people, the filters, tab and period in the address kept on reload, India time, a reader, denied', async ({ browser, request }, info) => {
  const g = await trnSeed(request, `P237${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/training/compliance');
  const errors = watch(page);
  await viaMenu(page, '/training/compliance');
  const r = await api(request, g.c, 'HRMGR', g.u.hr, 'get', '/hr/training/compliance?limit=500');
  for (const k of ['required', 'compliant', 'dueSoon', 'overdue', 'notDone']) await expect(page.getByTestId(`cp-${k}`)).toHaveText(String(r.summary[k]));
  await expect(page.getByTestId('cp-row')).toHaveCount(r.rows.length);
  await expect(page.getByTestId('cp-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('compliance'), 'p237-after', { selector: TARGETS });
  // a figure shows the people behind it, and again everybody
  await page.getByTestId('cp-tile-notDone').click();
  await expect(page).toHaveURL(/status=NOT_DONE/);
  await expect(page.getByTestId('cp-tile-notDone')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('cp-row')).toHaveCount(r.summary.notDone);
  await expect(page.getByTestId('cp-status')).toHaveValue('NOT_DONE');
  await page.reload();
  await expect(page.getByTestId('cp-status')).toHaveValue('NOT_DONE');
  await expect(page.getByTestId('cp-row')).toHaveCount(r.summary.notDone);
  await page.getByTestId('cp-tile-notDone').click();
  await expect(page).not.toHaveURL(/status=/);
  await expect(page.getByTestId('cp-row')).toHaveCount(r.rows.length);
  await page.getByTestId('cp-course').selectOption(String(g.wah));
  await expect(page).toHaveURL(new RegExp(`course=${g.wah}`));
  // the cost tab and its period are in the address
  await page.getByTestId('cp-tab-cost').click();
  await expect(page).toHaveURL(/tab=cost/);
  await page.getByTestId('cc-from').fill(`${dayIST(0).slice(0, 4)}-01-01`);
  await expect(page).toHaveURL(/from=\d{4}-01-01/);
  await page.reload();
  await expect(page.getByTestId('cp-tab-cost')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('cc-from')).toHaveValue(`${dayIST(0).slice(0, 4)}-01-01`);
  await expect(page.getByTestId('cc-asof')).toHaveText(READ);
  const cost = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/training/costs?from=${dayIST(0).slice(0, 4)}-01-01&to=${dayIST(0)}`);
  await expect(page.getByTestId('cc-total')).toHaveText(`₹ ${Number(cost.total).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  // an auditor reads it; a site engineer may not open it
  const aud = await open(browser, info, g.c, 'AUD', g.u.aud, '/training/compliance');
  await expect(aud.page.getByTestId('cp-summary')).toBeVisible();
  await denied(browser, info, g.c, 'SE', g.u.se, '/training/compliance', 'hr.training.report');
  expect(errors).toEqual([]);
});

test('FR-78 P238 my training: sessions and certificates the server\'s, a refused code kept, the open form in the address, a summary before saving, India time, denied', async ({ browser, request }, info) => {
  const g = await trnSeed(request, `P238${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/training/mine');
  const errors = watch(page);
  await viaMenu(page, '/training/mine');
  const mine = await api(request, g.c, 'EMP', g.u.emp, 'get', '/hr/training/mine');
  await expect(page.getByTestId('mt-up-row')).toHaveCount(mine.upcoming.length);
  await expect(page.getByTestId('mt-cert-row')).toHaveCount(mine.certificates.length);
  await expect(page.getByTestId('mt-cert-row').first()).toHaveAttribute('data-state', mine.certificates[0].state);
  await expect(page.getByTestId('mt-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('my-training'), 'p238-after', { selector: TARGETS });
  // a code the server refuses: said, and kept with the address
  await page.goto('/training/mine?t=NOT-A-REAL-CODE');
  await expect(page.getByTestId('mt-token')).toHaveValue('NOT-A-REAL-CODE');
  await page.getByTestId('mt-signin-go').click();
  await expect(page.getByTestId('mt-error')).toBeVisible();
  await expect(page.getByTestId('mt-token')).toHaveValue('NOT-A-REAL-CODE');
  await expect(page).toHaveURL(/t=NOT-A-REAL-CODE/);
  // one's own certificate: the open form in the address, a summary before saving
  await page.goto('/training/mine');
  const writes = sent(page, /\/api\/v1\/hr\/training\/certs/);
  await page.getByTestId('mt-add-cert').click();
  await expect(page).toHaveURL(/add=1/);
  await page.reload();
  await expect(page.getByTestId('cert-form')).toBeVisible();
  await page.getByTestId('cf-issuer').fill('Fire brigade');
  await page.getByTestId('cf-save').click();
  const summary = page.getByTestId('cf-summary');
  await expect(summary).toContainText('Certificate: Choose the certificate.');
  await expect(summary).not.toContainText('Person');
  await expect(page.getByTestId('cf-issuer')).toHaveValue('Fire brigade');
  expect(writes).toEqual([]);
  await page.getByTestId('cf-type').selectOption('OPLIC');
  await page.getByTestId('cf-save').click();
  await expect(page.getByTestId('mt-note')).toContainText('was recorded');
  expect(writes.length).toBe(1);
  await expect(page.getByTestId('mt-cert-row')).toHaveCount(mine.certificates.length + 1);
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/training/mine', 'hr.training.own');
  expect(errors).toEqual([]);
});

test('FR-79 P239 training set-up: the lists the server\'s, the tab in the address, each form\'s own summary before saving with the values kept, saved and listed, denied', async ({ browser, request }, info) => {
  const g = await trnSeed(request, `P239${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/training/setup');
  const errors = watch(page);
  await viaMenu(page, '/training/setup');
  const courses = await api(request, g.c, 'HRMGR', g.u.hr, 'get', '/hr/training/courses');
  await expect(page.getByTestId('su-course-row')).toHaveCount(courses.length);
  await expect(page.getByTestId('su-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('training-setup'), 'p239-after', { selector: TARGETS });
  // a course with a bad code and no name: its own summary, nothing sent, the values kept
  const writes = sent(page, /\/api\/v1\/hr\/training\//);
  await page.getByTestId('su-c-code').fill('w');
  await page.getByTestId('su-c-pass').fill('140');
  await page.getByTestId('su-c-save').click();
  const summary = page.getByTestId('su-courses-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Code: Use 2 to 30 capital letters');
  await expect(summary).toContainText('Course: Give the course a name of at least 3 characters.');
  await expect(summary).toContainText('Pass mark (0-100): The pass mark is a whole number from 0 to 100.');
  await expect(page.getByTestId('su-c-code')).toHaveValue('W');
  expect(writes).toEqual([]);
  // the tab is in the address; the other forms do not carry this form's problems
  await page.getByTestId('su-tab-types').click();
  await expect(page).toHaveURL(/tab=types/);
  await page.reload();
  await expect(page.getByTestId('su-tab-types')).toHaveAttribute('aria-selected', 'true');
  const types = await api(request, g.c, 'HRMGR', g.u.hr, 'get', '/hr/training/cert-types');
  await expect(page.getByTestId('su-types').locator('li')).toHaveCount(types.length);
  await expect(page.getByTestId('su-types-summary')).toHaveCount(0);
  // a skill: saved once and listed
  await page.getByTestId('su-tab-skills').click();
  await expect(page).toHaveURL(/tab=skills/);
  const skills = await api(request, g.c, 'HRMGR', g.u.hr, 'get', '/hr/training/skill-defs');
  await page.getByTestId('su-s-code').fill('BBS');
  await page.getByTestId('su-s-name').fill('Bar bending');
  await page.getByTestId('su-s-trade').fill('Steel');
  await page.getByTestId('su-s-save').click();
  await expect(page.getByTestId('su-note')).toHaveText('Saved.');
  expect(writes.length).toBe(1);
  await expect(page.getByTestId('su-skills').locator('li')).toHaveCount(skills.length + 1);
  await expect(page.getByTestId('su-s-code')).toHaveValue('');
  await denied(browser, info, g.c, 'PM', g.u.pm, '/training/setup', 'hr.training.configure');
  expect(errors).toEqual([]);
});

test('FR-80 P240 my performance: the score and value the server\'s, the evidence open in the address, a dispute\'s reason checked and kept, Compute again works for the employee, India time, denied', async ({ browser, request }, info) => {
  const g = await trnSeed(request, `P240${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/performance');
  const errors = watch(page);
  await viaMenu(page, '/performance');
  const my = await api(request, g.c, 'EMP', g.u.emp, 'get', '/hr/performance/my');
  const kpi = my.kpis.find((k) => k.code === 'TASKS');
  expect(kpi.latest.value).toBe(50);
  await expect(page.getByTestId('mp-value')).toHaveText('50%');
  await expect(page.getByTestId('mp-score')).toHaveText(String(my.kpiScore));
  await expect(page.getByTestId('mp-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('my-performance'), 'p240-after', { selector: TARGETS });
  // the evidence: in the address, kept on reload
  await page.getByTestId('mp-evidence').click();
  await expect(page).toHaveURL(new RegExp(`kpi=${kpi.latest.id}`));
  await page.reload();
  await expect(page.getByTestId('mp-evidence-panel')).toBeVisible();
  const ev = await api(request, g.c, 'EMP', g.u.emp, 'get', `/hr/performance/values/${kpi.latest.id}`);
  await expect(page.getByTestId('ev-records').locator('tbody tr')).toHaveCount(ev.records.length);
  // a dispute: the reason checked before it is sent, and kept
  const writes = sent(page, /\/api\/v1\/hr\/performance\//);
  await page.getByTestId('ev-reason').fill('Late');
  await page.getByTestId('ev-raise').click();
  await expect(page.getByTestId('ev-error')).toContainText('at least 5 characters');
  await expect(page.getByTestId('ev-reason')).toHaveValue('Late');
  expect(writes).toEqual([]);
  await page.getByTestId('ev-reason').fill('Task B waited for the client drawing');
  await page.getByTestId('ev-raise').click();
  await expect(page.getByTestId('mp-note')).toContainText('disputed');
  await expect(page).not.toHaveURL(/kpi=/);
  expect(writes.length).toBe(1);
  // Compute again computes the employee's own KPIs (it was refused before)
  await page.getByTestId('mp-refresh').click();
  await expect(page.getByTestId('mp-note')).toHaveText('The KPIs were computed again.');
  expect(writes.length).toBe(2);
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/performance', 'hr.perf.own');
  expect(errors).toEqual([]);
});
