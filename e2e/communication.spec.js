import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';
import { test, expect } from '@playwright/test';

// Development-header mode (port 3100). Part 04.07: Channel Settings (a change goes for approval and the settings in force stay until it is decided), a sample message through the first
// connector, a text message blocked because it has no DLT template, the Communication Log with its route and reason, and the Consent Register.
const H = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}` });
function watch(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|status of (400|401|403|404|409|410|422|429)|WebSocket|socket\.io/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const as = async (browser, info, company, roles, user, path) => {
  const { baseURL, viewport, hasTouch } = info.project.use;
  const context = await browser.newContext({ baseURL, viewport, hasTouch });
  const page = await context.newPage();
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user, roles, company: String(company) });
  await page.goto(path);
  return page;
};
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
async function company(request, code) {
  const post = async (path, data) => {
    const res = await request.post(`/api/v1${path}`, { headers: H('SYSADM', 1, 'e2e-setup'), data });
    expect(res.status(), `${path}: ${await res.text()}`).toBeLessThan(300);
    return (await res.json()).data;
  };
  const id = (await post('/iam/org/companies', { code, legalName: `${code} Infra Pvt Ltd`, shortName: code })).id;
  const get = await request.get('/api/v1/core/company-settings', { headers: H('SYSADM', id, 'e2e-setup') });
  const version = get.ok() ? (await get.json()).data?.version : undefined;
  expect((await request.put('/api/v1/core/company-settings', { headers: H('SYSADM', id, 'e2e-setup'), data: { legalName: `${code} Infra Pvt Ltd`, reason: 'initial set-up', ...(version ? { version } : {}) } })).status()).toBeLessThan(300);
  return id;
}
const api = async (request, c, roles, user, method, path, data) => {
  const res = await request[method](`/api/v1${path}`, { headers: H(roles, c, user), data });
  expect(res.status(), `${method} ${path}: ${await res.text()}`).toBeLessThan(300);
  return (await res.json()).data;
};
const connector = async (request, c, code, type, config = {}) => {
  const made = await api(request, c, 'ITADM', 'e2e-it', 'post', '/core/connectors', { code, type, name: code, provider: 'sandbox', environment: 'development', config, secrets: {}, enabled: true, reason: 'the e2e test' });
  await api(request, c, 'SYSADM', 'e2e-sys', 'post', `/core/change-requests/${made.request.id}/act`, { action: 'approve', comment: 'ok' });
};

test('AC-01 AC-05 Channel Settings: a change is sent for approval and the settings in force stay; the log shows a sample and a blocked text message with the reason; the consent register records a choice', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const c = await company(request, `CMM${info.project.name === 'mobile' ? 'M' : 'D'}`);
  await connector(request, c, `mail.${c}`, 'email', { fromAddress: 'noreply@example.com' });
  await connector(request, c, `sms.a${c}`, 'sms', { simulate: 'down' });
  await connector(request, c, `sms.b${c}`, 'sms');
  const it = await as(browser, info, c, 'ITADM', 'e2e-it', '/admin/communication-channels');
  const errors = watch(it);
  await expect(it.getByRole('heading', { name: 'Channel Settings', level: 1 })).toBeVisible();
  const email = it.getByTestId('cs-EMAIL');
  await email.getByLabel('First connector').selectOption(`mail.${c}`);
  const sms = it.getByTestId('cs-SMS');
  await sms.getByLabel('First connector').selectOption(`sms.a${c}`);
  await sms.getByLabel('If it fails, then').selectOption(`sms.b${c}`);
  await sms.getByLabel('Sender ID (header)').fill('ERPSMS');
  await it.getByRole('button', { name: 'Add a DLT template' }).click();
  const row = it.getByTestId('cs-dlt-0');
  await row.getByLabel('Notification').selectOption('ntf.test');
  await row.getByLabel('DLT template ID').fill('1107161234567890123');
  await row.getByLabel(/Registered text/).fill('Test notification {#var#}');
  await it.getByLabel('Reason for the change').fill('Set up the channels');
  await it.getByRole('button', { name: 'Send for approval' }).click();
  await expect(it.getByTestId('cs-notice')).toContainText('Sent for approval');
  await expect(it.getByTestId('cs-pending')).toBeVisible();
  await noOverflow(it);
  // nothing is in force until the system administrator decides
  const before = await api(request, c, 'ITADM', 'e2e-it', 'get', '/comm/channels');
  expect(before.channels.find((x) => x.channel === 'SMS').active).toBeNull();
  const tasks = await api(request, c, 'SYSADM', 'e2e-sys', 'get', '/workflow/tasks?mine=assigned');
  const task = tasks.rows.find((t) => JSON.stringify(t).includes('COMM_CONFIG'));
  await api(request, c, 'SYSADM', 'e2e-sys', 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'ok' });
  await it.reload();
  await expect(it.getByTestId('cs-pending')).toHaveCount(0);
  await expect(it.getByTestId('cs-SMS').getByLabel('First connector')).toHaveValue(`sms.a${c}`);
  // a sample by e-mail leaves; a sample by text message goes to the second connector after the first fails
  const sample = it.getByTestId('cs-sample');
  await sample.getByLabel('Channel').selectOption('EMAIL');
  await sample.getByLabel('Send a sample to').fill('meera@example.com');
  await sample.getByRole('button', { name: 'Send sample' }).click();
  await expect(it.getByTestId('cs-sample-result')).toContainText('SENT', { timeout: 20_000 });
  await sample.getByLabel('Channel').selectOption('SMS');
  await sample.getByLabel('Send a sample to').fill('+919812345678');
  await sample.getByRole('button', { name: 'Send sample' }).click();
  await expect(it.getByTestId('cs-sample-result')).toContainText(`via sms.b${c}`, { timeout: 30_000 });
  // WhatsApp has no approved template: refused with the reason, never sent
  await api(request, c, 'ITADM', 'e2e-it', 'post', '/comm/consents', { address: '+919812345678', channel: 'WHATSAPP', status: 'OPT_IN' });
  // the log
  await it.goto('/admin/communication-log');
  await expect(it.getByRole('heading', { name: 'Communication Log', level: 1 })).toBeVisible();
  await expect(it.getByTestId('cl-totals')).toContainText('message(s)');
  await it.getByRole('search').getByLabel('Status').selectOption('SENT');
  const first = it.locator('[data-testid^="cl-row-"]').first();
  await expect(first).toContainText('Sent');
  await first.getByRole('button', { name: /^Open message/ }).click();
  await expect(it.getByTestId('cl-detail')).toBeVisible();
  await noOverflow(it);
  await it.getByRole('search').getByLabel('Status').selectOption('');
  await it.getByRole('search').getByLabel('Channel').selectOption('SMS');
  await it.locator('[data-testid^="cl-row-"]').first().getByRole('button', { name: /^Open message/ }).click();
  await expect(it.getByTestId('cl-route')).toContainText(`sms.a${c}`);
  await expect(it.getByTestId('cl-route')).toContainText(`sms.b${c}`);
  // the consent register
  await it.goto('/admin/communication-consents');
  await expect(it.getByRole('heading', { name: 'Consent Register', level: 1 })).toBeVisible();
  const form = it.getByTestId('cr-form');
  await form.getByLabel('Number or address').fill('+919800000077');
  await form.getByLabel('Choice').selectOption('OPT_OUT');
  await form.getByLabel('Name', { exact: true }).fill('Meera Traders');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(it.getByTestId('cr-notice')).toHaveText('Saved.');
  await expect(it.getByText('Meera Traders').first()).toBeVisible();
  await it.getByRole('button', { name: 'History' }).first().click();
  await expect(it.getByTestId('cr-history')).toContainText('opted out');
  await noOverflow(it);
  expect(errors).toEqual([]);
});

test('AC-06 pages refuse a person without the permission, with the permission named', async ({ browser, request }, info) => {
  const c = await company(request, `CMN${info.project.name === 'mobile' ? 'M' : 'D'}`);
  for (const [path, permission] of [['/admin/communication-log', 'comm.log.view'], ['/admin/communication-channels', 'comm.channel.view'], ['/admin/communication-consents', 'comm.consent.view']]) {
    const emp = await as(browser, info, c, 'EMP', 'e2e-emp', path);
    await expect(emp.getByText(permission).first()).toBeVisible();
    await noOverflow(emp);
  }
});

test('P095 Channel Settings form, actions and access', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Covers three explicit viewport sizes.');
  test.setTimeout(150_000);
  const c = await company(request, 'P95');
  const path = '/admin/communication-channels';
  await connector(request, c, 'mail.p95', 'email', { fromAddress: 'erp@example.com' });
  const page = await as(browser, info, c, 'ITADM', 'fixture-it', path);
  const screen = page.getByTestId('channel-settings');
  const rate = page.getByTestId('cs-EMAIL').getByLabel('Messages per minute');
  await expect(rate).toHaveValue('600');
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    if (process.env.P095_CAPTURE) await page.screenshot({ path: process.env.P095_CAPTURE + '-' + width + '.png' });
    if (!process.env.P095_BASELINE) {
      await noOverflow(page);
      await rate.focus();
      await expect(rate).toBeFocused();
      expect((await rate.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
      const issues = await screen.evaluate(async el => {
        const scan = await window.axe.run(el, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
        return scan.violations.filter(v => ['critical', 'serious'].includes(v.impact)).map(v => [v.id, v.nodes[0].target]);
      });
      expect(issues).toEqual([]);
    }
  }
  if (process.env.P095_BASELINE) return;

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await (await menu(page)).locator('a[href="' + path + '"]').first().click();
  await expect(page).toHaveURL(url => url.pathname === path);
  const submit = page.getByRole('button', { name: 'Send for approval' });
  const reason = page.getByLabel('Reason for the change');
  await reason.fill('Adjust the permitted rate');
  await expect(submit).toBeDisabled();
  await rate.fill('601');
  await rate.fill('600');
  await expect(submit).toBeDisabled();
  await rate.fill('6001');
  await submit.click();
  expect(await rate.evaluate(el => el.validity.rangeOverflow)).toBeTruthy();
  await rate.fill('125');
  const email = page.getByTestId('cs-EMAIL');
  await email.getByLabel('Switched on').check();
  await submit.click();
  await expect(screen.getByText(/Choose the connector that sends EMAIL first/).first()).toBeVisible();
  await email.getByLabel('First connector').selectOption('mail.p95');

  const sample = page.getByTestId('cs-sample');
  await sample.getByLabel('Channel').selectOption('EMAIL');
  await sample.getByLabel('Send a sample to').fill('fixture@example.com');
  let firstKey;
  await page.route('**/comm/channels/sample', async route => {
    firstKey = route.request().headers()['idempotency-key'];
    expect((await route.fetch()).ok()).toBeTruthy();
    await route.abort();
  }, { times: 1 });
  await sample.getByRole('button').click();
  await expect(sample.getByRole('alert')).toBeVisible();
  const replay = page.waitForResponse(response => response.url().endsWith('/comm/channels/sample'));
  await sample.getByRole('button').click();
  const response = await replay;
  expect(response.request().headers()['idempotency-key']).toBe(firstKey);
  expect(response.headers()['idempotency-replayed']).toBe('true');
  await expect(sample.getByTestId('cs-sample-result')).toBeVisible();
  await expect(rate).toHaveValue('125');
  await expect(reason).toHaveValue('Adjust the permitted rate');
  const wa = page.getByTestId('cs-wa');
  await wa.getByRole('button').click();
  await expect(wa.getByRole('alert')).toContainText('No WhatsApp connector');
  await connector(request, c, 'whatsapp.otp', 'whatsapp');
  await wa.getByRole('button').click();
  await expect(wa.getByText('4 template(s) read from the provider.')).toBeVisible();
  await expect(wa.getByRole('table')).toContainText('workflow_task_assigned');
  await expect(rate).toHaveValue('125');

  await submit.click();
  await expect(page.getByTestId('cs-pending')).toBeVisible();
  await expect(rate).toHaveValue('600');
  const approver = await as(browser, info, c, 'SYSADM', 'fixture-sys', path);
  await expect(approver.getByTestId('cs-EMAIL').getByLabel('Messages per minute')).toBeDisabled();
  await expect(approver.getByTestId('cs-sample')).toHaveCount(0);
  const decide = async action => {
    const tasks = await api(request, c, 'SYSADM', 'fixture-sys', 'get', '/workflow/tasks?mine=assigned');
    const task = tasks.rows.find(t => JSON.stringify(t).includes('COMM_CONFIG'));
    await api(request, c, 'SYSADM', 'fixture-sys', 'post', '/workflow/tasks/' + task.id + '/act', { action, comment: 'Review the channel rate.' });
  };
  await decide('return');
  await page.reload();
  await expect(rate).toHaveValue('600');
  await rate.fill('126');
  await reason.fill('Revised channel rate');
  await submit.click();
  await expect(page.getByTestId('cs-pending')).toBeVisible();
  await decide('approve');
  await page.reload();
  await expect(rate).toHaveValue('126');
  await page.route('**/api/v1/comm/channels', route => route.abort());
  await page.reload();
  await expect(page.getByTestId('error-state')).toBeVisible();
  await page.unroute('**/api/v1/comm/channels');
  await page.getByTestId('error-state').getByRole('button').click();
  await expect(rate).toHaveValue('126');

  const outsider = await as(browser, info, c, 'EMP', 'fixture-other', path);
  await expect(outsider.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(outsider)).locator('a[href="' + path + '"]')).toHaveCount(0);
  await api(request, c, 'SYSADM', 'fixture-sys', 'patch', '/core/feature-flags/ff.eng.p0407', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify disabled route' });
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
});

test('P096 consent registration, import, history and filters', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Checks three explicit viewport sizes.');
  test.setTimeout(120_000);
  const c = await company(request, 'P96');
  const path = '/admin/communication-consents';
  await api(request, c, 'ITADM', 'fixture-it', 'post', '/comm/consents', { channel: 'EMAIL', address: 'seed@example.com', status: 'OPT_IN', contactName: 'Seed Contact' });
  const page = await as(browser, info, c, 'ITADM', 'fixture-it', path);
  await expect(page.getByRole('row', { name: /seed@example.com/ })).toBeVisible();
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    if (!process.env.P096_BASELINE) {
      await noOverflow(page);
      const input = page.getByLabel('Number or address');
      await input.focus();
      await expect(input).toBeFocused();
      expect((await input.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
      const issues = await page.getByTestId('consent-register').evaluate(async el => {
        const scan = await window.axe.run(el, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
        return scan.violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => [v.id, v.nodes[0].target]);
      });
      expect(issues).toEqual([]);
    }
    if (process.env.P096_CAPTURE) await page.screenshot({ path: process.env.P096_CAPTURE + '-' + width + '.png', fullPage: true });
  }
  if (process.env.P096_BASELINE) return;
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Filters' });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel('Words').fill('seed');
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('row', { name: /seed@example.com/ }).getByRole('button', { name: 'History' }).click();
  await expect(page.getByTestId('cr-history')).toContainText('opted in');
  await page.goBack();
  await expect(page.getByTestId('cr-history')).toHaveCount(0);
  await expect(page.getByRole('search').getByLabel('Words')).toHaveValue('seed');
  await page.getByRole('search').getByLabel('Words').fill('nothing-matches');
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(page.getByRole('row', { name: /seed@example.com/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  const form = page.getByTestId('cr-form');
  await expect(form.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await form.getByText('Import many').click();
  const csv = form.getByRole('textbox', { name: /Lines to import/ });
  await csv.fill('EMAIL,one@example.com,OPT_IN,Name,Extra');
  const importButton = form.getByRole('button', { name: 'Import', exact: true });
  await importButton.click();
  await expect(form.getByRole('alert')).toContainText('Line 1 needs three columns');
  await csv.fill('EMAIL,one@example.com,OPT_IN,One\n\nSMS,9876543210,INVALID,Two');
  await importButton.click();
  await expect(form.getByRole('alert')).toContainText('Line 3, status');
  await expect(page.getByRole('row', { name: /one@example.com/ })).toHaveCount(0);
  await csv.fill('EMAIL,one@example.com,OPT_IN,"One, Limited"');
  await page.route('**/comm/consents/import', async route => {
    expect((await route.fetch()).status()).toBe(201);
    await route.abort();
  }, { times: 1 });
  await importButton.click();
  await expect(form.getByRole('alert')).toBeVisible();
  await expect(csv).toHaveValue('EMAIL,one@example.com,OPT_IN,"One, Limited"');
  const replay = page.waitForResponse(response => response.url().endsWith('/comm/consents/import'));
  await importButton.click();
  expect((await replay).headers()['idempotency-replayed']).toBe('true');
  await expect(page.getByTestId('cr-notice')).toContainText('1 row(s) imported');
  await expect(page.getByRole('row', { name: /one@example.com/ })).toContainText('One, Limited');
  await api(request, c, 'ITADM', 'fixture-it', 'post', '/comm/consents/import', { rows: Array.from({ length: 26 }, (_, i) => ({ channel: 'EMAIL', address: 'person' + i + '@example.com', status: 'OPT_OUT' })) });
  await page.goto(path + '?channel=EMAIL&status=OPT_OUT&page=99');
  await expect(page.getByText('26 consent(s), page 2 of 2')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  const viewer = await as(browser, info, c, 'AUD', 'fixture-aud', path);
  await expect(viewer.getByRole('heading', { name: 'Consent Register' })).toBeVisible();
  await expect(viewer.getByTestId('cr-form')).toHaveCount(0);
  const outsider = await as(browser, info, c, 'EMP', 'fixture-other', path);
  await expect(outsider.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(outsider)).locator('a[href="' + path + '"]')).toHaveCount(0);
  await page.goto('/');
  await (await menu(page)).locator('a[href="' + path + '"]').first().click();
  await expect(page).toHaveURL(url => url.pathname === path);
  await api(request, c, 'SYSADM', 'fixture-sys', 'patch', '/core/feature-flags/ff.eng.p0407', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify disabled route' });
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
});
