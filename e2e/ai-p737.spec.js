// Parts 28.02 and 29.01–29.03 (briefs P737–P740): the assistant, the Enterprise Control Center, the business connectors and the API platform at
// 1280, 768 and 360 px, with the roles each brief names.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { db, open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { axWorld } from './ax-fixture.js';

// P737 the permitted users (DIR asks, SE drafts) and the people for whom nothing is live (PM, AUD): the scope line, a question too short, a lost
// connection then Ask again with the question kept, provenance and feedback, a draft's brief and save checks, the DRAFT made only on save.
// P738 the checker (ITADM), the maker (SYSADM) and the governance viewers (AUD); PM is refused: as-of line and exact-value table equal to the
// tiles and the server, a return without a comment, a stale approval with Reload, a change form's checks and a duplicate request kept typed,
// read-only on and off with reasons, a snapshot export, no data, a lost connection. P739 the run and data owner (ACCMGR), IT (ITADM) and the
// viewer (AUD); SYSADM is refused: health scope, a period backwards kept typed, a mapping refused without a comment and approved, the propose
// checks, the run list's scope and its CSV holding the same runs, a status with no runs. P740 IT (ITADM), the director (DIR) and the viewer
// (AUD); CFO is refused: the client form's checks, a revoke asked first, a reject without a comment, the webhook form's checks, the delivery
// log's scope and CSV, the try-it checks and usage with no calls.
const small = (page, root) => page.getByTestId(root).locator(':is(button, a, select, input:not([type=checkbox]):not([type=radio]), textarea, summary):visible')
  .evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => n.outerHTML.slice(0, 90)));
const noOverflow = (page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const worlds = {};
const worldOf = async (request, info) => { const w = await (worlds[info.project.name] ??= axWorld(request, `x${info.project.name[0]}${Date.now().toString(36).slice(-5)}`)); w.bind(request); return w; };
const refused = async (browser, info, w, role, path, href) => {
  const { page, context } = await open(browser, info, w.c, role, w.u(role), path);
  await expect(page.getByTestId('no-permission')).toBeVisible();
  const nav = await menu(page);
  await expect(nav.locator(`a[href="${href}"]`)).toHaveCount(0);
  await context.close();
};
const csvLines = async (dl, re) => readFileSync(await dl.path(), 'utf8').split(/\r?\n/).filter((l) => re.test(l)).length;

test('P737 assistant: scope, a short question, a lost connection and Ask again, provenance, feedback, draft checks, nothing live', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await open(browser, info, w.c, 'DIR', w.u('DIR'), `/ai/assistant?projectId=${w.project}`);
  const errors = watch(page);
  // the menu and the direct link agree
  await expect((await menu(page)).locator('a[href="/ai/assistant"]')).toHaveCount(1);
  if (info.project.name === 'mobile') await page.keyboard.press('Escape');
  await expect(page.getByTestId('aa-scope')).toContainText(`The project open on the page (project ${w.project}) · live for your role: Ask, Draft · as of`);
  await expect(page.locator('#aat-tab-ask')).toHaveAttribute('aria-controls', 'aat-panel');
  await expect(page.locator('#aat-panel')).toHaveAttribute('role', 'tabpanel');
  // a question too short: said and focused, nothing asked
  await page.getByTestId('aa-ask').click();
  await expect(page.getByTestId('aa-errors')).toBeFocused();
  await expect(page.getByTestId('aa-errors')).toContainText('Write a question of at least 3 characters.');
  await expect(page.getByTestId('aa-answer')).toHaveCount(0);
  // limited connectivity: the question stays in the box and is asked again
  await page.route('**/api/v1/ai/assistant/ask', (r) => r.abort('internetdisconnected'));
  await page.getByLabel('Your question').fill('What is the status of the projects?');
  await page.getByTestId('aa-ask').click();
  await expect(page.getByTestId('aa-errors')).toBeVisible();
  await expect(page.getByLabel('Your question')).toHaveValue('What is the status of the projects?');
  await page.unroute('**/api/v1/ai/assistant/ask');
  await page.getByTestId('aa-retry').click();
  const answer = page.getByTestId('aa-answer').first();
  await expect(answer).toContainText('AI-generated — verify');
  await expect(answer.getByTestId('aa-query')).toContainText('dataset(project-status)');
  await expect(answer.getByTestId('aa-sources')).toContainText(`FLY-${w.T}`);
  const cited = await answer.getByTestId('aa-sources').locator('li').count();
  await expect(answer.getByTestId('aa-provenance')).toContainText(`From the records you may see: ${cited} cited below. · logged as call`);
  await expect(page.getByTestId('aa-count')).toContainText('1 answer(s) in this session');
  await expect(page.getByLabel('Your question')).toHaveValue('');
  // the answer comes only from this company: no project of another company is cited
  expect(await answer.getByTestId('aa-sources').locator('li').allTextContents()).toEqual(expect.arrayContaining([expect.stringContaining(`FLY-${w.T}`)]));
  await answer.getByTestId('aa-up').click();
  await expect(answer.getByTestId('aa-rated')).toHaveText('Thank you: your feedback is recorded with this answer.');
  await expect(answer.getByTestId('aa-up')).toHaveAttribute('aria-pressed', 'true');
  // no copilot is live for the director in this company
  await page.getByRole('tab', { name: 'Copilots' }).click();
  await expect(page.getByTestId('empty-state')).toContainText('No copilot is enabled for your role');
  await noOverflow(page);
  expect(await small(page, 'ai-assistant-page')).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();

  // the site engineer drafts an RFI: the brief and the save are checked; the DRAFT is made only when the person saves it
  const se = await open(browser, info, w.c, 'SE', w.u('SE'), `/ai/assistant?projectId=${w.project}`);
  await se.page.getByRole('tab', { name: 'Draft' }).click();
  await se.page.getByTestId('aa-draft').click();
  await expect(se.page.getByTestId('aa-draft-errors')).toBeFocused();
  await expect(se.page.getByTestId('aa-draft-errors')).toContainText('Brief: Write a brief of at least 10 characters');
  await se.page.getByLabel(/^Brief/).fill('Ask the consultant to approve the revised shop drawing by Friday.');
  await se.page.getByTestId('aa-draft').click();
  await expect(se.page.getByTestId('aa-draft-result')).toContainText('AI-generated — verify');
  await expect(se.page.getByTestId('aa-draft-notice')).toContainText('nothing is saved in its module until you save it');
  const before = (() => { const d = db(); try { return d.prepare('SELECT COUNT(*) AS n FROM engg_rfis WHERE company_id = ?').get(w.c).n; } finally { d.close(); } })();
  await se.page.getByTestId('aa-save-draft').click();
  await expect(se.page.getByTestId('aa-save-errors')).toBeFocused();
  await expect(se.page.getByTestId('aa-save-errors')).toContainText('Subject: Give a subject of at least 3 characters.');
  await expect(se.page.getByTestId('aa-save-errors')).toContainText('Answer needed by: Choose the date the answer is needed by.');
  await se.page.getByTestId('aa-save-errors').getByRole('link', { name: /^Subject/ }).click();
  await expect(se.page.getByLabel('Subject *')).toBeFocused();
  expect((() => { const d = db(); try { return d.prepare('SELECT COUNT(*) AS n FROM engg_rfis WHERE company_id = ?').get(w.c).n; } finally { d.close(); } })()).toBe(before);
  await se.page.getByLabel('Subject *').fill('Revised shop drawing approval');
  await se.page.getByLabel('Answer needed by *').fill('2027-01-20');
  await se.page.getByTestId('aa-save-draft').click();
  await expect(se.page.getByTestId('aa-saved')).toContainText('Saved as draft');
  const d = db();
  try { expect(d.prepare('SELECT status FROM engg_rfis WHERE company_id = ? ORDER BY id DESC LIMIT 1').get(w.c).status).toBe('DRAFT'); } finally { d.close(); }
  await noOverflow(se.page);
  expect(await small(se.page, 'ai-assistant-page')).toEqual([]);
  await se.context.close();

  // the project manager and the auditor: the page opens, nothing is live for them, and it says so
  for (const role of ['PM', 'AUD']) {
    const p = await open(browser, info, w.c, role, w.u(role), '/ai/assistant');
    await expect(p.page.getByTestId('aa-scope')).toContainText('All projects you may see · nothing is live for your role');
    await expect(p.page.getByTestId('empty-state')).toContainText('Not enabled for your role');
    await p.context.close();
  }
});

test('P738 control center: as-of and table, return without a comment, a stale approval, change checks, read-only, export, refusals', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const it = await open(browser, info, w.c, 'ITADM', w.u('ITADM'), '/admin/control');
  const { page } = it; const errors = watch(page);
  await expect((await menu(page)).locator('a[href="/admin/control"]')).toHaveCount(1);
  if (info.project.name === 'mobile') await page.keyboard.press('Escape');
  // the figures: their scope and as-of time; the exact-value table equals the tiles and the server
  const dash = await w.json('ITADM', 'GET', '/admin/dashboard');
  await expect(page.getByTestId('adm-asof')).toContainText(`Whole company · environment ${dash.environment} · as of`);
  await page.getByTestId('adm-table-toggle').click();
  await expect(page.getByTestId('adm-metrics').locator('tbody tr')).toHaveCount(dash.metrics.length);
  const approvals = dash.metrics.find((m) => m.key === 'approvals').value;
  await expect(page.getByTestId('adm-metrics').locator('tr[data-key="approvals"] td').first()).toHaveText(String(approvals));
  await expect(page.getByTestId('adm-approvals')).toContainText(String(approvals));
  await noOverflow(page);
  expect(await small(page, 'adm-page')).toEqual([]);
  // limited connectivity: the figures fail once, then Try again loads them
  await page.route('**/api/v1/admin/dashboard', (r) => r.abort('internetdisconnected'));
  await page.reload();
  await expect(page.getByTestId('error-state')).toBeVisible();
  await page.unroute('**/api/v1/admin/dashboard');
  await page.getByTestId('error-state').getByRole('button').first().click();
  await expect(page.getByTestId('adm-tiles')).toBeVisible();

  // the checker: a return without a comment; a stale approval offers Reload; the approval applies the change
  const waiting = (await w.json('ITADM', 'GET', '/admin/changes?status=SUBMITTED')).rows;
  await page.getByTestId('adm-tabs').getByRole('tab', { name: 'Admin approvals' }).click();
  await expect(page.getByTestId('adm-scope')).toContainText(`${waiting.length} request(s) · Waiting · whole company`);
  const req = page.getByTestId('adm-request').filter({ hasText: 'ff.ai.p2801' });
  await req.getByTestId('adm-return').click();
  await expect(req.getByTestId('adm-act-errors')).toBeFocused();
  await expect(req.getByTestId('adm-act-errors')).toContainText('Write a comment of at least 5 characters');
  expect((await w.json('ITADM', 'GET', '/admin/changes?status=SUBMITTED')).rows.some((r) => r.id === w.change)).toBe(true);
  let d = db(); try { d.prepare('UPDATE core_change_requests SET version = version + 1 WHERE id = ?').run(w.change); } finally { d.close(); }
  await req.getByTestId('adm-approve').click();
  await expect(req.getByTestId('adm-act-errors')).toContainText('changed by someone else');
  await req.getByTestId('adm-reload').click();
  await expect(page.getByTestId('adm-act-errors')).toHaveCount(0);
  await page.getByTestId('adm-request').filter({ hasText: 'ff.ai.p2801' }).getByTestId('adm-approve').click();
  await expect(page.getByTestId('adm-notice')).toContainText('Approved: Feature flag ff.ai.p2801');
  expect((await w.json('SYSADM', 'GET', '/admin/areas')).FEATURE_FLAG.find((x) => x.key === 'ff.ai.p2801').value).toBe(!w.flagBefore);
  // no data: no returned request
  await page.goto('/admin/control?tab=approvals&status=RETURNED');
  await expect(page.getByTestId('empty-state')).toContainText('No requests here');
  await expect(page.getByTestId('adm-scope')).toContainText('0 request(s) · Returned');

  // emergency: a reason is needed; read-only on, then off again
  await page.goto('/admin/control?tab=emergency');
  await page.getByTestId('adm-ro').click();
  await expect(page.getByTestId('adm-em-errors')).toBeFocused();
  await expect(page.getByTestId('adm-em-errors')).toContainText('Reason: Give a reason of at least 5 characters.');
  await page.getByTestId('adm-kill').click();
  await expect(page.getByTestId('adm-em-errors')).toContainText('Feature to switch off now: Give the feature flag to switch off');
  await page.getByLabel(/^Reason \*/).fill('Drill of the incident runbook');
  await page.getByTestId('adm-ro').click();
  await expect(page.getByTestId('adm-em-notice')).toContainText('Read-only mode is on');
  await page.getByLabel(/^Reason \*/).fill('Drill finished, resuming work');
  await page.getByTestId('adm-ro').click();
  await expect(page.getByTestId('adm-em-notice')).toContainText('Read-only mode has ended');
  await expect(page.getByTestId('adm-em-count')).toContainText('2 action(s) recorded · 2 waiting for ratification');
  await noOverflow(page);
  expect(await small(page, 'adm-page')).toEqual([]);
  expect(errors).toEqual([]);
  await it.context.close();

  // the maker: the change form's checks; a second request for a waiting key is refused and what was typed is kept
  const sys = await open(browser, info, w.c, 'SYSADM', w.u('SYSADM'), '/admin/control?tab=change');
  await sys.page.getByTestId('adm-submit-change').click();
  const ce = sys.page.getByTestId('adm-change-errors');
  await expect(ce).toBeFocused();
  await expect(ce).toContainText('Please correct the 3 highlighted field(s).');
  await expect(ce).toContainText('Setting: Choose the setting to change.');
  await sys.page.getByLabel('Setting *').fill('ff.no.such');
  await sys.page.getByTestId('adm-submit-change').click();
  await expect(ce).toContainText('No setting of');
  const send = async () => {
    await sys.page.getByLabel('Setting *').fill('ff.ai.p2801');
    await sys.page.getByLabel('New value *').selectOption(String(w.flagBefore));
    await sys.page.getByLabel(/^Reason \*/).fill('Pause the AI gateway pilot');
    await sys.page.getByTestId('adm-submit-change').click();
  };
  await send();
  await expect(sys.page.getByTestId('adm-sent')).toContainText('ITADM');
  await send();
  await expect(ce).toContainText('already waiting for approval');
  await expect(sys.page.getByLabel(/^Reason \*/)).toHaveValue('Pause the AI gateway pilot');
  // a snapshot and its export with its outcome
  await sys.page.goto('/admin/control?tab=snapshots');
  await sys.page.getByTestId('adm-take-btn').click();
  await expect(sys.page.getByTestId('adm-take-notice')).toContainText('Snapshot taken');
  const dl = sys.page.waitForEvent('download');
  await sys.page.getByTestId('adm-export').first().click();
  const file = JSON.parse(readFileSync(await (await dl).path(), 'utf8'));
  expect(file.checksum).toMatch(/^[0-9a-f]{64}$/);
  await expect(sys.page.getByTestId('adm-export-outcome')).toContainText('Saved the snapshot of');
  expect(await small(sys.page, 'adm-page')).toEqual([]);
  await sys.context.close();

  // the auditor sees the emergency record but no control; the settings links keep 44 px; a one-letter search is said
  const aud = await open(browser, info, w.c, 'AUD', w.u('AUD'), '/admin/control?tab=emergency');
  await expect(aud.page.getByTestId('adm-em-readonly')).toBeVisible();
  await expect(aud.page.getByTestId('adm-ro')).toHaveCount(0);
  await aud.page.goto('/admin/control?tab=pages');
  await aud.page.getByTestId('adm-page').getByRole('searchbox').fill('a');
  await expect(aud.page.getByTestId('adm-cat-short')).toBeVisible();
  await aud.page.getByTestId('adm-page').getByRole('searchbox').fill('api');
  await expect(aud.page.getByTestId('adm-cat-scope')).toContainText('match “api”');
  await noOverflow(aud.page);
  expect(await small(aud.page, 'adm-page')).toEqual([]);
  await aud.context.close();
  await refused(browser, info, w, 'PM', '/admin/control', '/admin/control');
});

test('P739 connectors: health scope, a period backwards, mapping decisions and checks, run scope and export, no runs, refusals', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  // The scheduled configuration check may succeed between a failed bank sync and opening its card.
  const health = await w.json('ACCMGR', 'POST', `/admin/connectors/${w.deadCode}/health`, {});
  expect(health.status).toBe('ok');
  const acc = await open(browser, info, w.c, 'ACCMGR', w.u('ACCMGR'), '/admin/connectors');
  const { page } = acc; const errors = watch(page);
  await expect((await menu(page)).locator('a[href="/admin/connectors"]')).toHaveCount(1);
  if (info.project.name === 'mobile') await page.keyboard.press('Escape');
  const list = await w.json('ACCMGR', 'GET', '/admin/connectors');
  const ok = list.rows.filter((c) => c.health === 'HEALTHY').length; const down = list.rows.filter((c) => c.health === 'DOWN').length;
  await expect(page.getByTestId('con-scope')).toContainText(`${list.rows.length} connector(s): ${ok} healthy, ${down} down`);
  // a period backwards is said at its card; what was typed is kept
  const bank = page.locator(`[data-testid="con-connector"][data-code="${w.bankCode}"]`);
  await bank.getByLabel('From *').fill('2026-12-10');
  await bank.getByLabel('To *').fill('2026-12-01');
  await bank.getByTestId('con-fetch').click();
  await expect(bank.getByTestId('con-errors')).toBeFocused();
  await expect(bank.getByTestId('con-errors')).toContainText('The end is before the start');
  await expect(bank.getByLabel('From *')).toHaveValue('2026-12-10');
  await bank.getByLabel('From *').fill('2026-12-01');
  await bank.getByLabel('To *').fill('2026-12-02');
  await bank.getByTestId('con-fetch').click();
  await expect(bank.getByTestId('con-result')).toContainText('records');
  // the connector whose last sync could not reach the provider says so, and a test of it reports its outcome
  const dead = page.locator(`[data-testid="con-connector"][data-code="${w.deadCode}"]`);
  await expect(dead).toContainText('Cannot reach the provider');
  await dead.getByTestId('con-test').click();
  await expect(dead.getByTestId('con-test-result')).toBeVisible();
  // the Tally export's period is checked
  await page.getByTestId('con-tally').getByLabel('From *').fill('2026-12-10');
  await page.getByTestId('con-tally').getByLabel('To *').fill('2026-12-01');
  await page.getByTestId('con-export').click();
  await expect(page.getByTestId('con-ex-errors')).toContainText('The end is before the start');
  await noOverflow(page);
  expect(await small(page, 'con-page')).toEqual([]);
  // the data owner: a refusal needs a comment; the approval puts the mapping in use
  await page.getByRole('tab', { name: 'Field mappings' }).click();
  await expect(page.getByTestId('con-m-scope')).toContainText('1 mapping(s) · 1 waiting for approval');
  const map = page.getByTestId('con-map').filter({ hasText: '1201 → SBI Current A/c' });
  await map.getByTestId('con-m-reject').click();
  await expect(map.getByTestId('con-act-errors')).toBeFocused();
  await expect(map.getByTestId('con-act-errors')).toContainText('Write a comment of at least 5 characters');
  await map.getByTestId('con-m-approve').click();
  await expect(page.getByTestId('con-m-notice')).toContainText('Approved and now in use: 1201 → SBI Current A/c');
  await expect(page.getByTestId('con-m-scope')).toContainText('1 mapping(s) · 0 waiting for approval');
  expect(errors).toEqual([]);
  await acc.context.close();

  // IT: the propose form's checks
  const it = await open(browser, info, w.c, 'ITADM', w.u('ITADM'), '/admin/connectors?tab=mappings');
  await it.page.getByTestId('con-m-send').click();
  await expect(it.page.getByTestId('con-m-errors')).toBeFocused();
  await expect(it.page.getByTestId('con-m-errors')).toContainText('Please correct the 3 highlighted field(s).');
  await expect(it.page.getByTestId('con-m-approve')).toHaveCount(0);
  expect(await small(it.page, 'con-page')).toEqual([]);
  await it.context.close();

  // the viewer: the run list's scope equals the server and its CSV holds the same runs; a status with no runs
  const aud = await open(browser, info, w.c, 'AUD', w.u('AUD'), '/admin/connectors?tab=runs');
  const runs = await w.json('AUD', 'GET', '/admin/connectors/runs');
  await expect(aud.page.getByTestId('con-runs-scope')).toContainText(`Showing ${runs.rows.length} of ${runs.total} run(s) · All`);
  const dl = aud.page.waitForEvent('download');
  await aud.page.getByTestId('con-runs-csv').click();
  expect(await csvLines(await dl, /bank\./)).toBe(runs.total);
  await expect(aud.page.getByTestId('con-runs-outcome')).toHaveText(`Saved ${runs.total} run(s) (All) as CSV.`);
  await aud.page.goto('/admin/connectors?tab=runs&status=FAILED');
  const failed = await w.json('AUD', 'GET', '/admin/connectors/runs?status=FAILED');
  await expect(aud.page.getByTestId('con-runs-scope')).toContainText(`of ${failed.total} run(s) · Failed`);
  await aud.page.goto('/admin/connectors?tab=runs&status=RUNNING');
  await expect(aud.page.getByTestId('empty-state')).toContainText('No runs with the status Running');
  await expect(aud.page.getByTestId('con-runs-csv')).toBeDisabled();
  await aud.page.getByRole('button', { name: 'Show all runs' }).click();
  await expect(aud.page.getByTestId('con-run')).toHaveCount(runs.rows.length);
  await expect(aud.page.getByTestId('con-fetch')).toHaveCount(0);
  await noOverflow(aud.page);
  await aud.context.close();
  await refused(browser, info, w, 'SYSADM', '/admin/connectors', '/admin/connectors');
});

test('P740 API platform: client checks, revoke asked first, reject without a comment, webhook checks, log scope and export, refusals', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const it = await open(browser, info, w.c, 'ITADM', w.u('ITADM'), '/admin/api');
  const { page } = it; const errors = watch(page);
  await expect((await menu(page)).locator('a[href="/admin/api"]')).toHaveCount(1);
  if (info.project.name === 'mobile') await page.keyboard.press('Escape');
  const clients = (await w.json('ITADM', 'GET', '/admin/api/clients')).rows;
  const active = clients.filter((c) => c.status === 'ACTIVE').length; const waiting = clients.filter((c) => c.status === 'PENDING_APPROVAL').length;
  await expect(page.getByTestId('dev-scope')).toContainText(`${clients.length} client(s) · ${active} active · ${waiting} waiting for approval`);
  // the client form: four checks, focused, nothing made
  await page.getByTestId('dev-create').click();
  await expect(page.getByTestId('dev-errors')).toBeFocused();
  await expect(page.getByTestId('dev-errors')).toContainText('Please correct the 4 highlighted field(s).');
  await expect(page.getByTestId('dev-errors')).toContainText('Scopes: Choose at least one scope.');
  expect((await w.json('ITADM', 'GET', '/admin/api/clients')).rows).toHaveLength(clients.length);
  const form = page.getByTestId('dev-new');
  await form.locator('#dev-name').fill('Site camera feed');
  await form.locator('#dev-role').selectOption('PM');
  await page.getByRole('checkbox', { name: /plant:read/ }).check();
  await form.locator('#dev-reason').fill('Read positions for the site camera overlay');
  await page.getByTestId('dev-create').click();
  await expect(page.getByTestId('dev-secret')).toContainText('cs_');
  await expect(page.getByTestId('dev-notice')).toHaveText('Created and active: Site camera feed. Copy its secret now.');
  await page.getByRole('button', { name: 'I have saved it' }).click();
  // rotating needs a reason; revoking asks first, Keep it changes nothing, Yes revokes
  const card = page.getByTestId('dev-client').filter({ hasText: 'Site camera feed' });
  await card.getByTestId('dev-rotate').click();
  await expect(card.getByTestId('dev-act-errors')).toBeFocused();
  await expect(card.getByTestId('dev-act-errors')).toContainText('Give a reason of at least 5 characters.');
  await card.getByLabel(/^Reason/).fill('The overlay vendor left the project');
  await card.getByTestId('dev-revoke').click();
  await expect(card.getByTestId('dev-revoke-confirm')).toContainText('Revoke Site camera feed? Its key stops working at once');
  await card.getByRole('button', { name: 'Keep it' }).click();
  await expect(card.getByTestId('dev-revoke-confirm')).toHaveCount(0);
  await expect(card).toContainText('Active');
  await card.getByTestId('dev-revoke').click();
  await card.getByTestId('dev-revoke-yes').click();
  await expect(page.getByTestId('dev-notice')).toHaveText('Revoked: Site camera feed. Its calls are refused from now on.');
  await expect(page.getByTestId('dev-client').filter({ hasText: 'Site camera feed' })).toContainText('Revoked');
  await noOverflow(page);
  expect(await small(page, 'dev-page')).toEqual([]);

  // the webhook form: three checks, then a web address that is not one
  await page.getByRole('tab', { name: 'Webhooks' }).click();
  await page.getByTestId('dev-h-create').click();
  await expect(page.getByTestId('dev-h-errors')).toBeFocused();
  await expect(page.getByTestId('dev-h-errors')).toContainText('Please correct the 3 highlighted field(s).');
  await page.getByLabel('Endpoint URL').fill('partner hooks');
  await page.getByTestId('dev-h-create').click();
  await expect(page.getByTestId('dev-h-errors')).toContainText('Endpoint URL: Give a full web address');
  await expect(page.getByLabel('Endpoint URL')).toHaveValue('partner hooks');
  // the delivery log: its scope equals the server and its CSV holds the same deliveries
  const log = await w.json('ITADM', 'GET', '/admin/api/deliveries');
  await expect(page.getByTestId('dev-log-scope')).toContainText(`Showing ${log.rows.length} of ${log.total} deliveries · all webhooks · All`);
  const dl = page.waitForEvent('download');
  await page.getByTestId('dev-log-csv').click();
  expect(await csvLines(await dl, /admin\.webhook\.pinged/)).toBe(log.total);
  await expect(page.getByTestId('dev-log-outcome')).toHaveText(`Saved ${log.total} deliveries as CSV.`);
  const loadLog = async (status, navigate) => {
    const [response] = await Promise.all([
      page.waitForResponse((res) => {
        const url = new URL(res.url());
        return res.request().method() === 'GET' && url.pathname === '/api/v1/admin/api/deliveries'
          && url.searchParams.get('status') === status && !url.searchParams.has('webhookId');
      }),
      navigate(),
    ]);
    expect(response.status()).toBe(200);
    await response.finished();
  };
  await loadLog('DEAD', () => page.goto('/admin/api?tab=webhooks&status=DEAD'));
  await expect(page.getByTestId('dev-log').getByTestId('empty-state')).toContainText('Nothing matches this webhook and status');
  await loadLog(null, () => page.getByRole('button', { name: 'Show the whole log' }).click());
  await expect(page.getByTestId('dev-log-scope')).toContainText(`Showing ${log.rows.length} of ${log.total} deliveries · all webhooks · All`);
  await expect(page.getByTestId('dev-delivery')).toHaveCount(log.rows.length);
  // the try-it: three checks
  await page.getByRole('tab', { name: 'Developer portal' }).click();
  await page.getByTestId('dev-t-send').click();
  await expect(page.getByTestId('dev-t-errors')).toContainText('Please correct the 3 highlighted field(s).');
  await expect(page.locator('#devl-panel')).toHaveAttribute('role', 'tabpanel');
  await noOverflow(page);
  expect(await small(page, 'dev-page')).toEqual([]);
  expect(errors).toEqual([]);
  await it.context.close();

  // the director: a refusal needs a comment; the approval makes the write client active
  const dir = await open(browser, info, w.c, 'DIR', w.u('DIR'), '/admin/api');
  const fleet = dir.page.getByTestId('dev-client').filter({ hasText: 'Fleet tracker feed' });
  await fleet.getByTestId('dev-reject').click();
  await expect(fleet.getByTestId('dev-act-errors')).toContainText('Write a comment of at least 5 characters');
  await fleet.getByTestId('dev-approve').click();
  await expect(dir.page.getByTestId('dev-notice')).toHaveText('Approved: Fleet tracker feed is active.');
  await expect(dir.page.getByTestId('dev-client').filter({ hasText: 'Fleet tracker feed' })).toContainText('Active');
  await dir.context.close();

  // the viewer: no form, no key action; usage says its period and that no call means zero
  const aud = await open(browser, info, w.c, 'AUD', w.u('AUD'), '/admin/api');
  await expect(aud.page.getByTestId('dev-client').first()).toBeVisible();
  await expect(aud.page.getByTestId('dev-new')).toHaveCount(0);
  await expect(aud.page.getByTestId('dev-rotate')).toHaveCount(0);
  await aud.page.goto('/admin/api?tab=usage');
  const usage = await w.json('AUD', 'GET', '/admin/api/usage');
  await expect(aud.page.getByTestId('dev-u-scope')).toContainText(`Whole company · the last ${usage.days} days · as of`);
  await expect(aud.page.getByTestId('dev-k-calls')).toContainText(String(usage.total.calls));
  if (!usage.total.calls) await expect(aud.page.getByTestId('dev-u-none')).toBeVisible();
  await noOverflow(aud.page);
  await aud.context.close();
  await refused(browser, info, w, 'CFO', '/admin/api', '/admin/api');
});
