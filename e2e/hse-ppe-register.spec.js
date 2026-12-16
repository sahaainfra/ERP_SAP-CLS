import { expect, test } from '@playwright/test';
import { H, api, company, hseViewport, noOverflow, open, worker, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

for (const tablet of [false, true]) {
  test('P561 PPE register by person' + (tablet ? ' on tablet' : ''), async ({ browser, request }, info) => {
    test.setTimeout(90_000);
    test.skip(tablet && info.project.name === 'mobile');
    const { device, companySuffix } = hseViewport(info, tablet);
    const c = await company(request, 'P561' + companySuffix);
    const s = world(c, device, [['engineer', 'HSEE'], ['supervisor', 'CSUP'], ['officer', 'HSEO']]);
    const engineer = s.u('engineer');
    const helmet = await api(request, c, 'HSEO', s.u('officer'), 'post', '/hse/ppe-items', { code: 'HELMET', name: 'Safety helmet', replaceDays: 365 });
    const issue = async (name, code) => api(request, c, 'HSEE', engineer, 'post', '/hse/ppe', {
      siteId: s.site, ppeItemId: helmet.id, badge: worker(c, name, code).badge,
    });
    const record = await issue('Fixture Worker A', 'P561-A');
    await issue('Fixture Worker B', 'P561-B');
    const path = '/hse/ppe-register';
    const { context, page } = await open(browser, info, c, 'HSEE', engineer, path);
    if (tablet) await page.setViewportSize({ width: 768, height: 1024 });
    const list = page.getByTestId('list-hse.ppe_issues');
    await expect(list.getByTestId('list-count')).toHaveText('(2)');
    await expect(list.getByText('Safety helmet', { exact: false }).first()).toBeVisible();
    await noOverflow(page);
    if (device === 'mobile') await list.getByTestId('list-cards').evaluate(el => el.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: evidence('docs/erp/screenshots/p561/' + device + '.png'), fullPage: device !== 'mobile' });
    await expect(list.getByTestId('export-menu')).toHaveCount(0);
    const search = list.getByRole('searchbox');
    await expect(list.getByText('Fixture Worker A', { exact: true })).toBeVisible();
    await page.goto(path + '?page=9&sort=code');
    await expect(list.getByText('Fixture Worker A', { exact: true })).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get('page')).toBeNull();
    await search.fill('No such badge');
    await expect(list.getByTestId('list-count')).toHaveText('(0)');
    await page.goto(path + '?q=P561-A&filter[state]=ISSUED&sort=code');
    await expect(list.getByTestId('list-count')).toHaveText('(1)');
    if (device === 'mobile') {
      await list.getByTestId('filter-sheet-open').click();
      await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
    }
    const issueLink = page.getByTestId('hse-ppe-register').locator('header a[href="/hse/ppe-issue"]');
    expect((await issueLink.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await issueLink.click();
    await expect(page.getByTestId('hse-ppe-issue')).toBeVisible();
    await page.goBack();
    await expect(search).toHaveValue('P561-A');
    await expect(list.getByTestId('list-count')).toHaveText('(1)');
    const buttons = list.locator('[aria-label="Actions for ' + record.docNo + '"]');
    const doReturn = async () => {
      const target = await buttons.boundingBox();
      expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
      await buttons.click();
      const action = list.locator('button:visible').filter({ hasText: /^Return$/ });
      expect((await action.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await action.click();
    };
    const url = '**/api/v1/hse/ppe/' + record.id + '/return';
    const keys = [];
    page.on('request', req => {
      if (req.url().endsWith('/' + record.id + '/return')) keys.push(req.headers()['idempotency-key']);
    });
    await page.route(url, async route => {
      expect((await route.fetch()).status()).toBe(200);
      await route.abort('internetdisconnected');
    });
    await doReturn();
    await expect(page.getByTestId('hse-ppr-error')).toBeVisible();
    await expect(page.getByTestId('hse-ppr-error').locator('..')).toBeFocused();
    await page.unroute(url);
    await doReturn();
    await expect(page.getByTestId('hse-ppr-note')).toBeVisible();
    await expect(list.getByTestId('list-count')).toHaveText('(0)');
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    await page.goto(path + '?filter[state]=RETURNED');
    await expect(list.getByTestId('list-count')).toHaveText('(1)');
    await expect(list.getByText('Fixture Worker A', { exact: true })).toBeVisible();
    await expect(buttons).toBeHidden();
    await noOverflow(page);
    if (device === 'desktop') {
      await list.getByTestId('views-menu').locator('summary').click();
      await list.getByLabel('View name').fill('Returned PPE');
      await list.getByRole('button', { name: 'Save view' }).click();
      await expect(list.getByTestId('list-notice')).toContainText('Returned PPE');
      await expect((await menu(page)).locator('a[href="/hse/ppe-register"]')).toHaveCount(1);
      const supervisor = await open(browser, info, c, 'CSUP', s.u('supervisor'), path);
      const register = supervisor.page.getByTestId('hse-ppe-register');
      await expect(register.getByTestId('list-count')).toHaveText('(2)');
      await expect(register.locator('[aria-label^="Actions for"]')).toHaveCount(0);
      await expect(register.locator('a[href="/hse/ppe-issue"]')).toHaveCount(0);
      await expect((await menu(supervisor.page)).locator('a[href="/hse/ppe-register"]')).toHaveCount(1);
      await supervisor.context.close();
      const denied = await open(browser, info, c, 'XSUB', 'fixture-denied', path);
      await expect(denied.page.getByTestId('no-permission')).toContainText('hse.ppe.view');
      await expect((await menu(denied.page)).locator('a[href="/hse/ppe-register"]')).toHaveCount(0);
      await denied.context.close();
      const headers = H('CSUP', c, s.u('supervisor'));
      expect((await request.post('/api/v1/hse/ppe/' + record.id + '/return', { headers, data: { condition: 'GOOD' } })).status()).toBe(403);
      await api(request, c, 'SYSADM', 'fixture-admin', 'patch', '/core/feature-flags/ff.hse.p1904', {
        scope: { level: 'company', companyId: c }, enabled: false, reason: 'P561 register availability',
      });
      await page.goto(path);
      await expect(page.getByTestId('flag-off')).toBeVisible();
      await expect((await menu(page)).locator('a[href="/hse/ppe-register"]')).toHaveCount(0);
    }
    await context.close();
  });
}
