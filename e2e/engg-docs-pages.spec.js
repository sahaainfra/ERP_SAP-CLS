import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, everySize, open, watch } from './cls-page-helpers.js';
import { enggDocsSeed } from './engg-docs-seed.js';

// Development-header mode (port 3100). The CLS checks of P341 RFI Register, P342 RFI, P343 Raise RFI, P344 Submittal Register, P345 Submittal, P346 Submittal Schedule, P347 Engineering Progress,
// P348 Deliverable Register, P349 Deliverable and P350 VDR Tracker: each figure the server's (the recipes of e2e/rfi.spec.js, submittal.spec.js and epc.spec.js), the state of each page in the address
// (kept on reload and on Back), every form's problems said before anything is sent with the values kept and linked to the field, sending, deleting and recording asked first, reasons asked on the page
// instead of a browser prompt, a change by another person refused and not overwritten, a raise that failed half-way taken up without raising twice, India time, the hidden pages reached from their parent
// and not the menu, a reader (the quantity surveyor; the project manager for vendor documents), a role that may not open the page, and three sizes. Each scenario checks desktop, tablet and phone itself.
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
const IST = /\d{2}-[A-Z][a-z]{2}-\d{4} \d{2}:\d{2}/;
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not(.sr-only), textarea:visible';
const viaMenu = async (page, path) => { await menu(page); await expect(page.locator(`nav a[href="${path}"]`).first()).toBeAttached(); };
const notInMenu = async (page, path) => { await menu(page); await expect(page.locator(`nav a[href="${path}"]`)).toHaveCount(0); };
const sent = (page, re, methods = ['POST', 'PUT', 'PATCH', 'DELETE']) => {
  const out = [];
  page.on('request', (r) => { if (methods.includes(r.method()) && re.test(r.url())) out.push(`${r.method()} ${r.url()}`); });
  return out;
};
const answer = (page, accept) => new Promise((resolve) => page.once('dialog', async (d) => { const m = d.message(); if (accept) await d.accept(); else await d.dismiss(); resolve(m); }));
const denied = async (browser, info, c, roles, user, path, permission) => {
  const x = await open(browser, info, c, roles, user, path);
  await expect(x.page.locator('main')).toContainText(permission);
};
const searchFor = async (page, text) => { const s = page.getByRole('searchbox').first(); await s.fill(text); await s.press('Enter'); };

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test('FR-181 P341 RFI Register: the server\'s RFIs, the list state in the address and kept on Back, Raise by right for the project, read for QS, denied to BD', async ({ browser, request }, info) => {
  const g = await enggDocsSeed(request, `P341${run}`);
  const { page } = await open(browser, info, g.c, 'SE', g.U('se'), `/engg/rfis?filter[projectId]=${g.id}`);
  const errors = watch(page);
  await viaMenu(page, '/engg/rfis');
  await expect(page.getByTestId('eg-rfis')).toContainText('Sleeve clashes with beam B12 bars');
  await expect(page.getByTestId('eg-rfis')).toContainText('Chamfer at column C3');
  await everySize(page, page.getByTestId('eg-rfis'), 'p341-after', { selector: TARGETS });
  await searchFor(page, 'Chamfer');
  await expect(page).toHaveURL(/Chamfer/);
  await expect(page).toHaveURL(/projectId/);
  await page.reload();
  await expect(page.getByRole('searchbox').first()).toHaveValue('Chamfer');
  await expect(page.getByTestId('eg-rfis')).not.toContainText('Sleeve clashes');
  await page.getByRole('row', { name: /Chamfer at column C3/ }).getByRole('link').first().click();
  await expect(page.getByTestId('rfi')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('searchbox').first()).toHaveValue('Chamfer');
  await page.getByTestId('rfi-new').click();
  await expect(page).toHaveURL(new RegExp(`/engg/rfi-raise\\?projectId=${g.id}`));
  await expect(page.getByTestId('raise-project')).toHaveValue(String(g.id));
  expect(errors).toEqual([]);
  const qs = await open(browser, info, g.c, 'QS', g.U('qs'), '/engg/rfis');
  await expect(qs.page.getByTestId('eg-rfis')).toContainText('Chamfer at column C3');
  await expect(qs.page.getByTestId('rfi-new')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/engg/rfis', 'engg.rfi.view');
});

test('FR-182 P342 RFI: reached from the register and not the menu, the tab in the address, the question and the response said first, a change by another person refused, sending and deleting asked, cancelling asks why, read for QS, denied to BD', async ({ browser, request }, info) => {
  const g = await enggDocsSeed(request, `P342${run}`);
  const { page } = await open(browser, info, g.c, 'SE', g.U('se'), `/engg/rfi?id=${g.draftRfi}`);
  const errors = watch(page);
  await notInMenu(page, '/engg/rfi');
  await expect(page.getByTestId('rfi-asof')).toContainText(READ);
  await expect(page.getByTestId('rfi')).toHaveAttribute('data-status', 'DRAFT');
  // the tab in the address, kept on reload; the routing in India time
  await page.getByTestId('tab-routing').click();
  await expect(page).toHaveURL(/tab=routing/);
  await page.reload();
  await expect(page.getByTestId('rfi-routing')).toContainText(IST);
  // the question with a two-letter subject and a short question: said, linked, nothing sent, the values kept
  const writes = sent(page, /\/engg\/rfis\/\d+/);
  await page.getByTestId('rfi-edit').click();
  await page.getByTestId('rfi-f-subject').fill('Ch');
  await page.getByTestId('rfi-f-question').fill('Which?');
  await page.getByTestId('rfi-save').click();
  await expect(page.getByTestId('rfi-edit-error')).toContainText(/3 to 200/);
  await expect(page.getByTestId('rfi-edit-error')).toContainText(/10 to 4000/);
  await page.getByTestId('rfi-edit-error').getByRole('link').first().click();
  await expect(page.locator('#rfi-f-subject')).toBeFocused();
  await expect(page.getByTestId('rfi-f-question')).toHaveValue('Which?');
  // sending and deleting asked first with the subject; dismissed: nothing sent; cancelling asks why on the page
  let said = answer(page, false); await page.getByTestId('rfi-submit').click();
  expect(await said).toContain('Chamfer at column C3');
  said = answer(page, false); await page.getByTestId('rfi-delete').click();
  expect(await said).toContain('Chamfer at column C3');
  await page.getByTestId('rfi-cancel').click();
  await page.getByTestId('rfi-reason').fill('no');
  await page.getByTestId('rfi-reason-go').click();
  await expect(page.getByTestId('rfi-reason-error')).toBeVisible();
  await page.getByTestId('rfi-reason-close').click();
  expect(writes).toEqual([]);
  await everySize(page, page.getByTestId('rfi'), 'p342-after', { selector: TARGETS });
  // another person changes the RFI meanwhile: this save is refused, not overwritten
  const x = await api(request, g.c, 'SE', g.U('se'), 'get', `/engg/rfis/${g.draftRfi}`);
  await api(request, g.c, 'SE', g.U('se'), 'patch', `/engg/rfis/${g.draftRfi}`, { priority: 'MEDIUM', rowVersion: x.rowVersion });
  await page.getByTestId('rfi-f-subject').fill('Chamfer at column C3 and C4');
  await page.getByTestId('rfi-f-question').fill('The architectural drawing shows a chamfer at C3 and C4. Which applies?');
  await page.getByTestId('rfi-save').click();
  await expect(page.getByTestId('rfi-edit-error')).toBeVisible();
  await expect(page.getByTestId('rfi-f-subject')).toHaveValue('Chamfer at column C3 and C4');
  // the design coordinator answers the sent RFI once issued: the response said first
  await g.decide('DESIGN', 'des', (await api(request, g.c, 'SE', g.U('se'), 'get', `/engg/rfis/${g.rfi}`)).issueWorkflowId);
  const d = await open(browser, info, g.c, 'DESIGN', g.U('des'), `/engg/rfi?id=${g.rfi}&tab=response`);
  const e2 = watch(d.page);
  const resp = sent(d.page, /\/respond$/);
  await d.page.getByTestId('ans-text').fill('Move');
  await d.page.getByTestId('ans-cost').fill('25,000');
  await d.page.getByTestId('ans-days').fill('2.5');
  await d.page.getByTestId('ans-save').click();
  await expect(d.page.getByTestId('rfi-ans-error')).toContainText(/5 to 4000/);
  await expect(d.page.getByTestId('rfi-ans-error')).toContainText(/rupees/);
  await expect(d.page.getByTestId('rfi-ans-error')).toContainText(/whole days/);
  await d.page.getByTestId('rfi-ans-error').getByRole('link').first().click();
  await expect(d.page.locator('#ans-text')).toBeFocused();
  await expect(d.page.getByTestId('ans-cost')).toHaveValue('25,000');
  expect(resp).toEqual([]);
  await d.page.getByTestId('ans-text').fill('Move the sleeve 300 mm to the right.');
  await d.page.getByTestId('ans-cost').fill('0'); await d.page.getByTestId('ans-days').fill('0');
  await d.page.getByTestId('ans-save').click();
  await expect(d.page.getByTestId('rfi-note')).toBeVisible();
  await expect(d.page.getByTestId('rfi-cost')).toContainText('0.00');
  expect(errors).toEqual([]); expect(e2).toEqual([]);
  const qs = await open(browser, info, g.c, 'QS', g.U('qs'), `/engg/rfi?id=${g.rfi}`);
  await expect(qs.page.getByTestId('rfi')).toBeVisible();
  await expect(qs.page.getByTestId('rfi-edit')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/engg/rfi?id=${g.rfi}`, 'engg.rfi.view');
});

test('FR-183 P343 Raise RFI: the RFI said first with the values kept, the project in the address, a send that failed half-way taken up without raising twice, denied to BD', async ({ browser, request }, info) => {
  const g = await enggDocsSeed(request, `P343${run}`);
  const { page } = await open(browser, info, g.c, 'SE', g.U('se'), '/engg/rfi-raise');
  const errors = watch(page);
  await viaMenu(page, '/engg/rfi-raise');
  const creates = sent(page, /\/engg\/rfis$/);
  await page.getByTestId('raise-subject').fill('Ga');
  await page.getByTestId('raise-send').click();
  await expect(page.getByTestId('raise-error')).toContainText(/Choose the project/);
  await expect(page.getByTestId('raise-error')).toContainText(/3 to 200/);
  await expect(page.getByTestId('raise-error')).toContainText(/10 to 4000/);
  await page.getByTestId('raise-error').getByRole('link').first().click();
  await expect(page.locator('#raise-project')).toBeFocused();
  await expect(page.getByTestId('raise-subject')).toHaveValue('Ga');
  expect(creates).toEqual([]);
  await everySize(page, page.getByTestId('rfi-raise'), 'p343-after', { selector: TARGETS });
  // the project in the address, kept on reload
  await page.getByTestId('raise-project').selectOption(String(g.id));
  await expect(page).toHaveURL(new RegExp(`projectId=${g.id}`));
  await page.reload();
  await expect(page.getByTestId('raise-project')).toHaveValue(String(g.id));
  // the send fails after the RFI is saved: said, the RFI kept; pressed again it is only sent, not raised twice
  let fail = true;
  await page.route(/\/api\/v1\/engg\/rfis\/\d+\/submit$/, (r) => { if (fail) { fail = false; return r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'The service is busy. Try again.', details: [] } }) }); } return r.continue(); });
  await page.getByTestId('raise-subject').fill('Gap at the expansion joint');
  await page.getByTestId('raise-question').fill('The joint at grid 7 is 40 mm wide against 25 mm on the drawing. Which seal applies?');
  await page.getByTestId('raise-send').click();
  await expect(page.getByTestId('raise-error')).toContainText('busy');
  await expect(page.getByTestId('raise-kept')).toBeVisible();
  await page.getByTestId('raise-send').click();
  await expect(page.getByTestId('rfi')).toHaveAttribute('data-status', 'SUBMITTED');
  expect(creates).toHaveLength(1);
  expect(errors.filter((e) => !/503/.test(e))).toEqual([]);
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/engg/rfi-raise', 'engg.rfi.create');
});

test('FR-184 P344 Submittal Register: the server\'s submittals, a new one said first, the list state in the address and kept on Back, New by right, read for QS, denied to BD', async ({ browser, request }, info) => {
  const g = await enggDocsSeed(request, `P344${run}`);
  const { page } = await open(browser, info, g.c, 'QCE', g.U('qce'), `/engg/submittals?filter[projectId]=${g.id}`);
  const errors = watch(page);
  await viaMenu(page, '/engg/submittals');
  await expect(page.getByTestId('eg-submittals')).toContainText('OPC 53 grade cement');
  await expect(page.getByTestId('eg-submittals')).toContainText('Formwork method statement');
  const posts = sent(page, /\/engg\/submittals$/);
  await page.getByTestId('sub-new').click();
  await expect(page.getByTestId('sub-f-project')).toHaveValue(String(g.id));
  await page.getByTestId('sub-f-title').fill('OP');
  await page.getByTestId('sub-f-lead').fill('-1');
  await page.getByTestId('sub-create').click();
  await expect(page.getByTestId('sub-error')).toContainText(/3 to 200/);
  await expect(page.getByTestId('sub-error')).toContainText(/lead time/);
  await page.getByTestId('sub-error').getByRole('link').first().click();
  await expect(page.locator('#sub-f-title')).toBeFocused();
  await expect(page.getByTestId('sub-f-lead')).toHaveValue('-1');
  expect(posts).toEqual([]);
  await everySize(page, page.getByTestId('eg-submittals'), 'p344-after', { selector: TARGETS });
  await page.getByTestId('sub-new').click();
  await searchFor(page, 'Formwork');
  await expect(page).toHaveURL(/Formwork/);
  await page.reload();
  await expect(page.getByRole('searchbox').first()).toHaveValue('Formwork');
  await expect(page.getByTestId('eg-submittals')).not.toContainText('OPC 53 grade cement');
  await page.getByRole('row', { name: /Formwork method statement/ }).getByRole('link').first().click();
  await expect(page.getByTestId('submittal')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('searchbox').first()).toHaveValue('Formwork');
  expect(errors).toEqual([]);
  const qs = await open(browser, info, g.c, 'QS', g.U('qs'), '/engg/submittals');
  await expect(qs.page.getByTestId('eg-submittals')).toContainText('OPC 53 grade cement');
  await expect(qs.page.getByTestId('sub-new')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/engg/submittals', 'engg.submittal.view');
});

test('FR-185 P345 Submittal: reached from the register and not the menu, the tab in the address, the response and the resubmission said first, sending and deleting asked, cancelling asks why, read for QS, denied to BD', async ({ browser, request }, info) => {
  const g = await enggDocsSeed(request, `P345${run}`);
  const { page } = await open(browser, info, g.c, 'QCMGR', g.U('qcm'), `/engg/submittal?id=${g.sub}`);
  const errors = watch(page);
  await notInMenu(page, '/engg/submittal');
  await expect(page.getByTestId('sub-asof')).toContainText(READ);
  await expect(page.getByTestId('submittal')).toHaveAttribute('data-status', 'WITH_CONSULTANT');
  // code C without its comments: said, linked to the comments, the code kept, nothing sent
  const resp = sent(page, /\/respond$/);
  await page.getByTestId('sub-code').selectOption('C');
  await page.getByTestId('sub-record').click();
  await expect(page.getByTestId('sub-resp-error')).toContainText('comments');
  await page.getByTestId('sub-resp-error').getByRole('link').first().click();
  await expect(page.locator('#sub-comment')).toBeFocused();
  await expect(page.getByTestId('sub-code')).toHaveValue('C');
  expect(resp).toEqual([]);
  await everySize(page, page.getByTestId('submittal'), 'p345-after', { selector: TARGETS });
  await page.getByTestId('sub-comment').fill('Add the manufacturer test certificate');
  await page.getByTestId('sub-record').click();
  await expect(page.getByTestId('submittal')).toHaveAttribute('data-status', 'REVISE');
  // the tab in the address, kept on reload
  await page.getByTestId('tab-revisions').click();
  await expect(page).toHaveURL(/tab=revisions/);
  await page.reload();
  await expect(page.getByTestId('sub-rev-1')).toContainText('Add the manufacturer test certificate');
  // the preparer resubmits: a short change note said first
  const q = await open(browser, info, g.c, 'QCE', g.U('qce'), `/engg/submittal?id=${g.sub}`);
  const e2 = watch(q.page);
  await q.page.getByTestId('sub-change').fill('done');
  await q.page.getByTestId('sub-resubmit').click();
  await expect(q.page.getByTestId('sub-re-error')).toBeVisible();
  await expect(q.page.getByTestId('sub-change')).toHaveValue('done');
  await q.page.getByTestId('sub-change').fill('Test certificate added');
  await q.page.getByTestId('sub-resubmit').click();
  await expect(q.page.getByTestId('submittal')).toHaveAttribute('data-revision', '2');
  // the draft method statement: sending and deleting asked first, dismissed: nothing sent; cancelling asks why
  await q.page.goto(`/engg/submittal?id=${g.ms}`);
  const acts = sent(q.page, /\/engg\/submittals\/\d+/);
  let said = answer(q.page, false); await q.page.getByTestId('sub-submit').click();
  expect(await said).toContain('Formwork method statement');
  said = answer(q.page, false); await q.page.getByTestId('sub-delete').click();
  expect(await said).toContain('Formwork method statement');
  await q.page.getByTestId('sub-cancel').click();
  await q.page.getByTestId('sub-reason').fill('no');
  await q.page.getByTestId('sub-reason-go').click();
  await expect(q.page.getByTestId('sub-reason-error')).toBeVisible();
  expect(acts).toEqual([]);
  expect(errors).toEqual([]); expect(e2).toEqual([]);
  const qs = await open(browser, info, g.c, 'QS', g.U('qs'), `/engg/submittal?id=${g.sub}`);
  await expect(qs.page.getByTestId('submittal')).toBeVisible();
  await expect(qs.page.getByTestId('sub-response-form')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/engg/submittal?id=${g.sub}`, 'engg.submittal.view');
});

test('FR-186 P346 Submittal Schedule: the server\'s counts read in India time, the project in the address and kept on Back, read for QS, denied to BD', async ({ browser, request }, info) => {
  const g = await enggDocsSeed(request, `P346${run}`);
  const { page } = await open(browser, info, g.c, 'QCMGR', g.U('qcm'), '/engg/submittal-schedule');
  const errors = watch(page);
  await viaMenu(page, '/engg/submittal-schedule');
  await expect(page.getByTestId('ss-asof')).toContainText(READ);
  await page.getByTestId('ss-project').selectOption(String(g.id));
  await expect(page).toHaveURL(new RegExp(`projectId=${g.id}`));
  const d = await api(request, g.c, 'QCMGR', g.U('qcm'), 'get', `/engg/submittal-schedule?projectId=${g.id}`);
  for (const k of ['total', 'onTime', 'late', 'overdue', 'pending', 'rejected']) await expect(page.getByTestId(`ss-count-${k}`)).toHaveAttribute('data-value', String(d.counts[k]));
  await expect(page.getByTestId('ss-count-total')).toHaveAttribute('data-value', '2');
  await expect(page.getByTestId('ss-scope')).toContainText('2');
  await page.reload();
  await expect(page.getByTestId('ss-project')).toHaveValue(String(g.id));
  await everySize(page, page.getByTestId('sub-schedule'), 'p346-after', { selector: TARGETS });
  await page.getByTestId(`ss-row-${g.subNo}`).getByRole('link').click();
  await expect(page.getByTestId('submittal')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('ss-project')).toHaveValue(String(g.id));
  expect(errors).toEqual([]);
  const qs = await open(browser, info, g.c, 'QS', g.U('qs'), `/engg/submittal-schedule?projectId=${g.id}`);
  await expect(qs.page.getByTestId('ss-count-total')).toHaveAttribute('data-value', '2');
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/engg/submittal-schedule', 'engg.submittal.view');
});

test('FR-187 P347 Engineering Progress: the server\'s figures read in India time, the project in the address, a tile opens the register for the project, the S-curve as a table, read for QS, denied to BD', async ({ browser, request }, info) => {
  const g = await enggDocsSeed(request, `P347${run}`);
  const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/engg/progress?projectId=${g.id}`);
  const errors = watch(page);
  await viaMenu(page, '/engg/progress');
  await expect(page.getByTestId('prog-asof')).toContainText(READ);
  const d = await api(request, g.c, 'PLAN', g.U('plan'), 'get', `/engg/engineering-progress?projectId=${g.id}`);
  for (const x of d.tiles) await expect(page.getByTestId(`prog-tile-${x.key}`)).toHaveAttribute('data-value', String(x.value));
  await expect(page.getByTestId('prog-tile-holds')).toHaveAttribute('data-value', '1');
  await expect(page.getByTestId(`prog-late-${g.pipNo}`)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('prog-project')).toHaveValue(String(g.id));
  await page.getByTestId('scurve-table').locator('summary').click();
  await expect(page.getByTestId('scurve-table').locator('tbody tr').first()).toBeVisible();
  await everySize(page, page.getByTestId('eg-progress'), 'p347-after', { selector: TARGETS });
  await page.getByTestId('prog-tile-overdue').getByRole('link').click();
  await expect(page).toHaveURL(/\/engg\/deliverables\?filter/);
  await expect(page.getByTestId('eg-deliverables')).toContainText(g.pipNo);
  await page.goBack();
  await expect(page.getByTestId('prog-project')).toHaveValue(String(g.id));
  expect(errors).toEqual([]);
  const qs = await open(browser, info, g.c, 'QS', g.U('qs'), `/engg/progress?projectId=${g.id}`);
  await expect(qs.page.getByTestId('prog-tile-holds')).toHaveAttribute('data-value', '1');
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/engg/progress', 'engg.deliverable.view');
});

test('FR-188 P348 Deliverable Register: the server\'s deliverables, a new one said first, the list state in the address and kept on Back, New by right, read for QS, denied to BD', async ({ browser, request }, info) => {
  const g = await enggDocsSeed(request, `P348${run}`);
  const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/engg/deliverables?filter[projectId]=${g.id}`);
  const errors = watch(page);
  await viaMenu(page, '/engg/deliverables');
  await expect(page.getByTestId('eg-deliverables')).toContainText(g.delNo);
  await expect(page.getByTestId('eg-deliverables')).toContainText(g.pipNo);
  const posts = sent(page, /\/engg\/deliverables$/);
  await page.getByTestId('del-new').click();
  await page.getByTestId('del-f-deliverableNo').fill('S');
  await page.getByTestId('del-f-title').fill('Pi');
  await page.getByTestId('del-f-weight').fill('12.5');
  await page.getByTestId('del-create').click();
  await expect(page.getByTestId('del-error')).toContainText(/2 to 60/);
  await expect(page.getByTestId('del-error')).toContainText(/whole number/);
  await page.getByTestId('del-error').getByRole('link').first().click();
  await expect(page.locator('#del-f-deliverableNo')).toBeFocused();
  await expect(page.getByTestId('del-f-weight')).toHaveValue('12.5');
  expect(posts).toEqual([]);
  await everySize(page, page.getByTestId('eg-deliverables'), 'p348-after', { selector: TARGETS });
  await page.getByTestId('del-new').click();
  await searchFor(page, 'Drainage');
  await expect(page).toHaveURL(/Drainage/);
  await page.reload();
  await expect(page.getByRole('searchbox').first()).toHaveValue('Drainage');
  await expect(page.getByTestId('eg-deliverables')).not.toContainText(g.delNo);
  await page.getByRole('row', { name: /Drainage layout/ }).getByRole('link').first().click();
  await expect(page.getByTestId('deliverable')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('searchbox').first()).toHaveValue('Drainage');
  expect(errors).toEqual([]);
  const qs = await open(browser, info, g.c, 'QS', g.U('qs'), '/engg/deliverables');
  await expect(qs.page.getByTestId('eg-deliverables')).toContainText(g.delNo);
  await expect(qs.page.getByTestId('del-new')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/engg/deliverables', 'engg.deliverable.view');
});

test('FR-189 P349 Deliverable: reached from the register and not the menu, the tab in the address, a comment, a reply and a hold said first, recording asked, clearing a hold asks how on the page, read for QS, denied to BD', async ({ browser, request }, info) => {
  const g = await enggDocsSeed(request, `P349${run}`);
  const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/engg/deliverable?id=${g.del}`);
  const errors = watch(page);
  await notInMenu(page, '/engg/deliverable');
  await expect(page.getByTestId('del-asof')).toContainText(READ);
  await expect(page.getByTestId('ms-IFR')).toHaveAttribute('data-state', /DONE|LATE/);
  // recording a milestone is asked first: dismissed, nothing sent; accepted, recorded
  const acts = sent(page, /\/milestones$/);
  let said = answer(page, false); await page.getByTestId('ms-record-IFA').click();
  expect(await said).toContain(g.delNo);
  expect(acts).toEqual([]);
  said = answer(page, true); await page.getByTestId('ms-record-IFA').click(); await said;
  await expect(page.getByTestId('ms-IFA')).not.toHaveAttribute('data-state', 'PLANNED');
  // the comments tab in the address; a short comment and a short reply said first
  await page.getByTestId('tab-crs').click();
  await expect(page).toHaveURL(/tab=crs/);
  await page.reload();
  const crs = sent(page, /\/engg\/(deliverables\/\d+\/comments|comments\/\d+)/);
  await page.getByTestId('crs-comment').fill('Load');
  await page.getByTestId('crs-add').click();
  await expect(page.getByTestId('crs-error')).toContainText(/5 to 2000/);
  await page.getByTestId('crs-error').getByRole('link').first().click();
  await expect(page.locator('#crs-comment')).toBeFocused();
  await page.getByTestId('crs-reply-A-1').fill('ok');
  await page.getByTestId('crs-respond-A-1').click();
  await expect(page.getByTestId('crs-reply-error-A-1')).toContainText(/at least 3/);
  expect(crs).toEqual([]);
  await page.getByTestId('crs-reply-A-1').fill('Load path shown on sheet 3');
  await page.getByTestId('crs-respond-A-1').click();
  await expect(page.getByTestId('crs-A-1')).toHaveAttribute('data-status', 'RESPONDED');
  await everySize(page, page.getByTestId('deliverable'), 'p349-after', { selector: TARGETS });
  // holds: a short hold said first; clearing asks how on the page
  await page.getByTestId('tab-holds').click();
  await page.getByTestId('hold-description').fill('Data');
  await page.getByTestId('hold-raise').click();
  await expect(page.getByTestId('hold-error')).toContainText(/5 to 2000/);
  await page.getByTestId('hold-clear-HLD-00001').click();
  await page.getByTestId('del-reason').fill('ok');
  await page.getByTestId('del-reason-go').click();
  await expect(page.getByTestId('del-reason-error')).toBeVisible();
  await page.getByTestId('del-reason').fill('Vendor data received');
  await page.getByTestId('del-reason-go').click();
  await expect(page.getByTestId('hold-HLD-00001')).not.toHaveAttribute('data-status', 'OPEN');
  expect(errors).toEqual([]);
  const qs = await open(browser, info, g.c, 'QS', g.U('qs'), `/engg/deliverable?id=${g.del}&tab=crs`);
  await expect(qs.page.getByTestId('del-crs')).toBeVisible();
  await expect(qs.page.getByTestId('crs-form')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/engg/deliverable?id=${g.del}`, 'engg.deliverable.view');
});

test('FR-190 P350 VDR Tracker: the server\'s totals read in India time, the project in the address, a new requirement said first and created once, read for PM, denied to BD', async ({ browser, request }, info) => {
  const g = await enggDocsSeed(request, `P350${run}`);
  const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), '/engg/vdr');
  const errors = watch(page);
  await viaMenu(page, '/engg/vdr');
  await expect(page.getByTestId('vdr-asof')).toContainText(READ);
  await expect(page.getByTestId('vdr-po-PO-2001')).toHaveAttribute('data-overdue', '1');
  await page.getByTestId('vdr-filter-project').selectOption(String(g.other));
  await expect(page).toHaveURL(new RegExp(`projectId=${g.other}`));
  await page.reload();
  await expect(page.getByTestId('vdr-filter-project')).toHaveValue(String(g.other));
  await expect(page.getByTestId('vdr-po-PO-2001')).toHaveCount(0);
  await page.getByTestId('vdr-filter-project').selectOption(String(g.id));
  await expect(page.getByTestId('vdr-po-PO-2001')).toBeVisible();
  const posts = sent(page, /\/engg\/vdr-items$/);
  await page.getByTestId('vdr-new').click();
  await page.getByTestId('vdr-f-vendor').fill('K');
  await page.getByTestId('vdr-f-title').fill('GA');
  await page.getByTestId('vdr-create').click();
  await expect(page.getByTestId('vdr-error')).toContainText(/purchase order/);
  await expect(page.getByTestId('vdr-error')).toContainText(/2 to 160/);
  await page.getByTestId('vdr-error').getByRole('link').first().click();
  await expect(page.locator('#vdr-f-poRef')).toBeFocused();
  await expect(page.getByTestId('vdr-f-vendor')).toHaveValue('K');
  expect(posts).toEqual([]);
  await everySize(page, page.getByTestId('eg-vdr'), 'p350-after', { selector: TARGETS });
  await page.getByTestId('vdr-f-poRef').fill('PO-2003');
  await page.getByTestId('vdr-f-vendor').fill('Crompton Motors');
  await page.getByTestId('vdr-f-title').fill('Motor data sheet');
  await page.getByTestId('vdr-create').click();
  await expect(page.getByTestId('vdr-item')).toBeVisible();
  expect(posts).toHaveLength(1);
  expect(errors).toEqual([]);
  const pm = await open(browser, info, g.c, 'PM', g.U('pm'), '/engg/vdr');
  await expect(pm.page.getByTestId('vdr-po-PO-2001')).toBeVisible();
  await expect(pm.page.getByTestId('vdr-new')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/engg/vdr', 'engg.vdr_item.view');
});
