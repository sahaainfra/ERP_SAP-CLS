import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';
import { test, expect } from '@playwright/test';
import { api, company, jpeg, noOverflow, open, watch, world, worker } from './hse-helpers.js';
import { evidence } from './output.js';

// Part 19.01 in the browser (development-header mode, port 3100): the HSE engineer makes the HSE plan and a HIRA, the project manager (and the HSE head) approve; a JSA is built, released by another person and acknowledged;
// the induction is recorded on the phone layout with the quiz; a toolbox talk takes attendance by badge; the library and the compliance report show it. Desktop and mobile.
const OUT = evidence('docs/erp/screenshots/hse-plans');
const shot = async (page, name, info) => page.screenshot({ path: `${OUT}/${info.project.name}-${name}.png`, fullPage: true });
const QUIZ = [{ q: 'Is a helmet worn on site?', options: ['Always', 'Sometimes'], correct: 0 }, { q: 'Who may stop unsafe work?', options: ['Only the engineer', 'Anyone'], correct: 1 }];
test('HSE: plan and HIRA with their approvals, JSA, induction by badge with the quiz, toolbox talk attendance, library and compliance', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const t = `h${info.project.name === 'mobile' ? 'm' : 'd'}${Date.now().toString(36).slice(-4)}`; const c = await company(request, t.toUpperCase()); const s = world(c, t, [['he', 'HSEE'], ['ho', 'HSEO'], ['pm', 'PM'], ['se', 'SE'], ['cs', 'CSUP']]); const w = worker(c, 'Ramesh Kumar', `W${t.slice(-3)}`);
  await api(request, c, 'HSEO', s.u('ho'), 'post', '/hse/induction-content', { code: 'SITE-IND', title: 'Site safety induction', body: 'Helmets, harness and housekeeping are compulsory.', quiz: QUIZ, passPct: 50, validityDays: 365, projectId: s.A });
  const he = await open(browser, info, c, 'HSEE', s.u('he'), '/hse/plans?new=1'); const p = he.page; const errors = watch(p);
  // the HSE plan
  await expect(p.getByTestId('hse-plan-form')).toBeVisible(); await p.getByTestId('hse-project').selectOption(String(s.A)); await p.getByTestId('hse-site').selectOption(String(s.site)); await p.getByTestId('hse-plan-title').fill('HSE plan for Tower A'); await p.getByTestId('hse-plan-hospital').fill('City Hospital, 2 km');
  await p.getByTestId('hse-plan-assembly').fill('Gate 1\nCanteen lawn'); await p.getByTestId('hse-plan-contact').first().locator('input').nth(0).fill('Dr Mehta'); await p.getByTestId('hse-plan-contact').first().locator('input').nth(2).fill('9810000001'); await noOverflow(p); await shot(p, '1-plan-form', info);
  await p.getByTestId('hse-plan-save').click(); await expect(p.getByTestId('hse-plan-object')).toHaveAttribute('data-status', 'DRAFT'); await expect(p.getByTestId('hse-plan-view')).toContainText('City Hospital'); await p.getByTestId('hse-submit').click(); await expect(p.getByTestId('hse-plan-object')).toHaveAttribute('data-status', 'SUBMITTED'); const planUrl = p.url().replace(/^https?:\/\/[^/]+/, '');
  const pm = await open(browser, info, c, 'PM', s.u('pm'), planUrl); await expect(pm.page.getByTestId('hse-decide')).toBeVisible(); await pm.page.getByTestId('hse-approve').click(); await expect(pm.page.getByTestId('hse-note')).toBeVisible();
  const ho = await open(browser, info, c, 'HSEO', s.u('ho'), planUrl); await ho.page.getByTestId('hse-approve').click(); await expect(ho.page.getByTestId('hse-plan-object')).toHaveAttribute('data-status', 'APPROVED'); await noOverflow(ho.page); await shot(ho.page, '2-plan-approved', info);
  // the HIRA: the score is shown as the matrix is filled, the server decides the level
  await p.goto('/hse/hira?new=1'); await p.getByTestId('hse-project').selectOption(String(s.A)); await p.getByTestId('hse-hira-title').fill('Footing excavation'); await p.getByTestId('hse-hira-activity').fill('Excavation'); await p.getByTestId('hse-hira-hazard').fill('Collapse of the sides');
  await p.getByTestId('hse-hira-c').selectOption('4'); await p.getByTestId('hse-hira-l').selectOption('3'); await expect(p.getByTestId('hse-hira-score')).toContainText('12'); await p.getByTestId('hse-hira-controls').fill('Shoring and a ladder every 15 m'); await p.getByTestId('hse-hira-rc').selectOption('2'); await p.getByTestId('hse-hira-rl').selectOption('2'); await expect(p.getByTestId('hse-hira-residual')).toContainText('4');
  await noOverflow(p); await shot(p, '3-hira-form', info); await p.getByTestId('hse-hira-save').click(); await expect(p.getByTestId('hse-hira-object')).toHaveAttribute('data-status', 'DRAFT'); await expect(p.getByTestId('hse-hira-table')).toContainText('Collapse'); await p.getByTestId('hse-submit').click(); await expect(p.getByTestId('hse-hira-object')).toHaveAttribute('data-status', 'SUBMITTED');
  await pm.page.goto(p.url().replace(/^https?:\/\/[^/]+/, '')); await pm.page.getByTestId('hse-approve').click(); await expect(pm.page.getByTestId('hse-hira-object')).toHaveAttribute('data-status', 'APPROVED'); await noOverflow(pm.page); await shot(pm.page, '4-hira-approved', info);
  // the JSA: built by the site engineer, released by the HSE engineer, acknowledged by badge
  const se = await open(browser, info, c, 'SE', s.u('se'), '/hse/jsa?new=1'); const q = se.page; await q.getByTestId('hse-project').selectOption(String(s.A)); await q.getByTestId('hse-jsa-task').fill('Excavate footing F1'); await q.getByTestId('hse-jsa-step-text').first().fill('Mark out the footing'); await q.getByTestId('hse-jsa-step-hazard').first().fill('Buried cables'); await q.getByTestId('hse-jsa-step-control').first().fill('Scan with a cable detector');
  await q.getByTestId('hse-jsa-add').click(); await q.getByTestId('hse-jsa-step-text').nth(1).fill('Excavate'); await q.getByTestId('hse-jsa-step-hazard').nth(1).fill('Collapse'); await q.getByTestId('hse-jsa-step-control').nth(1).fill('Shoring'); await noOverflow(q); await q.getByTestId('hse-jsa-save').click(); await expect(q.getByTestId('hse-jsa-object')).toHaveAttribute('data-status', 'DRAFT'); await expect(q.getByTestId('hse-jsa-release')).toHaveCount(0); const jsaUrl = q.url().replace(/^https?:\/\/[^/]+/, '');
  await he.page.goto(jsaUrl); await he.page.getByTestId('hse-jsa-release').click(); await expect(he.page.getByTestId('hse-jsa-object')).toHaveAttribute('data-status', 'ISSUED'); await he.page.getByTestId('hse-jsa-badge').fill(w.badge); await he.page.getByTestId('hse-jsa-sign-badge').click(); await expect(he.page.getByTestId('hse-jsa-crew')).toContainText('Ramesh Kumar'); await noOverflow(he.page); await shot(he.page, '5-jsa', info);
  // the induction on the phone layout: choose the site and the content, answer the quiz, scan the badge
  await p.goto('/hse/induction'); await expect(p.getByTestId('hse-induct')).toBeVisible(); await p.getByTestId('hse-ind-site').selectOption(String(s.site)); await p.getByTestId('hse-ind-content').selectOption({ label: 'Site safety induction' }); await expect(p.getByTestId('hse-ind-question')).toHaveCount(2);
  await p.getByTestId('hse-ind-q0-o0').check(); await p.getByTestId('hse-ind-q1-o1').check(); await p.getByTestId('hse-ind-badge').fill(w.badge); await noOverflow(p); await shot(p, '6-induction', info); await p.getByTestId('hse-ind-submit').click(); await expect(p.getByTestId('hse-ind-result')).toContainText('Passed with 100%');
  await p.getByTestId('hse-ind-check-badge').fill(w.badge); await p.getByTestId('hse-ind-check-go').click(); await expect(p.getByTestId('hse-ind-check-result')).toHaveAttribute('data-valid', 'true'); await noOverflow(p);
  // the toolbox talk with the attendance by badge
  const cs = await open(browser, info, c, 'CSUP', s.u('cs'), '/hse/toolbox?new=1'); const r = cs.page; await r.getByTestId('hse-project').selectOption(String(s.A)); await r.getByTestId('hse-site').selectOption(String(s.site)); await r.getByTestId('hse-tbt-topic-text').fill('Working at height'); await r.getByTestId('hse-tbt-by').fill('Foreman Raju'); await r.getByTestId('hse-tbt-create').click();
  await expect(r.getByTestId('hse-talk-object')).toHaveAttribute('data-status', 'DRAFT'); await r.getByTestId('hse-tbt-badge').fill(w.badge); await r.getByTestId('hse-tbt-add-badge').click(); await expect(r.getByTestId('hse-tbt-list')).toContainText('Ramesh Kumar'); await r.getByTestId('hse-tbt-name').fill('Visitor Vikram'); await r.getByTestId('hse-tbt-add-name').click(); await expect(r.getByTestId('hse-tbt-count')).toContainText('2 attendee');
  await r.getByTestId('hse-tbt-photo').setInputFiles({ name: 'talk.jpg', mimeType: 'image/jpeg', buffer: jpeg('talk') }); await expect(r.getByTestId('hse-tbt-count')).toContainText('1 photo'); await noOverflow(r); await shot(r, '7-toolbox', info); await r.getByTestId('hse-tbt-complete').click(); await expect(r.getByTestId('hse-talk-object')).toHaveAttribute('data-status', 'APPROVED');
  // the library and the compliance report
  await ho.page.goto('/hse/library'); await expect(ho.page.getByTestId('hse-library')).toBeVisible(); await ho.page.getByText('New talk topic').click(); await ho.page.getByTestId('hse-tp-code').fill('TB-HEIGHT'); await ho.page.getByTestId('hse-tp-title').fill('Working at height'); await ho.page.getByTestId('hse-tp-save').click(); await expect(ho.page.getByTestId('hse-topic-note')).toBeVisible(); await noOverflow(ho.page); await shot(ho.page, '8-library', info);
  await pm.page.goto('/hse/compliance'); await expect(pm.page.getByTestId('hse-compliance')).toBeVisible(); await expect(pm.page.getByTestId('hse-cmp-totals')).toContainText('1 talk'); await noOverflow(pm.page); await shot(pm.page, '9-compliance', info); const dl = pm.page.waitForEvent('download'); await pm.page.getByTestId('hse-cmp-export').click(); expect((await dl).suggestedFilename()).toContain('compliance');
  await ho.page.goto('/hse/plans'); await expect(ho.page.getByTestId('hse-plans')).toBeVisible(); await ho.page.goto('/hse/hira'); await expect(ho.page.getByTestId('hse-hira-summary')).toContainText('1 approved'); expect(errors, errors.join('\n')).toEqual([]);
});

test('P544 HIRA register preserves the scoped assessment list', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const tag = 'hr' + Date.now().toString(36).slice(-6);
  const c = await company(request, tag.toUpperCase());
  const s = world(c, tag, [['he', 'HSEE'], ['cs', 'CSUP'], ['ho', 'HSEO']]);
  const user = s.u('he');
  const path = '/hse/hira';
  const record = await api(request, c, 'HSEE', user, 'post', path, {
    projectId: s.A, siteId: s.site, title: 'Fixture floor inspection', activityType: 'Inspection',
    hazards: [{ activity: 'Inspection', hazard: 'Uneven surface', c: 3, l: 2, controls: 'Marked walkway', rc: 2, rl: 1 }],
  });
  const { page, context } = await open(browser, info, c, 'HSEE', user, path);
  const list = page.getByTestId('list-hse.hira');
  const row = list.locator('a[href="/hse/hira?id=' + record.id + '"]').first();
  await expect(row).toBeVisible();
  await noOverflow(page);
  await shot(page, 'p544-register', info);
  await expect(page.getByTestId('hira-export')).toHaveCount(0);
  await expect(list.getByTestId('export-menu')).toHaveCount(0);
  await expect(page.getByTestId('hse-hira-new')).toBeVisible();
  expect((await page.getByTestId('hse-hira-new').boundingBox()).height).toBeGreaterThanOrEqual(44);
  const search = list.getByRole('searchbox');
  await search.fill('unmatched assessment');
  await expect(list.getByTestId('list-count')).toHaveText('(0)');
  await search.fill('floor inspection');
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  if (info.project.name === 'mobile') {
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
  }
  await row.click();
  await expect(page.getByTestId('hse-hira-object')).toHaveAttribute('data-status', 'DRAFT');
  const printPath = '**/api/v1/hse/hira/*/print';
  await page.route(printPath, route => route.abort('internetdisconnected'));
  await page.getByTestId('hse-print').click();
  await expect(page.getByRole('alert').filter({ hasText: /download|export/i })).toBeVisible();
  await page.unroute(printPath);
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByTestId('hse-print').click()]);
  expect((await readFile(await pdf.path())).subarray(0, 5).toString()).toBe('%PDF-');
  await page.goBack();
  await expect(search).toHaveValue('floor inspection');
  await expect(row).toBeVisible();
  if (info.project.name === 'desktop') {
    await list.getByTestId('views-menu').locator('summary').click();
    await list.getByLabel('View name').fill('Floor inspection');
    await list.getByRole('button', { name: 'Save view' }).click();
    await expect(list.getByTestId('list-notice')).toContainText('Floor inspection');
  }
  await expect((await menu(page)).locator('a[href="/hse/hira"]')).toHaveCount(1);
  const supervisor = await open(browser, info, c, 'CSUP', s.u('cs'), path);
  await expect(supervisor.page.getByTestId('list-count')).toHaveText('(1)');
  await expect(supervisor.page.getByTestId('hse-hira-new')).toHaveCount(0);
  await supervisor.page.goto(path + '?new=1');
  await expect(supervisor.page.getByTestId('no-permission')).toContainText('hse.hira.create');
  await supervisor.context.close();
  const officer = await open(browser, info, c, 'HSEO', s.u('ho'), path);
  const reg = officer.page.getByTestId('list-hse.hira');
  await reg.getByRole('searchbox').fill('floor inspection');
  await expect(reg.getByTestId('list-count')).toHaveText('(1)');
  const [csv] = await Promise.all([officer.page.waitForEvent('download'), officer.page.getByTestId('hira-export').click()]);
  expect(await readFile(await csv.path(), 'utf8')).toContain(record.docNo);
  await reg.getByTestId('export-menu').locator('summary').click();
  const [xlsx] = await Promise.all([officer.page.waitForEvent('download'), reg.getByRole('button', { name: 'XLSX', exact: true }).click()]);
  expect((await readFile(await xlsx.path())).subarray(0, 2).toString()).toBe('PK');
  await noOverflow(officer.page);
  const [listPdf] = await Promise.all([officer.page.waitForEvent('download'), reg.getByRole('button', { name: 'PDF', exact: true }).click()]);
  expect((await readFile(await listPdf.path())).subarray(0, 5).toString()).toBe('%PDF-');
  await reg.getByTestId('export-menu').locator('summary').click();
  await reg.getByRole('checkbox', { name: 'Select ' + record.docNo, exact: true }).check();
  const [selected] = await Promise.all([officer.page.waitForEvent('download'), reg.getByTestId('export-selected-csv').click()]);
  expect(await readFile(await selected.path(), 'utf8')).toBe(await readFile(await csv.path(), 'utf8'));
  await officer.context.close();
  const denied = await open(browser, info, c, 'GUARD', tag + '-guard', path);
  await expect(denied.page.getByTestId('no-permission')).toContainText('hse.hira.view');
  await expect((await menu(denied.page)).locator('a[href="/hse/hira"]')).toHaveCount(0);
  await denied.context.close();
  await api(request, c, 'SYSADM', tag + '-admin', 'patch', '/core/feature-flags/ff.hse.p1901', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify HIRA availability',
  });
  await page.goto(path);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/hse/hira"]')).toHaveCount(0);
  await context.close();
});
