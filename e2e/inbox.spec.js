import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';

// Development-header mode (port 3100). Part 04.03: My Approvals, the task page with its evidence, approving in bulk and from a secure link, the phone view,
// My Submissions & Watch List, and the approval settings.
const H = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}` });
function watch(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|status of (400|401|403|404|409|410|422)/.test(m.text()) && errors.push(m.text()));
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
const raise = async (request, c, user, title, amount, context) => {
  const d = await api(request, c, 'PD', user, 'post', '/eng/sample-docs', { title, amount });
  if (context) return api(request, c, 'PD', user, 'post', '/workflow/submit', { docType: 'ENG_SAMPLE_DOC', docId: d.id, context: { amount: Number(amount), ...context } });
  return (await api(request, c, 'PD', user, 'post', `/eng/sample-docs/${d.id}/submit`, {})).workflow;
};

test('AC-01 FR-01 FR-04 the inbox: counts, filters, a saved variant, approving several together, the one with a risk flag left for its own decision', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'one pass at desktop width');
  test.setTimeout(150_000);
  const c = await company(request, 'IBA');
  await raise(request, c, 'e2e-pd', 'Cement bags', '12000.00');
  await raise(request, c, 'e2e-pd', 'Steel binding wire', '18000.00');
  await raise(request, c, 'e2e-pd', 'Crane hire', '90000.00');
  await raise(request, c, 'e2e-pd', 'Emergency pump', '7000.00', { emergency: true });
  const pm = await as(browser, info, c, 'PM', 'e2e-pm', '/approvals');
  const errors = watch(pm);
  await expect(pm.getByRole('heading', { name: 'My Approvals', level: 1 })).toBeVisible();
  await expect(pm.getByTestId('ib-pending')).toHaveText('4');
  await expect(pm.getByRole('region', { name: 'Approvals waiting' }).locator('tbody tr')).toHaveCount(4);
  await expect(pm.getByText('Emergency purchase')).toBeVisible();
  // a filter, saved as a variant, then chosen again
  await pm.getByLabel('Words').fill('crane');
  await expect(pm.getByRole('region', { name: 'Approvals waiting' }).locator('tbody tr')).toHaveCount(1);
  await pm.getByLabel('Name for this filter').fill('Cranes');
  await pm.getByRole('button', { name: 'Save variant' }).click();
  await pm.getByRole('button', { name: 'Clear filters' }).click();
  await expect(pm.getByRole('region', { name: 'Approvals waiting' }).locator('tbody tr')).toHaveCount(4);
  await pm.getByRole('combobox', { name: /^Saved variant/ }).selectOption({ label: 'Cranes' });
  await expect(pm.getByRole('region', { name: 'Approvals waiting' }).locator('tbody tr')).toHaveCount(1);
  await pm.getByRole('combobox', { name: /^Saved variant/ }).selectOption({ label: 'None' });
  // bulk: only the two small ones qualify
  await pm.getByLabel('Only those that can be approved together').check();
  await expect(pm.getByRole('region', { name: 'Approvals waiting' }).locator('tbody tr')).toHaveCount(2);
  await pm.getByRole('button', { name: 'Select every one that can be approved together' }).click();
  await pm.getByRole('button', { name: /^Approve 2 selected/ }).click();
  await pm.getByTestId('confirm-dialog').getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(pm.getByTestId('ib-result')).toContainText('2 approved');
  await pm.getByLabel('Only those that can be approved together').uncheck();
  await expect(pm.getByTestId('ib-pending')).toHaveText('2');
  // the remaining two cannot be selected for bulk: trying names the reason
  const flagged = pm.getByRole('row', { name: /Emergency pump/ });
  await flagged.getByRole('checkbox').check();
  await pm.getByRole('button', { name: /^Approve 1 selected/ }).click();
  await pm.getByTestId('confirm-dialog').getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(pm.getByTestId('ib-result')).toContainText('1 not approved');
  await expect(pm.getByTestId('ib-result')).toContainText('risk flags');
  await expect(pm.getByTestId('ib-pending')).toHaveText('2');
  expect(errors).toEqual([]);
});

test('AC-01 FR-02 FR-03 the task page: the document, the evidence, the history and the decision; then a secure link works once', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'one pass at desktop width');
  test.setTimeout(150_000);
  const c = await company(request, 'IBT');
  await raise(request, c, 'e2e-pd2', 'Formwork', '150000.00');
  const wf = await raise(request, c, 'e2e-pd2', 'Formwork', '8000.00');
  const taskId = wf.tasks[0].id;
  const pm = await as(browser, info, c, 'PM', 'e2e-pm2', `/approvals/task?id=${taskId}`);
  const errors = watch(pm);
  await expect(pm.getByRole('heading', { name: 'Approval Task', level: 1 })).toBeVisible();
  await expect(pm.getByTestId('evidence')).toBeVisible();
  await expect(pm.getByTestId('ev-request')).toContainText('Average of the last five');
  await expect(pm.getByTestId('ev-time')).toBeVisible();
  await expect(pm.getByTestId('ev-empty')).toHaveCount(0);
  await pm.getByRole('tab', { name: 'Document' }).click();
  await expect(pm.getByText('Formwork').first()).toBeVisible();
  await pm.getByRole('tab', { name: 'History' }).click();
  await expect(pm.getByRole('list', { name: 'History' })).toContainText('Submitted');
  // a secure link for the phone, opened with nobody signed in
  await pm.getByRole('button', { name: 'Make a secure link for my phone' }).click();
  const text = await pm.getByTestId('at-link').innerText();
  const url = /(https?:\/\/\S+\/approve-link\?t=\S+)/.exec(text)[1];
  const stranger = await browser.newContext({ viewport: info.project.use.viewport });
  const page = await stranger.newPage();
  await page.goto(url);
  await expect(page.getByTestId('approve-link')).toContainText('Formwork');
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByTestId('link-done')).toContainText('Approved');
  await page.goto(url);
  await expect(page.getByTestId('link-gone')).toBeVisible();
  // the decision shows on the task, and the next approver is asked
  await pm.reload();
  await expect(pm.getByText('already', { exact: false }).first()).toBeVisible();
  const fin = await api(request, c, 'ACCMGR', 'e2e-acc2', 'get', '/workflow/inbox');
  expect(fin.rows.some((r) => r.title === 'Formwork' && r.step === 'FINANCE')).toBe(true);
  expect(errors).toEqual([]);
});

test('FR-05 AC-01 on a phone: cards in order of urgency, one tap to approve, a reason to reject, nothing scrolls sideways', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'desktop', 'the phone-width pass');
  test.setTimeout(120_000);
  const c = await company(request, 'IBM');
  await raise(request, c, 'e2e-pdm', 'Scaffolding pipes', '15000.00');
  await raise(request, c, 'e2e-pdm', 'Diesel for the DG set', '22000.00');
  const pm = await as(browser, info, c, 'PM', 'e2e-pmm', '/field/approvals');
  const errors = watch(pm);
  await expect(pm.getByRole('heading', { name: 'Approvals', level: 1 })).toBeVisible();
  await expect(pm.getByRole('list', { name: 'Waiting for you' }).locator('li')).toHaveCount(2);
  await noOverflow(pm);
  await pm.getByRole('list', { name: 'Waiting for you' }).locator('li').first().getByRole('button').click();
  await expect(pm.getByTestId('mob-detail')).toBeVisible();
  await noOverflow(pm);
  const box = await pm.getByRole('button', { name: 'Approve', exact: true }).boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  await pm.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(pm.getByTestId('mob-notice')).toContainText('approved');
  await pm.getByRole('list', { name: 'Waiting for you' }).locator('li').first().getByRole('button').click();
  await pm.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(pm.getByRole('button', { name: 'Reject now' })).toBeDisabled();
  await pm.getByLabel(/Why do you reject/).fill('Not needed this month');
  await pm.getByRole('button', { name: 'Reject now' }).click();
  await expect(pm.getByTestId('mob-notice')).toContainText('rejected');
  await expect(pm.getByText('Nothing is waiting for you')).toBeVisible();
  for (const path of ['/approvals', '/approvals/submissions']) { await pm.goto(path); await expect(pm.locator('main h1')).toBeVisible(); await noOverflow(pm); }
  expect(errors).toEqual([]);
});

test('FR-07 My Submissions & Watch List: what I raised with who it waits for; what I follow; the approval settings of the document types', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'one pass at desktop width');
  test.setTimeout(120_000);
  const c = await company(request, 'IBS');
  const wf = await raise(request, c, 'e2e-pds', 'Tiles', '9000.00');
  const pd = await as(browser, info, c, 'PD', 'e2e-pds', '/approvals/submissions');
  const errors = watch(pd);
  await expect(pd.getByRole('heading', { name: 'My Submissions & Watch List', level: 1 })).toBeVisible();
  await expect(pd.getByTestId(`sb-row-${wf.id}`)).toContainText('PM');
  await expect(pd.getByTestId(`sb-row-${wf.id}`)).toContainText('In approval');
  await pd.getByRole('tab', { name: 'I follow' }).click();
  await expect(pd.getByTestId(`sb-row-${wf.id}`)).toBeVisible();
  await pd.getByRole('button', { name: /Stop following/ }).click();
  await expect(pd.getByText('You follow no document')).toBeVisible();
  const sys = await as(browser, info, c, 'SYSADM', 'e2e-syss', '/admin/escalation');
  await expect(sys.getByTestId('approval-policies')).toBeVisible();
  await expect(sys.getByTestId('pol-ENG_SAMPLE_DOC')).toBeVisible();
  const sk = await as(browser, info, c, 'SK', 'e2e-sks', '/approvals');
  await expect(sk.getByText('Nothing is waiting for you')).toBeVisible();
  expect(errors).toEqual([]);
});

test('P079 Back restores the filtered page and the last decision returns to an available page', async ({ browser, request }, info) => {
  test.setTimeout(120000);
  const c = await company(request, 'P79LIST' + info.project.name[0].toUpperCase());
  for (let i = 1; i <= 26; i++) await raise(request, c, 'fixture-maker', 'Cable ' + i, String(i * 100));
  await raise(request, c, 'fixture-maker', 'Pump', '500');
  const page = await as(browser, info, c, 'PM', 'fixture-pm', '/approvals');
  page.setDefaultTimeout(10000);
  const inbox = page.getByTestId('inbox');
  await expect(page.getByTestId('ib-pending')).toHaveText('27');
  const filterButton = inbox.getByRole('button', { name: 'Filter your approvals' });
  const mobile = await filterButton.isVisible();
  if (mobile) await filterButton.click();
  await inbox.getByLabel('Words').fill('Cable');
  await inbox.getByRole('combobox', { name: /^Order/ }).selectOption('amount');
  if (mobile) {
    await page.keyboard.press('Escape');
    await expect(filterButton).toBeFocused();
  }
  const rows = inbox.locator('tbody tr');
  // The unfiltered list also has 25 visible rows. Wait for the debounced
  // search and amount ordering before navigating to the last page.
  await expect(inbox.locator('.pager')).toContainText('26 approval(s), page 1 of 2');
  await expect(rows.first()).toContainText('Cable 26 ·');
  await expect(rows).toHaveCount(25);
  await inbox.getByRole('button', { name: 'Next' }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Cable 1 ·');
  await rows.getByRole('link').click();
  await expect(page).toHaveURL(/\/approvals\/task\?id=\d+/);
  await page.goBack();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Cable 1 ·');
  await rows.getByRole('checkbox').check();
  await inbox.getByRole('button', { name: /^Approve 1 selected/ }).click();
  const dialog = page.getByTestId('confirm-dialog');
  const comment = dialog.getByRole('textbox');
  await comment.fill('Verified cable quantities');
  const endpoint = '**/workflow/tasks/bulk-act';
  let attempts = 0;
  await page.route(endpoint, (route) => {
    attempts++;
    return route.fulfill({ status: 503, json: { error: { message: 'Temporarily unavailable' } } });
  });
  await dialog.locator('form').evaluate((form) => { form.requestSubmit(); form.requestSubmit(); });
  await expect(dialog.getByRole('alert')).toBeVisible();
  expect(attempts).toBe(1);
  await expect(comment).toHaveValue('Verified cable quantities');
  await page.unroute(endpoint);
  await dialog.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByTestId('ib-result')).toContainText('1 approved');
  await expect(rows).toHaveCount(25);
  await expect(inbox.getByRole('button', { name: 'Next' })).toBeDisabled();
  await expect(page.getByTestId('ib-pending')).toHaveText('26');
  await noOverflow(page);
});

test('P079 the inbox isolates makers and unrelated requesters and recovers from a failed read', async ({ browser, request }, info) => {
  const c = await company(request, 'P79ROLE' + info.project.name[0].toUpperCase());
  await raise(request, c, 'fixture-maker', 'Restricted pump', '4000');
  for (const user of ['fixture-maker', 'unrelated-requester']) {
    const page = await as(browser, info, c, 'PD', user, '/approvals');
    await expect(page.getByTestId('ib-pending')).toHaveText('0');
    await expect(page.getByTestId('inbox').locator('tbody tr')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'See what you submitted' })).toBeVisible();
  }
  const pm = await as(browser, info, c, 'PM', 'fixture-pm', '/home');
  const endpoint = '**/workflow/inbox?*';
  await pm.route(endpoint, (route) => route.fulfill({ status: 503, json: { error: { message: 'Offline fixture' } } }));
  await (await menu(pm)).getByRole('region', { name: 'My Work' }).getByRole('link', { name: 'My Approvals', exact: true }).click();
  const inbox = pm.getByTestId('inbox');
  const retry = inbox.getByRole('button', { name: /try again/i });
  await expect(retry).toBeVisible();
  await expect(pm.getByTestId('ib-pending')).toHaveCount(0);
  await pm.unroute(endpoint);
  await retry.click();
  await expect(inbox.locator('tbody tr')).toContainText('Restricted pump');
  const other = await company(request, 'P79ORG' + info.project.name[0].toUpperCase());
  await pm.getByRole('spinbutton', { name: 'Company', exact: true }).fill(String(other));
  await expect(pm.getByTestId('ib-pending')).toHaveText('0');
  await expect(inbox.locator('tbody tr')).toHaveCount(0);
  const flag = await request.patch('/api/v1/core/feature-flags/ff.eng.p0403', {
    headers: H('SYSADM', other, 'fixture-admin'), data: { scope: { level: 'company', companyId: other }, enabled: false, reason: 'Verify approvals access' },
  });
  expect(flag.ok()).toBe(true);
  const off = await as(browser, info, other, 'PM', 'fixture-pm', '/approvals');
  await expect(off.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(off)).locator('a[href="/approvals"]')).toHaveCount(0);
});

test('P079 saved variants retain the name and selection when a write fails', async ({ browser, request }, info) => {
  const c = await company(request, 'P79VIEW' + info.project.name[0].toUpperCase());
  const page = await as(browser, info, c, 'PM', 'view-owner', '/approvals');
  const inbox = page.getByTestId('inbox');
  await expect(page.getByTestId('ib-pending')).toHaveText('0');
  const filters = inbox.getByRole('button', { name: 'Filter your approvals' });
  if (await filters.isVisible()) await filters.click();
  const variants = inbox.getByRole('group', { name: 'Saved variants' });
  const name = variants.getByLabel('Name for this filter');
  const list = variants.getByRole('combobox');
  await name.fill('Outstanding steel');
  const writes = '**/ui/saved-views';
  const fail = (route) => route.fulfill({ status: 503, json: { error: { message: 'Unavailable' } } });
  await page.route(writes, fail);
  await variants.getByRole('button', { name: 'Save variant' }).click();
  await expect(variants.getByRole('alert')).toBeVisible();
  await expect(name).toHaveValue('Outstanding steel');
  await page.unroute(writes);
  await variants.getByRole('button', { name: 'Save variant' }).click();
  await list.selectOption({ label: 'Outstanding steel' });
  const id = await list.inputValue();
  const endpoint = writes + '/' + id;
  await page.route(endpoint, fail);
  await variants.getByRole('button', { name: 'Delete variant' }).click();
  await expect(variants.getByRole('alert')).toBeVisible();
  await expect(list).toHaveValue(id);
  await page.unroute(endpoint);
  await variants.getByRole('button', { name: 'Delete variant' }).click();
  await expect(list).toHaveValue('');
  await expect(list.locator('option', { hasText: 'Outstanding steel' })).toHaveCount(0);
});

test('P080 the task preserves the decision on failure and supports keyboard section navigation', async ({ browser, request }, info) => {
  const c = await company(request, 'P80ACT' + info.project.name[0]);
  const wf = await raise(request, c, 'task-maker', 'Pump maintenance', '8000');
  const taskId = wf.tasks[0].id;
  const page = await as(browser, info, c, 'PM', 'task-pm', '/approvals');
  const details = '**/workflow/instances/' + wf.id;
  const unavailable = (route) => route.fulfill({ status: 503, json: { error: { message: 'Temporarily unavailable' } } });
  await page.route(details, unavailable);
  await page.getByTestId('ib-row-' + taskId).getByRole('link').click();
  const task = page.getByTestId('approval-task');
  const retry = task.getByRole('button', { name: /try again/i });
  await expect(retry).toBeVisible();
  await page.unroute(details);
  await retry.click();
  const approve = task.getByRole('button', { name: 'Approve', exact: true });
  await expect(approve).toBeVisible();
  const evidence = task.getByRole('tab', { name: 'Evidence' });
  await evidence.focus();
  await page.keyboard.press('End');
  await expect(task.getByRole('tab', { name: 'Attachments' })).toBeFocused();
  await expect(task.getByRole('tabpanel')).toContainText('No attachments');
  await page.keyboard.press('ArrowLeft');
  await expect(task.getByRole('tabpanel')).toContainText('Submitted');
  const issue = task.getByRole('button', { name: 'Make a secure link for my phone' });
  const links = '**/workflow/tasks/' + taskId + '/links';
  let issued = 0;
  await page.route(links, (route) => { issued++; return route.continue(); });
  await issue.evaluate((button) => { button.click(); button.click(); });
  await expect(task.getByTestId('at-link')).toBeVisible();
  expect(issued).toBe(1);
  await noOverflow(page);
  const comment = task.getByLabel(/^Comment/);
  await comment.fill('Checked pump maintenance scope');
  const action = '**/workflow/tasks/' + taskId + '/act';
  let attempts = 0;
  await page.route(action, (route) => { attempts++; return unavailable(route); });
  await approve.evaluate((button) => { button.click(); button.click(); });
  await expect(task.getByRole('alert')).toBeVisible();
  expect(attempts).toBe(1);
  await expect(comment).toHaveValue('Checked pump maintenance scope');
  await page.unroute(action);
  await approve.click();
  await expect(task.getByTestId('at-notice')).toContainText('approved');
  await expect(approve).toHaveCount(0);
  await expect(task.getByTestId('at-link')).toHaveCount(0);
  await expect(task.getByRole('tabpanel')).toContainText('Checked pump maintenance scope');
  await noOverflow(page);
});

test('P080 menu entry, maker, unrelated requester and disabled flag', async ({ browser, request }, info) => {
  const c = await company(request, 'P80ROLE' + info.project.name[0]);
  const wf = await raise(request, c, 'task-maker', 'Private pump', '8000');
  const path = '/approvals/task?id=' + wf.tasks[0].id;
  const maker = await as(browser, info, c, 'PD', 'task-maker', path);
  await expect(maker.getByTestId('at-readonly')).toBeVisible();
  await expect(maker.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
  const unrelated = await as(browser, info, c, 'SK', 'unrelated', path);
  await expect(unrelated.getByText('This task was not found')).toBeVisible();
  await expect(unrelated.getByText('Private pump', { exact: false })).toHaveCount(0);
  const pm = await as(browser, info, c, 'PM', 'task-pm', '/home');
  await (await menu(pm)).getByRole('link', { name: 'Approval Task', exact: true }).click();
  await expect(pm.getByText('No task chosen')).toBeVisible();
  await pm.getByRole('button', { name: 'Open My Approvals' }).click();
  await expect(pm.getByTestId('ib-pending')).toHaveText('1');
  const flag = await request.patch('/api/v1/core/feature-flags/ff.eng.p0403', {
    headers: H('SYSADM', c, 'fixture-admin'), data: { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify task access' },
  });
  expect(flag.ok()).toBe(true);
  const off = await as(browser, info, c, 'PM', 'task-pm', path);
  await expect(off.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(off)).locator('a[href="/approvals/task"]')).toHaveCount(0);
});

test('P081 filtered watch list restores on Back and recovers when stopping a watch fails', async ({ browser, request }, info) => {
  test.setTimeout(120000);
  const c = await company(request, 'P81LIST' + info.project.name[0]);
  for (let i = 1; i <= 26; i++) await raise(request, c, 'watch-maker', 'Cable ' + i, String(i * 100));
  await raise(request, c, 'watch-maker', 'Concrete', '2000');
  const page = await as(browser, info, c, 'PD', 'watch-maker', '/approvals/submissions');
  const list = page.getByTestId('submissions');
  const rows = list.locator('tbody tr');
  await expect(list.locator('.pager')).toContainText('27 document(s), page 1 of 2');
  await list.getByRole('tab', { name: 'I submitted' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(list.getByRole('tab', { name: 'I follow' })).toBeFocused();
  const filters = list.getByRole('button', { name: 'Filter the documents' });
  const phone = await filters.isVisible();
  if (phone) await filters.click();
  await list.getByRole('combobox', { name: /^Status/ }).selectOption('RUNNING');
  await list.getByLabel('Words').fill('Cable');
  if (phone) {
    await page.keyboard.press('Escape');
    await expect(filters).toBeFocused();
  }
  await expect(list.locator('.pager')).toContainText('26 document(s), page 1 of 2');
  await list.getByRole('button', { name: 'Next' }).click();
  await expect(rows).toHaveCount(1);
  const doc = rows.getByRole('link');
  const ref = await doc.textContent();
  await doc.click();
  await expect(page).toHaveURL(/\/workflow\/instance\?id=\d+/);
  await page.goBack();
  await expect(list.getByRole('tab', { name: 'I follow' })).toHaveAttribute('aria-selected', 'true');
  await expect(rows.getByRole('link')).toHaveText(ref);
  await expect(list.locator('.pager')).toContainText('26 document(s), page 2 of 2');
  const endpoint = '**/workflow/instances/*/unwatch';
  let attempts = 0;
  await page.route(endpoint, (route) => {
    attempts++;
    return route.fulfill({ status: 503, json: { error: { message: 'Unavailable' } } });
  });
  const stop = rows.getByRole('button', { name: /Stop following/ });
  await stop.evaluate((button) => { button.click(); button.click(); });
  await expect(list.getByRole('alert')).toBeVisible();
  expect(attempts).toBe(1);
  await page.unroute(endpoint);
  await stop.click();
  await expect(list.locator('.pager')).toContainText('25 document(s), page 1 of 1');
  await expect(rows).toHaveCount(25);
  await expect(list.getByRole('button', { name: 'Next' })).toBeDisabled();
  await list.getByRole('tab', { name: 'I submitted' }).click();
  await expect(list.locator('.pager')).toContainText('26 document(s), page 1 of 2');
  await noOverflow(page);
});

test('P081 submissions respect ownership, company and feature flag and recover a failed read', async ({ browser, request }, info) => {
  const c = await company(request, 'P81ROLE' + info.project.name[0]);
  const wf = await raise(request, c, 'submission-maker', 'Restricted pump', '7000');
  for (const [role, user] of [['PM', 'assigned-pm'], ['SK', 'unrelated']]) {
    const page = await as(browser, info, c, role, user, '/approvals/submissions');
    await expect(page.getByText('You have not submitted a document')).toBeVisible();
    await page.getByRole('tab', { name: 'I follow' }).click();
    await expect(page.getByText('You follow no document')).toBeVisible();
  }
  const page = await as(browser, info, c, 'PD', 'submission-maker', '/home');
  const endpoint = '**/workflow/inbox/submissions?*';
  await page.route(endpoint, (route) => route.fulfill({ status: 503, json: { error: { message: 'Unavailable' } } }));
  await (await menu(page)).getByRole('link', { name: 'My Submissions & Watch List', exact: true }).click();
  const list = page.getByTestId('submissions');
  await expect(list.getByRole('alert')).toBeVisible();
  await page.unroute(endpoint);
  await list.getByRole('button', { name: /try again/i }).click();
  await expect(list.getByTestId('sb-row-' + wf.id)).toContainText('Restricted pump');
  const filters = list.getByRole('button', { name: 'Filter the documents' });
  const phone = await filters.isVisible();
  if (phone) await filters.click();
  await list.getByLabel('Words').fill('nonmatching fixture');
  if (phone) await list.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(list.getByText('No documents match these filters')).toBeVisible();
  await list.getByRole('button', { name: 'Clear filters' }).click();
  await expect(list.getByTestId('sb-row-' + wf.id)).toBeVisible();
  const other = await company(request, 'P81ORG' + info.project.name[0]);
  await page.getByRole('spinbutton', { name: 'Company', exact: true }).fill(String(other));
  await expect(list.getByText('You have not submitted a document')).toBeVisible();
  const res = await request.patch('/api/v1/core/feature-flags/ff.eng.p0403', {
    headers: H('SYSADM', other, 'fixture-admin'), data: { scope: { level: 'company', companyId: other }, enabled: false, reason: 'Verify submissions access' },
  });
  expect(res.ok()).toBe(true);
  const off = await as(browser, info, other, 'PD', 'submission-maker', '/approvals/submissions');
  await expect(off.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(off)).locator('a[href="/approvals/submissions"]')).toHaveCount(0);
});

test('P082 field decisions retain reasons during recovery and submit once', async ({ browser, request }, info) => {
  const c = await company(request, 'P82' + info.project.name[0]);
  const wf = await raise(request, c, 'field-maker', 'Pump maintenance', '8000');
  const path = '/field/approvals';
  for (const [role, user] of [['PD', 'field-maker'], ['SK', 'field-requester']]) {
    const empty = await as(browser, info, c, role, user, path);
    await expect(empty.getByText('Nothing is waiting for you')).toBeVisible();
  }
  const page = await as(browser, info, c, 'PM', 'field-pm', '/home');
  const id = wf.tasks[0].id;
  // Register the conflict before opening the task and before the network goes offline.
  const endpoint = '**/workflow/tasks/' + id + '/act';
  const decision = res => res.request().method() === 'POST' && res.url().endsWith('/workflow/tasks/' + id + '/act');
  let attempts = 0;
  await page.context().route(endpoint, (route) => {
    attempts++;
    return route.fulfill({ status: 409, json: { error: { code: 'CONFLICT', message: 'This task has changed' } } });
  });
  await (await menu(page)).locator('a[href="/field/approvals"]').click();
  await page.getByTestId('mob-card-' + id).click();
  await page.getByRole('button', { name: 'Return', exact: true }).click();
  const reason = page.getByRole('textbox', { name: /Why do you return/ });
  const submit = page.getByRole('button', { name: 'Return now' });
  await expect(reason).toBeFocused();
  await expect(submit).toBeDisabled();
  await reason.fill('Fix');
  await expect(submit).toBeDisabled();
  await reason.fill('Please correct the quantities');
  await expect(submit).toBeEnabled();
  await page.context().setOffline(true);
  await expect(submit).toBeDisabled();
  await page.context().setOffline(false);
  // Reconnection can start an evidence refresh between the assertion and the clicks.
  // Check readiness and double-click in one browser task. Never replay a submitted decision.
  await expect(submit).toBeEnabled();
  const [conflict] = await Promise.all([
    page.waitForResponse(decision),
    expect.poll(() => submit.evaluate(button => {
      if (!navigator.onLine || !button.isConnected || button.matches(':disabled')) return false;
      button.click();
      button.click();
      return true;
    })).toBe(true),
  ]);
  expect(conflict.status()).toBe(409);
  await conflict.finished();
  await expect(page.getByRole('alert')).toContainText('This task has changed');
  expect(attempts).toBe(1);
  await expect(reason).toHaveValue('Please correct the quantities');
  const evidence = await api(request, c, 'PM', 'field-pm', 'get', '/workflow/tasks/' + id + '/evidence');
  expect(evidence.canAct).toBe(true);
  await page.context().unroute(endpoint);
  const [returned] = await Promise.all([page.waitForResponse(decision), submit.click()]);
  expect(returned.status()).toBe(200);
  expect(returned.request().postDataJSON()).toMatchObject({ action: 'return', comment: 'Please correct the quantities' });
  await expect(page.getByTestId('mob-notice')).toContainText('returned');
  await expect(page.getByText('Nothing is waiting for you')).toBeVisible();
  const res = await request.patch('/api/v1/core/feature-flags/ff.eng.p0403', {
    headers: H('SYSADM', c, 'fixture-admin'), data: { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify field approvals' },
  });
  expect(res.ok()).toBe(true);
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/field/approvals"]')).toHaveCount(0);
});

test('P082 canceling a rejection keeps its reason off the approval record', async ({ browser, request }, info) => {
  const c = await company(request, 'P82CAN' + info.project.name[0]);
  const wf = await raise(request, c, 'field-maker', 'Concrete delivery', '1500');
  const id = wf.tasks[0].id;
  const page = await as(browser, info, c, 'PM', 'field-pm', '/field/approvals');
  await page.getByTestId('mob-card-' + id).click();
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await page.getByLabel(/Why do you reject/).fill('Superseded reason');
  await page.getByRole('button', { name: 'Cancel' }).click();
  const sent = page.waitForRequest((req) => req.method() === 'POST' && req.url().endsWith('/tasks/' + id + '/act'));
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  const body = (await sent).postDataJSON();
  expect(body.action).toBe('approve');
  expect(body).not.toHaveProperty('comment');
  await expect(page.getByTestId('mob-notice')).toContainText('approved');
});
