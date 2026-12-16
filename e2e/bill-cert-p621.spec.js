import { auditEvidence } from './output.js';
import { mkdirSync, readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, bigEnough, loadAxe } from './cls-page-helpers.js';
import { api, noOverflow, open, watch } from './hse-helpers.js';
import { certWorld } from './ctr-fixture.js';

// Parts 22.04 and 22.03 (certification and tax invoices; the client bill abstract): the CLS page work of P621–P625.

// P621–P625 in the browser, at desktop, tablet and phone (certWorld: RA-1 of Rs 4,20,000 certified at Rs 4,08,000 (2 cum short) and approved,
// RA-2 of Rs 1,80,000 sent and waiting, a draft tax invoice on the certification; project B has no bill):
// P621 Bill abstract: the totals reconcile with the bill; scope and period shown; the PDF downloads and a failure says so; a missing bill says so.
// P622 Record certification: checked field by field with a summary and the focus on the first; the values stay; a valid one saves; a bill is
//   certified once; who may not record is refused.
// P623 Certifications: Record and export by permission; the export keeps the search; Back keeps the list.
// P624 Tax invoices: Make and export by permission; the invoice and the IRN are checked field by field; the IRN is recorded.
// P625 Submitted vs certified: read by the accounts manager and the CFO; the project and the filter stay in the address; the totals reconcile.
const dir = auditEvidence('p621-p625/result'); mkdirSync(dir, { recursive: true });
const shot = async (page, name, info) => { await page.waitForTimeout(300); await page.screenshot({ path: `${dir}/${info.project.name}-${name}.png`, fullPage: true }); };
const noDialogs = (page) => page.on('dialog', (d) => { throw new Error(`a browser dialog opened: ${d.message()}`); });
// the tests share one world per device and run in order: P625 reads RA-2 still waiting, before P622 certifies it
const worlds = {};
const worldOf = (request, info) => { worlds[info.project.name] ??= certWorld(request, `c${info.project.name[0]}${Date.now().toString(36).slice(-5)}`); return worlds[info.project.name]; };
async function exportCsv(page, list) {
  const menu = list.getByTestId('export-menu'); await menu.locator('summary').click(); const csv = menu.getByRole('button', { name: 'CSV' }); await expect(csv).toBeEnabled();
  const got = page.waitForEvent('download', { timeout: 30_000 }).then((file) => ({ file })); const notice = list.getByTestId('list-notice').filter({ hasText: /\S/ }); const said = notice.waitFor({ timeout: 30_000 }).then(async () => ({ notice: await notice.innerText() })).catch(() => new Promise(() => {}));
  await csv.click(); const out = await Promise.race([got, said]); expect(out.notice, 'the export said instead of downloading').toBeUndefined(); await page.keyboard.press('Escape'); return readFileSync(await out.file.path(), 'utf8');
}
// what each role sees on a register: [role, user, may make, may export]
async function byRole(browser, info, w, path, root, make, cases) {
  for (const [role, who, canMake, canExport] of cases) {
    const r = await open(browser, info, w.c, role, w.s.u(who), path); await expect(r.page.getByTestId(root)).toBeVisible();
    await expect(r.page.getByTestId(make), `${role} make`).toHaveCount(canMake ? 1 : 0); await expect(r.page.getByTestId('export-menu'), `${role} export`).toHaveCount(canExport ? 1 : 0); await r.context.close();
  }
}

test('FR-01 P621 bill abstract: totals reconcile with the bill, scope shown, the PDF downloads and a failure says so, a missing bill says so', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'QS', w.s.u('qs'), `/bill/client-bill-abstract?id=${w.b1}`); const errors = watch(page); noDialogs(page);
  const abs = page.getByTestId('bill-cb-abstract'); await expect(abs).toBeVisible(); await expect(page.getByTestId('bill-cba-scope')).toContainText('Certified · Sent to the client'); await expect(page.getByTestId('bill-cba-scope')).toContainText('2 item(s)');
  await expect(page.getByTestId('bill-cb-item')).toHaveCount(2); await expect(page.getByTestId('bill-cb-item').nth(0)).toContainText('1,20,000.00'); await expect(page.getByTestId('bill-cb-item').nth(1)).toContainText('3,00,000.00');
  const sum = page.getByTestId('bill-cba-summary'); for (const [k, v] of [['gross', '4,20,000.00'], ['cgst', '37,800.00'], ['sgst', '37,800.00'], ['gst', '75,600.00'], ['deductions', '29,400.00'], ['net', '4,66,200.00']]) await expect(sum.getByTestId(`bill-cb-sum-${k}`), k).toContainText(v);
  await expect(sum.getByTestId('bill-cb-sum-igst')).toHaveCount(0); await expect(page.getByTestId('bill-cb-deductions-total')).toContainText('29,400.00');
  await page.route('**/api/v1/bill/client-bills/*/print**', (r) => r.abort()); await page.getByTestId('bill-cb-pdf').click(); await expect(page.getByTestId('bill-error')).toBeVisible(); await page.unroute('**/api/v1/bill/client-bills/*/print**');
  const dl = page.waitForEvent('download'); await page.getByTestId('bill-cb-pdf').click(); expect((await dl).suggestedFilename()).toMatch(/RA-1\.pdf$/); await expect(page.getByTestId('bill-cb-pdf')).toBeEnabled();
  await noOverflow(page); await loadAxe(page); expect(await axeScan(abs)).toEqual([]); await bigEnough(abs.locator('.actions-row')); await shot(page, 'abstract', info);
  await page.goto('/bill/client-bill-abstract'); await expect(page.locator('.empty-state')).toContainText('Choose a bill');
  await page.goto('/bill/client-bill-abstract?id=999999'); await expect(page.getByTestId('bill-cba-missing')).toContainText('Bill not found'); await expect(page.getByTestId('no-permission')).toHaveCount(0); await shot(page, 'abstract-missing', info);
  const dr = await open(browser, info, w.c, 'DIR', w.s.u('dr'), `/bill/client-bill-abstract?id=${w.b1}`); await expect(dr.page.getByTestId('bill-cb-abstract')).toBeVisible(); await expect(dr.page.getByTestId('bill-cb-pdf')).toBeVisible(); await dr.context.close();
  const qce = await open(browser, info, w.c, 'QCE', w.s.u('qce'), `/bill/client-bill-abstract?id=${w.b1}`); await expect(qce.page.getByTestId('no-permission')).toBeVisible(); await qce.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-05 P625 submitted vs certified: read by the accounts manager and the CFO, project and filter in the address, totals reconcile', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info); const A = String(w.s.A);
  const { page } = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/cert-analysis'); const errors = watch(page); noDialogs(page);
  const ca = page.getByTestId('bill-cert-analysis'); await page.getByTestId('bill-ca-project').selectOption(A); await expect(page).toHaveURL(new RegExp(`projectId=${A}`));
  const rows = page.getByTestId('bill-ca-row'); await expect(rows).toHaveCount(2); expect(await rows.evaluateAll((rs) => rs.map((r) => r.dataset.state))).toEqual(['CERTIFIED', 'WAITING']);
  for (const [k, v] of [['bills', '2'], ['certified', '1'], ['waiting', '1'], ['submittedGross', '6,00,000'], ['certifiedGross', '4,08,000'], ['disputed', '12,000']]) await expect(page.getByTestId(`bill-ca-t-${k}`), k).toContainText(v);
  await expect(page.getByTestId('bill-ca-scope')).toContainText('2 bill(s)');
  await page.getByTestId('bill-ca-only').check(); await expect(page).toHaveURL(/differences=1/); await expect(rows).toHaveCount(1);
  await page.reload(); await expect(page.getByTestId('bill-ca-project')).toHaveValue(A); await expect(page.getByTestId('bill-ca-only')).toBeChecked(); await expect(rows).toHaveCount(1);
  await noOverflow(page); await loadAxe(page); expect(await axeScan(ca)).toEqual([]); await bigEnough(ca.locator('.form-grid')); await shot(page, 'cert-analysis', info);
  await page.getByTestId('bill-ca-project').selectOption(String(w.B)); await expect(ca.locator('.empty-state')).toContainText('No bills sent to the client'); await shot(page, 'cert-analysis-no-data', info);
  // limited connectivity: a failed read of the projects says so and recovers
  await page.route('**/api/v1/bill/cert-analysis/projects', (r) => r.abort()); await page.reload(); await expect(page.getByTestId('error-state')).toBeVisible(); await page.unroute('**/api/v1/bill/cert-analysis/projects');
  await page.getByTestId('error-state').getByRole('button').first().click(); await expect(page.getByTestId('bill-ca-project')).toBeVisible();
  for (const [role, who] of [['ACCMGR', 'acc'], ['CFO', 'cfo']]) {
    const r = await open(browser, info, w.c, role, w.s.u(who), `/bill/cert-analysis?projectId=${A}`); await expect(r.page.getByTestId('no-permission')).toHaveCount(0); await expect(r.page.getByTestId('bill-ca-row')).toHaveCount(2); if (role === 'CFO') await shot(r.page, 'cert-analysis-cfo', info); await r.context.close();
  }
  const qce = await open(browser, info, w.c, 'QCE', w.s.u('qce'), '/bill/cert-analysis'); await expect(qce.page.getByTestId('no-permission')).toBeVisible(); await qce.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-01 P622 record a certification: checked field by field, the values stay, a valid one saves, a bill is certified once, refused without the grant', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'QS', w.s.u('qs'), `/bill/certification-new?billId=${w.b2}`); const errors = watch(page); noDialogs(page);
  const form = page.getByTestId('bill-ce-form'); await expect(page.getByTestId('bill-ce-bill')).toHaveValue(String(w.b2)); await expect(page.getByTestId('bill-ce-line')).toHaveCount(2); await expect(page.getByTestId('bill-ce-save')).toBeEnabled();
  await page.getByTestId('bill-ce-file').fill('Client letter 22'); await page.getByTestId('bill-ce-qty').first().fill('15'); await page.getByTestId('bill-ce-save').click();
  await expect(form.getByTestId('bill-error')).toContainText('Please correct the 3 highlighted field(s).'); await expect(page.getByTestId('bill-ce-certno')).toBeFocused();
  await expect(form.locator('label .field-error')).toHaveText(['Give the certificate number.']); await expect(form.locator('[data-testid=bill-ce-lines] .field-error')).toHaveText(['Enter a certified quantity from 0 to 10.', 'Say why the certified figure differs.']);
  await expect(page.getByTestId('bill-ce-qty').first()).toHaveAttribute('aria-invalid', 'true'); await expect(page.getByTestId('bill-ce-file')).toHaveValue('Client letter 22'); await expect(page.getByTestId('bill-ce-qty').first()).toHaveValue('15');
  await page.getByTestId('bill-ce-add-ded').click(); await expect(page.getByTestId('bill-ce-extra-remove')).toHaveAttribute('aria-label', 'Remove added deduction 1'); await page.getByTestId('bill-ce-extra-remove').click(); await expect(page.getByTestId('bill-ce-extra')).toHaveCount(0);
  await loadAxe(page); expect(await axeScan(form)).toEqual([]); await bigEnough(form.locator('.form-grid, .actions-row')); await noOverflow(page); await shot(page, 'cert-new-errors', info);
  await page.getByTestId('bill-ce-certno').fill(`CERT/${w.c}/2`); await page.getByTestId('bill-ce-qty').first().fill('9'); await page.getByTestId('bill-ce-reason').first().fill('One cubic metre short of the drawing'); await expect(page.getByTestId('bill-ce-preview')).toContainText('1,74,000');
  await page.getByTestId('bill-ce-save').click(); const x = page.getByTestId('bill-ce-object'); await expect(x).toHaveAttribute('data-status', 'DRAFT'); await expect(page.getByTestId('bill-ce-certified')).toContainText('1,74,000'); await noOverflow(page); await shot(page, 'certification', info);
  // both bills are now certified: neither is offered again, and the server refuses a second certification of the same bill
  await page.goto('/bill/certification-new'); await expect(page.getByTestId('bill-ce-bill').locator('option')).toHaveCount(1);
  const again = await request.post('/api/v1/bill/certifications', { headers: { 'x-erp-roles': 'QS', 'x-erp-company': String(w.c), 'x-erp-user': w.s.u('qs'), 'idempotency-key': `${Date.now()}-again` }, data: { billId: w.b2, siteId: null, certNo: 'DUP', certDate: new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10), items: [], escalation: null, escalationReason: null, deductions: [], fileRef: null, notes: null } });
  expect(again.status(), await again.text()).toBeGreaterThanOrEqual(400);
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/bill/certification-new'); await expect(pm.page.getByTestId('no-permission')).toBeVisible(); await expect(pm.page.getByTestId('bill-ce-save')).toHaveCount(0); await pm.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-01 FR-05 P623 certifications: Record and export by permission, the export keeps the search, Back keeps the list', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/certifications'); const errors = watch(page); noDialogs(page);
  const list = page.getByTestId('bill-certifications'); await expect(page.getByTestId('bill-ce-new')).toBeVisible(); const search = list.getByRole('searchbox').first();
  await search.fill(w.ce.certNo.split('/').pop()); await expect(list.locator(`a[href="/bill/certifications?id=${w.ce.id}"]`).first()).toBeVisible(); await expect(page).toHaveURL(/\?/); const listUrl = page.url();
  const csv = await exportCsv(page, list); expect(csv).toContain(w.ce.certNo);
  await list.locator(`a[href="/bill/certifications?id=${w.ce.id}"]`).first().click(); await expect(page.getByTestId('bill-ce-object')).toBeVisible(); await page.goBack(); await expect(page).toHaveURL(listUrl); await expect(search).toHaveValue(w.ce.certNo.split('/').pop());
  await noOverflow(page); await bigEnough(list.locator('.actions-row')); await loadAxe(page); expect(await axeScan(list)).toEqual([]); await shot(page, 'certifications', info);
  await byRole(browser, info, w, '/bill/certifications', 'bill-certifications', 'bill-ce-new', [['ACCMGR', 'acc', false, true], ['PM', 'pm', false, true], ['DIR', 'dr', false, false], ['CFO', 'cfo', false, false]]);
  const qce = await open(browser, info, w.c, 'QCE', w.s.u('qce'), '/bill/certifications'); await expect(qce.page.getByTestId('no-permission')).toBeVisible(); await qce.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-02 BR-01 P624 tax invoices: Make and export by permission, the invoice and the IRN checked field by field, the IRN recorded', async ({ browser, request }, info) => {
  test.setTimeout(300_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/tax-invoices'); const errors = watch(page); noDialogs(page);
  const list = page.getByTestId('bill-tax-invoices'); await expect(page.getByTestId('bill-ti-new')).toBeVisible(); await expect(list.locator(`a[href="/bill/tax-invoices?id=${w.ti.id}"]`).first()).toBeVisible();
  const csv = await exportCsv(page, list); expect(csv).toContain(w.ti.docNo); await noOverflow(page); await shot(page, 'tax-invoices', info);
  // a new invoice: nothing chosen and a short GSTIN are named on their fields
  await page.goto('/bill/tax-invoices?new=1'); const form = page.getByTestId('bill-ti-form'); await expect(page.getByTestId('bill-ti-save')).toBeEnabled(); await page.getByTestId('bill-ti-to').fill('27aaags'); await page.getByTestId('bill-ti-save').click();
  await expect(form.getByTestId('bill-error')).toContainText('Please correct the 3 highlighted field(s).'); await expect(page.getByTestId('bill-ti-source')).toBeFocused();
  await expect(form.locator('label .field-error')).toHaveText(['Choose the approved certification.', "Choose the company's GSTIN.", "Enter the client's GSTIN: 15 characters, such as 27AAAGS9999B1ZX."]); await expect(page.getByTestId('bill-ti-to')).toHaveValue('27AAAGS');
  await loadAxe(page); expect(await axeScan(form)).toEqual([]); await bigEnough(form); await noOverflow(page); await shot(page, 'tax-invoice-new-errors', info);
  // the draft is sent and approved; the accounts manager records the IRN, checked first
  const as = (role, who, method, path, body) => api(request, w.c, role, w.s.u(who), method, path, body);
  await as('QS', 'qs', 'post', `/bill/tax-invoices/${w.ti.id}/submit`); for (const t of (await as('ACCMGR', 'acc', 'get', '/workflow/tasks?mine=assigned')).rows) await as('ACCMGR', 'acc', 'post', `/workflow/tasks/${t.id}/act`, { action: 'approve', comment: 'ok' });
  const acc = await open(browser, info, w.c, 'ACCMGR', w.s.u('acc'), `/bill/tax-invoices?id=${w.ti.id}`); const a = acc.page; noDialogs(a); const x = a.getByTestId('bill-ti-object'); await expect(x).toHaveAttribute('data-status', 'APPROVED');
  const irn = a.getByTestId('bill-ti-irn-form'); await a.getByTestId('bill-ti-irn-input').fill('abc123'); await a.getByTestId('bill-ti-irn-save').click();
  await expect(a.getByTestId('bill-error')).toContainText('Please correct the 2 highlighted field(s).'); await expect(a.getByTestId('bill-ti-irn-input')).toBeFocused();
  await expect(irn.locator('.field-error')).toHaveText(['Enter the IRN: 64 hexadecimal characters.', 'Enter the acknowledgement number.']); await expect(a.getByTestId('bill-ti-irn-input')).toHaveValue('abc123');
  await loadAxe(a); expect(await axeScan(irn)).toEqual([]); await bigEnough(irn); await noOverflow(a); await shot(a, 'tax-invoice-irn-errors', info);
  await a.getByTestId('bill-ti-irn-input').fill((Date.now().toString(16) + 'ab'.repeat(32)).slice(0, 64)); await a.getByTestId('bill-ti-ack-input').fill('112200334455'); await a.getByTestId('bill-ti-irn-save').click(); await expect(x).toHaveAttribute('data-irn', 'GENERATED'); await expect(a.getByTestId('bill-ti-details')).toContainText('/00001');
  await acc.context.close();
  await byRole(browser, info, w, '/bill/tax-invoices', 'bill-tax-invoices', 'bill-ti-new', [['ACCMGR', 'acc', false, true], ['CFO', 'cfo', false, true], ['PM', 'pm', false, false], ['DIR', 'dr', false, false]]);
  expect(errors, errors.join('\n')).toEqual([]);
});
