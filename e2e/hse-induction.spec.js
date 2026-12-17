import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { api, company, hseViewport, noOverflow, open, worker, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

for (const tablet of [false, true]) {
  test('P546 induction register' + (tablet ? ' on tablet' : ''), async ({ browser, request, playwright, baseURL }, info) => {
    test.skip(tablet && info.project.name === 'mobile');
    const { device, companySuffix } = hseViewport(info, tablet);
    const c = await company(request, 'I546' + companySuffix);
    const s = world(c, device, [['he', 'HSEE'], ['cs', 'CSUP'], ['ho', 'HSEO']]);
    const path = '/hse/induction';
    const w = worker(c, 'Fixture Learner', 'W546');
    const content = await api(request, c, 'HSEO', s.u('ho'), 'post', '/hse/induction-content', {
      code: 'I546', title: 'Walkway induction', projectId: s.A, body: 'Follow the marked path.',
      quiz: [{ q: 'Which path?', options: ['Marked', 'Closed'], correct: 0 }], passPct: 100, validityDays: 30,
    });
    const record = await api(request, c, 'HSEE', s.u('he'), 'post', '/hse/inductions/scan', {
      siteId: s.site, contentId: content.id, badge: w.badge, answers: [0],
    });
    const { page, context } = await open(browser, info, c, 'HSEE', s.u('he'), path);
    if (tablet) await page.setViewportSize({ width: 768, height: 1024 });
    const list = page.getByTestId('list-hse.inductions');
    const row = list.locator('a[href="/hse/induction?id=' + record.id + '"]').first();
    await expect(row).toBeVisible();
    await page.screenshot({ path: evidence('docs/erp/screenshots/p546/' + device + '.png'), fullPage: true });
    await noOverflow(page);
    expect((await page.getByTestId('hse-ind-check-go').boundingBox()).height).toBeGreaterThanOrEqual(44);
    await expect(list).toContainText('Fixture Learner');
    await expect(list.getByTestId('export-menu')).toHaveCount(0);
    if (device === 'mobile') {
      await list.getByTestId('filter-sheet-open').click();
      await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
    }
    const search = list.getByRole('searchbox');
    await search.fill('absent');
    await expect(list.getByTestId('list-count')).toHaveText('(0)');
    await search.fill('Learner');
    await row.click();
    await expect(page.getByTestId('hse-induction-object')).toHaveAttribute('data-status', 'APPROVED');
    await page.goBack();
    await expect(search).toHaveValue('Learner');
    await expect((await menu(page)).locator('a[href="/hse/induction"]')).toHaveCount(1);
    if (device === 'desktop') {
      await page.goto(path);
      await list.getByTestId('views-menu').locator('summary').click();
      await list.getByLabel('View name').fill('Induction review');
      await list.getByRole('button', { name: 'Save view' }).click();
      await expect(list.getByTestId('list-notice')).toContainText('Induction review');
      const options = '**/api/v1/hse/inductions/options*';
      await page.route(options, route => route.abort('internetdisconnected'));
      await page.reload();
      const failure = page.getByTestId('error-state');
      await expect(failure).toBeVisible();
      await page.unroute(options);
      await failure.getByRole('button').click();
      await expect(page.getByTestId('hse-ind-site')).toBeVisible();
      await page.getByTestId('hse-ind-site').selectOption(String(s.site));
      await page.getByTestId('hse-ind-content').selectOption(String(content.id));
      await page.getByTestId('hse-ind-q0-o1').check();
      await page.getByTestId('hse-ind-mode-search').click();
      worker(c, 'Second Trainee', 'W547');
      await page.getByTestId('hse-ind-search').fill('Second');
      await page.getByTestId('hse-ind-people').getByRole('button').click();
      await page.getByTestId('hse-ind-search').fill('Nobody');
      await expect(page.getByTestId('hse-ind-submit')).toBeDisabled();
      await page.getByTestId('hse-ind-search').fill('Second');
      await page.getByTestId('hse-ind-people').getByRole('button').click();
      await page.getByTestId('hse-ind-submit').click();
      await expect(page.getByTestId('hse-ind-result')).toContainText('Second Trainee');
      await expect(list.getByTestId('list-count')).toHaveText('(2)');
    }
    const supervisor = await open(browser, info, c, 'CSUP', s.u('cs'), path);
    await expect(supervisor.page.getByTestId('list-count')).toHaveText(device === 'desktop' ? '(2)' : '(1)');
    await expect(supervisor.page.getByTestId('hse-induct')).toHaveCount(0);
    await supervisor.page.getByTestId('hse-ind-check-badge').fill(w.badge);
    await supervisor.page.getByTestId('hse-ind-check-go').click();
    await expect(supervisor.page.getByTestId('hse-ind-check-result')).toHaveAttribute('data-valid', 'true');
    await supervisor.page.getByTestId('hse-ind-check-badge').fill('different');
    await expect(supervisor.page.getByTestId('hse-ind-check-result')).toHaveCount(0);
    await supervisor.context.close();
    const officer = await open(browser, info, c, 'HSEO', s.u('ho'), path);
    const reg = officer.page.getByTestId('list-hse.inductions');
    await reg.getByRole('searchbox').fill('Fixture Learner');
    await expect(reg.getByTestId('list-count')).toHaveText('(1)');
    await reg.getByTestId('export-menu').locator('summary').click();
    for (const format of device === 'desktop' ? ['CSV', 'XLSX', 'PDF'] : ['CSV']) {
      const [file] = await Promise.all([officer.page.waitForEvent('download'), reg.getByRole('button', { name: format, exact: true }).click()]);
      const bytes = await readFile(await file.path());
      if (format === 'CSV') expect(bytes.toString()).toContain('Fixture Learner');
      else expect(bytes.subarray(0, 2).toString()).toBe(format === 'PDF' ? '%P' : 'PK');
    }
    if (device === 'desktop') {
      await reg.getByTestId('export-menu').locator('summary').click();
      await reg.getByRole('checkbox', { name: 'Select ' + record.docNo, exact: true }).check();
      const [selected] = await Promise.all([officer.page.waitForEvent('download'), reg.getByTestId('export-selected-csv').click()]);
      const csv = await readFile(await selected.path(), 'utf8');
      expect(csv).toContain(record.docNo);
      expect(csv).not.toContain('Second Trainee');
    }
    await officer.context.close();
    const denied = await open(browser, info, c, 'GUARD', device + '-guard', path);
    await expect(denied.page.getByTestId('no-permission')).toContainText('hse.induction.view');
    await expect((await menu(denied.page)).locator('a[href="/hse/induction"]')).toHaveCount(0);
    await denied.context.close();
    // The setup connection has been idle throughout the learner, officer and guard flows.
    // Give the administrator a fresh connection and send the change exactly once.
    const admin = await playwright.request.newContext({ baseURL });
    try {
      await api(admin, c, 'SYSADM', device + '-admin', 'patch', '/core/feature-flags/ff.hse.p1901', {
        scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify induction availability',
      });
    } finally { await admin.dispose(); }
    await page.goto(path);
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await context.close();
  });
}

test('P546 returns to the sorted second page of failed attempts', async ({ browser, request }, info) => {
  const c = await company(request, 'IPG' + info.project.name[0].toUpperCase());
  const s = world(c, 'pager', [['he', 'HSEE'], ['ho', 'HSEO']]);
  const content = await api(request, c, 'HSEO', s.u('ho'), 'post', '/hse/induction-content', {
    code: 'PAGER', projectId: s.A, title: 'Walkway induction', body: 'Follow the marked path.',
    quiz: [{ q: 'Which path?', options: ['Marked', 'Closed'], correct: 0 }], passPct: 100, validityDays: 30,
  });
  const w = worker(c, 'Fixture Trainee', 'WPAG');
  for (let i = 0; i < 27; i++) {
    await api(request, c, 'HSEE', s.u('he'), 'post', '/hse/inductions/scan', {
      siteId: s.site, contentId: content.id, badge: w.badge, answers: [i === 26 ? 0 : 1],
    });
  }
  const query = '?filter[status]=REJECTED&sort=docNo&page=2';
  const rows = await api(request, c, 'HSEE', s.u('he'), 'get', '/hse/inductions' + query);
  expect(rows).toHaveLength(1);
  const { page, context } = await open(browser, info, c, 'HSEE', s.u('he'), '/hse/induction' + query);
  const list = page.getByTestId('list-hse.inductions');
  await expect(list.getByTestId('list-count')).toHaveText('(26)');
  const row = list.locator('a[href="/hse/induction?id=' + rows[0].id + '"]').first();
  await row.click();
  await expect(page.getByTestId('hse-induction-object')).toHaveAttribute('data-status', 'REJECTED');
  await page.goBack();
  await expect(row).toBeVisible();
  const pager = list.locator('.pager');
  await expect(pager.getByRole('button', { name: 'Next' })).toBeDisabled();
  await pager.getByRole('button', { name: 'Previous' }).click();
  await expect(row).toHaveCount(0);
  await context.close();
});
