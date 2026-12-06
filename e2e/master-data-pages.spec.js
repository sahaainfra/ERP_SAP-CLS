import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';
import { api, company, everySize, open, people, watch } from './cls-page-helpers.js';

// Development-header mode (port 3100). P142 Data Quality Rules & Stewards, P143 Master Records (part 06.01) and P144 Units of Measure (part 06.02, the page shared by the 13 common masters): the proposal's error
// summary with the draft kept, one proposal after a lost answer, a second proposal refused while one waits, read-only for a viewer and the export of the rules; the records' filters, sort, page and open record in
// the address with Back, the form's error summary, one record after a lost answer, a change that meets someone else's change and a read-only viewer; the units' filter, page and open row in the address, totals,
// an export of every matching row (past the server's 200 a page), the retire reason asked on the page and one unit after a lost answer. Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const lostAnswer = (page, url, method = 'POST') => page.route(url, async (route) => { if (route.request().method() !== method) { await route.fallback(); return; } await route.fetch(); await route.abort('connectionreset'); }, { times: 1 });
const act = async (request, c, roles, user, instanceId) => {
  const rows = await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned');
  const task = rows.rows.find((x) => x.instance.id === instanceId);
  expect(task, `${user} has the task`).toBeTruthy();
  await api(request, c, roles, user, 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'checked' });
};
/** A company whose partner master has a steward (an approved change of rules and stewards). */
async function governed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase();
  const u = { proc: `${t}-proc`, acc: `${t}-acc`, stew: `${t}-stew`, sys: `${t}-sys`, it: `${t}-it`, emp: `${t}-emp` };
  people(c, [[u.proc, ['PROCMGR'], 'Pramod Purchase'], [u.acc, ['ACCMGR'], 'Anita Accounts'], [u.stew, ['SE'], 'Suresh Steward'], [u.sys, ['SYSADM'], 'Sam Admin'], [u.it, ['ITADM'], 'Indu IT'], [u.emp, ['EMP'], 'Esha Employee']]);
  const cfg = await api(request, c, 'SYSADM', u.sys, 'post', '/mdm/config', { rules: [], stewards: [{ masterType: 'PARTNER', username: u.stew, role: 'PRIMARY' }], reason: 'The purchase lead keeps the partner master' });
  await act(request, c, 'ITADM', u.it, cfg.workflow.id);
  return { c, u };
}
const WORDS = ['Amber', 'Banyan', 'Cedar', 'Delta', 'Ember', 'Falcon', 'Garnet', 'Harbor', 'Indigo', 'Jasper', 'Kestrel', 'Lotus', 'Maple', 'Nimbus', 'Onyx', 'Pebble', 'Quartz', 'Raven', 'Sable', 'Tundra', 'Umber', 'Vertex', 'Willow', 'Xenon', 'Yarrow', 'Zephyr', 'Aspen'];

test('FR-01 P142 Data Quality Rules & Stewards: error summary with the draft kept, one proposal after a lost answer, a second refused while one waits, read-only viewer, export', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const { c, u } = await governed(request, 'P142');
  const { page } = await open(browser, info, c, 'SYSADM', u.sys, '/admin/master-data/quality');
  const errors = watch(page);
  const root = page.getByTestId('mdm-quality');
  await expect(root.getByRole('heading', { level: 1 })).toBeVisible();
  // scope and totals for each master; the export names what it holds
  await expect(page.getByTestId('mdq-status')).toContainText('IST');
  await expect(page.getByTestId('mdq-records-PARTNER')).toHaveText('0');
  await expect(page.getByTestId('mdq-export')).toContainText(/1 steward/);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('mdq-export').click()]);
  expect(download.suggestedFilename()).toBe('master-data-rules.json');
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(JSON.stringify(exported)).toContain(u.stew);
  await everySize(page, root, 'p142-after-view');

  // an untouched draft closes without a question
  await page.getByTestId('mdq-edit').click();
  await page.getByTestId('mdq-cancel').click();
  await expect(page.getByTestId('mdq-discard-panel')).toHaveCount(0);
  await expect(page.getByTestId('mdq-send')).toHaveCount(0);

  // wrong values: the summary is focused, links to the row, and every value stays
  await page.getByTestId('mdq-edit').click();
  await page.getByTestId('mdq-add-rule').click();
  await page.getByTestId('mdq-rule-kind').last().selectOption('STALE');
  await page.getByTestId('mdq-rule-days').last().fill('0');
  await page.getByTestId('mdq-add-steward').click();
  await page.getByTestId('mdq-reason').fill('short');
  await page.getByTestId('mdq-send').click();
  const summary = page.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText(/days/i);
  await expect(summary).toContainText(/10 characters/);
  await expect(page.getByTestId('mdq-rule-days').last()).toHaveValue('0');
  await everySize(page, root, 'p142-after-errors');

  // a changed draft asks before it is dropped; keeping it keeps everything
  await page.getByTestId('mdq-cancel').click();
  await expect(page.getByTestId('mdq-discard-panel')).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByTestId('mdq-reason')).toHaveValue('short');

  // an unknown person: the server's refusal is linked to the stewards
  await page.getByTestId('mdq-rule-days').last().fill('180');
  await page.getByTestId('mdq-steward-user').last().fill('nobody-here');
  await page.getByTestId('mdq-reason').fill('The accounts manager backs up the partner steward');
  await page.getByTestId('mdq-send').click();
  await expect(summary).toContainText(/nobody-here|not a user|unknown/i);
  await page.getByTestId('mdq-steward-user').last().fill(u.acc);

  // the answer is lost: pressing again sends the one proposal the server already has
  await lostAnswer(page, '**/api/v1/mdm/config');
  await page.getByTestId('mdq-send').click();
  await expect(summary).toContainText('No answer arrived');
  await expect(page.getByTestId('mdq-steward-user').last()).toHaveValue(u.acc);
  await page.getByTestId('mdq-send').click();
  await expect(page.getByTestId('mdq-note')).toContainText('sent for approval');
  await expect(page.getByTestId('mdq-pending')).toBeVisible();
  const cfg = await api(request, c, 'SYSADM', u.sys, 'get', '/mdm/config');
  expect(cfg.pending.stewards.filter((s) => s.username === u.acc)).toHaveLength(1);
  expect(cfg.history.filter((h) => h.status === 'PENDING' || h.state === 'PENDING').length).toBeLessThanOrEqual(1);
  // while one waits, there is nothing to propose: the page says so
  await expect(page.getByTestId('mdq-edit')).toHaveCount(0);
  await expect(page.getByTestId('mdq-wait-note')).toBeVisible();
  const again = await request.post('/api/v1/mdm/config', { headers: { 'x-erp-user': u.sys, 'x-erp-roles': 'SYSADM', 'x-erp-company': String(c), 'content-type': 'application/json', 'idempotency-key': `p142-${Date.now()}` }, data: { rules: [], stewards: [{ masterType: 'PARTNER', username: u.stew, role: 'PRIMARY' }], reason: 'A second proposal on top of the first' } });
  expect(again.status()).toBe(409);

  // the IT administrator sees the rules but cannot propose (and approves through the inbox)
  const it = await open(browser, info, c, 'ITADM', u.it, '/admin/master-data/quality');
  await expect(it.page.getByTestId('mdq-readonly')).toBeVisible();
  await expect(it.page.getByTestId('mdq-edit')).toHaveCount(0);
  await everySize(it.page, it.page.getByTestId('mdm-quality'), 'p142-after-readonly');
  // the menu has the page and the address opens it directly
  await page.goto('/admin/master-data/quality');
  await menu(page);
  await expect(page.locator('nav a[href="/admin/master-data/quality"]').first()).toBeAttached();
  expect(errors).toEqual([]);
});

test('FR-02 P143 Master Records: filters, sort and page in the address with Back, error summary, one record after a lost answer, someone else\'s change met, read-only viewer', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(360_000);
  const { c, u } = await governed(request, 'P143');
  // 27 partners: two pages of 25
  for (const [i, w] of WORDS.entries()) {
    const r = await api(request, c, 'PROCMGR', u.proc, 'post', '/mdm/masters/PARTNER/records', { data: { name: `${w} Infra Works ${i + 1}`, kind: i % 2 ? 'CLIENT' : 'VENDOR', pinCode: '411001' }, justification: 'Vendor for the Pune metro package', acknowledgeDuplicates: true });
    await act(request, c, 'SE', u.stew, r.workflow.id);
    await act(request, c, 'ACCMGR', u.acc, r.workflow.id);
  }
  const { page } = await open(browser, info, c, 'PROCMGR', u.proc, '/admin/master-data/records?sort=name&page=2');
  const errors = watch(page);
  const root = page.getByTestId('mdm-records');
  await expect(page.getByTestId('mdr-page')).toHaveText('Page 2 of 2');
  await expect(page.getByTestId('mdr-status-line')).toContainText('Showing 26–27 of 27');
  await expect(page.getByTestId('mdr-sort')).toHaveValue('name');
  await expect(page.getByTestId('mdr-row')).toHaveCount(2);
  await everySize(page, root, 'p143-after-list');

  // a search replaces the page and keeps the sort; opening a record is a step Back undoes
  await page.getByTestId('mdr-q').fill('Willow');
  await expect(page.getByTestId('mdr-row')).toHaveCount(1);
  await expect(page).toHaveURL(/q=Willow/);
  await expect(page).not.toHaveURL(/page=/);
  await page.getByTestId('mdr-open').first().click();
  await expect(page.getByTestId('mdm-record')).toBeVisible();
  await expect(page).toHaveURL(/id=\d+/);
  await page.goBack();
  await expect(page.getByTestId('mdr-q')).toHaveValue('Willow');
  await expect(page.getByTestId('mdr-row')).toHaveCount(1);
  await page.getByTestId('mdr-clear').click();
  await expect(page.getByTestId('mdr-status-line')).toContainText('of 27');

  // the form: nothing entered, the summary is focused and links to the field
  await page.getByTestId('mdm-new').click();
  const form = page.getByTestId('mdm-form');
  await form.getByTestId('mdf-submit').click();
  const summary = form.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Name');
  await expect(summary).toContainText('Justification');
  await summary.getByRole('link').first().click();
  await expect(form.locator('#f-name')).toBeFocused();
  await form.getByTestId('mdf-name').fill('Banyan Formwork Hire');
  await form.getByTestId('mdf-kind').selectOption('SUBCONTRACTOR');
  await form.getByTestId('mdf-from').fill('2020-01-01');
  await form.getByTestId('mdf-why').fill('Formwork hire for the depot');
  await form.getByTestId('mdf-submit').click();
  await expect(summary).toContainText(/past/);
  await expect(form.getByTestId('mdf-name')).toHaveValue('Banyan Formwork Hire');
  await everySize(page, form, 'p143-after-form');
  await form.getByTestId('mdf-from').fill(await page.evaluate(() => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10)));
  if (await form.getByTestId('mdf-ack').count()) await form.getByTestId('mdf-ack').check();

  // the answer is lost: pressing again sends the one request the server already has
  await lostAnswer(page, '**/api/v1/mdm/masters/PARTNER/records');
  await form.getByTestId('mdf-submit').click();
  await expect(summary).toContainText('No answer arrived');
  await form.getByTestId('mdf-submit').click();
  await expect(form.getByTestId('mdm-form-done')).toContainText('Sent to the steward');
  const made = await api(request, c, 'PROCMGR', u.proc, 'get', '/mdm/masters/PARTNER/records?q=Banyan%20Formwork&status=SUBMITTED');
  expect(made.total).toBe(1);
  await form.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('mdm-record')).toBeVisible();

  // a change that meets someone else's: the values stay and the page offers to reload
  const target = (await api(request, c, 'PROCMGR', u.proc, 'get', '/mdm/masters/PARTNER/records?q=Cedar')).rows[0];
  await page.goto(`/admin/master-data/records?id=${target.id}`);
  await page.getByTestId('mdd-change').click();
  const change = page.getByTestId('mdm-form');
  await change.getByTestId('mdf-email').fill('accounts@cedar.example');
  await api(request, c, 'PROCMGR', u.proc, 'put', `/mdm/masters/PARTNER/records/${target.id}`, { data: { email: 'office@cedar.example' }, version: target.rowVersion });
  await change.getByTestId('mdf-submit').click();
  await expect(change.getByTestId('mdf-conflict')).toBeVisible();
  await expect(change.getByTestId('mdf-email')).toHaveValue('accounts@cedar.example');
  await change.getByTestId('mdf-reload').click();
  await expect(page.getByTestId('mdd-email')).toHaveText('office@cedar.example');
  await everySize(page, page.getByTestId('mdm-record'), 'p143-after-record');

  // an employee without mdm.record.view is refused the record
  const emp = await open(browser, info, c, 'EMP', u.emp, `/admin/master-data/records?id=${target.id}`);
  await expect(emp.page.getByRole('heading', { name: /You do not have access/ })).toBeVisible();
  await expect(emp.page.getByTestId('mdm-record')).toHaveCount(0);
  await page.goto('/admin/master-data/records');
  await menu(page);
  await expect(page.locator('nav a[href="/admin/master-data/records"]').first()).toBeAttached();
  expect(errors).toEqual([]);
});

test('FR-03 P144 Units of Measure: filter, page and row in the address with Back, totals, an export of every matching row, retire asked on the page, one unit after a lost answer', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const c = await company(request, 'P144');
  const [proc, emp] = ['p144-proc', 'p144-emp'];
  people(c, [[proc, ['PROCMGR'], 'Pramod Purchase'], [emp, ['EMP'], 'Esha Employee']]);
  const { page } = await open(browser, info, c, 'PROCMGR', proc, '/admin/master-data/common/uom?filter=WEIGHT');
  const errors = watch(page);
  const root = page.getByTestId('cm-page-uom');
  await expect(page.getByTestId('cm-filter-uom')).toHaveValue('WEIGHT');
  await expect(page.getByTestId('cm-row-uom').first()).toBeVisible();
  const weights = Number(await page.getByTestId('cm-total-uom').textContent());
  expect(weights).toBeGreaterThan(0);
  await expect(page.getByTestId('cm-row-uom')).toHaveCount(Math.min(weights, 25));
  await expect(page.getByTestId('cm-csv-uom')).toHaveText(`Export ${weights} rows (CSV)`);
  await everySize(page, root, 'p144-after-list');

  // a row opens as a step; Back closes it and keeps the filter
  await page.getByTestId('cm-open-uom').first().click();
  await expect(page.getByTestId('cm-panel')).toBeVisible();
  await expect(page.locator('#cmr-title')).toBeFocused();
  await expect(page).toHaveURL(/row=\d+/);
  await page.goBack();
  await expect(page.getByTestId('cm-panel')).toHaveCount(0);
  await expect(page.getByTestId('cm-filter-uom')).toHaveValue('WEIGHT');

  // the export asks for every page: 450 synthetic rows come back as 450 lines
  await page.getByTestId('cm-clear-uom').click();
  const offsets = [];
  await page.route('**/api/v1/mdm/common/uom?*', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('limit') !== '200') { await route.fallback(); return; }
    const offset = Number(url.searchParams.get('offset'));
    offsets.push(offset);
    const rows = Array.from({ length: Math.max(0, Math.min(200, 450 - offset)) }, (_, i) => ({ id: 10_000 + offset + i, code: `S${offset + i}`, name: `Synthetic ${offset + i}`, category: 'COUNT', baseUom: 'NOS', factorToBase: 1, decimals: 0, status: 'ACTIVE', system: false, effectiveFrom: '2026-04-01', effectiveTo: null }));
    await route.fulfill({ json: { data: { rows, total: 450, asOf: null, canEdit: true, approval: false, dated: false } } });
  });
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('cm-csv-uom').click()]);
  const text = await readFile(await file.path(), 'utf8');
  expect(text.trim().split('\n')).toHaveLength(451);
  expect(offsets).toEqual([0, 200, 400]);
  await page.unroute('**/api/v1/mdm/common/uom?*');

  // a new unit: the summary names the missing fields; a lost answer makes one unit
  await page.getByTestId('cm-new-uom').click();
  const form = page.getByTestId('cm-form-uom');
  await form.getByTestId('cmf-submit').click();
  const summary = form.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Code');
  await form.getByTestId('cmf-code').fill('BAG50');
  await form.getByTestId('cmf-name').fill('Cement bag (50 kg)');
  await form.getByTestId('cmf-category').selectOption('WEIGHT');
  await form.getByTestId('cmf-baseUom').fill('KG');
  await form.getByTestId('cmf-factorToBase').fill('fifty');
  await form.getByTestId('cmf-decimals').fill('0');
  await form.getByTestId('cmf-submit').click();
  await expect(summary).toContainText(/number/);
  await expect(form.getByTestId('cmf-name')).toHaveValue('Cement bag (50 kg)');
  await form.getByTestId('cmf-factorToBase').fill('50');
  await everySize(page, form, 'p144-after-form');
  await lostAnswer(page, '**/api/v1/mdm/common/uom');
  await form.getByTestId('cmf-submit').click();
  await expect(summary).toContainText('No answer arrived');
  await form.getByTestId('cmf-submit').click();
  await expect(form.getByTestId('cmf-done')).toHaveText('Saved.');
  await form.getByRole('button', { name: 'Close' }).click();
  const bags = await api(request, c, 'PROCMGR', proc, 'get', '/mdm/common/uom?q=BAG50&status=all');
  expect(bags.total).toBe(1);

  // retiring asks why on the page (no browser prompt) and keeps the row in the history
  await page.getByTestId('cm-q-uom').fill('BAG50');
  await expect(page.getByTestId('cm-row-uom')).toHaveCount(1);
  await page.getByTestId('cm-open-uom').click();
  await page.getByTestId('cmr-retire').click();
  await page.getByTestId('cmr-retire-confirm').click();
  await expect(page.getByTestId('cmr-retire-form').getByTestId('error-summary')).toContainText('5 characters');
  await page.getByTestId('cmr-retire-why').fill('Bags are now counted in kilograms');
  await everySize(page, page.getByTestId('cm-panel'), 'p144-after-retire');
  await page.getByTestId('cmr-retire-confirm').click();
  await expect(page.getByTestId('cm-panel')).toHaveCount(0);
  await expect(page.getByTestId('cm-row-uom')).toHaveCount(0);

  // an employee without mdm.record.view is refused the page, with nothing of the master shown
  const e = await open(browser, info, c, 'EMP', emp, '/admin/master-data/common/uom');
  await expect(e.page.getByRole('heading', { name: /You do not have access/ })).toBeVisible();
  await expect(e.page.getByTestId('cm-row-uom')).toHaveCount(0);
  await page.goto('/admin/master-data/common/uom');
  await menu(page);
  await expect(page.locator('nav a[href="/admin/master-data/common/uom"]').first()).toBeAttached();
  expect(errors).toEqual([]);
});
