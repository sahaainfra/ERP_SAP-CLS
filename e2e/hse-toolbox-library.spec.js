import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { api, company, db, fill, jpeg, noOverflow, open, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

// Each role has its own browser context. Retire its background polling at the end of the case.
test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

test('Toolbox register and induction library', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const device = info.project.name;
  const c = await company(request, 'T547' + device[0].toUpperCase());
  const s = world(c, device, [['he', 'HSEE'], ['cs', 'CSUP'], ['ho', 'HSEO'], ['pm', 'PM']]);
  const post = (path, data) => api(request, c, 'HSEO', s.u('ho'), 'post', path, data);
  const talk = await post('/hse/toolbox-talks', { projectId: s.A, siteId: s.site, topicText: 'Walkway inspection' });
  await post('/hse/toolbox-topics', { code: 'WALK', title: 'Walkway inspection', frequency: 'DAILY' });
  const reportPath = '/api/v1/hse/toolbox-talks';
  const { page } = await open(browser, info, c, 'CSUP', s.u('cs'), '/hse/toolbox', { reportPath });
  const list = page.getByTestId('list-hse.toolbox_talks');
  const row = list.locator('a[href="/hse/toolbox?id=' + talk.id + '"]').first();
  await expect(row).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p547/' + device + '.png'), fullPage: true });
  const { page: engineer, settle } = await open(browser, info, c, 'HSEE', s.u('he'), '/hse/library', { probe: true });
  await settle();
  const topics = engineer.getByTestId('list-hse.toolbox_topics');
  await expect(topics).toContainText('Walkway inspection');
  await noOverflow(engineer);
  await engineer.screenshot({ path: evidence('docs/erp/screenshots/p548/' + device + '.png'), fullPage: true });
  await expect(engineer.getByTestId('hse-content-form')).toHaveCount(0);
  await expect(engineer.getByTestId('hse-topic-form')).toHaveCount(0);
  await topics.getByRole('searchbox').fill('unmatched');
  await expect(topics.getByTestId('list-count')).toHaveText('(0)');
  await topics.getByRole('searchbox').fill('Walkway');
  await expect(topics.getByTestId('list-count')).toHaveText('(1)');
  await expect((await menu(engineer)).locator('a[href="/hse/library"]')).toHaveCount(1);
  await expect(list.getByTestId('export-menu')).toHaveCount(0);
  const search = list.getByRole('searchbox');
  await search.fill('Walkway');
  await expect(page).toHaveURL(/q=Walkway/);
  await row.click();
  await expect(page.getByTestId('hse-talk-object')).toHaveAttribute('data-status', 'DRAFT');
  await page.goBack();
  await expect(search).toHaveValue('Walkway');
  await expect((await menu(page)).locator('a[href="/hse/toolbox"]')).toHaveCount(1);
  await page.goto('/hse/library');
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/hse/library"]')).toHaveCount(0);
  const manager = (await open(browser, info, c, 'PM', s.u('pm'), '/hse/toolbox', { reportPath })).page;
  await expect(manager.getByTestId('list-count')).toHaveText('(1)');
  await expect(manager.getByTestId('hse-tbt-new')).toHaveCount(0);
  if (device === 'desktop') {
    await post('/hse/toolbox-talks', { projectId: s.A, siteId: s.site, topicText: 'Dust monitoring' });
    await manager.getByRole('searchbox').fill('Walkway');
    await expect(manager).toHaveURL(/q=Walkway/);
    await manager.getByTestId('export-menu').locator('summary').click();
    for (const format of ['CSV', 'PDF', 'XLSX']) {
      const [file] = await Promise.all([manager.waitForEvent('download'), manager.getByRole('button', { name: format, exact: true }).click()]);
      const bytes = await readFile(await file.path());
      if (format === 'CSV') {
        expect(bytes.toString()).toContain('Walkway inspection');
        expect(bytes.toString()).not.toContain('Dust monitoring');
      } else expect(bytes.subarray(0, 2).toString()).toBe(format === 'PDF' ? '%P' : 'PK');
    }
    const options = '**/api/v1/hse/toolbox-talks/options';
    await page.route(options, route => route.abort());
    await page.goto('/hse/toolbox?new=1');
    await expect(page.getByTestId('error-state')).toBeVisible();
    await page.unroute(options);
    await page.getByTestId('error-state').getByRole('button').click();
    await expect(page.getByTestId('hse-talk-form')).toBeVisible();
  }
  await api(request, c, 'SYSADM', 'flag-admin', 'patch', '/core/feature-flags/ff.hse.p1901', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify HSE registers',
  });
  for (const path of ['/hse/toolbox', '/hse/library']) {
    await engineer.goto(path);
    await expect(engineer.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(engineer)).locator('a[href="' + path + '"]')).toHaveCount(0);
  }
});

test('Officer maintains induction content and supervisor records talk evidence', async ({ browser, request }, info) => {
  const c = await company(request, 'L548' + info.project.name[0].toUpperCase());
  const s = world(c, 'library', [['officer', 'HSEO'], ['supervisor', 'CSUP']]);
  const { page } = await open(browser, info, c, 'HSEO', s.u('officer'), '/hse/library');
  const content = page.getByTestId('hse-content-form');
  await content.locator('summary').focus();
  await expect(content.locator('summary')).toBeFocused();
  expect((await content.locator('summary').boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Enter');
  await content.getByTestId('hse-ic-code').fill('I548');
  await content.getByTestId('hse-ic-title').fill('Walkway induction');
  await content.getByTestId('hse-ic-body').fill('Check the walkway before entry.');
  await content.getByTestId('hse-ic-q').fill('Which path is safe?');
  await content.getByTestId('hse-ic-options').fill('Marked\nClosed');
  await content.getByTestId('hse-ic-save').click();
  await expect(page.getByTestId('list-hse.induction_content')).toContainText('Walkway induction');
  await page.getByTestId('hse-topic-form').locator('summary').click();
  await page.getByTestId('hse-tp-code').fill('T548');
  await page.getByTestId('hse-tp-title').fill('Walkway briefing');
  await page.getByTestId('hse-tp-save').click();
  await expect(page.getByTestId('list-hse.toolbox_topics')).toContainText('Walkway briefing');
  await page.context().close();
  const { page: supervisor } = await open(browser, info, c, 'CSUP', s.u('supervisor'), '/hse/toolbox?new=1', {
    reportPath: '/api/v1/hse/toolbox-talks/options',
  });
  await supervisor.getByTestId('hse-project').selectOption(String(s.A));
  await supervisor.getByTestId('hse-site').selectOption(String(s.site));
  await supervisor.getByTestId('hse-tbt-topic').selectOption({ label: 'Walkway briefing' });
  await supervisor.getByTestId('hse-tbt-create').click();
  await supervisor.getByTestId('hse-tbt-name').fill('Fixture visitor');
  await supervisor.getByTestId('hse-tbt-add-name').click();
  await expect(supervisor.getByTestId('hse-tbt-list')).toContainText('Fixture visitor');
  await supervisor.getByTestId('hse-tbt-photo').setInputFiles({ name: 'attendance.jpg', mimeType: 'image/jpeg', buffer: jpeg('attendance') });
  await expect(supervisor.getByTestId('hse-tbt-count')).toContainText('1 photo');
  await supervisor.getByTestId('hse-tbt-complete').click();
  await expect(supervisor.getByTestId('hse-talk-object')).toHaveAttribute('data-status', 'APPROVED');
});

test('Toolbox page bounds and independent library lists recover in the current role', async ({ browser, request }, info) => {
  const c = await company(request, 'PG547' + info.project.name[0].toUpperCase());
  const s = world(c, 'pager', [['he', 'HSEE']]);
  const setup = db();
  for (let i = 1; i <= 26; i++) {
    fill(setup, 'hse_toolbox_talks', { company_id: c, org_project_id: s.A, org_site_id: s.site,
      doc_no: 'T' + String(i).padStart(3, '0'), topic_text: 'Walkway', conducted_by: 'Fixture',
      talk_date: '2026-01-01', status: 'DRAFT', attendee_count: i,
    });
  }
  setup.close();
  const url = '?filter[status]=DRAFT&sort=docNo&page=2';
  const rows = await api(request, c, 'HSEE', s.u('he'), 'get', '/hse/toolbox-talks' + url);
  expect(rows.map(row => row.docNo)).toEqual(['T026']);
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), '/hse/toolbox' + url);
  const list = page.getByTestId('list-hse.toolbox_talks');
  await expect(list.getByTestId('list-count')).toHaveText('(26)');
  const row = list.getByRole('link', { name: 'T026' }).first();
  await row.click();
  await expect(page.getByTestId('hse-talk-object')).toBeVisible();
  await page.goBack();
  await expect(row).toBeVisible();
  await expect(list.locator('.pager').getByRole('button', { name: 'Next' })).toBeDisabled();
  if (info.project.name === 'mobile') {
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
  }
  const endpoint = '**/api/v1/hse/toolbox-topics?*';
  await page.route(endpoint, route => route.abort());
  await page.goto('/hse/library');
  await expect(page.getByTestId('error-state')).toBeVisible();
  await expect(page.getByTestId('list-hse.induction_content').getByTestId('list-count')).toHaveText('(0)');
  await page.unroute(endpoint);
  await page.getByTestId('error-state').getByRole('button').click();
  await expect(page.getByTestId('list-hse.toolbox_topics').getByTestId('list-count')).toHaveText('(0)');
});
