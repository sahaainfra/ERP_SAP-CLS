// Parts 29.04–29.06 (briefs P741–P743): template packs and bulk entry, the migration cockpit and backup & DR at 1280, 768 and 360 px, with
// the IT administrator and an independent maker-checker for each.
import { test, expect } from '@playwright/test';
import { db, open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { ayWorld } from './ay-fixture.js';

// P741 IT (ITADM) for the packs, the preparer (HRMGR) and the independent checker (the second HR manager), the auditor (AUD) for every batch;
// FINEX is refused: pack scope, the publish check, a pack download's outcome, an untouched save said and nothing made, a submit without a
// reason with rows still in error, the row check lost and checked again with what was typed kept, a stale save with Reload, a missing
// batch, a return without a comment then with one, a cancel asked first, a status filter with nothing in it, the auditor's count.
// P742 the migration lead (ITADM) and the object's owner (HRMGR), the accounts owner (ACCMGR); SE is refused: the as-of line, the figures
// equal to the server and their table with the lanes, the owner's sign-off first and drilled to, a return without a comment then a sign-off,
// a load's checks with the extract kept, a duplicate code, the cut-over checks, the cut-over planned and its close asked first.
// P743 IT (ITADM) and the second IT administrator (the checker), the auditor read-only; PM and HRMGR are refused: the as-of line and the
// targets, a monitor check lost then run, a restore refused without a comment then with one, the request checks, a duplicate request kept
// typed, a test report's outcome, a filter with nothing in it.
const small = (page, root) => page.getByTestId(root).locator(':is(button, a, select, input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, summary):visible')
  .evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => n.outerHTML.slice(0, 90)));
const noOverflow = (page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const worlds = {};
const worldOf = async (request, info) => { const w = await (worlds[info.project.name] ??= ayWorld(request, `y${info.project.name[0]}${Date.now().toString(36).slice(-5)}`)); w.bind(request); return w; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role.split('#')[0], w.u(role), path);
const refused = async (browser, info, w, role, path, href) => {
  const { page, context } = await as(browser, info, w, role, path);
  await expect(page.getByTestId('no-permission')).toBeVisible();
  const nav = await menu(page);
  await expect(nav.locator(`a[href="${href}"]`)).toHaveCount(0);
  await context.close();
};

test('FR-02 BR-01 P741 bulk entry: packs, an untouched save, rows in error, a lost check, a stale save, a missing batch, return, cancel, filter, scope', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  // IT: the packs say what they hold; publishing without notes is said and focused; a download says its outcome
  const it = await as(browser, info, w, 'ITADM', '/admin/bulk');
  const errors = watch(it.page);
  await expect((await menu(it.page)).locator('a[href="/admin/bulk"]')).toHaveCount(1);
  if (info.project.name === 'mobile') await it.page.keyboard.press('Escape');
  const packs = await w.json('ITADM', 'GET', '/admin/bulk/packs');
  const importable = packs.rows.reduce((n, p) => n + p.templates.filter((y) => y.canImport).length, 0);
  await expect(it.page.getByTestId('bk-scope')).toContainText(`${packs.rows.length} template pack(s) of this company · ${importable} template(s) you may import`);
  await expect(it.page.locator('#bk-tab-packs')).toHaveAttribute('aria-controls', 'bk-panel');
  await expect(it.page.locator('#bk-panel')).toHaveAttribute('role', 'tabpanel');
  const first = it.page.getByTestId('bk-pack').first();
  await first.locator('summary').filter({ hasText: 'Publish a new version' }).click();
  await first.getByTestId('bk-publish').click();
  await expect(first.getByTestId('bk-pub-errors')).toBeFocused();
  await expect(first.getByTestId('bk-pub-errors')).toContainText('Say what changed in at least 5 characters.');
  const dl = it.page.waitForEvent('download');
  await first.getByTestId('bk-download').click();
  await dl;
  await expect(it.page.getByTestId('bk-dl-outcome')).toContainText('as a ZIP of Excel templates');
  await noOverflow(it.page);
  expect(await small(it.page, 'bk-page')).toEqual([]);
  expect(errors).toEqual([]);
  await it.context.close();

  // the preparer: an untouched save is said (title and rows) and makes nothing
  const before = (await w.json('HRMGR', 'GET', '/admin/bulk/batches')).total;
  const hr = await as(browser, info, w, 'HRMGR', '/admin/bulk?tab=workspace&template=ORG_DESIGNATION&pack=masters');
  const page = hr.page; const hrErrors = watch(page);
  await expect(page.getByTestId('bk-ws-scope')).toContainText('nothing is saved until you save the draft');
  await page.getByTestId('bk-save').click();
  await expect(page.getByTestId('bk-form-errors')).toBeFocused();
  await expect(page.getByTestId('bk-form-errors')).toContainText('Give the batch a title of at least 3 characters.');
  await expect(page.getByTestId('bk-form-errors')).toContainText('Type or paste at least one row into the grid.');
  expect((await w.json('HRMGR', 'GET', '/admin/bulk/batches')).total).toBe(before);

  // the draft with two rows in error: a submit without a reason says both, and links to the first bad cell
  await page.goto(`/admin/bulk?tab=workspace&batch=${w.draft}`);
  await expect(page.getByTestId('bk-summary')).toContainText('3 rows · 2 with errors');
  await page.getByTestId('bk-submit').click();
  const fe = page.getByTestId('bk-form-errors');
  await expect(fe).toBeFocused();
  await expect(fe).toContainText('Give the reason for the batch in at least 5 characters.');
  await expect(fe).toContainText('2 row(s) still have errors');
  await expect(page.locator('#bk-1-code')).toHaveAttribute('aria-invalid', 'true');
  // limited connectivity: the row check could not run; the cell keeps what was typed and is checked again
  await page.route('**/api/v1/admin/bulk/check', (r) => r.abort('internetdisconnected'));
  await page.locator('#bk-1-code').fill(`${w.T}-FT`);
  await expect(page.getByTestId('bk-check-failed')).toBeVisible();
  await expect(page.locator('#bk-1-code')).toHaveValue(`${w.T}-FT`);
  await page.unroute('**/api/v1/admin/bulk/check');
  await page.getByTestId('bk-check-again').click();
  await expect(page.getByTestId('bk-summary')).toContainText('3 rows · 1 with errors');
  // a conflicting version: the batch is changed elsewhere; the save says so, keeps the title typed, and Reload brings the new version
  const now = await w.json('HRMGR', 'GET', `/admin/bulk/batches/${w.draft}`);
  await w.json('HRMGR', 'PUT', `/admin/bulk/batches/${w.draft}`, { templateCode: 'ORG_DESIGNATION', packCode: 'masters', title: 'Designations for the new region (edited)', rows: now.data, version: now.rowVersion });
  await page.locator('#bk-title').fill('Designations for the new region, second pass');
  await page.getByTestId('bk-save').click();
  await expect(fe).toContainText('changed meanwhile');
  await expect(page.locator('#bk-title')).toHaveValue('Designations for the new region, second pass');
  await page.getByTestId('bk-reload').click();
  await expect(page.locator('#bk-title')).toHaveValue('Designations for the new region (edited)');
  await expect(page.getByTestId('bk-form-errors')).toHaveCount(0);
  await noOverflow(page);
  expect(await small(page, 'bk-page')).toEqual([]);
  // a batch that does not exist is said as missing (not the template picker)
  await page.goto('/admin/bulk?tab=workspace&batch=99999999');
  await expect(page.getByTestId('ai-missing')).toContainText('That batch does not exist');
  expect(hrErrors).toEqual([]);

  // the independent checker: a return without a comment is said; with one it is returned
  const sent = await w.json('HRMGR', 'GET', `/admin/bulk/batches/${w.sent}`);
  const chk = await as(browser, info, w, 'HRMGR#2', '/admin/bulk?tab=batches&scope=approve');
  const card = chk.page.getByTestId('bk-batch-card').filter({ hasText: sent.docNo });
  await card.getByTestId('bk-return').click();
  await expect(card.getByTestId('bk-act-errors')).toBeFocused();
  await expect(card.getByTestId('bk-act-errors')).toContainText('Write a comment of at least 5 characters');
  await card.getByLabel('Comment').fill('Grade G6 is not used at the depot');
  await card.getByTestId('bk-return').click();
  await expect(chk.page.getByTestId('bk-b-notice')).toHaveText(`Returned ${sent.docNo} to the preparer.`);
  expect((await w.json('HRMGR', 'GET', `/admin/bulk/batches/${w.sent}`)).status).toBe('RETURNED');
  await noOverflow(chk.page);
  expect(await small(chk.page, 'bk-page')).toEqual([]);
  await chk.context.close();

  // the preparer cancels the returned batch: asked first, kept, then cancelled
  await page.goto('/admin/bulk?tab=batches');
  const mine = page.getByTestId('bk-batch-card').filter({ hasText: sent.docNo });
  await mine.getByTestId('bk-cancel').click();
  await expect(mine.getByTestId('bk-cancel-confirm')).toContainText(`Cancel ${sent.docNo}?`);
  await mine.getByRole('button', { name: 'Keep it' }).click();
  await expect(mine.getByTestId('bk-cancel-confirm')).toHaveCount(0);
  expect((await w.json('HRMGR', 'GET', `/admin/bulk/batches/${w.sent}`)).status).toBe('RETURNED');
  await mine.getByTestId('bk-cancel').click();
  await mine.getByTestId('bk-cancel-yes').click();
  await expect(page.getByTestId('bk-b-notice')).toHaveText(`Cancelled ${sent.docNo}. Nothing was imported.`);
  // no data: a status with no batch is said as such, and offers every batch
  await page.goto('/admin/bulk?tab=batches&status=IMPORTED');
  await expect(page.getByTestId('empty-state')).toContainText('No batch is Imported');
  await page.getByTestId('bk-show-all').click();
  await expect(page.getByTestId('bk-batches')).toBeVisible();
  await hr.context.close();

  // the auditor sees every batch of the company: the count equals the server's
  const all = await w.json('AUD', 'GET', '/admin/bulk/batches?scope=all');
  const aud = await as(browser, info, w, 'AUD', '/admin/bulk?tab=batches&scope=all');
  await expect(aud.page.getByTestId('bk-b-scope')).toHaveText(`Showing ${all.rows.length} of ${all.total} batch(es) · All batches · status All.`);
  await aud.context.close();
  await refused(browser, info, w, 'FINEX', '/admin/bulk', '/admin/bulk');
});

test('FR-01 FR-03 BR-01 P742 migration: figures and table equal to the server, the owner’s sign-off, load and plan checks, the cut-over checks and close', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const board = await w.json('ITADM', 'GET', '/admin/migration');
  const it = await as(browser, info, w, 'ITADM', '/admin/data-migration');
  const page = it.page; const errors = watch(page);
  await expect((await menu(page)).locator('a[href="/admin/data-migration"]')).toHaveCount(1);
  if (info.project.name === 'mobile') await page.keyboard.press('Escape');
  await expect(page.getByTestId('mig-asof')).toContainText('Whole company · as of');
  await expect(page.getByTestId('mig-k-objects')).toContainText(String(board.totals.objects));
  await expect(page.getByTestId('mig-k-signed')).toContainText(String(board.totals.signedOff));
  await page.getByTestId('mig-table-toggle').click();
  const table = page.getByTestId('mig-figures');
  await expect(table.locator('tr[data-key="objects"] td').first()).toHaveText(String(board.totals.objects));
  await expect(table.locator('tr[data-key="loaded"] td').first()).toHaveText(String(board.totals.loaded));
  // the lanes add up to the objects
  let lanes = 0;
  for (const col of ['PLANNED', 'TRIAL', 'SIGNOFF', 'SIGNED_OFF', 'LOADED']) lanes += Number(await table.locator(`tr[data-key="lane-${col}"] td`).first().textContent());
  expect(lanes).toBe(board.totals.objects);
  await expect(table.locator('tr[data-key="lane-SIGNOFF"] td').first()).toHaveText('1');
  // a duplicate code and a name too short are said; what was typed is kept
  await page.locator('summary').filter({ hasText: 'Plan an object' }).click();
  await page.locator('#mig-p-code').fill(w.desig);
  await page.getByTestId('mig-add').click();
  await expect(page.getByTestId('mig-plan-errors')).toBeFocused();
  await expect(page.getByTestId('mig-plan-errors')).toContainText(`${w.desig} is already in the plan: use another code.`);
  await expect(page.getByTestId('mig-plan-errors')).toContainText('Give a name of at least 3 characters.');
  await expect(page.locator('#mig-p-code')).toHaveValue(w.desig);
  // the cut-over: nothing given, then a freeze that ends before it starts; then planned and its close asked first
  await page.getByTestId('mig-plan-cutover').click();
  const ce = page.getByTestId('mig-cut-errors');
  await expect(ce).toBeFocused();
  for (const m of ['Give a name of at least 3 characters.', 'Give the start of the freeze.', 'Give the end of the freeze.', 'Describe the rollback point in at least 5 characters.']) await expect(ce).toContainText(m);
  await page.locator('#mig-c-name').fill('Go-live weekend');
  await page.locator('#mig-c-from').fill('2027-01-10T18:00');
  await page.locator('#mig-c-to').fill('2027-01-10T10:00');
  await page.locator('#mig-c-rb').fill('The full backup of Friday night');
  await page.getByTestId('mig-plan-cutover').click();
  await expect(ce).toContainText('The freeze must end after it starts.');
  await expect(page.locator('#mig-c-name')).toHaveValue('Go-live weekend');
  await page.locator('#mig-c-to').fill('2027-01-11T06:00');
  await page.getByTestId('mig-plan-cutover').click();
  await expect(page.getByTestId('mig-cutover')).toContainText('Go-live weekend');
  await expect(page.getByTestId('mig-steps-scope')).toContainText('runbook steps done');
  await page.getByTestId('mig-close').click();
  await expect(page.getByTestId('mig-close-confirm')).toContainText('No final load can run after it.');
  await page.getByRole('button', { name: 'Keep it open' }).click();
  await expect(page.getByTestId('mig-close-confirm')).toHaveCount(0);
  expect((await w.json('ITADM', 'GET', '/admin/migration')).cutover.status).toBe('PLANNED');
  await page.getByTestId('mig-close').click();
  await page.getByTestId('mig-close-yes').click();
  await expect(page.getByTestId('mig-k-cutover')).toContainText('Not planned');
  expect((await w.json('ITADM', 'GET', '/admin/migration')).cutover).toBeNull();
  // an object that does not exist is said as missing
  await page.goto(`/admin/data-migration?object=NOPE-${w.T}`);
  await expect(page.getByTestId('ai-missing')).toContainText(`There is no migration object NOPE-${w.T}`);
  await noOverflow(page);
  expect(errors).toEqual([]);
  await it.context.close();

  // the owner: their sign-off is the first figure and opens the object; a return without a comment is said; then signed off
  const hr = await as(browser, info, w, 'HRMGR', '/admin/data-migration');
  await expect(hr.page.getByTestId('mig-k-mine')).toContainText('1');
  await hr.page.getByTestId('mig-k-mine').click();
  await expect(hr.page.getByTestId('mig-object')).toContainText(w.desig);
  await hr.page.getByTestId('mig-return').click();
  await expect(hr.page.getByTestId('mig-act-errors')).toBeFocused();
  await expect(hr.page.getByTestId('mig-act-errors')).toContainText('Write a comment of at least 5 characters');
  await hr.page.locator('#mig-comment').fill('Both loads match the legacy list');
  await hr.page.getByTestId('mig-approve').click();
  await expect(hr.page.getByTestId('mig-notice')).toHaveText('Signed off Designations.');
  expect((await w.json('ITADM', 'GET', '/admin/migration')).totals.signedOff).toBe(board.totals.signedOff + 1);
  await noOverflow(hr.page);
  expect(await small(hr.page, 'mig-page')).toEqual([]);
  await hr.context.close();

  // the accounts owner: a load with one line and an amount not in rupees is said, the extract kept
  const acc = await as(browser, info, w, 'ACCMGR', `/admin/data-migration?object=${w.tb}`);
  await expect(acc.page.getByTestId('mig-runs-scope')).toContainText('1 load(s) of this object');
  await acc.page.locator('#mig-csv').fill('GL Code,Dr,Cr');
  await acc.page.locator('#mig-dr').fill('12,50,000.005');
  await acc.page.getByTestId('mig-go').click();
  const re = acc.page.getByTestId('mig-run-errors');
  await expect(re).toBeFocused();
  await expect(re).toContainText('a header row and at least one row of data');
  await expect(re).toContainText('Give an amount in rupees, like 1250000.00.');
  await expect(acc.page.locator('#mig-csv')).toHaveValue('GL Code,Dr,Cr');
  expect((await w.json('ACCMGR', 'GET', `/admin/migration/objects/${w.tb}`)).runs.length).toBe(1);
  await noOverflow(acc.page);
  await acc.context.close();
  await refused(browser, info, w, 'SE', '/admin/data-migration', '/admin/data-migration');
});

test('FR-05 BR-01 P743 backup & DR: as-of and targets, a lost check, a restore refused then asked again, the request checks, a duplicate, a report, no data', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  // one production restore may be open across the installation: this size's request is made afresh (another size's world may have closed it)
  const d = db();
  try { d.prepare("UPDATE ops_restore_requests SET status = 'REJECTED' WHERE status IN ('SUBMITTED', 'APPROVED')").run(); } finally { d.close(); }
  const ref = `INC-${w.T}-${info.project.name[0].toUpperCase()}`;
  await w.json('ITADM', 'POST', '/admin/backups/restores', { backupId: w.backup.id, incidentRef: ref, incident: 'The database disk failed during the night' });

  const it = await as(browser, info, w, 'ITADM', '/admin/backups');
  const page = it.page; const errors = watch(page);
  await expect((await menu(page)).locator('a[href="/admin/backups"]')).toHaveCount(1);
  if (info.project.name === 'mobile') await page.keyboard.press('Escape');
  const status = await w.json('ITADM', 'GET', '/admin/backups/status');
  await expect(page.getByTestId('bkp-asof')).toContainText(`Whole installation · as of`);
  await expect(page.getByTestId('bkp-asof')).toContainText(`targets: RPO ${status.targets.rpoMinutes} min, RTO ${status.targets.rtoMinutes} min.`);
  await expect(page.locator('#bkp-tab-status')).toHaveAttribute('aria-controls', 'bkp-panel');
  // limited connectivity: the check says it did not finish and is dismissed; then it runs and says what it did
  await page.route('**/api/v1/admin/backups/monitor', (r) => r.abort('internetdisconnected'));
  await page.getByTestId('bkp-monitor').click();
  await expect(page.getByTestId('bkp-failed')).toContainText('It did not finish');
  await page.unroute('**/api/v1/admin/backups/monitor');
  await page.getByTestId('bkp-failed').getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByTestId('bkp-failed')).toHaveCount(0);
  await page.getByTestId('bkp-monitor').click();
  await expect(page.getByTestId('bkp-monitor-result')).toContainText('Checked:');
  // a test report says its outcome; no data: a kind with no test is said and offers every test
  await page.getByRole('tab', { name: 'Restore tests & drills' }).click();
  await expect(page.getByTestId('bkp-tests-scope')).toContainText('restore test(s) and drill(s)');
  const dl = page.waitForEvent('download');
  await page.getByTestId('bkp-report').first().click();
  await dl;
  await expect(page.getByTestId('bkp-report-outcome')).toContainText('as PDF.');
  await page.route('**/api/v1/admin/backups/tests?kind=DRILL', (r) => r.fulfill({ json: { data: { rows: [], total: 0 } } }));
  await page.locator('#bkp-kind').selectOption('DRILL');
  await expect(page.getByTestId('empty-state')).toContainText('No ');
  await page.getByTestId('bkp-show-all').click();
  await expect(page.getByTestId('bkp-tests')).toBeVisible();
  await noOverflow(page);
  expect(await small(page, 'bkp-page')).toEqual([]);

  // the second IT administrator: a reject without a comment is said; with one it is rejected
  const chk = await as(browser, info, w, 'ITADM#2', '/admin/backups?tab=restores');
  const card = chk.page.getByTestId('bkp-request-card').filter({ hasText: ref });
  await card.getByTestId('bkp-reject').click();
  await expect(card.getByTestId('bkp-act-errors')).toBeFocused();
  await expect(card.getByTestId('bkp-act-errors')).toContainText('why the restore is refused');
  await card.getByLabel('Comment').fill('Restore the snapshot of the morning instead');
  await card.getByTestId('bkp-reject').click();
  await expect(chk.page.getByTestId('bkp-r-notice')).toHaveText(`Rejected ${ref}. Nothing will be restored.`);
  await noOverflow(chk.page);
  expect(await small(chk.page, 'bkp-page')).toEqual([]);
  await chk.context.close();

  // IT asks again: an untouched request names the three fields; a valid one is sent; a second is refused with what was typed kept
  await page.getByRole('tab', { name: 'Production restore' }).click();
  await page.getByTestId('bkp-r-send').click();
  const fe = page.getByTestId('bkp-r-errors');
  await expect(fe).toBeFocused();
  for (const m of ['Choose the verified backup to restore.', 'Give the incident reference (at least 3 characters).', 'Say what happened in at least 5 characters.']) await expect(fe).toContainText(m);
  const fill = async (r) => {
    await page.locator('#bkp-r-backup').selectOption(String(w.backup.id));
    await page.locator('#bkp-r-ref').fill(r);
    await page.locator('#bkp-r-inc').fill('The ledger tables were damaged by a failed upgrade');
    await page.getByTestId('bkp-r-send').click();
  };
  await fill(`${ref}-2`);
  await expect(page.getByTestId('bkp-r-notice')).toHaveText(`Sent ${ref}-2 for approval: it waits for IT, then a director.`);
  await fill(`${ref}-3`);
  await expect(fe).toContainText('already requested or approved');
  await expect(page.locator('#bkp-r-ref')).toHaveValue(`${ref}-3`);
  expect(errors).toEqual([]);
  await it.context.close();

  // the auditor reads the status; taking backups is for IT
  const aud = await as(browser, info, w, 'AUD', '/admin/backups');
  await expect(aud.page.getByTestId('bkp-readonly')).toBeVisible();
  await expect(aud.page.getByTestId('bkp-monitor')).toHaveCount(0);
  await aud.context.close();
  await refused(browser, info, w, 'PM', '/admin/backups', '/admin/backups');
  await refused(browser, info, w, 'HRMGR', '/admin/backups', '/admin/backups');
});
