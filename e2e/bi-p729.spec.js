// Part 27 (briefs P729–P730): the governed reports and the report builder.
import { test, expect } from '@playwright/test';
import { H, noOverflow, open } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { bgWorld } from './bg-fixture.js';

// P729–P730 at desktop, tablet and phone on the fixture of e2e/bg-fixture.js (client billing certified with this month's snapshot, the other
// two datasets not; HWY with bills and snags, BLD with none; the project manager's governed report shared with the quantity surveyor; the
// project director's builder report). Each test reads a world of its own, since each changes it. The governed page says its scope, checks a
// run, a save, a certification and a schedule as the server does, in a summary that takes the focus and keeps what was typed, reconciles its
// result to the server's, reads a captured month and says a month without one at its field, opens a saved report at its own address with Back
// to the list, asks before a delete and offers Reload after a decision taken elsewhere; the builder checks its name, fields and roles, says a
// name already used at the name, a report changed elsewhere with Reload, a state without projects with the way back, and what its export
// downloaded. Roles without the grant are refused from the menu and the link; nothing scrolls sideways (M-01).
const worlds = {};
const worldOf = (request, info, own) => { const k = `${info.project.name}${own}`; worlds[k] ??= bgWorld(request, `g${own}${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[k]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, w.u(role), path);
const call = (request, w, role, method, path, body) => request[method](`/api/v1${path}`, { headers: H(role, w.c, w.u(role)), data: body });
const data = async (res) => { expect(res.status(), await res.text()).toBeLessThan(300); return (await res.json()).data; };
const denied = async (browser, info, w, role, path) => { const { page, context } = await as(browser, info, w, role, path); await expect(page.getByTestId('no-permission'), role).toBeVisible(); const nav = await menu(page); await expect(nav.locator(`a[href="${path.split('?')[0]}"]`)).toHaveCount(0); await context.close(); };
const tall = async (locator) => { const b = await locator.boundingBox(); expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44); };
const focused = (locator) => expect(locator).toBeFocused();

test('P729 governed reports: scope; a run checked, reconciled, paged and read as of a month; save, open by address and Back, delete; schedule; certification by maker-checker with Reload; refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(400_000);
  const w = await worldOf(request, info, 'g');
  const HWY = `${w.T}HWY`;
  const live = await data(await call(request, w, 'PM', 'post', '/bi/governed/query', { dataset: 'client-billing', dimensions: ['project'], measures: ['gross', 'net'] }));
  expect(live.rows).toEqual([{ project: HWY, gross: 150_000_000, net: 135_000_000 }]);

  // the quality engineer: only the snags, not certified yet: told so, with who certifies
  const qce = await as(browser, info, w, 'QCE', '/bi/governed');
  await expect(qce.page.getByTestId('gov-scope')).toContainText('1 dataset(s) open to your role, 0 certified.');
  await expect(qce.page.getByText('No certified dataset yet.')).toBeVisible();
  await qce.context.close();

  const { page, context } = await as(browser, info, w, 'PM', '/bi/governed');
  await expect(page.getByRole('heading', { name: 'Governed Reports', level: 1 })).toBeVisible();
  await expect(page.getByTestId('gov-scope')).toContainText('3 dataset(s) open to your role, 1 certified. Rows are limited to your project and site scope');
  await expect(page.getByTestId('gov-snapshot-client-billing')).toHaveText(`Last snapshot ${w.month}: ${w.snapshot.rows} row(s)`);
  await expect(page.getByTestId('gov-snapshot-snags')).toHaveText('No snapshot captured yet');

  // negative validation: a run without a measure is said, in focus; the chosen field is kept
  await page.getByRole('checkbox', { name: 'Project', exact: true }).check();
  await page.getByTestId('gov-run').click();
  const runErrors = page.getByTestId('gov-run-errors');
  await expect(runErrors).toContainText('Choose at least one measure.'); await focused(runErrors);
  await expect(page.getByRole('checkbox', { name: 'Project', exact: true })).toBeChecked();
  await expect(page.getByTestId('governed-result')).toHaveCount(0);

  // valid run: the figures are the server's (the cancelled bill left out); units said
  await page.getByRole('checkbox', { name: 'Gross (₹)' }).check(); await page.getByRole('checkbox', { name: 'Net (₹)' }).check();
  await page.getByTestId('gov-run').click();
  const result = page.getByTestId('governed-result');
  await expect(page.getByTestId('governed-result-meta')).toHaveText('1 row(s) · dataset version 1 · live, in your scope now');
  await expect(result.getByRole('cell', { name: HWY })).toBeVisible();
  await expect(result.getByRole('cell', { name: '₹ 15,00,000.00' })).toBeVisible(); await expect(result.getByRole('cell', { name: '₹ 13,50,000.00' })).toBeVisible();
  await expect(result.locator('th', { hasText: 'Gross (₹)' })).toHaveCount(1); await expect(result.locator('td[data-label="Gross (₹)"]')).toHaveCount(1);
  // by month: two rows and their total row add up to the project's
  await page.getByRole('checkbox', { name: 'Bill month', exact: true }).check(); await page.getByRole('checkbox', { name: 'Project', exact: true }).uncheck();
  await page.getByTestId('gov-run').click();
  await expect(page.getByTestId('governed-result-meta')).toContainText('2 row(s)');
  await expect(page.getByTestId('governed-result-total')).toContainText('Total of these 2 rows'); await expect(page.getByTestId('governed-result-total')).toContainText('₹ 15,00,000.00');
  await page.getByRole('checkbox', { name: 'Bill month', exact: true }).uncheck(); await page.getByRole('checkbox', { name: 'Project', exact: true }).check();

  // history: the captured month holds the live figures; a month without a snapshot is said at the month (no data, not zero)
  const month = page.getByLabel(/^As of month/);
  await month.fill(w.month); await page.getByTestId('gov-run').click();
  await expect(page.getByTestId('governed-result-meta')).toContainText(`as of ${w.month} (snapshot captured`);
  await expect(result.getByRole('cell', { name: '₹ 15,00,000.00' })).toBeVisible();
  await expect(page.getByTestId('gov-save-live')).toBeVisible(); await expect(page.getByTestId('gov-save')).toHaveCount(0);
  await month.fill('2020-01'); await page.getByTestId('gov-run').click();
  await expect(runErrors).toContainText('No snapshot of Client billing was captured for 2020-01.');
  await expect(month).toHaveAttribute('aria-invalid', 'true'); await expect(page.getByTestId('governed-result')).toHaveCount(0);
  await month.fill(''); await page.getByTestId('gov-run').click();
  await expect(result.getByRole('cell', { name: HWY })).toBeVisible();

  // untouched draft: a save without a name is said and nothing is saved; then saved
  const before = (await data(await call(request, w, 'PM', 'get', '/bi/governed/reports'))).length;
  await page.getByTestId('gov-save').click();
  await expect(page.getByTestId('gov-save-errors')).toContainText('Give the report a name of up to 80 characters.'); await focused(page.getByTestId('gov-save-errors'));
  expect((await data(await call(request, w, 'PM', 'get', '/bi/governed/reports'))).length).toBe(before);
  await tall(page.getByTestId('gov-run')); await tall(page.getByTestId('gov-save'));
  await page.getByLabel('Report name', { exact: true }).fill('Gross and net by project');
  await page.getByTestId('gov-save').click();
  await expect(page.getByTestId('gov-saved')).toHaveText('Report saved: Gross and net by project. It is in Saved reports.');
  const mine = (await data(await call(request, w, 'PM', 'get', '/bi/governed/reports'))).find((r) => r.name === 'Gross and net by project');

  // a saved report opens at its own address and Back returns to the list
  await page.getByTestId(`gov-open-${w.govReport.id}`).click();
  await expect(page).toHaveURL(new RegExp(`/bi/governed\\?report=${w.govReport.id}$`));
  await expect(page.getByRole('heading', { name: 'Report: Billing by project' })).toBeFocused();
  await expect(page.getByTestId('gov-open-result').getByRole('cell', { name: '₹ 15,00,000.00' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/bi\/governed$/); await expect(page.getByTestId('gov-open')).toHaveCount(0);
  await expect(page.getByTestId('gov-saved-list')).toContainText('Gross and net by project');

  // a delete asks first, then says what it did
  await page.getByTestId(`gov-delete-${mine.id}`).click();
  await expect(page.getByText('Delete the report Gross and net by project?')).toBeVisible();
  await page.getByTestId(`gov-delete-yes-${mine.id}`).click();
  await expect(page.getByTestId('gov-deleted')).toHaveText('Report deleted: Gross and net by project. Its schedules are paused.');
  await expect(page.getByTestId('gov-saved-list')).not.toContainText('Gross and net by project');

  // a schedule: a role code checked as the server checks it, then scheduled, paused and its deliveries opened
  await page.getByTestId('gov-role').fill('qs team');
  await page.getByTestId('gov-schedule').click();
  await expect(page.getByTestId('gov-schedule-errors')).toContainText('Use a role code such as QS'); await expect(page.getByTestId('gov-role')).toHaveValue('qs team');
  await page.getByTestId('gov-role').fill('QS'); await page.getByTestId('gov-schedule').click();
  await expect(page.getByTestId('gov-scheduled')).toContainText('Scheduled: Billing by project, Daily, by E-mail to Everyone with role QS. The first run is');
  const schedules = page.getByTestId('gov-schedules');
  await expect(schedules.getByRole('cell', { name: 'Active' })).toBeVisible();
  await schedules.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByTestId('gov-scheduled')).toHaveText('Schedule paused: Billing by project.');
  await expect(schedules.getByRole('cell', { name: 'Paused' })).toBeVisible();
  const toggle = schedules.getByRole('button', { name: 'Deliveries', exact: true });
  await toggle.click(); await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('gov-deliveries')).toContainText('The schedule has not run yet.');
  expect((await data(await call(request, w, 'PM', 'get', '/bi/governed/schedules'))).length).toBe(1);
  await noOverflow(page);
  await context.close();

  // the quantity surveyor opens the shared report from its address (the link of a delivery), in their own scope; an unknown one is said
  const qs = await as(browser, info, w, 'QS', `/bi/governed?report=${w.govReport.id}`);
  await expect(qs.page.getByTestId('gov-open-result').getByRole('cell', { name: HWY })).toBeVisible();
  await expect(qs.page.getByTestId('gov-open')).toContainText(`shared by ${w.u('PM')}`);
  await qs.page.goto('/bi/governed?report=999999');
  await expect(qs.page.getByText('This report is not available')).toBeVisible();
  await qs.context.close();

  // certification: the maker's reason checked and kept; the request waits for another certifier
  const maker = await as(browser, info, w, 'PCMGR', '/bi/governed');
  const ask = maker.page.getByTestId('gov-request-subcontract-billing'); const reason = maker.page.getByTestId('gov-reason-subcontract-billing');
  await ask.click();
  const reqErrors = maker.page.getByTestId('gov-request-errors-subcontract-billing');
  await expect(reqErrors).toContainText('Give a reason of 5 to 500 characters.'); await focused(reqErrors);
  await reason.fill('ok'); await ask.click();
  await expect(reqErrors).toBeVisible(); await expect(reason).toHaveValue('ok'); await expect(reason).toHaveAttribute('aria-invalid', 'true');
  expect((await data(await call(request, w, 'PCMGR', 'get', '/bi/governed/datasets/subcontract-billing/certification'))).length).toBe(0);
  await reason.fill('Reviewed the subcontract bill register'); await ask.click();
  await expect(maker.page.getByTestId('gov-done-subcontract-billing')).toHaveText('Certification requested: Subcontract billing. Another certifier decides.');
  await expect(maker.page.getByTestId('gov-waiting-subcontract-billing')).toContainText('You raised it; another certifier decides.');
  await expect(maker.page.getByTestId('gov-approve-subcontract-billing')).toHaveCount(0);
  await maker.context.close();

  // the checker: a reject without a comment is said; a request decided elsewhere meanwhile offers Reload
  const checker = await as(browser, info, w, 'CFO', '/bi/governed');
  await checker.page.getByTestId('gov-reject-subcontract-billing').click();
  await expect(checker.page.getByTestId('gov-decide-errors-subcontract-billing')).toContainText('Give a comment of at least 5 characters to reject.');
  const pending = (await data(await call(request, w, 'PCMGR', 'get', '/bi/governed/datasets/subcontract-billing/certification'))).find((r) => r.status === 'SUBMITTED');
  await data(await call(request, w, 'CFO', 'post', `/bi/governed/certification-requests/${pending.id}/decision`, { action: 'approve', comment: 'Checked elsewhere' }));
  await checker.page.getByTestId('gov-approve-subcontract-billing').click();
  await expect(checker.page.getByTestId('gov-decide-errors-subcontract-billing')).toContainText('can no longer be decided');
  await checker.page.getByTestId('gov-reload-subcontract-billing').click();
  await expect(checker.page.getByTestId('gov-request-subcontract-billing')).toHaveText('Request revocation');
  await expect(checker.page.getByTestId('gov-scope')).toContainText('2 certified');
  await checker.context.close();

  for (const role of ['X-CLI', 'SYSADM']) await denied(browser, info, w, role, '/bi/governed');
});

test('P730 report builder: a name, fields and roles checked; a name already used and a version changed elsewhere; preview, empty state and export; delete; refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'b');
  const list = async () => data(await call(request, w, 'PD', 'get', '/bi/custom-reports'));
  const before = (await list()).length;
  const { page, context } = await as(browser, info, w, 'PD', '/bi/builder');
  await expect(page.getByRole('heading', { name: 'Report Builder', level: 1 })).toBeVisible();
  await expect(page.getByTestId('rb-scope')).toContainText('the preview and the export hold the same projects');
  const name = page.getByLabel('Report name', { exact: true }); const errors = page.getByTestId('rb-errors');

  // untouched draft: a save without a name is said in focus and nothing is saved
  await page.getByTestId('rb-save').click();
  await expect(errors).toContainText('Give the report a name of up to 80 characters.'); await focused(errors);
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  expect((await list()).length).toBe(before);
  // no field: said at Preview
  for (const f of ['Code', 'Project', 'Lifecycle']) await page.getByRole('checkbox', { name: f, exact: true }).uncheck();
  await page.getByTestId('rb-preview').click();
  await expect(errors).toContainText('Select at least one field.');
  for (const f of ['Code', 'Project']) await page.getByRole('checkbox', { name: f, exact: true }).check();

  // a name already used is said at the name, what was typed kept
  await name.fill('Projects in setup'); await page.getByTestId('rb-save').click();
  await expect(errors).toContainText('You already have a view called "Projects in setup"');
  await expect(name).toHaveValue('Projects in setup'); await expect(name).toHaveAttribute('aria-invalid', 'true');

  // a shared report needs its roles; then saved
  await name.fill('Shared setup');
  await page.getByRole('combobox', { name: 'Visibility', exact: true }).selectOption('shared');
  await page.getByTestId('rb-save').click();
  await expect(errors).toContainText('Name the roles by their codes');
  await page.getByLabel('Role codes', { exact: true }).fill('pm');
  await page.getByTestId('rb-save').click();
  await expect(page.getByTestId('rb-notice')).toHaveText('Report saved. “Shared setup” is in My & Shared Custom Reports.');
  const shared = (await list()).find((r) => r.name === 'Shared setup');
  expect(shared.shareScope.roles).toEqual(['PM']);
  await expect(page.getByRole('button', { name: 'Shared setup', exact: true })).toHaveAttribute('aria-current', 'true');

  // a state without projects is said, with all states; the preview and the export hold the server's projects
  const all = await data(await call(request, w, 'PD', 'post', '/bi/datasets/project-status/preview', { fields: ['code', 'name'] }));
  await page.getByRole('combobox', { name: 'Lifecycle state', exact: true }).selectOption('CLOSED'); await page.getByTestId('rb-preview').click();
  await expect(page.getByText('No project in your scope is in the state Closed.')).toBeVisible();
  await page.getByTestId('rb-all-states').click();
  await expect(page.getByTestId('rb-preview-scope')).toContainText(`${all.meta.total} project(s) in your scope · All states`);
  await expect(page.getByRole('heading', { name: 'Highway package 7' })).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('rb-export').click()]);
  expect(file.suggestedFilename()).toMatch(/^bi-project_status_builder-.+\.csv$/);
  await expect(page.getByTestId('rb-exported')).toHaveText(`The report export was downloaded (CSV): ${all.meta.total} project(s), All states; columns Code, Project.`);
  await tall(page.getByTestId('rb-save')); await tall(page.getByTestId('rb-preview')); await tall(page.getByTestId('rb-export'));

  // a version changed elsewhere: said with Reload, which opens the report as it is now
  await data(await call(request, w, 'PD', 'put', `/bi/custom-reports/${shared.id}`, { name: 'Shared setup', fields: ['code', 'name', 'health'], state: '', groupBy: '', shared: true, roles: ['PM'], version: shared.version }));
  await name.fill('Shared setup, renamed'); await page.getByTestId('rb-save').click();
  await expect(errors).toContainText('The view was changed elsewhere');
  await page.getByTestId('rb-reload').click();
  await expect(name).toHaveValue('Shared setup'); await expect(page.getByRole('checkbox', { name: 'Health', exact: true })).toBeChecked();

  // a delete asks first
  await page.getByTestId('rb-delete').click();
  await expect(page.getByText('Delete the report Shared setup?')).toBeVisible();
  await page.getByTestId('rb-delete-yes').click();
  await expect(page.getByTestId('rb-notice')).toHaveText('Report deleted: Shared setup.');
  expect((await list()).length).toBe(before);
  await noOverflow(page);
  await context.close();

  // the project manager opens the report shared with their role; it is theirs to copy, not to change
  const pm = await as(browser, info, w, 'PM', '/bi/builder');
  await expect(pm.page.getByRole('heading', { name: 'Report Builder', level: 1 })).toBeVisible();
  const nav = await menu(pm.page); await expect(nav.locator('a[href="/bi/builder"]')).toHaveCount(1);
  await pm.context.close();
  for (const role of ['CFO', 'AUD', 'QS', 'SE', 'X-CLI']) await denied(browser, info, w, role, '/bi/builder');
});
