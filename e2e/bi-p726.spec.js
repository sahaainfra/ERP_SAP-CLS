// Part 27 (briefs P726–P728): the report archive, the metric catalogue and the report catalogue.
import { test, expect } from '@playwright/test';
import { H, noOverflow, open } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { bmWorld } from './bm-fixture.js';

// P726–P728 at desktop, tablet and phone on the fixture of e2e/bm-fixture.js (the director's reports of five days and the project manager's of
// yesterday; the monthly capture of the metrics done; HWY with an approved progress period, BLD with none). Each test reads a world of its own,
// since P727 changes it. The archive is the person's own, keeps both dates of a range and adds up; the metric catalogue says its scope, checks a
// certification as the server does in a summary that takes the focus and keeps what was typed, refuses a duplicate with Reload, and says no data
// for a project without a source value; the report catalogue says what the role may open and what its search and filter found, and its export
// says what it downloaded. Roles without the grant are refused from the menu and the link; nothing scrolls sideways (M-01).
const worlds = {};
const worldOf = (request, info, own) => { const k = `${info.project.name}${own}`; worlds[k] ??= bmWorld(request, `m${own}${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[k]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, w.u(role), path);
const call = (request, w, role, method, path, body) => request[method](`/api/v1${path}`, { headers: H(role, w.c, w.u(role)), data: body });
const data = async (res) => { expect(res.status(), await res.text()).toBeLessThan(300); return (await res.json()).data; };
const denied = async (browser, info, w, role, path) => { const { page, context } = await as(browser, info, w, role, path); await expect(page.getByTestId('no-permission'), role).toBeVisible(); const nav = await menu(page); await expect(nav.locator(`a[href="${path.split('?')[0]}"]`)).toHaveCount(0); await context.close(); };
const tall = async (locator) => { const b = await locator.boundingBox(); expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44); };

test('P726 report archive: the person\'s own reports; both dates of a range kept; the total row adds up; a bad or backwards date said; drill to the report; refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'a');
  const all = await data(await call(request, w, 'DIR', 'get', '/bi/morning-reports'));
  const exceptions = all.rows.reduce((a, r) => a + r.exceptions, 0);
  const { page, context } = await as(browser, info, w, 'DIR', '/bi/morning-reports');
  await expect(page.getByRole('heading', { name: 'Report Archive', level: 1 })).toBeVisible();
  await expect(page.getByTestId('mr-a-scope')).toContainText(`${all.total} report(s) of yours · all dates. Report dates in India time; both dates are included.`);
  await expect(page.getByTestId('mr-archive-row')).toHaveCount(all.total);
  await expect(page.getByTestId('mr-archive-total')).toContainText(`Total of ${all.total} report(s)`); await expect(page.getByTestId('mr-archive-total')).toContainText(String(exceptions));
  await expect(page.locator(`a[href="/bi/morning-report?id=${w.pmReport.id}"]`), 'not the project manager\'s report').toHaveCount(0);
  // a range of three days, typed: both dates are kept
  await page.getByTestId('mr-a-from').fill(w.days[3]); await page.getByTestId('mr-a-to').fill(w.days[1]);
  await expect(page.getByTestId('mr-archive-row')).toHaveCount(3);
  await expect(page.getByTestId('mr-archive-total')).toContainText('Total of 3 report(s)');
  await tall(page.getByTestId('mr-a-clear')); await tall(page.getByTestId('mr-archive-row').first().getByRole('link'));
  await noOverflow(page);
  // one day
  await page.goto(`/bi/morning-reports?from=${w.days[2]}&to=${w.days[2]}`);
  await expect(page.getByTestId('mr-archive-row')).toHaveCount(1); await expect(page.getByTestId('mr-archive-row')).toContainText(w.reports[w.days[2]].reportNo);
  // dates with no report: said, with Clear dates
  await page.goto('/bi/morning-reports?from=2020-01-01&to=2020-01-31');
  await expect(page.getByTestId('empty-state')).toContainText('No report of yours in these dates'); await page.getByTestId('mr-a-clear').last().click();
  await expect(page.getByTestId('mr-archive-row')).toHaveCount(all.total);
  // a date not on the calendar, and a range that ends before it starts: said at the field, nothing asked
  await page.goto('/bi/morning-reports?from=2026-02-30');
  await expect(page.getByTestId('mr-a-errors')).toContainText('A date in the address is not a date.'); await expect(page.getByTestId('mr-archive')).toHaveCount(0);
  await page.goto(`/bi/morning-reports?from=${w.today}&to=${w.days[4]}`);
  await expect(page.getByTestId('mr-a-errors')).toContainText('The end date is before the start date.');
  await page.getByTestId('mr-a-clear').last().click(); await expect(page.getByTestId('mr-archive-row')).toHaveCount(all.total);
  // the row opens its report, with the same exceptions
  const first = all.rows[0];
  await page.getByTestId('mr-archive-row').first().getByRole('link', { name: first.reportNo }).click();
  await expect(page.getByTestId('mr-k-exceptions')).toContainText(String(first.exceptions));
  await context.close();
  // the project manager sees their one report; a recipient with none is told so
  const pm = await as(browser, info, w, 'PM', '/bi/morning-reports');
  await expect(pm.page.getByTestId('mr-archive-row')).toHaveCount(1); await expect(pm.page.getByTestId('mr-archive-row')).toContainText(w.pmReport.reportNo); await pm.context.close();
  const cfo = await as(browser, info, w, 'CFO', '/bi/morning-reports');
  await expect(cfo.page.getByTestId('empty-state')).toContainText('No reports yet'); await cfo.context.close();
  for (const role of ['AUD', 'X-CLI', 'SYSADM']) await denied(browser, info, w, role, '/bi/morning-reports');
});

test('P727 metric catalogue: scope and count; a certification checked, refused as a duplicate with Reload, decided by another; no data is not zero; capture; refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'm');
  const cat = await data(await call(request, w, 'PD', 'get', '/bi/metrics'));
  const reader = await as(browser, info, w, 'PD', '/bi/metrics');
  await expect(reader.page.getByTestId('mt-scope')).toContainText('Metrics of the projects in your scope · counted as of');
  await expect(reader.page.getByTestId('mt-count-value')).toContainText(String(cat.metric.value));
  await expect(reader.page.getByTestId('mt-freshness')).toHaveText('Captured this month');
  await expect(reader.page.getByText(`${cat.metric.value} projects · Capture complete`, { exact: true })).toBeVisible();
  // a project metric: HWY's source value; BLD has none (no data, not zero)
  const domain = reader.page.getByRole('region', { name: 'Project metrics', exact: true });
  await domain.getByTestId('mt-metric').selectOption('spi'); await domain.getByTestId('mt-project').selectOption(String(w.hwy));
  await expect(reader.page.getByTestId('mt-live')).toHaveText('0.8750 · Source revision 1'); await expect(reader.page.getByTestId('mt-domain-scope')).toContainText('A dash is no data, not zero.');
  await domain.getByTestId('mt-project').selectOption(String(w.bld));
  await expect(reader.page.getByTestId('mt-nodata')).toContainText('No eligible source data');
  await noOverflow(reader.page);
  await reader.context.close();
  // the project controls manager requests certification: an empty and a short reason are said, what was typed kept, nothing sent
  const { page, context } = await as(browser, info, w, 'PCMGR', '/bi/metrics');
  await page.getByTestId('mt-request-project-count').click();
  const errors = page.getByTestId('mt-request-errors-project-count'); await expect(errors).toBeFocused(); await expect(errors).toContainText('Give a reason of 5 to 500 characters.');
  await page.getByTestId('mt-reason-project-count').fill('ok'); await page.getByTestId('mt-request-project-count').click();
  await expect(errors).toContainText('Give a reason of 5 to 500 characters.'); await expect(page.getByTestId('mt-reason-project-count')).toHaveValue('ok');
  await expect(page.getByTestId('mt-reason-project-count')).toHaveAttribute('aria-invalid', 'true');
  expect((await data(await call(request, w, 'PCMGR', 'get', '/bi/metrics/certifications'))).length).toBe(0);
  await page.getByTestId('mt-reason-project-count').fill('Verified with the project register'); await page.getByTestId('mt-request-project-count').click();
  await expect(page.getByTestId('mt-done-project-count')).toContainText('Certification requested'); await expect(page.getByTestId('mt-waiting-project-count')).toContainText('you raised it');
  await expect(page.getByTestId('mt-approve-project-count')).toHaveCount(0);
  // the SPI form is open when the CFO requests the same certification: a duplicate, refused with Reload, the reason kept; after Reload it waits
  const domainOf = page.getByRole('region', { name: 'Project metrics', exact: true });
  await domainOf.getByTestId('mt-metric').selectOption('spi'); await expect(page.getByTestId('mt-reason-spi')).toBeVisible();
  await data(await call(request, w, 'CFO', 'post', '/bi/metrics/certifications', { code: 'spi', certify: true, reason: 'Verified with the approved progress period' }));
  await page.getByTestId('mt-reason-spi').fill('Checked against the progress period'); await page.getByTestId('mt-request-spi').click();
  await expect(page.getByTestId('mt-request-errors-spi')).toContainText('already awaiting review'); await expect(page.getByTestId('mt-reason-spi')).toHaveValue('Checked against the progress period');
  await page.getByTestId('mt-reload-spi').click(); await expect(page.getByTestId('mt-waiting-spi')).toBeVisible();
  // the CFO's request is decided by the project controls manager: a return needs a comment; approved
  await page.getByTestId('mt-return-spi').click(); await expect(page.getByTestId('mt-decide-errors-spi')).toContainText('A rejection or a return says why');
  await tall(page.getByTestId('mt-approve-spi'));
  await page.getByTestId('mt-approve-spi').click(); await expect(page.getByTestId('mt-done-spi')).toContainText('Approved: Certify');
  await noOverflow(page);
  await context.close();
  // the CFO decides the project count, then the reader exports its history
  const cfo = await as(browser, info, w, 'CFO', '/bi/metrics');
  await cfo.page.getByTestId('mt-approve-project-count').click();
  await expect(cfo.page.getByTestId('mt-done-project-count')).toContainText('Approved:'); await expect(cfo.page.getByTestId('mt-certified')).toHaveText('Certified');
  await cfo.context.close();
  const pd = await as(browser, info, w, 'PD', '/bi/metrics');
  await expect(pd.page.getByTestId('mt-certified')).toHaveText('Certified');
  const [file] = await Promise.all([pd.page.waitForEvent('download'), pd.page.getByTestId('mt-export').click()]);
  expect(file.suggestedFilename()).toMatch(/project_history.*\.csv$/); await expect(pd.page.getByTestId('mt-exported')).toContainText('The project count history was downloaded (CSV): 1 month(s).');
  await pd.context.close();
  // the IT administrator queues the capture: it runs and says so
  const it = await as(browser, info, w, 'ITADM', '/bi/metrics');
  await it.page.getByTestId('mt-capture').click(); await expect(it.page.getByTestId('mt-queued')).toContainText('Capture queued.'); await it.context.close();
  for (const role of ['AUD', 'X-CLI', 'SE']) await denied(browser, info, w, role, '/bi/metrics');
});

test('P728 report catalogue: what the role may open; a search and a filter said, with the way back; the export said; the client\'s catalogue (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'c');
  const list = await data(await call(request, w, 'PD', 'get', '/bi/reports'));
  const status = await call(request, w, 'PD', 'get', '/bi/reports/project-status');
  const projects = (await status.json()).data.meta.total;
  const { page, context } = await as(browser, info, w, 'PD', '/bi/reports');
  await expect(page.getByTestId('rc-scope')).toContainText(`${list.length} report(s) open to your role`);
  await expect(page.getByTestId('rc-report-scope')).toContainText(`${projects} project(s) in your scope · All states · read`);
  await expect(page.getByTestId('bi-results').getByRole('heading')).toHaveCount(projects);
  // a search: what it found; one that finds nothing offers Clear search
  await page.getByTestId('rc-search').fill('Register');
  await expect(page.getByTestId('rc-scope')).toContainText(`of ${list.length} report(s) match “Register”`);
  await page.getByTestId('rc-search').fill('zzz');
  await expect(page.getByTestId('empty-state')).toContainText('No reports found'); await page.getByTestId('rc-clear').last().click();
  await expect(page.getByTestId('rc-search')).toHaveValue(''); await expect(page.getByTestId('rc-module-reports')).toBeVisible();
  // a state with no project: said, with all states
  await page.getByLabel('Lifecycle state').selectOption('CLOSED');
  await expect(page.getByTestId('empty-state')).toContainText('No project in your scope is in the state Closed.');
  await page.getByTestId('rc-all-states').click(); await expect(page.getByTestId('bi-results').getByRole('heading')).toHaveCount(projects);
  // the export: downloaded and said, with the same projects and filter
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('rc-export').click()]);
  expect(file.suggestedFilename()).toMatch(/^bi-project_status-.+\.csv$/);
  await expect(page.getByTestId('rc-exported')).toContainText(`The Project Status export was downloaded (CSV): ${projects} project(s), All states.`);
  await tall(page.getByTestId('rc-export')); await tall(page.getByTestId('rc-module-reports').getByRole('link').first());
  await noOverflow(page);
  await context.close();
  // every role holds the catalogue (no permission in the registry): each is offered what its own grants open
  for (const role of ['X-CLI', 'AUD', 'SYSADM']) {
    const mine = await data(await call(request, w, role, 'get', '/bi/reports'));
    const r = await as(browser, info, w, role, '/bi/reports');
    if (mine.length) await expect(r.page.getByTestId('rc-scope'), role).toContainText(`${mine.length} report(s) open to your role`);
    else await expect(r.page.getByTestId('empty-state'), role).toContainText('No report is open to your role');
    const nav = await menu(r.page); await expect(nav.locator('a[href="/bi/reports"]')).toHaveCount(1);
    await noOverflow(r.page); await r.context.close();
  }
});
