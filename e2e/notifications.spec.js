import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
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
// Allow the responsive shell to commit its new layout after a viewport change.
const noOverflow = (page) => expect.poll(() => page.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const as = async (browser, info, company, roles, user, path) => {
  const { baseURL, viewport, hasTouch } = info.project.use;
  const context = await browser.newContext({ baseURL, viewport, hasTouch });
  const page = await context.newPage();
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user, roles, company: String(company) });
  await page.goto(path);
  return page;
};
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
async function company(request, prefix, info) {
  const { id, code } = await isolatedCompany(request, prefix, info);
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
  const c = await company(request, 'NTA', info);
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
  const c = await company(request, 'NTB', info);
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
  await sys.getByTestId('table-tools').getByRole('searchbox').fill('workflow.task.assigned');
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
  const c = await company(request, 'R89', info);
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
  const [filtered] = await Promise.all([
    inbox.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname === '/api/v1/ntf/notifications' && url.searchParams.get('q') === 'Inspection' && url.searchParams.get('state') === 'unread';
    }),
    inbox.getByLabel('Words').fill('Inspection'),
  ]);
  expect(filtered.ok()).toBe(true);
  await expect(inbox.getByTestId('nc-list')).toContainText('Inspection requires a new date.');
  const archiveUrl = '**/notifications/*/archive';
  await inbox.route(archiveUrl, route => route.fulfill({ status: 503, json: { error: { code: 'SERVICE_UNAVAILABLE', message: 'Please retry archive.' } } }));
  const archive = inbox.getByRole('button', { name: /^Archive / }).first();
  const [failure] = await Promise.all([inbox.waitForResponse(archiveUrl), archive.click()]);
  expect(failure.status()).toBe(503);
  const alert = inbox.getByTestId('notifications').getByRole('alert');
  await expect(alert).toBeVisible();
  await expect(alert).toHaveText('Please retry archive.');
  await expect(inbox.getByLabel('Words')).toHaveValue('Inspection');
  await inbox.unroute(archiveUrl);
  const [retry] = await Promise.all([inbox.waitForResponse(archiveUrl), archive.click()]);
  expect(retry.url()).toBe(failure.url());
  expect(retry.ok()).toBe(true);
  await expect(alert).toHaveCount(0);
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
  const c = await company(request, 'P91', info);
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
  // The error clears as soon as the retry starts, before the new language is saved.
  const retry = page.waitForResponse(response => response.url().endsWith('/ui/preferences') && response.request().method() === 'PATCH');
  await screen.getByRole('alert').getByRole('button').click();
  expect((await retry).ok()).toBeTruthy();
  await expect(language).toBeEnabled();
  await expect(language).toHaveValue('te');
  await expect(screen.getByRole('alert')).toHaveCount(0);
  expect((await api(request, c, 'PM', 'fixture-pm', 'get', preferences)).language).toBe('te');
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

test('P092 to P094 admin templates and filtered reports', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Exercises three explicit viewport sizes.');
  test.setTimeout(150_000);
  const c = await company(request, 'P92', info);
  await api(request, c, 'PM', 'fixture-pm', 'post', '/ntf/notifications/test', {});
  await api(request, c, 'ITADM', 'fixture-it', 'post', '/comm/channels/sample', { channel: 'EMAIL', to: 'fixture@example.com' });
  const routes = [
    ['notification-templates', 'SYSADM', 'tpl-editor'],
    ['notification-deliveries', 'ITADM', 'dl-totals'],
    ['communication-log', 'ITADM', 'cl-totals'],
  ];
  for (const [name, role, ready] of routes) {
    const path = '/admin/' + name;
    const page = await as(browser, info, c, role, 'fixture-admin', path);
    if (name === 'notification-templates') {
      await page.getByTestId('table-tools').getByRole('searchbox').fill('workflow.task.assigned');
      await page.getByTestId('tpl-row-workflow.task.assigned').getByRole('button').click();
      await expect(page.getByTestId('tpl-preview')).toContainText('Purchase order');
    } else {
      await expect(page.locator('table.grid tbody tr').first()).toBeVisible();
    }
    await expect(page.getByTestId(ready)).toBeVisible();
    for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
      await page.setViewportSize({ width, height });
      if (process.env.ADMIN_LOG_CAPTURE) await page.screenshot({ path: process.env.ADMIN_LOG_CAPTURE + '-' + name + '-' + width + '.png' });
      if (!process.env.BASELINE_CAPTURE) {
        await noOverflow(page);
        const control = page.getByRole('search').getByRole('combobox').first();
        await control.focus();
        await expect(control).toBeFocused();
        expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
        await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
        const issues = await page.locator('.eng-notification-admin').evaluate(async section => {
          const result = await window.axe.run(section, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
          return result.violations.filter(issue => ['serious', 'critical'].includes(issue.impact)).map(issue => [issue.id, issue.nodes[0].target]);
        });
        expect(issues).toEqual([]);
      }
    }
    if (process.env.BASELINE_CAPTURE) continue;
    if (name === 'notification-templates') {
      const submit = page.getByRole('button', { name: 'Send for approval' });
      await expect(submit).toBeDisabled();
      const body = page.getByRole('textbox', { name: /^Text/ });
      await body.fill('Check {{unknownFact}}');
      await page.getByLabel('Reason for the change').fill('Exercise validation');
      await submit.click();
      await expect(page.getByTestId('tpl-error')).toContainText('unknownFact');
      await expect(body).toHaveValue('Check {{unknownFact}}');
      await page.route('**/templates/preview', route => route.abort());
      await body.fill('Retry preview for {{actor}}');
      await expect(page.getByTestId('tpl-preview').getByRole('alert')).toBeVisible();
      await page.unroute('**/templates/preview');
      await page.getByTestId('tpl-preview').getByRole('button').click();
      await expect(page.getByTestId('tpl-preview')).toContainText('Retry preview for anil.pd');
      let originalKey;
      await page.route('**/templates/changes', async route => {
        originalKey = route.request().headers()['idempotency-key'];
        const accepted = await route.fetch();
        expect(accepted.status()).toBe(202);
        await route.abort();
      }, { times: 1 });
      await submit.click();
      await expect(page.getByTestId('tpl-error')).toBeVisible();
      await expect(submit).toBeEnabled();
      await expect(body).toHaveValue('Retry preview for {{actor}}');
      const replay = page.waitForRequest(request => request.url().endsWith('/templates/changes'));
      await submit.click();
      expect((await replay).headers()['idempotency-key']).toBe(originalKey);
      await expect(page.getByTestId('tpl-pending')).toBeVisible();
    } else {
      const endpoint = name === 'communication-log' ? '/comm/messages' : '/ntf/deliveries';
      const data = await api(request, c, role, 'fixture-admin', 'get', endpoint);
      const day = data.rows[0].at.slice(0, 10);
      await page.getByLabel('From', { exact: true }).fill(day);
      await page.getByLabel('To', { exact: true }).fill(day);
      await expect(page.getByTestId(ready).locator('.kpi-value').first()).toHaveText(String(data.total));
      await page.route('**/export?**', route => route.abort());
      await page.getByRole('button', { name: 'Export CSV' }).click();
      await expect(page.getByText('Export failed. Try the export again.')).toBeVisible();
      await page.unroute('**/export?**');
      const words = page.getByLabel('Words');
      await words.fill('unmatched-fixture-123');
      await expect(page.getByTestId(ready).locator('.kpi-value').first()).toHaveText('0');
      await expect(page.locator('table.grid tbody tr')).toHaveCount(0);
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export CSV' }).click();
      const csv = await readFile(await (await download).path(), 'utf8');
      await page.getByLabel('From', { exact: true }).fill('2099-12-31');
      await expect(page.getByText('The end date must be on or after the start date.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
      expect(csv).not.toMatch(/fixture-pm|fixture@example.com|Test notification/i);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await (await menu(page)).locator('a[href="' + path + '"]').first().click();
    await expect(page).toHaveURL(url => url.pathname === path);
    const denied = await as(browser, info, c, 'PM', 'fixture-other', path);
    await expect(denied.getByTestId('no-permission')).toBeVisible();
    await expect((await menu(denied)).locator('a[href="' + path + '"]')).toHaveCount(0);
  }
  if (process.env.BASELINE_CAPTURE) return;
  for (const flag of ['ff.eng.p0406', 'ff.eng.p0407']) {
    const response = await request.patch('/api/v1/core/feature-flags/' + flag, {
      headers: H('SYSADM', c, 'fixture-admin'), data: { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify admin route availability' },
    });
    expect(response.ok()).toBeTruthy();
  }
  for (const [name, role] of routes) {
    const page = await as(browser, info, c, role, 'fixture-admin', '/admin/' + name);
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(page)).locator('a[href="/admin/' + name + '"]')).toHaveCount(0);
  }
});
