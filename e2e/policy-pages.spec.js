import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, company, everySize, open, people, watch } from './cls-page-helpers.js';
import { IST, policy } from './pol-fixtures.js';

// Development-header mode (port 3100). P134 New conversation (part 05.01) and P135-P138, the company policy pages (part 05.05): the new conversation's error summary, kept choices, one conversation after a lost
// answer and no second direct conversation; the register's filters, page and open policy in the address with Back, the server's totals, the acknowledgement export and archive asked on the page; the editor's
// error summary, a draft saved elsewhere, one policy after a lost answer and read-only for someone else's draft; My Policies' tabs and reader in the address, one acknowledgement after a lost answer and a refresh
// that fails; the drafts worklist's filters in the address and dismiss asked on the page. Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const lostAnswer = (page, url, method = 'POST') => page.route(url, async (route) => { if (route.request().method() !== method) { await route.fallback(); return; } await route.fetch(); await route.abort('connectionreset'); }, { times: 1 });

test('FR-01 P134 New conversation: error summary, kept choices, one conversation after a lost answer, an existing direct conversation reopened', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const c = await company(request, 'P134');
  const [pm, se, emp] = ['p134-pm', 'p134-se', 'p134-emp'];
  people(c, [[pm, ['PM'], 'Meera Manager'], [se, ['SE'], 'Sanjay Engineer'], [emp, ['EMP'], 'Esha Employee']]);
  const { page } = await open(browser, info, c, 'PM', pm, '/collab/messages');
  const errors = watch(page);
  await page.getByTestId('msg-new').click();
  await expect(page).toHaveURL(/\/collab\/messages\/new$/);
  const root = page.getByTestId('new-conversation');
  await expect(root.getByRole('heading', { name: 'New conversation', level: 1 })).toBeVisible();

  // an untouched form leaves without a question
  await page.getByTestId('nc-cancel').click();
  await expect(page).toHaveURL(/\/collab\/messages$/);
  await page.goto('/collab/messages/new');

  // nobody chosen: the summary is focused and links to the field
  await page.getByTestId('nc-start').click();
  const summary = page.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Who');
  await summary.getByRole('link').first().click();
  await expect(page.locator('#f-members')).toBeFocused();

  // a group without a name: the person chosen stays
  await page.getByTestId('nc-kind').selectOption('GROUP');
  await page.getByTestId('nc-who').fill('Sanjay');
  await page.getByTestId(`pick-${se}`).click();
  await expect(page.getByTestId('nc-chosen')).toContainText('Sanjay Engineer');
  await page.getByTestId('nc-start').click();
  await expect(summary).toContainText('Name');
  await expect(page.getByTestId('nc-chosen')).toContainText('Sanjay Engineer');
  await page.getByTestId('nc-who').fill('nobody-like-this');
  await expect(page.getByTestId('nc-none')).toBeVisible();
  await page.getByTestId('nc-who').fill('');
  await page.getByTestId('nc-title').fill('Slab pour crew');
  await everySize(page, root, 'p134-after');

  // a changed form asks before leaving; staying keeps everything
  page.once('dialog', (d) => d.dismiss());
  await page.getByTestId('nc-cancel').click();
  await expect(page.getByTestId('nc-title')).toHaveValue('Slab pour crew');

  // the answer is lost: pressing again opens the one group the server made
  await lostAnswer(page, '**/api/v1/msg/conversations');
  await page.getByTestId('nc-start').click();
  await expect(summary).toContainText('No answer arrived');
  await expect(page.getByTestId('nc-title')).toHaveValue('Slab pour crew');
  await page.getByTestId('nc-start').click();
  await expect(page).toHaveURL(/\/collab\/messages\?c=\d+$/);
  const all = await api(request, c, 'PM', pm, 'get', '/msg/conversations?limit=100');
  expect(all.rows.filter((r) => r.title === 'Slab pour crew')).toHaveLength(1);

  // a site channel for a site that does not exist: the server's refusal is linked to the place field
  await page.goto('/collab/messages/new');
  await page.getByTestId('nc-kind').selectOption('SITE');
  await page.getByTestId('nc-site').fill('0');
  await page.getByTestId('nc-start').click();
  await expect(summary).toContainText('Site number');
  await page.getByTestId('nc-site').fill('987654');
  await page.getByTestId('nc-start').click();
  await expect(summary).toContainText(/site/i);
  await expect(page.getByTestId('nc-site')).toHaveValue('987654');

  // a direct conversation that exists is opened again, not repeated
  const ids = [];
  for (let i = 0; i < 2; i += 1) {
    await page.goto('/collab/messages/new');
    await page.getByTestId('nc-who').fill('Esha');
    await page.getByTestId(`pick-${emp}`).click();
    await page.getByTestId('nc-start').click();
    await expect(page).toHaveURL(/\/collab\/messages\?c=\d+$/);
    ids.push(new URL(page.url()).searchParams.get('c'));
  }
  expect(ids[0]).toBe(ids[1]);
  expect(errors).toEqual([]);
});

test('FR-01 FR-02 P135 Policy Register: filters, page and policy in the address, server totals, Back, export, archive on the page, a revision already started, scope', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(300_000);
  const c = await company(request, 'P135');
  const [hr, cfo, dir, aud, e1, e2] = ['p135-hr', 'p135-cfo', 'p135-dir', 'p135-aud', 'p135-e1', 'p135-e2'];
  people(c, [[hr, ['HRMGR'], 'Hema HR'], [cfo, ['CFO'], 'Chandra CFO'], [dir, ['DIR'], 'Dina Director'], [aud, ['AUD'], 'Arun Auditor'], [e1, ['EMP'], 'Esha Employee'], [e2, ['EMP'], 'Eknath Employee']]);
  for (let i = 1; i <= 28; i += 1) await policy(request, c, { user: hr, title: `Site rule ${String(i).padStart(2, '0')}` });
  const leave = await policy(request, c, { user: hr, cfo, dir, title: 'Leave policy', approve: true });
  const safety = await policy(request, c, { user: hr, cfo, dir, title: 'Helmet policy', category: 'HSE', approve: true });
  await api(request, c, 'EMP', e1, 'post', '/pol/acknowledge', { versionId: leave.current.id, answers: [] });
  const server = await api(request, c, 'HRMGR', hr, 'get', '/pol/policies?limit=100');
  expect(server.total).toBe(30);

  const { page, context } = await open(browser, info, c, 'HRMGR', hr, '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/collab/policies"]').first().click();
  const root = page.getByTestId('policy-register');
  await expect(root.getByRole('heading', { name: 'Policy Register', level: 1 })).toBeVisible();
  await expect(page.getByTestId('pr-status-line')).toContainText('Showing 1–25 of 30 policies. As of');
  await expect(page.getByTestId('pr-total-all')).toHaveText('30');
  await expect(page.getByTestId('pr-total-DRAFT')).toHaveText(String(server.counts.DRAFT));
  await expect(page.getByTestId('pr-total-ACTIVE')).toHaveText(String(server.counts.ACTIVE ?? 0));
  await expect(page.getByTestId('pr-row')).toHaveCount(25);
  await everySize(page, root, 'p135-after');

  // the second page is the server's offset 25 and survives a reload
  await page.getByTestId('pr-next').click();
  await expect(page).toHaveURL(/\/collab\/policies\?page=2$/);
  await expect(page.getByTestId('pr-row')).toHaveCount(5);
  await expect(page.getByTestId('pr-row').first()).toContainText(server.rows[25].title);
  await page.reload();
  await expect(page.getByTestId('pr-status-line')).toContainText('Showing 26–30 of 30 policies.');

  // filters go to the address; the totals are those of the filtered register
  await page.getByTestId('pr-status').selectOption('ACTIVE');
  await expect(page).toHaveURL(/\/collab\/policies\?status=ACTIVE$/);
  await expect(page.getByTestId('pr-row')).toHaveCount(2);
  await expect(page.getByTestId('pr-total-all')).toHaveText('2');
  await page.getByTestId('pr-q').fill('Helmet');
  await expect(page).toHaveURL(/\?q=Helmet&status=ACTIVE$/);
  await expect(page.getByTestId('pr-row')).toHaveCount(1);
  await page.getByTestId('pr-q').fill('No such policy here');
  await expect(root).toContainText('No policy matches these filters.');
  await page.getByTestId('pr-clear-empty').click();
  await expect(page).toHaveURL(/\/collab\/policies$/);
  await expect(page.getByTestId('pr-row')).toHaveCount(25);
  await page.getByTestId('pr-status').selectOption('ACTIVE');
  await expect(page.getByTestId('pr-row')).toHaveCount(2);

  // offline: the list stays and says how old it is
  await context.setOffline(true);
  await page.getByTestId('pr-category').selectOption('HSE');
  await expect(page.getByTestId('pr-status-line')).toContainText('You are offline');
  await expect(page.getByTestId('pr-row')).toHaveCount(2);
  await context.setOffline(false);
  await expect(page.getByTestId('pr-row')).toHaveCount(1);
  await page.getByTestId('pr-category').selectOption('');

  // opening a policy is a step: Back closes it and keeps the filters
  await page.getByTestId('pr-open').filter({ hasText: 'Leave policy' }).click();
  await expect(page).toHaveURL(new RegExp(`status=ACTIVE&id=${leave.id}$`));
  const detail = page.getByTestId('policy-detail');
  await expect(detail.getByRole('heading', { level: 2 })).toBeFocused();
  await expect(page.getByTestId('pd-ack-row')).toHaveCount(2);
  await expect(page.getByTestId('pd-export')).toHaveText('Export 2 rows of version 1 (CSV)');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pd-export').click()]);
  expect(file.suggestedFilename()).toBe('policy-acknowledgements.csv');
  await page.route('**/acknowledgements/export*', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { message: 'The export could not be made.' } }) }), { times: 1 });
  await page.getByTestId('pd-export').click();
  await expect(page.getByTestId('pd-export-error')).toHaveText('The export could not be made.');
  await expect(page.getByTestId('pd-export')).toHaveText('Try the export again');
  await everySize(page, root, 'p135-detail');
  await page.goBack();
  await expect(page).toHaveURL(/\/collab\/policies\?status=ACTIVE$/);
  await expect(detail).toHaveCount(0);

  // a revision started elsewhere: the server's refusal shows, nothing else changes
  await page.goto(`/collab/policies?id=${safety.id}`);
  await expect(page.getByTestId('pd-revise')).toBeVisible();
  await api(request, c, 'HRMGR', hr, 'post', `/pol/policies/${safety.id}/versions`, {});
  await page.getByTestId('pd-revise').click();
  await expect(page.getByTestId('pd-error')).toBeVisible();

  // archive is asked on the page, with a reason the server also requires
  await page.goto(`/collab/policies?id=${leave.id}`);
  await page.getByTestId('pd-archive').click();
  await page.getByTestId('pd-archive-reason').fill('old');
  await page.getByTestId('pd-archive-confirm').click();
  await expect(page.getByTestId('pd-archive-error')).toHaveText('Give a reason of at least 5 characters.');
  await page.getByTestId('pd-archive-reason').fill('Replaced by the leave policy of 2027');
  await page.getByTestId('pd-archive-confirm').click();
  await expect(page.getByTestId('pd-notice')).toContainText('is archived');
  expect((await api(request, c, 'HRMGR', hr, 'get', `/pol/policies/${leave.id}`)).status).toBe('ARCHIVED');
  await expect(page.getByTestId('pd-version')).toHaveCount(1);
  expect(errors).toEqual([]);

  // an auditor sees the register without the owner's actions; an employee may not open it
  const a = await open(browser, info, c, 'AUD', aud, `/collab/policies?id=${safety.id}`);
  await expect(a.page.getByTestId('policy-detail')).toBeVisible();
  await expect(a.page.getByTestId('pr-new')).toHaveCount(0);
  await expect(a.page.getByTestId('pd-archive')).toHaveCount(0);
  await expect(a.page.getByTestId('pd-edit')).toHaveCount(0);
  const n = await open(browser, info, c, 'EMP', e2, '/collab/policies');
  await expect(n.page.getByText(/permission/i).first()).toBeVisible();
  expect((await api(request, c, 'EMP', e2, 'get', '/pol/policies', undefined, false)).status()).toBe(403);
});

test('FR-01 FR-02 P136 Policy Editor: error summary, kept values, one policy after a lost answer, a draft saved elsewhere, sending asked on the page, read-only and refused', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const c = await company(request, 'P136');
  const [hr, hr2, aud, e1] = ['p136-hr', 'p136-hr2', 'p136-aud', 'p136-e1'];
  people(c, [[hr, ['HRMGR'], 'Hema HR'], [hr2, ['HRMGR'], 'Hari HR'], [aud, ['AUD'], 'Arun Auditor'], [e1, ['EMP'], 'Esha Employee']]);
  const { page } = await open(browser, info, c, 'HRMGR', hr, '/collab/policies');
  const errors = watch(page);
  await page.getByTestId('pr-new').click();
  const root = page.getByTestId('policy-editor');
  await expect(root.getByRole('heading', { name: /Policy Editor/, level: 1 })).toBeVisible();

  // nothing typed: the summary is focused and its link reaches the title
  await page.getByTestId('pe-save').click();
  const summary = page.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText(/Title.*: Give the policy a title/);
  await summary.getByRole('link', { name: /Title/ }).click();
  await expect(page.getByTestId('pe-title-input')).toBeFocused();

  // dates out of order and an unfinished question: everything typed stays
  await page.getByTestId('pe-title-input').fill('Travel policy');
  await page.getByTestId('pe-effective').fill(IST(10));
  await page.getByTestId('pe-review').fill(IST(5));
  await page.getByTestId('pe-add-q').click();
  await page.getByTestId('pe-save').click();
  await expect(summary).toContainText('The review date must be after the effective date.');
  await expect(summary).toContainText('Question 1');
  await expect(page.getByTestId('pe-title-input')).toHaveValue('Travel policy');
  await page.getByTestId('pe-review').fill(IST(375));
  await page.getByTestId('pe-q-0').pressSequentially('Who books the tickets?');
  await expect(page.getByTestId('pe-q-0')).toBeFocused();
  await expect(page.getByTestId('pe-q-0')).toHaveValue('Who books the tickets?');
  await page.getByTestId('pe-q-0-o-0').fill('The traveller');
  await page.getByTestId('pe-q-0-o-1').fill('The travel desk');
  await page.getByTestId('pe-q-0-c-1').check();
  await everySize(page, root, 'p136-after');

  // the answer is lost: saving again makes one policy
  await lostAnswer(page, '**/api/v1/pol/policies');
  await page.getByTestId('pe-save').click();
  await expect(summary).toContainText('No answer arrived');
  await page.getByTestId('pe-save').click();
  await expect(page.getByTestId('pe-notice')).toContainText('Saved');
  await expect(page).toHaveURL(/\/collab\/policies\/edit\?id=\d+$/);
  const pid = Number(new URL(page.url()).searchParams.get('id'));
  expect((await api(request, c, 'HRMGR', hr, 'get', '/pol/policies?q=Travel')).total).toBe(1);

  // sending: what the server would refuse is listed first (text, who it applies to)
  await page.getByTestId('pe-submit').click();
  await expect(summary).toContainText('Before it can be sent for approval');
  await expect(summary).toContainText('Text');
  await expect(summary).toContainText('Who it applies to');
  await page.getByTestId('rt-body').click();
  await page.keyboard.type('Travel is booked through the travel desk, at least a week ahead.');
  await page.getByTestId('pe-role-EMP').check();
  await page.getByTestId('pe-submit').click();
  await expect(page.getByTestId('pe-submit-panel')).toBeVisible();
  await page.getByTestId('pe-submit-keep').click();
  await expect(page.getByTestId('pe-submit-panel')).toHaveCount(0);

  // the draft is saved elsewhere: what was typed stays until the person loads the other one
  await page.getByTestId('pe-save').click();
  await expect(page.getByTestId('pe-notice')).toContainText('Saved');
  const now = await api(request, c, 'HRMGR', hr, 'get', `/pol/policies/${pid}`);
  await api(request, c, 'HRMGR', hr, 'put', `/pol/versions/${now.working.id}`, { title: 'Travel policy (desk)', category: 'HR', body: now.working.bodyHtml, changeSummary: '', quiz: now.working.quiz, passMark: 100, ackDueDays: 14, applicability: { roles: ['EMP'] }, effectiveFrom: IST(10), reviewDue: IST(375), version: now.working.rowVersion });
  await page.getByTestId('pe-title-input').fill('Travel policy (mine)');
  await page.getByTestId('pe-save').click();
  await expect(page.getByTestId('pe-conflict')).toBeVisible();
  await expect(page.getByTestId('pe-title-input')).toHaveValue('Travel policy (mine)');
  await page.getByTestId('pe-reload').click();
  await expect(page.getByTestId('pe-title-input')).toHaveValue('Travel policy (desk)');
  await expect(page.getByTestId('pe-notice')).toContainText('loaded');

  // sending for approval after the confirmation opens the policy in the register
  await page.getByTestId('pe-submit').click();
  await page.getByTestId('pe-submit-confirm').click();
  await expect(page.getByTestId('policy-detail')).toBeVisible({ timeout: 20_000 });
  expect((await api(request, c, 'HRMGR', hr, 'get', `/pol/policies/${pid}`)).working.status).toBe('IN_APPROVAL');
  expect(errors).toEqual([]);

  // another owner sees a draft that is not theirs read-only; an auditor may not open the editor
  const other = await policy(request, c, { user: hr, title: 'Overtime policy' });
  const b = await open(browser, info, c, 'HRMGR', hr2, `/collab/policies/edit?id=${other.id}`);
  await expect(b.page.getByTestId('pe-readonly')).toBeVisible();
  await expect(b.page.getByTestId('pe-title-input')).toBeDisabled();
  await expect(b.page.getByTestId('pe-save')).toHaveCount(0);
  const n = await open(browser, info, c, 'AUD', aud, '/collab/policies/edit');
  await expect(n.page.getByText(/permission/i).first()).toBeVisible();
  expect((await api(request, c, 'AUD', aud, 'post', '/pol/policies', { title: 'Not allowed', category: 'HR', body: '' }, false)).status()).toBe(403);
});

test('FR-07 P137 My Policies: totals for the person, tab and reader in the address, Back, one acknowledgement after a lost answer, a failed refresh, another person\'s policy refused', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const c = await company(request, 'P137');
  const [hr, cfo, dir, e1, se] = ['p137-hr', 'p137-cfo', 'p137-dir', 'p137-e1', 'p137-se'];
  people(c, [[hr, ['HRMGR'], 'Hema HR'], [cfo, ['CFO'], 'Chandra CFO'], [dir, ['DIR'], 'Dina Director'], [e1, ['EMP'], 'Esha Employee'], [se, ['SE'], 'Sanjay Engineer']]);
  const leave = await policy(request, c, { user: hr, cfo, dir, title: 'Leave policy', approve: true, quiz: [{ q: 'How many days of leave?', options: ['20', '24'], correct: 1 }] });
  await policy(request, c, { user: hr, cfo, dir, title: 'Travel policy', approve: true });
  const conduct = await policy(request, c, { user: hr, cfo, dir, title: 'Code of conduct', category: 'CONDUCT', approve: true });
  await api(request, c, 'EMP', e1, 'post', '/pol/acknowledge', { versionId: conduct.current.id, answers: [] });
  const site = await policy(request, c, { user: hr, cfo, dir, title: 'Site entry policy', approve: true, to: { roles: ['SE'] } });
  const mine = await api(request, c, 'EMP', e1, 'get', '/pol/my');
  expect(mine.counts).toMatchObject({ toAcknowledge: 2, acknowledged: 1 });

  const { page } = await open(browser, info, c, 'EMP', e1, '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/collab/my-policies"]').first().click();
  const root = page.getByTestId('my-policies');
  await expect(root.getByRole('heading', { name: 'My Policies', level: 1 })).toBeVisible();
  await expect(page.getByTestId('mp-total-todo')).toHaveText('2');
  await expect(page.getByTestId('mp-total-done')).toHaveText('1');
  await expect(page.getByTestId('mp-total-overdue')).toHaveText('0');
  await expect(page.getByTestId('mp-status')).toContainText(/As of \d{2}-[A-Z][a-z]{2}-\d{4} \d{2}:\d{2} IST/);
  await expect(page.getByTestId('mp-row')).toHaveCount(2);
  await expect(root).not.toContainText('Site entry policy');
  await expect(root.getByRole('columnheader', { name: 'Due (IST date)' })).toBeVisible();
  await everySize(page, root, 'p137-after');

  // the tab is in the address and survives a reload
  await page.getByTestId('mp-tab-done').click();
  await expect(page).toHaveURL(/\/collab\/my-policies\?tab=done$/);
  await page.reload();
  await expect(page.getByTestId('mp-tab-done')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('mp-row')).toHaveCount(1);
  await page.getByTestId('mp-tab-done').press('ArrowLeft');
  await expect(page.getByTestId('mp-tab-todo')).toBeFocused();
  await expect(page).toHaveURL(/\/collab\/my-policies$/);

  // opening a policy is a step of Back; its heading takes the focus
  await page.getByTestId('mp-open').filter({ hasText: 'Read and acknowledge' }).first().click();
  await expect(page).toHaveURL(/\?v=\d+$/);
  const reader = page.getByTestId('policy-reader');
  await expect(reader.getByRole('heading', { level: 2 })).toBeFocused();
  await page.goBack();
  await expect(reader).toHaveCount(0);

  // the answer of the acknowledgement is lost, and the refresh after it fails: pressing again acknowledges once
  await page.goto(`/collab/my-policies?v=${leave.current.id}`);
  await page.getByTestId('rd-q0-1').check();
  await expect(page.getByTestId('reader-answered')).toHaveText('1 of 1 questions answered.');
  await lostAnswer(page, '**/api/v1/pol/acknowledge');
  await page.getByTestId('reader-go').click();
  await expect(page.getByTestId('reader-error')).toContainText('No answer arrived');
  const down = (r) => r.abort('connectionreset');
  await page.route('**/api/v1/pol/my', down);
  await page.getByTestId('reader-go').click();
  await expect(page.getByTestId('reader-done')).toContainText('knowledge check 100%');
  await expect(page.getByTestId('mp-status')).toContainText('could not be refreshed');
  await expect(page.getByTestId('mp-row').first()).toBeVisible();
  await page.unroute('**/api/v1/pol/my', down);
  await page.getByTestId('mp-retry').click();
  await expect(page.getByTestId('mp-total-done')).toHaveText('2');
  const acks = await api(request, c, 'HRMGR', hr, 'get', `/pol/policies/${leave.id}/acknowledgements`);
  expect(acks.rows.filter((r) => r.status === 'ACKNOWLEDGED')).toHaveLength(1);
  expect(acks.rows.find((r) => r.username === e1).attempts).toBe(1);
  expect(errors).toEqual([]);

  // a policy that applies to someone else is refused, with a way back
  await page.goto(`/collab/my-policies?v=${site.current.id}`);
  await expect(reader).toContainText('does not apply to you');
  await page.getByTestId('reader-close').click();
  await expect(page).toHaveURL(/\/collab\/my-policies$/);
});

test('FR-05 P138 Policy-to-Protocol Drafts: filters in the address, totals, dismiss asked on the page once after a lost answer, review needs the engine permission, refused access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const c = await company(request, 'P138');
  const [pr, cfo, dir, sys, it, emp] = ['p138-pr', 'p138-cfo', 'p138-dir', 'p138-sys', 'p138-it', 'p138-emp'];
  people(c, [[pr, ['PROCMGR'], 'Pramod Procurement'], [cfo, ['CFO'], 'Chandra CFO'], [dir, ['DIR'], 'Dina Director'], [sys, ['SYSADM'], 'Sam Admin'], [it, ['ITADM'], 'Ira IT'], [emp, ['EMP'], 'Esha Employee']]);
  const p = await policy(request, c, { roles: 'PROCMGR', user: pr, cfo, dir, title: 'Purchase policy', category: 'PROCUREMENT', approve: true });
  const clauses = [['4.1', 'CP-PROC-81', 'A purchase above five lakh needs the procurement manager'], ['4.2', 'CP-PROC-82', 'A purchase above ten lakh needs the director'], ['4.3', 'CP-PROC-83', 'A single-source purchase needs a reason']];
  for (const [clause, code, text] of clauses) {
    const r = await api(request, c, 'PROCMGR', pr, 'post', '/pol/requirements', { versionId: p.current.id, clauseRef: clause, requirementText: text, artifactType: 'CONTROL_POINT', config: { code, module: 'proc', stage: 'APPROVE', description: text, enforcement: 'EXCEPTION', rule: { field: 'amount', op: 'gt', value: 500000 }, ownerRole: 'PROCMGR' } });
    await api(request, c, 'PROCMGR', pr, 'post', `/pol/requirements/${r.id}/convert`, {});
  }
  const server = await api(request, c, 'SYSADM', sys, 'get', '/pol/drafts');
  expect(server.rows).toHaveLength(3);

  const { page } = await open(browser, info, c, 'SYSADM', sys, '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/admin/policy-drafts"]').first().click();
  const root = page.getByTestId('policy-drafts');
  await expect(root.getByRole('heading', { name: 'Policy-to-Protocol Drafts', level: 1 })).toBeVisible();
  await expect(page.getByTestId('pdr-sum-draft')).toHaveText(String(server.counts.DRAFT));
  await expect(page.getByTestId('pdr-status')).toContainText('Showing 1–3 of 3 drafts. As of');
  await expect(page.getByTestId('pdr-row')).toHaveCount(3);
  await everySize(page, root, 'p138-after');

  // filters are in the address and survive a reload
  await page.getByTestId('pdr-q').fill('single-source');
  await expect(page).toHaveURL(/\/admin\/policy-drafts\?q=single-source$/);
  await expect(page.getByTestId('pdr-row')).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('pdr-q')).toHaveValue('single-source');
  await expect(page.getByTestId('pdr-row')).toHaveCount(1);
  await page.getByTestId('pdr-type').selectOption('ALERT_RULE');
  await expect(root).toContainText('No draft matches these filters.');
  await page.getByTestId('pdr-clear-empty').click();
  await expect(page).toHaveURL(/\/admin\/policy-drafts$/);
  await expect(page.getByTestId('pdr-row')).toHaveCount(3);

  // dismiss is asked on the page; the reason is checked; a lost answer pressed again dismisses once
  const row = page.getByTestId('pdr-row').filter({ hasText: '4.3' });
  await row.getByTestId('pdr-dismiss').click();
  await expect(page.getByTestId('pdr-reason')).toBeFocused();
  await page.getByTestId('pdr-reason').fill('no');
  await page.getByTestId('pdr-dismiss-confirm').click();
  await expect(page.getByTestId('pdr-reason-error')).toHaveText('Give a reason of at least 5 characters.');
  await page.getByTestId('pdr-reason').fill('Single-source purchases are covered by the tender rule');
  await lostAnswer(page, '**/api/v1/pol/requirements/*/dismiss');
  await page.getByTestId('pdr-dismiss-confirm').click();
  await expect(page.getByTestId('pdr-error')).toContainText('No answer arrived');
  await page.getByTestId('pdr-dismiss-confirm').click();
  await expect(page.getByTestId('pdr-notice')).toContainText('clause 4.3');
  await expect(page.getByTestId('pdr-sum-dismissed')).toHaveText('1');
  await expect(row).toContainText('Dismissed');
  const after = await api(request, c, 'SYSADM', sys, 'get', '/pol/drafts');
  expect(after.counts.DISMISSED).toBe(1);
  expect(errors).toEqual([]);

  // an IT administrator sees the worklist but needs the engine's permission to review there; an employee may not open it
  const a = await open(browser, info, c, 'ITADM', it, '/admin/policy-drafts');
  await expect(a.page.getByTestId('pdr-row')).toHaveCount(3);
  const open1 = a.page.getByTestId('pdr-open').first();
  if (await open1.count()) await expect(open1).toBeDisabled();
  await expect(a.page.getByTestId('pdr-dismiss')).toHaveCount(0);
  const n = await open(browser, info, c, 'EMP', emp, '/admin/policy-drafts');
  await expect(n.page.getByText(/permission/i).first()).toBeVisible();
  expect((await api(request, c, 'EMP', emp, 'get', '/pol/drafts', undefined, false)).status()).toBe(403);
});
