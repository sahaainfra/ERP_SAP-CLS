import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, company, everySize, fakeMedia, open, people, watch } from './cls-page-helpers.js';

// Development-header mode (port 3100). P122 Messages, P123 Call, P124 Messaging Settings, P125 Safety Number Verification, P126 Secure Messaging Policy and P127 Open-Source Licence Register (parts 05.01 to 05.03): totals and unread counts, the address,
// state-specific call screens, settings validation, export recovery and duplicate sends, safety-number comparison, and access for two members and a non-member. Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const flagOff = (request, c, flag, why) => api(request, c, 'SYSADM', 'cls-admin', 'patch', `/core/feature-flags/${flag}`, { scope: { level: 'company', companyId: c }, enabled: false, reason: why });

test('FR-02 FR-04 P122 Messages totals, unread counts, view in the address and membership', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(150_000);
  const c = await company(request, 'P122');
  const [pd, pm, se] = ['p122-pd', 'p122-pm', 'p122-se'];
  people(c, [[pd, ['PD'], 'Pooja Director'], [pm, ['PM'], 'Meera Manager'], [se, ['SE'], 'Suresh Engineer'], ['p122-out', ['EMP'], 'Ojas Outsider']]);
  const one = await api(request, c, 'PD', pd, 'post', '/msg/conversations', { type: 'DIRECT', members: [pm] });
  const two = await api(request, c, 'PD', pd, 'post', '/msg/conversations', { type: 'DIRECT', members: [se] });
  await api(request, c, 'PD', pd, 'post', `/msg/conversations/${two.id}/messages`, { body: 'Shuttering plan for block B' });
  for (const body of ['Cube test result for the raft is ready', 'Slump readings attached tomorrow']) await api(request, c, 'PM', pm, 'post', `/msg/conversations/${one.id}/messages`, { body });
  const list = async (user, roles, view = 'all') => api(request, c, roles, user, 'get', `/msg/conversations?view=${view}`);
  const before = await list(pd, 'PD');
  expect([before.counts.all, before.counts.unread]).toEqual([2, 1]);

  const { page } = await open(browser, info, c, 'PD', pd, '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/collab/messages"]').first().click();
  const app = page.getByTestId('messages');
  await expect(app.getByRole('heading', { name: 'Messages', level: 1 })).toBeVisible();
  await expect(page.getByTestId('msg-totals')).toHaveText('2 conversations you are in, 1 with unread messages.');
  await expect(page.getByTestId(`unread-${one.id}`)).toHaveText('2');
  await expect(page.getByTestId(`unread-${one.id}`)).toHaveAttribute('aria-label', '2 unread');
  await everySize(page, app, 'p122-after', { selector: '.msg-pane-list button:visible, .msg-pane-list input:visible, .ph button:visible' });

  // the view is part of the address: a reload keeps Unread, and only the unread conversation is listed
  await app.getByRole('button', { name: /^Unread/ }).click();
  await expect(page).toHaveURL(/\/collab\/messages\?view=unread$/);
  await page.reload();
  await expect(app.getByRole('button', { name: /^Unread/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId(`conv-${two.id}`)).toHaveCount(0);
  await page.getByTestId(`conv-${one.id}`).click();
  await expect(page).toHaveURL(new RegExp(`c=${one.id}&view=unread$`));
  await expect(page.getByTestId('msg').filter({ hasText: 'Slump readings attached tomorrow' })).toBeVisible();
  // reading it clears the count, on the server as on the screen
  await expect.poll(async () => (await list(pd, 'PD')).counts.unread).toBe(0);
  await expect(page.getByTestId('msg-totals')).toHaveText('2 conversations you are in, 0 with unread messages.');
  await page.goBack();
  await expect(page).toHaveURL(/\/collab\/messages\?view=unread$/);
  expect(errors).toEqual([]);

  // the other member sees the same conversation with nothing unread of their own; a non-member sees nothing and cannot open it by its address
  const m = await open(browser, info, c, 'PM', pm, '/collab/messages');
  await expect(m.page.getByTestId('msg-totals')).toHaveText('1 conversations you are in, 0 with unread messages.');
  const out = await open(browser, info, c, 'EMP', 'p122-out', `/collab/messages?c=${one.id}`);
  await expect(out.page.getByTestId('msg-totals')).toHaveText('0 conversations you are in, 0 with unread messages.');
  await expect(out.page.getByText('Cube test result for the raft is ready')).toHaveCount(0);
  expect((await api(request, c, 'EMP', 'p122-out', 'get', `/msg/conversations/${one.id}/messages`, undefined, false)).status()).toBeGreaterThanOrEqual(403);

  await flagOff(request, c, 'ff.msg.p0501', 'Verify Messages access');
  await page.goto('/collab/messages');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/collab/messages"]')).toHaveCount(0);
});

test('FR-08 P123 Call screens for a member, the other member, a non-member and an ended call', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(150_000);
  const c = await company(request, 'P123');
  const [pd, pm] = ['p123-pd', 'p123-pm'];
  people(c, [[pd, ['PD'], 'Pooja Director'], [pm, ['PM'], 'Meera Manager'], ['p123-out', ['EMP'], 'Ojas Outsider']]);
  const conv = await api(request, c, 'PD', pd, 'post', '/msg/conversations', { type: 'DIRECT', members: [pm] });

  // with no call chosen the page still has its heading and a way back
  const none = await open(browser, info, c, 'PD', pd, '/collab/call');
  await expect(none.page.getByRole('heading', { name: 'Call', level: 1 })).toBeVisible();
  await expect(none.page.getByTestId('call-none')).toContainText('No call');

  const call = (await api(request, c, 'PD', pd, 'post', `/msg/conversations/${conv.id}/calls`, { type: 'AUDIO' })).call;
  const a = await open(browser, info, c, 'PD', pd);
  const errors = watch(a.page);
  await fakeMedia(a.page);
  await a.page.goto(`/collab/call?call=${call.id}`);
  const screen = a.page.getByTestId('call-screen');
  await expect(screen.getByRole('heading', { name: 'Voice call', level: 1 })).toBeVisible();
  await expect(a.page.getByTestId('call-waiting')).toBeVisible();
  await expect(a.page.getByTestId('call-timer')).toContainText('this call is not recorded');
  await everySize(a.page, screen, 'p123-after', { selector: 'button:visible' });

  // the other member joins: each sees the other's tile
  const b = await open(browser, info, c, 'PM', pm);
  await fakeMedia(b.page);
  await b.page.goto(`/collab/call?call=${call.id}`);
  await expect(b.page.getByTestId('call-remote')).toHaveCount(1, { timeout: 15_000 });
  await expect(a.page.getByTestId('call-remote')).toHaveCount(1, { timeout: 15_000 });
  await expect(a.page.getByTestId('call-remote')).toContainText('Meera Manager');
  // mute is a pressed toggle
  await a.page.getByTestId('call-mute').click();
  await expect(a.page.getByTestId('call-mute')).toHaveAttribute('aria-pressed', 'true');
  // no connection: the page says so
  await b.context.setOffline(true);
  await expect(b.page.getByTestId('call-offline')).toBeVisible();
  await b.context.setOffline(false);
  await expect(b.page.getByTestId('call-offline')).toHaveCount(0);

  // a non-member is told the call is not theirs, with no retry
  const out = await open(browser, info, c, 'EMP', 'p123-out', `/collab/call?call=${call.id}`);
  await expect(out.page.getByTestId('call-error')).toHaveAttribute('data-reason', 'outside');
  await expect(out.page.getByText('You are not part of this call')).toBeVisible();
  await expect(out.page.getByRole('button', { name: /Try again/ })).toHaveCount(0);

  // hanging up ends the call; its link then says it is over instead of offering a retry
  await a.page.getByTestId('call-hangup').click();
  await expect(a.page).toHaveURL(new RegExp(`/collab/messages\\?c=${conv.id}$`));
  await expect(b.page.getByTestId('call-over')).toBeVisible({ timeout: 15_000 });
  expect((await api(request, c, 'PD', pd, 'get', `/msg/calls/${call.id}`)).status).toBe('ENDED');
  await a.page.goto(`/collab/call?call=${call.id}`);
  await expect(a.page.getByTestId('call-error')).toHaveAttribute('data-reason', 'ended');
  await expect(a.page.getByText('This call is over.')).toBeVisible();
  await a.page.getByRole('button', { name: 'Open Messages' }).click();
  await expect(a.page).toHaveURL(new RegExp(`/collab/messages\\?c=${conv.id}$`));
  expect(errors).toEqual([]);

  await flagOff(request, c, 'ff.msg.p0502', 'Verify Call access');
  await a.page.goto('/collab/call');
  await expect(a.page.getByTestId('flag-off')).toBeVisible();
});

test('AC-04 FR-09 P124 Messaging Settings validation, kept values, duplicate send, export recovery, holds and access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(150_000);
  const c = await company(request, 'P124');
  people(c, [['p124-pd', ['PD'], 'Pooja Director'], ['p124-pm', ['PM'], 'Meera Manager']]);
  const conv = await api(request, c, 'PD', 'p124-pd', 'post', '/msg/conversations', { type: 'DIRECT', members: ['p124-pm'] });
  const { page } = await open(browser, info, c, 'SYSADM', 'p124-sys', '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/admin/messaging"]').first().click();
  const root = page.getByTestId('messaging-settings');
  await expect(root.getByRole('heading', { name: 'Messaging Settings', level: 1 })).toBeVisible();
  await everySize(page, root, 'p124-after');

  // wrong values: nothing is sent, the summary lists each field and the values stay
  let sent = 0;
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/msg/config/changes')) sent += 1; });
  await page.getByTestId('ms-editWindowMinutes').fill('5000');
  await page.getByTestId('ms-submit').click();
  const summary = root.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary.getByRole('link')).toHaveText(['Edit window (minutes): Edit window (minutes): a whole number from 0 to 1440', 'Reason: Give the reason (at least 5 characters)']);
  await summary.getByRole('link', { name: /^Reason/ }).click();
  await expect(page.getByTestId('ms-reason')).toBeFocused();
  await expect(page.getByTestId('ms-editWindowMinutes')).toHaveValue('5000');
  expect(sent).toBe(0);

  // the answer to a valid change is lost: pressing again finds the one change waiting, and the values stay on screen
  await page.getByTestId('ms-editWindowMinutes').fill('30');
  await page.getByTestId('ms-reason').fill('Longer edit window agreed with the director');
  await page.route('**/api/v1/msg/config/changes', async (route) => { expect((await route.fetch()).status()).toBeLessThan(300); await route.abort(); }, { times: 1 });
  await page.getByTestId('ms-submit').click();
  await expect(summary).toContainText('could not be sent');
  await expect(page.getByTestId('ms-reason')).toHaveValue('Longer edit window agreed with the director');
  await page.getByTestId('ms-submit').click();
  await expect(page.getByTestId('ms-pending')).toBeVisible();
  await expect(summary).toContainText('already waiting for approval');
  const history = (await api(request, c, 'SYSADM', 'p124-sys', 'get', '/msg/config')).history;
  expect(history.filter((h) => h.status === 'PENDING')).toHaveLength(1);
  expect(sent).toBe(2);

  // the export: a failed download says so; the retry saves the server's file
  await page.route('**/api/v1/msg/config/export', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { message: 'The export is not available right now.' } }) }), { times: 1 });
  await page.getByTestId('ms-export').click();
  await expect(page.getByTestId('ms-export-error')).toHaveText('The export is not available right now.');
  await expect(page.getByTestId('ms-export')).toHaveText('Try the export again');
  const download = page.waitForEvent('download');
  await page.getByTestId('ms-export').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('messaging-settings.json');
  const exported = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(Object.keys(exported).sort()).toEqual(['config', 'exportedAt']);
  expect(JSON.stringify(exported)).not.toContain('"turnSecret":"s'); // secrets are never exported in clear
  await expect(page.getByTestId('ms-export-error')).toHaveCount(0);
  expect(errors).toEqual([]);

  // a second member who may only read (ITADM): no send, export available; the auditor places a legal hold; an unrelated person (EMP) is refused and has no menu entry
  const it = await open(browser, info, c, 'ITADM', 'p124-it', '/admin/messaging');
  await expect(it.page.getByTestId('ms-readonly')).toBeVisible();
  await expect(it.page.getByTestId('ms-submit')).toHaveCount(0);
  await expect(it.page.getByTestId('ms-export')).toBeEnabled();
  const aud = await open(browser, info, c, 'AUD', 'p124-aud', '/admin/messaging');
  await aud.page.getByTestId('hold-conv').fill('abc');
  await aud.page.getByTestId('hold-reason').fill('Contract dispute with the vendor');
  await aud.page.getByTestId('hold-place').click();
  await expect(aud.page.getByTestId('holds').getByRole('alert')).toContainText('digits only');
  await aud.page.getByTestId('hold-conv').fill(String(conv.id));
  await aud.page.getByTestId('hold-place').click();
  await expect(aud.page.getByTestId('hold-row')).toHaveCount(1);
  await expect(aud.page.getByTestId('hold-row')).toContainText('Under hold');
  const emp = await open(browser, info, c, 'EMP', 'p124-emp', '/admin/messaging');
  await expect(emp.page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(emp.page)).locator('a[href="/admin/messaging"]')).toHaveCount(0);

  await flagOff(request, c, 'ff.msg.p0502', 'Verify Messaging Settings access');
  await page.goto('/admin/messaging');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/admin/messaging"]')).toHaveCount(0);
});

// the licence review and the secure-messaging policy are approved before anyone sets up a device (part 05.03, as in e2e/secure-messaging.spec.js)
const act = async (request, c, roles, user, instanceId) => {
  const rows = await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned');
  const task = rows.rows.find((x) => x.instance.id === instanceId);
  expect(task, `${user} has the task`).toBeTruthy();
  await api(request, c, roles, user, 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'checked and fine' });
};
const POLICY = { enabled: true, creatorRoles: ['PD', 'PM', 'DIR'], maxGroupMembers: 10, maxDevicesPerUser: 5, allowAttachments: true, maxAttachmentMb: 10, defaultDisappearSeconds: 0, allowedDisappearSeconds: [0, 3600, 86400], metadataRetentionDays: 90, undeliveredRetentionDays: 14, screenshotWarning: true, effectiveFrom: new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10), reason: 'Sensitive tender talks' };

test('FR-04 P125 Safety Number comparison, verification recovery, self and non-member', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const c = await company(request, 'P125');
  const [pd, pm] = ['p125-pd', 'p125-pm'];
  people(c, [['p125-sys', ['SYSADM'], 'Sam Admin'], ['p125-it', ['ITADM'], 'Ira IT'], ['p125-dir', ['DIR'], 'Dina Director'], [pd, ['PD'], 'Pooja Director'], [pm, ['PM'], 'Meera Manager'], ['p125-out', ['EMP'], 'Ojas Outsider']]);
  const rev = await api(request, c, 'SYSADM', 'p125-sys', 'post', '/sec/licences/reviews', { comment: 'Review of the end-to-end library and the open-source components' });
  await act(request, c, 'ITADM', 'p125-it', rev.workflow.id);
  await act(request, c, 'DIR', 'p125-dir', rev.workflow.id);
  const pol = await api(request, c, 'SYSADM', 'p125-sys', 'post', '/sec/policy/changes', POLICY);
  await act(request, c, 'ITADM', 'p125-it', pol.workflow.id);
  const conv = await api(request, c, 'PD', pd, 'post', '/msg/conversations', { type: 'DIRECT', members: [pm] });

  // each member sets up a device on the page
  const b = await open(browser, info, c, 'PM', pm, '/collab/safety-number');
  await b.page.getByTestId('device-setup').click();
  await expect(b.page.getByTestId('device-row')).toHaveCount(1);
  const { page, context } = await open(browser, info, c, 'PD', pd, '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/collab/safety-number"]').first().click();
  const root = page.getByTestId('safety-page');
  await expect(root.getByRole('heading', { name: 'Safety Number Verification', level: 1 })).toBeVisible();
  await page.getByTestId('device-setup').click();
  await expect(page.getByTestId('device-row')).toContainText('this browser');

  // both see the same 60 digits; a wrong number says so, the right one matches
  await page.goto(`/collab/safety-number?u=${pm}`);
  await expect(page.getByTestId('safety-digits')).toBeVisible();
  const digits = (await page.getByTestId('safety-digits').innerText()).replace(/\D/g, '');
  expect(digits).toHaveLength(60);
  await b.page.goto(`/collab/safety-number?u=${pd}`);
  expect((await b.page.getByTestId('safety-digits').innerText()).replace(/\D/g, '')).toBe(digits);
  await everySize(page, root, 'p125-after');
  await page.getByTestId('safety-typed').fill('1'.repeat(60));
  await expect(page.getByTestId('safety-match')).toHaveText(/does not match/);
  await page.getByTestId('safety-typed').fill(digits.slice(0, 30));
  await expect(page.getByTestId('safety-match')).toHaveText(/Keep typing/);
  await page.getByTestId('safety-typed').fill(digits);
  await expect(page.getByTestId('safety-match')).toHaveText('It matches.');

  // the trust is kept on this device, so marking it verified works with no connection; it is shown at once and survives a reload
  await context.setOffline(true);
  await page.getByTestId('safety-verify').click();
  await expect(page.getByTestId('safety-done')).toHaveText('Marked as verified on this device.');
  await expect(page.getByTestId('safety-error')).toHaveCount(0);
  await context.setOffline(false);
  await expect(root.getByText('you verified this number')).toBeVisible();
  await expect(page.getByTestId('safety-verify')).toBeDisabled();
  await page.reload();
  await expect(root.getByText('you verified this number')).toBeVisible();

  // comparing with oneself is refused; a non-member gets no number for the conversation
  await page.goto(`/collab/safety-number?u=${pd}`);
  await expect(page.getByTestId('safety-self')).toBeVisible();
  await expect(page.getByTestId('safety-digits')).toHaveCount(0);
  const out = await open(browser, info, c, 'EMP', 'p125-out', `/collab/safety-number?c=${conv.id}`);
  await expect(out.page.getByText('You are not in this conversation')).toBeVisible();
  await expect(out.page.getByTestId('safety-digits')).toHaveCount(0);
  expect(errors).toEqual([]);

  await flagOff(request, c, 'ff.msg.p0503', 'Verify Safety Number access');
  await page.goto('/collab/safety-number');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/collab/safety-number"]')).toHaveCount(0);
});

test('AC-05 FR-07 P126 Secure Messaging Policy validation, kept values, lost answer, conflicting change, export recovery and access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(150_000);
  const c = await company(request, 'P126');
  const { page, context } = await open(browser, info, c, 'SYSADM', 'p126-sys', '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/admin/secure-messaging"]').first().click();
  const root = page.getByTestId('secure-policy');
  await expect(root.getByRole('heading', { name: 'Secure Messaging Policy', level: 1 })).toBeVisible();
  await expect(page.getByTestId('sp-licence')).toBeVisible();
  await expect(page.getByTestId('sp-enabled')).toBeDisabled();
  await everySize(page, root, 'p126-after');

  // an untouched draft sends nothing: the summary names the reason, and wrong values are listed together and kept
  let sent = 0;
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/sec/policy/changes')) sent += 1; });
  await page.getByTestId('sp-submit').click();
  const summary = root.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary.getByRole('link')).toHaveText(['Reason: Give the reason (at least 5 characters)']);
  await page.getByTestId('sp-maxGroupMembers').fill('50');
  await page.getByTestId('sp-roles').fill('PD, P.M.');
  await page.getByTestId('sp-submit').click();
  await expect(summary.getByRole('link')).toHaveText([
    'Roles that may start a secure conversation: Not a role code: P.M. (use codes such as PM, separated by commas)',
    'Most people in a secure conversation: Most people in a secure conversation: a whole number from 2 to 20',
    'Reason: Give the reason (at least 5 characters)',
  ]);
  await summary.getByRole('link', { name: /^Most people/ }).click();
  await expect(page.getByTestId('sp-maxGroupMembers')).toBeFocused();
  await expect(page.getByTestId('sp-maxGroupMembers')).toHaveValue('50');
  expect(sent).toBe(0);

  // no connection: the page says it was not sent and keeps the values
  await page.getByTestId('sp-maxGroupMembers').fill('12');
  await page.getByTestId('sp-roles').fill('PD, PM, DIR');
  await page.getByTestId('sp-reason').fill('Tender team needs larger secure groups');
  await context.setOffline(true);
  await page.getByTestId('sp-submit').click();
  await expect(summary).toContainText('could not be sent');
  await expect(page.getByTestId('sp-reason')).toHaveValue('Tender team needs larger secure groups');
  await context.setOffline(false);

  // the answer to a valid change is lost: pressing again repeats the same request, the server answers it once, and one version waits
  await page.route('**/api/v1/sec/policy/changes', async (route) => { expect((await route.fetch()).status()).toBe(202); await route.abort(); }, { times: 1 });
  await page.getByTestId('sp-submit').click();
  await expect(summary).toContainText('could not be sent');
  await page.getByTestId('sp-submit').click();
  await expect(page.getByTestId('sp-notice')).toHaveText('Version 1 was sent for approval. It changes nothing until a second person approves it.');
  await expect(page.getByTestId('sp-notice')).toBeFocused();
  await expect(page.getByTestId('sp-pending')).toBeVisible();
  const policy = await api(request, c, 'SYSADM', 'p126-sys', 'get', '/sec/policy');
  expect(policy.history.filter((h) => h.status === 'PENDING')).toHaveLength(1);
  expect(policy.history[0].config.maxGroupMembers).toBe(12);

  // a conflicting change: a second administrator's page was open before the first change was sent; their send meets the waiting version, and their values stay
  const two = await open(browser, info, c, 'SYSADM', 'p126-sys2', '/admin/secure-messaging');
  await two.page.route('**/api/v1/sec/policy', async (route) => { const res = await route.fetch(); const body = await res.json(); body.data.pending = null; await route.fulfill({ response: res, json: body }); }, { times: 1 });
  await two.page.reload();
  await two.page.getByTestId('sp-reason').fill('Shorter delivery facts retention');
  await two.page.getByTestId('sp-submit').click();
  await expect(two.page.getByTestId('error-summary')).toContainText('already waiting for approval');
  await expect(two.page.getByTestId('sp-pending')).toBeVisible();
  await expect(two.page.getByTestId('sp-reason')).toHaveValue('Shorter delivery facts retention');
  expect((await api(request, c, 'SYSADM', 'p126-sys', 'get', '/sec/policy')).history).toHaveLength(1);

  // the export: a failed download says so; the retry saves the server's file
  await page.route('**/api/v1/sec/policy/export', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { message: 'The export is not available right now.' } }) }), { times: 1 });
  await page.getByTestId('sp-export').click();
  await expect(page.getByTestId('sp-export-error')).toHaveText('The export is not available right now.');
  await expect(page.getByTestId('sp-export')).toHaveText('Try the export again');
  const download = page.waitForEvent('download');
  await page.getByTestId('sp-export').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('secure-messaging-policy.json');
  const exported = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(Object.keys(exported.data ?? exported).sort()).toEqual(['exportedAt', 'history', 'policy']);
  await expect(page.getByTestId('sp-export-error')).toHaveCount(0);
  expect(errors).toEqual([]);

  // two members who may only read (ITADM manages devices, AUD audits): no send, export available; an unrelated person (EMP) is refused and has no menu entry
  const it = await open(browser, info, c, 'ITADM', 'p126-it', '/admin/secure-messaging');
  await expect(it.page.getByTestId('sp-readonly')).toBeVisible();
  await expect(it.page.getByTestId('sp-submit')).toHaveCount(0);
  await expect(it.page.getByTestId('sp-export')).toBeEnabled();
  await expect(it.page.getByTestId('admin-devices')).toBeVisible();
  const aud = await open(browser, info, c, 'AUD', 'p126-aud', '/admin/secure-messaging');
  await expect(aud.page.getByTestId('sp-readonly')).toBeVisible();
  await expect(aud.page.getByTestId('admin-devices')).toHaveCount(0);
  const emp = await open(browser, info, c, 'EMP', 'p126-emp', '/admin/secure-messaging');
  await expect(emp.page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(emp.page)).locator('a[href="/admin/secure-messaging"]')).toHaveCount(0);

  await flagOff(request, c, 'ff.msg.p0503', 'Verify Secure Messaging Policy access');
  await page.goto('/admin/secure-messaging');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/admin/secure-messaging"]')).toHaveCount(0);
});

/** Rows of a CSV file (quoted fields may hold commas and line breaks). */
const csvRows = (text) => {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') quoted = false; else cell += ch; continue; }
    if (ch === '"') quoted = true; else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i += 1; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some(Boolean));
};

test('FR-01 P127 Licence Register filters and pages in the address, counts and export that match the server, Back after a component, edits and access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const c = await company(request, 'P127');
  await api(request, c, 'SYSADM', 'p127-sys', 'post', '/sec/licences/scan', {});
  const server = (f = {}) => api(request, c, 'SYSADM', 'p127-sys', 'get', `/sec/licences?${new URLSearchParams(f)}`);
  const whole = await server();
  expect(whole.rows.length).toBeGreaterThan(25);
  const { page, context } = await open(browser, info, c, 'SYSADM', 'p127-sys', '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/admin/licences"]').first().click();
  const root = page.getByTestId('licence-register');
  await expect(root.getByRole('heading', { name: 'Open-Source Licence Register', level: 1 })).toBeVisible();
  await expect(page.getByTestId('lr-totals')).toHaveText(`Showing 1–25 of ${whole.rows.length} matching components (${whole.rows.length} in the register).`);
  await expect(page.getByTestId('lr-row')).toHaveCount(25);
  await everySize(page, root, 'p127-after');

  // the filters go to the server and into the address; the counts and rows are the server's
  await page.getByTestId('lr-kind').selectOption('permissive');
  await page.getByTestId('lr-status').selectOption('TO_REVIEW');
  const want = await server({ status: 'TO_REVIEW', licence: 'permissive' });
  expect(want.rows.length).toBeGreaterThan(25);
  await expect(page).toHaveURL(/\/admin\/licences\?status=TO_REVIEW&licence=permissive$/);
  await expect(page.getByTestId('lr-totals')).toHaveText(`Showing 1–25 of ${want.rows.length} matching components (${whole.rows.length} in the register).`);
  await expect(page.getByTestId('lr-export')).toHaveText(`Export CSV (${want.rows.length} rows)`);
  await page.getByTestId('lr-next').click();
  await expect(page).toHaveURL(/status=TO_REVIEW&licence=permissive&page=2$/);
  await expect(page.getByTestId('lr-row').first()).toContainText(want.rows[25].component);
  await expect(page.locator('#lr-results')).toBeFocused();
  await page.reload();
  await expect(page.getByTestId('lr-status')).toHaveValue('TO_REVIEW');
  await expect(page.getByTestId('lr-row').first()).toContainText(want.rows[25].component);

  // opening a component and pressing Back returns to the same list
  const row = want.rows[26];
  await page.getByRole('button', { name: `Edit ${row.component}` }).click();
  await expect(page).toHaveURL(new RegExp(`page=2&edit=${row.id}$`));
  await expect(page.getByTestId('lr-component')).toHaveValue(row.component);
  await page.goBack();
  await expect(page).toHaveURL(/status=TO_REVIEW&licence=permissive&page=2$/);
  await expect(page.getByTestId('lr-form')).toHaveCount(0);
  await expect(page.getByTestId('lr-row').first()).toContainText(want.rows[25].component);

  // the export holds exactly the filtered rows; a failure says so and the retry saves the file
  await page.route('**/api/v1/sec/licences/export*', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { message: 'The export is not available right now.' } }) }), { times: 1 });
  await page.getByTestId('lr-export').click();
  await expect(page.getByTestId('lr-export-error')).toHaveText('The export is not available right now.');
  await expect(page.getByTestId('lr-export')).toHaveText('Try the export again');
  const asked = page.waitForRequest((r) => r.url().includes('/sec/licences/export'));
  const download = page.waitForEvent('download');
  await page.getByTestId('lr-export').click();
  expect(new URL((await asked).url()).search).toBe('?status=TO_REVIEW&licence=permissive');
  const file = await download;
  expect(file.suggestedFilename()).toBe('open-source-licence-register.csv');
  const csv = csvRows(await readFile(await file.path(), 'utf8'));
  expect(csv.slice(1).map((r) => r[0].replace(/^'(?=[=+\-@])/, ''))).toEqual(want.rows.map((r) => r.component));

  // a search with no match: the empty state says why and Clear filters brings the whole register back
  await page.getByTestId('lr-q').fill('no-such-component-xyz');
  await expect(page.getByTestId('lr-totals')).toHaveText(`No component is shown; the register holds ${whole.rows.length}.`);
  await expect(root).toContainText('No component matches these filters.');
  await expect(page).toHaveURL(/q=no-such-component-xyz/);
  await page.getByTestId('lr-clear-empty').click();
  await expect(page).toHaveURL(/\/admin\/licences$/);
  await expect(page.getByTestId('lr-row')).toHaveCount(25);

  // no connection: a changed filter says the list is from before, and it catches up when the connection is back
  await context.setOffline(true);
  await page.getByTestId('lr-kind').selectOption('copyleft');
  await expect(page.getByTestId('lr-totals')).toContainText('No connection');
  await context.setOffline(false);
  const copyleft = await server({ licence: 'copyleft' });
  await expect(page.getByTestId('lr-row')).toHaveCount(copyleft.rows.length);
  await page.getByTestId('lr-clear').click();

  // adding a component: the empty form lists every missing field; a lost answer and a second press save it once
  let sent = 0;
  page.on('request', (r) => { if (r.method() === 'POST' && /\/sec\/licences$/.test(r.url())) sent += 1; });
  await page.getByTestId('lr-add').click();
  await expect(page).toHaveURL(/edit=new$/);
  await page.getByTestId('lr-save').click();
  const summary = page.getByTestId('lr-form').getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary.getByRole('link')).toHaveText(['Component: Give the component name (2 to 120 characters)', 'Licence: Give the licence, for example MIT (2 to 80 characters)', 'Reason for this change: Give the reason (5 to 300 characters)']);
  expect(sent).toBe(0);
  await page.getByTestId('lr-component').fill('p127-survey-plotter');
  await page.getByTestId('lr-licence').fill('MIT');
  await page.getByTestId('lr-reason').fill('Used by the survey team for site plots');
  await page.route('**/api/v1/sec/licences', async (route) => { expect((await route.fetch()).status()).toBe(201); await route.abort(); }, { times: 1 });
  await page.getByTestId('lr-save').click();
  await expect(summary).toContainText('could not be sent');
  await page.getByTestId('lr-save').click();
  await expect(page.getByTestId('lr-notice')).toHaveText('p127-survey-plotter was added as to review. Its status changes only through an approved review.');
  await expect(page).toHaveURL(/\/admin\/licences$/);
  expect(sent).toBe(2);
  expect((await server({ q: 'p127-survey-plotter' })).rows).toHaveLength(1);
  expect(errors).toEqual([]);

  // two members who may only read (ITADM, DIR): no changes, export available; an unrelated person (EMP) is refused and has no menu entry
  for (const [roles, user] of [['ITADM', 'p127-it'], ['DIR', 'p127-dir']]) {
    const m = await open(browser, info, c, roles, user, '/admin/licences?status=TO_REVIEW');
    await expect(m.page.getByTestId('lr-readonly')).toBeVisible();
    await expect(m.page.getByTestId('lr-add')).toHaveCount(0);
    await expect(m.page.getByTestId('lr-edit')).toHaveCount(0);
    await expect(m.page.getByTestId('lr-export')).toBeEnabled();
  }
  const emp = await open(browser, info, c, 'EMP', 'p127-emp', '/admin/licences');
  await expect(emp.page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(emp.page)).locator('a[href="/admin/licences"]')).toHaveCount(0);

  await flagOff(request, c, 'ff.msg.p0503', 'Verify Licence Register access');
  await page.goto('/admin/licences');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/admin/licences"]')).toHaveCount(0);
});
