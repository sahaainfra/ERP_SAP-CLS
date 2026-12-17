import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/admin/design-system/patterns';
test.use({ serviceWorkers: 'block' });

test('FR-01 P066 the administrator can open Page Patterns from the menu and the bookmark', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P066', info);
  await page.addInitScript(id => localStorage.setItem('erp.dev.identity', JSON.stringify(id)), company.identity());
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Page Patterns', level: 1 })).toBeVisible();
  await expect(page.getByTestId('pp-kpi-money')).toBeVisible();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p066/' + info.project.name + '.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
});

test('FR-01 P066 sample figures, chart tables and downloads agree', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P66CH', info);
  await page.addInitScript(id => localStorage.setItem('erp.dev.identity', JSON.stringify(id)), company.identity());
  await page.goto(path + '#charts');
  await expect(page.locator('#charts')).toBeFocused();
  await expect(page.getByText('April–July · cumulative amounts in ₹ lakh')).toBeVisible();
  await expect(page.getByTestId('pp-kpi-money').locator('[title]')).toHaveAttribute('title', '₹ 2,43,00,000.00');
  await expect(page.getByTestId('pp-cards').locator('ol > li')).toHaveCount(3);
  await expect(page.getByTestId('chart-empty')).toBeVisible();
  const rows = [['Apr','120','100','90'], ['May','180','170','150'], ['Jun','240','205','196'], ['Jul','310','290','260']];
  for (const [type, filename] of [['line', 'billing-against-plan'], ['bar', 'billing-by-month']]) {
    const chart = page.locator('figure.ch[data-chart="' + type + '"]').filter({ has: page.locator('svg.ch-svg') });
    await chart.locator('summary').press('Enter');
    await expect(chart.locator('thead th')).toHaveText(['', 'Planned', 'Billed', 'Certified']);
    for (const [i, values] of rows.entries()) await expect(chart.locator('tbody tr').nth(i).locator('th, td')).toHaveText(values);
    for (const format of ['CSV', 'PNG']) {
      const button = chart.getByRole('button', { name: format, exact: true });
      expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
      const pending = page.waitForEvent('download');
      await button.click();
      const file = await pending;
      expect(file.suggestedFilename()).toBe(filename + '.' + format.toLowerCase());
      const bytes = await readFile(await file.path());
      if (format === 'CSV') expect(bytes.toString('utf8')).toBe('\uFEFF' + [',Planned,Billed,Certified', ...rows.map(r => r.join(','))].join('\r\n'));
      else expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    }
  }
  await page.getByRole('link', { name: 'Key figures', exact: true }).press('Enter');
  await expect(page.locator('#kpi')).toBeFocused();
  await page.goBack();
  await expect(page.locator('#charts')).toBeFocused();
  await page.getByTestId('ph-more').press('Enter');
  await page.getByRole(info.project.name === 'mobile' ? 'button' : 'menuitem', { name: 'Status badges' }).press('Enter');
  await expect(page.locator('#badges')).toBeFocused();
  await page.getByTestId('patterns-dark').getByRole('link', { name: /View all/ }).press('Enter');
  await expect(page.locator('#cards')).toBeFocused();
});

test('AC-01 P066 access and the billing link follow their own role and company flag', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P66OFF', info);
  const other = await isolatedCompany(request, 'P66ON', info);
  const flag = async (c, key, enabled) => {
    const res = await request.patch('/api/v1/core/feature-flags/' + key, { headers: c.headers(),
      data: { scope: { level: 'company', companyId: c.id }, enabled, reason: 'Verify pattern examples and navigation' } });
    expect(res.ok(), await res.text()).toBeTruthy();
  };
  await page.addInitScript(id => {
    if (!localStorage.getItem('erp.dev.identity')) localStorage.setItem('erp.dev.identity', JSON.stringify(id));
  }, company.identity('SE'));
  await page.goto(path);
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
  const change = async id => {
    await page.evaluate(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), id);
    await page.goto(path);
    await expect(page.getByTestId('pp-cards')).toBeVisible();
  };
  await flag(other, 'ff.bill.p2203', true);
  await change(other.identity('SYSADM'));
  const link = page.getByTestId('pp-cards').locator('a[href="/bill/client-bills"]');
  await expect(link).toHaveCount(0);
  await change(other.identity('SYSADM,PM'));
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/bill\/client-bills$/);
  await page.goBack();
  await expect(link).toBeVisible();
  await flag(company, 'ff.bill.p2203', false);
  await change(company.identity('SYSADM,PM'));
  await expect(page.getByTestId('pp-cards')).toBeVisible();
  await expect(link).toHaveCount(0);
  await flag(company, 'ff.ui.p16602', false);
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
  await change(other.identity('SYSADM,PM'));
  await expect(link).toBeVisible();
});
