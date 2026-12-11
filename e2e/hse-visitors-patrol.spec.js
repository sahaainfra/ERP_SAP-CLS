import { test, expect } from '@playwright/test';
import { api, company, noOverflow, open, world, worker, db, fill, iso } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

const visitors = '/hse/visitors';
const patrol = '/hse/patrol-scan';
async function setup(request) {
  const tag = 'vp' + Date.now().toString(36).slice(-6);
  const c = await company(request, tag.toUpperCase());
  const s = world(c, tag, [['gd', 'GUARD'], ['he', 'HSEE'], ['ss', 'SECSUP'], ['cs', 'CSUP']]);
  const visit = await api(request, c, 'GUARD', s.u('gd'), 'post', visitors, {
    projectId: s.A, siteId: s.site, name: 'Sample Visitor', hostUser: s.u('he'), purpose: 'Site review',
  });
  const post = await api(request, c, 'SECMGR', s.u('mgr'), 'post', '/hse/security-posts', {
    projectId: s.A, siteId: s.site, code: 'GATE', name: 'Main gate', requiredGuards: 1,
  });
  const cp = await api(request, c, 'SECSUP', s.u('ss'), 'post', '/hse/checkpoints', {
    siteId: s.site, postId: post.id, code: 'NORTH', name: 'North fence', intervalMin: 60,
  });
  return { c, s, visit, cp, guard: worker(c, 'Sample Guard', tag) };
}
async function capture(page, info, task) {
  await noOverflow(page);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: evidence('docs/erp/screenshots/' + task) + '/' + info.project.name + '.png', fullPage: true });
}
test('Visitor register and patrol scan in their role shells', async ({ request, browser }, info) => {
  const { c, s, visit, cp, guard } = await setup(request);
  const host = await open(browser, info, c, 'HSEE', s.u('he'), visitors);
  await expect(host.page.getByRole('link', { name: visit.docNo }).first()).toBeVisible();
  await capture(host.page, info, 'p572');
  await expect((await menu(host.page)).locator('a[href="' + visitors + '"]')).toHaveCount(1);
  await host.context.close();
  const { page, context } = await open(browser, info, c, 'GUARD', s.u('gd'), patrol);
  await page.getByTestId('hse-pat-badge').fill(guard.badge);
  await page.getByTestId('hse-pat-token').fill(cp.token);
  await capture(page, info, 'p573');
  await expect((await menu(page)).locator('a[href="' + patrol + '"]')).toHaveCount(1);
  await context.close();
});

test('P572 visitor filters, host decision, badge and authorized downloads', async ({ browser, request }, info) => {
  test.setTimeout(100000);
  const { c, s, visit } = await setup(request);
  const { page, context } = await open(browser, info, c, 'HSEE', s.u('he'), visitors);
  const list = page.getByTestId('list-hse.visitors');
  await expect(page.getByTestId('hse-vis-new')).toHaveCount(0);
  await expect(list.getByTestId('export-menu')).toHaveCount(0);
  const search = list.getByRole('searchbox');
  await search.fill('No such visitor');
  await expect(list.getByTestId('list-count')).toHaveText('(0)');
  await search.fill('Sample Visitor');
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  if (info.project.name === 'mobile') {
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
  }
  await list.getByRole('link', { name: new RegExp(visit.docNo) }).first().click();
  const approve = page.getByTestId('hse-vis-approve');
  await page.route('**/api/v1/hse/visitors/*/approve', async route => {
    expect((await route.fetch()).ok()).toBeTruthy();
    await route.abort();
  }, { times: 1 });
  await approve.click();
  await expect(page.getByTestId('hse-vis-error')).toBeVisible();
  await approve.click();
  await expect(page.getByTestId('hse-visitor-object')).toHaveAttribute('data-state', 'APPROVED');
  const badge = page.getByTestId('hse-vis-badge-card').getByRole('img');
  await expect.poll(() => badge.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await page.goBack();
  await expect(search).toHaveValue('Sample Visitor');
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  await context.close();
  const supervisor = await open(browser, info, c, 'SECSUP', s.u('ss'), visitors);
  const register = supervisor.page.getByTestId('list-hse.visitors');
  const exports = register.getByTestId('export-menu');
  await exports.locator('summary').click();
  for (const format of ['CSV', 'XLSX', 'PDF']) {
    const [download] = await Promise.all([
      supervisor.page.waitForEvent('download'), exports.getByRole('button', { name: format, exact: true }).click(),
    ]);
    expect(await download.failure()).toBeNull();
    expect(download.suggestedFilename().toLowerCase()).toMatch(new RegExp('\\.' + format.toLowerCase() + '$'));
  }
  await supervisor.context.close();
});

test('P573 a lost scan response keeps the badge, checkpoint and original coordinates', async ({ browser, request }, info) => {
  const { c, s, guard, cp } = await setup(request);
  const { page, context } = await open(browser, info, c, 'GUARD', s.u('gd'), patrol);
  const badge = page.getByTestId('hse-pat-badge');
  const token = page.getByTestId('hse-pat-token');
  const save = page.getByTestId('hse-pat-go');
  const rows = page.getByTestId('hse-pat-done-row');
  await expect(rows).toHaveCount(0);
  await expect(save).toBeDisabled();
  await badge.fill(guard.badge);
  await token.fill('    ');
  await expect(save).toBeDisabled();
  await token.fill('CP:invalid');
  await save.click();
  await expect(page.getByTestId('hse-pat-error')).toBeVisible();
  await expect(token).toHaveValue('CP:invalid');
  await token.fill(cp.token);
  await page.evaluate(() => {
    let calls = 0;
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
      getCurrentPosition: success => success({ coords: { latitude: 19 + ++calls / 100, longitude: 72 } }),
    } });
  });
  const url = '**/api/v1/hse/patrol/scan';
  let original;
  await page.route(url, async route => {
    original = route.request().postDataJSON();
    expect((await route.fetch()).status()).toBe(201);
    await route.abort();
  }, { times: 1 });
  expect((await save.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await save.click();
  await expect(page.getByTestId('hse-pat-error')).toBeVisible();
  await expect(token).toHaveValue(cp.token);
  const replay = page.waitForRequest(req => req.url().endsWith('/patrol/scan'));
  await token.press('Enter');
  expect((await replay).postDataJSON()).toEqual(original);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(cp.name);
  await expect(badge).toHaveValue(guard.badge);
  await expect(token).toHaveValue('');
  await expect(token).toBeFocused();
  const d = db();
  try { expect(d.prepare('SELECT COUNT(*) AS n FROM scy_patrol_scans WHERE checkpoint_id=?').get(cp.id).n).toBe(1); }
  finally { d.close(); }
  await noOverflow(page);
  await context.close();
});

test('P572 and P573 enforce direct links, menu permissions and flag', async ({ browser, request }, info) => {
  const { c, s } = await setup(request);
  const host = await open(browser, info, c, 'CSUP', s.u('cs'), visitors);
  await expect(host.page.getByTestId('hse-visitors')).toBeVisible();
  await host.page.goto(patrol);
  await expect(host.page.getByTestId('no-permission')).toContainText('hse.patrol.scan');
  await expect((await menu(host.page)).locator('a[href="' + patrol + '"]')).toHaveCount(0);
  await host.context.close();
  const denied = await open(browser, info, c, 'SUBCO', s.u('sub'), visitors);
  await expect(denied.page.getByTestId('no-permission')).toContainText('hse.visitor.view');
  await expect((await menu(denied.page)).locator('a[href="' + visitors + '"]')).toHaveCount(0);
  await denied.context.close();
  await api(request, c, 'SYSADM', s.u('admin'), 'patch', '/core/feature-flags/ff.hse.p1906', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Security route availability check',
  });
  const guard = await open(browser, info, c, 'GUARD', s.u('gd'), patrol);
  for (const path of [patrol, visitors]) {
    await guard.page.goto(path);
    await expect(guard.page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(guard.page)).locator('a[href="' + path + '"]')).toHaveCount(0);
  }
  await guard.context.close();
});

test('P572 restores the sorted second page and exports its selected visit', async ({ browser, request }, info) => {
  const { c, s } = await setup(request);
  const d = db();
  try {
    for (let n = 1; n <= 26; n++) {
      const code = 'PAGE-' + String(n).padStart(2, '0');
      fill(d, 'scy_visitors', { company_id: c, org_project_id: s.A, org_site_id: s.site, doc_no: code,
        visitor_name: 'Delivery ' + n, host_user: s.u('he'), purpose: 'Delivery', expected_on: iso(0),
        visit_status: 'AWAITING_HOST', created_by: s.u('gd'), badge_token: 'VIS:' + c + code });
    }
  } finally { d.close(); }
  const query = '?q=Delivery&filter[state]=AWAITING_HOST&sort=docNo&page=2';
  const records = await api(request, c, 'SECSUP', s.u('ss'), 'get', visitors + query);
  expect(records.map(row => row.docNo)).toEqual(['PAGE-26']);
  const { page, context } = await open(browser, info, c, 'SECSUP', s.u('ss'), visitors + query);
  const list = page.getByTestId('list-hse.visitors');
  await expect(list.getByTestId('list-count')).toHaveText('(26)');
  const link = list.getByRole('link', { name: /PAGE-26/ }).first();
  await link.click();
  await expect(page.getByTestId('hse-visitor-object')).toBeVisible();
  await page.goBack();
  await expect(link).toBeVisible();
  await expect(list.locator('.pager').getByRole('button', { name: 'Next' })).toBeDisabled();
  await list.getByRole('checkbox', { name: 'Select PAGE-26', exact: true }).check();
  const [file] = await Promise.all([page.waitForEvent('download'), list.getByTestId('export-selected-csv').click()]);
  const { readFile } = await import('node:fs/promises');
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv).toContain('Visit,Visitor,Organisation,Host,Expected,In,Out,State');
  expect(csv).toContain('PAGE-26');
  expect(csv).not.toContain('PAGE-25');
  if (info.project.name === 'desktop') {
    await list.getByTestId('views-menu').locator('summary').click();
    await list.getByLabel('View name').fill('Gate deliveries');
    await list.getByRole('button', { name: 'Save view' }).click();
    await expect(list.getByTestId('list-notice')).toContainText('Gate deliveries');
  }
  await context.close();
});
