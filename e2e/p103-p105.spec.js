import { expect, test } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { isolatedCompany } from './fixtures.js';

test.use({ serviceWorkers: 'block' });
const routes = [
  ['P103', '/admin/alert-rules', 'PM', 'Alert Rules'],
  ['P104', '/admin/alert-rules/editor', 'PM', 'Rule Builder'],
  ['P105', '/documents', 'DOC', 'Document Register'],
];
for (const [code, path, role, title] of routes) {
  test('AC-03 route recovery ' + code, async ({ page, request }, info) => {
    const company = await isolatedCompany(request, code, info);
    await page.addInitScript(actor => localStorage.setItem('erp.dev.identity', JSON.stringify(actor)), company.identity(role));
    await page.goto(path);
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(page.locator('main .skeleton')).toHaveCount(0);
    if (process.env.ROUTE_EVIDENCE) await page.screenshot({ path: process.env.ROUTE_EVIDENCE + '/' + code + '-' + info.project.name + '.png' });
    if (code === 'P103') {
      await page.route('**/alr/runs?**', route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Log unavailable' } } }));
      await page.reload();
      const error = page.getByTestId('run-log').getByTestId('error-state');
      await expect(error).toContainText('Log unavailable');
      await page.unroute('**/alr/runs?**');
      await error.getByRole('button').click();
      await expect(error).toHaveCount(0);
    } else if (code === 'P104') {
      await page.goto(path + '?code=missing.rule');
      await expect(page.getByTestId('error-state')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Save the rule' })).toHaveCount(0);
    } else {
      await page.goto(path + '?q=bridge&status=DRAFT&page=9');
      if (info.project.name === 'mobile') await page.getByRole('button', { name: 'Filters', exact: true }).click();
      await expect(page.getByRole('search').getByRole('searchbox')).toHaveValue('bridge');
      await expect(page).toHaveURL(url => !url.searchParams.has('page'));
    }
  });
}

test('AC-03 restricted direct links and company flags match the route menu', async ({ page, browser, request }, info) => {
  const co = await isolatedCompany(request, 'GATES', info);
  const other = await browser.newPage({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport });
  await other.addInitScript(actor => localStorage.setItem('erp.dev.identity', JSON.stringify(actor)), co.identity('EMP'));
  await page.addInitScript(actor => localStorage.setItem('erp.dev.identity', JSON.stringify(actor)), co.identity('AUD'));
  try {
    for (const [, path,, title] of routes) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
      await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
      await other.goto(path);
      await expect(other.getByTestId('no-permission')).toBeVisible();
      await expect((await menu(other)).locator('a[href="' + path + '"]')).toHaveCount(0);
    }
    for (const flag of ['ff.eng.p0409', 'ff.eng.p0410']) {
      const res = await request.patch('/api/v1/core/feature-flags/' + flag, { headers: co.headers(), data: {
        scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Check route availability',
      } });
      expect(res.ok()).toBeTruthy();
    }
    for (const [, path] of routes) {
      await page.goto(path);
      await expect(page.getByTestId('flag-off')).toBeVisible();
      await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
    }
  } finally {
    await other.close();
  }
});
