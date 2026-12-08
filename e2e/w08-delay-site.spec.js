import { test, expect } from '@playwright/test';
import { everySize, open, watch } from './cls-page-helpers.js';
import { delaySiteSeed } from './w06-pages-seed.js';

// Development-header mode (port 3100). The CLS checks of P381 Delay Register, P382 Time Impact Analysis, P383 Delay Summary, P384 Work Calendars, P385 Site Work Board, P386 Work Authorisations,
// P387 Daily Work Plan, P388 Approve and Close WA, P389 DPR Entry and P390 DPR Register: each figure the server's (the recipes of e2e/plan-delays.spec.js, site-wa.spec.js and site-dpr.spec.js), the state
// of each page in the address (kept on reload), every form's problems said before anything is sent, sending, approving, activating and deleting asked first, reasons asked on the page instead of a
// browser prompt, India time, the offline state of the progress report in sight, a role that may only read or may not open the page, and three sizes. Each scenario checks desktop, tablet and phone itself.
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

test.describe('delays and site execution', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { test.setTimeout(180_000); g = await delaySiteSeed(request, `W8D${run}`); });

  test('FR-221 P381 Delay Register: the list in the address, the approved delay locked with its analysis and history in India time, a new delay checked, sending asked first, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), '/plan/delays');
    const errors = watch(page);
    await expect(page.getByText(g.delayNo)).toBeVisible();
    await everySize(page, page.getByTestId('plan-delays'), 'p381-after', { selector: TARGETS });
    await page.getByTestId('dl-new').click();
    const posts = sent(page, /\/plan\/delays$/);
    await page.getByTestId('dl-save').click();
    await expect(page.getByTestId('dl-error')).toBeVisible();
    await expect(page.getByTestId('dl-error')).toContainText(/project/i);
    expect(posts).toEqual([]);
    await page.goto(`/plan/delays?id=${g.delay}`);
    await expect(page.getByTestId('dl-object')).toHaveAttribute('data-status', 'APPROVED');
    await expect(page.getByTestId('dl-asof')).toContainText(READ);
    await expect(page.getByTestId('dl-locked')).toBeVisible();
    await expect(page.getByTestId('dl-tia-row').locator('th[scope=row]').first()).toContainText(/\d{2}-[A-Z][a-z]{2}-\d{4}/);
    await expect(page.getByTestId('dl-history').locator('th[scope=row]').first()).toBeVisible();
    await page.goto(`/plan/delays?id=${g.delay2}`);
    await expect(page.getByTestId('dl-object')).toHaveAttribute('data-status', 'DRAFT');
    if (await page.getByTestId('dl-submit').count()) {
      const acts = sent(page, /\/plan\/delays\/\d+\/(submit|actions)/);
      const asked = answer(page, false);
      await page.getByTestId('dl-submit').click();
      expect(await asked).toContain(g.delay2No);
      expect(acts).toEqual([]);
    }
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/plan/delays', 'plan.delay.view');
  });

  test('FR-222 P382 Time Impact Analysis: the delay in the address, India time, the fragnet checked before the preview is asked for', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/plan/tia?delayId=${g.delay2}`);
    const errors = watch(page);
    await expect(page.getByTestId('tia-step2')).toBeVisible();
    await expect(page.getByTestId('tia-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('plan-tia'), 'p382-after', { selector: TARGETS });
    const posts = sent(page, /\/plan\/.*(tia|impact|preview)/);
    await page.getByTestId('tia-preview').click();
    await expect(page.getByTestId('tia-error')).toBeVisible();
    await expect(page.getByTestId('tia-error').getByRole('link').first()).toBeVisible();
    expect(posts).toEqual([]);
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`delayId=${g.delay2}`));
    await expect(page.getByTestId('tia-step2')).toBeVisible();
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/plan/tia?delayId=${g.delay2}`, 'plan.delay');
  });

  test('FR-223 P383 Delay Summary: the server\'s totals first, India time, the matrix with row headers, a window checked and kept in the address, a drill-down', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/plan/delay-summary?projectId=${g.pid}`);
    const errors = watch(page);
    await expect(page.getByTestId('ds-totals')).toBeVisible();
    await expect(page.getByTestId('ds-asof')).toContainText(READ);
    await expect(page.getByTestId('ds-row').locator('th[scope=row]').first()).toBeVisible();
    await everySize(page, page.getByTestId('plan-delay-summary'), 'p383-after', { selector: TARGETS });
    await page.getByTestId('ds-from').fill('2026-12-10');
    await page.getByTestId('ds-to').fill('2026-12-01');
    await expect(page.getByTestId('ds-error')).toBeVisible();
    await page.getByTestId('ds-to').fill('2026-12-31');
    await expect(page.getByTestId('ds-error')).toBeHidden();
    await expect(page).toHaveURL(/from=2026-12-10/);
    await page.reload();
    await expect(page.getByTestId('ds-from')).toHaveValue('2026-12-10');
    await page.getByTestId('ds-from').fill('');
    const cell = page.getByTestId('ds-cell').first();
    if (await cell.count()) { await cell.click(); await expect(page.getByTestId('ds-drill')).toBeVisible(); }
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/plan/delay-summary', 'plan.delay.view');
  });

  test('FR-224 P384 Work Calendars: India time, row headers, a new calendar checked, activating asked first, the days shown kept in the address', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), '/plan/calendars');
    const errors = watch(page);
    await expect(page.getByTestId('pcal-table')).toBeVisible();
    await expect(page.getByTestId('pcal-asof')).toContainText(READ);
    await expect(page.getByTestId('pcal-table').locator('th[scope=row]').first()).toBeVisible();
    await everySize(page, page.getByTestId('plan-calendars'), 'p384-after', { selector: TARGETS });
    const posts = sent(page, /\/plan\/calendars/);
    await page.getByTestId('pcal-save').click();
    await expect(page.getByTestId('pcal-error')).toBeVisible();
    const draft = page.getByTestId('pcal-row').filter({ hasText: `FIVE` });
    if (await draft.getByTestId('pcal-activate').count()) {
      const asked = answer(page, false);
      await draft.getByTestId('pcal-activate').click();
      expect(await asked).toContain('FIVE');
    }
    expect(posts).toEqual([]);
    await page.getByTestId('pcal-show').first().click();
    await expect(page.getByTestId('pcal-days')).toBeVisible();
    await expect(page).toHaveURL(/cal=\d+/);
    await page.reload();
    await expect(page.getByTestId('pcal-days')).toBeVisible();
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/plan/calendars', 'plan.calendar.view');
  });

  test('FR-225 P385 Site Work Board: the board in the address, India time, a card moved with the labelled list and moved back with Undo, the named work fronts, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SE', g.U('se'), `/site/board?siteId=${g.site}&date=${g.today}`);
    const errors = watch(page);
    await expect(page.getByTestId('bd-lane').first()).toBeVisible();
    await expect(page.getByTestId('bd-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('site-board'), 'p385-after', { selector: TARGETS });
    const card = page.getByTestId('bd-card').filter({ hasText: g.waNo });
    await card.getByTestId('bd-move').selectOption(String(g.front));
    await expect(page.getByTestId('bd-note')).toContainText(g.waNo);
    await expect(page.getByTestId('bd-lane').filter({ hasText: 'Zone A pit' }).getByTestId('bd-card').filter({ hasText: g.waNo })).toBeVisible();
    await expect(page.getByTestId('bd-undo')).toBeEnabled();
    await page.getByTestId('bd-undo').click();
    await expect(page.getByTestId('bd-note')).toContainText(g.waNo);
    await page.getByTestId('bd-zoom').click();
    await expect(page).toHaveURL(/zoom=compact/);
    await page.reload();
    await expect(page.getByTestId('bd-zoom')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('bd-fronts').click();
    await expect(page.getByTestId('wf-row').filter({ hasText: 'Zone A pit' }).locator('th[scope=row]')).toBeVisible();
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/site/board?siteId=${g.site}`, 'site.work_authorisation.view');
  });

  test('FR-226 P386 Work Authorisations: the new form in the address and checked, India time, row headers, sending asked first, a reason asked on the page', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SE', g.U('se'), '/site/work-authorisations');
    const errors = watch(page);
    await expect(page.getByText(g.waNo).first()).toBeVisible();
    await everySize(page, page.getByTestId('site-was'), 'p386-after', { selector: TARGETS });
    await page.getByTestId('wa-new').click();
    await expect(page).toHaveURL(/new=1/);
    const posts = sent(page, /\/site\/work-authorisations$/);
    await page.getByTestId('wa-save').click();
    await expect(page.getByTestId('wa-error')).toBeVisible();
    expect(posts).toEqual([]);
    await page.goto(`/site/work-authorisations?id=${g.wa}`);
    await expect(page.getByTestId('wa-object')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.getByTestId('wa-asof')).toContainText(READ);
    await expect(page.getByTestId('wa-checks').locator('th[scope=row]').first()).toBeVisible();
    const acts = sent(page, /\/site\/work-authorisations\/\d+\//);
    const asked = answer(page, false);
    await page.getByTestId('wa-submit').click();
    expect(await asked).toContain(g.waNo);
    expect(acts).toEqual([]);
    await page.goto(`/site/work-authorisations?id=${g.wa2}`);
    await expect(page.getByTestId('wa-object')).toHaveAttribute('data-status', /SUBMITTED|PENDING/);
    if (await page.getByTestId('wa-withdraw').count()) {
      await page.getByTestId('wa-withdraw').click();
      await page.getByTestId('wa-reason-panel').fill('no');
      await page.getByTestId('wa-reason-panel-go').click();
      await expect(page.getByTestId('wa-reason-panel-error')).toContainText(/5/);
      await page.getByTestId('wa-reason-panel-close').click();
      await expect(page.getByTestId('wa-reason-panel-form')).toBeHidden();
      expect(acts).toEqual([]);
    }
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/work-authorisations', 'site.work_authorisation.view');
  });

  test('FR-227 P387 Daily Work Plan: the new plan in the address, India time, the lines checked before saving, the time window checked and issuing asked first', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SE', g.U('se'), `/site/daily-plans?siteId=${g.site}&from=EMPTY`);
    const errors = watch(page);
    await expect(page.getByTestId('dp-new-form')).toBeVisible();
    await expect(page.getByTestId('dp-from-EMPTY')).toBeChecked();
    await everySize(page, page.getByTestId('site-daily'), 'p387-after', { selector: TARGETS });
    await page.goto(`/site/daily-plans?id=${g.daily}`);
    await expect(page.getByTestId('dp-object')).toBeVisible();
    await expect(page.getByTestId('dp-asof')).toContainText(READ);
    await expect(page.getByTestId('dp-grid').locator('th[scope=row]').first()).toBeVisible();
    const puts = sent(page, /\/site\/daily-plans\/\d+/);
    if (await page.getByTestId('dp-add').count()) {
      await page.getByTestId('dp-add').click();
      await expect(page.getByTestId('dp-unsaved')).toBeVisible();
      await page.getByTestId('dp-save').click();
      await expect(page.getByTestId('dp-error')).toBeVisible();
      await expect(page.getByTestId('dp-error')).toContainText(/2/);
      expect(puts).toEqual([]);
      await page.reload();
    }
    if (await page.getByTestId('dp-issue').count()) {
      await page.getByTestId('dp-start').fill('18:00');
      await page.getByTestId('dp-end').fill('08:00');
      await page.getByTestId('dp-issue').click();
      await expect(page.getByTestId('dp-error')).toBeVisible();
      await page.getByTestId('dp-end').fill('19:00');
      const asked = answer(page, false);
      await page.getByTestId('dp-issue').click();
      expect(await asked).toMatch(/1/);
    }
    expect(puts).toEqual([]);
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/daily-plans', 'site.daily_plan.view');
  });

  test('FR-228 P388 Approve and Close WA: the day in the address, India time, a return without a reason stopped, approving asked first and then done', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'CM', g.U('cm'), '/site/wa-mobile');
    const errors = watch(page);
    const card = page.getByTestId('mb-approve').filter({ hasText: g.wa2No });
    await expect(card).toBeVisible();
    await expect(page.getByTestId('mb-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('site-mobile'), 'p388-after', { selector: TARGETS });
    const posts = sent(page, /\/workflow|\/decide|\/site\/.*tasks/);
    await card.getByTestId('mb-return-btn').click();
    await expect(card.getByTestId('mb-error')).toBeVisible();
    expect(posts).toEqual([]);
    const no = answer(page, false);
    await card.getByTestId('mb-approve-btn').click();
    expect(await no).toContain(g.wa2No);
    expect(posts).toEqual([]);
    const yes = answer(page, true);
    await card.getByTestId('mb-approve-btn').click();
    await yes;
    await expect(page.getByTestId('mb-note')).toContainText(g.wa2No);
    await page.getByTestId('mb-date').fill(g.tomorrow);
    await expect(page).toHaveURL(new RegExp(`date=${g.tomorrow}`));
    await page.reload();
    await expect(page.getByTestId('mb-date')).toHaveValue(g.tomorrow);
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/wa-mobile', 'site.work_authorisation.view');
  });

  test('FR-229 P389 DPR Entry: the site, day and scope in the address, the offline state in sight, the numbers checked before sending with the step opened at the field', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SE', g.U('se'), `/site/dpr-entry?siteId=${g.site}&date=${g.tomorrow}`);
    const errors = watch(page);
    await expect(page.getByTestId('dpr-day')).toBeVisible();
    await expect(page.getByTestId('dpr-net')).toBeVisible();
    await everySize(page, page.getByTestId('site-dpr-entry'), 'p389-after', { selector: TARGETS });
    await page.getByTestId('dpr-scope-SUPERVISOR').check();
    await expect(page).toHaveURL(/scope=SUPERVISOR/);
    await page.reload();
    await expect(page.getByTestId('dpr-scope-SUPERVISOR')).toBeChecked();
    await page.goto(`/site/dpr-entry?id=${g.dpr}`);
    await expect(page.getByTestId('dpr-work')).toBeVisible();
    await expect(page.getByTestId('dpr-asof')).toContainText(READ);
    await page.getByTestId('dpr-step-notes').click();
    await page.getByTestId('dpr-rain').fill('12.5');
    await page.getByTestId('dpr-step-send').click();
    const puts = sent(page, /\/site\/dprs/);
    await page.getByTestId('dpr-save').click();
    await expect(page.getByTestId('dpr-error')).toBeVisible();
    await expect(page.getByTestId('dpr-notes')).toBeVisible();
    await page.getByTestId('dpr-error').getByRole('link').first().click();
    await expect(page.getByTestId('dpr-rain')).toBeFocused();
    expect(puts).toEqual([]);
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/dpr-entry', 'site.dpr.create');
  });

  test('FR-230 P390 DPR Register: the register in the address, the report in India time with row headers, sending and deleting asked first, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SE', g.U('se'), '/site/dprs');
    const errors = watch(page);
    await expect(page.getByText(g.dprNo).first()).toBeVisible();
    await everySize(page, page.getByTestId('site-dprs'), 'p390-after', { selector: TARGETS });
    await page.goto(`/site/dprs?id=${g.dpr}`);
    await expect(page.getByTestId('dpr-object')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.getByTestId('dpr-asof')).toContainText(READ);
    const acts = sent(page, /\/site\/dprs\/\d+/);
    if (await page.getByTestId('dpr-submit-obj').count()) {
      const asked = answer(page, false);
      await page.getByTestId('dpr-submit-obj').click();
      await asked;
    }
    if (await page.getByTestId('dpr-delete').count()) {
      const asked = answer(page, false);
      await page.getByTestId('dpr-delete').click();
      await asked;
    }
    expect(acts).toEqual([]);
    await expect(page.getByTestId('dpr-object')).toHaveAttribute('data-status', 'DRAFT');
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/dprs', 'site.dpr.view');
  });
});
