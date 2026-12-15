import { withDashboardFilters } from './dashboard-filters.js';
// Part 27 (briefs P719–P721): my role dashboard, the dashboard inventory and the leakage & controls tower.
import { test, expect } from '@playwright/test';
import { H, noOverflow, open } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { lkWorld } from './lk-fixture.js';

// P719–P721 at desktop, tablet and phone on the fixture of e2e/lk-fixture.js (HWY with the records the detection rules read and the findings they
// raise; BLD with none). Each test reads a world of its own, since P721 changes it. The role dashboard says whose cards it shows for every role;
// the inventory's tiles, chart, table and export follow the same filters and add up; the tower's tiles add up to the chart by type and to the
// worklist; a project with no finding shows no data, not zero; every form checks what the server checks before sending, in a summary that takes
// the focus, and keeps what was typed; a finding changed by someone else offers a reload; roles without the grant are refused from the menu and
// the link; nothing scrolls sideways (M-01).
const worlds = {};
const worldOf = (request, info, own) => { const k = `${info.project.name}${own}`; worlds[k] ??= lkWorld(request, `l${own}${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[k]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, w.u(role), path);
const call = (request, w, role, method, path, body) => request[method](`/api/v1${path}`, { headers: H(role, w.c, w.u(role)), data: body });
const data = async (res) => { expect(res.status(), await res.text()).toBeLessThan(300); return (await res.json()).data; };
const denied = async (browser, info, w, role, path) => { const { page, context } = await as(browser, info, w, role, path); await expect(page.getByTestId('no-permission')).toBeVisible(); const nav = await menu(page); await expect(nav.locator(`a[href="${path.split('?')[0]}"]`)).toHaveCount(0); await context.close(); };
const tall = async (locator) => { const b = await locator.boundingBox(); expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44); };

test('P719 role dashboard: whose cards it shows for each role, from the menu and the link; 44 px card actions (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'r');
  for (const [role, name] of [['PM', 'Project Manager'], ['AUD', 'Internal Auditor'], ['X-CLI', 'Client representative'], ['SYSADM', 'System Administrator']]) {
    const mine = await data(await call(request, w, role, 'get', '/bi/role-dashboard'));
    const { page, context } = await as(browser, info, w, role, '/bi/role-dashboard');
    await expect(page.getByRole('heading', { name: 'My Role Dashboard', level: 1 })).toBeVisible();
    await expect(page.getByTestId('rd-scope'), role).toContainText(`${name} (${mine.roles[0].widgets} cards)`);
    await expect(page.getByTestId('rd-scope')).toContainText('Your own copy comes first, then the role default');
    const dash = page.getByTestId('dashboard');
    await expect(dash).toHaveAttribute('data-source', 'role');
    expect(await dash.locator('[data-testid^="widget-"][data-widget]').count(), role).toBeGreaterThanOrEqual(2);
    await expect(dash.getByText(/could not be loaded/)).toHaveCount(0);
    await tall(dash.getByRole('button', { name: /^Refresh/ }).first()); await tall(dash.getByRole('link', { name: /^Open/ }).first());
    await noOverflow(page);
    // every role holds the route: it is in the menu, and the link opens it
    await expect((await menu(page)).locator('a[href="/bi/role-dashboard"]')).toHaveCount(1);
    await context.close();
  }
});

test('P720 dashboard inventory: tiles, chart, table and export follow the filters and add up; scan says what it did; refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'i');
  const all = await data(await call(request, w, 'DIR', 'get', '/bi/dashboard-inventory'));
  const review = await data(await call(request, w, 'DIR', 'get', '/bi/dashboard-inventory?status=REVIEW'));
  const T = all.totals;
  const { page, context } = await as(browser, info, w, 'DIR', '/bi/dashboard-inventory');
  const n = (v) => v.toLocaleString('en-IN');
  await expect(page.getByTestId('inv-scope')).toContainText(`${n(T.widgets)} of ${n(T.widgets)} widgets shown · all modules, statuses and sources.`);
  // the status tiles add up to the widgets, and the table's total is the tile
  expect(T.ok + T.review + T.retired + T.noProvider).toBe(T.widgets);
  for (const [id, v] of [['inv-total', T.widgets], ['inv-ok', T.ok], ['inv-review', T.review], ['inv-retired', T.retired], ['inv-noprovider', T.noProvider]]) await expect(page.getByTestId(id)).toContainText(n(v));
  await expect(page.getByTestId('inv-widget-total')).toHaveText(n(T.widgets));
  await expect(page.getByTestId('inv-roles')).toContainText(`${T.rolesCovered} / ${T.roles}`);
  // decision figures first: the tiles come before the chart on every size
  expect(await page.evaluate(() => { const a = document.querySelector('[data-testid="inv-tiles"]'); const b = document.querySelector('[data-testid="inv-chart"]'); return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); })).toBe(true);
  // a filter: in the address, in the scope, and the tiles, the table and the export follow it
  await withDashboardFilters(page, () => page.getByTestId('inv-f-status').selectOption('REVIEW'));
  await expect(page.getByTestId('inv-scope')).toContainText(`${n(review.totals.widgets)} of ${n(T.widgets)} widgets shown · status To review`); expect(new URL(page.url()).searchParams.get('status')).toBe('REVIEW');
  await expect(page.getByTestId('inv-widget-row')).toHaveCount(review.widgets.length); await expect(page.getByTestId('inv-total')).toContainText(n(review.totals.widgets));
  await expect(page.locator('[data-testid="inv-widget-row"]:not([data-status="REVIEW"])')).toHaveCount(0);
  const more = page.locator('[data-page-header] .ph-more-btn');
  if (page.viewportSize().width < 600) await more.click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('inv-export').click()]);
  if (page.viewportSize().width < 600 && await more.getAttribute('aria-expanded') === 'true') await more.click();
  expect(file.suggestedFilename()).toBe('dashboard-inventory.xlsx'); await expect(page.getByTestId('inv-exported')).toContainText(`The export of ${n(review.widgets.length)} widget(s) was downloaded (XLSX)`);
  // the module list still offers every module while one status is chosen
  expect(await page.getByTestId('inv-f-module').locator('option').count()).toBe(all.byModule.length + 1);
  await withDashboardFilters(page, () => page.getByTestId('inv-clear').click()); await expect(page.getByTestId('inv-widget-row')).toHaveCount(T.widgets);
  // nothing matches: said, with the way back
  await page.goto('/bi/dashboard-inventory?module=zz');
  await expect(page.getByTestId('inv-empty')).toContainText('No widget matches these filters'); await page.getByTestId('inv-empty').getByTestId('inv-clear').click();
  await expect(page).not.toHaveURL(/module=/);
  // the role coverage and the dashboards total; the scan says what it read and found
  await page.getByTestId('inv-views').getByRole('tab', { name: 'Role coverage' }).click();
  await expect(page.getByTestId('inv-role-row')).toHaveCount(all.roles.length); await expect(page.getByTestId('inv-role-table').locator('tfoot')).toContainText(`${all.roles.length} roles · ${T.rolesCovered} covered`);
  await expect(page.locator('[data-testid="inv-role-row"][data-covered="1"]')).toHaveCount(T.rolesCovered);
  await page.getByTestId('inv-rescan').click(); await expect(page.getByTestId('inv-scanned')).toContainText(/The scan read [\d,]+ files and found 0 hard-coded figure/);
  await tall(page.getByTestId('inv-rescan')); await withDashboardFilters(page, () => tall(page.getByTestId('inv-f-status')));
  await noOverflow(page);
  await expect((await menu(page)).locator('a[href="/bi/dashboard-inventory"]')).toHaveCount(1); await context.close();
  // the auditor reads it; the CFO, the project manager and the client hold no bi.dashboard_inventory.view
  { const r = await as(browser, info, w, 'AUD', '/bi/dashboard-inventory?view=dashboards'); await expect(r.page.getByTestId('inv-dashboards')).toContainText('role-dashboard'); await r.context.close(); }
  for (const role of ['CFO', 'PM', 'X-CLI']) await denied(browser, info, w, role, '/bi/dashboard-inventory');
  expect((await call(request, w, 'PM', 'get', '/bi/dashboard-inventory')).status()).toBe(403);
});

test('P721 leakage tower: tiles reconcile, no data is not zero, export; a close checked, a stale finding reloaded, closed; a rule change checked and decided; refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'l');
  const tower = await data(await call(request, w, 'CFO', 'get', '/bi/leakage'));
  const { page, context } = await as(browser, info, w, 'CFO', '/bi/leakage');
  await expect(page.getByTestId('lk-scope')).toContainText(`${tower.tiles.open} open finding(s) in your scope · all projects · as of`);
  // the value-at-risk tile is the total under the chart by type
  const exact = [...(await page.getByTestId('lk-tile-risk').innerText()).matchAll(/₹\s?([\d,]+\.\d\d)(?!\s?[LC])/g)].at(-1)[1]; // the exact amount, not the short form (12.29 L)
  await expect(page.getByTestId('lk-rule-total')).toContainText(exact); await expect(page.getByTestId('lk-rule-total')).toContainText(`across ${tower.tiles.open} open finding(s)`);
  await expect(page.getByTestId('lk-nodata')).toHaveCount(0);
  // a project with no finding: said, and the tiles show no data (—), not ₹0
  await page.goto(`/bi/leakage?projectId=${w.bld}`);
  await expect(page.getByTestId('lk-nodata')).toBeVisible(); await expect(page.getByTestId('lk-risk')).toHaveText('—');
  await expect(page.getByTestId('lk-scope')).toContainText('0 open finding(s) in your scope · A project with no findings');
  await page.getByTestId('lk-clear').click(); await expect(page).not.toHaveURL(/projectId=/); await expect(page.getByTestId('lk-nodata')).toHaveCount(0);
  // the worklist the tile opens has the same count and value; the export holds the same findings
  await page.getByTestId('lk-tile-risk').getByRole('link').first().click();
  await expect(page.getByTestId('lk-total')).toContainText(`${tower.tiles.open} finding(s) · `); await expect(page.getByTestId('lk-total')).toContainText(exact);
  await expect(page.getByTestId('lk-finding-row')).toHaveCount(tower.tiles.open);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('lk-export').click()]);
  expect(file.suggestedFilename()).toBe('leakage-findings.xlsx'); await expect(page.getByTestId('lk-exported')).toContainText(`The export of ${tower.tiles.open} finding(s) was downloaded (XLSX)`);
  await page.getByTestId('lk-f-rule').selectOption('FUEL_ANOMALY');
  await expect(page.getByTestId('empty-state')).toContainText('No findings'); await page.getByTestId('lk-f-clear').last().click(); await expect(page.getByTestId('lk-finding-row')).toHaveCount(tower.tiles.open);
  // a finding that does not exist says so, with the way back
  await page.goto('/bi/leakage?tab=findings&id=999999');
  await expect(page.getByTestId('bi-missing')).toContainText('This finding is not in your list'); await page.getByTestId('lk-missing-back').click(); await expect(page).not.toHaveURL(/id=/);
  // the close form: nothing chosen, then a bad loss and a short note — said in the summary that takes the focus, what was typed kept
  await page.goto(`/bi/leakage?tab=findings&id=${w.dup}`);
  await page.getByTestId('lk-close-submit').click();
  const errors = page.getByTestId('lk-close-errors'); await expect(errors).toBeFocused(); await expect(errors).toContainText('Choose the outcome of the finding');
  await page.getByTestId('lk-outcome').selectOption('CONFIRMED_LOSS'); await page.getByTestId('lk-loss').fill('12.345'); await page.getByTestId('lk-resolution').fill('ab');
  await page.getByTestId('lk-close-submit').click();
  await expect(errors).toContainText('Enter the confirmed loss in rupees'); await expect(errors).toContainText('Record what was found, in 5 to 1,000 characters');
  await expect(page.getByTestId('lk-loss')).toHaveValue('12.345'); await expect(page.getByTestId('lk-loss')).toHaveAttribute('aria-invalid', 'true');
  // someone else takes the finding into review meanwhile: the close is refused with Reload, the note kept; after Reload it closes
  const opened = await data(await call(request, w, 'PD', 'get', `/bi/findings/${w.dup}`));
  await data(await call(request, w, 'PD', 'post', `/bi/findings/${w.dup}/review`, { rowVersion: opened.rowVersion }));
  await page.getByTestId('lk-outcome').selectOption('PREVENTED'); await page.getByTestId('lk-resolution').fill('Second bill held before payment; the vendor confirmed it was a resend.');
  await page.getByTestId('lk-close-submit').click();
  await expect(errors).toContainText('The finding changed since you opened it'); await expect(page.getByTestId('lk-resolution')).toHaveValue(/Second bill held/);
  await page.getByTestId('lk-reload').click(); await expect(page.getByTestId('lk-state')).toContainText('In review');
  await page.getByTestId('lk-close-submit').click();
  await expect(page.getByTestId('lk-acted')).toContainText(`${opened.docNo} was closed: Prevented.`); await expect(page.getByTestId('lk-state')).toContainText('Closed');
  await expect(page.getByTestId('lk-close')).toHaveCount(0);
  // a false positive needs 10 characters, then goes to the auditor
  await page.goto(`/bi/leakage?tab=findings&id=${w.other}`);
  await page.getByTestId('lk-outcome').selectOption('FALSE_POSITIVE'); await page.getByTestId('lk-resolution').fill('Not real');
  await page.getByTestId('lk-close-submit').click(); await expect(errors).toContainText('in 10 to 1,000 characters');
  await page.getByTestId('lk-resolution').fill('The orders were for three separate sections, approved separately.');
  await page.getByTestId('lk-close-submit').click(); await expect(page.getByTestId('lk-acted')).toContainText('was sent to the internal auditor as a false positive');
  await noOverflow(page);
  // the rules: opening a change and cancelling it sends nothing; an empty change is checked; a valid one waits for the auditor
  const before = (await data(await call(request, w, 'AUD', 'get', '/bi/detection-rules'))).requests.length;
  await page.goto('/bi/leakage?tab=rules');
  const rule = (await data(await call(request, w, 'CFO', 'get', '/bi/detection-rules'))).rules[0];
  const [k] = Object.keys(rule.thresholds); const b = rule.bounds[k]; const next = rule.thresholds[k] === b.max ? b.min : b.max;
  await page.getByRole('button', { name: `Propose a change to ${rule.name}` }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  expect((await data(await call(request, w, 'AUD', 'get', '/bi/detection-rules'))).requests.length).toBe(before);
  await page.getByRole('button', { name: `Propose a change to ${rule.name}` }).click();
  await page.getByTestId(`lk-th-${k}`).fill(String(b.max + 1)); await page.getByTestId('lk-r-submit').click();
  const rErr = page.getByTestId('lk-rule-errors'); await expect(rErr).toBeFocused(); await expect(rErr).toContainText(`Enter a number from ${b.min} to ${b.max}`); await expect(rErr).toContainText('Give the reason in 5 to 500 characters');
  await expect(page.getByTestId(`lk-th-${k}`)).toHaveValue(String(b.max + 1));
  await page.getByTestId(`lk-th-${k}`).fill(String(next)); await page.getByTestId('lk-r-reason').fill('Tighter window after the audit of last quarter');
  await page.getByTestId('lk-r-submit').click(); await expect(page.getByTestId('lk-rule-sent')).toContainText(`The change to ${rule.name} is waiting for approval`);
  await context.close();
  // the auditor: told the rules are configured by others; a reject needs a comment, then it is rejected
  { const r = await as(browser, info, w, 'AUD', '/bi/leakage?tab=rules');
    await expect(r.page.getByTestId('lk-rules-readonly')).toBeVisible();
    const req = r.page.getByTestId('lk-rule-request').filter({ hasText: rule.name });
    await req.getByTestId('lk-r-reject').click(); await expect(req.getByTestId('lk-decide-errors')).toContainText('Say why, in at least 5 characters');
    await req.getByTestId('lk-r-comment').fill('Keep the window until the vendor review ends'); await req.getByTestId('lk-r-reject').click();
    await expect(r.page.getByTestId('lk-decided')).toContainText(`Detection rule: ${rule.name} was rejected.`);
    await noOverflow(r.page); await expect((await menu(r.page)).locator('a[href="/bi/leakage"]')).toHaveCount(1); await r.context.close(); }
  // the project director reads the tower; the project manager, the director, the client and the administrator hold no bi.leakage.view
  { const r = await as(browser, info, w, 'PD', '/bi/leakage?tab=rules'); await expect(r.page.getByTestId('lk-rules-readonly')).toBeVisible(); await expect(r.page.getByRole('button', { name: /^Propose a change/ })).toHaveCount(0); await r.context.close(); }
  for (const role of ['PM', 'DIR', 'X-CLI', 'SYSADM']) await denied(browser, info, w, role, '/bi/leakage');
  expect((await call(request, w, 'PM', 'get', '/bi/leakage')).status()).toBe(403);
});
