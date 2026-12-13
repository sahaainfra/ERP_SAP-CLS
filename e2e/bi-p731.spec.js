// Parts 27–28 (briefs P731–P733): report subscriptions, report usage and AI features at 1280, 768 and 360 px, with the roles each brief names.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { open, watch } from './hse-helpers.js';
import { bsWorld } from './bs-fixture.js';

// P731 the report owner (PD) and the scoped consumer (PCMGR): an untouched draft, a duplicate name, a valid submit, a stale edit, pause and
// resume, an inline removal; the consumer sees only their own; restricted roles are refused. P732 the auditor: the period and its scope, the
// totals, the 90-day window, no data and limited connectivity (synthetic responses). P733 the administrator (permitted user) and the auditor
// and director (governance reviewers): the kill switch reason, a provider's checks and duplicate, a draft version's checks and stale save,
// usage totals equal to the server and to the log the figure opens, the log's dates and its export.
const small = (page, root) => page.getByTestId(root).locator(':is(button, a, select, input:not([type=checkbox]):not([type=radio]), textarea, summary):visible')
  .evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => n.outerHTML.slice(0, 90)));
const noOverflow = (page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
// one world per screen size, shared by the three tests (each changes only its own records: subscriptions, nothing, AI settings)
const worlds = {};
const worldOf = async (request, info) => { const w = await (worlds[info.project.name] ??= bsWorld(request, `s${info.project.name[0]}${Date.now().toString(36).slice(-5)}`)); w.bind(request); return w; };

test('P731 report subscriptions: owner and scoped consumer, draft, duplicate, valid, stale, pause, remove, refusals', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const w = await worldOf(request, info);
  const { page, context } = await open(browser, info, w.c, 'PD', w.u('PD'), '/bi/subscriptions');
  const errors = watch(page);
  const root = page.getByTestId('bi-subscriptions');
  await expect(page.getByTestId('sub-scope')).toContainText('only the projects you may see');
  const weekly = page.getByTestId(`sub-card-${w.weekly.id}`);
  await expect(weekly).toContainText('Weekly on Monday · CSV · In-app notification');
  await expect(weekly).toContainText('Projects in setup');
  await expect(weekly).toContainText('Next run');
  // an untouched draft: the summary takes the focus and leads to the field; nothing is created
  await page.getByTestId('sub-save').click();
  const summaryBox = page.getByTestId('sub-errors');
  await expect(summaryBox).toBeFocused();
  await expect(summaryBox).toContainText('Subscription name: Name the subscription.');
  await summaryBox.getByRole('link').click();
  await expect(page.getByLabel('Subscription name')).toBeFocused();
  await expect(page.getByLabel('Subscription name')).toHaveAttribute('aria-invalid', 'true');
  await expect(root.locator('[data-testid^="sub-card-"]')).toHaveCount(1);
  // a duplicate name: said on the name field, what was typed is kept
  await page.getByLabel('Subscription name').fill('weekly setup report');
  await page.getByRole('combobox', { name: 'Frequency' }).selectOption('DAILY');
  await page.getByTestId('sub-save').click();
  await expect(summaryBox).toContainText('You already have a subscription with this name');
  await expect(page.getByLabel('Subscription name')).toHaveValue('weekly setup report');
  await expect(page.getByRole('combobox', { name: 'Frequency' })).toHaveValue('DAILY');
  // a valid submit: the summary says what will be sent, the notice what was saved
  await page.getByLabel('Subscription name').fill('Monthly digest');
  await page.getByRole('combobox', { name: 'Frequency' }).selectOption('MONTHLY');
  await page.getByRole('combobox', { name: 'File format' }).selectOption('xlsx');
  await page.getByRole('combobox', { name: 'Lifecycle state' }).selectOption('EXECUTION');
  await expect(page.getByTestId('sub-summary')).toHaveText('Will send Project Status · Execution · Monthly on the first day · XLSX · In-app notification, at 08:00 IST.');
  await page.getByTestId('sub-save').click();
  await expect(page.getByTestId('sub-notice')).toContainText('Subscription “Monthly digest” saved. Next run');
  await expect(summaryBox).toHaveCount(0);
  const card = root.locator('[data-testid^="sub-card-"]').filter({ hasText: 'Monthly digest' });
  await expect(card).toContainText('Monthly on the first day · XLSX · In-app notification');
  await expect(card).toContainText('Project Status · Execution');
  await expect(page.getByLabel('Subscription name')).toHaveValue('');
  // a stale edit: paused elsewhere, the save is refused and Reload is offered
  await page.getByTestId(`sub-edit-${w.weekly.id}`).click();
  await expect(page.getByRole('heading', { name: 'Edit subscription' })).toBeVisible();
  await w.call('PD', w.u('PD'), 'patch', `/bi/subscriptions/${w.weekly.id}`, { status: 'PAUSED', version: w.weekly.version });
  await page.getByRole('combobox', { name: 'File format' }).selectOption('pdf');
  await page.getByTestId('sub-save').click();
  await expect(summaryBox).toContainText('This subscription changed');
  await page.getByTestId('sub-reload').click();
  await expect(page.getByRole('heading', { name: 'New subscription' })).toBeVisible();
  await expect(weekly).toContainText('Paused');
  // resume, then pause, with a notice; the buttons keep their plain names and point at their subscription
  const flip = page.getByTestId(`sub-flip-${w.weekly.id}`);
  await expect(flip).toHaveAccessibleName('Resume');
  await expect(flip).toHaveAccessibleDescription('Weekly setup report');
  await flip.click();
  await expect(page.getByTestId('sub-notice')).toHaveText('“Weekly setup report” is running again.');
  await expect(weekly).toContainText('Next run');
  // removal asks on the card; Keep it keeps it, Yes removes it
  const id = (await card.getAttribute('data-testid')).replace('sub-card-', '');
  await page.getByTestId(`sub-remove-${id}`).click();
  await expect(card).toContainText('Remove “Monthly digest”? Future runs stop.');
  await page.getByTestId(`sub-remove-no-${id}`).click();
  await expect(card).toBeVisible();
  await page.getByTestId(`sub-remove-${id}`).click();
  await page.getByTestId(`sub-remove-yes-${id}`).click();
  await expect(page.getByTestId('sub-notice')).toContainText('“Monthly digest” is removed');
  await expect(card).toHaveCount(0);
  // the history: the runs of today in words and their total (the run 40 days old is outside 30 days)
  await expect(page.getByTestId('sub-usage')).toHaveText('Last 30 days · Failed 1 · Ready 1 · Skipped 1 · total 3');
  await expect(page.getByTestId('sub-runs')).toContainText('Ready');
  await expect(page.getByTestId('sub-runs')).toContainText('Skipped');
  expect(await small(page, 'bi-subscriptions')).toEqual([]);
  await noOverflow(page);
  await page.screenshot({ path: `test-results/p731-${info.project.name}-subscriptions.png`, fullPage: true });
  expect(errors).toEqual([]);
  await context.close();

  // the scoped consumer: their own subscription only; the owner's saved report is not offered
  const consumer = await open(browser, info, w.c, 'PCMGR', w.u('PCMGR'), '/bi/subscriptions');
  await expect(consumer.page.getByTestId('sub-list')).toContainText('Daily status');
  await expect(consumer.page.getByTestId('sub-list')).toContainText('Daily · XLSX · Email');
  await expect(consumer.page.getByTestId('sub-list')).not.toContainText('Weekly setup report');
  await expect(consumer.page.getByRole('combobox', { name: 'Report', exact: true }).locator('option')).toHaveText(['Project Status']);
  await expect(consumer.page.getByTestId('bi-subscriptions')).toContainText('No runs yet');
  await expect(consumer.page.getByTestId('sub-runs')).toHaveCount(0);
  await consumer.context.close();
  for (const role of ['PM', 'AUD']) {
    const denied = await open(browser, info, w.c, role, w.u(role), '/bi/subscriptions');
    await expect(denied.page.getByTestId('no-permission')).toContainText('proj.project.export');
    await denied.context.close();
  }
});

test('P732 report usage: period and scope, totals, the 90-day window, no data and limited connectivity, refusals', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const w = await worldOf(request, info);
  const { page, context } = await open(browser, info, w.c, 'AUD', w.u('AUD'), '/bi/usage');
  const errors = watch(page);
  await expect(page.getByTestId('usage-scope')).toContainText('Whole company · the last 30 days, since');
  await expect(page.getByText('Project Status · CSV · 2', { exact: true })).toBeVisible();
  await expect(page.getByText('Project Status · XLSX · 1', { exact: true })).toBeVisible();
  await expect(page.getByText('Project Status Builder · CSV · 1', { exact: true })).toBeVisible();
  await expect(page.getByTestId('usage-exports-total')).toHaveText('Total exports: 4');
  await expect(page.getByTestId('usage-runs').locator('li')).toHaveText(['Failed · 1', 'Ready · 1', 'Skipped · 1']);
  await expect(page.getByTestId('usage-runs-total')).toHaveText('Total runs: 3');
  // the page agrees with the server for the same period
  const api = await w.call('AUD', w.u('AUD'), 'get', '/bi/usage?days=90');
  await page.getByRole('combobox', { name: 'Period' }).selectOption('90');
  await expect(page.getByTestId('usage-scope')).toContainText('the last 90 days');
  await expect(page.getByTestId('usage-runs').locator('li')).toHaveText(api.scheduledRuns.map((r) => `${{ FAILED: 'Failed', READY: 'Ready', SKIPPED: 'Skipped', QUEUED: 'Queued' }[r.status]} · ${r.total}`));
  await expect(page.getByTestId('usage-runs-total')).toHaveText('Total runs: 4');
  await expect(page).toHaveURL(/days=90/);
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Period' })).toHaveValue('90');
  expect(await small(page, 'bi-usage')).toEqual([]);
  await noOverflow(page);
  await page.screenshot({ path: `test-results/p731-${info.project.name}-usage.png`, fullPage: true });
  // no data (a synthetic empty answer) is said as no data, not as rows of zero
  await page.route('**/api/v1/bi/usage?days=7', (route) => route.fulfill({ json: { data: { days: 7, exports: [], scheduledRuns: [] } } }));
  await page.getByRole('combobox', { name: 'Period' }).selectOption('7');
  await expect(page.getByText('No exports in this period')).toBeVisible();
  await expect(page.getByText('No scheduled runs in this period')).toBeVisible();
  await expect(page.getByText('That is no data, not a count of zero').first()).toBeVisible();
  await expect(page.getByTestId('usage-exports-total')).toHaveCount(0);
  // limited connectivity: the request fails, the page says so and retries
  await page.route('**/api/v1/bi/usage?days=30', (route) => route.abort('internetdisconnected'));
  await page.getByRole('combobox', { name: 'Period' }).selectOption('30');
  await expect(page.getByTestId('error-state')).toBeVisible();
  await page.unroute('**/api/v1/bi/usage?days=30');
  await page.getByTestId('error-state').getByRole('button').first().click();
  await expect(page.getByTestId('usage-exports-total')).toHaveText('Total exports: 4');
  expect(errors).toEqual([]);
  await context.close();
  for (const role of ['DIR', 'PD']) {
    const denied = await open(browser, info, w.c, role, w.u(role), '/bi/usage');
    await expect(denied.page.getByTestId('no-permission')).toContainText('core.audit.view');
    await denied.context.close();
  }
});

test('P733 AI features: kill switch reason, provider checks, a draft version, usage reconciled with the log and its export, refusals', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const w = await worldOf(request, info);
  const { page, context } = await open(browser, info, w.c, 'SYSADM', w.u('SYSADM'), '/ai/features');
  const errors = watch(page);
  await expect(page.getByTestId('ai-provenance')).toContainText('AI never approves, posts, pays or deletes');
  // the kill switch needs a reason: said on the field, AI stays on
  await page.getByTestId('ai-kill-toggle').click();
  await expect(page.getByTestId('ai-kill-errors')).toBeFocused();
  await expect(page.getByTestId('ai-kill-errors')).toContainText('Reason: Give a reason of at least 5 characters.');
  await expect(page.getByTestId('ai-kill')).toContainText('AI is on');
  // a new version: its checks, then a valid save, then a stale save offers Reload
  await page.getByTestId('ai-feature-card').filter({ hasText: 'Variance narrative' }).getByTestId('ai-new-version').click();
  await expect(page.getByTestId('ai-feature')).toContainText('Draft');
  await expect(page.getByTestId('ai-feature-settings')).toContainText('Labelled as AI-generated');
  await expect(page.getByTestId('ai-submit')).toBeDisabled();
  await expect(page.getByTestId('ai-submit-note')).toHaveText('Run the evaluation and pass every case before sending for approval.');
  await page.getByTestId('ai-edit').click();
  await page.getByLabel('Roles *').fill('');
  await page.getByLabel('Calls a day per person').fill('-1');
  await page.getByLabel('Alert at (%)').fill('150');
  await page.getByTestId('ai-feature-form').getByRole('button', { name: 'Save' }).click();
  const fe = page.getByTestId('ai-feature-errors');
  await expect(fe).toBeFocused();
  await expect(fe).toContainText('Roles: Name at least one role.');
  await expect(fe).toContainText('Calls a day per person: Enter a whole number of 0 or more.');
  await expect(fe).toContainText('Alert at (%): Enter a whole percentage from 1 to 100.');
  await expect(page.getByLabel('Alert at (%)')).toHaveValue('150');
  await page.getByLabel('Roles *').fill('pm, dir');
  await page.getByLabel('Calls a day per person').fill('20');
  await page.getByLabel('Alert at (%)').fill('90');
  await page.getByTestId('ai-feature-form').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('ai-feature-notice')).toContainText('Saved.');
  await expect(page.getByTestId('ai-feature-settings')).toContainText('PM, DIR');
  await expect(page.getByTestId('ai-feature-settings')).toContainText('20 calls a day per person');
  const draftId = new URL(page.url()).searchParams.get('id');
  const draft = await w.call('SYSADM', w.u('SYSADM'), 'get', `/ai/features/${draftId}`);
  await page.getByTestId('ai-edit').click();
  await w.call('SYSADM', w.u('SYSADM'), 'patch', `/ai/features/${draftId}`, { roles: ['PM'], rowVersion: draft.rowVersion });
  await page.getByLabel('Roles *').fill('DIR');
  await page.getByTestId('ai-feature-form').getByRole('button', { name: 'Save' }).click();
  await expect(fe).toContainText('changed since you opened it');
  await expect(page.getByLabel('Roles *')).toHaveValue('DIR');
  await page.getByTestId('ai-reload').click();
  await expect(page.getByTestId('ai-feature-form')).toHaveCount(0);
  await expect(page.getByTestId('ai-feature-settings')).toContainText('PM');
  // a provider: every field checked, then a code already in use said on the code field, the values kept
  await page.goto('/ai/features?tab=providers');
  await page.getByTestId('ai-provider-save').click();
  await expect(page.getByTestId('ai-provider-errors')).toContainText('Please correct the 5 highlighted field(s).');
  await page.getByLabel('Code *').fill('sandbox');
  await page.getByRole('combobox', { name: 'Provider *' }).selectOption('sandbox');
  await page.getByLabel('Model *').fill('sandbox-2');
  await page.getByLabel('Connector *').fill(`ai.sandbox-${w.tag.toLowerCase()}`);
  await page.getByLabel('Price in (₹ per million tokens) *').fill('100');
  await page.getByLabel('Price out (₹ per million tokens) *').fill('200');
  await page.getByTestId('ai-provider-save').click();
  await expect(page.getByTestId('ai-provider-errors')).toContainText('Code:');
  await expect(page.getByLabel('Model *')).toHaveValue('sandbox-2');
  await expect(page.getByTestId('ai-providers')).toContainText('Active');
  expect(await small(page, 'ai-page')).toEqual([]);
  await noOverflow(page);
  expect(errors).toEqual([]);
  await context.close();

  // the auditor: usage equals the server, its total row is the sum of the features, the figure opens the log of the same days
  const aud = await open(browser, info, w.c, 'AUD', w.u('AUD'), '/ai/features?tab=usage');
  const a = aud.page; const audErrors = watch(a);
  const u30 = await w.call('AUD', w.u('AUD'), 'get', '/ai/usage?days=30');
  const u90 = await w.call('AUD', w.u('AUD'), 'get', '/ai/usage?days=90');
  expect(u90.totals.calls).toBe(u30.totals.calls + 1);
  expect(Math.round((u90.totals.cost - u30.totals.cost) * 100)).toBe(800);
  await expect(a.getByTestId('ai-usage-scope')).toContainText('Whole company · the last 30 days, since');
  const total = a.getByTestId('ai-usage-total');
  await expect(total).toContainText(String(u30.totals.calls));
  await expect(total).toContainText(u30.totals.cost.toFixed(2));
  await expect(a.getByTestId('ai-usage-row')).toHaveCount(u30.byFeature.length);
  await a.getByRole('combobox', { name: 'Days' }).selectOption('90');
  await expect(a.getByTestId('ai-usage-scope')).toContainText('the last 90 days');
  await expect(total).toContainText(String(u90.totals.calls));
  await a.getByRole('combobox', { name: 'Days' }).selectOption('30');
  await expect(total).toContainText(String(u30.totals.calls));
  expect(await small(a, 'ai-page')).toEqual([]);
  await noOverflow(a);
  await a.screenshot({ path: `test-results/p731-${info.project.name}-ai-usage.png`, fullPage: true });
  await a.getByTestId('ai-calls').click();
  await expect(a).toHaveURL(/tab=log&from=\d{4}-\d{2}-\d{2}/);
  await expect(a.getByTestId('ai-log-count')).toContainText(`of ${u30.totals.calls} calls · whole company · since`);
  // the export holds the calls the list counts
  await a.getByRole('combobox', { name: 'Format' }).selectOption('csv');
  await expect(a.getByTestId('ai-log-export-note')).toContainText(`the ${u30.totals.calls} calls matching these filters`);
  const [file] = await Promise.all([a.waitForEvent('download'), a.getByTestId('ai-log-export').click()]);
  const rows = readFileSync(await file.path(), 'utf8').trim().split('\n').filter((l) => /ai\.variance_narrative|Variance narrative/.test(l));
  expect(rows.length).toBe(u30.totals.calls);
  await expect(a.getByTestId('ai-log-exported')).toHaveText(`Exported ${u30.totals.calls} calls as CSV.`);
  // the log's dates: an end before the start is said and nothing is listed; a range in the future is an empty list, not zeros
  const from = new URL(a.url()).searchParams.get('from');
  await a.getByRole('textbox', { name: 'To', exact: true }).fill('2020-01-01');
  await expect(a.getByTestId('ai-log-errors')).toContainText('To: The end date is before the start date.');
  await expect(a.getByTestId('ai-log')).toHaveCount(0);
  await expect(a.getByTestId('ai-log-export')).toHaveCount(0);
  await a.goto('/ai/features?tab=log&from=2099-01-01');
  await expect(a.getByText('No AI calls match')).toBeVisible();
  await expect(a.getByTestId('ai-log-export')).toBeDisabled();
  await a.goto(`/ai/features?tab=log&from=${from}&outcome=BLOCKED`);
  await expect(a.locator('[data-testid="ai-log-row"]:not([data-outcome="BLOCKED"])')).toHaveCount(0);
  await expect(a.getByTestId('ai-log-count')).toContainText(`of ${u30.totals.blocked} calls`);
  await noOverflow(a);
  expect(audErrors).toEqual([]);
  await aud.context.close();
  // the director reviews usage and holds the kill switch, but has no log; restricted roles are refused
  const dir = await open(browser, info, w.c, 'DIR', w.u('DIR'), '/ai/features?tab=usage');
  await expect(dir.page.getByTestId('ai-usage-tiles')).toBeVisible();
  await expect(dir.page.getByTestId('ai-tabs').getByRole('tab', { name: 'AI log' })).toHaveCount(0);
  await dir.page.getByTestId('ai-tabs').getByRole('tab', { name: 'Features' }).click();
  await dir.page.getByLabel('Reason').first().fill('Provider incident under review');
  await dir.page.getByTestId('ai-kill-toggle').click();
  await expect(dir.page.getByTestId('ai-kill-notice')).toContainText('Every AI feature of the company is stopped');
  await expect(dir.page.getByTestId('ai-kill')).toContainText('AI is switched off');
  await dir.context.close();
  for (const role of ['PM', 'CFO']) {
    const denied = await open(browser, info, w.c, role, w.u(role), '/ai/features');
    await expect(denied.page.getByTestId('no-permission')).toContainText('ai.feature.view');
    await denied.context.close();
  }
});
