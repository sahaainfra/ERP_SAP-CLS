import { expect, test } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu, openSecondaryActions } from './shell-helpers.js';
import { readFile } from 'node:fs/promises';

const path = '/admin/formulas/shadow';
test.use({ serviceWorkers: 'block' });

async function open(page, company, url, role = 'SYSADM') {
  await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), company.identity(role));
  await page.goto(url);
}

async function makeVersions(request, company) {
  const code = 'boq.p025_' + company.id;
  const post = async (endpoint, data, role = 'SYSADM') => {
    const response = await request.post('/api/v1/core/' + endpoint, { headers: company.headers(role, 'tester-' + role), data });
    expect(response.ok(), await response.text()).toBeTruthy();
    return (await response.json()).data;
  };
  const reason = 'Synthetic comparison fixture';
  await post('formulas', { code, ownerModule: 'boq', financial: false, reason, description: 'Quantity times rate',
    expression: 'amount = round(quantity * rate, 2)', inputs: [{ name: 'quantity', type: 'quantity' }, { name: 'rate', type: 'rate' }],
    outputs: [{ name: 'amount', type: 'money' }], roundingPolicy: 'half_up', effectiveFrom: new Date(Date.now() + 19800000).toISOString().slice(0, 10),
    tests: [{ inputs: { quantity: '1', rate: '2' }, expect: { amount: '2.00' } }] });
  const activation = await post('formulas/' + code + '/versions/1/activation-requests', { reason });
  await post('change-requests/' + activation.id + '/act', { action: 'approve', comment: reason }, 'PCMGR');
  await post('formulas/' + code + '/versions', { expression: 'amount = round(quantity * rate, 0)', reason });
  return code;
}

test('P025 invalid cases stay in the draft and mark the field', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P025', info);
  const code = await makeVersions(request, company);
  await open(page, company, path + '?code=' + code + '&candidate=2');
  const cases = page.getByTestId('cmp-cases');
  const submit = page.getByRole('button', { name: 'Compare', exact: true });
  await expect(submit).toBeEnabled();
  await openSecondaryActions(page);
  expect((await page.getByRole('link', { name: 'Back to the registry' }).boundingBox()).height).toBeGreaterThanOrEqual(44);
  if (page.viewportSize().width < 600) await page.keyboard.press('Escape');
  await expect(page.getByTestId('live-empty')).toBeVisible();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p025/form-' + info.project.name + '.png') });
  await cases.fill('[null]');
  let posts = 0;
  page.on('request', r => { if (r.url().endsWith('/compare')) posts++; });
  await submit.click();
  await expect(cases).toHaveAttribute('aria-invalid', 'true');
  await expect(cases).toBeFocused();
  expect(posts).toBe(0);
  await expect(cases).toHaveValue('[null]');
  const recent = page.getByLabel('Recent real calculations', { exact: false });
  await recent.fill('0');
  await cases.fill('[]');
  await submit.click();
  await expect(page.getByText('Enter at least one sample case or include recent calculations.')).toBeVisible();
  expect(posts).toBe(0);
  const draft = '[{"quantity":"1","rate":"1.25"},{"quantity":"1","rate":"2"}]';
  await cases.fill(draft);
  let release;
  const delay = new Promise(resolve => { release = resolve; });
  await page.route('**/formulas/*/compare', async route => {
    await delay;
    await route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Comparison unavailable', correlationId: 'p025-retry' } } });
  }, { times: 1 });
  await submit.click();
  await expect(page.getByRole('button', { name: 'Comparing...' })).toBeDisabled();
  release();
  await expect(page.getByRole('alert')).toContainText('p025-retry');
  await expect(cases).toHaveValue(draft);
  await expect(recent).toHaveValue('0');
  expect((await submit.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await submit.click();
  await expect(page.getByTestId('cmp-identical')).toHaveText('1');
  await expect(page.getByTestId('cmp-differing')).toHaveText('1');
  await expect(page.getByTestId('case-1')).toContainText('0.25');
  await page.screenshot({ path: evidence('docs/erp/screenshots/p025/result-' + info.project.name + '.png'), fullPage: true });
  const downloaded = page.waitForEvent('download');
  const audit = page.waitForResponse(r => r.url().endsWith('/core/audit/export-log') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe('shadow-comparison.csv');
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv).toBe('Case,Inputs,Field,v1,v2,Difference\r\n1,"{""quantity"":""1"",""rate"":""1.25""}",amount,1.25,1.00,0.25\r\n2,"{""quantity"":""1"",""rate"":""2""}",,,,\r\n');
  const logged = await audit;
  expect(logged.ok()).toBeTruthy();
  expect(logged.request().postDataJSON()).toMatchObject({ report: 'shadow-comparison.csv', rows: 2, sensitive: true });
  await page.getByTestId('cmp-candidate').selectOption('1');
  await expect(submit).toBeDisabled();
  await expect(page.getByTestId('cmp-result')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Export CSV' })).toHaveCount(0);
  expect(posts).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

});

test('P025 formula versions, direct links and navigation follow role and flag', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P025R', info);
  for (const role of ['SYSADM', 'PCMGR', 'PM']) {
    const tab = await page.context().newPage();
    await open(tab, company, path + '?code=boq.line_amount&candidate=99', role);
    if (role === 'PM') await expect(tab.getByTestId('no-permission')).toBeVisible();
    else {
      await expect(tab.getByTestId('cmp-code')).toHaveValue('boq.line_amount');
      await expect(tab.getByRole('button', { name: 'Compare', exact: true })).toBeDisabled();
      await expect(tab.getByTestId('cmp-candidate').locator('option[value="1"]')).toHaveCount(1);
      await tab.getByTestId('cmp-candidate').selectOption('1');
      await expect(tab.getByTestId('live-empty')).toBeVisible();
      await openSecondaryActions(tab);
      await expect(tab.getByRole('link', { name: 'Back to the registry' })).toHaveAttribute('href', '/admin/formulas');
    }
    await expect((await menu(tab)).locator('a[href="' + path + '"]')).toHaveCount(role === 'PM' ? 0 : 1);
    await tab.close();
  }
  const flag = await request.patch('/api/v1/core/feature-flags/ff.core.p0106', { headers: company.headers(), data: {
    scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Verify shadow report company access',
  } });
  expect(flag.ok()).toBeTruthy();
  await open(page, company, path);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
});

test('P025 empty registry, live summary and late comparison response', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P025L', info);
  const code = await makeVersions(request, company);
  const list = '**/core/formulas?**';
  await page.route(list, route => route.fulfill({ json: { data: [], meta: { total: 0 } } }));
  await open(page, company, path);
  await expect(page.getByText('No formulas are registered.')).toBeVisible();
  const submit = page.getByRole('button', { name: 'Compare', exact: true });
  await expect(submit).toBeDisabled();
  await page.unroute(list);
  await page.route('**/shadow-summary?candidate=2', route => route.fulfill({ json: { data: {
    code, runs: 3, differing: 1, errors: 0, latestDifferences: [
      { id: 7, inputs: { quantity: '1', rate: '1.25' }, baseline: { amount: '1.25' }, candidate: { amount: '1.00' } },
    ],
  } } }));
  await page.goto(path + '?code=' + code);
  await expect(page.getByTestId('cmp-baseline')).toHaveValue('1');
  await expect(page.getByTestId('cmp-candidate')).toHaveValue('2');
  await expect(page.getByTestId('live-summary')).toContainText('3 real calculation');
  await expect(page.getByRole('table', { name: /latest differences/i })).toContainText('1.25');
  let release;
  const delay = new Promise(resolve => { release = resolve; });
  await page.route('**/formulas/*/compare', async route => {
    await delay;
    await route.continue();
  }, { times: 1 });
  await submit.click();
  await expect(page.getByRole('button', { name: 'Comparing...' })).toBeDisabled();
  await page.getByTestId('cmp-code').selectOption('tax.gst_split');
  const completed = page.waitForResponse(r => r.url().endsWith('/compare'));
  release();
  const previous = await completed;
  expect((await previous.json()).data.code).toBe(code);
  await expect(page.getByTestId('cmp-result')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Export CSV' })).toHaveCount(0);
  await expect(submit).toBeDisabled();
});
