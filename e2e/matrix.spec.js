import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';
import { test, expect } from '@playwright/test';

import { todayIST } from '../src/shared/dates.js'; // the business date (Asia/Kolkata), as the server reckons it
// Development-header mode (port 3100). Part 04.02: the approval matrix, rule editor, authority limits, simulator, delegations and the escalation and SLA settings.
const H = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}` });
function watch(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|status of (400|403|404|409|422)/.test(m.text()) && errors.push(m.text()));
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
const approve = async (request, c, instance, who) => {
  let wf = instance;
  for (const [roles, user] of who) wf = await api(request, c, roles, user, 'post', `/workflow/tasks/${wf.tasks.find((t) => t.status === 'OPEN').id}/act`, { action: 'approve' });
  expect(wf.status).toBe('APPROVED');
};
const tomorrow = () => todayIST(new Date(Date.now() + 86_400_000));

test('FR-01 FR-09 BR-01 BR-02 AC-02 a new version of a matrix: edit the rules, check for gaps, ask to activate from tomorrow, approve, and the simulator shows the new chain from that date', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'one pass at desktop width');
  test.setTimeout(180_000);
  const c = await company(request, 'MXA');
  const sys = await as(browser, info, c, 'SYSADM', 'e2e-sys', '/admin/approval-matrix');
  const errors = watch(sys);
  await expect(sys.getByRole('heading', { name: 'Approval Matrix', level: 1 })).toBeVisible();
  // the list is paged and sorted by document type, and more types have registered since: filter to the one wanted
  await sys.getByRole('search', { name: 'Filter the matrix' }).getByLabel('Document type').selectOption('PAY');
  await expect(sys.getByRole('region', { name: 'Matrix versions' })).toContainText('Payment release');
  await sys.getByTestId('am-new').selectOption('PAY');
  await expect(sys.getByRole('heading', { name: 'Matrix Rule Editor', level: 1 })).toBeVisible();
  const rules = sys.locator('[data-testid^="me-rule-"]');
  await expect(rules).toHaveCount(3);
  // a gap is found: take the closing rule away
  await rules.nth(2).getByRole('button', { name: /Remove rule/ }).click();
  await sys.getByRole('button', { name: 'Check for gaps' }).click();
  await expect(sys.getByTestId('me-checks')).toContainText('leave gaps');
  await expect(sys.getByTestId('me-checks')).toContainText('would match no rule');
  await sys.getByRole('button', { name: 'Request activation' }).click();
  await sys.getByTestId('confirm-dialog').getByRole('button', { name: 'Request activation' }).click();
  await expect(sys.getByRole('alert').first()).toContainText('gaps');
  await sys.getByTestId('confirm-dialog').getByRole('button', { name: 'Keep as it is' }).click();
  // close the gap with a rule for everything else, the payment to the director too
  await sys.getByRole('button', { name: 'Add a rule' }).click();
  await expect(rules).toHaveCount(3);
  await rules.nth(2).getByLabel('Step 1 role').selectOption('DIR');
  await sys.getByRole('button', { name: 'Check for gaps' }).click();
  await expect(sys.getByTestId('me-checks')).toContainText('No document can fall through');
  await sys.getByRole('button', { name: 'Request activation' }).click();
  await sys.getByTestId('confirm-dialog').getByRole('button', { name: 'Request activation' }).click();
  await expect(sys.getByRole('heading', { name: 'Workflow Instance', level: 1 })).toBeVisible();
  await expect(sys.getByText('You raised this document, so someone else must decide on it.')).toBeVisible();
  const url = sys.url().replace(/^https?:\/\/[^/]+/, '');
  const id = new URL(sys.url()).searchParams.get('id');
  const inst = await api(request, c, 'SYSADM', 'e2e-sys', 'get', `/workflow/instances/${id}`);
  await approve(request, c, inst, [['SYSADM', 'e2e-sys2'], ['CFO', 'e2e-cfo']]);
  expect(url).toContain('/workflow/instance');
  // the version is in force from tomorrow; the simulator tells the old chain for today and the new one for tomorrow
  const sim = await as(browser, info, c, 'AUD', 'e2e-aud', '/admin/approval-simulator');
  await sim.getByLabel('Document type').selectOption('PAY');
  await sim.getByLabel('Value').first().fill('20000000');
  await sim.getByLabel('Date').fill(tomorrow());
  await sim.getByRole('button', { name: 'Show the chain' }).click();
  await expect(sim.getByTestId('as-steps')).toContainText('DIR');
  await expect(sim.getByTestId('as-steps')).not.toContainText('CFO');
  await sim.getByLabel('Date').fill(todayIST());
  await sim.getByRole('button', { name: 'Show the chain' }).click();
  await expect(sim.getByTestId('as-rule')).toContainText('Above');
  await expect(sim.getByTestId('as-steps')).toContainText('CFO');
  await sys.goto('/admin/approval-matrix');
  await sys.getByRole('search', { name: 'Filter the matrix' }).getByLabel('Document type').selectOption('PAY');
  await expect(sys.getByRole('region', { name: 'Matrix versions' }).locator('tbody tr')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('FR-03 the authority limits grid: change a limit, ask, approve, and the grid shows it', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'one pass at desktop width');
  test.setTimeout(120_000);
  const c = await company(request, 'MXL');
  const sys = await as(browser, info, c, 'SYSADM', 'e2e-sysl', '/admin/authority-limits');
  const errors = watch(sys);
  await expect(sys.getByRole('heading', { name: 'Authority Limits', level: 1 })).toBeVisible();
  const cell = sys.getByLabel('Limit of PM for PO in rupees');
  await expect(cell).toHaveValue('2500000');
  await cell.fill('3000000');
  await sys.getByLabel('Reason').fill('The project managers run larger sites');
  await sys.getByRole('button', { name: 'Ask for approval' }).click();
  await sys.getByTestId('confirm-dialog').getByRole('button', { name: 'Ask for approval' }).click();
  await expect(sys.getByRole('heading', { name: 'Workflow Instance', level: 1 })).toBeVisible();
  const id = new URL(sys.url()).searchParams.get('id');
  await approve(request, c, await api(request, c, 'SYSADM', 'e2e-sysl', 'get', `/workflow/instances/${id}`), [['SYSADM', 'e2e-sysl2'], ['CFO', 'e2e-cfol']]);
  await sys.goto('/admin/authority-limits');
  await expect(sys.getByLabel('Limit of PM for PO in rupees')).toHaveValue('3000000');
  await expect(sys.getByRole('region', { name: 'Recent limit changes' })).toContainText('PM');
  const aud = await as(browser, info, c, 'AUD', 'e2e-audl', '/admin/authority-limits');
  await expect(aud.getByTestId('al-PM-PO')).toContainText('30,00,000');
  await expect(aud.getByLabel('Limit of PM for PO in rupees')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('FR-05 AC-02 delegations from the browser: delegate, see it listed, end it; a long one waits for the manager', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'one pass at desktop width');
  test.setTimeout(120_000);
  const c = await company(request, 'MXD');
  const pm = await as(browser, info, c, 'PM', 'e2e-pmd', '/workflow/delegations');
  const errors = watch(pm);
  await expect(pm.getByRole('heading', { name: 'Delegations', level: 1 })).toBeVisible();
  await expect(pm.getByText('No delegation')).toBeVisible();
  await pm.getByRole('button', { name: 'New delegation' }).first().click();
  await pm.getByLabel('Delegate to (user name)').fill('e2e-cover');
  await pm.getByLabel('Reason').fill('Away at the head office review');
  await pm.getByRole('button', { name: 'Delegate', exact: true }).click();
  await expect(pm.getByTestId('dl-notice')).toContainText('in force');
  await expect(pm.getByRole('table')).toContainText('e2e-cover');
  // the delegate decides in the name of the project manager
  const doc = await api(request, c, 'PD', 'e2e-pdd', 'post', '/eng/sample-docs', { title: 'Cover test', amount: '500.00' });
  const wf = (await api(request, c, 'PD', 'e2e-pdd', 'post', `/eng/sample-docs/${doc.id}/submit`, {})).workflow;
  const cover = await as(browser, info, c, 'SE', 'e2e-cover', `/workflow/instance?id=${wf.id}`);
  await cover.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(cover.getByTestId('wi-notice')).toContainText('approved');
  // ending it
  await pm.getByRole('button', { name: /^End/ }).click();
  await pm.getByTestId('confirm-dialog').getByRole('button', { name: 'End the delegation' }).click();
  await expect(pm.getByTestId('dl-notice')).toContainText('ended');
  // more than 15 days: waits
  await pm.getByRole('button', { name: 'New delegation' }).first().click();
  await pm.getByLabel('Delegate to (user name)').fill('e2e-cover');
  const to = todayIST(new Date(Date.now() + 25 * 86_400_000));
  await pm.getByLabel('To', { exact: true }).fill(to);
  await pm.getByLabel('Reason').fill('A long leave');
  await pm.getByRole('button', { name: 'Delegate', exact: true }).click();
  await expect(pm.getByTestId('dl-notice')).toContainText('manager must approve');
  await expect(pm.getByRole('table')).toContainText('Waiting for the manager');
  expect(errors).toEqual([]);
});

test('FR-06 FR-07 the escalation hierarchy and the SLA settings are shown and changed through approval', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'one pass at desktop width');
  test.setTimeout(120_000);
  const c = await company(request, 'MXE');
  const sys = await as(browser, info, c, 'SYSADM', 'e2e-syse', '/admin/escalation');
  const errors = watch(sys);
  await expect(sys.getByRole('heading', { name: 'Escalation Paths & SLA', level: 1 })).toBeVisible();
  await expect(sys.getByLabel('Level 5 name')).toHaveValue('Director');
  await expect(sys.getByLabel('Level 1 name')).toHaveValue('Site');
  await expect(sys.getByTestId('sla-PAY')).toBeVisible();
  await sys.getByLabel('Working hours for PAY').fill('6');
  const form = sys.getByRole('form', { name: 'Ask for a change of the SLA settings' });
  await form.getByLabel('Reason').fill('Payments are paid faster now');
  await form.getByRole('button', { name: 'Ask for approval' }).click();
  await expect(sys.getByRole('heading', { name: 'Workflow Instance', level: 1 })).toBeVisible();
  const id = new URL(sys.url()).searchParams.get('id');
  await approve(request, c, await api(request, c, 'SYSADM', 'e2e-syse', 'get', `/workflow/instances/${id}`), [['SYSADM', 'e2e-syse2'], ['CFO', 'e2e-cfoe']]);
  await sys.goto('/admin/escalation');
  await expect(sys.getByLabel('Working hours for PAY')).toHaveValue('6');
  expect(errors).toEqual([]);
});

test('FR-08 AC-03 on a phone: the simulator runs and no page scrolls sideways', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'desktop', 'the phone-width pass');
  test.setTimeout(120_000);
  const c = await company(request, 'MXM');
  const sim = await as(browser, info, c, 'SYSADM', 'e2e-sysm', '/admin/approval-simulator');
  const errors = watch(sim);
  await sim.getByLabel('Document type').selectOption('PO');
  await sim.getByLabel('Value').first().fill('9000000');
  await sim.getByRole('button', { name: 'Show the chain' }).click();
  await expect(sim.getByTestId('as-steps')).toContainText(/project director/i);
  await noOverflow(sim);
  for (const path of ['/admin/approval-matrix', '/admin/authority-limits', '/workflow/delegations', '/admin/escalation']) {
    await sim.goto(path);
    await expect(sim.locator('main h1')).toBeVisible();
    await noOverflow(sim);
  }
  expect(errors).toEqual([]);
});

test('AC-04 who sees what: an employee without the right gets the no-permission state', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'one pass at desktop width');
  const c = await company(request, 'MXP');
  const sk = await as(browser, info, c, 'SK', 'e2e-skm', '/admin/approval-matrix');
  await expect(sk.getByText(/not allowed|permission/i).first()).toBeVisible();
  await sk.goto('/admin/authority-limits');
  await expect(sk.getByText(/not allowed|permission/i).first()).toBeVisible();
  const aud = await as(browser, info, c, 'AUD', 'e2e-audm', '/admin/approval-matrix');
  await expect(aud.getByTestId('am-new')).toHaveCount(0);
});

test('P073 filters and reads a matrix version at three viewport sizes', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Sets each viewport explicitly.');
  test.setTimeout(120_000);
  const c = await company(request, 'MX73');
  const page = await as(browser, info, c, 'SYSADM', 'matrix-maker', '/admin/approval-matrix');
  const filters = page.getByRole('search', { name: 'Filter the matrix' });
  await filters.getByLabel('Document type').selectOption('PAY');
  await expect(page.getByRole('region', { name: 'Matrix versions' })).toContainText('Payment release');
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await noOverflow(page);
    const select = page.getByTestId('am-new');
    await select.focus();
    await expect(select).toBeFocused();
    expect((await select.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
    const findings = await page.getByTestId('approval-matrix').evaluate(async element => {
      const scan = await window.axe.run(element, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
      return scan.violations.filter(v => ['critical', 'serious'].includes(v.impact)).map(v => [v.id, v.nodes[0].target]);
    });
    expect(findings).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    if (process.env.MATRIX_CAPTURE) await page.screenshot({ path: `audit-reports/p073/${process.env.MATRIX_CAPTURE}-${width}.png` });
  }
  await filters.getByLabel('Name').fill('absent-matrix-073');
  await expect(page.getByTestId('empty-state')).toBeVisible();

  const version = page.getByTestId('am-new');
  const drafts = () => api(request, c, 'SYSADM', 'matrix-maker', 'get', '/workflow/matrix?status=DRAFT&docType=PAY');
  expect((await drafts()).total).toBe(0);
  await version.selectOption('SWO');
  await expect(page.getByRole('alert')).toContainText('reference only');
  await expect(version).toHaveValue('SWO');
  const url = '**/api/v1/workflow/matrix';
  let savedId;
  await page.route(url, async route => {
    const saved = await route.fetch();
    expect(saved.status()).toBe(201);
    savedId = (await saved.json()).data.id;
    await route.fulfill({ status: 503, json: { error: { message: 'Response lost' } } });
  }, { times: 1 });
  await version.selectOption('PAY');
  await expect(page.getByRole('alert')).toContainText('HTTP 503');
  await expect(version).toHaveValue('PAY');
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page).toHaveURL(u => u.pathname === '/admin/approval-matrix/editor' && u.searchParams.get('id') === String(savedId));
  expect((await drafts()).total).toBe(1);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await (await menu(page)).locator('a[href="/admin/approval-matrix"]').first().click();
  await expect(page.getByTestId('approval-matrix')).toBeVisible();
  const filterPath = '**/workflow/matrix?*q=absent-073*';
  await page.route(filterPath, route => route.fulfill({ status: 503, json: { error: { message: 'Temporary read failure' } } }));
  await filters.getByLabel('Name').fill('absent-073');
  await expect(page.getByTestId('error-state')).toBeVisible();
  await expect(filters.getByLabel('Name')).toHaveValue('absent-073');
  await page.unroute(filterPath);
  await page.getByTestId('error-state').getByRole('button').click();
  await expect(page.getByTestId('empty-state')).toBeVisible();
  const off = await request.patch('/api/v1/core/feature-flags/ff.eng.p0402', {
    headers: H('SYSADM', c, 'matrix-maker'), data: { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify matrix availability' },
  });
  expect(off.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
});

test('P074–P076 approval forms at three viewport sizes', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Exercises all three viewport sizes explicitly.');
  test.setTimeout(120_000);
  const c = await company(request, 'MX746');
  const page = await as(browser, info, c, 'SYSADM', 'matrix-maker', '/admin/approval-matrix');
  await page.getByTestId('am-new').selectOption('PAY');
  await expect(page.getByTestId('me-rule-0')).toBeVisible();
  const editor = page.url();
  page.on('dialog', dialog => dialog.accept());
  for (const [path, title, field] of [
    [editor, 'Matrix Rule Editor', 'Name of this version'],
    ['/admin/authority-limits', 'Authority Limits', 'Limit of PM for PO in rupees'],
    ['/admin/approval-simulator?docType=PAY', 'Approval Simulator', 'Document type'],
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: title, exact: true, level: 1 })).toBeVisible();
    if (title === 'Authority Limits') await page.getByRole('searchbox').fill('PO');
    const control = page.getByLabel(field, { exact: true });
    await control.waitFor();
    for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
      await page.setViewportSize({ width, height });
      await control.focus();
      await expect(control).toBeFocused();
      expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await noOverflow(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      if (process.env.APPROVAL_CAPTURE) await page.screenshot({ path: process.env.APPROVAL_CAPTURE + '-' + title.replaceAll(' ', '-') + '-' + width + '.png' });
    }
    if (title === 'Matrix Rule Editor') {
      const save = page.getByRole('button', { name: 'Save draft' });
      await expect(save).toBeDisabled();
      await control.fill('Locally edited draft');
      const id = new URL(editor).searchParams.get('id');
      const matrixPath = '/workflow/matrix/' + id;
      const current = await api(request, c, 'SYSADM', 'another-maker', 'get', matrixPath);
      await api(request, c, 'SYSADM', 'another-maker', 'put', matrixPath, { name: 'Concurrent edit', version: current.rowVersion, rules: current.rules.map(({ id: _id, version: _version, ...rule }) => rule) });
      await save.click();
      await expect(page.getByRole('alert').first()).toContainText(/changed|conflict/i);
      await expect(control).toHaveValue('Locally edited draft');
    }
    if (title === 'Authority Limits') {
      const add = page.getByRole('form', { name: 'Add a limit' });
      await add.getByRole('combobox', { name: /^Role/ }).selectOption('PM');
      await add.getByRole('combobox', { name: /^Document type/ }).selectOption('PO');
      await expect(add.getByRole('button')).toBeDisabled();
      await control.fill('-1');
      await expect(control).toHaveAttribute('aria-invalid', 'true');
      await expect(page.getByRole('button', { name: 'Ask for approval' })).toBeDisabled();
    }
    if (title === 'Approval Simulator') {
      const amount = page.getByLabel('Value', { exact: true }).first();
      await amount.fill('1000');
      await page.getByRole('button', { name: 'Show the chain' }).click();
      await expect(page.getByTestId('as-result')).toBeVisible();
      await amount.fill('9000000');
      await expect(page.getByTestId('as-result')).toHaveCount(0);
      const endpoint = '**/workflow/matrix/simulate';
      await page.route(endpoint, route => route.fulfill({ status: 503, json: { error: { message: 'Temporary failure' } } }));
      const run = page.getByRole('button', { name: 'Show the chain' });
      await run.click();
      await expect(page.getByRole('alert').first()).toBeVisible();
      await expect(amount).toHaveValue('9000000');
      await page.unroute(endpoint);
      await run.click();
      await expect(page.getByTestId('as-result')).toBeVisible();
    }
  }
  const viewer = await as(browser, info, c, 'CFO', 'finance-approver', '/');
  for (const path of ['/admin/approval-matrix/editor', '/admin/authority-limits', '/admin/approval-simulator']) {
    await (await menu(viewer)).locator('a[href="' + path + '"]').first().click();
    await expect(viewer).toHaveURL(new RegExp(path + '$'));
  }
  await viewer.goto(editor);
  await expect(viewer.getByLabel('Name of this version')).toBeDisabled();
  const denied = await as(browser, info, c, 'SK', 'storekeeper', '/');
  for (const route of [editor, '/admin/authority-limits', '/admin/approval-simulator']) {
    await denied.goto(route);
    await expect(denied.getByTestId('no-permission')).toBeVisible();
    const path = new URL(route, denied.url()).pathname;
    await expect((await menu(denied)).locator('a[href="' + path + '"]')).toHaveCount(0);
  }
  const off = await request.patch('/api/v1/core/feature-flags/ff.eng.p0402', {
    headers: H('SYSADM', c, 'matrix-maker'), data: { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify approval form access' },
  });
  expect(off.ok()).toBeTruthy();
  for (const route of [editor, '/admin/authority-limits', '/admin/approval-simulator']) {
    await viewer.goto(route);
    await expect(viewer.getByTestId('flag-off')).toBeVisible();
  }
});

test('P077 delegation form at desktop, tablet and phone sizes', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Sets all three viewport sizes explicitly.');
  test.setTimeout(120_000);
  const c = await company(request, 'MX77');
  const page = await as(browser, info, c, 'PM', 'pm-077', '/');
  const path = '/workflow/delegations';
  await (await menu(page)).locator('a[href="' + path + '"]').first().click();
  await expect(page).toHaveURL(new RegExp(path + '$'));
  await page.reload();
  await expect(page.getByText('No delegation')).toBeVisible();
  await page.getByRole('button', { name: 'New delegation' }).first().click();
  const form = page.getByRole('form', { name: 'New delegation' });
  const delegate = form.getByLabel('Delegate to (user name)');
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await delegate.focus();
    await expect(delegate).toBeFocused();
    await noOverflow(page);
    expect((await delegate.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
    const violations = await form.evaluate(async element => {
      const scan = await window.axe.run(element, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
      return scan.violations.filter(issue => ['serious', 'critical'].includes(issue.impact)).map(issue => issue.id);
    });
    expect(violations).toEqual([]);
    if (process.env.DELEGATION_CAPTURE) await page.screenshot({ path: process.env.DELEGATION_CAPTURE + '-' + width + '.png' });
  }
  const submit = form.getByRole('button', { name: 'Delegate', exact: true });
  await submit.click();
  expect(await delegate.evaluate(el => el.validity.valueMissing)).toBe(true);
  await delegate.fill('pm-077');
  await form.getByLabel('Reason').fill('Cover the payment review');
  await form.getByRole('checkbox', { name: 'Payment release', exact: true }).check();
  await submit.click();
  await expect(form.getByRole('alert')).toContainText('yourself');
  await delegate.fill('cover-077');
  const to = form.getByLabel('To', { exact: true });
  const from = form.getByLabel('From', { exact: true });
  await from.fill(tomorrow());
  expect(await to.evaluate(el => el.validity.rangeUnderflow)).toBe(true);
  await to.fill(tomorrow());
  let key;
  const endpoint = '**/api/v1/workflow/delegations';
  await page.route(endpoint, async route => {
    key = route.request().headers()['idempotency-key'];
    const saved = await route.fetch();
    expect(saved.status()).toBe(201);
    await route.fulfill({ status: 503, json: { error: { message: 'Response lost' } } });
  }, { times: 1 });
  await submit.click();
  await expect(form.getByRole('alert')).toBeVisible();
  await expect(delegate).toHaveValue('cover-077');
  await expect(form.getByRole('checkbox', { name: 'Payment release', exact: true })).toBeChecked();
  const retry = page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/delegations'));
  await submit.click();
  expect((await retry).headers()['idempotency-key']).toBe(key);
  await expect(page.getByTestId('dl-notice')).toContainText('in force');
  const ownRows = page.locator('[data-testid^="dl-row-"]');
  await expect(ownRows).toHaveCount(1);
  await expect(ownRows).toContainText('PAY');
  await expect(page.getByRole('tab', { name: /Everyone/ })).toHaveCount(0);
  const other = await as(browser, info, c, 'PM', 'another-pm', path);
  await expect(other.getByText('No delegation')).toBeVisible();
  const admin = await as(browser, info, c, 'SYSADM', 'admin-077', path);
  await admin.getByRole('tab', { name: /Everyone/ }).click();
  await expect(admin.getByRole('table')).toContainText('cover-077');
  const denied = await as(browser, info, c, 'EMP', 'employee-077', path);
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).locator('a[href="' + path + '"]')).toHaveCount(0);
  const off = await request.patch('/api/v1/core/feature-flags/ff.eng.p0402', {
    headers: H('SYSADM', c, 'admin-077'), data: { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify delegation entry' },
  });
  expect(off.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
});

test('P078 escalation forms retain their settings across validation and retry', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Exercises each viewport explicitly.');
  test.setTimeout(120_000);
  const c = await company(request, 'MX78');
  const route = '/admin/escalation';
  const page = await as(browser, info, c, 'SYSADM', 'maker-078', '/');
  await (await menu(page)).locator('a[href="' + route + '"]').first().click();
  await expect(page).toHaveURL(new RegExp(route + '$'));
  await page.reload();
  const first = page.getByLabel('Level 1 name');
  const hours = page.getByLabel('Working hours for PAY', { exact: true });
  const expiry = page.getByLabel('Link life of ENG_SAMPLE_DOC in minutes');
  for (const [width, height] of [[1280, 800], [768, 1024], [360, 740]]) {
    await page.setViewportSize({ width, height });
    for (const control of [first, hours, expiry]) {
      await control.focus();
      await expect(control).toBeFocused();
      expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    await noOverflow(page);
    await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
    const violations = await page.getByTestId('escalation').evaluate(async element => {
      const scan = await window.axe.run(element, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
      return scan.violations.filter(issue => ['serious', 'critical'].includes(issue.impact)).map(issue => [issue.id, issue.nodes[0].target]);
    });
    expect(violations).toEqual([]);
    await first.focus();
    await page.evaluate(() => window.scrollTo(0, 0));
    if (process.env.ESCALATION_CAPTURE) await page.screenshot({ path: process.env.ESCALATION_CAPTURE + '-' + width + '.png' });
  }
  const parts = [
    ['escalation-paths', first, 'Local site', 'escalation-paths'],
    ['sla-settings', hours, '6', 'sla-settings'],
    ['approval-policies', expiry, '45', 'approval-policies'],
  ];
  for (const [section, field, value, endpoint] of parts) {
    await page.goto(route);
    const form = page.getByTestId(section).getByRole('form');
    const submit = form.getByRole('button', { name: 'Ask for approval' });
    await expect(submit).toBeDisabled();
    await form.getByLabel('Reason').fill('Review the escalation configuration');
    if (section === 'sla-settings' || section === 'approval-policies') {
      await field.fill('0');
      expect(await field.evaluate(el => el.validity.rangeUnderflow && !el.form.checkValidity())).toBe(true);
    }
    if (section === 'sla-settings') {
      await field.fill(value);
      const reminder = page.getByLabel('Reminder at (%) for PAY', { exact: true });
      await reminder.fill('100');
      await submit.click();
      await expect(form.getByRole('alert')).toContainText('reminder comes before');
      await reminder.fill('50');
    }
    await field.fill(value);
    const path = '**/workflow/' + endpoint + '/changes';
    let originalKey;
    let originalInstance;
    await page.route(path, async intercepted => {
      originalKey = intercepted.request().headers()['idempotency-key'];
      const saved = await intercepted.fetch();
      expect(saved.status()).toBe(202);
      originalInstance = (await saved.json()).data.instance.id;
      await intercepted.fulfill({ status: 503, json: { error: { message: 'Response lost' } } });
    }, { times: 1 });
    await submit.click();
    await expect(form.getByRole('alert')).toBeVisible();
    await expect(field).toHaveValue(value);
    await expect(form.getByLabel('Reason')).toHaveValue('Review the escalation configuration');
    const retry = page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/' + endpoint + '/changes'));
    await submit.click();
    expect((await retry).headers()['idempotency-key']).toBe(originalKey);
    await expect(page).toHaveURL(/workflow\/instance\?id=/);
    const id = new URL(page.url()).searchParams.get('id');
    expect(Number(id)).toBe(originalInstance);
    await approve(request, c, await api(request, c, 'SYSADM', 'maker-078', 'get', '/workflow/instances/' + id), [['SYSADM', 'checker-078'], ['CFO', 'finance-078']]);
    await page.goto(route);
    await expect(field).toHaveValue(value);
  }
  const viewer = await as(browser, info, c, 'CFO', 'finance-078', route);
  await expect(viewer.getByTestId('escalation-paths')).toContainText('Local site');
  await expect(viewer.getByRole('button', { name: 'Ask for approval' })).toHaveCount(0);
  await expect(viewer.getByLabel('Link life of ENG_SAMPLE_DOC in minutes')).toBeDisabled();
  const denied = await as(browser, info, c, 'SK', 'unrelated-078', route);
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).locator('a[href="' + route + '"]')).toHaveCount(0);
  const off = await request.patch('/api/v1/core/feature-flags/ff.eng.p0402', {
    headers: H('SYSADM', c, 'maker-078'), data: { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Check escalation entry' },
  });
  expect(off.ok()).toBeTruthy();
  await viewer.reload();
  await expect(viewer.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(viewer)).locator('a[href="' + route + '"]')).toHaveCount(0);
});
