import { expect, test } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/account/access-review';
const mine = '**/iam/access-reviews/mine?**';
const decisions = '**/iam/access-reviews/decisions';
test.use({ serviceWorkers: 'block' });

const row = id => ({ id, user: 'person' + id, displayName: 'Reviewer fixture ' + id,
  roleCode: 'PM', roleName: 'Project Manager', scope: 'Company', decision: 'PENDING', appliedAt: null });
async function open(page, fixture, role = 'ITADM', suffix = '') {
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), fixture.identity(role));
  await page.goto(path + suffix);
}
async function records(page, rows) {
  await page.route(mine, route => {
    const query = new URL(route.request().url()).searchParams;
    const decision = query.get('filter[decision]');
    const filtered = rows.filter(r => !decision || r.decision === decision);
    const pageNumber = Number(query.get('page'));
    return route.fulfill({ json: {
      campaigns: [{ code: 'AR-Q4', due_date: '2030-12-31' }],
      data: filtered.slice((pageNumber - 1) * 50, pageNumber * 50),
      meta: { page: pageNumber, total: filtered.length, totalPages: Math.max(1, Math.ceil(filtered.length / 50)) },
    } });
  });
}

test('FR-06 P042 shows assigned lines in the reviewer shell', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P042', info);
  await records(page, [row(1), row(2)]);
  await open(page, fixture);
  await expect(page.getByTestId('review-line-1')).toContainText('Reviewer fixture 1');
  await expect(page.getByText('2 lines, page 1 of 1')).toBeVisible();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p042/' + info.project.name + '.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('FR-06 P042 submits only visible eligible lines and preserves a rejected decision for retry', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P042D', info);
  const rows = [row(1), row(2), { ...row(3), appliedAt: '2030-01-01' }, { ...row(4), reviewer: 'person4' }];
  await records(page, rows);
  const writes = [];
  await page.route(decisions, route => {
    const body = route.request().postDataJSON();
    writes.push(body);
    if (writes.length === 1) return route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Please retry', correlationId: 'p042-retry' } } });
    for (const r of rows.filter(r => body.ids.includes(r.id))) r.decision = body.decision;
    return route.fulfill({ json: { data: { decided: body.ids.length, decision: body.decision } } });
  });
  await open(page, fixture);
  await expect(page.getByRole('button', { name: 'Certify PM of person3' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Revoke PM of person4' })).toBeDisabled();
  const select = id => page.getByRole('checkbox', { name: 'Select PM of person' + id });
  await select(1).check();
  await select(2).check();
  const bulk = page.getByRole('button', { name: 'Revoke selected (2)' });
  expect((await bulk.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await bulk.click();
  const dialog = page.getByRole('dialog');
  const note = dialog.getByRole('textbox');
  await note.fill('Remove expired access');
  await dialog.getByRole('button', { name: 'Mark to revoke' }).click();
  await expect(dialog.getByRole('alert')).toContainText('p042-retry');
  await expect(note).toHaveValue('Remove expired access');
  await dialog.getByRole('button', { name: 'Mark to revoke' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('myreview-notice')).toContainText('2 line(s)');
  expect(writes).toEqual(Array(2).fill({ ids: [1, 2], decision: 'REVOKE', comment: 'Remove expired access' }));
  await expect(page.getByTestId('review-line-1')).toHaveCount(0);
});

test('FR-06 P042 clamps pages, clears off-page selections and restores the decision filter', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P042P', info);
  const rows = Array.from({ length: 51 }, (_, index) => row(index + 1));
  rows[0].decision = 'CERTIFY';
  await records(page, rows);
  await open(page, fixture, 'ITADM', '?decision=ALL&page=90');
  await expect(page.getByText('51 lines, page 2 of 2')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Select PM of person51' }).check();
  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(page.getByRole('button', { name: 'Certify selected (0)' })).toBeDisabled();
  const phone = page.viewportSize().width < 768;
  const filters = page.getByRole('button', { name: 'Filters', exact: true });
  if (phone) await filters.click();
  await page.getByRole('combobox', { name: 'Decision' }).selectOption('CERTIFY');
  if (phone) {
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(filters).toBeFocused();
  }
  await page.reload();
  await expect(page.getByText('1 lines, page 1 of 1')).toBeVisible();
  await page.route(decisions, route => route.fulfill({ json: { data: { decided: 1 } } }));
  const write = page.waitForRequest(r => r.url().endsWith('/access-reviews/decisions'));
  await page.getByRole('button', { name: 'Certify PM of person1' }).click();
  expect((await write).postDataJSON()).toEqual({ ids: [1], decision: 'CERTIFY' });
  await expect(page.getByTestId('myreview-notice')).toContainText('1 line certified.');
});

test('AC-04 P042 handles empty, offline, denied and flag-off states for menu and direct link', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P042A', info);
  await page.route(mine, route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Unavailable', correlationId: 'p042-offline' } } }));
  await open(page, fixture);
  await expect(page.getByTestId('correlation-id')).toHaveText('p042-offline');
  await page.unroute(mine);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Nothing to review' })).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
  const denied = await page.context().newPage();
  await open(denied, fixture, 'EMP');
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).locator('a[href="' + path + '"]')).toHaveCount(0);
  const flag = await request.patch('/api/v1/core/feature-flags/ff.iam.p0205', { headers: fixture.headers(), data: {
    scope: { level: 'company', companyId: fixture.id }, enabled: false, reason: 'Verify reviewer worklist visibility',
  } });
  expect(flag.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
});
