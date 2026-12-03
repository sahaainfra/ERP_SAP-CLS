import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/admin/sample-documents';
const api = '/api/v1/core';
test.use({ serviceWorkers: 'block' });

async function seed(request, company) {
  const write = async (endpoint, data) => {
    const response = await request.post(api + endpoint, { headers: company.headers(), data });
    expect(response.ok(), await response.text()).toBeTruthy();
    return (await response.json()).data;
  };
  await write('/financial-years', { startDate: '2026-04-01' });
  await write('/number-series', { docType: 'SAMPLE_DOC', name: 'Sample documents', prefix: 'SMP', format: '{PREFIX}/{FY}/{SEQ:4}', gapFree: false, resetRule: 'financial_year', reason: 'Sample document fixture' });
  for (let n = 1; n <= 12; n++) {
    const doc = await write('/sample-documents', { title: 'Foundation memo ' + n, docDate: '2026-10-15' });
    if (n === 1) await write('/sample-documents/' + doc.id + '/submit', { version: doc.version });
  }
}

test('P023 list matches server totals and restores the selected document on Back', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P023', info);
  await seed(request, company);
  await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), company.identity());
  await page.goto(path);
  const rows = page.locator('tr[data-testid]');
  await expect(rows).toHaveCount(10);
  await expect(page.locator('.pager')).toContainText('12');
  await page.screenshot({ path: evidence('docs/erp/screenshots/p023/' + info.project.name + '.png'), fullPage: true });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(rows).toHaveCount(2);
  const second = rows.nth(1);
  const number = await second.getByRole('button', { name: /^Open / }).innerText();
  await second.getByRole('button', { name: /^Open / }).click();
  await expect(page.getByTestId('attachments-panel')).toContainText(number);
  await second.getByRole('button', { name: /^Start a material/ }).click();
  await page.waitForURL('**/sample-requests?**');
  await page.goBack();
  await expect(rows).toHaveCount(2);
  await expect(page.getByTestId('attachments-panel')).toContainText(number);
  await page.reload();
  await expect(rows).toHaveCount(2);
  await expect(page.getByTestId('attachments-panel')).toContainText(number);
});

test('P023 filters, orders and bounds server results and retries a failed read', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P023F', info);
  await seed(request, company);
  await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), company.identity());
  const listUrl = '**/core/sample-documents?**';
  await page.route(listUrl, route => route.fulfill({
    status: 503, json: { error: { code: 'SERVICE_UNAVAILABLE', message: 'Temporarily unavailable', correlationId: 'list-retry' } },
  }));
  await page.goto(path + '?page=999');
  await expect(page.getByTestId('correlation-id')).toHaveText('list-retry');
  await page.unroute(listUrl);
  await page.getByRole('button', { name: /try again|retry/i }).click();
  const rows = page.locator('tr[data-testid]');
  await expect(rows).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  const phone = page.viewportSize().width < 768;
  const controls = async (changes) => {
    const opener = page.getByRole('button', { name: 'Filters', exact: true });
    if (phone) await opener.click();
    for (const [label, val] of changes) await page.getByRole('combobox', { name: label, exact: true }).selectOption(val);
    if (phone) {
      await page.getByRole('button', { name: 'Done', exact: true }).click();
      await expect(opener).toBeFocused();
    }
  };
  await controls([['Status', 'DRAFT'], ['Sort by', 'id']]);
  const response = await request.get(api + '/sample-documents?pageSize=10&filter[status]=DRAFT&sort=id', { headers: company.headers() });
  const result = await response.json();
  expect(result.meta.total).toBe(11);
  await expect(rows.locator('td:nth-child(2)')).toHaveText(result.data.map(doc => doc.title));
  await expect(page.locator('.pager')).toContainText('11');
  expect((await rows.first().getByRole('button', { name: /^Open / }).boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await controls([['Status', 'CANCELLED']]);
  await expect(page.getByRole('heading', { name: 'No documents match this status' })).toBeVisible();
  await expect(page.getByTestId('attachments-panel')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(rows).toHaveCount(10);
  const draft = rows.filter({ hasText: 'Foundation memo 2' });
  const submit = draft.getByRole('button', { name: /^Submit / });
  let release;
  const delay = new Promise(resolve => { release = resolve; });
  await page.route('**/core/sample-documents/*/submit', async route => {
    await delay;
    await route.fulfill({ status: 503, json: { error: { code: 'SERVICE_UNAVAILABLE', message: 'Document service unavailable' } } });
  }, { times: 1 });
  await submit.click();
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveText('Submitting…');
  release();
  await expect(page.getByText('Document service unavailable', { exact: true })).toBeVisible();
  await submit.click();
  await expect(draft.locator('.chip')).toHaveText('SUBMITTED');

});

test('P023 menu and direct link follow the permission and company flag', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P023R', info);
  async function open(role) {
    const tab = await page.context().newPage();
    await tab.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), company.identity(role));
    await tab.goto(path);
    return tab;
  }
  const allowed = await open('SYSADM');
  await expect(allowed.getByRole('heading', { name: 'No sample documents yet' })).toBeVisible();
  await expect((await menu(allowed)).locator('a[href="' + path + '"]')).toHaveCount(1);
  await allowed.close();
  async function denied(role, state) {
    const tab = await open(role);
    await expect(tab.getByTestId(state)).toBeVisible();
    await expect(tab.getByRole('button', { name: 'New sample document' })).toHaveCount(0);
    await expect((await menu(tab)).locator('a[href="' + path + '"]')).toHaveCount(0);
    await tab.close();
  }
  await denied('ITADM', 'no-permission');
  const result = await request.patch(api + '/feature-flags/ff.core.p0105', { headers: company.headers(), data: {
    scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Verify sample documents access',
  } });
  expect(result.ok()).toBeTruthy();
  await denied('SYSADM', 'flag-off');
});
