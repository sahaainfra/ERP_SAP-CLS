import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { api, company, hseViewport, noOverflow, open, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

for (const tablet of [false, true]) {
  test('P545 JSA list and record' + (tablet ? ' on tablet' : ''), async ({ browser, request }, info) => {
    test.skip(tablet && info.project.name === 'mobile');
    const { device, companySuffix } = hseViewport(info, tablet);
    const c = await company(request, 'J545' + companySuffix);
    const s = world(c, device, [['he', 'HSEE'], ['se', 'SE'], ['cs', 'CSUP']]);
    const path = '/hse/jsa';
    const record = await api(request, c, 'SE', s.u('se'), 'post', path, {
      projectId: s.A, siteId: s.site, task: 'Inspect walkway',
      steps: [{ step: 'Walk inspection route', hazard: 'Uneven surface', control: 'Use marked walkway' }],
    });
    const { page, context } = await open(browser, info, c, 'HSEE', s.u('he'), path);
    if (tablet) await page.setViewportSize({ width: 768, height: 1024 });
    const list = page.getByTestId('list-hse.jsa');
    const row = list.locator('a[href="/hse/jsa?id=' + record.id + '"]').first();
    await expect(row).toBeVisible();
    await page.screenshot({ path: evidence('docs/erp/screenshots/p545/' + device + '.png'), fullPage: true });
    await noOverflow(page);
    expect((await page.getByTestId('hse-jsa-new').boundingBox()).height).toBeGreaterThanOrEqual(44);
    await expect(list.getByTestId('export-menu')).toHaveCount(0);
    if (device === 'mobile') {
      await list.getByTestId('filter-sheet-open').click();
      await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
    }
    await expect(list.locator('.pager').getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
    const search = list.getByRole('searchbox');
    await search.fill('missing task');
    await expect(list.getByTestId('list-count')).toHaveText('(0)');
    await search.fill('walkway');
    await expect(list.getByTestId('list-count')).toHaveText('(1)');
    await row.click();
    await page.getByTestId('hse-jsa-release').click();
    await expect(page.getByTestId('hse-jsa-object')).toHaveAttribute('data-status', 'ISSUED');
    await page.getByTestId('hse-jsa-name').fill('Fixture worker');
    await page.getByTestId('hse-jsa-sign-name').click();
    await expect(page.getByTestId('hse-jsa-crew')).toContainText('Fixture worker');
    const print = page.getByRole('button', { name: /print/i });
    await page.route('**/jsa/*/print', route => route.abort());
    await print.click();
    await expect(page.getByRole('alert').filter({ hasText: /download|export/i })).toBeVisible();
    await page.unroute('**/jsa/*/print');
    const [pdf] = await Promise.all([page.waitForEvent('download'), print.click()]);
    expect((await readFile(await pdf.path())).subarray(0, 5).toString()).toBe('%PDF-');
    await page.getByTestId('hse-jsa-complete').click();
    await expect(page.getByTestId('hse-jsa-object')).toHaveAttribute('data-status', 'COMPLETED');
    await page.goBack();
    await expect(search).toHaveValue('walkway');
    await expect(row).toBeVisible();
    await expect((await menu(page)).locator('a[href="/hse/jsa"]')).toHaveCount(1);
    const supervisor = await open(browser, info, c, 'CSUP', s.u('cs'), path);
    await expect(supervisor.page.getByTestId('list-count')).toHaveText('(1)');
    await expect(supervisor.page.getByTestId('hse-jsa-new')).toHaveCount(0);
    await supervisor.page.goto(path + '?new=1');
    await expect(supervisor.page.getByTestId('no-permission')).toContainText('hse.jsa.create');
    await supervisor.context.close();
    const denied = await open(browser, info, c, 'GUARD', device + '-guard', path);
    await expect(denied.page.getByTestId('no-permission')).toContainText('hse.jsa.view');
    await expect((await menu(denied.page)).locator('a[href="/hse/jsa"]')).toHaveCount(0);
    await denied.context.close();
    await api(request, c, 'SYSADM', device + '-admin', 'patch', '/core/feature-flags/ff.hse.p1901', {
      scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify JSA availability',
    });
    await page.goto(path);
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(page)).locator('a[href="/hse/jsa"]')).toHaveCount(0);
    await context.close();
  });
}

test('P545 restores the filtered second page in server sort order', async ({ browser, request }, info) => {
  const c = await company(request, 'JPG' + info.project.name[0].toUpperCase());
  const s = world(c, 'pager', [['he', 'HSEE']]);
  const user = s.u('he');
  const path = '/hse/jsa';
  for (let n = 1; n <= 27; n++) {
    const record = await api(request, c, 'HSEE', user, 'post', path, {
      projectId: s.A, task: 'Inspection ' + String(n).padStart(2, '0'),
      steps: [{ step: 'Inspect', hazard: 'Slip', control: 'Mark walkway' }],
    });
    if (n === 27) await api(request, c, 'HSEE', user, 'post', path + '/' + record.id + '/cancel', { reason: 'Fixture cancellation' });
  }
  const query = '?filter[status]=DRAFT&sort=task&page=2';
  const records = await api(request, c, 'HSEE', user, 'get', path + query);
  expect(records.map(record => record.task)).toEqual(['Inspection 26']);
  const { page, context } = await open(browser, info, c, 'HSEE', user, path + query);
  const list = page.getByTestId('list-hse.jsa');
  await expect(list.getByTestId('list-count')).toHaveText('(26)');
  const last = list.locator('a[href="/hse/jsa?id=' + records[0].id + '"]').first();
  await last.click();
  await expect(page.getByTestId('hse-jsa-object')).toBeVisible();
  await page.goBack();
  await expect(last).toBeVisible();
  const pager = list.locator('.pager');
  await expect(pager.getByRole('button', { name: 'Next' })).toBeDisabled();
  await pager.getByRole('button', { name: 'Previous' }).click();
  await expect(last).toHaveCount(0);
  if (info.project.name === 'desktop') {
    await list.getByTestId('views-menu').locator('summary').click();
    await list.getByLabel('View name').fill('Draft inspections');
    await list.getByRole('button', { name: 'Save view' }).click();
    await expect(list.getByTestId('list-notice')).toContainText('Draft inspections');
  }
  await context.close();
});
