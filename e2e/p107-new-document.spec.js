import { expect, test } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';

const path = '/documents/new';
test.use({ serviceWorkers: 'block' });

test('P107 recovers the type list and preserves the registration draft', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P107', info);
  await page.addInitScript(actor => localStorage.setItem('erp.dev.identity', JSON.stringify(actor)), co.identity('SE'));
  await page.goto(path);
  const title = page.getByLabel('Title', { exact: true });
  const type = page.getByLabel('Document type');
  const register = page.getByRole('button', { name: 'Register and go on to the file' });
  await expect(register).toBeDisabled();
  await type.selectOption('DRAWING');
  await title.fill('AB');
  await expect(register).toBeDisabled();
  await title.fill('Bridge deck inspection');
  if (process.env.ROUTE_EVIDENCE) await page.screenshot({ path: process.env.ROUTE_EVIDENCE + '/' + info.project.name + '.png' });
  const types = '**/doc/types';
  await page.route(types, route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Types unavailable' } } }));
  await page.reload();
  await title.fill('Bridge deck inspection');
  const error = page.getByTestId('error-state');
  await expect(error).toContainText('Types unavailable');
  await page.unroute(types);
  await error.getByRole('button').click();
  await expect(title).toHaveValue('Bridge deck inspection');
  const response = await request.get('/api/v1/doc/types', { headers: co.headers('SE') });
  const dated = (await response.json()).data.types.find(item => item.hasValidity);
  await type.selectOption(dated.code);
  await expect(register).toBeDisabled();
  await page.getByLabel('Valid until').fill('2030-01-15');
  await type.selectOption('DRAWING');
  await expect(page.getByLabel('Valid until')).toHaveCount(0);
  await title.focus();
  await page.keyboard.press('Tab');
  await expect(type).toBeFocused();
  if (info.project.use.hasTouch) expect((await register.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  const endpoint = '**/doc/documents';
  let originalId;
  await page.route(endpoint, async route => {
    const saved = await route.fetch();
    expect(saved.ok(), await saved.text()).toBeTruthy();
    originalId = (await saved.json()).data.id;
    await route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Registration response unavailable' } } });
  });
  await register.click();
  await expect(page.getByRole('alert')).toContainText('Registration response unavailable');
  await expect(title).toHaveValue('Bridge deck inspection');
  await page.unroute(endpoint);
  await register.click();
  await expect(page.getByTestId('attach-revision')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('document')).toBe(String(originalId));
  const url = page.url();
  const doc = '**/doc/documents/' + new URL(url).searchParams.get('document');
  await page.route(doc, route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Document unavailable' } } }));
  await page.reload();
  await expect(error).toContainText('Document unavailable');
  await page.unroute(doc);
  await error.getByRole('button').click();
  await expect(page.getByTestId('attach-revision')).toBeVisible();
});

test('P107 respects menu, flag and revision checkout', async ({ page: allowed, browser, request }, info) => {
  const co = await isolatedCompany(request, 'G107', info);
  const res = await request.post('/api/v1/doc/documents', { headers: co.headers('SE', 'author'), data: { title: 'Deck inspection drawing', docType: 'DRAWING' } });
  expect(res.ok(), await res.text()).toBeTruthy();
  const { id } = (await res.json()).data;
  for (const role of ['EMP', 'DOC']) {
    // Start each role on the intended route with its own storage and shell.
    const page = role === 'EMP' ? await browser.newPage() : allowed;
    await page.addInitScript(actor => localStorage.setItem('erp.dev.identity', JSON.stringify(actor)), co.identity(role, 'other'));
    await page.goto(path + '?document=' + id);
    if (role === 'EMP') await expect(page.getByTestId('no-permission')).toBeVisible();
    else {
      await expect(page.getByRole('link', { name: 'Back to the document' })).toBeVisible();
      await expect(page.getByTestId('file-input')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Send for approval' })).toHaveCount(0);
    }
    await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(role === 'EMP' ? 0 : 1);
    if (page !== allowed) await page.close();
  }
  const flag = await request.patch('/api/v1/core/feature-flags/ff.eng.p0410', { headers: co.headers(), data: { scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Verify upload route' } });
  expect(flag.ok()).toBeTruthy();
  await allowed.goto(path);
  await expect(allowed.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(allowed)).locator('a[href="' + path + '"]')).toHaveCount(0);
});
