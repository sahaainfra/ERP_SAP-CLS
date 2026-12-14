// Part 166.2 U-01 U-02: shared typography, labels and responsive KPI tiles.
import { expect, test } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { TEMPLATE_PERMISSIONS } from '../src/server/platform/authz/templates.js';
import { axeScan, loadAxe } from './cls-page-helpers.js';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

test('Text fit keeps multilingual tiles level and values intact at the shared breakpoints', async ({ page, request }, info) => {
  test.setTimeout(75_000);
  const c = await isolatedCompany(request, 'FIT07', info);
  await page.addInitScript((identity) => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), c.identity('SYSADM'));
  await page.goto('/admin/design-system');
  const sample = page.getByTestId('text-fit');
  await expect(sample.getByRole('heading', { name: 'Text fit' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const widths = { mobile: [360], tablet: [600, 820, 1024], desktop: [1280] };
  for (const width of widths[info.project.name]) {
    await page.setViewportSize({ width, height: 960 });
    await expect.poll(() => sample.evaluate((root) => {
      const problems = [];
      const heights = new Map();
      for (const tile of root.querySelectorAll('.kpi-tile')) {
        const { top, height } = tile.getBoundingClientRect();
        if (heights.has(top) && heights.get(top) !== height) problems.push('unequal tiles');
        heights.set(top, height);
      }
      for (const node of [root, ...root.querySelectorAll('*')]) {
        if (node.clientWidth && node.scrollWidth > node.clientWidth) {
          problems.push([node.className, node.scrollWidth, node.clientWidth, node.outerHTML.slice(0,400), getComputedStyle(node).fontSize]);
        }
      }
      return problems;
    }), { message: 'Overflow at ' + width }).toEqual([]);
    const money = sample.locator('[data-kind=money] .kpi-value');
    await expect(money).toHaveAttribute('title', '₹ 12,34,56,789.00');
    await expect(sample.locator('code')).toHaveText('CLS-2026-DPR-00000012345');
    if (width === 360) {
      await expect(money.locator('.kpi-short')).toHaveText('₹ 12.35 Cr');
      await expect(money.locator('.kpi-short')).toBeVisible();
      const label = sample.locator('[lang=te]');
      await expect(label).toHaveAttribute('title', /కాంట్రాక్టర్/);
      await label.tap();
      await expect(page.locator('.t-full')).toHaveText(await label.innerText());
      await page.keyboard.press('Escape');
      await expect(page.locator('.t-full')).toHaveCount(0);
    }
    if (width === 1024) await expect(sample.locator('[lang=hi]')).not.toHaveAttribute('title');
    if (process.env.UI_SHOTS_TAG) await sample.screenshot({ path: `reports/ui-shots/${process.env.UI_SHOTS_TAG}/fit/${width}.png` });
  }
  await loadAxe(page);
  expect(await axeScan(sample)).toEqual([]);
});

test('Dashboard actions keep the primary visible and move secondary controls into More on phones', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'HEAD07', info);
  const roles = Object.keys(TEMPLATE_PERMISSIONS).filter((role) => !/^(X-.*|GUARD|EMP|SUBCO)$/.test(role)).join(',');
  await page.addInitScript((identity) => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity(roles));
  await page.goto('/hse/dashboard');
  const header = page.getByTestId('dashboard').locator('[data-page-header]');
  const more = header.getByTestId('ph-more');
  const customise = header.getByTestId('customise');
  await expect(header).toBeVisible();
  const phone = info.project.name === 'mobile';
  if (phone) {
    await expect(customise).toBeHidden();
    await more.click();
    await expect(customise).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();
    await more.click();
  } else await expect(more).toHaveCount(0);
  await customise.click();
  const save = header.getByTestId('save-layout');
  await expect(save).toBeVisible();
  await expect(header.locator('.btn-primary')).toHaveCount(1);
  if (phone) {
    await expect(save).toHaveCSS('height', '48px');
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await more.click();
  }
  await expect(header.locator('select')).toBeVisible();
});
