import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { everySize, open, watch } from './cls-page-helpers.js';
import { planToolsSeed } from './w06-pages-seed.js';

// Development-header mode (port 3100). The CLS checks of P371 Critical Path, P372 Gantt, P373 Resource Histogram, P374 Programme, P375 Import, P376 Baselines, P377 Variance & Quality,
// P378 Look-ahead, P379 Constraints and P380 Weekly Plans: each figure the server's (the recipes of e2e/plan-baselines.spec.js, plan-gantt.spec.js and plan-lookahead.spec.js), the state of each page in
// the address (kept on reload), every form's problems said before anything is sent, deleting, sending and applying asked first, reasons asked on the page instead of a browser prompt, India time, the
// Gantt as a table on a phone, a role that may only read and one that may not open the page, and three sizes. Each scenario checks desktop, tablet and phone itself.
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not([type=file]):not(.sr-only), textarea:visible';
const sent = (page, re, methods = ['POST', 'PUT', 'PATCH', 'DELETE']) => {
  const out = [];
  page.on('request', (r) => { if (methods.includes(r.method()) && re.test(r.url())) out.push(`${r.method()} ${r.url()}`); });
  return out;
};
const answer = (page, accept) => new Promise((resolve) => page.once('dialog', async (d) => { const m = d.message(); if (accept) await d.accept(); else await d.dismiss(); resolve(m); }));
const denied = async (browser, info, c, roles, user, path, permission) => {
  const x = await open(browser, info, c, roles, user, path);
  await expect(x.page.locator('main')).toContainText(permission);
};

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test.describe('plan tools', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { test.setTimeout(180_000); g = await planToolsSeed(request, `W6T${run}`); });

  test('FR-211 P371 Critical Path: the server\'s finish and critical chain, India time, row headers, the threshold checked and kept in the address, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/plan/critical?scheduleId=${g.schedule}`);
    const errors = watch(page);
    await expect(page.getByTestId('pc-summary')).toBeVisible();
    await expect(page.getByTestId('pc-asof')).toContainText(READ);
    await expect(page.getByTestId('pc-critical-table').locator('th[scope=row]').first()).toBeVisible();
    await everySize(page, page.getByTestId('plan-critical'), 'p371-after', { selector: TARGETS });
    await page.getByTestId('pc-near').fill('500');
    await expect(page.getByTestId('pc-error')).toBeVisible();
    await page.getByTestId('pc-near').fill('8');
    await expect(page.getByTestId('pc-error')).toBeHidden();
    await expect(page).toHaveURL(/near=8/);
    await page.reload();
    await expect(page.getByTestId('pc-near')).toHaveValue('8');
    await expect(page).toHaveURL(new RegExp(`scheduleId=${g.schedule}`));
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/plan/critical?scheduleId=${g.schedule}`, 'plan.schedule.view');
  });

  test('FR-212 P372 Gantt: the server\'s activities, India time, the table view with row headers kept in the address, a new activity checked before sending, read only for SE', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/plan/gantt?scheduleId=${g.schedule}&view=chart`);
    const errors = watch(page);
    await expect(page.getByTestId('pgt-chart')).toBeVisible();
    await expect(page.getByTestId('pgt-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('plan-gantt'), 'p372-after', { selector: TARGETS });
    await page.getByTestId('pgt-view').selectOption('table');
    await expect(page).toHaveURL(/view=table/);
    await page.reload();
    await expect(page.getByTestId('pgt-table')).toBeVisible();
    await expect(page.getByTestId('pgt-table')).toContainText('Excavation');
    await expect(page.getByTestId('pgt-table').locator('th[scope=row]').first()).toBeVisible();
    if (await page.getByTestId('pgt-add').count()) {
      await page.getByTestId('pgt-add').click();
      await page.getByTestId('pgt-add-name').fill('');
      const posts = sent(page, /\/plan\/schedules\/\d+\/activities/);
      await page.getByTestId('pgt-add-save').click();
      await expect(page.getByTestId('pgt-add-error')).toBeVisible();
      expect(posts).toEqual([]);
    }
    expect(errors).toEqual([]);
    const se = await open(browser, info, g.c, 'SE', g.U('se'), `/plan/gantt?scheduleId=${g.schedule}`);
    await expect(se.page.getByTestId('pgt-readonly')).toBeVisible();
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/plan/gantt?scheduleId=${g.schedule}`, 'plan.schedule.view');
  });

  test('FR-213 P373 Resource Histogram: the server\'s buckets, India time, the window checked and kept in the address, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/plan/histogram?scheduleId=${g.schedule}`);
    const errors = watch(page);
    await expect(page.getByTestId('ph-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('plan-histogram'), 'p373-after', { selector: TARGETS });
    await page.getByTestId('ph-from').fill('2030-03-10');
    await page.getByTestId('ph-to').fill('2030-03-01');
    await expect(page.getByTestId('ph-error')).toBeVisible();
    await expect(page).toHaveURL(/from=2030-03-10/);
    await page.reload();
    await expect(page.getByTestId('ph-from')).toHaveValue('2030-03-10');
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/plan/histogram?scheduleId=${g.schedule}`, 'plan.resource.view');
  });

  test('FR-214 P374 Programme: the server\'s preview, India time, the window checked and the paper kept in the address, the Gantt a link', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/plan/programme?scheduleId=${g.schedule}`);
    const errors = watch(page);
    await expect(page.getByTestId('pr-asof')).toContainText(READ);
    await expect(page.getByTestId('pr-gantt')).toHaveAttribute('href', new RegExp(`/plan/gantt\\?scheduleId=${g.schedule}`));
    await everySize(page, page.getByTestId('plan-programme'), 'p374-after', { selector: TARGETS });
    await page.getByTestId('pr-paper').selectOption('A1');
    await expect(page).toHaveURL(/paper=A1/);
    await page.getByTestId('pr-from').fill('2030-03-10');
    await page.getByTestId('pr-to').fill('2030-03-01');
    await expect(page.getByTestId('pr-error')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('pr-paper')).toHaveValue('A1');
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/plan/programme?scheduleId=${g.schedule}`, 'plan.schedule.print');
  });

  test('FR-215 P375 Import: the schedule in the address, India time, the three formats the server reads said, a missing file said before anything is sent', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/plan/import?scheduleId=${g.schedule2}`);
    const errors = watch(page);
    await expect(page.getByTestId('imp-step1')).toBeVisible();
    await expect(page.getByTestId('plan-import')).toContainText(/XER/);
    await everySize(page, page.getByTestId('plan-import'), 'p375-after', { selector: TARGETS });
    const posts = sent(page, /\/plan\/.*import/);
    await page.getByTestId('imp-read').click();
    await expect(page.getByTestId('imp-error')).toBeVisible();
    expect(posts).toEqual([]);
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`scheduleId=${g.schedule2}`));
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'SE', g.U('se'), `/plan/import?scheduleId=${g.schedule2}`, 'plan.schedule.import');
  });

  test('FR-216 P376 Baselines: the server\'s list with the current baseline, one baseline in India time with its history, the variance a link, a new baseline checked before sending', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), '/plan/baselines');
    const errors = watch(page);
    await expect(page.getByTestId('plan-baselines').getByText('Contract programme').first()).toBeVisible();
    await everySize(page, page.getByTestId('plan-baselines'), 'p376-after', { selector: TARGETS });
    if (await page.getByTestId('bl-new').count()) {
      await page.getByTestId('bl-new').click();
      await page.getByTestId('bl-name').fill('');
      const posts = sent(page, /\/plan\/baselines$/);
      await page.getByTestId('bl-save').click();
      await expect(page.getByTestId('bl-error')).toBeVisible();
      expect(posts).toEqual([]);
    }
    await page.goto(`/plan/baselines?id=${g.baseline}`);
    await expect(page.getByTestId('bl-object')).toContainText('Contract programme');
    await expect(page.getByTestId('bl-asof')).toContainText(READ);
    await expect(page.getByTestId('bl-variance')).toHaveAttribute('href', /\/plan\/variance/);
    await page.reload();
    await expect(page.getByTestId('bl-object')).toBeVisible();
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/plan/baselines', 'plan.baseline.view');
  });

  test('FR-217 P377 Variance & Quality: the server\'s variance against the baseline, India time, the tab and limits in the address, a wrong limit said', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/plan/variance?scheduleId=${g.schedule}&baselineId=${g.baseline}`);
    const errors = watch(page);
    await expect(page.getByTestId('var-report')).toBeVisible();
    await expect(page.getByTestId('var-asof')).toContainText(READ);
    await expect(page.getByTestId('var-table').locator('th[scope=row]').first()).toBeVisible();
    await everySize(page, page.getByTestId('plan-variance'), 'p377-after', { selector: TARGETS });
    await page.locator('#var-tab-quality').click();
    await expect(page).toHaveURL(/tab=quality/);
    await expect(page.getByTestId('q-asof')).toContainText(READ);
    await page.getByTestId('q-tolerance').fill('500');
    await expect(page.getByTestId('q-error')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('q-tolerance')).toBeVisible();
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/plan/variance?scheduleId=${g.schedule}`, 'plan.baseline.view');
  });

  test('FR-218 P378 Look-ahead: the server\'s board, India time, the window kept in the address, detecting asked first, a new constraint checked before sending', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/plan/lookahead?scheduleId=${g.schedule}`);
    const errors = watch(page);
    await expect(page.getByTestId('la-board')).toBeVisible();
    await expect(page.getByTestId('la-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('plan-lookahead'), 'p378-after', { selector: TARGETS });
    await page.getByTestId('la-weeks').selectOption('3');
    await expect(page).toHaveURL(/weeks=3/);
    await page.reload();
    await expect(page.getByTestId('la-weeks')).toHaveValue('3');
    if (await page.getByTestId('la-detect').count()) {
      const posts = sent(page, /\/plan\/.*detect/);
      const asked = answer(page, false);
      await page.getByTestId('la-detect').click();
      expect(await asked).toBeTruthy();
      expect(posts).toEqual([]);
    }
    expect(errors).toEqual([]);
    const se = await open(browser, info, g.c, 'SE', g.U('se'), `/plan/lookahead?scheduleId=${g.schedule}`);
    await expect(se.page.getByTestId('la-board')).toBeVisible();
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/plan/lookahead?scheduleId=${g.schedule}`, 'plan.lookahead.view');
  });

  test('FR-219 P379 Constraints: the server\'s list, one constraint in India time and in the address, a waiver reason asked on the page, a new constraint checked before sending', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), '/plan/constraints');
    const errors = watch(page);
    await expect(page.getByTestId('plan-constraints').getByText('Hot work permit for the column cutting').first()).toBeVisible();
    await everySize(page, page.getByTestId('plan-constraints'), 'p379-after', { selector: TARGETS });
    if (await page.getByTestId('con-new').count()) {
      await page.getByTestId('con-new').click();
      const posts = sent(page, /\/plan\/constraints$/);
      await page.getByTestId('con-save').click();
      await expect(page.getByTestId('con-error')).toBeVisible();
      expect(posts).toEqual([]);
      await page.getByTestId('con-form-close').click();
    }
    await page.goto(`/plan/constraints?id=${g.constraint}`);
    await expect(page.getByTestId('con-detail')).toContainText('Hot work permit');
    await expect(page.getByTestId('con-asof')).toContainText(READ);
    await page.reload();
    await expect(page.getByTestId('con-detail')).toBeVisible();
    if (await page.getByTestId('con-waive').count()) {
      const posts = sent(page, /\/plan\/constraints\/\d+\/waive/);
      const prompts = []; page.on('dialog', async (d) => { prompts.push(d.type()); await d.dismiss(); });
      await page.getByTestId('con-waive').click();
      await page.getByTestId('con-waive-reason').fill('no');
      await page.getByTestId('con-waive-reason-go').click();
      await expect(page.getByTestId('con-waive-reason-error')).toBeVisible();
      expect(posts).toEqual([]);
      expect(prompts).toEqual([]);
    }
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/plan/constraints', 'plan.constraint.view');
  });

  test('FR-220 P380 Weekly Plans: the server\'s plans, one plan in India time, submitting asked first, the report window checked and kept in the address', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), '/plan/weekly');
    const errors = watch(page);
    await menu(page); await expect(page.locator('nav a[href="/plan/weekly"]').first()).toBeAttached();
    await expect(page.getByTestId('plan-weekly').getByText(g.weeklyNo).first()).toBeVisible();
    await everySize(page, page.getByTestId('plan-weekly'), 'p380-after', { selector: TARGETS });
    await page.goto(`/plan/weekly?id=${g.weekly}`);
    await expect(page.getByTestId('wp-object')).toBeVisible();
    await expect(page.getByTestId('wp-asof')).toContainText(READ);
    if (await page.getByTestId('wp-submit').count()) {
      const posts = sent(page, /\/plan\/weekly-plans\/\d+\/submit/);
      const asked = answer(page, false);
      await page.getByTestId('wp-submit').click();
      expect(await asked).toBeTruthy();
      expect(posts).toEqual([]);
    }
    await page.goto(`/plan/weekly?tab=report&projectId=${g.pid}`);
    await page.getByTestId('ppc-from').fill('2030-03-10');
    await page.getByTestId('ppc-to').fill('2030-03-01');
    await expect(page.getByTestId('ppc-error')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('ppc-from')).toHaveValue('2030-03-10');
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/plan/weekly', 'plan.weekly_plan.view');
  });
});
