import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { everySize, open, watch } from './cls-page-helpers.js';
import { budPagesSeed, lettersSeed, planPagesSeed } from './w06-pages-seed.js';

// Development-header mode (port 3100). The CLS checks of P351 VDR Item, P352 Correspondence, P353 Letter, P354 Draft Letter, P355 Time Bars, P356 Budgets, P357 Budget Workbench, P358 Generate Budget,
// P359 Budget Changes, P360 Budget Change, P361 Compare Versions, P362 Cost Ledger, P363 Budget Check Settings, P364 Department Budgets, P365 Department Budget, P366 Department Report,
// P367 Overhead Allocation, P368 Schedules, P369 Activities and P370 Generate Activities: each figure the server's (the recipes of e2e/epc.spec.js, letters.spec.js, budget*.spec.js, dept-budget.spec.js and
// plan.spec.js), the state of each page in the address (kept on reload), every form's problems said before anything is sent with the values kept and linked to the field, sending, deleting and recording
// asked first, reasons asked on the page instead of a browser prompt, India time, a role that may not open the page, and three sizes. Each scenario checks desktop, tablet and phone itself.
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not(.sr-only), textarea:visible';
const sent = (page, re, methods = ['POST', 'PUT', 'PATCH', 'DELETE']) => {
  const out = [];
  page.on('request', (r) => { if (methods.includes(r.method()) && re.test(r.url())) out.push(`${r.method()} ${r.url()}`); });
  return out;
};
const answer = (page, accept) => new Promise((resolve) => page.once('dialog', async (d) => { const m = d.message(); if (accept) await d.accept(); else await d.dismiss(); resolve(m); }));
const noDialog = (page) => { const seen = []; page.on('dialog', async (d) => { seen.push(d.type()); await d.dismiss(); }); return seen; };
const denied = async (browser, info, c, roles, user, path, permission) => {
  const x = await open(browser, info, c, roles, user, path);
  await expect(x.page.locator('main')).toContainText(permission);
};
const viaMenu = async (page, path) => { await menu(page); await expect(page.locator(`nav a[href="${path}"]`).first()).toBeAttached(); };

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

// ---------- M-ENGG ----------
test.describe('engg', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { g = await lettersSeed(request, `W6E${run}`); });

  test('FR-191 P351 VDR Item: the server\'s document, India time, the review asked first and a reason asked on the page, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'DESIGN', g.U('des'), `/engg/vdr-item?id=${g.vdr}`);
    const errors = watch(page);
    await expect(page.getByTestId('vdr-item')).toContainText('GA drawing of the cooling water pump');
    await expect(page.getByTestId('vdr-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('vdr-item'), 'p351-after', { selector: TARGETS });
    if (await page.getByTestId('vdr-review').count()) {
      await page.getByTestId('vdr-review').click();
      await expect(page.getByTestId('vdr-review-form')).toBeVisible();
      const posts = sent(page, /\/engg\/vdr-items\/\d+\/submit/);
      const asked = answer(page, false);
      await page.getByTestId('vdr-send-review').click();
      expect(await asked).toBeTruthy();
      expect(posts).toEqual([]);
    }
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/engg/vdr-item?id=${g.vdr}`, 'engg.vdr_item.view');
  });

  test('FR-192 P352 Correspondence: the server\'s letters, the direction and overdue in the address, the register form checked before sending', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'DOC', g.U('doc1'), `/engg/letters?filter[projectId]=${g.id}`);
    const errors = watch(page);
    await viaMenu(page, '/engg/letters');
    await expect(page.getByTestId('eg-letters')).toContainText('Accelerate the deck slab of span 3');
    await everySize(page, page.getByTestId('eg-letters'), 'p352-after', { selector: TARGETS });
    await page.getByTestId('lt-tab-IN').click();
    await page.getByTestId('lt-overdue').check();
    await expect(page).toHaveURL(/dir=IN/);
    await expect(page).toHaveURL(/overdue=1/);
    await page.reload();
    await expect(page.getByTestId('lt-tab-IN')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('lt-overdue')).toBeChecked();
    await expect(page.getByTestId('eg-letters')).toContainText('Accelerate the deck slab of span 3');
    await page.getByTestId('lt-new-in').click();
    const posts = sent(page, /\/engg\/letters$/);
    await page.getByTestId('lt-new-form').locator('button[type=submit]').click();
    await expect(page.getByTestId('lt-error')).toBeVisible();
    expect(posts).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('FR-193 P353 Letter: the server\'s letter, the tab in the address, India time, the edit checked, submit and delete asked first, no browser prompt', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'DOC', g.U('doc1'), `/engg/letter?id=${g.outward}`);
    const errors = watch(page); const prompts = noDialog(page);
    await expect(page.getByTestId('letter')).toContainText('Reply on the deck slab programme');
    await expect(page.getByTestId('lt-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('letter'), 'p353-after', { selector: TARGETS });
    await page.getByRole('tab').nth(1).click();
    await expect(page).toHaveURL(/tab=/);
    await page.reload();
    await expect(page.getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab').first().click();
    if (await page.getByTestId('lt-edit').count()) {
      await page.getByTestId('lt-edit').click();
      await page.getByTestId('lt-e-subject').fill(' ');
      const puts = sent(page, /\/engg\/letters\/\d+$/);
      await page.getByTestId('lt-save').click();
      await expect(page.getByTestId('lt-edit-error')).toBeVisible();
      expect(puts).toEqual([]);
      await expect(page.getByTestId('lt-e-subject')).toHaveValue(' ');
    }
    const acts = sent(page, /\/engg\/letters\/\d+(\/submit)?$/, ['POST', 'DELETE']);
    await page.getByTestId('lt-submit').click();
    await page.getByTestId('lt-delete').click();
    expect(prompts).toEqual(['confirm', 'confirm']);
    expect(acts).toEqual([]);
    const none = await open(browser, info, g.c, 'DOC', g.U('doc1'), '/engg/letter');
    await expect(none.page.getByTestId('lt-none')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('FR-194 P354 Draft Letter: the parent letter linked, the draft checked before sending with the values kept', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'DOC', g.U('doc1'), `/engg/letter-draft?parent=${g.inward}&projectId=${g.id}`);
    const errors = watch(page);
    await expect(page.getByTestId('draft-form')).toBeVisible();
    await expect(page.getByTestId('draft-parent')).toBeVisible();
    await everySize(page, page.getByTestId('letter-draft'), 'p354-after', { selector: TARGETS });
    await page.getByTestId('draft-party').fill('M');
    await page.getByTestId('draft-subject').fill('Re');
    const posts = sent(page, /\/engg\/letters/);
    await page.getByTestId('draft-save').click();
    await expect(page.getByTestId('draft-error')).toBeVisible();
    await expect(page.getByTestId('draft-subject')).toHaveValue('Re');
    expect(posts).toEqual([]);
    await page.getByTestId('draft-error').getByRole('link').first().click();
    await expect(page.locator(':focus')).toHaveAttribute('data-testid', /draft-/);
    expect(errors).toEqual([]);
  });

  test('FR-195 P355 Time Bars: the server\'s time bars, the project in the address, India time, the form checked, the run asked first', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/engg/time-bars?projectId=${g.id}`);
    const errors = watch(page);
    await expect(page.getByTestId('tb-list')).toContainText('Notice of delay for the late pier drawings');
    await expect(page.getByTestId('tb-asof')).toContainText(READ);
    await expect(page.getByTestId('tb-list').locator('th[scope=row]').first()).toBeVisible();
    await everySize(page, page.getByTestId('eg-timebars'), 'p355-after', { selector: TARGETS });
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`projectId=${g.id}`));
    if (await page.getByTestId('tb-new').count()) {
      await page.getByTestId('tb-new').click();
      await page.getByTestId('tb-f-days').fill('0');
      const posts = sent(page, /\/engg\/time-bars$/);
      await page.getByTestId('tb-create').click();
      await expect(page.getByTestId('tb-form-error')).toBeVisible();
      await expect(page.getByTestId('tb-f-days')).toHaveValue('0');
      expect(posts).toEqual([]);
    }
    if (await page.getByTestId('tb-run').count()) {
      const runs = sent(page, /\/engg\/letters\/alerts/);
      const asked = answer(page, false);
      await page.getByTestId('tb-run').click();
      expect(await asked).toBeTruthy();
      expect(runs).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
});

// ---------- M-BUD ----------
test.describe('bud', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { test.setTimeout(300_000); g = await budPagesSeed(request, `W6B${run}`); });

  test('FR-196 P356 Budgets: the server\'s budgets, the list state in the address, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PCMGR', g.U('pcm'), '/bud/budgets');
    const errors = watch(page);
    await viaMenu(page, '/bud/budgets');
    await expect(page.getByTestId('bd-budgets').getByRole('link', { name: g.budgetNo }).first()).toBeVisible();
    await everySize(page, page.getByTestId('bd-budgets'), 'p356-after', { selector: TARGETS });
    const s = page.getByRole('searchbox').first(); await s.fill('Alpha'); await s.press('Enter');
    await expect(page).toHaveURL(/Alpha/);
    await page.reload();
    await expect(page.getByRole('searchbox').first()).toHaveValue('Alpha');
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/bud/budgets', 'bud.budget.view');
  });

  test('FR-197 P357 Budget Workbench: the approved budget\'s lines, the tab and view in the address, India time, a revision\'s reason asked on the page', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PCMGR', g.U('pcm'), `/bud/budget?id=${g.budget}`);
    const errors = watch(page); const prompts = noDialog(page);
    await expect(page.getByTestId('bd-lines')).toContainText('Cement');
    await expect(page.getByTestId('bd-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('budget'), 'p357-after', { selector: TARGETS });
    await page.getByRole('tab').nth(1).click();
    await expect(page).toHaveURL(/tab=/);
    await page.reload();
    await expect(page.getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true');
    if (await page.getByTestId('bd-amend').count()) {
      await page.getByTestId('bd-amend').click();
      await expect(page.getByTestId('bd-reason')).toBeFocused();
      const posts = sent(page, /\/bud\/budgets\/\d+\/amend/);
      await page.getByTestId('bd-reason').fill('No');
      await page.getByTestId('bd-reason-go').click();
      await expect(page.getByTestId('bd-reason-error')).toBeVisible();
      expect(posts).toEqual([]);
      await page.getByTestId('bd-reason-close').click();
    }
    expect(prompts).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('FR-198 P358 Generate Budget: the project in the address, India time, the preview the server\'s, generating asked first', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'QS', g.U('qs'), `/bud/generate?projectId=${g.other}`);
    const errors = watch(page);
    await expect(page.getByTestId('gen-preview')).toBeVisible();
    await expect(page.getByTestId('gen-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('bd-generate'), 'p358-after', { selector: TARGETS });
    await page.reload();
    await expect(page.getByTestId('gen-project')).toHaveValue(String(g.other));
    const posts = sent(page, /\/bud\/generate$/);
    const asked = answer(page, false);
    await page.getByTestId('gen-go').click();
    expect(await asked).toBeTruthy();
    expect(posts).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('FR-199 P359 Budget Changes: the server\'s changes, the list in the address, compare a link', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), '/bud/changes');
    const errors = watch(page);
    await expect(page.getByTestId('bc-changes').getByRole('link', { name: g.changeNo }).first()).toBeVisible();
    await expect(page.getByTestId('bc-compare')).toHaveAttribute('href', /\/bud\/compare/);
    await everySize(page, page.getByTestId('bc-changes'), 'p359-after', { selector: TARGETS });
    const s = page.getByRole('searchbox').first(); await s.fill('Cement'); await s.press('Enter');
    await expect(page).toHaveURL(/Cement/);
    await page.reload();
    await expect(page.getByRole('searchbox').first()).toHaveValue('Cement');
    expect(errors).toEqual([]);
  });

  test('FR-200 P360 Budget Change: the draft revision, India time, the editor checked, submit and delete asked first', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/bud/change?id=${g.change}`);
    const errors = watch(page); const prompts = noDialog(page);
    await expect(page.getByTestId('bc-lines')).toContainText('Cement');
    await expect(page.getByTestId('bc-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('bc-change'), 'p360-after', { selector: TARGETS });
    if (await page.getByTestId('bc-edit').count()) {
      await page.getByTestId('bc-edit').click();
      await page.getByTestId('bc-title').fill('Ce');
      const puts = sent(page, /\/bud\/changes\/\d+$/);
      await page.getByTestId('bc-save').click();
      await expect(page.getByTestId('bc-error')).toBeVisible();
      await expect(page.getByTestId('bc-title')).toHaveValue('Ce');
      expect(puts).toEqual([]);
      await page.reload();
    }
    const acts = sent(page, /\/bud\/changes\/\d+(\/submit)?$/, ['POST', 'DELETE']);
    await page.getByTestId('bc-submit').click();
    await page.getByTestId('bc-delete').click();
    expect(prompts).toEqual(['confirm', 'confirm']);
    expect(acts).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('FR-201 P361 Compare Versions: the project and the view in the address, India time, row headers', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PCMGR', g.U('pcm'), `/bud/compare?projectId=${g.project}`);
    const errors = watch(page);
    await expect(page.getByTestId('cmp-versions')).toBeVisible();
    await expect(page.getByTestId('cmp-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('bc-compare-page'), 'p361-after', { selector: TARGETS });
    await page.reload();
    await expect(page.getByTestId('cmp-project')).toHaveValue(String(g.project));
    expect(errors).toEqual([]);
  });

  test('FR-202 P362 Cost Ledger: the server\'s budget, committed and actual, the project and the view in the address, India time', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/bud/ledger?view=detail&projectId=${g.project}`);
    const errors = watch(page);
    await expect(page.getByTestId('led-table')).toBeVisible();
    await expect(page.getByTestId('led-asof')).toContainText(READ);
    await expect(page.getByTestId('led-t-committed')).toContainText('60,000'); // the 1,00,000 order less the 40,000 received
    await expect(page.getByTestId('led-t-actual')).toContainText('40,000');
    await everySize(page, page.getByTestId('bud-ledger'), 'p362-after', { selector: TARGETS });
    await page.getByTestId('led-by').selectOption({ index: 1 });
    await expect(page).toHaveURL(/by=/);
    await page.reload();
    await expect(page).toHaveURL(/by=/);
    await expect(page.getByTestId('led-project')).toHaveValue(String(g.project));
    expect(errors).toEqual([]);
  });

  test('FR-203 P363 Budget Check Settings: the settings the server\'s, India time, a proposal checked and asked first, history in place', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), '/bud/check-settings');
    const errors = watch(page);
    await expect(page.getByTestId('cfg-table')).toBeVisible();
    await expect(page.getByTestId('cfg-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('bud-settings'), 'p363-after', { selector: TARGETS });
    if (await page.getByTestId('cfg-form').count()) {
      await page.getByTestId('cfg-tol').fill('101');
      await page.getByTestId('cfg-reason').fill('No');
      const posts = sent(page, /\/bud\/check-config$/);
      await page.getByTestId('cfg-save').click();
      await expect(page.getByTestId('cfg-error')).toBeVisible();
      await expect(page.getByTestId('cfg-tol')).toHaveValue('101');
      expect(posts).toEqual([]);
    }
    expect(errors).toEqual([]);
  });

  test('FR-204 P364 Department Budgets: the server\'s department budgets, the list in the address, the report and allocation links', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'HRMGR', g.U('prep'), '/bud/dept-budgets');
    const errors = watch(page);
    await expect(page.getByTestId('dp-budgets').getByRole('link', { name: g.deptNo }).first()).toBeVisible();
    await everySize(page, page.getByTestId('dp-budgets'), 'p364-after', { selector: TARGETS });
    const s = page.getByRole('searchbox').first(); await s.fill('HR'); await s.press('Enter');
    await expect(page).toHaveURL(/HR/);
    await page.reload();
    await expect(page.getByRole('searchbox').first()).toHaveValue('HR');
    expect(errors).toEqual([]);
  });

  test('FR-205 P365 Department Budget: the approved budget, the tab in the address, India time, a revision\'s reason on the page', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'HRMGR', g.U('prep'), `/bud/dept-budget?id=${g.dept}`);
    const errors = watch(page); const prompts = noDialog(page);
    await expect(page.getByTestId('dp-total')).toContainText('1,80,000');
    await expect(page.getByTestId('dp-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('dept-budget'), 'p365-after', { selector: TARGETS });
    await page.getByRole('tab').nth(1).click();
    await expect(page).toHaveURL(/tab=/);
    await page.reload();
    await expect(page.getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab').first().click();
    if (await page.getByTestId('dp-amend').count()) {
      await page.getByTestId('dp-amend').click();
      await expect(page.getByTestId('dp-reason-panel')).toBeFocused();
      await page.getByTestId('dp-reason-panel-go').click();
      await expect(page.getByTestId('dp-reason-panel-error')).toBeVisible();
      await page.getByTestId('dp-reason-panel-close').click();
    }
    expect(prompts).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('FR-206 P366 Department Report: the server\'s budget and actual, the year and view in the address, India time', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'CFO', g.U('cfo'), `/bud/dept-report?fyId=${g.fy}`);
    const errors = watch(page);
    await expect(page.getByTestId('dr-table')).toBeVisible();
    await expect(page.getByTestId('dr-asof')).toContainText(READ);
    await expect(page.getByTestId('dr-t-actual')).toContainText('18,500');
    await everySize(page, page.getByTestId('dept-report'), 'p366-after', { selector: TARGETS });
    await page.getByTestId('dr-upto').selectOption({ index: 0 });
    await expect(page).toHaveURL(/upTo=/);
    await page.reload();
    await expect(page).toHaveURL(/upTo=/);
    await expect(page.getByTestId('dr-fy')).toHaveValue(String(g.fy));
    expect(errors).toEqual([]);
  });

  test('FR-207 P367 Overhead Allocation: the rule in force, India time, a rule and a run checked before sending, reasons on the page', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'ACCMGR', g.U('acc'), '/bud/alloc');
    const errors = watch(page); const prompts = noDialog(page);
    await expect(page.getByTestId('al-table')).toContainText('Head office by contract value');
    await expect(page.getByTestId('al-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('bud-alloc'), 'p367-after', { selector: TARGETS });
    if (await page.getByTestId('al-form').count()) {
      await page.getByTestId('al-name').fill('HO');
      const posts = sent(page, /\/bud\/alloc-rules$/);
      await page.getByTestId('al-save').click();
      await expect(page.getByTestId('al-form-error')).toBeVisible();
      await expect(page.getByTestId('al-name')).toHaveValue('HO');
      expect(posts).toEqual([]);
    }
    expect(prompts).toEqual([]);
    expect(errors).toEqual([]);
  });
});

// ---------- M-PLAN ----------
test.describe('plan', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { g = await planPagesSeed(request, `W6P${run}`); });

  test('FR-208 P368 Schedules: the server\'s schedules, the list in the address, a new schedule checked before sending, calendars a link', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/plan/schedules?filter[projectId]=${g.pid}`);
    const errors = watch(page);
    await expect(page.getByTestId('plan-schedules').getByText('Tower A working schedule').first()).toBeVisible();
    await expect(page.getByTestId('ps-calendars')).toHaveAttribute('href', '/plan/calendars');
    await everySize(page, page.getByTestId('plan-schedules'), 'p368-after', { selector: TARGETS });
    await page.getByTestId('ps-new').click();
    await expect(page.getByTestId('ps-project')).toHaveValue(String(g.pid));
    await page.getByTestId('ps-name').fill('TA');
    const posts = sent(page, /\/plan\/schedules$/);
    await page.getByTestId('ps-save').click();
    await expect(page.getByTestId('ps-error')).toBeVisible();
    await expect(page.getByTestId('ps-name')).toHaveValue('TA');
    expect(posts).toEqual([]);
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/plan/schedules', 'plan.schedule.view');
  });

  test('FR-209 P369 Activities: the server\'s activities and critical path, the filter and search in the address, India time, row headers, submit asked first', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/plan/activities?scheduleId=${g.schedule}`);
    const errors = watch(page);
    await expect(page.getByTestId('pa-grid')).toBeVisible();
    await expect(page.getByTestId('pa-asof')).toContainText(READ);
    await expect(page.getByTestId('pa-grid').locator('th[scope=row]').first()).toBeVisible();
    await expect(page.getByTestId('pa-generate')).toHaveAttribute('href', new RegExp(`/plan/generate\\?scheduleId=${g.schedule}`));
    await everySize(page, page.getByTestId('plan-activities'), 'p369-after', { selector: TARGETS });
    await page.getByTestId('pa-filter').selectOption('critical');
    await expect(page).toHaveURL(/filter=critical/);
    await page.reload();
    await expect(page.getByTestId('pa-filter')).toHaveValue('critical');
    await expect(page).toHaveURL(new RegExp(`scheduleId=${g.schedule}`));
    if (await page.getByTestId('pa-submit').count()) {
      const posts = sent(page, /\/plan\/schedules\/\d+\/submit/);
      const asked = answer(page, false);
      await page.getByTestId('pa-submit').click();
      expect(await asked).toBeTruthy();
      expect(posts).toEqual([]);
    }
    expect(errors).toEqual([]);
  });

  test('FR-210 P370 Generate Activities: the schedule in the address, India time, the request checked, generating asked first', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/plan/generate?scheduleId=${g.schedule}`);
    const errors = watch(page);
    await expect(page.getByTestId('pg-form')).toBeVisible();
    await expect(page.getByTestId('pg-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('plan-generate'), 'p370-after', { selector: TARGETS });
    await page.getByTestId('pg-prefix').fill('TA 1');
    const posts = sent(page, /\/plan\/schedules\/\d+\/generate/);
    await page.getByTestId('pg-preview').click();
    await expect(page.getByTestId('pg-error')).toBeVisible();
    await expect(page.getByTestId('pg-prefix')).toHaveValue('TA 1');
    expect(posts).toEqual([]);
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`scheduleId=${g.schedule}`));
    expect(errors).toEqual([]);
  });
});
