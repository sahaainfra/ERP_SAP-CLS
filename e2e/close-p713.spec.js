// Part 26.04 (briefs P713–P715): a closeout, the lessons learned and the benchmarks.
import { test, expect } from '@playwright/test';
import { H, noOverflow, open } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { clsWorld } from './cls-fixture.js';

// P713–P715 at desktop, tablet and phone on the fixture of e2e/cls-fixture.js (closeout drafts for Tower A with an approved, frozen P&L snapshot;
// Pump house B in approval; Annexe C and Depot D approved with their benchmarks; two published lessons, a draft and a rejected one of the
// project manager, a submitted one for Tower A). Each test reads a world of its own, since each changes it. Every form checks what the server
// checks before sending, in a summary that takes the focus and at the field, and keeps what was typed; a change made by someone else offers a
// reload; roles that only read are offered nothing to change and the server agrees; the benchmarks add up to what the server holds; nothing
// scrolls sideways (M-01).
const worlds = {};
const worldOf = (request, info, own) => { const k = `${info.project.name}${own}`; worlds[k] ??= clsWorld(request, `c${own}${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[k]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, w.u(role), path);
const call = (request, w, role, method, path, data) => request[method](`/api/v1${path}`, { headers: H(role, w.c, w.u(role)), data });
const draftOf = async (request, w, role, code) => { const r = await call(request, w, role, 'get', `/ui/drafts/${code}`); return r.ok() ? (await r.json()).data ?? null : null; };
const denied = async (browser, info, w, role, path) => { const { page, context } = await as(browser, info, w, role, path); await expect(page.getByTestId('no-permission')).toBeVisible(); const nav = await menu(page); await expect(nav.locator(`a[href="${path.split('?')[0]}"]`)).toHaveCount(0); await context.close(); };
const pdf = (name) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n% ${name}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`) });

test('P713 a closeout: none and missing, items recorded with evidence, the final account checked and saved, a stale save reloaded; readers and refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'r');
  // no closeout chosen and one that does not exist: said, with the way back
  { const { page, context } = await as(browser, info, w, 'PM', '/close/closure');
    await expect(page.getByTestId('close-closure')).toHaveAttribute('data-state', 'none'); await expect(page.getByTestId('cs-back')).toHaveAttribute('href', '/close/closures');
    await page.goto('/close/closure?id=999999'); await expect(page.getByTestId('cs-missing')).toContainText('This closeout does not exist');
    await expect((await menu(page)).locator('a[href="/close/closure"]')).toHaveCount(0); await context.close(); }
  const at = `/close/closure?id=${w.closureA}`;
  const { page, context } = await as(browser, info, w, 'PM', at);
  await expect(page.getByTestId('close-closure')).toHaveAttribute('data-status', 'DRAFT');
  // the request waits for the checklist: no button, the blockers are listed
  await expect(page.getByTestId('cs-request')).toHaveCount(0); await expect(page.getByTestId('cs-blockers')).toContainText('Retention and securities released or settled');
  // an item: done without evidence is refused at the field; with a note it is recorded
  await page.getByTestId('ci-edit-RETENTION').click(); await expect(page.getByTestId('ci-edit-RETENTION')).toHaveAttribute('aria-expanded', 'true');
  await page.getByTestId('ci-done-RETENTION').click();
  const ciErr = page.getByTestId('ci-errors'); await expect(ciErr).toBeFocused(); await expect(ciErr).toContainText('Attach the evidence or say how it was done');
  await expect(page.getByTestId('ci-note-RETENTION')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('ci-note-RETENTION').fill('Released by the client on 2026-11-28'); await page.getByTestId('ci-done-RETENTION').click();
  await expect(page.getByTestId('ci-recorded')).toContainText('recorded as Met');
  await expect(page.locator('[data-testid="cs-item"][data-code="RETENTION"]')).toHaveAttribute('data-status', 'DONE');
  // a mandatory item cannot be set aside; the archive item (not mandatory) can, with a reason
  await page.getByTestId('ci-edit-RECORDS').click(); await page.getByTestId('ci-na-RECORDS').click(); await expect(ciErr).toContainText('Say why the item does not apply');
  await page.getByTestId('ci-note-RECORDS').fill('Records kept by the client'); await page.getByTestId('ci-na-RECORDS').click();
  await expect(page.locator('[data-testid="cs-item"][data-code="RECORDS"]')).toHaveAttribute('data-status', 'NOT_APPLICABLE');
  await page.getByTestId('ci-edit-GUARANTEES').click(); await expect(page.getByTestId('ci-na-GUARANTEES')).toHaveCount(0); await page.getByTestId('ci-cancel').click();
  // the evidence is uploaded with the item
  await page.getByTestId('ci-edit-GUARANTEES').click(); await page.getByTestId('ci-file-GUARANTEES').setInputFiles(pdf('bg-return.pdf')); await page.getByTestId('ci-done-GUARANTEES').click();
  await expect(page.locator('[data-testid="cs-item"][data-code="GUARANTEES"]')).toHaveAttribute('data-status', 'DONE');
  // the final account: wrong amount and a day to come, then no signed copy; what was typed is kept
  await page.getByTestId('fa-value').fill('12.345'); await page.getByTestId('fa-on').fill('2999-01-01'); await page.getByTestId('fa-save').click();
  const faErr = page.getByTestId('fa-errors'); await expect(faErr).toBeFocused();
  await expect(faErr).toContainText('Enter the agreed amount in rupees'); await expect(faErr).toContainText('cannot be agreed after today'); await expect(faErr).toContainText('Attach the signed copy');
  await expect(page.getByTestId('fa-value')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('fa-value').fill('11850000'); await page.getByTestId('fa-on').fill('2026-11-30'); await page.getByTestId('fa-save').click();
  await expect(faErr).toContainText('Attach the signed copy'); await expect(page.getByTestId('fa-value')).toHaveValue('11850000');
  // someone else changes the closeout meanwhile: the save is refused with Reload
  const live = (await (await call(request, w, 'PM', 'get', `/close/closures/${w.closureA}`)).json()).data;
  expect((await call(request, w, 'COMMGR', 'patch', `/close/closures/${w.closureA}`, { rowVersion: live.version, summary: 'Commercial note' })).status()).toBe(200);
  await page.getByTestId('fa-file').setInputFiles(pdf('final-account.pdf')); await page.getByTestId('fa-snap').selectOption(String(w.snapshot)); await page.getByTestId('fa-save').click();
  await expect(faErr).toContainText('changed since you opened it'); await page.getByTestId('fa-reload').click();
  await expect(page.getByTestId('fa-sum')).toHaveValue('Commercial note');
  await page.getByTestId('fa-value').fill('11850000'); await page.getByTestId('fa-on').fill('2026-11-30'); await page.getByTestId('fa-file').setInputFiles(pdf('final-account.pdf'));
  await page.getByTestId('fa-snap').selectOption(String(w.snapshot)); await page.getByTestId('fa-save').click();
  await expect(page.getByTestId('fa-current')).toContainText('agreed on 2026-11-30'); await expect(page.getByTestId('cs-k-margin')).toContainText('12.5');
  await noOverflow(page); await context.close();
  // in approval: the project manager is told it is locked; the auditor reads and is offered nothing; the server refuses the auditor
  { const r = await as(browser, info, w, 'PM', `/close/closure?id=${w.closureB}`); await expect(r.page.getByTestId('cs-locked')).toBeVisible(); await expect(r.page.getByTestId('cs-state')).toContainText('In approval'); await expect(r.page.getByTestId('fa-save')).toHaveCount(0); await r.context.close(); }
  { const r = await as(browser, info, w, 'AUD', at); await expect(r.page.getByTestId('cs-readonly')).toBeVisible(); await expect(r.page.getByTestId('ci-edit-DEMOB')).toHaveCount(0); await expect(r.page.getByTestId('fa-form')).toHaveCount(0); await r.context.close(); }
  expect((await call(request, w, 'AUD', 'patch', `/close/closures/${w.closureA}`, { summary: 'x' })).status()).toBe(403);
  await denied(browser, info, w, 'X-CLI', at);
});

test('P714 lessons: written by who may, checked, kept as a draft, submitted by the author; the link marks its lesson; readers and refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'l');
  const { page, context } = await as(browser, info, w, 'PM', '/close/lessons');
  await expect(page.getByTestId('ll-scope')).toContainText('published, and your own');
  // untouched: no draft
  const add = page.getByTestId('ll-add'); await add.click(); await expect(add).toHaveAttribute('aria-expanded', 'true');
  await page.getByTestId('ll-title').focus(); await page.getByTestId('ll-what').focus();
  await page.waitForTimeout(2_000); expect(await draftOf(request, w, 'PM', 'close.new_lesson')).toBeNull();
  // nothing typed, then too short: the summary takes the focus and names the fields
  await page.getByTestId('ll-save').click();
  const errors = page.getByTestId('ll-errors'); await expect(errors).toBeFocused();
  await expect(errors).toContainText('Enter a title of 5 to 200 characters'); await expect(errors).toContainText('Say what happened'); await expect(errors).toContainText('Give the recommendation');
  await page.getByTestId('ll-title').fill('Crane'); await page.getByTestId('ll-what').fill('Late'); await page.getByTestId('ll-rec').fill('Book it'); await page.getByTestId('ll-save').click();
  await expect(errors).not.toContainText('Enter a title'); await expect(page.getByTestId('ll-what')).toHaveAttribute('aria-invalid', 'true'); await expect(page.getByTestId('ll-title')).toHaveValue('Crane');
  // typed: kept as a draft and offered back
  await page.getByTestId('ll-title').fill('Survey the shaft before ordering rails'); await page.getByTestId('ll-title').blur();
  await expect.poll(() => draftOf(request, w, 'PM', 'close.new_lesson').then((d) => d?.payload?.title ?? null), { timeout: 10_000 }).toBe('Survey the shaft before ordering rails');
  await page.reload(); await page.getByTestId('ll-add').click(); await page.getByTestId('draft-banner').getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByTestId('ll-title')).toHaveValue('Survey the shaft before ordering rails');
  await page.getByTestId('ll-what').fill('The rails were cut to the drawing and did not fit the built shaft.'); await page.getByTestId('ll-rec').fill('Survey the built shaft before the rails are ordered.');
  await page.getByTestId('ll-save').click(); await expect(page.getByTestId('ll-made')).toContainText('was saved as a draft');
  await expect.poll(() => draftOf(request, w, 'PM', 'close.new_lesson')).toBeNull();
  // the author submits a draft; a published lesson of someone else offers nothing
  await page.getByTestId(`ll-submit-${w.lessonDraft}`).click(); await expect(page.getByTestId('ll-submitted')).toContainText('the project controls manager reviews it');
  await expect(page.getByTestId(`ll-${w.lessonDraft}`)).toHaveAttribute('data-status', 'SUBMITTED'); await expect(page.getByTestId(`ll-submit-${w.lessonQuality}`)).toHaveCount(0);
  // the search and filters are in the address; an empty result clears
  await page.getByTestId('ll-q').fill('waterproofing'); await page.getByTestId('ll-search').click();
  await expect(page.getByTestId('ll-card')).toHaveCount(1); expect(new URL(page.url()).searchParams.get('q')).toBe('waterproofing');
  await page.getByTestId('ll-fcat').selectOption('SAFETY'); await expect(page.getByTestId('empty-state')).toContainText('No lessons match');
  await page.getByTestId('ll-clear-empty').click(); await expect(page.getByTestId('ll-scope')).toContainText('Text: any');
  await noOverflow(page); await context.close();
  // the link marks its lesson; a lesson the reader cannot list is said
  { const r = await as(browser, info, w, 'PCMGR', `/close/lessons?id=${w.lessonPlanning}`); await expect(r.page.getByTestId(`ll-${w.lessonPlanning}`)).toHaveAttribute('aria-current', 'true');
    await r.page.goto(`/close/lessons?id=${w.lessonA}`); await expect(r.page.getByTestId('ll-not-listed')).toBeVisible(); await r.context.close(); }
  // the auditor reads only: no Write a lesson, and the server agrees
  { const r = await as(browser, info, w, 'AUD', '/close/lessons'); await expect(r.page.getByTestId('ll-readonly')).toBeVisible(); await expect(r.page.getByTestId('ll-add')).toHaveCount(0); await r.context.close(); }
  expect((await call(request, w, 'AUD', 'post', '/close/lessons', { title: 'An auditor lesson', category: 'OTHER', impact: 'NEGATIVE', whatHappened: 'Something happened here', recommendation: 'Do it differently next' })).status()).toBe(403);
  for (const role of ['X-CLI', 'SYSADM']) await denied(browser, info, w, role, '/close/lessons');
});

test('P715 benchmarks: scope, units, values per project and a total that reconcile with the server; the metric in the address; refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const w = await worldOf(request, info, 'b');
  const server = (await (await call(request, w, 'PM', 'get', '/close/benchmarks')).json()).data;
  const { page, context } = await as(browser, info, w, 'PM', '/close/benchmarks');
  await expect(page.getByTestId('bm-row')).toHaveCount(server.length);
  const projects = new Set(server.flatMap((m) => m.values.map((x) => x.project)));
  await expect(page.getByTestId('bm-scope')).toContainText(`${server.length} metric(s) from ${projects.size} closed project(s) across the company`);
  await expect(page.getByTestId('bm-scope')).toContainText('Latest approval: 2026-11-20');
  for (const m of server) {
    const r = page.locator(`[data-testid="bm-row"][data-code="${m.metricCode}"]`);
    await expect(r.locator('td').nth(1)).toHaveText(m.unit); await expect(r.locator('td').nth(2)).toHaveText(String(m.count)); await expect(r.locator('td').nth(4)).toHaveText(String(m.median));
    await page.getByTestId(`bm-open-${m.metricCode}`).click(); await expect(r.getByTestId('bm-value')).toHaveCount(m.values.length);
  }
  await expect(page.getByTestId('bm-total')).toContainText(`${server.length} metric(s)`); await expect(page.getByTestId('bm-total').locator('td').first()).toHaveText(String(projects.size));
  // the metric filter is in the address and sent to the server
  await page.getByTestId('bm-metric').selectOption('MARGIN_PCT');
  await expect(page.getByTestId('bm-row')).toHaveCount(1); expect(new URL(page.url()).searchParams.get('metricCode')).toBe('MARGIN_PCT');
  await expect(page.getByTestId('bm-scope')).toContainText('Metric: Final operating margin'); await expect(page.locator('[data-testid="bm-row"] td').nth(4)).toHaveText('10.25');
  await page.goBack(); await expect(page.getByTestId('bm-row')).toHaveCount(server.length);
  await noOverflow(page); await expect((await menu(page)).locator('a[href="/close/benchmarks"]')).toHaveCount(1); await context.close();
  { const r = await as(browser, info, w, 'AUD', '/close/benchmarks?metricCode=DURATION_DAYS'); await expect(r.page.getByTestId('bm-row')).toHaveCount(1); await expect(r.page.getByTestId('bm-metric')).toHaveValue('DURATION_DAYS'); await r.context.close(); }
  for (const role of ['SE', 'X-CLI', 'SYSADM']) await denied(browser, info, w, role, '/close/benchmarks');
});
