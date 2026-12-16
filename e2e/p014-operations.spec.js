import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { menu, openSecondaryActions } from './shell-helpers.js';

test.use({ serviceWorkers: 'block' });

async function admin(page, info) {
  const fixture = await isolatedCompany(page.request, 'OPLIST', info);
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), fixture.identity());
  return fixture;
}

test('P014 list recovers from a failed request, bounds pages and restores the filtered view', async ({ page }, info) => {
  await admin(page, info);
  let unavailable = true;
  let releaseSearch;
  const searchGate = new Promise(resolve => { releaseSearch = resolve; });
  const records = Array.from({ length: 26 }, (_, i) => ({
    id: 26 - i, type: 'core.sample_document.created', version: 1,
    occurredAt: '2026-06-01T00:00:00Z', entity: 'document', entityId: 26 - i,
    actorId: 'fixture', published: true, data: { masked: true },
  }));
  await page.route('**/api/v1/core/events?*', async route => {
    if (unavailable) return route.abort('failed');
    const params = new URL(route.request().url()).searchParams;
    if (params.get('q') === 'unmatched') await searchGate;
    const rows = records.filter(row => row.type.includes(params.get('q')));
    const number = Number(params.get('page'));
    const size = Number(params.get('pageSize'));
    return route.fulfill({ json: { data: rows.slice((number - 1) * size, number * size),
      meta: { total: rows.length, page: number, pageSize: size, totalPages: Math.max(1, Math.ceil(rows.length / size)) } } });
  });
  await page.goto('/admin/operations?q=sample&page=9');
  const log = page.getByRole('region', { name: 'Recent events', exact: true });
  const retry = log.getByRole('button', { name: /retry|try again/i });
  await expect(retry).toBeVisible();
  unavailable = false;
  await retry.click();
  await expect(log.getByTestId('event-1')).toBeVisible();
  await expect(log.locator('.pager')).toContainText('26');
  await expect(log.getByRole('button', { name: 'Next' })).toBeDisabled();
  await expect(page).toHaveURL(/page=2/);
  await page.locator('a.kpi-link[href="/admin/operations/jobs"]').click();
  await expect(page.getByRole('heading', { name: 'Background Jobs' })).toBeVisible();
  await page.goBack();
  await expect(log.getByTestId('event-1')).toBeVisible();
  const filters = log.getByRole('button', { name: 'Filters' });
  if (await filters.count()) {
    const target = await filters.boundingBox();
    expect(Math.min(target.height, target.width)).toBeGreaterThanOrEqual(44);
    await filters.click();
  }
  const search = log.getByRole('searchbox');
  await expect(search).toHaveValue('sample');
  await search.fill('unmatched');
  if (await filters.count()) {
    await log.getByRole('button', { name: 'Done' }).click();
    await expect(filters).toBeFocused();
  }
  await expect(log.getByTestId(/^event-/)).toHaveCount(0);
  await expect(log.getByRole('heading', { name: 'No events' })).toHaveCount(0);
  releaseSearch();
  await expect(log.getByRole('heading', { name: 'No events' })).toBeVisible();
  await expect(log.getByTestId(/^event-/)).toHaveCount(0);
  await expect(page).toHaveURL(/\?q=unmatched$/);
});

test('P014 company flag guards the SYSADM menu and direct link', async ({ page }, info) => {
  const fixture = await admin(page, info);
  await page.goto('/admin/about');
  await (await menu(page)).getByRole('link', { name: 'Operations', exact: true }).click();
  await openSecondaryActions(page);
  await expect(page.getByRole('button', { name: 'Replay events' })).toBeDisabled();
  const response = await page.request.patch('/api/v1/core/feature-flags/ff.core.p0104', {
    headers: fixture.headers(), data: { scope: { level: 'company', companyId: Number(fixture.id) },
      enabled: false, reason: 'exercise the Operations route guard' },
  });
  expect(response.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).getByRole('link', { name: 'Operations', exact: true })).toHaveCount(0);
});
