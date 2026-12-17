import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { menu } from './shell-helpers.js';
import { test, expect } from '@playwright/test';

// Development-header mode (port 3100). Part 04.08: a task from form to closing (evidence needed, then done), My Tasks as list, board and calendar, Team Tasks, an instruction that has nobody to
// go to, and the Department Responsibility Matrix with its approval.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4GBgYGJAQoAHhgCAh6X4CYAAAAASUVORK5CYII=', 'base64');
const H = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}` });
function watch(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|status of (400|401|403|404|409|410|422|429)|WebSocket|socket\.io/.test(m.text()) && errors.push(m.text()));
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
const ymd = (offset) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);

test('AC-01 FR-04 a task from the form to closing: evidence is asked for, the checklist and discussion work, the views show it as list, board and calendar', async ({ browser, request }, info) => {
  test.setTimeout(150_000);
  const c = await company(request, `TSK${info.project.name === 'mobile' ? 'M' : 'D'}`);
  const pm = await as(browser, info, c, 'PM', 'e2e-pm', '/tasks/new');
  const errors = watch(pm);
  await expect(pm.getByRole('heading', { name: 'New Task / Senior Instruction', level: 1 })).toBeVisible();
  const form = pm.getByTestId('task-form');
  await form.getByLabel('Title').fill('Photograph the rebar at pier 4');
  await form.getByLabel('Due date').fill(ymd(2));
  await form.getByLabel('Checklist (one item on each line)').fill('Clean the bars\nPhotograph each layer');
  await form.getByLabel('Needs evidence (a photo or a document)').check();
  await form.getByLabel('Priority').selectOption('HIGH');
  await form.getByRole('button', { name: 'Make the task' }).click();
  await expect(pm).toHaveURL(/\/tasks\/task\?id=/, { timeout: 15_000 });
  await expect(pm.getByRole('heading', { name: /TSK-\d{5}: Photograph the rebar at pier 4/ })).toBeVisible();
  await pm.getByRole('button', { name: 'Start' }).click();
  await expect(pm.getByTestId('task-notice')).toContainText('Start: done');
  // BR: evidence is needed before it is done
  await pm.getByRole('button', { name: 'Mark done' }).click();
  await expect(pm.getByTestId('task-error')).toContainText('needs evidence');
  await pm.getByRole('tab', { name: 'Evidence' }).click();
  await expect(pm.getByTestId('evidence-missing')).toBeVisible();
  await pm.getByTestId('file-input').setInputFiles([{ name: 'pier4.png', mimeType: 'image/png', buffer: PNG }]);
  await expect(pm.getByTestId('file-pier4.png')).toBeVisible();
  await expect(pm.getByTestId('evidence-ok')).toBeVisible({ timeout: 20_000 });
  // the checklist and the discussion
  await pm.getByRole('tab', { name: /Checklist/ }).click();
  await pm.getByTestId('task-checklist').getByRole('checkbox').first().click();
  await expect(pm.getByRole('tab', { name: /Checklist \(1\/2\)/ })).toBeVisible();
  await pm.getByRole('tab', { name: /Discussion/ }).click();
  await pm.getByLabel('Comment', { exact: true }).fill('Bars cleaned, photos next.');
  await pm.getByRole('button', { name: 'Comment' }).click();
  await expect(pm.getByTestId('task-discussion')).toContainText('Bars cleaned, photos next.');
  await noOverflow(pm);
  // done: with evidence it closes (no verification was asked for)
  await pm.getByRole('button', { name: 'Mark done' }).click();
  await expect(pm.getByRole('heading', { level: 2 }).locator('..').getByText('Closed', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
  await pm.getByRole('tab', { name: 'History' }).click();
  await expect(pm.getByTestId('task-history')).toContainText('close');
  // more tasks through the API: one late, one due soon, for the views
  await api(request, c, 'PM', 'e2e-pm', 'post', '/tsk/tasks', { title: 'Renew the site insurance', dueDate: ymd(-3), priority: 'URGENT' });
  await api(request, c, 'PM', 'e2e-pm', 'post', '/tsk/tasks', { title: 'Monthly reconciliation', dueDate: ymd(0), recurrence: { freq: 'MONTHLY', interval: 1 } });
  await pm.goto('/tasks');
  await expect(pm.getByRole('heading', { name: 'My Tasks', level: 1 })).toBeVisible();
  await expect(pm.getByTestId('count-open')).toHaveText('2', { timeout: 15_000 });
  await expect(pm.getByTestId('count-overdue')).toHaveText('1');
  await expect(pm.getByTestId('task-row-' + (await api(request, c, 'PM', 'e2e-pm', 'get', '/tsk/tasks?status=open&limit=1&sort=due')).rows[0].id)).toContainText('late');
  await pm.getByTestId('my-tasks').getByRole('button', { name: 'Board', exact: true }).click();
  await expect(pm.getByTestId('board-OPEN')).toContainText('Renew the site insurance');
  await expect(pm.getByTestId('board-OPEN')).toContainText('Monthly reconciliation');
  await noOverflow(pm);
  await pm.getByTestId('my-tasks').getByRole('button', { name: 'Calendar', exact: true }).click();
  await expect(pm.getByTestId('task-calendar')).toBeVisible();
  await expect(pm.getByTestId('task-calendar')).toContainText('Monthly reconciliation');
  await noOverflow(pm);
  await pm.getByTestId('my-tasks').getByRole('button', { name: 'List', exact: true }).click();
  if (info.project.name === 'mobile') await pm.getByRole('button', { name: 'Filters', exact: true }).click();
  await pm.getByRole('searchbox').or(pm.getByLabel('Words')).first().fill('insurance');
  if (info.project.name === 'mobile') await pm.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(pm.locator('[data-testid^="task-row-"]')).toHaveCount(1);
  // the work page of the day lists the open tasks
  expect(errors).toEqual([]);
});

test('FR-06 FR-05 Team Tasks shows the workload and what is late; an instruction with nobody to go to is refused with what to do', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const c = await company(request, `TTM${info.project.name === 'mobile' ? 'M' : 'D'}`);
  await api(request, c, 'PM', 'e2e-pm', 'post', '/tsk/tasks', { title: 'Late concrete test', dueDate: ymd(-4) });
  await api(request, c, 'PM', 'e2e-pm', 'post', '/tsk/tasks', { title: 'Tidy the yard', dueDate: ymd(5) });
  const pm = await as(browser, info, c, 'PM', 'e2e-pm', '/tasks/team');
  const errors = watch(pm);
  await expect(pm.getByRole('heading', { name: 'Team Tasks', level: 1 })).toBeVisible();
  await expect(pm.getByTestId('tile-open')).toHaveText('2', { timeout: 15_000 });
  await expect(pm.getByTestId('tile-overdue')).toHaveText('1');
  await expect(pm.getByTestId('person-e2e-pm')).toContainText('2');
  await expect(pm.getByTestId('overdue-list')).toContainText('Late concrete test');
  await noOverflow(pm);
  // an instruction for a topic nobody covers
  await pm.goto('/tasks/new');
  await pm.getByRole('tab', { name: 'Senior instruction by topic' }).click();
  const form = pm.getByTestId('task-form');
  await form.getByLabel('Title').fill('Brief the sites');
  await form.getByLabel('Topic (for example safety.ppe)').fill('nothing.here');
  await expect(pm.getByTestId('route-failed')).toContainText('No row of the responsibility matrix covers the topic nothing.here', { timeout: 15_000 });
  await form.getByRole('button', { name: 'Send the instruction' }).click();
  await expect(form.getByRole('alert')).toContainText('responsibility matrix', { timeout: 15_000 });
  await noOverflow(pm);
  // a person without the right: the page says so and names the permission
  const emp = await as(browser, info, c, 'EMP', 'e2e-emp', '/tasks/team');
  await expect(emp.getByText('tsk.team.view').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('AC-04 the Department Responsibility Matrix: a change is sent for approval, the matrix in force stays until the system administrator approves, then the topic routes', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const c = await company(request, `TRM${info.project.name === 'mobile' ? 'M' : 'D'}`);
  const dept = await api(request, c, 'HRMGR', 'e2e-hr', 'post', '/iam/org/departments', { code: 'HSE', name: 'Safety', kind: 'DEPARTMENT' });
  const hr = await as(browser, info, c, 'HRMGR', 'e2e-hr', '/admin/task-routing');
  const errors = watch(hr);
  await expect(hr.getByRole('heading', { name: 'Department Responsibility Matrix', level: 1 })).toBeVisible();
  await expect(hr.getByText('No topic is set up yet')).toBeVisible();
  await hr.getByRole('button', { name: 'Add a topic' }).click();
  const row = hr.getByTestId('row-0');
  await row.getByLabel('Topic code').fill('safety.ppe');
  await row.getByLabel('Topic name').fill('Protective equipment');
  await row.getByLabel('Department').selectOption(String(dept.id));
  await row.getByLabel('Responsible role (code)').fill('PM');
  await row.getByLabel('Days to do it').fill('3');
  await row.getByLabel('Needs evidence').check();
  await hr.getByLabel('Reason for the change').fill('Safety asked for it');
  await hr.getByRole('button', { name: 'Send for approval' }).click();
  await expect(hr.getByTestId('rm-notice')).toContainText('Sent for approval');
  await expect(hr.getByTestId('rm-pending')).toBeVisible();
  await expect(hr.getByText('No topic is set up yet')).toBeVisible();
  await noOverflow(hr);
  // the system administrator approves
  const tasks = await api(request, c, 'SYSADM', 'e2e-sys', 'get', '/workflow/tasks?mine=assigned');
  const task = tasks.rows.find((t) => JSON.stringify(t).includes('TSK_ROUTING'));
  await api(request, c, 'SYSADM', 'e2e-sys', 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'ok' });
  await hr.reload();
  await expect(hr.getByTestId('topic-safety.ppe')).toContainText('Protective equipment');
  await expect(hr.getByTestId('topic-safety.ppe')).toContainText('Safety');
  expect(errors).toEqual([]);
  // a person who may not see it
  const emp = await as(browser, info, c, 'EMP', 'e2e-emp', '/admin/task-routing');
  await expect(emp.getByText('tsk.routing.view').first()).toBeVisible();
});

test('P097 personal task scope, Back and export recovery', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Exercises three explicit viewports.');
  test.setTimeout(120000);
  const c = await company(request, 'P97');
  const owner = 'fixture-pm';
  for (const [title, priority, dueDate] of [['Inspect slab', 'HIGH', ymd(-1)], ['Inspect crane', 'LOW', ymd(-1)], ['Inspect forms', 'HIGH', ymd(2)]]) {
    await api(request, c, 'PM', owner, 'post', '/tsk/tasks', { title, priority, dueDate });
  }
  const page = await as(browser, info, c, 'PM', owner, '/tasks');
  const screen = page.getByTestId('my-tasks');
  await expect(page.getByTestId('count-open')).toHaveText('3');
  await expect(screen.getByRole('row', { name: /Inspect slab/ })).toBeVisible();
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    if (!process.env.P097_BASELINE) {
      await noOverflow(page);
      const control = screen.getByRole('button', { name: 'List', exact: true });
      await control.focus();
      await expect(control).toBeFocused();
      expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
      const issues = await screen.evaluate(async el => {
        const result = await window.axe.run(el, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
        return result.violations.filter(v => ['critical', 'serious'].includes(v.impact)).map(v => [v.id, v.nodes[0].target]);
      });
      expect(issues).toEqual([]);
    }
    if (process.env.P097_CAPTURE) await page.screenshot({ path: process.env.P097_CAPTURE + '-' + width + '.png', fullPage: true });
  }
  if (process.env.P097_BASELINE) return;
  await screen.getByRole('button', { name: 'Filters', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Filters' });
  await sheet.getByLabel('Priority').selectOption('HIGH');
  await sheet.getByLabel('Words').fill('Inspect');
  await sheet.getByLabel('Overdue only').check();
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(screen.locator('tbody tr')).toHaveCount(1);
  await expect(screen.locator('tbody')).toContainText('Inspect slab');
  await expect(page.getByTestId('count-open')).toHaveText('3');
  await screen.getByRole('button', { name: 'Board', exact: true }).click();
  await screen.getByRole('link', { name: /Inspect slab/ }).click();
  await expect(page).toHaveURL(/tasks\/task\?id=/);
  await page.goBack();
  await expect(page.getByTestId('board-OPEN')).toContainText('Inspect slab');
  await expect(page.getByTestId('board-OPEN')).not.toContainText('Inspect crane');
  await page.route('**/tsk/tasks/export?**', route => route.abort());
  await screen.getByRole('button', { name: 'Export CSV' }).click();
  await expect(screen.getByText('Export failed. Try the export again.')).toBeVisible();
  await page.unroute('**/tsk/tasks/export?**');
  for (const format of ['CSV', 'PDF', 'XLSX']) {
    const download = page.waitForEvent('download');
    await screen.getByRole('button', { name: 'Export ' + format }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('tasks.' + format.toLowerCase());
    if (format === 'CSV') {
      const csv = await readFile(await file.path(), 'utf8');
      expect(csv).toContain('Inspect slab');
      expect(csv).not.toMatch(/Inspect crane|Inspect forms/);
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await screen.getByRole('button', { name: 'Clear filters' }).click();
  await screen.getByRole('button', { name: 'Calendar', exact: true }).click();
  await screen.getByRole('button', { name: 'Next month' }).click();
  const calendarExport = page.waitForRequest(r => r.url().includes('/tsk/tasks/export?'));
  await screen.getByRole('button', { name: 'Export CSV' }).click();
  const search = new URL((await calendarExport).url()).searchParams;
  expect(search.get('from')).toMatch(/-01$/);
  expect(search.get('to').slice(0, 7)).toBe(search.get('from').slice(0, 7));
  for (let i = 0; i < 23; i++) await api(request, c, 'PM', owner, 'post', '/tsk/tasks', { title: 'Site checklist ' + i });
  await page.reload();
  await screen.getByRole('button', { name: 'List', exact: true }).click();
  await screen.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(screen.locator('tbody tr')).toHaveCount(1);
  await expect(screen.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await screen.locator('tbody a').click();
  await page.goBack();
  await expect(screen.getByText(/26 .*page 2 of 2/)).toBeVisible();
  const outsider = await as(browser, info, c, 'EMP', 'fixture-other', '/tasks');
  await expect(outsider.getByTestId('empty-state')).toBeVisible();
  await expect(outsider.getByRole('tab', { name: 'My team' })).toHaveCount(0);
  const denied = await request.get('/api/v1/tsk/tasks/export?view=team&format=csv', { headers: H('EMP', c, 'fixture-other') });
  expect(denied.status()).toBe(403);
  await page.goto('/');
  await (await menu(page)).locator('a[href="/tasks"]').first().click();
  await expect(screen).toBeVisible();
  await api(request, c, 'SYSADM', 'fixture-admin', 'patch', '/core/feature-flags/ff.eng.p0408', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify task route' });
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/tasks"]')).toHaveCount(0);
});

test('P098 task form, conflicts, duplicates, return and verify, restricted roles', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Exercises three explicit viewports.');
  test.setTimeout(180000);
  const c = await company(request, 'P98');
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  for (const [user, role] of [['fixture-pm', 'PM'], ['fixture-se', 'SE'], ['fixture-watch', 'EMP'], ['fixture-other', 'EMP']]) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, user, user, JSON.stringify([role]), user + '@example.invalid');
  db.close();
  const task = await api(request, c, 'PM', 'fixture-pm', 'post', '/tsk/tasks', { title: 'Inspect pier 4 rebar', description: 'Check spacing and cover before the pour.', dueDate: ymd(5), priority: 'HIGH', assignees: ['fixture-se'], watchers: ['fixture-watch'], checklist: ['Clean the bars', 'Photograph each layer'], requiresVerification: true });
  const other = await api(request, c, 'PM', 'fixture-pm', 'post', '/tsk/tasks', { title: 'Order cover blocks', dueDate: ymd(3) });
  const url = '/tasks/task?id=' + task.id;
  const page = await as(browser, info, c, 'PM', 'fixture-pm', url);
  const errors = watch(page);
  const screen = page.getByTestId('task-page');
  await expect(page.getByRole('heading', { name: task.taskNo + ': Inspect pier 4 rebar' })).toBeVisible();
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    if (!process.env.P098_BASELINE) {
      await noOverflow(page);
      const tab = screen.getByRole('tab', { name: 'Details' });
      await tab.focus();
      await page.keyboard.press('ArrowRight');
      await expect(screen.getByRole('tab', { name: /Checklist/ })).toBeFocused();
      await expect(screen.getByRole('tab', { name: /Checklist/ })).toHaveAttribute('aria-selected', 'true');
      await expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', await screen.getByRole('tab', { name: /Checklist/ }).getAttribute('id'));
      await page.keyboard.press('ArrowLeft');
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      const small = await screen.locator('button:visible, a.btn:visible').evaluateAll(els => els.filter(e => e.getBoundingClientRect().height < 44).map(e => e.textContent));
      expect(small).toEqual([]);
      await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
      const issues = await screen.evaluate(async el => {
        const result = await window.axe.run(el, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
        return result.violations.filter(v => ['critical', 'serious'].includes(v.impact)).map(v => [v.id, v.nodes[0].target]);
      });
      expect(issues).toEqual([]);
    }
    if (process.env.P098_CAPTURE) await page.screenshot({ path: process.env.P098_CAPTURE + '-' + width + '.png', fullPage: true });
  }
  if (process.env.P098_BASELINE) return;
  await page.setViewportSize({ width: 1280, height: 800 });

  // the edit opens on Details from any tab; an untouched form saves nothing new and the client refuses invalid values without a request
  let patches = 0;
  page.on('request', r => { if (r.method() === 'PATCH' && r.url().includes('/tsk/tasks/')) patches++; });
  await screen.getByRole('tab', { name: /Checklist/ }).click();
  await screen.getByRole('button', { name: 'Change the task' }).click();
  const form = screen.getByRole('form', { name: 'Change the task' });
  await expect(form).toBeVisible();
  await expect(screen.getByRole('tab', { name: 'Details' })).toHaveAttribute('aria-selected', 'true');
  await form.getByLabel('Title').fill('ab');
  await form.getByLabel('Due date').fill('');
  await form.getByLabel('Description').fill('Use the new mesh drawing.');
  await form.getByRole('button', { name: 'Save' }).click();
  const summary = form.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Title: Give the task a title of at least 3 characters');
  await expect(summary).toContainText('Due date: A due date cannot be removed. Choose a new date.');
  await expect(form.getByLabel('Title')).toHaveAttribute('aria-invalid', 'true');
  await summary.getByRole('link', { name: /Title/ }).click();
  await expect(form.getByLabel('Title')).toBeFocused();
  await expect(form.getByLabel('Description')).toHaveValue('Use the new mesh drawing.');
  expect(patches).toBe(0);
  if (process.env.P098_CAPTURE) await page.screenshot({ path: process.env.P098_CAPTURE + '-errors-1280.png', fullPage: true });

  // someone else changes the task: the conflict keeps what was typed and loads the latest version on request
  await form.getByLabel('Title').fill('Inspect pier 4 rebar and cover');
  await form.getByLabel('Due date').fill(ymd(6));
  await api(request, c, 'PM', 'fixture-pm', 'patch', '/tsk/tasks/' + task.id, { priority: 'URGENT', version: task.version });
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(summary).toContainText('changed by someone else');
  await expect(form.getByLabel('Description')).toHaveValue('Use the new mesh drawing.');
  await form.getByRole('button', { name: 'Load the latest version' }).click();
  await expect(form.getByTestId('task-reloaded')).toContainText('Your changes are kept');
  await expect(form.getByLabel('Priority')).toHaveValue('URGENT');
  await expect(form.getByLabel('Title')).toHaveValue('Inspect pier 4 rebar and cover');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(screen.getByTestId('task-notice')).toHaveText('Saved.');
  await expect(page.getByRole('heading', { name: task.taskNo + ': Inspect pier 4 rebar and cover' })).toBeVisible();
  await expect(screen.getByTestId('task-details')).toContainText('Use the new mesh drawing.');
  // a cleared description is saved as cleared
  await screen.getByRole('button', { name: 'Change the task' }).click();
  await form.getByLabel('Description').fill('');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(screen.getByTestId('task-notice')).toHaveText('Saved.');
  await expect(screen.getByTestId('task-details').locator('dd').first()).toHaveText('None');

  // a double press adds one checklist item
  let adds = 0;
  await page.route('**/tsk/tasks/*/checklist', async route => { adds++; await new Promise(r => setTimeout(r, 600)); await route.continue(); });
  await screen.getByRole('tab', { name: /Checklist/ }).click();
  await screen.getByLabel('New item').fill('Check cover blocks');
  await screen.getByRole('button', { name: 'Add', exact: true }).dblclick();
  await expect(screen.getByRole('tab', { name: 'Checklist (0/3)' })).toBeVisible();
  expect(adds).toBe(1);
  await page.unroute('**/tsk/tasks/*/checklist');
  // an error stays with the section it belongs to
  await screen.getByRole('tab', { name: 'Dependencies' }).click();
  await screen.getByLabel('Task number or ID').fill('999999');
  await screen.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(screen.getByTestId('task-depends').getByRole('alert')).toContainText('does not exist');
  await screen.getByRole('tab', { name: /Checklist/ }).click();
  await expect(screen.getByTestId('task-checklist').getByRole('alert')).toHaveCount(0);
  await expect(screen.getByTestId('task-error')).toHaveCount(0);
  await screen.getByRole('tab', { name: 'Dependencies' }).click();
  await screen.getByLabel('Task number or ID').fill(String(other.id));
  await screen.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(screen.getByTestId('task-depends')).toContainText('Order cover blocks');
  await screen.getByRole('button', { name: 'Remove' }).click();
  await expect(screen.getByTestId('task-depends').getByRole('link')).toHaveCount(0);
  // limited connectivity: the comment is kept and can be sent again
  await page.route('**/tsk/tasks/*/comments', route => route.abort());
  await screen.getByRole('tab', { name: 'Discussion' }).click();
  await screen.getByLabel('Comment', { exact: true }).fill('Cover blocks arrive Monday.');
  await screen.getByRole('button', { name: 'Comment' }).click();
  await expect(screen.getByTestId('task-discussion').getByRole('alert')).toContainText('Cannot reach the server');
  await expect(screen.getByRole('textbox', { name: 'Comment' })).toHaveValue('Cover blocks arrive Monday.');
  await page.unroute('**/tsk/tasks/*/comments');
  await screen.getByRole('button', { name: 'Comment' }).click();
  await expect(screen.getByTestId('task-discussion').locator('li')).toContainText('Cover blocks arrive Monday.');

  // done, sent back with a reason, done again, then verified (and so closed) by the person who gave it
  await api(request, c, 'SE', 'fixture-se', 'post', '/tsk/tasks/' + task.id + '/start', {});
  await api(request, c, 'SE', 'fixture-se', 'post', '/tsk/tasks/' + task.id + '/complete', {});
  await page.reload();
  const actions = screen.getByRole('group', { name: 'What you can do' });
  await expect(actions.getByRole('button', { name: 'Verify' })).toBeVisible();
  await actions.getByRole('button', { name: 'Send back' }).click();
  const back = screen.getByRole('form', { name: 'Send back' });
  await expect(back.getByRole('button', { name: 'Send back' })).toBeDisabled();
  await back.getByLabel(/Why\?/).fill('Photos are blurred');
  await back.getByRole('button', { name: 'Send back' }).click();
  await expect(screen.getByTestId('task-notice')).toContainText('Send back: done');
  await expect(actions.getByRole('button', { name: 'Verify' })).toHaveCount(0);
  const retry = await request.post('/api/v1/tsk/tasks/' + task.id + '/verify', { headers: H('PM', c, 'fixture-pm'), data: {} });
  expect(retry.status()).toBeGreaterThanOrEqual(400);
  await api(request, c, 'SE', 'fixture-se', 'post', '/tsk/tasks/' + task.id + '/complete', {});
  await page.reload();
  await actions.getByRole('button', { name: 'Verify' }).click();
  await expect(screen.getByTestId('task-notice')).toContainText('Verify: done');
  await expect(screen.locator('header').getByText('Closed', { exact: true })).toBeVisible();
  await expect(actions.getByRole('button')).toHaveCount(1);
  await expect(actions.getByRole('button', { name: 'Send back' })).toBeVisible();
  await expect(screen.getByRole('button', { name: 'Change the task' })).toHaveCount(0);
  await screen.getByRole('tab', { name: 'History' }).click();
  await expect(screen.getByTestId('task-history')).toContainText('reopen');
  await expect(screen.getByTestId('task-history')).toContainText('Photos are blurred');
  expect(errors).toEqual([]);

  // restricted roles: the doer cannot change or verify; a watcher only reads and comments; a stranger is told it was not found
  expect((await request.patch('/api/v1/tsk/tasks/' + other.id, { headers: H('SE', c, 'fixture-se'), data: { title: 'Changed' } })).status()).toBe(404);
  const doer = await api(request, c, 'PM', 'fixture-pm', 'post', '/tsk/tasks', { title: 'Grout the bearings', assignees: ['fixture-se'], watchers: ['fixture-watch'], requiresVerification: true });
  expect((await request.patch('/api/v1/tsk/tasks/' + doer.id, { headers: H('SE', c, 'fixture-se'), data: { title: 'Changed' } })).status()).toBe(403);
  await api(request, c, 'SE', 'fixture-se', 'post', '/tsk/tasks/' + doer.id + '/complete', {});
  expect((await request.post('/api/v1/tsk/tasks/' + doer.id + '/verify', { headers: H('SE', c, 'fixture-se'), data: {} })).status()).toBe(403);
  const watcher = await as(browser, info, c, 'EMP', 'fixture-watch', '/tasks/task?id=' + doer.id);
  await expect(watcher.getByRole('heading', { name: doer.taskNo + ': Grout the bearings' })).toBeVisible();
  await expect(watcher.getByRole('group', { name: 'What you can do' }).getByRole('button')).toHaveCount(0);
  await expect(watcher.getByRole('button', { name: 'Change the task' })).toHaveCount(0);
  await expect(watcher.getByRole('button', { name: /^Remove / })).toHaveCount(0);
  const stranger = await as(browser, info, c, 'EMP', 'fixture-other', url);
  await expect(stranger.getByText('This task was not found')).toBeVisible();
  expect((await request.get('/api/v1/tsk/tasks/' + task.id, { headers: H('EMP', c, 'fixture-other') })).status()).toBe(404);

  // the menu entry opens the page without a task; the company flag gates the direct link and the menu
  await page.goto('/');
  await (await menu(page)).locator('a[href="/tasks/task"]').first().click();
  await expect(page.getByText('No task chosen')).toBeVisible();
  await page.getByRole('button', { name: 'Open My Tasks' }).click();
  await expect(page.getByTestId('my-tasks')).toBeVisible();
  await api(request, c, 'SYSADM', 'fixture-admin', 'patch', '/core/feature-flags/ff.eng.p0408', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify task route' });
  await page.goto(url);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/tasks/task"]')).toHaveCount(0);
});

test('P099 new task: draft scope, validation, idempotent retry, instruction routing, restricted roles', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Exercises three explicit viewports.');
  test.setTimeout(180000);
  const c = await company(request, 'P99');
  const dept = await api(request, c, 'HRMGR', 'fixture-hr', 'post', '/iam/org/departments', { code: 'HSE', name: 'Safety', kind: 'DEPARTMENT' });
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  for (const [user, role] of [['p99-pm', 'PM'], ['p99-se', 'SE'], ['p99-emp', 'EMP']]) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, user, user, JSON.stringify([role]), user + '@example.invalid');
  db.prepare("INSERT INTO tsk_routing_matrix (company_id, topic_code, topic_name, department_id, role_code, fallback_user_ref, default_due_days, effective_from, status, created_by) VALUES (?, 'safety.ppe', 'Protective equipment', ?, 'SE', 'p99-se', 3, '2026-01-01', 'ACTIVE', 'fixture')").run(c, dept.id);
  db.close();
  const page = await as(browser, info, c, 'PM', 'p99-pm', '/tasks/new');
  const errors = watch(page);
  const screen = page.getByTestId('new-task');
  const form = page.getByTestId('task-form');
  await expect(page.getByRole('heading', { name: 'New Task / Senior Instruction', level: 1 })).toBeVisible();
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    if (!process.env.P099_BASELINE) {
      await noOverflow(page);
      const tab = screen.getByRole('tab', { name: 'Task', exact: true });
      await tab.focus();
      await page.keyboard.press('ArrowRight');
      await expect(screen.getByRole('tab', { name: 'Senior instruction by topic' })).toBeFocused();
      await expect(form.getByLabel('Topic (for example safety.ppe)')).toBeVisible();
      await expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', await screen.getByRole('tab', { name: 'Senior instruction by topic' }).getAttribute('id'));
      await page.keyboard.press('ArrowLeft');
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      const small = await screen.locator('button:visible, .actions > a:visible, label:has(input[type="checkbox"]):visible').evaluateAll(els => els.filter(e => e.getBoundingClientRect().height < 44).map(e => e.textContent));
      expect(small).toEqual([]);
      await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
      const issues = await screen.evaluate(async el => {
        const result = await window.axe.run(el, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
        return result.violations.filter(v => ['critical', 'serious'].includes(v.impact)).map(v => [v.id, v.nodes[0].target]);
      });
      expect(issues).toEqual([]);
    }
    if (process.env.P099_CAPTURE) await page.screenshot({ path: process.env.P099_CAPTURE + '-' + width + '.png', fullPage: true });
  }
  if (process.env.P099_BASELINE) return;
  await page.setViewportSize({ width: 1280, height: 800 });
  const key = 'erp.task.draft:' + c + ':p99-pm';
  const stored = () => page.evaluate(k => localStorage.getItem(k), key);

  // an untouched form keeps no draft and restores nothing
  expect(await stored()).toBeNull();
  await page.reload();
  await expect(form.getByLabel('Title')).toHaveValue('');
  await expect(screen.getByTestId('draft-restored')).toHaveCount(0);

  // negative validation: nothing is sent, the summary names each field and moves to it, typed values stay
  let posts = 0;
  page.on('request', r => { if (r.method() === 'POST' && /\/tsk\/(tasks|instructions)$/.test(new URL(r.url()).pathname)) posts++; });
  await form.getByLabel('Description').fill('Cap reinforcement as per drawing R-12.');
  await form.getByLabel('Repeats').selectOption('WEEKLY');
  await form.getByLabel('Every how many').fill('60');
  await form.getByRole('button', { name: 'Make the task' }).click();
  const summary = form.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Title: Give the task a title of at least 3 characters');
  await expect(summary).toContainText('Due date: A recurring task needs the date of its first occurrence.');
  await expect(summary).toContainText('Every how many: Repeat every 1 to 52 periods.');
  await summary.getByRole('link', { name: /Title/ }).click();
  await expect(form.getByLabel('Title')).toBeFocused();
  await expect(form.getByLabel('Title')).toHaveAttribute('aria-invalid', 'true');
  await expect(form.getByLabel('Description')).toHaveValue('Cap reinforcement as per drawing R-12.');
  expect(posts).toBe(0);
  if (process.env.P099_CAPTURE) await page.screenshot({ path: process.env.P099_CAPTURE + '-errors-1280.png', fullPage: true });

  // the draft is kept for this person and company only; an old unscoped draft is dropped
  await form.getByLabel('Title').fill('Pour the pier 5 cap');
  await expect.poll(async () => JSON.parse(await stored() ?? '{}').title).toBe('Pour the pier 5 cap');
  await page.reload();
  await expect(screen.getByTestId('draft-restored')).toBeVisible();
  await expect(form.getByLabel('Title')).toHaveValue('Pour the pier 5 cap');
  const shared = await page.context().newPage(); // same device storage, without the PM identity the helper sets on every load
  await shared.goto('/tasks/new');
  await expect(shared.getByTestId('task-form').getByLabel('Title')).toHaveValue('Pour the pier 5 cap'); // booted as the PM before the identity changes
  await shared.evaluate(([k]) => { localStorage.setItem('erp.dev.identity', JSON.stringify({ user: 'p99-emp', roles: 'EMP', company: k })); localStorage.setItem('erp.task.draft', JSON.stringify({ title: 'Someone else', assignee: 'p99-se' })); }, [String(c)]);
  await shared.reload();
  await expect(shared.getByText('A task for yourself.')).toBeVisible({ timeout: 15000 });
  await expect(shared.getByTestId('task-form').getByLabel('Title')).toHaveValue('');
  await expect(shared.getByTestId('draft-restored')).toHaveCount(0);
  expect(await shared.evaluate(() => localStorage.getItem('erp.task.draft'))).toBeNull();
  await shared.close();
  await page.goto('/tasks/new');
  await expect(form.getByLabel('Title')).toHaveValue('Pour the pier 5 cap');

  // a valid task for someone else; the response is lost once, the retry carries the same key and makes one task
  await form.getByLabel('Every how many').fill('2');
  await form.getByLabel('Due date').fill(ymd(4));
  await form.getByLabel('Checklist (one item on each line)').fill('Check the cover\nPhotograph the cage');
  await form.getByLabel('Needs evidence (a photo or a document)').check();
  await form.getByRole('combobox', { name: /Give it to/ }).fill('p99-se');
  await page.getByRole('option', { name: /p99-se/ }).first().click();
  const keys = [];
  await page.route('**/tsk/tasks', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    keys.push(route.request().headers()['idempotency-key']);
    if (keys.length === 1) { await route.fetch(); return route.abort(); }
    await new Promise(r => setTimeout(r, 400));
    return route.continue();
  });
  await form.getByRole('button', { name: 'Make the task' }).click();
  await expect(summary).toContainText('Cannot reach the server');
  await expect(form.getByLabel('Title')).toHaveValue('Pour the pier 5 cap');
  await form.getByRole('button', { name: 'Make the task' }).dblclick();
  await expect(page).toHaveURL(/\/tasks\/task\?id=/, { timeout: 15000 });
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
  await page.unroute('**/tsk/tasks');
  const made = await api(request, c, 'PM', 'p99-pm', 'get', '/tsk/tasks?view=created&q=pier%205');
  expect(made.total).toBe(1);
  await expect(page.getByTestId('task-recurrence')).toHaveText('every 2 weeks');
  await expect(page.getByTestId('task-people')).toContainText('p99-se');
  expect(await stored()).toBeNull();

  // an instruction: the preview names the person, a failed preview says so, the instruction is routed
  await page.goto('/tasks/new');
  await expect(form.getByLabel('Title')).toHaveValue('');
  await screen.getByRole('tab', { name: 'Senior instruction by topic' }).click();
  await form.getByLabel('Title').fill('Issue harnesses at pier 5');
  await page.route('**/tsk/tasks/route?**', route => route.abort());
  await form.getByLabel('Topic (for example safety.ppe)').fill('safety.ppe');
  await expect(screen.getByTestId('route-error')).toContainText('Cannot reach the server');
  await page.unroute('**/tsk/tasks/route?**');
  await form.getByLabel('Topic (for example safety.ppe)').fill('safety.pp');
  await form.getByLabel('Topic (for example safety.ppe)').fill('safety.ppe');
  await expect(screen.getByTestId('route-employee')).toHaveText('p99-se');
  await form.getByLabel('Topic (for example safety.ppe)').fill('Safety PPE');
  await form.getByRole('button', { name: 'Send the instruction' }).click();
  await expect(summary).toContainText('Use lower-case words such as safety.ppe');
  await form.getByLabel('Topic (for example safety.ppe)').fill('safety.ppe');
  await form.getByRole('button', { name: 'Send the instruction' }).click();
  await expect(page).toHaveURL(/\/tasks\/task\?id=/, { timeout: 15000 });
  await expect(page.getByTestId('task-routing')).toContainText('p99-se');
  await expect(page.getByTestId('task-details')).toContainText('Instruction from a senior');
  expect(errors).toEqual([]);

  // restricted: a person without the rights makes tasks only for themselves
  const emp = await as(browser, info, c, 'EMP', 'p99-emp', '/tasks/new');
  await expect(emp.getByText('A task for yourself.')).toBeVisible();
  await expect(emp.getByRole('tab')).toHaveCount(0);
  await expect(emp.getByRole('combobox', { name: /Give it to/ })).toHaveCount(0);
  expect((await request.post('/api/v1/tsk/instructions', { headers: H('EMP', c, 'p99-emp'), data: { title: 'Brief the site', topicCode: 'safety.ppe' } })).status()).toBe(403);
  expect((await request.post('/api/v1/tsk/tasks', { headers: H('EMP', c, 'p99-emp'), data: { title: 'Brief the site', assignees: ['p99-se'] } })).status()).toBe(403);
  await emp.getByTestId('task-form').getByLabel('Title').fill('Renew my safety card');
  await emp.getByTestId('task-form').getByRole('button', { name: 'Make the task' }).click();
  await expect(emp).toHaveURL(/\/tasks\/task\?id=/, { timeout: 15000 });

  // the menu entry and the company flag
  await page.goto('/');
  await (await menu(page)).locator('a[href="/tasks/new"]').first().click();
  await expect(page.getByRole('heading', { name: 'New Task / Senior Instruction', level: 1 })).toBeVisible();
  await api(request, c, 'SYSADM', 'fixture-admin', 'patch', '/core/feature-flags/ff.eng.p0408', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify task route' });
  await page.goto('/tasks/new');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/tasks/new"]')).toHaveCount(0);
});

test('P100 team tasks: reconciled totals, IST date boundaries, drill-down, exports, scope and denial', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Exercises three explicit viewports.');
  test.setTimeout(180000);
  const c = await company(request, 'P100');
  const x = await company(request, 'P100X');
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  for (const [user, role, co] of [['p100-pm', 'PM', c], ['p100-se', 'SE', c], ['p100-qs', 'QS', c], ['p100-emp', 'EMP', c], ['p100-xse', 'SE', x]]) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(co, user, user, JSON.stringify([role]), user + '@example.invalid');
  const pa = await api(request, c, 'PM', 'p100-pm', 'post', '/iam/org/projects', { code: 'P100A', name: 'Ring Road', type: 'ROAD' });
  const pb = await api(request, c, 'PM', 'p100-pm', 'post', '/iam/org/projects', { code: 'P100B', name: 'River Bridge', type: 'BRIDGE' });
  const mk = (body) => api(request, c, 'PM', 'p100-pm', 'post', '/tsk/tasks', body);
  const t1 = await mk({ title: 'Cube test report', assignees: ['p100-se'], dueDate: ymd(-3), priority: 'HIGH', projectId: pa.id });
  await mk({ title: 'Shuttering check', assignees: ['p100-se'], dueDate: ymd(2), projectId: pa.id });
  const t3 = await mk({ title: 'Bearing levels', assignees: ['p100-qs'], dueDate: ymd(-1), priority: 'URGENT', projectId: pb.id });
  await mk({ title: 'Joint survey', assignees: ['p100-se', 'p100-qs'], dueDate: ymd(5) });
  const t5 = await mk({ title: 'Measurement sheet', assignees: ['p100-qs'], requiresVerification: true });
  const t6 = await mk({ title: 'Site photos', assignees: ['p100-se'] });
  const t7 = await mk({ title: 'Old drawing return', assignees: ['p100-se'] });
  await api(request, c, 'QS', 'p100-qs', 'post', '/tsk/tasks/' + t3.id + '/block', { reason: 'Waiting for the survey team' });
  await api(request, c, 'QS', 'p100-qs', 'post', '/tsk/tasks/' + t5.id + '/complete', {});
  await api(request, c, 'SE', 'p100-se', 'post', '/tsk/tasks/' + t6.id + '/complete', {});
  await api(request, c, 'SE', 'p100-se', 'post', '/tsk/tasks/' + t7.id + '/complete', {});
  await api(request, x, 'PM', 'p100-xpm', 'post', '/tsk/tasks', { title: 'Other company task', assignees: ['p100-xse'], dueDate: ymd(-2) });
  // date boundaries in India time: one task made 30 minutes into the first day of this week's bucket, one closed 30 minutes into the 30th day back
  const ist = (day, time) => new Date(Date.parse(day + 'T' + time + '+05:30')).toISOString();
  db.prepare('UPDATE tsk_tasks SET created_at = ? WHERE id = ?').run(ist(ymd(-6), '00:30:00'), t1.id);
  db.prepare('UPDATE tsk_tasks SET closed_at = ?, created_at = ? WHERE id = ?').run(ist(ymd(-30), '00:30:00'), ist(ymd(-40), '10:00:00'), t7.id);
  db.prepare('UPDATE tsk_tasks SET escalation_level = 1 WHERE id = ?').run(t1.id);
  db.close();

  const page = await as(browser, info, c, 'PM', 'p100-pm', '/tasks/team');
  const errors = watch(page);
  const screen = page.getByTestId('team-tasks');
  await expect(page.getByRole('heading', { name: 'Team Tasks', level: 1 })).toBeVisible();
  await expect(page.getByTestId('tile-open')).toHaveText('4');
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    if (!process.env.P100_BASELINE) {
      await noOverflow(page);
      const small = await screen.locator('button:visible, a:visible').evaluateAll(els => els.filter(e => e.getBoundingClientRect().height < 44).map(e => e.textContent));
      expect(small).toEqual([]);
      await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
      const issues = await screen.evaluate(async el => {
        const result = await window.axe.run(el, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
        return result.violations.filter(v => ['critical', 'serious'].includes(v.impact)).map(v => [v.id, v.nodes[0].target]);
      });
      expect(issues).toEqual([]);
    }
    if (process.env.P100_CAPTURE) await page.screenshot({ path: process.env.P100_CAPTURE + '-' + width + '.png', fullPage: true });
  }
  if (process.env.P100_BASELINE) return;
  await page.setViewportSize({ width: 1280, height: 800 });

  // the tiles reconcile with the controlled input; the other company's late task is not counted
  const tiles = { open: '4', overdue: '2', blocked: '1', escalated: '1', verify: '1', closed: '2' };
  for (const [k, v] of Object.entries(tiles)) await expect(page.getByTestId('tile-' + k)).toHaveText(v);
  await expect(page.getByTestId('tt-scope')).toContainText('All your projects');
  await expect(page.getByTestId('tt-scope')).toContainText('India time');
  await expect(page.getByTestId('person-p100-se')).toContainText('3');
  await expect(page.getByTestId('person-p100-qs')).toContainText('2');
  await expect(page.getByTestId('tt-count-note')).toContainText('counts once for each person');
  await expect(page.getByTestId('overdue-list').locator('li')).toHaveCount(2);
  await expect(page.getByTestId('overdue-list')).not.toContainText('Other company task');
  await expect(page.getByTestId('overdue-list')).toContainText('level 1');

  // the exports carry the same figures under honest headings, and the week buckets follow India dates
  const csv = async (i) => { const d = page.waitForEvent('download'); await screen.getByRole('button', { name: 'CSV' }).nth(i).click(); return readFile(await (await d).path(), 'utf8'); };
  const workload = (await csv(0)).replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  expect(workload[0]).toBe(',"Open, not overdue",Overdue');
  expect(workload.slice(1).sort()).toEqual(['p100-qs,1,1', 'p100-se,2,1']);
  const trend = (await csv(1)).replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  expect(trend).toHaveLength(9);
  expect(trend.at(-1).split(',').slice(-2)).toEqual(['6', '1']);
  const earlier = trend.slice(1, -1).map(r => r.split(',').slice(-2).map(Number));
  expect([earlier.reduce((a, r) => a + r[0], 0), earlier.reduce((a, r) => a + r[1], 0)]).toEqual([1, 1]); // only the old drawing return: made 40 days ago, closed 30 days ago

  // a project narrows every figure; the tiles then stop offering a list that would not match
  await screen.getByRole('combobox', { name: 'Project' }).fill('Ring');
  await page.getByRole('option', { name: /Ring Road/ }).first().click();
  await expect(page.getByTestId('tile-open')).toHaveText('2');
  await expect(page.getByTestId('tile-overdue')).toHaveText('1');
  await expect(page.getByTestId('tile-blocked')).toHaveText('0');
  await expect(page.getByTestId('tt-scope')).toContainText('Ring Road');
  await expect(page.getByTestId('person-p100-qs')).toHaveCount(0);
  await expect(screen.getByRole('link', { name: /See these tasks/ })).toHaveCount(0);
  await screen.getByRole('button', { name: 'All my projects' }).click();
  await expect(page.getByTestId('tile-open')).toHaveText('4');

  // drill-down: the overdue tile opens the team's overdue list with the same count
  await screen.getByTestId('drill-overdue').click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(page.getByRole('tab', { name: 'My team' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('my-tasks').locator('tbody tr')).toHaveCount(2);
  await page.goBack();
  await screen.getByTestId('drill-blocked').click();
  await expect(page.getByTestId('my-tasks').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('my-tasks').locator('tbody')).toContainText('Bearing levels');
  await page.goBack();
  await screen.getByTestId('drill-open').click();
  await expect(page.getByTestId('my-tasks').locator('tbody tr')).toHaveCount(4);
  await page.goBack();

  // limited connectivity: the error offers a retry that recovers
  await page.route('**/tsk/dashboard**', route => route.abort());
  await page.reload();
  await expect(screen.getByText('The figures could not be loaded')).toBeVisible();
  await page.unroute('**/tsk/dashboard**');
  await screen.getByRole('button', { name: /Try again|Retry/ }).click();
  await expect(page.getByTestId('tile-open')).toHaveText('4');
  expect(errors.filter(e => !/ERR_FAILED|net::/.test(e))).toEqual([]);

  // no data: a team with no tasks
  const empty = await company(request, 'P100E');
  const blank = await as(browser, info, empty, 'PM', 'p100-epm', '/tasks/team');
  await expect(blank.getByText('No open tasks in your team')).toBeVisible();
  await expect(blank.getByTestId('tile-open')).toHaveText('0');
  await expect(blank.getByText('Nothing is overdue.')).toBeVisible();

  // denied: people without tsk.team.view, on the page, the API and the menu
  for (const [role, user] of [['EMP', 'p100-emp'], ['SE', 'p100-se']]) {
    const denied = await as(browser, info, c, role, user, '/tasks/team');
    await expect(denied.getByText('tsk.team.view').first()).toBeVisible();
    await expect(denied.getByTestId('tile-open')).toHaveCount(0);
    expect((await request.get('/api/v1/tsk/dashboard', { headers: H(role, c, user) })).status()).toBe(403);
    await denied.goto('/');
    await expect((await menu(denied)).locator('a[href="/tasks/team"]')).toHaveCount(0);
  }
  await page.goto('/');
  await (await menu(page)).locator('a[href="/tasks/team"]').first().click();
  await expect(page.getByTestId('tile-open')).toHaveText('4');
  await api(request, c, 'SYSADM', 'fixture-admin', 'patch', '/core/feature-flags/ff.eng.p0408', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify task route' });
  await page.goto('/tasks/team');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/tasks/team"]')).toHaveCount(0);
});

test('P101 routing proposal retains the draft and retries the same request', async ({ browser, request }, info) => {
  const c = await company(request, 'P101' + info.project.name[0]);
  await api(request, c, 'HRMGR', 'hr', 'post', '/iam/org/departments', { code: 'OPS', name: 'Operations', kind: 'DEPARTMENT' });
  const path = '/admin/task-routing';
  const page = await as(browser, info, c, 'HRMGR', 'hr', '/home');
  await (await menu(page)).locator('a[href="/admin/task-routing"]').click();
  const form = page.getByTestId('routing-form');
  const submit = form.getByRole('button', { name: 'Send for approval' });
  await expect(submit).toBeDisabled();
  await form.getByRole('button', { name: 'Add a topic' }).click();
  await submit.click();
  await expect(form.getByLabel('Topic code')).toBeFocused();
  await form.getByLabel('Topic code').fill('site.safety');
  await form.getByLabel('Topic name').fill('Site safety');
  await form.getByLabel('Reason for the change').fill('Assign site safety instructions');
  // Change the available departments so a background refresh returns new matrix data.
  await api(request, c, 'HRMGR', 'hr', 'post', '/iam/org/departments', { code: 'HSE', name: 'Safety', kind: 'DEPARTMENT' });
  await page.clock.setFixedTime(new Date(Date.now() + 60_000));
  await page.context().setOffline(true);
  await page.context().setOffline(false);
  await expect(form.getByLabel('Department').locator('option', { hasText: 'Safety' })).toHaveCount(1);
  await expect(form.getByLabel('Topic code')).toHaveValue('site.safety');
  const endpoint = '**/tsk/routing/changes';
  const keys = [];
  await page.route(endpoint, (route) => {
    keys.push(route.request().headers()['idempotency-key']);
    if (keys.length === 1) return route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Try the proposal again' } } });
    return route.continue();
  });
  await form.evaluate((el) => { el.requestSubmit(); el.requestSubmit(); });
  await expect(form.getByRole('alert')).toContainText('Try the proposal again');
  expect(keys).toHaveLength(1);
  await expect(form.getByLabel('Topic name')).toHaveValue('Site safety');
  await submit.click();
  await expect(page.getByTestId('rm-pending')).toBeVisible();
  expect(keys).toEqual([expect.any(String), keys[0]]);
  const emp = await as(browser, info, c, 'EMP', 'requester', path);
  await expect(emp.getByText('tsk.routing.view').first()).toBeVisible();
  await expect((await menu(emp)).locator('a[href="/admin/task-routing"]')).toHaveCount(0);
  const flag = await request.patch('/api/v1/core/feature-flags/ff.eng.p0408', {
    headers: H('SYSADM', c, 'admin'), data: { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify task routing access' },
  });
  expect(flag.ok()).toBe(true);
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
});
