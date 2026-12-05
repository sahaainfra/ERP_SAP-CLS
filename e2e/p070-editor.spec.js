import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';

test.use({ serviceWorkers: 'block' });
const path = '/admin/workflows/editor';

async function fixture(request, info) {
  const co = await isolatedCompany(request, 'ED70', info);
  const res = await request.post('/api/v1/workflow/definitions/draft', { headers: co.headers(), data: { docType: 'ENG_SAMPLE_DOC' } });
  expect(res.status()).toBe(201);
  return { co, draft: (await res.json()).data };
}

async function open(page, identity, url) {
  await page.addInitScript(actor => localStorage.setItem('erp.dev.identity', JSON.stringify(actor)), identity);
  await page.goto(url);
}

test('FR-01 P070 preserves checklist typing and retries a failed save', async ({ page, request }, info) => {
  const { co, draft } = await fixture(request, info);
  await open(page, co.identity(), path + '?id=' + draft.id);
  const form = page.getByRole('form', { name: 'Definition' });
  const checklist = form.getByLabel(/Checklist \(one item per line\)/).first();
  await expect(checklist).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  if (process.env.ROUTE_EVIDENCE) await page.screenshot({ path: process.env.ROUTE_EVIDENCE + '/' + info.project.name + '.png' });
  await checklist.fill('');
  await checklist.pressSequentially('Check drawing');
  await checklist.press('Enter');
  await checklist.pressSequentially('Check dimensions');
  await expect(checklist).toHaveValue('Check drawing\nCheck dimensions');
  const url = '**/workflow/definitions/' + draft.id;
  await page.route(url, route => route.fulfill({ status: 503, json: { error: { code: 'SERVICE_UNAVAILABLE', message: 'Save unavailable' } } }), { times: 1 });
  const save = form.getByRole('button', { name: 'Save draft', exact: true });
  await save.click();
  await expect(page.getByRole('alert').filter({ hasText: 'Save unavailable' })).toBeFocused();
  await expect(checklist).toHaveValue('Check drawing\nCheck dimensions');
  await save.click();
  await expect(page.getByTestId('we-notice')).toContainText('Saved');
  const saved = await request.get('/api/v1/workflow/definitions/' + draft.id, { headers: co.headers() });
  expect((await saved.json()).data.steps[0].checklist).toEqual(['Check drawing', 'Check dimensions']);
  const version = page.getByRole('combobox', { name: 'Version', exact: true });
  await page.route('**/definitions/*/compare/*', route => route.fulfill({ status: 503, json: { error: { code: 'SERVICE_UNAVAILABLE', message: 'Comparison unavailable' } } }));
  await version.selectOption({ index: 1 });
  const compareError = page.getByTestId('error-state').filter({ hasText: 'Could not compare versions' });
  await expect(compareError).toBeVisible();
  await page.unroute('**/definitions/*/compare/*');
  await compareError.getByRole('button').click();
  await expect(page.getByRole('region', { name: 'Differences' })).toBeVisible();
  if (info.project.use.hasTouch) expect((await save.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('FR-01 P070 validates activation and recovers a concurrent edit without overwriting it', async ({ page, request }, info) => {
  const { co, draft } = await fixture(request, info);
  const apiPath = '/api/v1/workflow/definitions/' + draft.id;
  await open(page, co.identity(), path + '?id=' + draft.id);
  const name = page.getByRole('form', { name: 'Definition' }).getByRole('textbox', { name: 'Name', exact: true }).first();
  await expect(name).toHaveValue(draft.name);
  await name.fill('');
  await page.getByRole('button', { name: 'Save and request activation' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Request activation', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.workflow-editor .state-error')).toBeFocused();
  const get = async () => (await (await request.get(apiPath, { headers: co.headers() })).json()).data;
  expect((await get()).rowVersion).toBe(draft.rowVersion);
  await name.fill('Local review chain');
  const { docType, steps, settings } = draft;
  const result = await request.put(apiPath, { headers: co.headers('SYSADM', 'second-maker'), data: {
    version: draft.rowVersion, definition: { docType, steps, settings, name: 'Concurrent review chain' },
  } });
  expect(result.status()).toBe(200);
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.locator('.workflow-editor .state-error')).toContainText('changed by someone else');
  await expect(name).toHaveValue('Local review chain');
  const reload = page.getByRole('button', { name: 'Reload latest version', exact: true });
  await reload.click();
  await page.keyboard.press('Escape');
  await expect(name).toHaveValue('Local review chain');
  await reload.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reload latest version' }).click();
  await expect(name).toHaveValue('Concurrent review chain');
  expect((await get()).status).toBe('DRAFT');
  await page.getByRole('button', { name: 'Delete this draft' }).click();
  await page.keyboard.press('Escape');
  await expect(name).toHaveValue('Concurrent review chain');
  await page.getByRole('button', { name: 'Delete this draft' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === '/admin/workflows');
  expect((await request.get(apiPath, { headers: co.headers() })).status()).toBe(404);
});

test('AC-04 P070 checks the empty editor, role menu, read-only draft and company flag', async ({ browser, page, request }, info) => {
  const { co, draft } = await fixture(request, info);
  await open(page, co.identity('PROCMGR'), path);
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
  await page.goto(path + '?id=' + draft.id);
  await expect(page.getByRole('form', { name: 'Definition' }).getByRole('textbox').first()).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save draft' })).toHaveCount(0);
  const restricted = await browser.newPage({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport, hasTouch: info.project.use.hasTouch });
  try {
    await open(restricted, co.identity('SK'), path + '?id=' + draft.id);
    await expect(restricted.getByTestId('no-permission')).toBeVisible();
    await expect((await menu(restricted)).locator('a[href="' + path + '"]')).toHaveCount(0);
  } finally {
    await restricted.close();
  }
  const off = await request.patch('/api/v1/core/feature-flags/ff.eng.p0401', { headers: co.headers(), data: {
    scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Verify editor availability',
  } });
  expect(off.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
});

test('AC-03 P070 populated maker form passes the accessibility scan', async ({ page, request }, info) => {
  const { co, draft } = await fixture(request, info);
  await open(page, co.identity(), path + '?id=' + draft.id);
  await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeEnabled();
  await page.evaluate(readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8'));
  const findings = await page.evaluate(async () => {
    const result = await window.axe.run('.workflow-editor', {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    });
    return result.violations.filter(v => ['critical', 'serious'].includes(v.impact)).map(v => ({ id: v.id, nodes: v.nodes.map(node => node.target) }));
  });
  expect(findings).toEqual([]);
});
