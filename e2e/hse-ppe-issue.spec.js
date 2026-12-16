import { expect, test } from '@playwright/test';
import { api, company, hseViewport, noOverflow, open, worker, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

for (const tablet of [false, true]) {
  test('P560 PPE issue by QR' + (tablet ? ' on tablet' : ''), async ({ browser, request }, info) => {
    test.setTimeout(90_000);
    test.skip(tablet && info.project.name === 'mobile');
    const { device, companySuffix } = hseViewport(info, tablet);
    const c = await company(request, 'P560' + companySuffix);
    const s = world(c, device, [['engineer', 'HSEE'], ['supervisor', 'CSUP'], ['officer', 'HSEO']]);
    const person = worker(c, 'Fixture Worker', 'P560-W');
    const path = '/hse/ppe-issue';
    await api(request, c, 'HSEO', s.u('officer'), 'post', '/hse/ppe-items', { code: 'HELMET', name: 'Safety helmet', replaceDays: 365 });
    const { context, page } = await open(browser, info, c, 'HSEE', s.u('engineer'), path);
    if (tablet) await page.setViewportSize({ width: 768, height: 1024 });
    const issue = page.getByTestId('hse-ppe-go');
    await expect(issue).toBeDisabled();
    await page.getByTestId('hse-ppe-site').selectOption(String(s.site));
    await page.getByTestId('hse-ppe-item').selectOption({ label: 'Safety helmet' });
    const badge = page.getByTestId('hse-ppe-badge');
    await badge.fill(person.badge);
    await noOverflow(page);
    if (device === 'mobile') await issue.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: evidence('docs/erp/screenshots/p560/' + device + '.png'), fullPage: device !== 'mobile' });
    for (const id of ['hse-ppe-site', 'hse-ppe-item', 'hse-ppe-badge', 'hse-ppe-go']) {
      expect((await page.getByTestId(id).boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    await badge.fill('   ');
    await expect(issue).toBeDisabled();
    await badge.fill('LAB:unknown');
    await badge.press('Enter');
    await expect(page.getByTestId('hse-ppe-error')).toContainText('No worker has this badge');
    await expect(page.getByTestId('hse-ppe-error').locator('..')).toBeFocused();
    await expect(badge).toHaveValue('LAB:unknown');
    await expect(badge).toHaveAttribute('aria-invalid', 'true');
    await badge.fill(person.badge);
    const post = '**/api/v1/hse/ppe';
    const lookup = '**/api/v1/hse/ppe/person?*';
    const keys = [];
    page.on('request', req => {
      if (req.method() === 'POST' && req.url().endsWith('/hse/ppe')) keys.push(req.headers()['idempotency-key']);
    });
    await page.route(post, async route => {
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      await route.abort('internetdisconnected');
    });
    await issue.click();
    await expect(issue).toHaveText(/try again/i);
    await expect(badge).toBeDisabled();
    await page.unroute(post);
    await page.route(post, route => route.fulfill({ status: 429, json: { error: { code: 'RATE_LIMITED', message: 'Retry later' } } }));
    await issue.click();
    await expect(page.getByTestId('hse-ppe-error')).toContainText('Retry later');
    await expect(badge).toBeDisabled();
    await page.unroute(post);
    await page.route(lookup, route => route.abort('internetdisconnected'));
    await issue.click();
    const rows = page.getByTestId('hse-ppe-done-row');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Fixture Worker');
    await expect(page.getByTestId('error-state')).toContainText('PPE issued');
    await page.unroute(lookup);
    await page.getByTestId('error-state').getByRole('button').click();
    await expect(page.getByTestId('hse-ppe-holds')).toContainText('holds 1');
    expect(keys).toHaveLength(3);
    expect(keys[0]).toBeTruthy();
    expect(new Set(keys).size).toBe(1);
    const history = () => api(request, c, 'HSEE', s.u('engineer'), 'get', '/hse/ppe/person?badge=' + encodeURIComponent(person.badge));
    const first = await history();
    expect(first.history).toHaveLength(1);
    expect(first.history[0]).toMatchObject({ acknowledged: true, via: 'QR', state: 'ISSUED' });
    await badge.fill(person.badge);
    await issue.click();
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('Replacement');
    expect((await history()).history.map(r => r.state)).toEqual(['ISSUED', 'REPLACED']);
    await noOverflow(page);
    if (device === 'desktop') {
      await expect((await menu(page)).locator('a[href="/hse/ppe-issue"]')).toHaveCount(1);
      const denied = await open(browser, info, c, 'CSUP', s.u('supervisor'), path);
      await expect(denied.page.getByTestId('no-permission')).toContainText('hse.ppe.give');
      await expect((await menu(denied.page)).locator('a[href="/hse/ppe-issue"]')).toHaveCount(0);
      await denied.context.close();
      const options = '**/api/v1/hse/ppe/options';
      await page.route(options, route => route.abort('internetdisconnected'));
      await page.goto(path);
      await expect(page.getByTestId('error-state')).toBeVisible();
      await page.unroute(options);
      await page.route(options, route => route.fulfill({ json: { data: { sites: [], items: [] } } }));
      await page.getByTestId('error-state').getByRole('button').click();
      await expect(page.getByText('No sites are available for issuing PPE.')).toBeVisible();
      await expect(page.getByText('No active PPE items are available.')).toBeVisible();
      await expect(issue).toBeDisabled();
      await api(request, c, 'SYSADM', 'fixture-admin', 'patch', '/core/feature-flags/ff.hse.p1904', {
        scope: { level: 'company', companyId: c }, enabled: false, reason: 'P560 route availability',
      });
      await page.goto(path);
      await expect(page.getByTestId('flag-off')).toBeVisible();
      await expect((await menu(page)).locator('a[href="/hse/ppe-issue"]')).toHaveCount(0);
    }
    await context.close();
  });
}
