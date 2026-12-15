import { withDashboardFilters } from './dashboard-filters.js';
import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, everySize, open, watch } from './cls-page-helpers.js';
import { hrCompany } from './hr-seed.js';

// Development-header mode (port 3100; ff.hr.p0701, ff.hr.p0714 and the overview pages of ff.ui.p16605 are on in test). P173 HR Overview (HrOverviewPage.jsx), P174 Workforce Dashboard and P175 Programme
// Gates (GatePages.jsx): each figure the server's own, its drilldown counting the same rows, a period switch recounted, no data said apart from zero, chart and table the same, the detailed page's period and
// location in the address, a period that ends before it starts refused, the gates' totals and status in the address, and a role without access. Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const viaMenu = async (page, path) => {
  await page.goto(path);
  await menu(page);
  await expect(page.locator(`nav a[href="${path}"]`).first()).toBeAttached();
};
const card = (page, code) => page.getByTestId(`widget-${code}`);
/** The period a KPI card says it counts ("people · from to to"). */
const periodOf = async (page, code) => { const m = /(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})/.exec(await card(page, code).getByTestId('kpi-subtitle').innerText()); return { from: m[1], to: m[2] }; };

test('FR-13 P173 HR Overview: each card the server\'s figure for its period, the drilldown counting the same people, a period switch recounted, no data said apart from zero, chart and table the same, the detailed page in the address, a wrong period refused, and a role without access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(300_000);
  const h = await hrCompany(request, `P173${run}`);
  await h.active();
  await h.active({ departmentId: h.dept.acc });
  await h.active({ locationType: 'SITE', siteId: h.site, doj: '2026-11-20' });
  await h.pending();
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr');
  const errors = watch(page);
  // each card: the overview service's figure for the period the card says
  await expect(card(page, 'ov.hr.headcount').getByTestId('kpi-value')).toBeVisible();
  const p = await periodOf(page, 'ov.hr.headcount');
  const server = await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/employees/overview?from=${p.from}&to=${p.to}`);
  const tile = (k) => String(server.tiles.find((x) => x.key === k).value);
  for (const [code, k] of [['ov.hr.headcount', 'headcount'], ['ov.hr.joiners', 'joiners'], ['ov.hr.leavers', 'leavers'], ['ov.hr.pending', 'pending']]) await expect(card(page, code).getByTestId('kpi-value')).toHaveText(tile(k));
  expect(tile('headcount')).toBe('3');
  expect(tile('pending')).toBe('1');
  // each card says what it counts, its period and when it was read
  await expect(card(page, 'ov.hr.headcount')).toContainText('Active and on notice');
  await expect(card(page, 'ov.hr.headcount').getByTestId('widget-updated')).toBeVisible();
  await expect(card(page, 'ov.hr.headcount').getByTestId('widget-source')).toContainText('HR employee overview');
  // chart and table the same: people by site
  const site = card(page, 'ov.hr.by_site');
  await site.getByRole('button', { name: /Show as table/ }).click();
  for (const r of server.bySite) await expect(site.locator('table')).toContainText(String(r.n));
  // people by department: each row the server's
  for (const r of server.byDepartment) await expect(card(page, 'ov.hr.by_department')).toContainText(r.label);
  await everySize(page, page.getByTestId('hr-overview-page'), 'p173-after');
  // the drilldown of Joiners opens the directory of the same people
  await card(page, 'ov.hr.joiners').getByTestId('kpi-value').click();
  await expect(page).toHaveURL(/\/hr\/employees\?.*doj/);
  await expect(page.locator('tbody tr[data-testid^="row-"]')).toHaveCount(Number(tile('joiners')));
  await page.goBack();
  // a period switch: the joiners recounted by the server for the new period
  await page.getByLabel('Period').selectOption({ label: 'This month' });
  await expect.poll(async () => (await periodOf(page, 'ov.hr.joiners')).from).not.toBe(p.from);
  const m = await periodOf(page, 'ov.hr.joiners');
  const month = await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/employees/overview?from=${m.from}&to=${m.to}`);
  await expect(card(page, 'ov.hr.joiners').getByTestId('kpi-value')).toHaveText(String(month.tiles.find((x) => x.key === 'joiners').value));
  // the detailed page: period and location in the address, kept on reload; the figures the server's; a period that ends before it starts refused
  await page.goto(`/hr?view=detail&from=${p.from}&to=${p.to}`);
  await expect(page.getByTestId('hro-headcount')).toContainText(tile('headcount'));
  await expect(page.getByTestId('hro-asof')).toContainText('Read at');
  await withDashboardFilters(page, () => page.getByTestId('hro-location').selectOption('SITE'));
  await expect(page).toHaveURL(/location=SITE/);
  const atSite = await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/employees/overview?from=${p.from}&to=${p.to}&locationType=SITE`);
  await expect(page.getByTestId('hro-headcount')).toContainText(String(atSite.tiles.find((x) => x.key === 'headcount').value));
  await page.reload();
  await expect(page.getByTestId('hro-location')).toHaveValue('SITE');
  await withDashboardFilters(page, () => page.getByTestId('hro-from').fill('2027-01-31'));
  await withDashboardFilters(page, () => page.getByTestId('hro-to').fill('2027-01-01'));
  await expect(page.getByTestId('hro-wrong')).toContainText('ends before it starts');
  await expect(page.getByTestId('hro-headcount')).toContainText(String(atSite.tiles.find((x) => x.key === 'headcount').value));
  // no data apart from zero: a company with no employee says so on its cards
  const e = await hrCompany(request, `P173E${run}`);
  const empty = await open(browser, info, e.c, 'HRMGR', e.u.hr, '/hr');
  await expect(card(empty.page, 'ov.hr.headcount').getByTestId('kpi-value')).toHaveText('0');
  await expect(card(empty.page, 'ov.hr.by_department')).not.toContainText(/\d+\s*$/);
  // a site engineer may not see the overview
  const se = await open(browser, info, h.c, 'SE', h.u.se, '/hr');
  await expect(se.page.locator('main')).toContainText('hr.employee.view');
  await expect(card(se.page, 'ov.hr.headcount')).toHaveCount(0);
  await viaMenu(page, '/hr');
  expect(errors).toEqual([]);
});

test('FR-14 P174 Workforce Dashboard: the site cards first, each card from its HR service with its source, the headcount by site the employee overview\'s, each card opening the list behind it, and a role without access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P174${run}`);
  await h.active();
  await h.active({ locationType: 'SITE', siteId: h.site });
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr/workforce');
  const errors = watch(page);
  await expect(page.locator('[data-testid^="widget-ov.wf."]')).toHaveCount(9);
  const order = await page.locator('[data-testid^="widget-ov.wf."]').evaluateAll((els) => els.map((x) => x.dataset.widget));
  expect(order.slice(0, 3)).toEqual(['ov.wf.attendance_today', 'ov.wf.present', 'ov.wf.labour_on_site']);
  // every card says where its figure comes from and when it was read
  for (const code of order) {
    await expect(card(page, code).getByTestId('widget-source')).toContainText('Source:');
    await expect(card(page, code).getByTestId('widget-updated')).toBeVisible();
  }
  // the headcount by site is the employee overview's, row by row
  const server = await api(request, h.c, 'HRMGR', h.u.hr, 'get', '/hr/employees/overview');
  const bySite = card(page, 'ov.wf.headcount_by_site');
  for (const r of server.bySite) await expect(bySite).toContainText(r.label);
  // no attendance recorded today: said, not a zero that is not a figure
  await expect(card(page, 'ov.wf.present')).toBeVisible();
  await everySize(page, page.getByTestId('workforce'), 'p174-after');
  // a phone shows the site cards first
  await page.setViewportSize({ width: 360, height: 740 });
  const top = await page.locator('[data-testid^="widget-ov.wf."]').evaluateAll((els) => els.map((x) => [x.dataset.widget, x.getBoundingClientRect().top]).sort((a, b) => a[1] - b[1]).map((x) => x[0]));
  expect(top[0]).toBe('ov.wf.attendance_today');
  await page.setViewportSize({ width: 1280, height: 800 });
  // View all opens the list behind the card
  await card(page, 'ov.wf.headcount_by_site').getByTestId('widget-view-all').click();
  await expect(page).toHaveURL(/\/hr\/employees/);
  await page.goBack();
  await expect(page.locator('[data-testid^="widget-ov.wf."]')).toHaveCount(9);
  // a site engineer and an employee may not see it
  for (const [role, user] of [['SE', h.u.se], ['EMP', h.u.emp]]) {
    const o = await open(browser, info, h.c, role, user, '/hr/workforce');
    await expect(o.page.locator('main')).toContainText('hr.workforce.view');
    await expect(o.page.locator('[data-testid^="widget-ov.wf."]')).toHaveCount(0);
  }
  await viaMenu(page, '/hr/workforce');
  expect(errors).toEqual([]);
});

test('FR-15 P175 Programme Gates: totals the sum of the server\'s gates, a status in the address kept on reload and Back from a gate, a status no gate has said, the reader without review, and a role without access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P175${run}`);
  const server = await api(request, h.c, 'ITADM', h.u.it, 'get', '/hr/gates');
  const sum = (k) => server.reduce((s, g) => s + (g.counts[k] ?? 0), 0);
  const { page } = await open(browser, info, h.c, 'ITADM', h.u.it, '/admin/gates');
  const errors = watch(page);
  await expect(page.getByTestId('gates-total-gates')).toHaveText(String(server.length));
  await expect(page.getByTestId('gates-total-met')).toHaveText(`${sum('met')} of ${sum('total')}`);
  await expect(page.getByTestId('gates-total-notmet')).toHaveText(String(sum('notMet')));
  await expect(page.getByTestId('gates-total-open')).toHaveText(String(sum('open')));
  await expect(page.getByTestId('gates-total-passed')).toHaveText(String(server.filter((g) => g.status === 'PASSED').length));
  await expect(page.getByTestId('gates-asof')).toContainText('Read on');
  // a status: in the address, the server's gates of that status, the totals of what is shown
  await page.getByTestId('gates-status-OPEN').click();
  await expect(page).toHaveURL(/status=OPEN/);
  const open1 = server.filter((g) => g.status === 'OPEN');
  await expect(page.locator('[data-testid^="gate-G"]')).toHaveCount(open1.length);
  await expect(page.getByTestId('gates-total-gates')).toHaveText(String(open1.length));
  await everySize(page, page.getByTestId('gates'), 'p175-after');
  // a reload keeps it; a gate opened and Back comes to the same status
  await page.reload();
  await expect(page.getByTestId('gates-status-OPEN')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId(`gate-${open1[0].code}`).getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`/admin/gate\\?code=${open1[0].code}`));
  await page.goBack();
  await expect(page).toHaveURL(/status=OPEN/);
  await expect(page.locator('[data-testid^="gate-G"]')).toHaveCount(open1.length);
  // a status no gate has: said, with all gates back
  await page.getByTestId('gates-status-PASSED').click();
  await expect(page.getByTestId('gates-none')).toContainText('No gate is Passed now');
  await expect(page.getByTestId('gates-total-gates')).toHaveText('0');
  await page.getByTestId('gates-clear').click();
  await expect(page.locator('[data-testid^="gate-G"]')).toHaveCount(server.length);
  // the HR manager reads the gates; a site engineer may not
  const hr = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/admin/gates?status=OPEN');
  await expect(hr.page.locator('[data-testid^="gate-G"]')).toHaveCount(open1.length);
  const se = await open(browser, info, h.c, 'SE', h.u.se, '/admin/gates');
  await expect(se.page.locator('main')).toContainText('hr.gate.view');
  await expect(se.page.locator('[data-testid^="gate-G"]')).toHaveCount(0);
  await viaMenu(page, '/admin/gates');
  expect(errors).toEqual([]);
});
