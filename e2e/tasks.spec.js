import { readFile } from 'node:fs/promises';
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
  await pm.getByRole('button', { name: 'Board' }).click();
  await expect(pm.getByTestId('board-OPEN')).toContainText('Renew the site insurance');
  await expect(pm.getByTestId('board-OPEN')).toContainText('Monthly reconciliation');
  await noOverflow(pm);
  await pm.getByRole('button', { name: 'Calendar' }).click();
  await expect(pm.getByTestId('task-calendar')).toBeVisible();
  await expect(pm.getByTestId('task-calendar')).toContainText('Monthly reconciliation');
  await noOverflow(pm);
  await pm.getByRole('button', { name: 'List' }).click();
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
