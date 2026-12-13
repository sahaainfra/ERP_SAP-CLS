// Parts 29.07–29.08 (briefs P744–P746): retention & archival, help & support and the support desk at 1280, 768 and 360 px, with the IT
// administrator and an independent maker-checker for each.
import { test, expect } from '@playwright/test';
import { db, open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { azWorld } from './az-fixture.js';

// P744 SYSADM (maker of policies and jobs), the auditor (checker of jobs, maker of holds and disposals), the director (checker of disposals and
// erasures), IT read-only; HRMGR is refused: the figures and their table equal to the server, an untouched policy said and nothing saved, a
// policy archived after its retention, the job's reason, a reject without a comment, a job decided meanwhile (409, Reload), an untouched
// hold, a hold on a record that does not exist, a hold sent twice after a lost answer made once, a release without a reason, the archive's
// scope and a search with nothing, a missing record, the disposal and erasure checks, an erasure refused by its checks, a certificate's outcome.
// P745 the site engineer raises and follows (SE); X-CLI is refused: each step checked on Next, a send retried after a lost answer raising
// one ticket, a missing ticket, the list's scope, a reply without text, a cancel asked first and kept, a rating without stars, the search's
// minimum, a search with nothing, a missing article, the guide links at 44 px.
// P746 the support team (ITADM, and the second ITADM as the other agent); AUD is refused: the figures equal to the server, past SLA first, the
// table's groups adding up to the open tickets, a drill to a status, a filter with nothing, nothing assigned, a missing ticket, a resolve
// without text, a ticket resolved meanwhile (409, Reload), the correction checks and the correction sent, the article checks and saved.
const small = (page, root) => page.getByTestId(root).locator(':is(button, a, select, input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, summary):visible')
  .evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => n.outerHTML.slice(0, 90)));
const noOverflow = (page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const worlds = {};
const worldOf = async (request, info) => { const w = await (worlds[info.project.name] ??= azWorld(request, `z${info.project.name[0]}${Date.now().toString(36).slice(-5)}`)); w.bind(request); return w; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role.split('#')[0], w.u(role), path);
const linked = async (page, info, href, n) => { await expect((await menu(page)).locator(`a[href="${href}"]`)).toHaveCount(n); if (info.project.name !== 'desktop') await page.keyboard.press('Escape'); };
const refused = async (browser, info, w, role, path) => {
  const { page, context } = await as(browser, info, w, role, path);
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await linked(page, info, path, 0);
  await context.close();
};
/** The first POST to `path` reaches the server, but its answer is lost on the way back (the person sees a failure and sends again). */
const loseFirstAnswer = async (page, path) => {
  let lost = false;
  await page.route(`**/api/v1${path}`, async (r) => { if (r.request().method() === 'POST' && !lost) { lost = true; await r.fetch(); await r.abort('internetdisconnected'); } else await r.continue(); });
};
const count = (sql, ...p) => { const d = db(); try { return d.prepare(sql).get(...p).n; } finally { d.close(); } };

test('FR-01 FR-02 FR-04 FR-05 BR-01 P744 retention & archival: figures, policy, job, holds, archive, disposal and erasure checks', async ({ browser, request }, info) => {
  test.setTimeout(Number(process.env.P744_TIMEOUT ?? 300_000));
  const w = await worldOf(request, info);
  const rep = await w.json('SYSADM', 'GET', '/admin/archive/report');
  const sys = await as(browser, info, w, 'SYSADM', '/admin/archive');
  const page = sys.page; const errors = watch(page);
  await linked(page, info, '/admin/archive', 1);
  // the figures: scope and as-of, each with its definition; the table's totals are the tiles and the server's
  await expect(page.getByTestId('arc-asof')).toContainText('This company · as of');
  const sum = (k) => rep.rows.reduce((a, r) => a + r[k], 0);
  await expect(page.getByTestId('arc-k-archived')).toContainText(String(sum('archived')));
  await expect(page.getByTestId('arc-k-holds')).toContainText(String(sum('held') + rep.projectHolds));
  await expect(page.getByTestId('arc-k-holds')).toContainText('never archived or disposed');
  await page.getByTestId('arc-figures').locator('summary').click();
  await expect(page.getByTestId('arc-t-archived')).toHaveText(String(sum('archived')));
  await expect(page.getByTestId('arc-t-held')).toHaveText(String(sum('held') + rep.projectHolds));
  await expect(page.locator('[data-testid="arc-figures-table"] tr[data-class="site.dpr"]')).toContainText('12 months · 8 years');
  await expect(page.locator('#arc-tab-policies')).toHaveAttribute('aria-controls', 'arc-panel');
  await expect(page.getByTestId('arc-policies-scope')).toContainText('4 record classes of this company · 1 with a policy.');
  // an untouched policy is said, linked to its fields, and nothing is saved
  const jc = page.locator('[data-testid="arc-policy"][data-class="fin.journal"]');
  await jc.getByTestId('arc-save-policy').click();
  const pe = jc.getByTestId('arc-policy-errors');
  await expect(pe).toBeFocused();
  await expect(pe).toContainText('Give the months after its date as a whole number from 0 to 600.');
  await expect(pe).toContainText('Give the legal basis in at least 5 characters.');
  await expect(jc.locator('#arc-b-fin\\.journal')).toHaveAttribute('aria-invalid', 'true');
  expect(count("SELECT COUNT(*) AS n FROM arc_policies WHERE company_id = ? AND record_class = 'fin.journal'", w.c)).toBe(0);
  // archived after its retention ends: said, with what was typed kept
  await jc.locator('#arc-m-fin\\.journal').fill('120');
  await jc.locator('#arc-y-fin\\.journal').fill('8');
  await jc.locator('#arc-b-fin\\.journal').fill('Income-tax Act: books kept eight years');
  await jc.getByTestId('arc-save-policy').click();
  await expect(pe).toContainText('at most 96 months');
  await expect(jc.locator('#arc-b-fin\\.journal')).toHaveValue('Income-tax Act: books kept eight years');
  await jc.locator('#arc-m-fin\\.journal').fill('24');
  await jc.getByTestId('arc-save-policy').click();
  await expect(jc.getByTestId('arc-policy-notice')).toHaveText('Saved the policy of Journals: archived 24 months after its date, kept 8 years, then review.');
  await expect(jc).toContainText('Policy set');
  // the job: the preview says its count and cut-off; an untouched reason is said and nothing is sent
  const jobs = count('SELECT COUNT(*) AS n FROM arc_jobs WHERE company_id = ?', w.c);
  await page.getByTestId('arc-tab-jobs').click();
  await page.getByTestId('arc-preview').click();
  await expect(page.getByTestId('arc-preview-result')).toContainText('1 record(s) are due; 1 on legal hold will be skipped. Cut-off: dated on or before');
  await page.getByTestId('arc-create-job').click();
  await expect(page.getByTestId('arc-job-errors')).toBeFocused();
  await expect(page.getByTestId('arc-job-errors')).toContainText('Give the reason in at least 5 characters.');
  expect(count('SELECT COUNT(*) AS n FROM arc_jobs WHERE company_id = ?', w.c)).toBe(jobs);
  await noOverflow(page);
  expect(await small(page, 'arc-page')).toEqual([]);
  expect(errors).toEqual([]);
  await sys.context.close();

  // the auditor: a reject without a comment is said; a job decided meanwhile is 409 and offers Reload
  const aud = await as(browser, info, w, 'AUD', '/admin/archive?tab=jobs');
  const ap = aud.page; const audErrors = watch(ap);
  await expect(ap.getByTestId('arc-jobs-scope')).toContainText('· 1 waiting for your approval.');
  const job = ap.getByTestId('arc-job').filter({ hasText: `#${w.job2.id}` });
  await job.getByTestId('arc-reject').click();
  await expect(job.getByTestId('arc-act-errors')).toBeFocused();
  await expect(job.getByTestId('arc-act-errors')).toContainText('Write a comment of at least 5 characters to reject.');
  await w.json('AUD', 'POST', `/admin/archive/jobs/${w.job2.id}/act`, { action: 'approve' });
  await job.getByTestId('arc-approve').click();
  await expect(job.getByTestId('arc-act-errors')).toContainText('The job is not waiting for approval.');
  await job.getByTestId('arc-reload').click();
  await expect(job).toContainText('Done');
  await expect(job.getByTestId('arc-approve')).toHaveCount(0);
  // holds: untouched, a record that does not exist (on its field, values kept), then a hold whose answer is lost, sent again: one hold
  await ap.getByTestId('arc-tab-holds').click();
  await ap.getByTestId('arc-hold').click();
  const he = ap.getByTestId('arc-hold-errors');
  await expect(he).toBeFocused();
  await expect(he).toContainText('Give the record id as a whole number.');
  await expect(he).toContainText('Give the reason in at least 5 characters.');
  await ap.getByRole('combobox', { name: 'Hold on' }).selectOption('site.dpr');
  await ap.locator('#arc-h-id').fill('99999999');
  await ap.locator('#arc-h-reason').fill('Audit query on the 2016 progress');
  await ap.getByTestId('arc-hold').click();
  await expect(he).toContainText('That record does not exist.');
  await expect(ap.locator('#arc-h-id')).toHaveAttribute('aria-invalid', 'true');
  await expect(ap.locator('#arc-h-reason')).toHaveValue('Audit query on the 2016 progress');
  await ap.locator('#arc-h-id').fill(String(w.dprs[3].id));
  await loseFirstAnswer(ap, '/admin/archive/holds');
  await ap.getByTestId('arc-hold').click();
  await expect(he).toBeVisible();
  await expect(ap.locator('#arc-h-id')).toHaveValue(String(w.dprs[3].id));
  await ap.getByTestId('arc-hold').click();
  await expect(ap.getByTestId('arc-hold-notice')).toHaveText(`Placed a legal hold on Daily progress reports: ${w.dprs[3].no}.`);
  await ap.unroute('**/api/v1/admin/archive/holds');
  expect(count("SELECT COUNT(*) AS n FROM arc_holds WHERE company_id = ? AND entity = 'site_dprs' AND entity_id = ?", w.c, w.dprs[3].id)).toBe(1);
  await expect(ap.getByTestId('arc-holds-scope')).toContainText('2 active legal hold(s) of this company.');
  const hold = ap.getByTestId('arc-holdrow').filter({ hasText: w.dprs[3].no });
  await hold.getByTestId('arc-release').click();
  await expect(hold.getByTestId('arc-release-errors')).toContainText('Give the reason for the release in at least 5 characters.');
  // disposal and erasure: untouched forms said; an active employee refused by the checks; a former one sent to the director
  await ap.getByTestId('arc-tab-disposal').click();
  await ap.getByTestId('arc-propose-send').click();
  await expect(ap.getByTestId('arc-propose-errors')).toContainText('Give the reason in at least 5 characters.');
  await ap.getByTestId('arc-erase-send').click();
  const ee = ap.getByTestId('arc-erase-errors');
  await expect(ee).toBeFocused();
  for (const m of ['Give the employee id as a whole number.', 'Say how and when the request was received', 'Give the reason in at least 5 characters.']) await expect(ee).toContainText(m);
  await ap.locator('#arc-e-id').fill(String(w.active));
  await ap.locator('#arc-e-basis').fill('E-mail of 2 December 2026');
  await ap.locator('#arc-e-reason').fill('The person asks for erasure');
  await ap.getByTestId('arc-erase-send').click();
  await expect(ap.getByTestId('arc-disposal-notice')).toContainText(`Refused by the checks for ${w.T}-A1`);
  await expect(ap.getByTestId('arc-disposal-notice')).toContainText('No longer employed');
  await ap.locator('#arc-e-id').fill(String(w.former));
  await ap.locator('#arc-e-basis').fill('Letter of 1 December 2026');
  await ap.locator('#arc-e-reason').fill('The former employee asks for erasure');
  await ap.getByTestId('arc-erase-send').click();
  await expect(ap.getByTestId('arc-disposal-notice')).toHaveText(`The checks passed: the erasure of ${w.T}-F1 Employee ${w.T}-F1 waits for a director.`);
  await noOverflow(ap);
  expect(await small(ap, 'arc-page')).toEqual([]);
  expect(audErrors).toEqual([]);
  await aud.context.close();

  // IT reads the archive: its scope, a search with nothing (Show all), a record that does not exist, a record read-only
  const all = await w.json('ITADM', 'GET', '/admin/archive/records');
  const it = await as(browser, info, w, 'ITADM', '/admin/archive?tab=records&q=NOPE');
  await expect(it.page.getByTestId('empty-state')).toContainText('Nothing archived matches "NOPE"');
  await it.page.getByTestId('arc-show-all').click();
  await expect(it.page.getByTestId('arc-records-scope')).toHaveText(`Showing ${all.rows.length} of ${all.total} archived record(s) of this company, newest first.`);
  await it.page.goto('/admin/archive?tab=records&record=99999999');
  await expect(it.page.getByTestId('ai-missing')).toContainText('That archived record does not exist');
  await it.page.getByTestId('ai-missing').getByRole('button', { name: 'Back to the archive' }).click();
  await it.page.getByTestId('arc-open').first().click();
  await expect(it.page.getByTestId('arc-view')).toContainText('Read-only');
  await expect(it.page.getByTestId('arc-view').locator('caption')).toContainText('The record as archived');
  await expect(it.page.getByTestId('arc-policies-scope').or(it.page.getByTestId('arc-records-scope'))).toBeVisible();
  await noOverflow(it.page);
  expect(await small(it.page, 'arc-page')).toEqual([]);
  await it.context.close();

  // the director: a reject without a comment is said; the disposal approved; its certificate says it was saved
  const dir = await as(browser, info, w, 'DIR', '/admin/archive?tab=disposal');
  const dp = dir.page;
  const disposal = dp.getByTestId('arc-disposal').filter({ hasText: `#${w.disposal.id}` });
  await disposal.getByTestId('arc-reject').click();
  await expect(disposal.getByTestId('arc-act-errors')).toContainText('Write a comment of at least 5 characters to reject.');
  await disposal.getByTestId('arc-approve').click();
  await expect(dp.getByTestId('arc-disposal-notice')).toHaveText(`Approved Daily progress reports #${w.disposal.id}.`);
  const dl = dp.waitForEvent('download');
  await disposal.getByTestId('arc-cert').click();
  await dl;
  await expect(dp.getByTestId('arc-cert-outcome')).toContainText('as a PDF.');
  await noOverflow(dp);
  expect(await small(dp, 'arc-page')).toEqual([]);
  await dir.context.close();
  await refused(browser, info, w, 'HRMGR', '/admin/archive');
});

test('FR-01 FR-03 FR-05 P745 help & support: the wizard checked, one ticket after a lost answer, missing records, reply, cancel, rating, search', async ({ browser, request }, info) => {
  test.setTimeout(Number(process.env.P744_TIMEOUT ?? 300_000));
  const w = await worldOf(request, info);
  const se = await as(browser, info, w, 'SE', '/help');
  const page = se.page; const errors = watch(page);
  await linked(page, info, '/help', 1);
  await expect(page.locator('#hd-tab-raise')).toHaveAttribute('aria-controls', 'hd-panel');
  // each step checked on Next, linked to its field, with what was typed kept
  await page.getByTestId('hd-next').click();
  const re = page.getByTestId('hd-raise-errors');
  await expect(re).toBeFocused();
  await expect(re).toContainText('Say in one line what went wrong, in at least 5 characters.');
  await expect(page.locator('#hd-subject')).toHaveAttribute('aria-invalid', 'true');
  await page.locator('#hd-subject').fill(`Gate pass print is blank ${w.T}`);
  await page.getByTestId('hd-next').click();
  await page.getByTestId('hd-next').click();
  await expect(re).toContainText('Describe what you did, what you expected and what happened, in at least 10 characters.');
  await page.getByTestId('hd-raise-form').getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('#hd-subject')).toHaveValue(`Gate pass print is blank ${w.T}`);
  await page.getByTestId('hd-next').click();
  await page.locator('#hd-desc').fill('Printing a gate pass gives a blank page since Monday.');
  await page.getByTestId('hd-next').click();
  await expect(page.getByTestId('hd-review')).toContainText(`"Gate pass print is blank ${w.T}"`);
  // limited connectivity: the answer is lost; sent again, the same draft raises one ticket
  await loseFirstAnswer(page, '/admin/help/tickets');
  await page.getByTestId('hd-submit').click();
  await expect(re).toBeVisible();
  await expect(page.getByTestId('hd-review')).toContainText(`"Gate pass print is blank ${w.T}"`);
  await page.getByTestId('hd-submit').click();
  await expect(page.getByTestId('hd-raised')).toContainText('raised');
  await page.unroute('**/api/v1/admin/help/tickets');
  expect(count('SELECT COUNT(*) AS n FROM hd_tickets WHERE company_id = ? AND subject = ?', w.c, `Gate pass print is blank ${w.T}`)).toBe(1);
  await noOverflow(page);
  expect(await small(page, 'hd-page')).toEqual([]);

  // a ticket that does not exist; the list says its scope
  const mine = await w.json('SE', 'GET', '/admin/help/tickets?scope=mine');
  await page.goto('/help?tab=mine&ticket=99999999');
  await expect(page.getByTestId('ai-missing')).toContainText('That ticket does not exist');
  await page.getByTestId('ai-missing').getByRole('button', { name: 'Back to the list' }).click();
  const open = mine.rows.filter((k) => ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_USER'].includes(k.status)).length;
  await expect(page.getByTestId('hd-mine-scope')).toHaveText(`Showing ${mine.rows.length} of ${mine.total} ticket(s) you raised · ${open} open.`);
  // a reply without text; a cancel asked first and kept
  await page.goto(`/help?tab=mine&ticket=${w.t1.id}`);
  const tk = page.getByTestId('hd-ticket');
  await tk.getByTestId('hd-comment').click();
  await expect(tk.getByTestId('hd-ticket-errors')).toContainText('Write your reply (at least 2 characters).');
  await tk.getByTestId('hd-cancel').click();
  await expect(tk.getByTestId('hd-cancel-confirm')).toContainText(`Cancel ${w.t1.ticketNo}?`);
  await tk.getByRole('button', { name: 'Keep it' }).click();
  await expect(tk.getByTestId('hd-cancel-confirm')).toHaveCount(0);
  expect((await w.json('SE', 'GET', `/admin/help/tickets/${w.t1.id}`)).status).toBe('NEW');
  // a rating without stars, then four
  await page.goto(`/help?tab=mine&ticket=${w.t3.id}`);
  await page.getByTestId('hd-send-rating').click();
  await expect(page.getByTestId('hd-ticket-errors')).toContainText('Choose 1 to 5 stars.');
  await page.getByRole('radio', { name: '4 stars' }).click();
  await page.getByTestId('hd-send-rating').click();
  await expect(page.getByTestId('hd-notice')).toHaveText(`Thank you: ${w.t3.ticketNo} is rated and closed.`);
  await noOverflow(page);
  expect(await small(page, 'hd-page')).toEqual([]);
  // the knowledge base: a one-letter search, a search with nothing (every article), a missing article
  await page.goto('/help?tab=kb');
  await expect(page.getByTestId('hd-kb-scope')).toHaveText('1 published article(s).');
  await page.getByLabel('Search the knowledge base').fill('z');
  await page.getByTestId('hd-kb-search').click();
  await expect(page.getByTestId('hd-kb-errors')).toContainText('Type at least 2 characters to search.');
  await page.getByLabel('Search the knowledge base').fill('zzzzqq');
  await page.getByTestId('hd-kb-search').click();
  await expect(page.getByTestId('empty-state')).toContainText('No article matches "zzzzqq"');
  await page.getByTestId('hd-kb-all').click();
  await expect(page.getByTestId('hd-kb')).toContainText('Raising a good ticket');
  await page.goto(`/help?tab=kb&article=${w.draftArticle}`);
  await expect(page.getByTestId('ai-missing')).toContainText('That article does not exist');
  // the guide's task links are 44 px
  await page.goto('/help?tab=guide&role=SE');
  await expect(page.getByTestId('hd-guide-tasks').locator('a').first()).toBeVisible();
  await noOverflow(page);
  expect(await small(page, 'hd-page')).toEqual([]);
  expect(errors).toEqual([]);
  await se.context.close();
  await refused(browser, info, w, 'X-CLI', '/help');
});

test('FR-01 FR-02 FR-05 BR-01 P746 support desk: figures equal to the server, drill, queue filters, missing ticket, a stale resolve, correction and article checks', async ({ browser, request }, info) => {
  test.setTimeout(Number(process.env.P744_TIMEOUT ?? 300_000));
  const w = await worldOf(request, info);
  const d = await w.json('ITADM', 'GET', '/admin/help/dashboard');
  const it = await as(browser, info, w, 'ITADM', '/admin/support?tab=dashboard');
  const page = it.page; const errors = watch(page);
  await linked(page, info, '/admin/support', 1);
  // the figures: scope and as-of; past SLA first; each group adds up to the open tickets; the table equals the server
  await expect(page.getByTestId('hd-asof')).toContainText('This company · as of');
  await expect(page.getByTestId('hd-kpis').locator('[data-testid^="hd-k-"]').first()).toHaveAttribute('data-testid', 'hd-k-breached');
  await expect(page.getByTestId('hd-k-breached')).toContainText(String(d.breached));
  await expect(page.getByTestId('hd-k-open')).toContainText(String(d.open));
  if (d.avgRating == null) await expect(page.getByTestId('hd-k-csat')).toContainText('no rating in 30 days');
  await page.getByTestId('hd-figures').locator('summary').click();
  for (const k of ['byPriority', 'byStatus', 'byCategory', 'byTeam']) await expect(page.getByTestId(`hd-t-${k}`)).toHaveText(String(d.open));
  // the drill to a status opens the queue with that status
  const fresh = d.byStatus.find((r) => r.key === 'NEW');
  await page.getByTestId('hd-byStatus').getByRole('link', { name: `New: ${fresh.n}` }).click();
  await expect(page.getByTestId('hd-queue-scope')).toContainText(`Showing ${fresh.n} of ${fresh.n} ticket(s) · Open tickets · New`);
  // the queue: a team with nothing (Show all), past SLA only
  await page.goto('/admin/support?team=IT_SUPPORT');
  await expect(page.getByTestId('empty-state')).toContainText('No ticket matches these filters');
  await page.getByTestId('hd-queue-all').click();
  await expect(page.getByTestId('hd-queue-scope')).toContainText(`Showing ${d.open} of ${d.open} ticket(s) · Open tickets`);
  await page.getByLabel('Past SLA only').check();
  await expect(page.getByTestId('hd-queuerow')).toHaveCount(d.breached);
  await expect(page.getByTestId('hd-queuerow').first()).toContainText(w.t4.ticketNo);
  // the other agent has nothing assigned yet
  const two = await as(browser, info, w, 'ITADM#2', '/admin/support?scope=assigned');
  await expect(two.page.getByTestId('empty-state')).toContainText('Nothing is assigned to you');
  await two.context.close();
  // a ticket that does not exist
  await page.goto('/admin/support?ticket=99999999');
  await expect(page.getByTestId('ai-missing')).toContainText('That ticket does not exist');
  // a resolve without text; a ticket resolved meanwhile by the other agent: 409, the text kept, then Reload
  await page.goto(`/admin/support?ticket=${w.t1.id}`);
  const tk = page.getByTestId('hd-ticket');
  await tk.getByTestId('hd-resolve').click();
  await expect(tk.getByTestId('hd-ticket-errors')).toBeFocused();
  await expect(tk.getByTestId('hd-ticket-errors')).toContainText('Write the resolution in at least 5 characters.');
  await w.json('ITADM#2', 'POST', `/admin/help/tickets/${w.t1.id}/act`, { action: 'resolve', resolution: 'Cleared the browser cache of the site PC.' });
  await tk.locator('[id^="hd-note-"]').fill('The approvals service was restarted.');
  await tk.getByTestId('hd-resolve').click();
  await expect(tk.getByTestId('hd-ticket-errors')).toContainText('The ticket is resolved.');
  await expect(tk.locator('[id^="hd-note-"]')).toHaveValue('The approvals service was restarted.');
  await tk.getByTestId('hd-reload').click();
  await expect(tk).toContainText('Cleared the browser cache of the site PC.');
  await expect(tk.getByTestId('hd-resolve')).toHaveCount(0);
  await noOverflow(page);
  expect(await small(page, 'sd-page')).toEqual([]);
  // the correction on the overdue ticket: untouched, a table not in lower case, then sent to its owner
  await page.goto(`/admin/support?ticket=${w.t4.id}`);
  const cf = page.getByTestId('hd-correction-form');
  await cf.locator('summary').click();
  await cf.getByTestId('hd-send-correction').click();
  const ce = cf.getByTestId('hd-correction-errors');
  await expect(ce).toBeFocused();
  for (const m of ['Give the table in lower case', 'Give the record id.', 'Give the record\'s reference', 'Name the field to correct.', 'Give the correct value.', 'Give the reason in at least 5 characters.']) await expect(ce).toContainText(m);
  await expect(cf.locator('#hd-c-mod')).toHaveAccessibleDescription('Approved by ACCMGR, then the auditor.');
  await cf.locator('#hd-c-ent').fill('Fin Journals');
  await cf.locator('#hd-c-id').fill('1');
  await cf.locator('#hd-c-ref').fill(`JV-${w.T}-1`);
  await cf.locator('#hd-c-field').fill('narration');
  await cf.locator('#hd-c-new').fill('Bank charges of November');
  await cf.locator('#hd-c-why').fill('The narration names the wrong month');
  await cf.getByTestId('hd-send-correction').click();
  await expect(ce).toContainText('Give the table in lower case');
  await expect(cf.locator('#hd-c-new')).toHaveValue('Bank charges of November');
  await cf.locator('#hd-c-ent').fill('fin_journals');
  await cf.getByTestId('hd-send-correction').click();
  await expect(cf.getByTestId('hd-correction-notice')).toHaveText(`Sent the correction of JV-${w.T}-1 to its owner (ACCMGR) for approval.`);
  expect(count("SELECT COUNT(*) AS n FROM hd_corrections WHERE company_id = ? AND ticket_id = ? AND owner_role = 'ACCMGR'", w.c, w.t4.id)).toBe(1);
  // the corrections say their scope
  const cs = await w.json('ITADM', 'GET', '/admin/help/corrections');
  await page.goto('/admin/support?tab=corrections');
  await expect(page.getByTestId('hd-corrections-scope')).toContainText(`${cs.rows.length} correction(s) you may see`);
  // the article editor: untouched, a route and an announcement that ends before it starts, then saved
  await page.goto('/admin/support?tab=articles');
  await page.getByTestId('hd-save-article').click();
  const ae = page.getByTestId('hd-article-errors');
  await expect(ae).toBeFocused();
  await expect(ae).toContainText('Give a title of at least 3 characters.');
  await expect(ae).toContainText('Write the text (at least 3 characters).');
  await page.locator('#hd-a-kind').selectOption('ANNOUNCEMENT');
  await page.locator('#hd-a-title').fill('Payroll freeze');
  await page.locator('#hd-a-body').fill('Payroll inputs close on the 25th.');
  await page.locator('#hd-a-routes').fill('Site DPRs');
  await page.locator('#hd-a-from').fill('2026-12-20T10:00');
  await page.locator('#hd-a-to').fill('2026-12-19T10:00');
  await page.getByTestId('hd-save-article').click();
  await expect(ae).toContainText('"Site" is not a page route');
  await expect(ae).toContainText('The announcement ends after it starts.');
  await page.locator('#hd-a-routes').fill('/pay');
  await page.locator('#hd-a-to').fill('2026-12-26T10:00');
  await page.getByTestId('hd-save-article').click();
  await expect(page.getByTestId('hd-article-notice')).toHaveText('Saved "Payroll freeze" (version 1, Published).');
  await noOverflow(page);
  expect(await small(page, 'sd-page')).toEqual([]);
  expect(errors).toEqual([]);
  await it.context.close();
  await refused(browser, info, w, 'AUD', '/admin/support');
});
