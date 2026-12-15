import { withDashboardFilters } from './dashboard-filters.js';
// Part 27 (briefs P716–P718): the enterprise control tower, the executive alerts and the scenario builder.
import { test, expect } from '@playwright/test';
import { H, noOverflow, open } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { biWorld } from './bi-fixture.js';

// P716–P718 at desktop, tablet and phone on the fixture of e2e/bi-fixture.js (three projects: RING red on time and cost, TWR green, NEW with no
// certified data; two alerts on RING; on RING's forecast two saved scenarios and a draft of the CFO). Each test reads a world of its own, since
// each changes it. The tiles, the health note and the project count add up to the matrix and to the server; missing data is not zero; the export
// and the checks say what happened; every form checks what the server checks before sending, in a summary that takes the focus, and keeps what
// was typed; a change made by someone else offers a reload; roles without the grant are refused from the menu and the link; nothing scrolls
// sideways (M-01).
const worlds = {};
const worldOf = (request, info, own, opts) => { const k = `${info.project.name}${own}`; worlds[k] ??= biWorld(request, `b${own}${info.project.name[0]}${Date.now().toString(36).slice(-4)}`, opts); return worlds[k]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, w.u(role), path);
const call = (request, w, role, method, path, data) => request[method](`/api/v1${path}`, { headers: H(role, w.c, w.u(role)), data });
const data = async (res) => { expect(res.status(), await res.text()).toBeLessThan(300); return (await res.json()).data; };
const denied = async (browser, info, w, role, path) => { const { page, context } = await as(browser, info, w, role, path); await expect(page.getByTestId('no-permission')).toBeVisible(); const nav = await menu(page); await expect(nav.locator(`a[href="${path.split('?')[0]}"]`)).toHaveCount(0); await context.close(); };

test('P716 control tower: scope, tiles and health reconcile with the matrix and the server; missing data is not zero; export; unknown project; refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 't');
  const server = await data(await call(request, w, 'DIR', 'get', '/bi/control-tower'));
  const { page, context } = await as(browser, info, w, 'DIR', '/bi/control-tower');
  await expect(page.getByTestId('ct-scope')).toContainText('3 project(s) in your scope · All regions, sectors and project managers');
  await expect(page.getByTestId('ct-project-count')).toContainText(String(server.matrix.total));
  await expect(page.getByTestId('ct-health-note')).toContainText('Each bar counts the 3 project(s) shown');
  // every dimension's bar adds up to the projects shown
  for (const d of ['time', 'cost', 'quality', 'safety', 'cash']) expect(Object.values(server.dimensions[d]).reduce((a, b) => a + b, 0)).toBe(server.matrix.total);
  // the EAC tile is the sum of the certified EACs of the projects shown (RING Rs 485 crore + TWR Rs 210 crore); NEW has none, not zero
  const eac = server.tiles.find((x) => x.key === 'eac'); expect(eac.value).toBe(6_950_000_000 / 10); expect(eac.projects).toBe(2);
  await expect(page.getByTestId('ct-tile-eac-value')).toContainText('69.50 Cr');
  if (info.project.name === 'mobile') await expect(page.getByTestId('ct-tiles').locator('.kpi-tile').first()).toHaveAttribute('data-testid', 'ct-tile-eac');
  // a filter: in the address, said in the scope, and the count follows
  await withDashboardFilters(page, () => page.getByTestId('ct-sector').selectOption('BUILDINGS'));
  await expect(page.getByTestId('ct-scope')).toContainText('2 project(s) in your scope · Sector: BUILDINGS'); expect(new URL(page.url()).searchParams.get('sector')).toBe('BUILDINGS');
  await expect(page.getByTestId('ct-project-count')).toContainText('2');
  // the matrix: NEW reads "no certified data" with dashes, not zeros
  await page.getByRole('tab', { name: 'Health matrix' }).click();
  const depot = page.locator(`[data-testid="ct-matrix-row"][data-code="${w.T}NEW"]`);
  await expect(depot).toHaveAttribute('data-overall', 'NONE'); await expect(depot.locator('td').nth(7)).toHaveText('—');
  await withDashboardFilters(page, () => page.getByTestId('ct-clear').first().click()); await expect(page.getByTestId('ct-matrix-row')).toHaveCount(3);
  // the export: its scope is said, it runs and says what it downloaded
  await expect(page.getByTestId('ct-scope')).toContainText('The export holds the 3 project(s) of these filters');
  const more = page.locator('[data-page-header] .ph-more-btn');
  if (page.viewportSize().width < 600) await more.click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('ct-export').click()]);
  if (page.viewportSize().width < 600 && await more.getAttribute('aria-expanded') === 'true') await more.click();
  expect(file.suggestedFilename()).toMatch(/^control-tower(-\d{4}-\d{2}-\d{2})?\.xlsx$/); await expect(page.getByTestId('ct-exported')).toContainText('The export of 3 project(s) was downloaded (XLSX)');
  // a project outside the tower says so and closes back to the matrix
  await page.goto('/bi/control-tower?tab=matrix&projectId=999999');
  await expect(page.getByTestId('empty-state')).toContainText('This project is not in your control tower');
  await page.getByTestId('ct-drill-close').click(); await expect(page).not.toHaveURL(/projectId=/);
  await noOverflow(page);
  await expect((await menu(page)).locator('a[href="/bi/control-tower"]')).toHaveCount(1); await context.close();
  // the project director reads it and may export; the project manager, the client and the administrator hold no bi.control_tower.view
  { const r = await as(browser, info, w, 'PD', '/bi/control-tower'); await expect(r.page.getByTestId('ct-project-count')).toContainText('3'); await expect(r.page.getByTestId('ct-run')).toHaveCount(0); await r.context.close(); }
  for (const role of ['PM', 'X-CLI', 'SYSADM']) await denied(browser, info, w, role, '/bi/control-tower');
  expect((await call(request, w, 'PM', 'get', '/bi/control-tower')).status()).toBe(403);
});

test('P717 executive alerts: scope and filters on their own address, a note checked, a stale alert reloaded, resolved; settings checked; refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'a');
  const { page, context } = await as(browser, info, w, 'DIR', '/bi/exec-alerts');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Executive alerts');
  await expect(page.getByTestId('ct-alert-scope')).toContainText('2 alert(s) · Status: Active · Severity: All');
  // a filter keeps the worklist's address
  await page.getByTestId('ct-a-status').selectOption('RESOLVED');
  await expect(page).toHaveURL(/\/bi\/exec-alerts\?status=RESOLVED/); await expect(page.getByTestId('empty-state')).toContainText('No alerts match');
  await page.getByTestId('ct-a-clear-empty').click(); await expect(page.getByTestId('ct-alert-row')).toHaveCount(2);
  // resolve with no note: said in a summary that takes the focus and at the note
  const eacRow = page.locator('[data-testid="ct-alert-row"][data-rule="EAC_GROWTH"]');
  await eacRow.getByTestId('ct-resolve').click(); await page.getByTestId('ct-confirm').click();
  const errors = page.getByTestId('ct-resolve-errors'); await expect(errors).toBeFocused(); await expect(errors).toContainText('Say how the alert was resolved');
  await expect(page.getByTestId('ct-note')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('ct-note').fill('Client approved variation VO-12 covering the growth'); await page.getByTestId('ct-confirm').click();
  await expect(page.getByTestId('ct-acted')).toContainText('was resolved'); await expect(eacRow).toHaveCount(0);
  // someone else acknowledges the SPI alert meanwhile: the stale Acknowledge is refused with Reload
  const list = await data(await call(request, w, 'DIR', 'get', '/bi/exec-alerts?status=OPEN'));
  const spi = list.rows.find((a) => a.ruleCode === 'SPI_LOW');
  await data(await call(request, w, 'CFO', 'post', `/bi/exec-alerts/${spi.id}/act`, { action: 'acknowledge', version: spi.version }));
  await page.locator('[data-testid="ct-alert-row"][data-rule="SPI_LOW"]').getByTestId('ct-ack').click();
  await expect(page.getByTestId('ct-act-errors')).toContainText('changed by someone else'); await page.getByTestId('ct-act-reload').click();
  await expect(page.locator('[data-testid="ct-alert-row"][data-rule="SPI_LOW"]')).toHaveAttribute('data-status', 'ACKNOWLEDGED');
  await noOverflow(page);
  // the settings: a change sent empty is checked; a valid one waits for another approver
  await page.goto('/bi/control-tower?tab=settings');
  await page.locator('[data-testid="ct-settings"] tr[data-code="COLLECTIONS_OVERDUE"]').getByRole('button', { name: /Propose a change/ }).click();
  await page.getByTestId('ct-s-threshold').fill(''); await page.getByTestId('ct-s-submit').click();
  const sErr = page.getByTestId('ct-settings-errors'); await expect(sErr).toBeFocused(); await expect(sErr).toContainText('Enter the threshold'); await expect(sErr).toContainText('Give the reason');
  await page.getByTestId('ct-s-threshold').fill('75'); await page.getByTestId('ct-s-reason').fill('Board asked for earlier collection warnings'); await page.getByTestId('ct-s-submit').click();
  await expect(page.getByTestId('ct-settings-sent')).toBeVisible(); await expect(page.getByTestId('ct-settings-pending')).toContainText('Collections overdue');
  await context.close();
  // the project director manages alerts but does not configure: told so; the project manager, the client and the administrator are refused
  { const r = await as(browser, info, w, 'PD', '/bi/control-tower?tab=settings'); await expect(r.page.getByTestId('ct-settings-readonly')).toBeVisible(); await r.context.close(); }
  expect((await call(request, w, 'PD', 'post', '/bi/exec-alert-settings/requests', { ruleCode: 'COLLECTIONS_OVERDUE', enabled: true, threshold: 60, periods: 1, severity: 'WARNING', reason: 'Not allowed here' })).status()).toBe(403);
  for (const role of ['PM', 'X-CLI', 'SYSADM']) await denied(browser, info, w, role, '/bi/exec-alerts');
});

test('P718 scenarios: save checked, saved and stated; a stale edit reloaded; missing record; action checked; comparison reconciles and exports; refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 's', { scenarios: true });
  const { page, context } = await as(browser, info, w, 'CFO', '/bi/scenarios');
  // untouched: opening the builder and moving between its steps saves nothing
  const count = async () => (await data(await call(request, w, 'CFO', 'get', '/bi/scenarios'))).total;
  const before = await count();
  await page.getByTestId('scn-next-1').click(); await page.getByTestId('scn-steps').getByRole('button').first().click();
  expect(await count()).toBe(before);
  // nothing typed: name and project in the summary that takes the focus
  await page.getByTestId('scn-save').click();
  const errors = page.getByTestId('scn-errors'); await expect(errors).toBeFocused();
  await expect(errors).toContainText('Enter a name of 3 to 120 characters'); await expect(errors).toContainText('Choose the project');
  await expect(page.getByTestId('scn-name')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('scn-name').fill('Concrete squeeze'); await page.getByTestId('scn-project').selectOption(String(w.ring));
  // a driver out of range is sent back to its step
  await page.getByTestId('scn-next-1').click(); await page.getByTestId('scn-driver').locator('input').nth(1).fill('500'); await page.getByTestId('scn-save').click();
  await expect(errors).toContainText('Driver 1'); await expect(page.getByTestId('scn-driver').locator('input').nth(1)).toHaveValue('500');
  expect(await count()).toBe(before);
  await page.getByTestId('scn-driver').locator('input').nth(1).fill('12'); await page.getByTestId('scn-save').click();
  await expect(page.getByTestId('scn-stored')).toContainText('was saved'); await expect(page.getByTestId('scn-record')).toContainText('Concrete squeeze');
  // the action: checked, then made
  await page.getByTestId('scn-convert-submit').click();
  const cErr = page.getByTestId('scn-convert-errors'); await expect(cErr).toBeFocused(); await expect(cErr).toContainText('Enter the user name'); await expect(cErr).toContainText('Say what to do');
  await page.getByTestId('scn-assignee').fill(w.u('PM')); await page.getByTestId('scn-note').fill('Lock the steel rate with the supplier this month'); await page.getByTestId('scn-convert-submit').click();
  await expect(page.getByTestId('scn-done')).toContainText(`A task was created for ${w.u('PM')}`); await expect(page.getByTestId('scn-actions')).toBeVisible();
  // the list: scope and total of the EAC changes listed
  const listed = await data(await call(request, w, 'CFO', 'get', '/bi/scenarios'));
  await expect(page.getByTestId('scn-row')).toHaveCount(listed.rows.length); await expect(page.getByTestId('scn-scope')).toContainText(`${listed.rows.length} scenario(s) you can see`);
  // a scenario that does not exist says so
  await page.goto('/bi/scenarios?tab=saved&id=999999'); await expect(page.getByTestId('empty-state')).toContainText('This scenario does not exist');
  // a stale edit: the CFO edits the wage scenario while it changes elsewhere
  await page.goto(`/bi/scenarios?tab=builder&id=${w.scnWage}`); await expect(page.getByTestId('scn-name')).toHaveValue('Wages up eight');
  const live = await data(await call(request, w, 'CFO', 'get', `/bi/scenarios/${w.scnWage}`));
  await data(await call(request, w, 'CFO', 'patch', `/bi/scenarios/${w.scnWage}`, { name: 'Wages up eight percent', rowVersion: live.rowVersion }));
  await page.getByTestId('scn-save').click(); await expect(errors).toContainText('changed since you opened it'); await expect(page.getByTestId('scn-reload')).toBeVisible();
  // the comparison: the change row is the server's, and the export says what it downloaded
  const cmp = await data(await call(request, w, 'CFO', 'get', `/bi/scenarios/compare?ids=${w.scnSteel},${w.scnWage}`));
  await page.goto(`/bi/scenarios?tab=compare&ids=${w.scnSteel},${w.scnWage}`);
  await expect(page.getByTestId('scn-compare-scope')).toContainText('2 scenarios of');
  expect(cmp.scenarios[0].cost.eacDelta).toBe(40 * 60000 * 0.1);
  await expect(page.getByTestId('scn-compare-change').locator('td').nth(1)).toContainText('2,40,000');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('scn-export').click()]);
  expect(file.suggestedFilename()).toMatch(/^scenario-comparison.*\.xlsx$/); await expect(page.getByTestId('scn-exported')).toContainText('The comparison of 2 scenarios was downloaded');
  await noOverflow(page); await expect((await menu(page)).locator('a[href="/bi/scenarios"]')).toHaveCount(1); await context.close();
  // the project director sees the saved scenarios, not the CFO's draft; the project manager, the client and the administrator are refused
  { const r = await as(browser, info, w, 'PD', '/bi/scenarios?tab=saved'); await expect(r.page.getByTestId('scn-row').filter({ hasText: 'Draft squeeze' })).toHaveCount(0); await expect(r.page.getByTestId('scn-row').filter({ hasText: 'Steel up ten' })).toHaveCount(1); await r.context.close(); }
  expect((await call(request, w, 'PD', 'get', `/bi/scenarios/${w.scnDraft}`)).status()).toBe(404);
  for (const role of ['PM', 'X-CLI', 'SYSADM']) await denied(browser, info, w, role, '/bi/scenarios');
});
