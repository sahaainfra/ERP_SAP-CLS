// Part 27 (briefs P722–P725): the variance explainer, the monthly close, daily execution intelligence and the morning report.
import { test, expect } from '@playwright/test';
import { H, db, noOverflow, open } from './hse-helpers.js';
import { menu, openSecondaryActions } from './shell-helpers.js';
import { bxWorld } from './bx-fixture.js';

// P722–P725 at desktop, tablet and phone on the fixture of e2e/bx-fixture.js (HWY with control facts, CVRs, last month's close records, today's
// approved DPRs at two sites and yesterday's report; BLD with none). Each test reads a world of its own, since P723 and P725 change it. The
// figures on each page are the server's and add up (tiles = table totals = export); a project or a day with no record shows no data (—), not
// zero; a record that does not exist says so with the way back; every form checks what the server checks before sending, in a summary that
// takes the focus, and keeps what was typed; a record changed by someone else offers a reload; roles without the grant are refused from the
// menu and the link; nothing scrolls sideways (M-01).
const worlds = {};
const worldOf = (request, info, own) => { const k = `${info.project.name}${own}`; worlds[k] ??= bxWorld(request, `b${own}${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[k]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, w.u(role), path);
const call = (request, w, role, method, path, body) => request[method](`/api/v1${path}`, { headers: H(role, w.c, w.u(role)), data: body });
const data = async (res) => { expect(res.status(), await res.text()).toBeLessThan(300); return (await res.json()).data; };
const denied = async (browser, info, w, role, path) => { const { page, context } = await as(browser, info, w, role, path); await expect(page.getByTestId('no-permission'), role).toBeVisible(); const nav = await menu(page); await expect(nav.locator(`a[href="${path.split('?')[0]}"]`)).toHaveCount(0); await context.close(); };
const tall = async (locator) => {
  // During the mobile menu's entrance, fractional translation affects the
  // browser's bounding box. Measure the resting target without rounding it.
  await expect(locator).toBeVisible();
  await locator.evaluate(async element => {
    const menu = element.closest('.ph-more-list');
    if (menu) await Promise.all(menu.getAnimations().map(animation => animation.finished));
  });
  const b = await locator.boundingBox();
  expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
};
// the digits of an amount as the page writes it (₹1,23,456.00), whatever its sign
const rs = (v) => Math.abs(Number(v)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

test('P722 variance explainer: tiles = contributors = export; no data is not zero; a bad month and a missing project said; drill-down; refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'e');
  const why = await data(await call(request, w, 'DIR', 'get', `/bi/explain/why?projectId=${w.hwy}`));
  const { page, context } = await as(browser, info, w, 'DIR', `/bi/explain?projectId=${w.hwy}`);
  await expect(page.getByTestId('why-scope')).toContainText(`${why.label} of ${why.project}`); await expect(page.getByTestId('why-scope')).toContainText('Amounts in rupees');
  // the total tile is the total row; the explained row is the sum of the component rows; the residual is the rest
  await expect(page.getByTestId('why-row')).toHaveCount(why.components.length);
  await expect(page.getByTestId('why-total-value')).toContainText(rs(why.total)); await expect(page.getByTestId('why-total-row')).toContainText(rs(why.total));
  await expect(page.getByTestId('why-explained-row')).toContainText(rs(why.explained)); await expect(page.getByTestId('why-total-row')).toContainText('Components and residual add up to the total.');
  await expect(page.getByTestId('why-nodata')).toHaveCount(0);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('why-export').click()]);
  expect(file.suggestedFilename()).toMatch(/^why-cost-.+\.xlsx$/);
  await expect(page.getByTestId('why-exported')).toContainText(`The decomposition was downloaded (XLSX): ${why.components.length} component(s), the residual and the total.`);
  await tall(page.getByTestId('why-export')); await tall(page.getByTestId('why-clear'));
  await noOverflow(page);
  // a project with no control fact: no data, said, and the tiles show —, not ₹0
  await page.goto(`/bi/explain?projectId=${w.bld}`);
  await expect(page.getByTestId('why-nodata')).toContainText('This is no data, not a variance of zero.'); await expect(page.getByTestId('why-total-value')).toHaveText('—');
  // a month that is not a month: said in the summary, nothing asked; Clear filters goes back to the list
  await page.goto(`/bi/explain?projectId=${w.hwy}&period=2026-13`);
  await expect(page.getByTestId('why-filter-errors')).toContainText('Give a month as YYYY-MM'); await expect(page.getByTestId('why-total')).toHaveCount(0);
  await page.getByTestId('why-clear').last().click(); await expect(page).not.toHaveURL(/period=/);
  // a project that does not exist or is not in scope; a drill-down record that does not exist, with the way back
  await page.goto('/bi/explain?projectId=999999');
  await expect(page.getByTestId('bi-missing')).toContainText('This project is not in your scope');
  await page.goto('/bi/explain?tab=drill&level=txn&id=999999');
  await expect(page.getByTestId('bi-missing')).toContainText('This record is not in the drill-down');
  await page.getByTestId('drill-top').click(); await expect(page).not.toHaveURL(/id=999999/); await expect(page.getByTestId('drill-card')).toBeVisible();
  await noOverflow(page);
  await context.close();
  // a project manager reads their project; the roles without the grant are refused from the menu and the link
  const pm = await as(browser, info, w, 'PM', `/bi/explain?projectId=${w.hwy}`);
  await expect(pm.page.getByTestId('why-total-value')).toContainText(rs(why.total)); await pm.context.close();
  for (const role of ['AUD', 'X-CLI', 'SYSADM', 'PROCMGR']) await denied(browser, info, w, role, '/bi/explain');
});

test('P723 monthly close: the board adds up; a duplicate start reloads; an empty reason and open steps are said; a stale close reloads and is sent; Budget Master = export; refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'm');
  const board = await data(await call(request, w, 'PCMGR', 'get', `/bi/monthly-closes/board?period=${w.period}`));
  const code = (id) => board.cards.find((c) => c.projectId === id).code;
  const card = (page, id) => page.locator(`[data-testid="mc-card"][data-project="${code(id)}"]`);
  // on a phone the board shows one column at a time, chosen in its switcher
  const column = async (page, name) => { const sw = page.getByTestId('mc-column-switcher'); if (await sw.isVisible()) await sw.getByRole('tab', { name: new RegExp(`^${name}`) }).click(); };
  const { page, context } = await as(browser, info, w, 'PCMGR', `/bi/monthly-close?period=${w.period}`);
  await expect(page.getByTestId('mc-scope')).toContainText(`${board.cards.length} project(s) in your scope for ${w.period}: ${board.cards.length} not started, 0 preparing, 0 in approval, 0 locked`);
  await expect(page.getByTestId('mc-card')).toHaveCount(board.cards.length);
  await column(page, 'Not started');
  // someone starts the close of HWY meanwhile: the second start is a duplicate, said, with Reload; after it the card is in Preparing
  await data(await call(request, w, 'PCMGR', 'post', '/bi/monthly-closes', { projectId: w.hwy, period: w.period }));
  await card(page, w.hwy).getByRole('button', { name: `Start the close of ${code(w.hwy)}` }).click();
  await expect(page.getByTestId('mc-move-errors')).toBeFocused(); await page.getByTestId('mc-board-reload').click();
  await expect(card(page, w.hwy)).toHaveAttribute('data-column', 'PREPARING'); await column(page, 'Preparing');
  // HWY cannot be sent while a step is open, and says why; BLD is started from the board (valid), then undone
  await expect(card(page, w.hwy).getByRole('button', { name: `Send for approval: ${code(w.hwy)}` })).toBeDisabled();
  await expect(card(page, w.hwy).getByTestId('mc-card-why')).toContainText('It can be sent when every step is done.');
  await column(page, 'Not started');
  const start = card(page, w.bld).getByRole('button', { name: `Start the close of ${code(w.bld)}` });
  await tall(start); await start.click();
  await expect(page.getByTestId('mc-moved')).toBeVisible(); await expect(card(page, w.bld)).toHaveAttribute('data-column', 'PREPARING');
  await column(page, 'Not started'); await page.getByTestId('mc-undo').click(); await expect(page.getByTestId('mc-undone')).toBeVisible(); await expect(card(page, w.bld)).toHaveAttribute('data-column', 'NOT_STARTED');
  await noOverflow(page);
  // the close of HWY: its scope, its open step; an empty reason is said and nothing changes (the draft is untouched)
  const close = (await data(await call(request, w, 'PCMGR', 'get', `/bi/monthly-closes/board?period=${w.period}`))).cards.find((c) => c.projectId === w.hwy);
  await page.goto(`/bi/monthly-close?id=${close.closeId}`);
  const c = await data(await call(request, w, 'PCMGR', 'get', `/bi/monthly-closes/${close.closeId}`));
  await expect(page.getByTestId('mc-scope')).toContainText(`${c.passed} of ${c.steps} steps done`);
  await expect(page.getByTestId('mc-open-steps')).toContainText(`${c.steps - c.passed} step(s) still open`);
  await page.getByTestId('mc-cancel').click();
  const reason = page.getByTestId('mc-reason-errors'); await expect(reason).toBeFocused(); await expect(reason).toContainText('Give a reason of 5 to 500 characters.');
  await page.getByTestId('mc-reason-text').fill('ab'); await page.getByTestId('mc-cancel').click();
  await expect(reason).toContainText('Give a reason of 5 to 500 characters.'); await expect(page.getByTestId('mc-reason-text')).toHaveValue('ab');
  expect((await data(await call(request, w, 'PCMGR', 'get', `/bi/monthly-closes/${c.id}`))).status).toBe('DRAFT');
  await page.getByTestId('mc-reason-text').fill('');
  // the open step is named in the summary the server's refusal fills
  await page.getByTestId('mc-submit').click();
  await expect(page.getByTestId('mc-submit-errors')).toContainText('DPRs complete');
  // the missing DPR of the month comes in and someone edits the close meanwhile: the send is refused with Reload; after it the close is sent
  const d = db();
  d.prepare("INSERT INTO site_dprs (company_id, doc_no, org_project_id, dpr_site_id, dpr_date, supervisor, status) VALUES (?, ?, ?, ?, ?, 'sup', 'APPROVED')").run(w.c, `${w.T}-DPRM2`, w.hwy, w.s2, `${w.period}-12`);
  d.close();
  await data(await call(request, w, 'PCMGR', 'patch', `/bi/monthly-closes/${c.id}`, { remarks: 'Checked with the site', rowVersion: c.rowVersion }));
  await page.getByTestId('mc-submit').click();
  await expect(page.getByTestId('mc-submit-errors')).toBeVisible(); await page.getByTestId('mc-reload').click();
  await expect(page.getByTestId('mc-scope')).toContainText(`${c.steps} of ${c.steps} steps done`);
  await page.getByTestId('mc-submit').click();
  await expect(page.getByTestId('mc-done')).toContainText(`${c.docNo} was sent for approval.`);
  // Budget Master: the tiles are the total row; the export is downloaded and said
  await page.getByRole('tab', { name: 'Budget Master' }).click();
  await expect(page.getByTestId('mc-budget-row')).toHaveCount(c.budgetMaster.rows.length);
  await expect(page.getByTestId('mc-budget-total')).toContainText(rs(c.budgetMaster.totals.budget)); await expect(page.getByTestId('mc-b-budget')).toContainText(rs(c.budgetMaster.totals.budget));
  await expect(page.getByTestId('mc-budget-total')).toContainText(rs(c.budgetMaster.totals.eac)); await expect(page.getByTestId('mc-b-eac')).toContainText(rs(c.budgetMaster.totals.eac));
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('mc-export').click()]);
  expect(file.suggestedFilename()).toBe(`budget-master-${c.projectCode}-${c.period}.xlsx`); await expect(page.getByTestId('mc-downloaded')).toBeVisible();
  await noOverflow(page);
  // a close that does not exist; a month that is not a month
  await page.goto('/bi/monthly-close?id=999999');
  await expect(page.getByTestId('bi-missing')).toContainText('This close does not exist'); await page.getByRole('link', { name: 'Back to the board' }).click(); await expect(page).not.toHaveURL(/id=/);
  await page.goto('/bi/monthly-close?period=2026-13');
  await expect(page.getByTestId('mc-period-errors')).toContainText('Give a month as YYYY-MM'); await page.getByRole('link', { name: 'Last month' }).click();
  await expect(page.getByTestId('mc-scope')).toBeVisible();
  await context.close();
  for (const role of ['CFO', 'AUD', 'X-CLI']) await denied(browser, info, w, role, '/bi/monthly-close');
});

test('P724 execution: site rows = tiles; the valuation = the overview = export; a day without a capture is no data; a bad date and a missing project said; refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'x');
  const ov = await data(await call(request, w, 'DIR', 'get', `/bi/execution?date=${w.today}`));
  const onHwy = await data(await call(request, w, 'DIR', 'get', `/bi/execution?date=${w.today}&projectId=${w.hwy}`));
  const val = await data(await call(request, w, 'DIR', 'get', `/bi/execution/valuation?date=${w.today}&projectId=${w.hwy}`));
  expect(val.totals.executed).toBe(onHwy.tiles.executed);
  const { page, context } = await as(browser, info, w, 'DIR', `/bi/execution?date=${w.today}`);
  await expect(page.getByTestId('ex-scope')).toContainText(`${ov.tiles.sitesReporting} site(s) reporting`); await expect(page.getByTestId('ex-scope')).toContainText('Amounts in rupees');
  await expect(page.getByTestId('ex-site-row')).toHaveCount(ov.sites.length);
  await expect(page.getByTestId('ex-executed')).toContainText(rs(ov.tiles.executed)); await expect(page.getByTestId('ex-sites-total')).toContainText(rs(ov.tiles.executed));
  await expect(page.getByTestId('ex-planned')).toContainText(rs(ov.tiles.planned)); await expect(page.getByTestId('ex-sites-total')).toContainText(rs(ov.tiles.planned));
  await expect(page.getByTestId('ex-nodata')).toHaveCount(0);
  // recompute (valid action): queued and said
  await openSecondaryActions(page);
  await tall(page.getByTestId('ex-recompute')); await page.getByTestId('ex-recompute').click();
  await expect(page.getByTestId('ex-queued')).toContainText('was queued');
  await noOverflow(page);
  // the valuation of HWY: its total row is the overview's executed value; the export is said
  await page.goto(`/bi/execution?tab=valuation&date=${w.today}&projectId=${w.hwy}`);
  await expect(page.getByTestId('ex-valuation-row')).toHaveCount(val.items.length);
  await expect(page.getByTestId('ex-valuation-total')).toContainText(rs(val.totals.executed)); await expect(page.getByTestId('ex-v-scope')).toContainText(`${val.items.length} BOQ item(s)`);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('ex-export').click()]);
  expect(file.suggestedFilename()).toMatch(/^work-done.*\.xlsx$/); await expect(page.getByTestId('ex-exported')).toContainText(`The valuation of ${val.items.length} BOQ item(s) was downloaded (XLSX).`);
  await tall(page.getByTestId('ex-export'));
  await noOverflow(page);
  // a day without a capture: no data, said, and the day's tiles show —, not ₹0
  await page.goto(`/bi/execution?date=${w.reportDate}`);
  await expect(page.getByTestId('ex-nodata')).toContainText('no data, not ₹0'); await expect(page.getByTestId('ex-executed')).toHaveText('—');
  await page.goto(`/bi/execution?tab=valuation&date=${w.reportDate}&projectId=${w.hwy}`);
  await expect(page.getByTestId('ex-v-nodata')).toContainText('no data, not ₹0');
  // a date that is not a date: said, the page stays, Today clears it; a project that does not exist, with the way back
  await page.goto('/bi/execution?date=2026-13-45');
  await expect(page.getByTestId('ex-date-errors')).toContainText('Give a date as YYYY-MM-DD.'); await expect(page.getByTestId('ex-scope')).toBeVisible();
  await page.getByTestId('ex-today').click(); await expect(page).not.toHaveURL(/date=2026-13-45/);
  await page.goto(`/bi/execution?tab=valuation&date=${w.today}&projectId=999999`);
  await expect(page.getByTestId('bi-missing')).toContainText('This project is not in your scope'); await page.getByTestId('ex-missing-back').click(); await expect(page).not.toHaveURL(/projectId=/);
  await context.close();
  // a quantity surveyor reads the day without cost and without recompute
  const qs = await as(browser, info, w, 'QS', `/bi/execution?date=${w.today}`);
  await expect(qs.page.getByTestId('ex-executed')).toContainText(rs(ov.tiles.executed)); await expect(qs.page.getByTestId('ex-recompute')).toHaveCount(0); await qs.context.close();
  for (const role of ['CFO', 'AUD', 'X-CLI']) await denied(browser, info, w, role, '/bi/execution');
});

test('P725 morning report: exceptions add up; export and verify said; a future day, a missing report and a backwards range said; a configuration checked, a duplicate refused, decided by another; refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'r');
  // Use the last closed day for snapshot assertions. Today's report is unavailable before 06:00 IST.
  const rep = await data(await call(request, w, 'DIR', 'get', `/bi/morning-reports/current?date=${w.reportDate}`));
  const sev = ['CRITICAL', 'WARNING', 'INFO'].map((s) => rep.snapshot.exceptions.filter((e) => e.severity === s).length);
  const { page, context } = await as(browser, info, w, 'DIR', `/bi/morning-report?date=${w.reportDate}`);
  await expect(page.getByTestId('mr-k-exceptions')).toContainText(String(rep.snapshot.exceptions.length));
  await expect(page.getByTestId('mr-k-exceptions')).toContainText(`${sev[0]} critical · ${sev[1]} warning · ${sev[2]} info`);
  await expect(page.getByTestId('mr-scope')).toContainText('Your own report');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('mr-export').click()]);
  expect(file.suggestedFilename()).toMatch(/^morning-report.*\.pdf$/); await expect(page.getByTestId('mr-exported')).toContainText(`${rep.reportNo} was downloaded (PDF): ${rep.snapshot.exceptions.length} exception(s)`);
  await page.getByTestId('mr-verify').click(); await expect(page.getByTestId('mr-verified')).toContainText('Figures identical to the stored snapshot');
  await tall(page.getByTestId('mr-export')); await tall(page.getByTestId('mr-verify'));
  await noOverflow(page);
  // a day after the cut-off: said, the date kept in its field; Today's report goes back
  const ahead = new Date(Date.parse(`${w.today}T00:00:00Z`) + 3 * 86_400_000).toISOString().slice(0, 10);
  await page.goto(`/bi/morning-report?date=${ahead}`);
  await expect(page.getByTestId('mr-date-errors')).toBeVisible(); await expect(page.getByTestId('mr-f-date')).toHaveValue(ahead);
  const todayResponse = page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/bi/morning-reports/current');
  await page.getByTestId('mr-today').click();
  await expect(page).toHaveURL(/\/bi\/morning-report$/);
  const current = await todayResponse;
  if (current.status() === 400) {
    expect((await current.json()).error.message).toContain('can be generated after 06:00 IST');
    await expect(page.getByTestId('mr-date-errors')).toBeVisible();
  } else {
    expect(current.status()).toBe(200);
    await expect(page.getByTestId('mr-k-exceptions')).toBeVisible();
  }
  // a report that is not theirs; a backwards range in the archive, said before asking
  await page.goto('/bi/morning-report?id=999999');
  await expect(page.getByTestId('bi-missing')).toContainText('This report is not in your archive');
  await page.goto(`/bi/morning-reports?from=${w.today}&to=${w.dataDate}`);
  await expect(page.getByTestId('mr-a-errors')).toContainText('The end date is before the start date.');
  // the settings: opening a proposal and cancelling it sends nothing (the draft is untouched)
  const before = (await data(await call(request, w, 'DIR', 'get', '/bi/morning-report-settings'))).requests.length;
  await page.goto('/bi/morning-report?tab=settings');
  await page.getByTestId('mr-s-propose').click(); await page.getByTestId('mr-s-ref').fill('PM'); await page.getByTestId('mr-s-cancel').click();
  expect((await data(await call(request, w, 'DIR', 'get', '/bi/morning-report-settings'))).requests.length).toBe(before);
  // nothing chosen: the summary takes the focus and names every field
  await page.getByTestId('mr-s-propose').click();
  for (const box of await page.getByTestId('mr-s-sections').getByRole('checkbox').all()) if (await box.isChecked()) await box.uncheck();
  await page.getByTestId('mr-s-submit').click();
  const errors = page.getByTestId('mr-settings-errors'); await expect(errors).toBeFocused();
  await expect(errors).toContainText('Give a role code or user name of 2 to 80 characters.'); await expect(errors).toContainText('Choose at least one section.'); await expect(errors).toContainText('Give a reason of 5 to 500 characters.');
  // a delivery before the cut-off, then valid: sent for approval
  await page.getByTestId('mr-s-ref').fill('PM'); await page.getByTestId('mr-s-sections').getByRole('checkbox').first().check();
  await page.getByTestId('mr-s-time').fill('05:30'); await page.getByTestId('mr-s-reason').fill('Daily for the project managers');
  await page.getByTestId('mr-s-submit').click(); await expect(errors).toContainText('Deliver the report after its cut-off.'); await expect(page.getByTestId('mr-s-reason')).toHaveValue('Daily for the project managers');
  await page.getByTestId('mr-s-time').fill('06:30'); await page.getByTestId('mr-s-submit').click();
  await expect(page.getByTestId('mr-s-sent')).toContainText('The configuration of Role PM was sent for approval');
  await expect(page.getByTestId('mr-s-request')).toHaveCount(1); await expect(page.getByTestId('mr-s-waiting')).toContainText('You raised it');
  // the same configuration again while the first waits: a duplicate, refused, what was typed kept
  await page.getByTestId('mr-s-propose').click(); await page.getByTestId('mr-s-ref').fill('PM'); await page.getByTestId('mr-s-reason').fill('Second request for the managers');
  await page.getByTestId('mr-s-submit').click(); await expect(errors).toBeVisible(); await expect(page.getByTestId('mr-s-reason')).toHaveValue('Second request for the managers');
  await noOverflow(page);
  await context.close();
  // the CFO decides: a rejection needs a comment; approved
  const cfo = await as(browser, info, w, 'CFO', '/bi/morning-report?tab=settings');
  await cfo.page.getByTestId('mr-s-reject').click(); await expect(cfo.page.getByTestId('mr-decide-errors')).toContainText('A rejection or a return says why');
  await cfo.page.getByTestId('mr-s-approve').click(); await expect(cfo.page.getByTestId('mr-s-decided')).toContainText('Approved:');
  await expect(cfo.page.getByTestId('mr-config-row').filter({ hasText: 'PM' })).toHaveCount(1);
  await noOverflow(cfo.page); await cfo.context.close();
  // a project manager reads the settings, without changing them
  const pm = await as(browser, info, w, 'PM', '/bi/morning-report?tab=settings');
  await expect(pm.page.getByTestId('mr-settings-readonly')).toBeVisible(); await expect(pm.page.getByTestId('mr-s-propose')).toHaveCount(0); await pm.context.close();
  for (const role of ['AUD', 'X-CLI', 'SYSADM']) await denied(browser, info, w, role, '/bi/morning-report');
});
