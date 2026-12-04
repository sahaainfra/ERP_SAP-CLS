import { expect, test } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/admin/access-reviews';
const endpoint = '**/api/v1/iam/access-reviews';
const campaign = { id: 41, code: 'AR-TEST-41', name: 'Quarterly access review', status: 'OPEN', scope: 'ALL', dueDate: '2030-03-31', total: 1, pending: 1, certified: 0, revoked: 0, reviews: [] };
const line = { id: 11, user: 'sample.user', roleCode: 'PM', scope: 'Company', reviewer: 'sample.director', decision: 'PENDING', comment: 'first\nsecond', privileged: false };
const meta = { page: 1, totalPages: 1, total: 1 };
test.use({ serviceWorkers: 'block' });

async function open(page, fixture, role, suffix = '') {
  await page.addInitScript(actor => localStorage.setItem('erp.dev.identity', JSON.stringify(actor)), fixture.identity(role));
  await page.goto(path + suffix);
}

async function records(page) {
  await page.route(endpoint + '?**', route => {
    const params = new URL(route.request().url()).searchParams;
    const match = !params.get('filter[status]') || params.get('filter[status]') === campaign.status;
    return route.fulfill({ json: { data: match && Number(params.get('page') || 1) === 1 ? [campaign] : [], meta: { ...meta, total: Number(match) } } });
  });
  await page.route(endpoint + '/41', route => route.fulfill({ json: { data: campaign } }));
  await page.route(endpoint + '/41/items?**', route => {
    const decision = new URL(route.request().url()).searchParams.get('filter[decision]');
    const data = !decision || decision === line.decision ? [line] : [];
    return route.fulfill({ json: { data, meta: { ...meta, total: data.length } } });
  });
}

test('FR-06 P041 renders a campaign in the auditor shell', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P041', info);
  await records(page);
  await open(page, fixture, 'AUD');
  const row = page.getByTestId('campaign-' + campaign.code);
  await expect(row).toContainText(campaign.name);
  await expect(page.getByText('1 campaigns, page 1 of 1')).toBeVisible();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p041/' + info.project.name + '.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('FR-06 P041 restores campaign filters, focus and page bounds and exports the visible lines', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P041F', info);
  await records(page);
  await open(page, fixture, 'AUD', '?page=9');
  const opener = page.getByRole('button', { name: 'Open campaign ' + campaign.code });
  await expect(opener).toBeVisible();
  const phone = page.viewportSize().width < 768;
  if (phone) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('OPEN');
  if (phone) await page.getByRole('button', { name: 'Done', exact: true }).click();
  expect((await opener.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await opener.click();
  await expect(page.locator('#camp-title')).toBeFocused();
  await page.reload();
  await expect(page.getByTestId('campaign-detail')).toContainText(line.user);
  const [download, audit] = await Promise.all([
    page.waitForEvent('download'), page.waitForRequest(r => r.url().endsWith('/core/audit/export-log')),
    page.getByRole('button', { name: 'Export CSV' }).click(),
  ]);
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  expect(download.suggestedFilename()).toBe(campaign.code + '.csv');
  expect(Buffer.concat(chunks).toString()).toBe('Person,Role,Held for,Privileged,Reviewer,Decision,Comment,Applied\r\nsample.user,PM,Company,No,sample.director,PENDING,"first\nsecond",\r\n');
  expect(audit.postDataJSON()).toMatchObject({ rows: 1, filters: { campaignId: '41', status: 'OPEN' } });
  await page.getByRole('combobox', { name: 'Decision' }).selectOption('CERTIFY');
  await expect(page.getByText('No lines match.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  await page.goBack();
  await expect(page.getByTestId('campaign-detail')).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(new URL(page.url()).search).toBe('?status=OPEN');
});

test('AC-04 P041 checks the real empty list, retry, menu, direct route and flag', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P041A', info);
  await page.route(endpoint + '?**', route => route.fulfill({ status: 503, json: { error: { message: 'Unavailable', code: 'UNAVAILABLE', correlationId: 'p041-retry' } } }));
  await open(page, fixture, 'AUD');
  await expect(page.getByTestId('correlation-id')).toHaveText('p041-retry');
  await page.unroute(endpoint + '?**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'No campaigns' })).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
  const denied = await page.context().newPage();
  await open(denied, fixture, 'ITADM');
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).locator('a[href="' + path + '"]')).toHaveCount(0);
  const flag = await request.patch('/api/v1/core/feature-flags/ff.iam.p0205', { headers: fixture.headers(), data: {
    scope: { level: 'company', companyId: fixture.id }, enabled: false, reason: 'Verify access review visibility',
  } });
  expect(flag.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
});
