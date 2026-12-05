import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';
import { test, expect } from '@playwright/test';

// Development-header mode (port 3100). Part 04.06: the notification centre and the bell, real-time delivery to an open screen, preferences, the templates with their preview and their
// approval, and the delivery log.
const H = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}` });
function watch(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|status of (400|401|403|404|409|410|422)|WebSocket|socket\.io/.test(m.text()) && errors.push(m.text()));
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

test('AC-01 FR-04 FR-07 a decision on a document reaches the originator\'s open screen at once: the bell counts it, the drawer shows it, the centre opens the document; read, archive and read-all work', async ({ browser, request }, info) => {
  test.setTimeout(150_000);
  const c = await company(request, `NTA${info.project.name === 'mobile' ? 'M' : 'D'}`);
  const pd = await as(browser, info, c, 'PD', 'e2e-pd', '/notifications');
  const errors = watch(pd);
  await expect(pd.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible();
  await expect(pd.getByText('No notifications yet')).toBeVisible();
  // the director sends a document for approval and the project manager rejects it while the director's screen is open
  const d = await api(request, c, 'PD', 'e2e-pd', 'post', '/eng/sample-docs', { title: 'Formwork plates', amount: '12000.00' });
  await api(request, c, 'PD', 'e2e-pd', 'post', `/eng/sample-docs/${d.id}/submit`, {});
  const tasks = await api(request, c, 'PM', 'e2e-pm', 'get', '/workflow/tasks?mine=assigned');
  await api(request, c, 'PM', 'e2e-pm', 'post', `/workflow/tasks/${tasks.rows[0].id}/act`, { action: 'reject', comment: 'The rate is too high.' });
  // real time: no reload, no waiting for a poll of a minute
  await expect(pd.getByTestId('bell-count')).toHaveText('1', { timeout: 20_000 });
  await expect(pd.getByTestId('nc-list')).toContainText('Rejected: Sample document', { timeout: 20_000 });
  await expect(pd.getByTestId('nc-list')).toContainText('The rate is too high.');
  await pd.getByTestId('bell').click();
  await expect(pd.getByTestId('bell-drawer')).toContainText('Rejected');
  await noOverflow(pd);
  await pd.keyboard.press('Escape');
  await expect(pd.getByTestId('bell-drawer')).toBeHidden();
  // the drawer opens the document's approval and reads the notification
  await pd.getByTestId('bell').click();
  await pd.getByTestId('bell-list').getByRole('button').first().click();
  await expect(pd).toHaveURL(/\/workflow\/instance\?id=/);
  await expect(pd.getByTestId('bell-count')).toHaveCount(0);
  // the centre: unread filter, mark unread, archive, read-all
  await pd.goto('/notifications');
  await pd.getByRole('button', { name: /^Mark unread/ }).first().click();
  await pd.getByRole('tab', { name: /Unread/ }).click();
  await expect(pd.getByTestId('nc-list')).toContainText('Rejected');
  await pd.getByRole('button', { name: 'Mark all as read' }).click();
  await expect(pd.getByText('You have read everything')).toBeVisible();
  await pd.getByRole('tab', { name: 'All' }).click();
  await pd.getByRole('button', { name: /^Archive/ }).first().click();
  await expect(pd.getByText('No notifications yet')).toBeVisible();
  await pd.getByRole('tab', { name: 'Archived' }).click();
  await expect(pd.getByTestId('nc-list')).toContainText('Rejected');
  await noOverflow(pd);
  expect(errors).toEqual([]);
});

test('FR-05 AC-02 preferences are kept and respected; the templates are read in both languages, previewed, and a change waits for the IT administrator; the delivery log shows what left', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'one pass at desktop width');
  test.setTimeout(180_000);
  const c = await company(request, 'NTB');
  const emp = await as(browser, info, c, 'PM', 'e2e-pref', '/notifications/preferences');
  const errors = watch(emp);
  await expect(emp.getByRole('heading', { name: 'Notification Preferences', level: 1 })).toBeVisible();
  await expect(emp.getByLabel('Security: E-mail')).toBeDisabled();
  await expect(emp.getByLabel('Security: E-mail')).toBeChecked();
  await emp.getByLabel('Approvals: E-mail').uncheck();
  await emp.getByLabel(/Hold back messages/).check();
  await emp.locator('select').filter({ hasText: 'An hourly digest' }).selectOption('HOURLY');
  await emp.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(emp.getByTestId('np-notice')).toContainText('saved');
  await emp.reload();
  await expect(emp.getByLabel('Approvals: E-mail')).not.toBeChecked();
  await expect(emp.getByLabel(/Hold back messages/)).toBeChecked();
  await emp.getByRole('button', { name: 'Send me a test' }).click();
  await expect(emp.getByTestId('np-notice')).toContainText('test');
  await emp.goto('/notifications');
  await expect(emp.getByTestId('nc-list')).toContainText('Test notification', { timeout: 20_000 });

  // templates: the system administrator previews in Hindi and sends a change; the IT administrator approves it
  const sys = await as(browser, info, c, 'SYSADM', 'e2e-sys', '/admin/notification-templates');
  const e2 = watch(sys);
  await expect(sys.getByRole('heading', { name: 'Notification Templates', level: 1 })).toBeVisible();
  await sys.getByTestId('tpl-row-workflow.task.assigned').getByRole('button', { name: /Open|View/ }).click();
  await expect(sys.getByTestId('tpl-preview')).toContainText('anil.pd sent Sample document'.replace('Sample document', 'Purchase order'));
  await sys.getByLabel('Language').selectOption('hi');
  await expect(sys.getByTestId('tpl-preview')).toContainText('आपके निर्णय के लिए भेजा है');
  await sys.getByLabel('Language').selectOption('en');
  await sys.getByRole('textbox', { name: /^Text/ }).fill('{{actor}} is waiting for you on {{docRef}} ({{step}}).');
  await expect(sys.getByTestId('tpl-preview')).toContainText('anil.pd is waiting for you on PO-0001 (Project manager).');
  await sys.getByRole('textbox', { name: /^Text/ }).fill('Open {{nobody}}');
  await expect(sys.getByTestId('tpl-preview')).toContainText('Not a fact of this template: nobody');
  await sys.getByRole('textbox', { name: /^Text/ }).fill('{{actor}} is waiting for you on {{docRef}} ({{step}}).');
  await sys.getByRole('textbox', { name: /^Reason for the change/ }).fill('Say it more plainly');
  await sys.getByRole('button', { name: 'Send for approval' }).click();
  await expect(sys.getByTestId('tpl-notice')).toContainText('Sent for approval');
  const it = await api(request, c, 'ITADM', 'e2e-it', 'get', '/workflow/tasks?mine=assigned');
  expect(it.rows.length).toBe(1);
  await api(request, c, 'ITADM', 'e2e-it', 'post', `/workflow/tasks/${it.rows[0].id}/act`, { action: 'approve', comment: 'ok' });
  const after = await api(request, c, 'SYSADM', 'e2e-sys', 'get', '/ntf/templates/workflow.task.assigned');
  expect(after.entries.find((x) => x.channel === 'IN_APP' && x.lang === 'en').version).toBe(2);
  expect(e2).toEqual([]);

  // the delivery log: the IT administrator sees the test message of the preferences, with the e-mail the person has none for
  const log = await as(browser, info, c, 'ITADM', 'e2e-it', '/admin/notification-deliveries');
  const e3 = watch(log);
  await expect(log.getByRole('heading', { name: 'Delivery Log', level: 1 })).toBeVisible();
  await expect(log.getByRole('region', { name: 'Deliveries' })).toContainText('Test notification');
  await expect(log.getByTestId('dl-totals')).toBeVisible();
  const download = log.waitForEvent('download');
  await log.getByRole('button', { name: 'Export XLSX' }).click();
  expect((await download).suggestedFilename()).toBe('deliveries.xlsx');
  await noOverflow(log);
  expect(e3).toEqual([]);
  expect(errors).toEqual([]);
  // a person without the permission is told so
  const other = await as(browser, info, c, 'PM', 'e2e-other', '/admin/notification-deliveries');
  await expect(other.getByText(/permission/i).first()).toBeVisible();
  await other.goto('/admin/notification-templates');
  await expect(other.getByText(/permission/i).first()).toBeVisible();
});

test('P089 and P090 report and notification views', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'This scenario checks three viewport sizes.');
  test.setTimeout(120_000);
  const c = await company(request, 'R89');
  const doc = await api(request, c, 'PD', 'fixture-pd', 'post', '/eng/sample-docs', { title: 'Site inspection', amount: '12000.00' });
  await api(request, c, 'PD', 'fixture-pd', 'post', `/eng/sample-docs/${doc.id}/submit`, {});
  const tasks = await api(request, c, 'PM', 'fixture-pm', 'get', '/workflow/tasks?mine=assigned');
  await api(request, c, 'PM', 'fixture-pm', 'post', `/workflow/tasks/${tasks.rows[0].id}/act`, { action: 'reject', comment: 'Inspection requires a new date.' });
  const report = await as(browser, info, c, 'AUD', 'fixture-aud', '/reports/accountability');
  const inbox = await as(browser, info, c, 'PD', 'fixture-pd', '/notifications');
  await expect(report.getByTestId('ar-row-fixture-pm')).toBeVisible();
  await expect(inbox.getByTestId('nc-list')).toContainText('Inspection requires a new date.');
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    for (const [name, page] of [['report', report], ['notifications', inbox]]) {
      await page.setViewportSize({ width, height });
      await noOverflow(page);
      const section = page.getByTestId(name === 'report' ? 'accountability-report' : 'notifications');
      const control = section.getByRole('combobox').first();
      await control.focus();
      await expect(control).toBeFocused();
      expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
      const findings = await section.evaluate(async el => {
        const result = await window.axe.run(el, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
        return result.violations.filter(v => ['critical', 'serious'].includes(v.impact)).map(v => [v.id, v.nodes[0].target]);
      });
      expect(findings).toEqual([]);
      await page.evaluate(() => window.scrollTo(0, 0));
      if (process.env.ROUTE_CAPTURE) await page.screenshot({ path: `audit-reports/p089-p090/${process.env.ROUTE_CAPTURE}-${name}-${width}.png` });
    }
  }
  await report.getByRole('combobox', { name: /^By/ }).selectOption('role');
  await report.getByRole('button', { name: 'Show the actions of PM', exact: true }).click();
  await expect(report.getByTestId('ar-drill')).toContainText('fixture-pm');
  await expect(report.getByTestId('ar-drill')).not.toContainText('fixture-pd');
  await report.route('**/scores/export?**', route => route.abort());
  await report.getByRole('button', { name: 'Export CSV' }).click();
  await expect(report.getByText('Export failed. Try the export again.')).toBeVisible();
  await report.unroute('**/scores/export?**');
  for (const format of ['CSV', 'PDF', 'XLSX']) {
    const download = report.waitForEvent('download');
    await report.getByRole('button', { name: 'Export ' + format }).click();
    expect((await download).suggestedFilename()).toBe('accountability.' + format.toLowerCase());
  }
  await report.getByLabel('From', { exact: true }).fill('2099-01-02');
  await expect(report.getByTestId('ar-table')).toHaveCount(0);
  await report.getByLabel('To', { exact: true }).fill('2099-01-01');
  await expect(report.getByRole('alert')).toContainText('end date');
  await expect(report.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  await inbox.getByRole('tab', { name: 'All', exact: true }).focus();
  await inbox.keyboard.press('ArrowRight');
  await expect(inbox.getByRole('tab', { name: /Unread/ })).toBeFocused();
  await inbox.getByLabel('Words').fill('Inspection');
  await inbox.route('**/notifications/*/archive', route => route.fulfill({ status: 503, json: { error: { message: 'Please retry archive.' } } }));
  const archive = inbox.getByRole('button', { name: /^Archive / }).first();
  await archive.click();
  await expect(inbox.getByTestId('notifications').getByRole('alert')).toBeVisible();
  await expect(inbox.getByLabel('Words')).toHaveValue('Inspection');
  await inbox.unroute('**/notifications/*/archive');
  await archive.click();
  await expect(inbox.getByTestId('nc-list')).toHaveCount(0);
  await inbox.getByRole('tab', { name: 'Archived' }).click();
  await expect(inbox.getByTestId('nc-list')).toContainText('Inspection');
  const outsider = await as(browser, info, c, 'SK', 'fixture-other', '/notifications');
  await expect(outsider.getByText('No notifications yet')).toBeVisible();
  await outsider.getByRole('tab', { name: 'Archived' }).click();
  await expect(outsider.getByText('Nothing archived')).toBeVisible();
  await outsider.goto('/reports/accountability');
  await expect(outsider.getByTestId('no-permission')).toBeVisible();
  await inbox.getByRole('button', { name: /^Move back/ }).click();
  await expect(inbox.getByTestId('nc-list')).toHaveCount(0);
  for (const [page, path, flag] of [[report, '/reports/accountability', 'ff.eng.p0405'], [inbox, '/notifications', 'ff.eng.p0406']]) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await (await menu(page)).locator('a[href="' + path + '"]').first().click();
    await expect(page).toHaveURL(url => url.pathname === path);
    const response = await request.patch('/api/v1/core/feature-flags/' + flag, {
      headers: H('SYSADM', c, 'fixture-admin'), data: { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Check route flag' },
    });
    expect(response.ok()).toBeTruthy();
    await page.reload();
    await expect(page.getByTestId('flag-off')).toBeVisible();
  }
});

test('P091 notification preferences in the personal role shell', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Checks three explicit viewports.');
  test.setTimeout(120_000);
  const c = await company(request, 'P91');
  const page = await as(browser, info, c, 'PM', 'fixture-pm', '/notifications/preferences');
  const screen = page.getByTestId('notification-preferences');
  const channel = screen.getByLabel('Approvals: E-mail', { exact: true });
  await expect(channel).toBeChecked();
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await noOverflow(page);
    await channel.focus();
    await expect(channel).toBeFocused();
    await page.evaluate(() => window.scrollTo(0, 0));
    const target = await channel.locator('..').boundingBox();
    expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
    await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
    const issues = await screen.evaluate(async element => {
      const scan = await window.axe.run(element, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
      return scan.violations.filter(v => ['critical', 'serious'].includes(v.impact)).map(v => [v.id, v.nodes[0].target]);
    });
    expect(issues).toEqual([]);
    if (process.env.P091_CAPTURE) await page.screenshot({ path: `audit-reports/p091/${process.env.P091_CAPTURE}-${width}.png` });
  }
  const save = screen.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await expect(screen.getByLabel('Security: E-mail')).toBeDisabled();
  await expect(screen.getByLabel('Statutory: In the centre')).toBeChecked();
  await channel.uncheck();
  await channel.check();
  await expect(save).toBeDisabled();
  await channel.uncheck();
  const preferences = '/ntf/preferences';
  const otherScreen = await api(request, c, 'PM', 'fixture-pm', 'put', preferences, { version: null, digest: 'DAILY', quietHours: { start: '21:30', end: '05:30', days: [0] } });
  await save.click();
  await expect(screen.getByTestId('np-error')).toContainText('another screen');
  await screen.getByRole('button', { name: 'Review latest preferences' }).click();
  await expect(channel).not.toBeChecked();
  await expect(screen.getByLabel(/Other messages are sent/)).toHaveValue('DAILY');
  await screen.getByLabel('From', { exact: true }).fill('');
  await save.click();
  await expect(screen.getByLabel('From', { exact: true })).toBeFocused();
  await screen.getByLabel('From', { exact: true }).fill('22:30');
  await page.route('**/ntf/preferences', async route => {
    if (route.request().method() === 'PUT') await route.fulfill({ status: 503, json: { error: { message: 'Retry this save' } } });
    else await route.continue();
  });
  await save.click();
  await expect(screen.getByTestId('np-error')).toBeVisible();
  await expect(channel).not.toBeChecked();
  await expect(screen.getByLabel('From', { exact: true })).toHaveValue('22:30');
  await page.unroute('**/ntf/preferences');
  await save.click();
  await expect(screen.getByTestId('np-notice')).toContainText('saved');
  await expect(save).toBeDisabled();
  const saved = await api(request, c, 'PM', 'fixture-pm', 'get', preferences);
  expect(saved.version).toBe(otherScreen.version + 1);
  expect(saved.categories.approvals.EMAIL).toBe(false);
  expect(saved.quietHours).toEqual({ start: '22:30', end: '05:30', days: [0] });
  const language = screen.getByLabel(/Language of the messages/);
  await page.route('**/ui/preferences', async route => {
    if (route.request().method() === 'PATCH') await route.fulfill({ status: 503, json: { error: { message: 'Retry language change' } } });
    else await route.continue();
  });
  await channel.check();
  await language.selectOption('te');
  await expect(screen.getByRole('alert')).toContainText('language');
  await expect(language).toHaveValue('te');
  await page.unroute('**/ui/preferences');
  await screen.getByRole('alert').getByRole('button').click();
  await expect(screen.getByRole('alert')).toHaveCount(0);
  await expect.poll(async () => (await api(request, c, 'PM', 'fixture-pm', 'get', preferences)).language).toBe('te');
  await expect(channel).toBeChecked();
  const keys = [];
  await page.route('**/ntf/notifications/test', async route => {
    keys.push(route.request().headers()['idempotency-key']);
    if (keys.length === 1) {
      expect((await route.fetch()).ok()).toBeTruthy();
      await route.fulfill({ status: 503, json: { error: { message: 'Response lost' } } });
    } else await route.continue();
  });
  await screen.getByRole('button', { name: 'Send me a test' }).click();
  await expect(screen.getByRole('alert')).toContainText('test notification');
  await screen.getByRole('alert').getByRole('button').click();
  await expect(screen.getByTestId('np-notice')).toContainText('test notification was sent');
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
  expect((await api(request, c, 'PM', 'fixture-pm', 'get', '/ntf/notifications')).total).toBe(1);
  await expect(channel).toBeChecked();
  const other = await as(browser, info, c, 'SK', 'fixture-sk', '/notifications/preferences');
  await expect(other.getByLabel('Approvals: E-mail')).toBeChecked();
  await expect(other.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  expect((await api(request, c, 'SK', 'fixture-sk', 'get', preferences)).version).toBeNull();
  await other.goto('/');
  const link = (await menu(other)).locator('a[href="/notifications/preferences"]').first();
  await link.click();
  await expect(other.getByTestId('notification-preferences')).toBeVisible();
  const off = await request.patch('/api/v1/core/feature-flags/ff.eng.p0406', { headers: H('SYSADM', c, 'fixture-admin'), data: { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Check preferences flag' } });
  expect(off.ok()).toBeTruthy();
  await other.reload();
  await expect(other.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(other)).locator('a[href="/notifications/preferences"]')).toHaveCount(0);
});
