import { expect, test } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';

const path = '/documents/document';
test.use({ serviceWorkers: 'block' });

test('P106 document controller can discard a draft and retry a failed edit', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P106', info);
  const headers = co.headers('DOC');
  const title = 'Bridge inspection plan';
  const response = await request.post('/api/v1/doc/documents', { headers, data: { title, docType: 'DRAWING' } });
  expect(response.ok(), await response.text()).toBeTruthy();
  const { id } = (await response.json()).data;
  await page.addInitScript(actor => localStorage.setItem('erp.dev.identity', JSON.stringify(actor)), co.identity('DOC'));
  await page.goto(path + '?id=' + id);
  const edit = page.getByRole('button', { name: 'Change the details' });
  await edit.click();
  const form = page.getByRole('form', { name: 'Change the details' });
  const field = form.getByLabel('Title');
  const save = form.getByRole('button', { name: 'Save' });
  if (process.env.ROUTE_EVIDENCE) await page.screenshot({ path: process.env.ROUTE_EVIDENCE + '/' + info.project.name + '.png' });
  await expect(field).toBeFocused();
  if (info.project.use.hasTouch) expect((await save.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await field.fill('Discard this change');
  await form.getByRole('button', { name: 'Cancel' }).click();
  await edit.click();
  await expect(field).toHaveValue(title);
  await expect(save).toBeDisabled();
  await field.fill('  a  ');
  await expect(save).toBeDisabled();
  await field.fill('Updated bridge inspection plan');
  const endpoint = '**/api/v1/doc/documents/' + id;
  await page.route(endpoint, route => route.fulfill({ status: 503, json: { error: { message: 'Temporarily unavailable' } } }));
  await save.click();
  await expect(page.getByTestId('doc-error')).toBeVisible();
  await expect(field).toHaveValue('Updated bridge inspection plan');
  await page.unroute(endpoint);
  await save.click();
  await expect(page.getByTestId('doc-details')).toContainText('Updated bridge inspection plan');
  const read = await request.get('/api/v1/doc/documents/' + id, { headers });
  const document = (await read.json()).data;
  await edit.click();
  await field.fill('Local change');
  const remote = await request.patch('/api/v1/doc/documents/' + id, { headers: co.headers('DOC'), data: {
    title: 'Independently updated plan', version: document.version,
  } });
  expect(remote.ok(), await remote.text()).toBeTruthy();
  await save.click();
  await expect(page.getByTestId('doc-error')).toContainText('changed by someone else');
  await expect(field).toHaveValue('Local change');
  await form.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('doc-details')).toContainText('Independently updated plan');
  const locate = '**/doc/versions/' + document.draftVersionId;
  await page.route(locate, route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Version lookup unavailable' } } }));
  await page.goto(path + '?version=' + document.draftVersionId);
  const error = page.getByTestId('error-state');
  await expect(error).toContainText('Version lookup unavailable');
  await page.unroute(locate);
  await error.getByRole('button').click();
  await expect(page.getByTestId('doc-details')).toContainText('Independently updated plan');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('P106 document menu, empty route, restricted user and company flag', async ({ page: allowed, browser, request }, info) => {
  const co = await isolatedCompany(request, 'P106G', info);
  for (const role of ['EMP', 'AUD']) {
    // Start each role on the intended route with its own storage and shell.
    const page = role === 'EMP' ? await browser.newPage() : allowed;
    await page.addInitScript(actor => localStorage.setItem('erp.dev.identity', JSON.stringify(actor)), co.identity(role));
    await page.goto(path);
    if (role === 'EMP') await expect(page.getByTestId('no-permission')).toBeVisible();
    else await expect(page.getByRole('button', { name: 'Open the register' })).toBeVisible();
    await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(role === 'EMP' ? 0 : 1);
    if (page !== allowed) await page.close();
  }
  const res = await request.patch('/api/v1/core/feature-flags/ff.eng.p0410', { headers: co.headers(), data: {
    scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Check document access',
  } });
  expect(res.ok()).toBeTruthy();
  await allowed.goto(path);
  await expect(allowed.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(allowed)).locator('a[href="' + path + '"]')).toHaveCount(0);
});
