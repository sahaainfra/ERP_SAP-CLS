import { expect, test } from '@playwright/test';
import { api, company, jpeg, noOverflow, open, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

const path = '/hse/incident-report';

test('Site supervisor opens Report Incident', async ({ browser, request }, info) => {
  const c = await company(request, 'I555' + info.project.name[0].toUpperCase());
  const s = world(c, 'report-' + info.project.name, [['cs', 'CSUP']]);
  const { page } = await open(browser, info, c, 'CSUP', s.u('cs'), path);
  const send = page.getByTestId('hse-inc-send');
  await expect(send).toBeDisabled();
  await page.getByTestId('hse-project').selectOption(String(s.A));
  await page.getByTestId('hse-site').selectOption(String(s.site));
  await page.getByTestId('hse-inc-when').fill('2026-01-05T09:15');
  await page.getByTestId('hse-inc-what').fill('A worker slipped on wet concrete.');
  await expect(send).toBeEnabled();
  await noOverflow(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: evidence('docs/erp/screenshots/p555/' + info.project.name + '.png'), fullPage: true });
  const href = 'a[href="' + path + '"]';
  await expect((await menu(page)).locator(href)).toHaveCount(1);
  const denied = (await open(browser, info, c, 'STOREMGR', 'store', path)).page;
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).locator(href)).toHaveCount(0);
  await api(request, c, 'SYSADM', 'admin', 'patch', '/core/feature-flags/ff.hse.p1903', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Check incident report rollout',
  });
  await page.goto(path);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator(href)).toHaveCount(0);
});

test('Reporter recovers options and evidence without duplicating the incident', async ({ browser, request }, info) => {
  const c = await company(request, 'R555' + info.project.name[0].toUpperCase());
  const s = world(c, 'recover-' + info.project.name, [['he', 'HSEE']]);
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  const lookup = '**/api/v1/hse/incidents/options*';
  await page.route(lookup, route => route.fulfill({ json: { data: { projects: [], sites: [], locations: [], types: [] } } }));
  await page.reload();
  await expect(page.getByText('No projects are available for reporting an incident.')).toBeVisible();
  const send = page.getByTestId('hse-inc-send');
  await expect(send).toBeDisabled();
  await page.unroute(lookup);
  await page.reload();
  const description = page.getByTestId('hse-inc-what');
  await description.fill('Synthetic incident recovery check');
  await page.route(lookup, route => route.fulfill({ status: 400, json: { error: { message: 'Lookup unavailable' } } }));
  await page.getByTestId('hse-project').selectOption(String(s.A));
  const error = page.getByTestId('error-state');
  await expect(error).toBeVisible();
  await page.unroute(lookup);
  await error.getByRole('button').click();
  await expect(description).toHaveValue('Synthetic incident recovery check');
  await page.getByTestId('hse-site').selectOption(String(s.site));
  await page.getByTestId('hse-inc-class').selectOption('LTI');
  await send.click();
  await expect(page.getByTestId('hse-inc-lost')).toBeFocused();
  await page.getByTestId('hse-inc-type').selectOption('NEAR_MISS');
  const person = page.getByTestId('hse-inc-person');
  await person.fill(' X');
  await send.click();
  await expect(page.getByTestId('hse-inc-error')).toBeVisible();
  await expect(description).toBeEnabled();
  await expect(description).toHaveValue('Synthetic incident recovery check');
  await person.fill('Test reporter');
  const photo = page.getByTestId('hse-inc-photo');
  await photo.focus();
  await expect(photo).toBeFocused();
  expect((await send.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await photo.setInputFiles({ name: 'site.jpg', mimeType: 'image/jpeg', buffer: jpeg('site') });

  const keys = [];
  await page.route('**/api/v1/hse/incidents', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    keys.push(route.request().headers()['idempotency-key']);
    if (keys.length > 1) return route.continue();
    expect((await route.fetch()).status()).toBe(201);
    await route.abort();
  });
  const photos = '**/api/v1/hse/incidents/*/photos';
  let linkKey;
  await page.route(photos, async route => {
    linkKey = route.request().headers()['idempotency-key'];
    expect((await route.fetch()).ok()).toBeTruthy();
    await route.abort();
  });
  await send.click();
  const failure = page.getByTestId('hse-inc-error');
  await expect(failure).toBeVisible();
  await expect(failure.locator('..')).toBeFocused();
  await expect(description).toBeDisabled();
  await expect(description).toHaveValue('Synthetic incident recovery check');
  const interrupted = page.waitForEvent('requestfailed', req => req.url().endsWith('/photos'));
  await send.click();
  await interrupted;
  await expect(page.getByText(/was saved. Retry to finish attaching the evidence/)).toBeVisible();
  await page.unroute(photos);
  const replay = page.waitForRequest(req => req.url().endsWith('/photos'));
  await send.click();
  expect((await replay).headers()['idempotency-key']).toBe(linkKey);
  await expect(page.getByTestId('hse-incident-object')).toHaveAttribute('data-state', 'REPORTED');
  await expect(page.getByTestId('hse-inc-lost-view')).toContainText('1 photo');
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
  const rows = await api(request, c, 'HSEE', s.u('he'), 'get', '/hse/incidents');
  expect(rows).toHaveLength(1);
});
