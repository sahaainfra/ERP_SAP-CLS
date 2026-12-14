// Part 03.03 — shared List Report interactions against a real paginated register.
import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { isolatedCompany } from './fixtures.js';
import { todayIst } from '../src/client/platform/forms/dates.js';

test('FR-01 FR-02 FR-03 sort, quick chips, staged filters, saved views and debounced search', async ({ page, request }, info) => {
  test.setTimeout(120_000);
  const phone = info.project.name === 'mobile';
  const company = await isolatedCompany(request, 'LR8', info);
  const response = await request.post('/api/v1/iam/org/projects', {
    headers: company.headers('PM'), data: { code: company.code + '-P', name: 'List review', type: 'ROAD' },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const project = (await response.json()).data.id;
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite');
  const ids = Array.from({ length: 120 }, (_, i) => i + 1);
  const number = i => 'LOT-' + String(i).padStart(3, '0');
  const today = todayIst();
  try {
    db.exec('PRAGMA busy_timeout=15000; BEGIN');
    const insert = db.prepare(`INSERT INTO ui_sample_requests
      (company_id,doc_no,doc_date,status,title,project_id,requested_by,required_by,priority,total_amount,line_count,created_by,created_at,source_type)
      VALUES (?,?,?,?,?,?,'lr8-user',?,?,?,1,'lr8-user',?,'e2e')`);
    for (const i of ids) insert.run(company.id, number(i), i % 3 ? today : '2024-01-01', i % 2 ? 'DRAFT' : 'SUBMITTED',
      i % 5 ? 'Steel' : 'Cement', project, today, i % 7 ? 'NORMAL' : 'URGENT', i * 100, new Date(Date.now() + i * 1000).toISOString());
    db.exec('COMMIT');
  } finally { db.close(); }

  const queries = [];
  page.on('request', req => {
    const url = new URL(req.url());
    if (url.pathname === '/api/v1/ui/sample-requests' && req.method() === 'GET') queries.push(url.searchParams);
  });
  await page.addInitScript(user => localStorage.setItem('erp.dev.identity', JSON.stringify(user)), company.identity('PM'));
  await page.goto('/admin/sample-requests');
  const list = page.getByTestId('list-ui.sample_requests');
  const check = async expected => {
    await expect(list.getByTestId('list-count')).toHaveText('(' + expected.length + ')');
    await expect(list.locator(phone ? '.lr-card-title' : 'tbody tr[data-testid] td.lr-freeze')).toHaveText(expected.slice(0, 25).map(number));
    await expect(list.locator('.lr-progress')).toHaveAttribute('data-loading', 'false');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  };
  const descending = [...ids].reverse();
  await check(descending);
  const sort = list.getByText('Sort', { exact: true }).first();
  if (!phone) {
    await sort.focus();
    await page.keyboard.press('ArrowDown');
    await expect(list.getByRole('button', { name: 'Default order' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(sort).toBeFocused();
  }
  await sort.click();
  await list.getByRole('button', { name: 'Total (₹), Low to high' }).click();
  await check(ids);
  if (!phone) {
    const total = list.getByRole('columnheader', { name: /Total/ });
    await total.getByRole('button').click();
    await expect(total).toHaveAttribute('aria-sort', 'descending');
  } else {
    await sort.click();
    await list.getByRole('button', { name: 'Total (₹), High to low' }).click();
  }
  await check(descending);
  const drafts = descending.filter(i => i % 2);
  await list.getByRole('button', { name: 'Draft', exact: true }).click();
  await check(drafts);
  await list.getByLabel('Date range').selectOption('today');
  const dated = drafts.filter(i => i % 3);
  await check(dated);
  await page.evaluate(() => document.fonts.ready);
  const controls = list.locator('.lr-controls');
  await controls.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await expect(controls).toHaveScreenshot('list-controls.png', { animations: 'disabled', maxDiffPixelRatio: 0.01 });
  const before = queries.length;
  await list.getByTestId('filter-sheet-open').click();
  const panel = list.getByTestId('filter-sheet');
  await expect(panel.getByTestId('filter-sheet-close')).toBeFocused();
  await expect(panel).toHaveScreenshot('list-panel.png', { mask: [panel.locator('input[type=date]')], animations: 'disabled', maxDiffPixelRatio: 0.01 });
  await panel.getByLabel('Minimum').fill('50');
  await panel.getByLabel('Normal', { exact: true }).check();
  expect(queries).toHaveLength(before);
  await panel.getByRole('button', { name: 'Apply', exact: true }).click();
  await check(dated.filter(i => i >= 50 && i % 7));
  expect(queries).toHaveLength(before + 1);
  await list.getByRole('button', { name: /Remove the filter Total/ }).click();
  await check(dated.filter(i => i % 7));
  await list.getByRole('button', { name: 'Clear all' }).click();
  await check(descending);
  await list.getByLabel('Date range').selectOption('custom');
  await panel.getByLabel('From', { exact: true }).fill(today);
  await panel.getByLabel('To', { exact: true }).fill(today);
  await page.keyboard.press('Escape');
  await expect(list.getByLabel('Date range')).toBeFocused();
  await check(descending);
  const search = list.getByRole('searchbox');
  const start = queries.length;
  await search.pressSequentially('Cement', { delay: 20 });
  await check(descending.filter(i => !(i % 5)));
  expect(queries.slice(start).map(p => p.get('q'))).toEqual(['Cement']);
  const views = list.getByTestId('views-menu');
  if (!await views.isVisible()) await list.getByTestId('list-more').click();
  await views.locator('summary').click();
  await views.getByLabel('View name').fill('Cement lots');
  await views.getByRole('button', { name: 'Save view' }).click();
  await expect(list.getByTestId('list-notice')).toContainText('Cement lots');
  await page.keyboard.press('Escape');
  await search.fill('missing');
  await search.press('Enter');
  await expect(list.getByTestId('empty-state')).toContainText('No results for these filters');
  await list.getByRole('button', { name: 'Clear filters' }).click();
  await check(descending);
  if (!await views.isVisible()) await list.getByTestId('list-more').click();
  await views.locator('summary').click();
  await views.getByRole('button', { name: 'Cement lots', exact: true }).click();
  await check(descending.filter(i => !(i % 5)));
  await expect(search).toHaveValue('Cement');
});
