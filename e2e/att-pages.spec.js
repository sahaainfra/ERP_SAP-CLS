import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { H, api, company, everySize, open, people, sql, watch } from './cls-page-helpers.js';
import { ATT_LAT, ATT_LNG, attSeed } from './hr-seed.js';

// Development-header mode (port 3100; ff.hr.p0704, ff.hr.p0705 and ff.hr.p0706 are on in test). The CLS checks of P201 Policy Rules Editor, P202 Policy Assignment, P203 Punch In/Out, P204 Crew Punch,
// P205 Kiosk Mode, P206 Attendance Anomalies, P207 Today's Attendance, P208 Monthly Attendance Register, P209 Daily Attendance and P210 Regularisation Request: each figure and count the server's own, the
// state of each page in the address (kept on reload and on Back), every form's problems said before anything is sent and nothing sent twice, location allowed and declined, the accuracy read, an overnight
// shift, a punch kept offline and sent when the connection returns, the same punch sent twice made once, India time, the selfie and the review kept to reviewers, nobody approving their own request, the
// register's totals, a correction in a locked period raised as arrears, a reader, the role that may not, and three sizes. Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const day = (n = 0) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i; // India time, as the page says it
const geo = (m = 0, accuracy = 10) => ({ geolocation: { latitude: ATT_LAT + m / 111_000, longitude: ATT_LNG, accuracy }, permissions: ['geolocation'] });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
// the file inputs hidden behind their button-styled labels are not targets: the label is
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not(.sr-only), textarea:visible';
const viaMenu = async (page, path) => {
  await menu(page);
  await expect(page.locator(`nav a[href="${path}"]`).first()).toBeAttached();
};
/** The writes a page sends to an address, to prove a refused form sent nothing. */
const sent = (page, re, methods = ['POST', 'PUT', 'DELETE']) => {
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
/** Last month locked for every site, as payroll would have it (written straight in: the seed keeps a missing punch and an open request, which a real lock refuses). */
const lockMonth = (g) => {
  const [y, m] = g.month.split('-').map(Number);
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  sql("INSERT INTO att_period_locks (company_id, period_start, period_end, lock_site_id, status, locked_at, locked_by, summary_json, created_by, source_type) VALUES (?, ?, ?, NULL, 'LOCKED', ?, ?, '{}', 'e2e', 'e2e')", g.c, `${g.month}-01`, end, new Date().toISOString(), g.u.hr);
};
const pick = async (page, id, name) => { await page.locator(`#${id}`).click(); await page.getByRole('option', { name }).first().click(); };

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(240_000); });

test('FR-41 P201 policy editor: tab in the address, read time, overnight examples, a summary before sending, values kept offline, reader and denied', async ({ browser, request }, info) => {
  const g = await attSeed(request, `P201${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, `/hr/attendance/policies/policy?id=${g.policy}`);
  const errors = watch(page);
  await viaMenu(page, '/hr/attendance/policies');
  const root = page.getByTestId('policy-editor');
  await expect(page.getByTestId('pe-asof')).toHaveText(READ);
  await expect(page.getByTestId('pe-name')).toBeDisabled(); // an approved version is read-only
  await expect(page.getByTestId('pe-save')).toHaveCount(0);
  // the tab: in the address, kept on reload and on Back from another page
  await page.getByRole('tab', { name: 'Versions' }).click();
  await expect(page).toHaveURL(/tab=versions/);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Versions' })).toHaveAttribute('aria-selected', 'true');
  await page.goto('/hr/attendance/policies');
  await page.goBack();
  await expect(page.getByRole('tab', { name: 'Versions' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Rules and examples' }).click();
  await expect(page).not.toHaveURL(/tab=/);
  // an overnight shift: the examples are worked out by the server on it
  const night = await api(request, g.c, 'HRMGR', g.u.hr, 'post', '/hr/att/shifts', { code: 'NIGHT', name: 'Night', startTime: '21:00', endTime: '06:00', breakMinutes: 30, graceMinutes: 10, halfDayHours: 4, fullDayHours: 8 });
  await page.reload();
  await page.getByTestId('pe-ex-shift').selectOption(String(night.id));
  await expect(page.getByTestId('pe-ex-row')).toHaveCount(7);
  await expect(page.getByTestId('pe-ex-row').first()).toContainText('present');
  await expect(page.getByTestId('pe-ex-table')).toContainText('half day off');
  await everySize(page, root, 'p201-after');
  // the draft: what is wrong is said before anything is sent, each line moves to its field, and what was typed stays
  const d = await open(browser, info, g.c, 'HRMGR', g.u.hr, `/hr/attendance/policies/policy?id=${g.draft}`);
  const writes = sent(d.page, /\/hr\/att\/policies/);
  await d.page.getByTestId('pe-name').fill('');
  await d.page.getByTestId('pe-late-count').fill('99');
  await d.page.getByTestId('pe-send').click();
  const sum = d.page.getByTestId('pe-summary');
  await expect(sum).toBeFocused();
  await expect(sum.getByRole('link')).toHaveCount(2);
  await expect(sum).toContainText('from 0 to 31');
  await sum.getByRole('link').nth(1).click();
  await expect(d.page.locator('#pe-f-rules-late-countPerHalfDay')).toBeFocused();
  expect(writes).toEqual([]);
  await expect(d.page.getByTestId('pe-late-count')).toHaveValue('99');
  // no connection: the save fails on the page and keeps the form; once connected it saves
  await d.page.getByTestId('pe-name').fill('Winter site attendance');
  await d.page.getByTestId('pe-late-count').fill('4');
  await d.context.setOffline(true);
  await d.page.getByTestId('pe-save').click();
  await expect(d.page.getByTestId('pe-summary')).toBeVisible();
  await expect(d.page.getByTestId('pe-name')).toHaveValue('Winter site attendance');
  await d.context.setOffline(false);
  await d.page.getByTestId('pe-save').click();
  await expect(d.page.getByTestId('pe-note')).toHaveText('Saved.');
  const saved = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/att/policies/${g.draft}`);
  expect([saved.name, saved.rules.late.countPerHalfDay]).toEqual(['Winter site attendance', 4]);
  // deleting the draft asks first: answered no, nothing is sent
  const no = dialogs(d.page, false);
  await d.page.getByTestId('pe-delete').click();
  expect(no.seen[0]).toBe('Delete this draft?');
  no.off();
  expect(writes.filter((w) => w.startsWith('DELETE'))).toEqual([]);
  // a reader sees the rules read-only; a role without access is told which permission it lacks
  const r = await open(browser, info, g.c, 'PAY', g.u.pay, `/hr/attendance/policies/policy?id=${g.policy}`);
  await expect(r.page.getByTestId('pe-name')).toBeDisabled();
  await expect(r.page.getByTestId('pe-actions')).not.toContainText('New version');
  await denied(browser, info, g.c, 'EMP', g.u.emp, `/hr/attendance/policies/policy?id=${g.policy}`, 'att.policy.view');
  expect(errors).toEqual([]);
});

test('FR-42 P202 policy assignment: the count the server\'s, "show ended" and "who gets what" in the address, a summary before assigning, asks before ending, reader and denied', async ({ browser, request }, info) => {
  const g = await attSeed(request, `P202${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/hr/attendance/assignment');
  const errors = watch(page);
  await viaMenu(page, '/hr/attendance/assignment');
  const n = (await api(request, g.c, 'HRMGR', g.u.hr, 'get', '/hr/att/assignments')).length;
  await expect(page.getByTestId('pa-asof')).toContainText(`Assignments: ${n}`);
  await expect(page.getByTestId('pa-asof')).toContainText(READ);
  await expect(page.getByTestId('pa-level-COMPANY').getByTestId('pa-row')).toHaveCount(1);
  await everySize(page, page.getByTestId('policy-assignment'), 'p202-after');
  // "show ended" in the address
  await page.getByTestId('pa-ended').check();
  await expect(page).toHaveURL(/ended=1/);
  await page.reload();
  await expect(page.getByTestId('pa-ended')).toBeChecked();
  await page.getByTestId('pa-ended').uncheck();
  await expect(page).not.toHaveURL(/ended=/);
  // who gets what: the answer in the address, shown again at once on reload
  await pick(page, 'pa-res-emp', /Asha Kulkarni/);
  await page.getByTestId('pa-res-go').click();
  await expect(page.getByTestId('pa-res-policy')).toContainText('PO');
  await expect(page.getByTestId('pa-res-policy')).toContainText('Company default');
  await expect(page.getByTestId('pa-res-shift')).toContainText('GEN');
  await expect(page).toHaveURL(new RegExp(`emp=${g.people.asha}`));
  await page.reload();
  await expect(page.getByTestId('pa-res-policy')).toContainText('PO');
  // the form: what is missing is said before anything is sent
  const writes = sent(page, /\/hr\/att\/assignments/);
  await page.getByTestId('pa-scope').selectOption('SITE');
  await page.getByTestId('pa-off-on').uncheck();
  await page.getByTestId('pa-go').click();
  await expect(page.getByTestId('pa-summary').getByRole('link')).toHaveCount(2);
  await page.getByTestId('pa-summary').getByRole('link').first().click();
  await expect(page.locator('#pa-scope-id input, input#pa-scope-id').first()).toBeFocused();
  expect(writes).toEqual([]);
  // ending an assignment asks first; nothing is sent when the answer is no
  const asked = dialogs(page, false);
  await page.getByTestId('pa-end').first().click();
  expect(asked.seen[0]).toContain('End the assignment for');
  asked.off();
  expect(writes).toEqual([]);
  // the period start is checked on the page
  await page.getByTestId('pa-period-day').fill('31');
  await page.getByTestId('pa-period-save').click();
  await expect(page.getByTestId('pa-period-error')).toContainText('from 1 to 28');
  // assigning for real: the company gets a shift change from tomorrow
  await page.getByTestId('pa-scope').selectOption('COMPANY');
  await page.getByTestId('pa-shift').selectOption({ index: 1 });
  await page.getByTestId('pa-go').click();
  await expect(page.getByTestId('pa-note')).toHaveText('Assigned.');
  expect(writes).toHaveLength(1);
  // a reader; a role without access
  const r = await open(browser, info, g.c, 'AUD', g.u.aud, '/hr/attendance/assignment');
  await expect(r.page.getByTestId('pa-asof')).toBeVisible();
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/hr/attendance/assignment', 'att.assignment.view');
  expect(errors).toEqual([]);
});

test('FR-43 P203 punch: the last punches the server\'s, location allowed and declined, the accuracy read, the visit in the address, offline then sent once, the same punch twice made once', async ({ browser, request }, info) => {
  const g = await attSeed(request, `P203${run}`);
  const { page, context } = await open(browser, info, g.c, 'EMP', g.u.emp, '/att/punch', geo(0, 10));
  const errors = watch(page);
  const ctx = await api(request, g.c, 'EMP', g.u.emp, 'get', '/att/punches/context');
  await expect(page.getByTestId('pu-last').locator('li')).toHaveCount(ctx.last.length);
  await expect(page.getByTestId('pu-asof')).toHaveText(READ);
  await expect(page.getByTestId('pu-punch')).toHaveText(ctx.nextType === 'IN' ? 'Punch IN' : 'Punch OUT');
  await expect(page.getByTestId('pu-site')).toHaveValue(String(g.s1));
  await everySize(page, page.getByTestId('punch-page'), 'p203-after', { selector: TARGETS });
  // location allowed: inside the fence, with the accuracy read
  await page.getByTestId('pu-locate').click();
  await expect(page.getByTestId('pu-fence')).toContainText('Inside the fence');
  await expect(page.getByTestId('pu-fence')).toContainText('10');
  await context.setGeolocation({ latitude: ATT_LAT, longitude: ATT_LNG, accuracy: 35 });
  await page.getByTestId('pu-locate').click();
  await expect(page.getByTestId('pu-fence')).toContainText('35');
  // location declined: said on the page, the earlier reading dropped
  await context.clearPermissions();
  await page.getByTestId('pu-locate').click();
  await expect(page.getByTestId('pu-pos-error')).toBeVisible();
  await expect(page.getByTestId('pu-fence')).toContainText('not been read');
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation(geo(0, 10).geolocation);
  // a visit: in the address, its reason says how much more it needs
  await page.getByTestId('pu-visit').check();
  await expect(page).toHaveURL(/visit=1/);
  await page.reload();
  await expect(page.getByTestId('pu-visit')).toBeChecked();
  await expect(page.getByTestId('punch-page')).toContainText('Write 5 more characters');
  await page.getByTestId('pu-reason').fill('Gate');
  await expect(page.getByTestId('punch-page')).toContainText('Write 1 more characters');
  await expect(page.getByTestId('pu-punch')).toBeDisabled();
  await page.getByTestId('pu-visit').uncheck();
  await expect(page).not.toHaveURL(/visit=/);
  // no connection: the punch is kept on the phone and sent once the connection returns
  await context.setOffline(true);
  await page.getByTestId('pu-punch').click();
  await expect(page.getByTestId('pu-note')).toHaveAttribute('data-result', 'QUEUED');
  await expect(page.getByTestId('pu-net')).toContainText('1');
  await Promise.all([page.waitForResponse((r) => r.url().endsWith('/off/sync')), context.setOffline(false)]);
  // the list shows the last ten punches: the newest is the one sent, and the server now expects the next one
  await expect(page.getByTestId('pu-last').locator('li').first()).toContainText(ctx.nextType === 'IN' ? 'In' : 'Out');
  await expect(page.getByTestId('pu-punch')).toHaveText(ctx.nextType === 'IN' ? 'Punch OUT' : 'Punch IN');
  expect((await api(request, g.c, 'EMP', g.u.emp, 'get', '/att/punches/context')).nextType).not.toBe(ctx.nextType);
  // the same punch sent twice (one key) is one punch
  const key = `dup-${Date.now()}`;
  const body = { siteId: g.s1, punchType: 'OUT', deviceTime: new Date().toISOString(), lat: ATT_LAT, lng: ATT_LNG, accuracyM: 10, deviceId: 'phone-b' };
  const one = await (await request.post('/api/v1/att/punches', { headers: { ...H('EMP', g.c, g.u.emp2), 'idempotency-key': key }, data: body })).json();
  const two = await (await request.post('/api/v1/att/punches', { headers: { ...H('EMP', g.c, g.u.emp2), 'idempotency-key': key }, data: body })).json();
  expect(two.data.id).toBe(one.data.id);
  expect(errors).toEqual([]);
});

test('FR-44 P204 crew punch: the crew and In or Out in the address, the members the server\'s, what is still needed said, one group of punches, denied', async ({ browser, request }, info) => {
  const g = await attSeed(request, `P204${run}`);
  const { page } = await open(browser, info, g.c, 'WSUP', g.u.ws, `/att/crew-punch?crew=${g.crew}&type=OUT`, geo(0));
  const errors = watch(page);
  const crew = await api(request, g.c, 'WSUP', g.u.ws, 'get', `/hr/crews/${g.crew}`);
  const members = crew.members.filter((m) => m.current && m.personType === 'EMPLOYEE').length;
  await expect(page.getByTestId('cp-member')).toHaveCount(members);
  await expect(page.getByTestId('cp-type')).toHaveValue('OUT');
  await expect(page.getByTestId('cp-asof')).toContainText(`Members: ${members}`);
  await expect(page.getByTestId('cp-needs')).toContainText('Tick the members on site and take the group photo');
  await everySize(page, page.getByTestId('crew-punch'), 'p204-after', { selector: TARGETS });
  await page.getByTestId('cp-type').selectOption('IN');
  await expect(page).not.toHaveURL(/type=/);
  await page.reload();
  await expect(page.getByTestId('cp-member')).toHaveCount(members);
  await page.getByTestId('cp-all').check();
  await expect(page.getByTestId('cp-needs')).toHaveText('Take the group photo to send.');
  await page.getByTestId('cp-photo').setInputFiles({ name: 'crew.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByTestId('cp-needs')).toHaveCount(0);
  await expect(page.getByTestId('cp-send')).toHaveText(`Punch IN for ${members}`);
  const writes = sent(page, /\/att\/punches\/crew/);
  await page.getByTestId('cp-send').click();
  await expect(page.getByTestId('cp-result')).toContainText(`${members} of ${members} recorded`);
  expect(writes).toHaveLength(1);
  // a person who is not the crew's supervisor may not punch for it
  expect(await status(request, g.c, 'EMP', g.u.emp, 'post', '/att/punches/crew', { crewId: g.crew, punchType: 'IN', deviceTime: new Date().toISOString(), personIds: [g.workers[0]], groupUuid: crypto.randomUUID() })).toBe(403);
  expect(errors).toEqual([]);
});

test('FR-45 P205 kiosk: In or Out in the address, the answer counts down and clears, recent punches with their read time, an unknown card, denied', async ({ browser, request }, info) => {
  const g = await attSeed(request, `P205${run}`);
  const { page } = await open(browser, info, g.c, 'SE', g.u.se, '/att/kiosk?type=OUT');
  const errors = watch(page);
  await expect(page.getByTestId('ki-out')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('ki-in').click();
  await expect(page).not.toHaveURL(/type=/);
  await pick(page, 'ki-site', /Ring Road North/);
  await expect(page.getByTestId('ki-recent').locator('li')).toHaveCount((await api(request, g.c, 'SE', g.u.se, 'get', `/att/punches/today?siteId=${g.s1}`)).slice(0, 8).length);
  await expect(page.getByTestId('ki-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('kiosk'), 'p205-after', { selector: TARGETS });
  await page.getByTestId('ki-badge').fill(g.code('K0'));
  await page.getByTestId('ki-photo').setInputFiles({ name: 'face.png', mimeType: 'image/png', buffer: PNG });
  await page.getByTestId('ki-go').click();
  await expect(page.getByTestId('ki-answer')).toContainText('Welcome');
  await expect(page.getByTestId('ki-left')).toContainText('clears in');
  await expect(page.getByTestId('ki-badge')).toBeVisible({ timeout: 9000 });
  await expect(page.getByTestId('ki-badge')).toHaveValue('');
  await page.getByTestId('ki-badge').fill('NOBODY');
  await page.getByTestId('ki-go').click();
  await expect(page.getByTestId('ki-error')).toContainText('not known');
  expect(await status(request, g.c, 'EMP', g.u.emp, 'post', '/att/punches/kiosk', { siteId: g.s1, badge: g.code('K1'), punchType: 'IN', deviceTime: new Date().toISOString() })).toBe(403);
  expect(errors).toEqual([]);
});

test('FR-46 P206 anomalies: the worklist the server\'s, filters in the address, the note asked at the note, asks before a bulk decision, reviewers only, nobody reviews their own', async ({ browser, request }, info) => {
  const g = await attSeed(request, `P206${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/att/anomalies');
  const errors = watch(page);
  await viaMenu(page, '/att/anomalies');
  const open0 = await api(request, g.c, 'HRMGR', g.u.hr, 'get', '/att/anomalies?status=OPEN&limit=200');
  expect(open0.length).toBeGreaterThan(0);
  await expect(page.getByTestId('an-row')).toHaveCount(open0.length);
  await expect(page.getByTestId('an-asof')).toContainText(`Shown: ${open0.length}`);
  await expect(page.locator('[data-testid="an-row"][data-type="OUTSIDE_FENCE"]')).toHaveCount(1);
  await everySize(page, page.getByTestId('anomalies'), 'p206-after');
  // the filters in the address, kept on reload and on Back
  await page.getByTestId('an-status').selectOption('ALL');
  await page.getByTestId('an-type').selectOption('MOCK_LOCATION');
  await expect(page).toHaveURL(/status=ALL/);
  await expect(page).toHaveURL(/type=MOCK_LOCATION/);
  await page.reload();
  await expect(page.getByTestId('an-type')).toHaveValue('MOCK_LOCATION');
  await expect(page.getByTestId('an-row')).toHaveCount(0);
  await page.goto('/att/today');
  await page.goBack();
  await expect(page.getByTestId('an-status')).toHaveValue('ALL');
  await page.getByTestId('an-status').selectOption('OPEN');
  await page.getByTestId('an-type').selectOption('');
  await expect(page).not.toHaveURL(/status=|type=/);
  // a decision without a note: said at the note, which takes the focus; nothing is sent
  const writes = sent(page, /\/att\/anomalies/);
  await page.getByTestId('an-accept').first().click();
  await expect(page.getByTestId('an-error')).toContainText('note first');
  await expect(page.locator('#an-f-note')).toBeFocused();
  // the rows ticked: asked first
  await page.getByTestId('an-note').fill('The fence is drawn too tight at the gate');
  await page.getByTestId('an-pick').first().check();
  const asked = dialogs(page, false);
  await page.getByTestId('an-bulk-accept').click();
  expect(asked.seen[0]).toContain('Accept the 1 rows ticked');
  asked.off();
  expect(writes).toEqual([]);
  await page.getByTestId('an-accept').first().click();
  await expect(page.getByTestId('an-done')).toContainText(/Accepted|HR manager/);
  expect(writes).toHaveLength(1);
  // a reader sees the worklist without the note or the buttons; the person whose punch it was may not see it
  const r = await open(browser, info, g.c, 'AUD', g.u.aud, '/att/anomalies?status=ALL');
  await expect(r.page.getByTestId('an-row')).toHaveCount((await api(request, g.c, 'AUD', g.u.aud, 'get', '/att/anomalies?status=ALL&limit=200')).length);
  await expect(r.page.getByTestId('an-accept')).toHaveCount(0);
  await expect(r.page.getByTestId('an-note')).toHaveCount(0);
  expect(await status(request, g.c, 'EMP', g.u.emp2, 'get', '/att/anomalies')).toBe(403);
  await denied(browser, info, g.c, 'EMP', g.u.emp2, '/att/anomalies', 'att.anomaly.view');
  expect(errors).toEqual([]);
});

test('FR-47 P207 today\'s attendance: the totals the server\'s, the day and the punches opened in the address, settings checked before sending, denied', async ({ browser, request }, info) => {
  const g = await attSeed(request, `P207${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/att/today');
  const errors = watch(page);
  await viaMenu(page, '/att/today');
  const rep = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/att/report/today?date=${day(0)}`);
  await expect(page.getByTestId('td-present')).toHaveText(String(rep.totals.present));
  await expect(page.getByTestId('td-row')).toHaveCount(rep.rows.length);
  await expect(page.getByTestId('td-asof')).toContainText(`Sites: ${rep.rows.length}`);
  await expect(page.getByTestId('td-export')).toHaveAttribute('href', new RegExp(`date=${day(0)}`));
  await everySize(page, page.getByTestId('today'), 'p207-after');
  // the punches behind a count: in the address, open again on reload, closed with the address
  await page.getByTestId('td-open-present').click();
  await expect(page).toHaveURL(new RegExp(`open=${g.s1}\\.present`));
  await expect(page.getByTestId('td-drill-row')).toHaveCount(rep.rows[0].present);
  await page.reload();
  await expect(page.getByTestId('td-drill')).toBeVisible();
  await page.getByTestId('td-drill-close').click();
  await expect(page).not.toHaveURL(/open=/);
  // another day in the address
  await page.getByTestId('td-date').fill(day(-1));
  await expect(page).toHaveURL(new RegExp(`date=${day(-1)}`));
  await page.reload();
  await expect(page.getByTestId('td-date')).toHaveValue(day(-1));
  await page.getByTestId('td-date').fill(day(0));
  await expect(page).not.toHaveURL(/date=/);
  // the settings of a site: checked before sending, saved once
  const writes = sent(page, /\/att\/site-settings/);
  await page.getByTestId('st-site').selectOption(String(g.s1));
  await page.getByTestId('st-flag').fill('50');
  await page.getByTestId('st-reject').fill('20');
  await page.getByTestId('st-save').click();
  await expect(page.getByTestId('st-error')).toBeVisible();
  await expect(page.getByTestId('td-settings')).toContainText('cannot be finer');
  expect(writes).toEqual([]);
  await page.getByTestId('st-reject').fill('150');
  await page.getByTestId('st-save').click();
  await expect(page.getByTestId('st-note')).toHaveText('Saved.');
  expect(writes).toHaveLength(1);
  expect((await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/att/site-settings/${g.s1}`)).rejectAccuracy).toBe(150);
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/att/today', 'att.punch.view');
  expect(errors).toEqual([]);
});

test('FR-48 P208 register: the rows and totals the server\'s, the period, site and day in the address, asks before working out again, the export, a locked period, denied', async ({ browser, request }, info) => {
  const g = await attSeed(request, `P208${run}`);
  const path = `/att/register?period=${g.days[0]}`;
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, path);
  const errors = watch(page);
  await viaMenu(page, '/att/register');
  const reg = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/att/register?period=${g.days[0]}`);
  await expect(page.getByTestId('rgs-row')).toHaveCount(reg.rows.length);
  await expect(page.getByTestId('rgs-paid')).toHaveText(String(reg.totals.paidDays));
  await expect(page.getByTestId('rgs-asof')).toContainText(`People: ${reg.rows.length}`);
  // the register's totals add up from its rows
  expect(reg.rows.reduce((s, r) => s + r.totals.paidDays, 0)).toBeCloseTo(reg.totals.paidDays, 2);
  await everySize(page, page.getByTestId('register'), 'p208-after');
  // the day opened: in the address, open again on reload, closed with the address
  await page.locator('[data-testid="rgs-cell"][data-code="M"]').first().click();
  await expect(page).toHaveURL(new RegExp(`day=${g.people.asha}\\.${g.days[2]}`));
  await page.reload();
  await expect(page.getByTestId('rgs-day')).toContainText('Missing punch');
  await page.getByTestId('rgs-day-close').click();
  await expect(page).not.toHaveURL(/day=/);
  await page.goto('/att/daily');
  await page.goBack();
  await expect(page.getByTestId('rgs-period')).toHaveValue(g.days[0]);
  await expect(page.getByTestId('rgs-row')).toHaveCount(reg.rows.length);
  // a site: in the address; working out again asks first and is sent once
  await pick(page, 'rgs-site', /Ring Road North/);
  await expect(page).toHaveURL(new RegExp(`site=${g.s1}`));
  const writes = sent(page, /\/att\/recompute/);
  const no = dialogs(page, false);
  await page.getByTestId('rgs-recompute').click();
  expect(no.seen[0]).toContain('Work out');
  no.off();
  expect(writes).toEqual([]);
  const yes = dialogs(page, true);
  await page.getByTestId('rgs-recompute').click();
  await expect(page.getByTestId('rgs-note')).toContainText('Worked out again');
  yes.off();
  expect(writes).toHaveLength(1);
  // the export of the period
  const exp = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/att/register/export?format=csv&filter[periodStart]=${reg.period.start}`, undefined, false);
  expect(exp.status()).toBe(200);
  // a locked period says so
  lockMonth(g);
  await page.reload();
  await expect(page.getByTestId('rgs-locked')).toBeVisible();
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/att/register', 'att.register.view');
  expect(errors).toEqual([]);
});

test('FR-49 P209 daily attendance: the count the server\'s, the search in the address kept on reload and Back, nothing matched, a reader, denied, a company with nothing yet', async ({ browser, request }, info) => {
  const g = await attSeed(request, `P209${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/att/daily');
  const errors = watch(page);
  await viaMenu(page, '/att/daily');
  const rows = page.locator('[data-testid="daily"] tbody tr[data-testid^="row-"]');
  const meta = async (roles, user, qs = '') => (await (await api(request, g.c, roles, user, 'get', `/att/daily?page=1&pageSize=25${qs}`, undefined, false)).json()).meta.total;
  const all = await meta('HRMGR', g.u.hr);
  expect(all).toBeGreaterThan(0);
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows).toHaveCount(Math.min(all, 25));
  if (await page.getByTestId('daily').getByRole('button', { name: 'Export' }).count()) {
    const exp = await api(request, g.c, 'HRMGR', g.u.hr, 'get', '/att/daily/export?format=csv', undefined, false);
    expect(Number(exp.headers()['x-export-rows'])).toBe(all);
  }
  await everySize(page, page.getByTestId('daily'), 'p209-after');
  const search = page.getByRole('searchbox', { name: /Search Daily Attendance/ });
  await search.fill('Asha');
  await expect(page).toHaveURL(/q=Asha/);
  const one = await meta('HRMGR', g.u.hr, '&q=Asha');
  await expect(rows).toHaveCount(Math.min(one, 25));
  await page.reload();
  await expect(search).toHaveValue('Asha');
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/att\/register\?period=/);
  await page.goBack();
  await expect(page).toHaveURL(/q=Asha/);
  await expect(rows).toHaveCount(Math.min(one, 25));
  await search.fill('zzqx-none');
  await expect(rows).toHaveCount(0);
  await expect(page.getByTestId('daily')).toContainText('No results for these filters');
  const r = await open(browser, info, g.c, 'SE', g.u.se, '/att/daily');
  await expect(r.page.getByTestId('list-count')).toHaveText(` (${await meta('SE', g.u.se)})`);
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/att/daily', 'att.register.view');
  const e = await company(request, `P209E${run}`);
  people(e, [[`p209e${run}-hr`, ['HRMGR'], 'Hema HR']]);
  const x = await open(browser, info, e, 'HRMGR', `p209e${run}-hr`, '/att/daily');
  await expect(x.page.getByTestId('daily')).toContainText('No attendance yet');
  expect(errors).toEqual([]);
});

test('FR-50 P210 regularisation: the requests the server\'s, a summary before sending with the values kept, withdrawal on the page, a locked day raised as arrears, no approving one\'s own', async ({ browser, request }, info) => {
  const g = await attSeed(request, `P210${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/att/regularisation');
  const errors = watch(page);
  const mine = await api(request, g.c, 'EMP', g.u.emp, 'get', '/hr/regularisations?pageSize=25');
  await expect(page.getByTestId('rq-row')).toHaveCount(mine.length);
  await expect(page.getByTestId('rq-asof')).toHaveText(READ);
  await expect(page.getByTestId('rq-me')).toHaveValue(/Asha/);
  await everySize(page, page.getByTestId('regularisation'), 'p210-after');
  // what is wrong is said before anything is sent, and what was typed stays
  const writes = sent(page, /\/hr\/regularisations/);
  await page.getByTestId('rq-date').fill(day(1));
  await page.getByTestId('rq-send').click();
  const sum = page.getByTestId('rq-summary');
  await expect(sum).toBeFocused();
  await expect(sum.getByRole('link')).toHaveCount(3);
  await expect(sum).toContainText('later than today');
  await page.getByTestId('rq-date').fill(g.days[1]);
  await page.getByTestId('rq-in').fill(`${g.days[1]}T10:00`);
  await page.getByTestId('rq-out').fill(`${g.days[1]}T09:00`);
  await page.getByTestId('rq-reason').fill('The card reader was down at the gate');
  await page.getByTestId('rq-send').click();
  await expect(sum.getByRole('link')).toHaveCount(1);
  await expect(sum).toContainText('after the in time');
  await sum.getByRole('link').click();
  await expect(page.locator('#rq-f-out')).toBeFocused();
  expect(writes).toEqual([]);
  await expect(page.getByTestId('rq-reason')).toHaveValue('The card reader was down at the gate');
  await page.getByTestId('rq-out').fill(`${g.days[1]}T18:00`);
  await page.getByTestId('rq-send').click();
  await expect(page.getByTestId('rq-note')).toContainText('was sent for approval');
  await expect(page.getByTestId('rq-row')).toHaveCount(mine.length + 1);
  expect(writes).toHaveLength(1);
  // withdrawing asks for the reason on the page
  await page.getByTestId('rq-withdraw').first().click();
  await page.getByTestId('rq-withdraw-reason').fill('no');
  await page.getByTestId('rq-withdraw-go').click();
  await expect(page.getByTestId('rq-withdraw-form')).toContainText('at least 5 characters');
  expect(writes).toHaveLength(1);
  await page.getByTestId('rq-withdraw-reason').fill('Raised twice by mistake');
  await page.getByTestId('rq-withdraw-go').click();
  await expect(page.getByTestId('rq-note')).toContainText('was withdrawn');
  // a day in a locked period: refused until it is raised as arrears
  lockMonth(g);
  await page.getByTestId('rq-date').fill(g.days[3]);
  await page.getByTestId('rq-in').fill(`${g.days[3]}T09:00`);
  await page.getByTestId('rq-out').fill('');
  await page.getByTestId('rq-reason').fill('The card reader was down at the gate');
  await page.getByTestId('rq-send').click();
  await expect(page.getByTestId('rq-summary')).toContainText('locked');
  await expect(page.getByTestId('rq-reason')).toHaveValue('The card reader was down at the gate');
  await page.getByTestId('rq-arrears').check();
  await page.getByTestId('rq-send').click();
  await expect(page.getByTestId('rq-note')).toContainText('was sent for approval');
  await expect(page.getByTestId('rq-row').first()).toContainText(/arrears/i);
  // nobody approves their own request; a reader may not raise one
  expect(await status(request, g.c, 'EMP', g.u.emp, 'get', '/att/approvals')).toBe(403);
  expect(await status(request, g.c, 'AUD', g.u.aud, 'post', '/hr/regularisations', { employeeId: g.people.asha, workDate: g.days[4], requestedIn: `${g.days[4]}T09:00`, reason: 'An auditor may not raise this' })).toBe(403);
  expect(errors).toEqual([]);
});
