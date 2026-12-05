import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, company, everySize, open, people, watch } from './cls-page-helpers.js';

// Development-header mode (port 3100). P131 Announcements, P132 New Announcement and P133 Auto Groups (part 05.04): the list's view, status and page in the address and Back after an announcement, the server's totals
// for the person, a failed refresh that keeps the list, cancel asked on the page; the new announcement's error summary, kept values, India-time schedule and one announcement after a lost answer; the auto group
// rules checked like the server checks them, a change already waiting, one version after a lost answer, and read-only and refused access. Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const flagOff = (request, c, why) => api(request, c, 'SYSADM', 'cls-admin', 'patch', '/core/feature-flags/ff.msg.p0504', { scope: { level: 'company', companyId: c }, enabled: false, reason: why });
const EVERYONE = { all: true, roles: [], projectIds: [], siteIds: [], departmentIds: [] };
const announce = async (request, c, user, title, extra = {}, publish = true) => {
  const a = await api(request, c, 'PM', user, 'post', '/msg/announcements', { title, body: `${title}: the details follow.`, audience: EVERYONE, requireConfirmation: false, quiz: [], ...extra });
  return publish ? api(request, c, 'PM', user, 'post', `/msg/announcements/${a.id}/publish`, {}) : a;
};
const istDay = (days) => new Date(Date.now() + 5.5 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);

test('FR-04 P131 Announcements view, status and page in the address, server totals, Back after an announcement, cancel on the page, offline and scope', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const c = await company(request, 'P131');
  const [pm, se, emp] = ['p131-pm', 'p131-se', 'p131-emp'];
  people(c, [[pm, ['PM'], 'Meera Manager'], [se, ['SE'], 'Sanjay Engineer'], [emp, ['EMP'], 'Esha Employee']]);
  for (let i = 1; i <= 30; i += 1) await announce(request, c, pm, `Notice ${String(i).padStart(2, '0')} for all sites`, { requireConfirmation: i % 3 === 0 });
  const draft = await announce(request, c, pm, 'Draft: canteen timings', {}, false);
  const later = await announce(request, c, pm, 'Scheduled: Diwali holiday', { publishAt: `${istDay(3)}T09:00:00+05:30` });
  expect(later.status).toBe('SCHEDULED');
  const server = (user, roles, f = {}) => api(request, c, roles, user, 'get', `/msg/announcements?${new URLSearchParams({ limit: '200', ...f })}`);
  const mine = await server(se, 'SE');
  expect(mine.total).toBe(30);
  expect(mine.unread).toBe(30);

  // the menu entry opens it; the scope, the time and the totals are the server's for this person
  const { page, context } = await open(browser, info, c, 'SE', se, '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/collab/announcements"]').first().click();
  const root = page.getByTestId('announcements');
  await expect(root.getByRole('heading', { name: 'Announcements', level: 1 })).toBeVisible();
  await expect(page.getByTestId('an-status-line')).toHaveText(/^Announcements addressed to you\. As of \d{2}-[A-Z][a-z]{2}-\d{4} \d{2}:\d{2}/);
  await expect(page.getByTestId('an-total')).toHaveText('30');
  await expect(page.getByTestId('an-unread')).toHaveText('30');
  await expect(page.getByTestId('an-shown')).toHaveText('1–25 of 30');
  await expect(page.getByTestId('an-row')).toHaveCount(25);
  await expect(root.getByRole('columnheader', { name: 'Published (IST)' })).toBeVisible();
  // a person who may not send has neither the Sent tab nor the New button
  await expect(page.getByTestId('an-tab-sent')).toHaveCount(0);
  await expect(page.getByTestId('an-new')).toHaveCount(0);
  await everySize(page, root, 'p131-after');

  // the second page is the server's offset 25 and survives a reload
  await page.getByTestId('an-next').click();
  await expect(page).toHaveURL(/\/collab\/announcements\?page=2$/);
  await expect(page.getByTestId('an-row')).toHaveCount(5);
  await expect(page.getByTestId('an-row').first()).toContainText(mine.rows[25].title);
  await page.reload();
  await expect(page.getByTestId('an-shown')).toHaveText('26–30 of 30');

  // opening one reads it and adds a step: Back closes it and keeps the page; the unread figure follows the server
  const row = mine.rows[27];
  await page.getByTestId('an-open').filter({ hasText: row.title }).click();
  await expect(page).toHaveURL(new RegExp(`page=2&a=${row.id}$`));
  await expect(page.getByRole('heading', { name: row.title, level: 2 })).toBeFocused();
  await expect(page.getByTestId('an-unread')).toHaveText('29');
  expect((await server(se, 'SE')).unread).toBe(29);
  await page.goBack();
  await expect(page).toHaveURL(/\/collab\/announcements\?page=2$/);
  await expect(page.getByTestId('announcement')).toHaveCount(0);
  await expect(page.getByTestId('an-row')).toHaveCount(5);

  // a status with nothing in it says so and clears; no connection keeps the list and says how old it is
  await page.getByTestId('an-status').selectOption('EXPIRED');
  await expect(page).toHaveURL(/\/collab\/announcements\?status=EXPIRED$/);
  await expect(root).toContainText('No announcement here has this status.');
  await expect(page.getByTestId('an-total')).toHaveText('0');
  await page.getByTestId('an-clear-empty').click();
  await expect(page.getByTestId('an-row')).toHaveCount(25);
  await context.setOffline(true);
  await page.getByTestId('an-status').selectOption('PUBLISHED');
  await expect(page.getByTestId('an-status-line')).toContainText('No connection: the list is from');
  await expect(page.getByTestId('an-row')).toHaveCount(25);
  await context.setOffline(false);
  await expect(page.getByTestId('an-status-line')).toContainText('Status: Published. As of');
  expect(errors).toEqual([]);

  // an address for a view the person may not see shows their own (no announcement of others leaks)
  await page.goto('/collab/announcements?view=all');
  await expect(page.getByTestId('an-status-line')).toContainText('Announcements addressed to you.');
  await expect(page.getByTestId('an-total')).toHaveText('30');

  // the sender: their drafts, the schedule in India time, and cancel asked on the page
  const p = await open(browser, info, c, 'PM', pm, '/collab/announcements?view=sent&status=DRAFT');
  await expect(p.page.getByTestId('an-total')).toHaveText('1');
  await expect(p.page.getByTestId('an-row')).toContainText(draft.title);
  await p.page.getByTestId('an-status').selectOption('SCHEDULED');
  await expect(p.page.getByTestId('an-row')).toContainText('goes out');
  await p.page.getByTestId('an-open').click();
  await expect(p.page.getByTestId('announcement')).toContainText(`goes out ${istDay(3).slice(8, 10)}-`);
  await expect(p.page.getByTestId('announcement')).toContainText('09:00');
  await p.page.getByTestId('an-cancel').click();
  await p.page.getByTestId('an-cancel-reason').fill('no');
  await p.page.getByTestId('an-cancel-confirm').click();
  await expect(p.page.getByTestId('an-cancel-error')).toHaveText('Say why it is being cancelled (at least 5 characters).');
  await p.page.getByTestId('an-cancel-reason').fill('The holiday moved to the next week');
  await p.page.getByTestId('an-cancel-confirm').click();
  await expect(p.page.getByTestId('an-notice')).toHaveText(`"${later.title}" was cancelled.`);
  await expect(p.page.getByTestId('an-notice')).toBeFocused();
  expect((await api(request, c, 'PM', pm, 'get', `/msg/announcements/${later.id}`)).status).toBe('CANCELLED');
  await p.page.getByTestId('an-close').click();
  await expect(p.page).toHaveURL(/view=sent&status=SCHEDULED$/);

  // someone the announcements were not for: an empty list of their own; the flag off removes the page and its menu entry
  const e = await open(browser, info, c, 'EMP', emp, '/collab/announcements');
  await expect(e.page.getByTestId('an-total')).toHaveText(String((await server(emp, 'EMP')).total));
  await flagOff(request, c, 'Verify Announcements access');
  await page.goto('/collab/announcements');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/collab/announcements"]')).toHaveCount(0);
});

test('FR-04 P132 New Announcement error summary, kept values, India-time schedule, one announcement after a lost answer and access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const c = await company(request, 'P132');
  const [pm, s1, s2] = ['p132-pm', 'p132-se', 'p132-se2'];
  people(c, [[pm, ['PM'], 'Meera Manager'], [s1, ['SE'], 'Sanjay Engineer'], [s2, ['SE'], 'Sunil Engineer']]);
  const sent = async () => (await api(request, c, 'PM', pm, 'get', '/msg/announcements?view=sent&limit=200')).rows;

  const { page, context } = await open(browser, info, c, 'PM', pm, '/');
  const errors = watch(page);
  let dialogs = 0;
  page.on('dialog', (d) => { dialogs += 1; d.dismiss(); });
  await (await menu(page)).locator('a[href="/collab/announcements/new"]').first().click();
  const root = page.getByTestId('new-announcement');
  await expect(root.getByRole('heading', { name: 'New Announcement', level: 1 })).toBeVisible();
  // untouched: Cancel leaves without a question
  await page.getByTestId('na-cancel').click();
  await expect(page).toHaveURL(/\/collab\/announcements$/);
  expect(dialogs).toBe(0);
  await page.getByTestId('an-new').click();
  await expect(root).toBeVisible();

  // nothing filled: one summary lists every problem; its links go to the fields; nothing is sent
  await page.getByTestId('na-add-q').click();
  await page.getByTestId('na-publish').click();
  const summary = page.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary.getByRole('link')).toHaveText([
    'Title: Give the announcement a title (at least 3 characters).',
    'Text: Write the announcement (at least 3 characters).',
    'Who it is for: Choose who it is for: everyone, roles, projects, sites or departments.',
    'Question 1: Write the question (at least 3 characters).',
    'Options of question 1: Give at least two options.',
  ]);
  await summary.getByRole('link', { name: /^Text:/ }).click();
  await expect(page.locator('#f-body')).toBeFocused();
  expect(await sent()).toHaveLength(0);
  await everySize(page, root, 'p132-after');

  // filled in, but the publish time has passed and the expiry is before it: the values stay
  await page.getByTestId('na-title-input').fill('Monsoon safety briefing');
  await page.getByTestId('na-body').fill('Work at height stops when the wind passes 40 km/h.');
  await page.getByTestId('na-role-SE').check();
  await expect(page.getByTestId('na-count')).toHaveText('2 people will receive it.');
  await page.getByTestId('na-q-0').fill('At what wind speed does work at height stop?');
  await page.getByTestId('na-q-0-o-0').fill('20 km/h');
  await page.getByTestId('na-q-0-o-1').fill('40 km/h');
  await page.getByTestId('na-q-0-c-1').check();
  await page.getByTestId('na-publish-at').fill(`${istDay(-1)}T09:00`);
  await page.getByTestId('na-publish').click();
  await expect(summary.getByRole('link')).toHaveText(['Publish at: That time has passed: choose a later time, or leave it empty to publish now.']);
  await expect(page.getByTestId('na-title-input')).toHaveValue('Monsoon safety briefing');
  await page.getByTestId('na-publish-at').fill(`${istDay(2)}T09:00`);
  await page.getByTestId('na-expires-at').fill(`${istDay(1)}T18:00`);
  await page.getByTestId('na-publish').click();
  await expect(summary.getByRole('link')).toHaveText(['Expires at: It must expire after it is published.']);
  await page.getByTestId('na-expires-at').fill(`${istDay(9)}T18:00`);
  await expect(page.getByTestId('na-publish')).toHaveText('Schedule it');

  // no connection: nothing is sent and what was typed stays
  await context.setOffline(true);
  await page.getByTestId('na-publish').click();
  await expect(summary).toContainText('No connection: nothing was sent.');
  await context.setOffline(false);
  await expect(page.getByTestId('na-q-0-o-1')).toHaveValue('40 km/h');

  // the publish reaches the server but its answer is lost: trying again schedules the same announcement, not a second one
  await page.route('**/api/v1/msg/announcements/*/publish', async (route) => { await route.fetch(); await route.abort('connectionreset'); }, { times: 1 });
  await page.getByTestId('na-publish').click();
  await expect(summary).toContainText('saved as a draft but not published');
  await page.getByTestId('na-publish').click();
  await expect(page).toHaveURL(/\/collab\/announcements\?view=sent&a=\d+$/);
  const rows = await sent();
  expect(rows).toHaveLength(1);
  expect(rows[0].status).toBe('SCHEDULED');
  // the time was India time: 09:00 IST is 03:30 UTC
  expect(rows[0].publishAt).toBe(`${istDay(2)}T03:30:00.000Z`);
  expect(rows[0].expiresAt).toBe(`${istDay(9)}T12:30:00.000Z`);
  await expect(page.getByTestId('announcement')).toContainText('Monsoon safety briefing');

  // changes not saved: leaving asks first
  await page.goto('/collab/announcements/new');
  await page.getByTestId('na-title-input').fill('Half typed');
  await page.getByTestId('na-cancel').click();
  expect(dialogs).toBe(1);
  await expect(page).toHaveURL(/\/collab\/announcements\/new$/);
  // on a phone the buttons stay in the flow of the form (not pinned over the keyboard)
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.locator('.na-actions').evaluate((n) => getComputedStyle(n).position)).not.toBe('fixed');
  expect(errors).toEqual([]);

  // a person without msg.announcement.send: no menu entry, the direct link is refused, and the server refuses too
  const s = await open(browser, info, c, 'SE', s1, '/collab/announcements/new');
  await expect(s.page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(s.page)).locator('a[href="/collab/announcements/new"]')).toHaveCount(0);
  const refused = await api(request, c, 'SE', s1, 'post', '/msg/announcements', { title: 'Not mine', body: 'Not mine to send', audience: EVERYONE }, false);
  expect(refused.status()).toBe(403);
});

test('FR-01 P133 Auto Groups checked like the server, a change already waiting, one version after a lost answer, read-only and refused access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const c = await company(request, 'P133');
  const [adm, adm2, aud, se] = ['p133-adm', 'p133-adm2', 'p133-aud', 'p133-se'];
  people(c, [[adm, ['SYSADM'], 'Asha Admin'], [adm2, ['SYSADM'], 'Arun Admin'], [aud, ['AUD'], 'Anil Auditor'], [se, ['SE'], 'Sanjay Engineer']]);
  const rules = () => api(request, c, 'SYSADM', adm, 'get', '/msg/auto-group-rules');

  const { page } = await open(browser, info, c, 'SYSADM', adm, '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/admin/auto-groups"]').first().click();
  const root = page.getByTestId('auto-groups');
  await expect(root.getByRole('heading', { name: 'Auto Groups', level: 1 })).toBeVisible();
  await expect(page.getByTestId('ag-rule')).toHaveCount(3);
  await expect(page.getByRole('group', { name: 'Rule 1' })).toBeVisible();
  await everySize(page, root, 'p133-after');

  // what the server would refuse is listed before sending, with links to the fields of the rule
  await page.getByTestId('ag-add').click();
  await page.getByTestId('ag-roles-3').fill('SE, p.m');
  await page.getByTestId('ag-type-1').selectOption('SITE');
  await page.getByTestId('ag-scope-1').selectOption('PROJECT');
  await page.getByTestId('ag-reason').fill('no');
  await page.getByTestId('ag-submit').click();
  const summary = page.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary.getByRole('link')).toHaveText([
    'Rule 2, where: A site group is for one of them or for the whole company.',
    'Rule 2, number: Give the number of the project, site or department.',
    'Rule 4, name of the group: Give the group a name.',
    'Rule 4, roles: Not a role code: P.M. Use codes such as PM or SE.',
    'Reason for this change: Say why (at least 5 characters).',
  ]);
  await summary.getByRole('link', { name: /^Rule 4, name/ }).click();
  await expect(page.locator('#f-rules-3-title')).toBeFocused();
  expect((await rules()).pending).toHaveLength(0);

  // a second administrator starts a change in another window before this one is sent
  const other = await open(browser, info, c, 'SYSADM', adm2, '/admin/auto-groups');
  await other.page.getByTestId('ag-on-1').uncheck();
  await other.page.getByTestId('ag-reason').fill('Make the site groups optional');

  // put right; the answer of the send is lost: sending again makes one version, not two
  await page.getByTestId('ag-type-1').selectOption('SITE');
  await page.getByTestId('ag-scope-1').selectOption('COMPANY');
  await page.getByTestId('ag-title-3').fill('Civil');
  await page.getByTestId('ag-roles-3').fill('SE, PM');
  await page.getByTestId('ag-reason').fill('Civil engineers need their own group');
  await page.route('**/api/v1/msg/auto-group-rules/changes', async (route) => { await route.fetch(); await route.abort('connectionreset'); }, { times: 1 });
  await page.getByTestId('ag-submit').click();
  await expect(summary).toContainText('No connection: nothing was sent.');
  await expect(page.getByTestId('ag-title-3')).toHaveValue('Civil');
  await page.getByTestId('ag-submit').click();
  await expect(page.getByTestId('ag-notice')).toHaveText('Version 2 was sent for approval. It changes nothing until a second person approves it.');
  await expect(page.getByTestId('ag-notice')).toBeFocused();
  const after = await rules();
  expect(after.pending).toHaveLength(4);
  expect(new Set(after.pending.map((r) => r.version))).toEqual(new Set([2]));
  await expect(page.getByTestId('ag-pending')).toContainText('Version 2 waits for approval');
  await expect(page.getByTestId('ag-submit')).toBeDisabled();

  // the other window sends now: the server says a change is already waiting, the page shows it and keeps what was typed
  await other.page.getByTestId('ag-submit').click();
  await expect(other.page.getByTestId('error-summary')).toContainText('already waiting for approval');
  await expect(other.page.getByTestId('ag-pending')).toContainText('Version 2 waits for approval');
  await expect(other.page.getByTestId('ag-reason')).toHaveValue('Make the site groups optional');
  await expect(other.page.getByTestId('ag-on-1')).not.toBeChecked();
  expect((await rules()).pending).toHaveLength(4);

  // Run now shows its progress and the server's figures
  await page.getByTestId('ag-run').click();
  await expect(page.getByTestId('ag-notice')).toHaveText(/^Done: \d+ group\(s\) checked/);
  expect(errors).toEqual([]);

  // an auditor may see the rules but not change them; a person without msg.autogroup.view is refused and has no menu entry
  const a = await open(browser, info, c, 'AUD', aud, '/admin/auto-groups');
  await expect(a.page.getByTestId('ag-readonly')).toBeVisible();
  await expect(a.page.getByTestId('ag-submit')).toHaveCount(0);
  await expect(a.page.getByTestId('ag-run')).toHaveCount(0);
  const s = await open(browser, info, c, 'SE', se, '/admin/auto-groups');
  await expect(s.page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(s.page)).locator('a[href="/admin/auto-groups"]')).toHaveCount(0);
  expect((await api(request, c, 'SE', se, 'post', '/msg/auto-group-rules/sync', {}, false)).status()).toBe(403);
});
