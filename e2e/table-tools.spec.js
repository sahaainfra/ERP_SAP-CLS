// Part 03.03 — plain tables with complete local datasets.
import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';

async function open(page, identity, path) {
  await page.addInitScript(user => localStorage.setItem('erp.dev.identity', JSON.stringify(user)), identity);
  await page.goto(path);
  const tools = page.getByTestId('table-tools');
  await expect(tools).toBeVisible({ timeout: 30000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  return tools;
}

test('HR leave types: local search, stable sort, status, numeric range and yes/no', async ({ page, request }, info) => {
  test.setTimeout(120000);
  const company = await isolatedCompany(request, 'TTHR', info);
  for (let i = 1; i <= 20; i++) {
    const res = await request.post('/api/v1/hr/leave/types', { headers: company.headers('HRMGR'),
      data: { code: 'TT' + i, name: 'Pilot leave ' + i, paid: i % 2 === 0, rules: { quota: i, accrual: 'ANNUAL' } } });
    expect(res.status(), await res.text()).toBe(201);
  }
  const tools = await open(page, company.identity('HRMGR'), '/leave/types');
  const phone = info.project.name === 'mobile';
  const search = tools.getByRole('searchbox');
  const rows = tools.getByTestId('lt-row');
  const requests = [];
  page.on('request', req => { if (req.url().includes('/hr/leave/types')) requests.push(req.url()); });
  await search.fill('PILOT LEAVE');
  await expect(rows).toHaveCount(20);
  if (phone) {
    await expect(rows.first()).toHaveCSS('display', 'block');
    await expect(rows.first().locator('td').first()).toHaveAttribute('data-label', 'Name');
  } else {
    const header = tools.getByRole('columnheader', { name: 'Code' });
    await header.getByRole('button').click();
    await expect(header).toHaveAttribute('aria-sort', 'ascending');
    await expect(rows.first()).toHaveAttribute('data-code', 'TT1');
  }
  const sort = tools.getByText('Sort', { exact: true });
  await sort.click();
  if (phone) await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Quota (days), High to low' }).click();
  await expect(rows.first()).toHaveAttribute('data-code', 'TT20');
  await tools.getByRole('button', { name: 'In use', exact: true }).click();
  await expect(rows).toHaveCount(20);
  const filters = tools.getByTestId('filter-sheet-open');
  await filters.click();
  const panel = page.getByTestId('filter-sheet');
  await panel.getByLabel('Paid', { exact: true }).selectOption('true');
  const quota = panel.getByRole('group', { name: 'Quota (days)' });
  await quota.locator('input').first().fill('5');
  await quota.locator('input').last().fill('11');
  await expect(rows).toHaveCount(20);
  await panel.getByRole('button', { name: 'Apply' }).click();
  await expect(filters).toBeFocused();
  await expect(rows).toHaveCount(3);
  expect(await rows.evaluateAll(list => list.map(r => r.dataset.code))).toEqual(['TT10', 'TT8', 'TT6']);
  await tools.getByText('Clear all', { exact: true }).click();
  await expect(search).toHaveValue('');
  await search.fill('no-such-leave-type');
  await search.press('Enter');
  await expect(tools.getByText('No results for these filters')).toBeVisible();
  await tools.getByRole('button', { name: 'Clear filters' }).click();
  await expect(rows.first()).toBeVisible();
  expect(requests).toEqual([]);
});

test('navigation registry: sort and search across windows, keyboard dismissal and cards', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'TTNAV', info);
  const tools = await open(page, company.identity('SYSADM'), '/admin/navigation');
  const rows = tools.locator('tbody tr');
  await expect(rows).toHaveCount(100);
  await expect(tools.getByText(/Showing 100 of/)).toBeVisible();
  await tools.getByRole('button', { name: 'Show more' }).click();
  await expect(rows).toHaveCount(200);
  const sort = tools.getByText('Sort', { exact: true });
  await sort.focus();
  await sort.press(info.project.name === 'mobile' ? 'Enter' : 'ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(sort).toBeFocused();
  await sort.click();
  await page.getByRole('button', { name: 'Order, Low to high' }).click();
  await expect(rows).toHaveCount(100);
  const orders = await rows.locator('td:nth-child(6)').allTextContents();
  expect(orders.map(Number)).toEqual(orders.map(Number).sort((a, b) => a - b));
  await tools.getByRole('searchbox', { name: 'Find an entry' }).fill('/admin/navigation');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('/admin/navigation');
  await tools.getByTestId('filter-sheet-open').click();
  await page.getByTestId('filter-sheet').getByLabel('Route', { exact: true }).fill('missing');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(rows).toHaveCount(0);
  await tools.getByRole('button', { name: 'Clear filters' }).click();
  await expect(rows).toHaveCount(100);
});
