import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';
import { test, expect } from '@playwright/test';

// Development-header mode (port 3100). Part 04.15: a form filled in with no connection (checked with the rules kept on the phone, saved in the encrypted store, a photo with it), sent when the connection returns
// with the photo in chunks, nothing readable in the local database, a conflict decided on the Conflict Resolution page, the Devices page, and a revoked device that wipes itself.
const H = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}` });
function watch(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|status of (400|401|403|404|409|410|422|429)|WebSocket|socket\.io|ERR_INTERNET_DISCONNECTED|Cannot reach the server/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}
// Allow the responsive shell to commit its new layout after a viewport change.
const noOverflow = (page) => expect.poll(() => page.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const api = async (request, c, roles, user, method, path, data, ok = true) => {
  const res = await request[method](`/api/v1${path}`, { headers: H(roles, c, user), data });
  if (ok) expect(res.status(), `${method} ${path}: ${await res.text()}`).toBeLessThan(300);
  return ok ? (await res.json()).data : res;
};
async function company(request, code) {
  const id = (await api(request, 1, 'SYSADM', 'e2e-setup', 'post', '/iam/org/companies', { code, legalName: `${code} Infra Pvt Ltd`, shortName: code })).id;
  const get = await request.get('/api/v1/core/company-settings', { headers: H('SYSADM', id, 'e2e-setup') });
  const version = get.ok() ? (await get.json()).data?.version : undefined;
  await api(request, id, 'SYSADM', 'e2e-setup', 'put', '/core/company-settings', { legalName: `${code} Infra Pvt Ltd`, reason: 'initial set-up', ...(version ? { version } : {}) });
  await api(request, id, 'SYSADM', 'e2e-setup', 'post', '/core/financial-years', { startDate: '2026-04-01' });
  await api(request, id, 'SYSADM', 'e2e-setup', 'post', '/core/number-series', { docType: 'SAMPLE_DOC', name: 'Sample documents', prefix: 'SMP', format: '{PREFIX}/{FY}/{SEQ:4}', resetRule: 'financial_year', reason: 'initial set-up' });
  return id;
}
const open = async (browser, info, c, roles, user, path) => {
  const { baseURL, viewport, hasTouch } = info.project.use;
  const context = await browser.newContext({ baseURL, viewport, hasTouch, permissions: [] });
  const page = await context.newPage();
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user, roles, company: String(c) });
  await page.goto(path);
  return { page, context };
};
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });

test('AC-01 FR-01 FR-03 FR-04 FR-05 FR-07 FR-08 a form captured offline with a photo, kept encrypted, sent when the connection returns; T-03 a revoked device wipes its local store', async ({ browser, request }, info) => {
  test.setTimeout(90_000);
  const tag = info.project.name === 'mobile' ? 'M' : 'D';
  const c = await company(request, `OFF${tag}`);
  const project = await api(request, c, 'PM', 'e2e-pm', 'post', '/iam/org/projects', { code: `OF${tag}1`, name: 'Ring Road', type: 'ROAD' });
  const { page, context } = await open(browser, info, c, 'SE', 'e2e-se', '/field/forms');
  const errors = watch(page);
  await expect(page.getByRole('heading', { name: 'Field Forms', level: 1 })).toBeVisible();
  // the list of forms: the real one, and the planned ones with the part that brings them
  await expect(page.getByTestId('form-sample_doc')).toBeVisible();
  await expect(page.getByTestId('form-dpr')).not.toContainText('Available with part'); // live since part 14.02 registered it; it opens its own entry page
  await expect(page.getByTestId('form-attendance_punch')).not.toHaveAttribute('aria-disabled', 'true'); // live since part 07.05 registered it
  await page.getByTestId('form-sample_doc').click();
  await expect(page.getByTestId('field-form')).toBeVisible();
  await expect(page.getByTestId('ff-projectId')).toContainText(`OF${tag}1`); // the masters are on the phone
  // On a first visit the sync screen is cached by the service worker at
  // install. Wait for control of this page before cutting the connection.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 15_000 }).toBe(true);
  // no connection from here on
  await context.setOffline(true);
  await expect(page.getByTestId('ff-online')).toContainText('Offline');
  // offline validation with the cached rules
  await page.getByTestId('ff-title').fill('ab');
  await page.getByTestId('ff-amount').fill('12.345');
  await page.getByTestId('ff-save').click();
  await expect(page.getByText('Title: give 3 to 200 characters.')).toBeVisible();
  await expect(page.getByText(/Amount \(₹\): write a number above zero/)).toBeVisible();
  await page.getByTestId('ff-title').fill('Offline shuttering for the bridge');
  await page.getByTestId('ff-amount').fill('18500.50');
  await page.getByTestId('ff-projectId').selectOption(String(project.id));
  await page.getByTestId('ff-photos').setInputFiles([{ name: 'site.png', mimeType: 'image/png', buffer: PNG }]);
  await page.getByTestId('ff-save').click();
  await expect(page.getByTestId('ff-saved')).toContainText('Saved on this phone');
  await expect(page.getByTestId('ff-queue')).toHaveAttribute('data-count', '1');
  await expect(page.getByTestId('ff-item')).toContainText('Waiting to be sent');
  await noOverflow(page);
  // FR-01: the local database holds records and none of them is readable text
  const raw = await page.evaluate(() => new Promise((resolve, reject) => {
    const r = indexedDB.open('erp-offline');
    r.onerror = () => reject(r.error);
    r.onsuccess = () => {
      const g = r.result.transaction('records', 'readonly').objectStore('records').getAll();
      g.onsuccess = () => resolve(g.result.map((x) => ({ store: x.store, text: new TextDecoder().decode(new Uint8Array(x.data)) })));
    };
  }));
  expect(raw.length).toBeGreaterThan(3);
  expect(raw.some((x) => x.store === 'media')).toBe(true);
  expect(raw.some((x) => /shuttering|18500|Ring Road/i.test(x.text))).toBe(false);
  // Sync Status offline: the queue, no way to send
  await page.getByTestId('ff-queue').getByRole('link', { name: 'Sync status' }).click(); // inside the application: no page load while offline
  await expect(page.getByRole('heading', { name: 'Sync Status', level: 1 })).toBeVisible();
  await expect(page.getByTestId('ss-count')).toHaveAttribute('data-count', '1');
  await expect(page.getByTestId('ss-online')).toHaveAttribute('data-online', 'false');
  await expect(page.getByTestId('ss-force')).toBeDisabled();
  expect((await api(request, c, 'SE', 'e2e-se', 'get', '/eng/sample-docs')).rows.length).toBe(0);
  // the connection returns: the record and then the photo are sent
  await context.setOffline(false);
  await expect(page.getByTestId('ss-count')).toHaveAttribute('data-count', '0', { timeout: 30_000 });
  const docs = await api(request, c, 'SE', 'e2e-se', 'get', '/eng/sample-docs');
  expect(docs.rows.length).toBe(1);
  expect(docs.rows[0].title).toBe('Offline shuttering for the bridge');
  const files = await api(request, c, 'SE', 'e2e-se', 'get', `/core/files?entity=sample_doc&entityId=${docs.rows[0].id}`);
  expect((files.rows ?? files).length).toBe(1);
  await expect(page.getByTestId('ss-last')).not.toContainText('never');
  expect(errors).toEqual([]);

  // T-02 a conflict decided on the Conflict Resolution page (the clash is made through the sync API, as a second phone would)
  const dev = 'device-e2e-second-1';
  await api(request, c, 'SE', 'e2e-se', 'post', '/off/devices', { deviceId: dev, name: 'Second phone' });
  const doc = await api(request, c, 'SE', 'e2e-se', 'post', '/eng/sample-docs', { title: 'Kerb stones', amount: '1000.00', projectId: project.id });
  await api(request, c, 'SE', 'e2e-se', 'put', `/eng/sample-docs/${doc.id}`, { title: 'Kerb stones (site office)', amount: '1000.00', projectId: project.id, version: doc.version });
  const sent = await api(request, c, 'SE', 'e2e-se', 'post', '/off/sync', { deviceId: dev, commands: [{ id: `cmd-e2e-${tag}-conflict-1`, seq: 1, type: 'sample_doc', op: 'update', entityId: String(doc.id), baseVersion: doc.version, baseValues: { title: 'Kerb stones' }, values: { title: 'Kerb stones (from the phone)' }, createdAt: new Date().toISOString() }] });
  expect(sent.results[0].status).toBe('CONFLICT');
  await page.goto('/field/sync/conflicts');
  await expect(page.getByRole('heading', { name: 'Conflict Resolution', level: 1 })).toBeVisible();
  await expect(page.getByTestId('cf-title-mine')).toHaveText('Kerb stones (from the phone)');
  await expect(page.getByTestId('cf-title-server')).toHaveText('Kerb stones (site office)');
  await noOverflow(page);
  await page.getByTestId('cf-title').getByLabel(/Mine/).check();
  await page.getByTestId('cf-merge').click();
  await expect(page.getByText('No conflicts')).toBeVisible();
  const after = await api(request, c, 'SE', 'e2e-se', 'get', `/eng/sample-docs/${doc.id}`);
  expect(after.title).toBe('Kerb stones (from the phone)');

  // the Devices page for the IT administrator
  const it = await open(browser, info, c, 'ITADM', 'e2e-it', '/admin/devices');
  const e2 = watch(it.page);
  await expect(it.page.getByRole('heading', { name: 'Devices', level: 1 })).toBeVisible();
  await expect(it.page.getByRole('row', { name: /e2e-se/ }).first()).toBeVisible();
  await noOverflow(it.page);
  // T-03: the browser of the site engineer is revoked; at its next contact its local store is removed
  const list = await api(request, c, 'ITADM', 'e2e-it', 'get', '/off/devices?all=true');
  const mine = list.rows.find((r) => r.name !== 'Second phone' && r.user === 'e2e-se');
  await it.page.getByTestId(`dv-revoke-${mine.id}`).click();
  await it.page.getByTestId('dv-reason').fill('Phone lost on site');
  await it.page.getByRole('button', { name: 'Revoke the device' }).click();
  await expect(it.page.getByTestId('dv-notice')).toContainText('was revoked');
  await expect(it.page.getByTestId(`dv-row-${mine.id}`)).toContainText('Revoked');
  expect(e2).toEqual([]);
  await page.goto('/field/sync'); // the phone makes contact when the application opens: the server answers that the device is revoked
  await expect(page.getByText('This device was revoked and its offline data removed.')).toBeVisible({ timeout: 15_000 });
  const dbs = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  expect(dbs).not.toContain('erp-offline');
  const after2 = (await api(request, c, 'ITADM', 'e2e-it', 'get', '/off/devices?all=true')).rows.find((r) => r.id === mine.id);
  expect(after2.status).toBe('WIPED');
});

test('AC-03 a person without the right sees the no-permission state on the Devices page', async ({ browser, request }, info) => {
  const c = await company(request, `OFN${info.project.name === 'mobile' ? 'M' : 'D'}`);
  const { page } = await open(browser, info, c, 'EMP', 'e2e-emp', '/admin/devices');
  await expect(page.getByRole('heading', { name: 'You do not have access to Devices' })).toBeVisible();
  await expect(page.getByText('off.device.manage')).toBeVisible();
  await noOverflow(page);
});

const axeScan = async (root) => root.evaluate(async (node) => (await window.axe.run(node, {
  runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
})).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]));
const bigEnough = async (root, selector) => {
  for (const target of await root.locator(selector).all()) {
    const box = await target.boundingBox();
    expect(Math.min(box.width, box.height), await target.evaluate((n) => n.outerHTML.slice(0, 120))).toBeGreaterThanOrEqual(44);
  }
};

test('FR-03 FR-04 FR-08 P116 Field Forms validation, recovery, navigation and access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(120_000);
  const c = await company(request, 'P116');
  const project = await api(request, c, 'PM', 'p116-pm', 'post', '/iam/org/projects', { code: 'P116A', name: 'Canal lining', type: 'ROAD' });
  const { page, context } = await open(browser, info, c, 'SE', 'p116-maker', '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/field/forms"]').first().click();
  const forms = page.getByTestId('field-forms');
  await expect(forms.getByRole('heading', { name: 'Field Forms', level: 1 })).toBeVisible();
  await page.getByTestId('form-sample_doc').click();
  await expect(page).toHaveURL(/\/field\/forms\?form=sample_doc$/);
  const form = page.getByTestId('field-form');
  await expect(page.getByTestId('ff-projectId')).toContainText('P116A');
  await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await noOverflow(page);
    await bigEnough(forms, 'button:visible, select:visible, input:visible, .field-status a:visible');
    expect(await axeScan(forms)).toEqual([]);
    if (process.env.P116_CAPTURE) await page.screenshot({ path: process.env.P116_CAPTURE + '-' + width + '.png', fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });

  // the untouched form: a summary of what is required, each line moving to its field
  await page.getByTestId('ff-save').click();
  const summary = form.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Title: this is required.');
  await expect(summary).toContainText('Amount (₹): this is required.');
  await summary.getByRole('link', { name: /Amount/ }).click();
  await expect(page.getByTestId('ff-amount')).toBeFocused();
  await expect(page.getByTestId('ff-amount')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('ff-amount')).toHaveAccessibleDescription('this is required.');
  // negative validation keeps every value the person typed
  await page.getByTestId('ff-title').fill('ab');
  await page.getByTestId('ff-amount').fill('-5');
  await page.getByTestId('ff-projectId').selectOption(String(project.id));
  await page.getByTestId('ff-save').click();
  await expect(summary).toContainText('Title: give 3 to 200 characters.');
  await expect(summary).toContainText('Amount (₹): write a number above zero');
  await expect(page.getByTestId('ff-title')).toHaveValue('ab');
  await expect(page.getByTestId('ff-amount')).toHaveValue('-5');
  await expect(page.getByTestId('ff-projectId')).toHaveValue(String(project.id));
  expect(await axeScan(forms)).toEqual([]);

  // limited connectivity: saved on the phone, then sent once when the connection returns, however often Save is pressed
  await context.setOffline(true);
  await page.getByTestId('ff-title').fill('Canal lining panel 4');
  await page.getByTestId('ff-amount').fill('42000.00');
  await page.getByTestId('ff-save').click();
  await expect(summary).toHaveCount(0);
  await expect(page.getByTestId('ff-saved')).toContainText('Saved on this phone');
  await expect(page.getByTestId('ff-title')).toHaveValue('');
  await expect(page.getByTestId('ff-queue')).toHaveAttribute('data-count', '1');
  await expect(page.getByTestId('ff-queue')).toContainText('1 waiting to be sent');
  await context.setOffline(false);
  await expect(page.getByTestId('ff-queue')).toHaveAttribute('data-count', '0', { timeout: 30_000 });
  const docs = await api(request, c, 'SE', 'p116-maker', 'get', '/eng/sample-docs');
  expect(docs.rows.map((d) => d.title)).toEqual(['Canal lining panel 4']);

  // Back returns to the list of forms, Forward to the form
  await page.goBack();
  await expect(page.getByTestId('form-sample_doc')).toBeVisible();
  await expect(form).toHaveCount(0);
  await page.goForward();
  await expect(form).toBeVisible();

  // an unrelated requester: the form is listed as not available and its deep link says so
  const other = await open(browser, info, c, 'EMP', 'p116-employee', '/field/forms?form=sample_doc');
  await expect(other.page.getByTestId('ff-missing')).toBeVisible();
  await expect(other.page.getByTestId('field-form')).toHaveCount(0);
  await expect(other.page.getByTestId('form-sample_doc')).toHaveAttribute('aria-disabled', 'true');
  // an unknown form in the address
  await page.goto('/field/forms?form=no_such_form');
  await expect(page.getByTestId('ff-missing')).toBeVisible();

  await api(request, c, 'SYSADM', 'p116-admin', 'patch', '/core/feature-flags/ff.eng.p0415', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify Field Forms access' });
  await page.goto('/field/forms');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/field/forms"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('FR-03 FR-07 P117 Sync Status totals, filters, failed send and scope', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(120_000);
  const c = await company(request, 'P117');
  const { page, context } = await open(browser, info, c, 'SE', 'p117-maker', '/field/forms?form=sample_doc');
  const errors = watch(page);
  await expect(page.getByTestId('field-form')).toBeVisible();
  // the device has the application kept by its service worker, as a phone that opened it before going to site
  await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), null, { timeout: 30_000 });
  // four forms captured with no connection; the server's answers are made deterministic for the first run
  await context.setOffline(true);
  const titles = ['P117 deferred', 'P117 refused', 'P117 conflict', 'P117 supervisor'];
  for (const title of titles) {
    await page.getByTestId('ff-title').fill(title);
    await page.getByTestId('ff-amount').fill('100.00');
    await page.getByTestId('ff-save').click();
    await expect(page.getByTestId('ff-title')).toHaveValue('');
  }
  await expect(page.getByTestId('ff-queue')).toHaveAttribute('data-count', '4');
  const answer = { 'P117 deferred': ['DEFERRED', null], 'P117 refused': ['REJECTED', 'Amount: above the limit of this site.'], 'P117 conflict': ['CONFLICT', null], 'P117 supervisor': ['NEEDS_CONFIRMATION', null] };
  await page.route('**/api/v1/off/sync', async (route) => {
    const body = route.request().postDataJSON();
    await route.fulfill({ json: { data: { driftMs: 0, driftWarning: null, results: body.commands.map((cmd) => {
      const [status, error] = answer[cmd.values.title];
      return { commandId: cmd.id, status, error };
    }) } } });
  }, { times: 1 });
  await page.getByTestId('ff-queue').getByRole('link', { name: 'Sync status' }).click();
  const report = page.getByTestId('sync-status');
  await expect(report.getByRole('heading', { name: 'Sync Status', level: 1 })).toBeVisible();
  await expect(report).toContainText('The queue on this device for p117-maker');
  await expect(page.getByTestId('ss-offline-hint')).toBeVisible();
  await expect(page.getByTestId('ss-force')).toBeDisabled();
  await expect(page.getByTestId('ss-total-waiting-value')).toHaveText('4');
  await context.setOffline(false);
  await expect(page.getByTestId('ss-total-waiting-value')).toHaveText('1', { timeout: 30_000 });

  // the totals reconcile with the queue and its rows
  const totals = {};
  for (const key of ['waiting', 'photos', 'decide', 'supervisor', 'refused']) totals[key] = Number(await page.getByTestId(`ss-total-${key}-value`).textContent());
  expect(totals).toEqual({ waiting: 1, photos: 0, decide: 1, supervisor: 1, refused: 1 });
  await expect(page.getByTestId('ss-count')).toHaveAttribute('data-count', '4');
  await expect(page.getByTestId('ss-item')).toHaveCount(4);
  await expect(page.getByTestId('ss-total-other')).toHaveCount(0);
  await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await noOverflow(page);
    await bigEnough(report, 'button:visible, .actions a:visible, .field-status a:visible');
    expect(await axeScan(report)).toEqual([]);
    if (process.env.P117_CAPTURE) await page.screenshot({ path: process.env.P117_CAPTURE + '-' + width + '.png', fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });

  // a total filters the list, survives a reload through the address, and an empty total says so
  await page.getByTestId('ss-total-refused').click();
  await expect(page.getByTestId('ss-total-refused')).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/\/field\/sync\?show=refused$/);
  await expect(page.getByTestId('ss-filter')).toContainText('Showing 1 of 4: Refused.');
  await expect(page.getByTestId('ss-item')).toHaveCount(1);
  await expect(page.getByTestId('ss-item')).toContainText('above the limit of this site');
  // opening the page again sends what is waiting by itself (the deferred record); a refused record waits for the person
  await page.reload();
  await expect(page.getByTestId('ss-count')).toHaveAttribute('data-count', '3', { timeout: 30_000 });
  await expect(page.getByTestId('ss-total-waiting-value')).toHaveText('0');
  await expect(page.getByTestId('ss-total-refused')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('ss-item')).toHaveCount(1);
  await expect(page.getByTestId('ss-item')).toHaveAttribute('data-status', 'ERROR');
  await page.getByTestId('ss-total-photos').click();
  await expect(report.getByTestId('empty-state')).toContainText('Nothing in Saved, photos waiting');
  await page.getByTestId('ss-total-photos').click();
  await expect(page.getByTestId('ss-item')).toHaveCount(3);
  await expect(page).toHaveURL(/\/field\/sync$/);

  // a send that fails is reported as a failure, not as up to date
  await page.route('**/api/v1/off/sync', (route) => route.abort(), { times: 1 });
  await page.getByTestId('ss-force').click();
  await expect(page.getByTestId('ss-error')).toBeVisible();
  await expect(page.getByTestId('ss-message')).toHaveCount(0);
  await expect(page.getByTestId('ss-attempt')).toBeVisible();
  // sending again: the refused record is tried again and reaches the server, the decisions stay on the phone
  await page.getByTestId('ss-force').click();
  await expect(page.getByTestId('ss-message')).toHaveText('1 change(s) sent.');
  await expect(page.getByTestId('ss-error')).toHaveCount(0);
  await expect(page.getByTestId('ss-count')).toHaveAttribute('data-count', '2');
  const docs = await api(request, c, 'SE', 'p117-maker', 'get', '/eng/sample-docs');
  expect(docs.rows.map((d) => d.title).sort()).toEqual(['P117 deferred', 'P117 refused']);
  expect(errors).toEqual([]);

  // another person sees only their own device queue; an approver has no old work to confirm here
  for (const [roles, user] of [['EMP', 'p117-employee'], ['PM', 'p117-approver']]) {
    const other = await open(browser, info, c, roles, user, '/field/sync');
    await expect(other.page.getByTestId('ss-count')).toHaveAttribute('data-count', '0');
    await expect(other.page.getByTestId('ss-item')).toHaveCount(0);
    await expect(other.page.getByTestId('ss-confirm')).toHaveCount(0);
    if (roles === 'EMP') {
      await other.page.getByRole('button', { name: 'Open the forms' }).click();
      await expect(other.page.getByTestId('field-forms')).toBeVisible();
    }
  }
  await api(request, c, 'SYSADM', 'p117-admin', 'patch', '/core/feature-flags/ff.eng.p0415', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify Sync Status access' });
  await page.goto('/field/sync');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/field/sync"]')).toHaveCount(0);
});

test('FR-06 BR-01 P118 Conflict Resolution totals, choices, retries and scope', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(120_000);
  const c = await company(request, 'P118');
  const project = await api(request, c, 'PM', 'p118-pm', 'post', '/iam/org/projects', { code: 'P118A', name: 'Bridge deck', type: 'ROAD' });
  const se = 'p118-maker';
  const dev = 'device-p118-second-1';
  await api(request, c, 'SE', se, 'post', '/off/devices', { deviceId: dev, name: 'Second phone' });
  // two records changed on the server after the phone went offline, then the phone's changes arrive
  const clash = async (n, title, amount) => {
    const doc = await api(request, c, 'SE', se, 'post', '/eng/sample-docs', { title, amount: '1000.00', projectId: project.id });
    await api(request, c, 'SE', se, 'put', `/eng/sample-docs/${doc.id}`, { title: `${title} (site office)`, amount: '1250.00', projectId: project.id, version: doc.version });
    const sent = await api(request, c, 'SE', se, 'post', '/off/sync', { deviceId: dev, commands: [{ id: `cmd-p118-${n}`, seq: n, type: 'sample_doc', op: 'update', entityId: String(doc.id), baseVersion: doc.version, baseValues: { title, amount: '1000.00' }, values: { title: `${title} (from the phone)`, amount }, createdAt: new Date().toISOString() }] });
    expect(sent.results[0].status).toBe('CONFLICT');
    return doc.id;
  };
  const first = await clash(1, 'Kerb stones', '1100.00');
  const second = await clash(2, 'Parapet', '900.00');
  const { page, context } = await open(browser, info, c, 'SE', se, '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/field/sync/conflicts"]').first().click();
  const report = page.getByTestId('conflicts');
  await expect(report.getByRole('heading', { name: 'Conflict Resolution', level: 1 })).toBeVisible();
  await expect(page.getByTestId('cr-total-waiting')).toHaveText('2');
  await expect(page.getByTestId('cr-total-resolved')).toHaveText('0');
  await expect(page.getByTestId('conflict')).toHaveCount(2);
  await expect(page.getByTestId('conflict').first().getByRole('heading', { level: 2 })).toHaveText('Sample document');
  await expect(page.getByTestId('cr-scope')).toContainText('Only your own changes');
  await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await noOverflow(page);
    await bigEnough(report, 'button:visible, a:visible, label.choice:visible');
    expect(await axeScan(report)).toEqual([]);
    if (process.env.P118_CAPTURE) await page.screenshot({ path: process.env.P118_CAPTURE + '-' + width + '.png', fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });

  // field by field: the choice is explained until every field has a side
  const card = page.getByTestId('conflict').filter({ hasText: 'Kerb stones (from the phone)' });
  await expect(card.getByTestId('cf-merge')).toBeDisabled();
  await expect(card.getByTestId('cf-progress')).toHaveText(/Chosen for 0 of 2/);
  await card.getByTestId('cf-title').getByLabel(/Mine/).check();
  await expect(card.getByTestId('cf-progress')).toHaveText(/Chosen for 1 of 2/);
  await expect(card.getByTestId('cf-merge')).toBeDisabled();
  await card.getByTestId('cf-amount').getByLabel(/Server/).check();
  await card.getByTestId('cf-merge').click();
  await expect(page.getByTestId('cr-done')).toHaveText('Sample document: your choices were saved.');
  await expect(page.getByTestId('cr-done')).toBeFocused();
  await expect(page.getByTestId('cr-total-waiting')).toHaveText('1');
  await expect(page.getByTestId('cr-total-resolved')).toHaveText('1');
  const merged = await api(request, c, 'SE', se, 'get', `/eng/sample-docs/${first}`);
  expect([merged.title, String(merged.amount)]).toEqual(['Kerb stones (from the phone)', expect.stringMatching(/^1250(\.00)?$/)]);

  // no connection: nothing can be decided, and the page says why
  await context.setOffline(true);
  await expect(page.getByTestId('cr-offline')).toBeVisible();
  await expect(page.getByTestId('cf-server')).toBeDisabled();
  await context.setOffline(false);
  await expect(page.getByTestId('cr-offline')).toHaveCount(0);

  // the answer to "keep the server's" is lost; pressing it again finds it already decided and the record is changed once
  await page.route('**/api/v1/off/commands/*/resolve', async (route) => {
    expect((await route.fetch()).status()).toBe(200);
    await route.abort();
  }, { times: 1 });
  await page.getByTestId('cf-server').click();
  await expect(page.getByTestId('cf-error')).toBeVisible();
  await page.getByTestId('cf-server').click();
  await expect(page.getByTestId('cr-done')).toHaveText('Sample document was already decided. The list shows what is still waiting.');
  await expect(report.getByTestId('empty-state')).toContainText('No conflicts');
  await expect(page.getByTestId('cr-total-waiting')).toHaveText('0');
  await expect(page.getByTestId('cr-total-resolved')).toHaveText('2');
  const kept = await api(request, c, 'SE', se, 'get', `/eng/sample-docs/${second}`);
  expect(kept.title).toBe('Parapet (site office)');
  const log = await api(request, c, 'SE', se, 'get', '/off/commands?status=RESOLVED');
  expect(log.rows.map((r) => r.resolution).sort()).toEqual(['MERGE', 'SERVER']);
  expect(errors).toEqual([]);

  // an approver and an unrelated person see only their own (empty) conflicts
  for (const [roles, user] of [['PM', 'p118-approver'], ['EMP', 'p118-employee']]) {
    const other = await open(browser, info, c, roles, user, '/field/sync/conflicts');
    await expect(other.page.getByTestId('cr-total-waiting')).toHaveText('0');
    await expect(other.page.getByTestId('conflict')).toHaveCount(0);
  }
  await api(request, c, 'SYSADM', 'p118-admin', 'patch', '/core/feature-flags/ff.eng.p0415', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify Conflict Resolution access' });
  await page.goto('/field/sync/conflicts');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/field/sync/conflicts"]')).toHaveCount(0);
});

test('BR-03 P119 Devices filters, pages, export, revoke conflict and access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(150_000);
  const c = await company(request, 'P119');
  // 30 synthetic devices of 30 people; two are revoked
  for (let i = 1; i <= 30; i += 1) {
    const n = String(i).padStart(2, '0');
    await api(request, c, 'SE', i <= 3 ? `p119-qa-${n}` : `p119-user-${n}`, 'post', '/off/devices', { deviceId: `device-p119-${n}-x`, name: `Phone ${n}`, platform: 'Android 14' });
  }
  const all = async (q = '') => api(request, c, 'ITADM', 'p119-it', 'get', `/off/devices?all=true&limit=100${q}`);
  for (const user of ['p119-qa-01', 'p119-user-10']) await api(request, c, 'ITADM', 'p119-it', 'post', `/off/devices/${(await all()).rows.find((r) => r.user === user).id}/revoke`, { reason: 'Phone lost on site' });
  const { page } = await open(browser, info, c, 'ITADM', 'p119-it', '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/admin/devices"]').first().click();
  const list = page.getByTestId('devices');
  await expect(list.getByRole('heading', { name: 'Devices', level: 1 })).toBeVisible();
  await expect(page.getByTestId('dv-counts')).toContainText('revoked');
  // the viewer's own browser registers as well: the server's answer is the reference
  let server = await all();
  await expect(page.getByTestId('dv-counts')).toContainText(`${server.counts.active} active, 2 revoked.`);
  await expect(list.locator('tbody tr')).toHaveCount(25);
  await expect(list.locator('.pager')).toContainText(`${server.total} device(s)`);
  await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await noOverflow(page);
    await bigEnough(list, 'button:visible, select:visible, input:visible');
    expect(await axeScan(list)).toEqual([]);
    if (process.env.P119_CAPTURE) await page.screenshot({ path: process.env.P119_CAPTURE + '-' + width + '.png', fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });

  // the second page, kept in the address through a reload and through Back
  await list.locator('.pager').getByRole('button', { name: 'Next' }).click();
  await expect(page).toHaveURL(/\/admin\/devices\?page=2$/);
  await expect(list.locator('tbody tr')).toHaveCount(server.total - 25);
  await page.reload();
  await expect(list.locator('tbody tr')).toHaveCount(server.total - 25);
  await page.goto('/home');
  await page.goBack();
  await expect(list.locator('tbody tr')).toHaveCount(server.total - 25);

  // the whole list goes into the export, not only the page on screen
  // the client retries a failed read by itself, so the connection stays down until the error is on screen
  let down = true;
  await page.route('**/api/v1/off/devices?*', (route) => (down && route.request().url().includes('limit=100') ? route.abort() : route.continue()));
  await page.getByTestId('dv-export').click();
  await expect(page.getByTestId('dv-export-error')).toBeVisible();
  down = false;
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByTestId('dv-export').click()]);
  expect(csv.suggestedFilename()).toBe('devices.csv');
  const lines = (await readFile(await csv.path(), 'utf8')).trim().split(/\r?\n/);
  expect(lines[0]).toContain('Person,Device,Platform,Registered,Last sync,Clock difference (s),Status');
  expect(lines).toHaveLength(server.total + 1);

  // filters: status and a search, summarised, in the address, matching the server, and exported as filtered
  await page.getByTestId('dv-status').selectOption('REVOKED');
  await expect(page).toHaveURL(/\/admin\/devices\?status=REVOKED$/);
  await expect(list.locator('tbody tr')).toHaveCount(2);
  await expect(page.getByTestId('dv-filter')).toContainText('2 device(s) match Revoked.');
  const [revokedCsv] = await Promise.all([page.waitForEvent('download'), page.getByTestId('dv-export').click()]);
  expect((await readFile(await revokedCsv.path(), 'utf8')).trim().split(/\r?\n/)).toHaveLength(3);
  await page.getByTestId('dv-status').selectOption('');
  await page.getByTestId('dv-q').fill('p119-qa');
  await expect(page).toHaveURL(/\/admin\/devices\?q=p119-qa$/);
  await expect(list.locator('tbody tr')).toHaveCount((await all('&q=p119-qa')).total);
  await expect(list.locator('tbody tr')).toHaveCount(3);
  await page.getByTestId('dv-q').fill('no-such-device');
  await expect(list.getByTestId('empty-state')).toContainText('No device matches the filters');
  await list.getByTestId('empty-state').getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(/\/admin\/devices$/);
  await expect(list.locator('tbody tr')).toHaveCount(25);

  // a device revoked by another administrator while the dialog was open, then an ordinary revoke
  server = await all('&q=p119-qa-02');
  const target = server.rows[0];
  await page.getByTestId('dv-q').fill('p119-qa-0');
  await expect(list.locator('tbody tr')).toHaveCount(3);
  await page.getByTestId(`dv-revoke-${target.id}`).click();
  await page.getByTestId('dv-reason').fill('Handset replaced');
  await api(request, c, 'SYSADM', 'p119-admin', 'post', `/off/devices/${target.id}/revoke`, { reason: 'Revoked by the second administrator' });
  await page.getByRole('button', { name: 'Revoke the device' }).click();
  await expect(page.getByTestId('dv-notice')).toContainText('was already revoked');
  await expect(page.getByTestId(`dv-row-${target.id}`)).toContainText('Revoked');
  const other = (await all('&q=p119-qa-03')).rows[0];
  await page.getByTestId(`dv-revoke-${other.id}`).click();
  await page.getByTestId('dv-reason').fill('Phone lost on site');
  await page.getByRole('button', { name: 'Revoke the device' }).click();
  await expect(page.getByTestId('dv-notice')).toContainText('was revoked');
  await expect(page.getByTestId(`dv-revoke-${other.id}`)).toHaveCount(0);
  expect((await all()).counts.revoked).toBe(4);
  expect(errors).toEqual([]);

  // an auditor (sync visibility without device management) and an unrelated person have no access
  for (const [roles, user] of [['AUD', 'p119-auditor'], ['EMP', 'p119-employee']]) {
    const denied = await open(browser, info, c, roles, user, '/admin/devices');
    await expect(denied.page.getByRole('heading', { name: 'You do not have access to Devices' })).toBeVisible();
    await expect((await menu(denied.page)).locator('a[href="/admin/devices"]')).toHaveCount(0);
  }
  await api(request, c, 'SYSADM', 'p119-admin', 'patch', '/core/feature-flags/ff.eng.p0415', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify Devices access' });
  await page.goto('/admin/devices');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/admin/devices"]')).toHaveCount(0);
});
