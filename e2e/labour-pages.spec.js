import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, everySize, open, watch } from './cls-page-helpers.js';
import { labSeed } from './hr-seed.js';
import { verhoeffValid } from '../src/shared/forms/indian-ids.js';

// Development-header mode (port 3100; ff.hr.p0708 and ff.hr.p0709 are on in test). The CLS checks of P221 Workers Register, P222 Register Worker, P223 Worker, P224 Labour Contractors, P225 Contractor
// compliance, P226 Wage Rates & Minimum Wages, P227 Print Labour ID Cards, P228 My HR, P229 My Attendance and P230 Profile Change Request: each figure, count and total the server's own, the state of each
// page in the address (kept on reload and on Back), every form's problems said before anything is sent with the values kept (as they are when the server refuses), nothing sent twice, a delete or a
// reissue asked first, a change made meanwhile by someone else refused, India time, a reader who sees but may not change, the role that may not open the page, and three sizes. Each scenario checks
// desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const dayIST = (n = 0) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i; // India time, as the page says it
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not(.sr-only), textarea:visible';
const viaMenu = async (page, path) => {
  await menu(page);
  await expect(page.locator(`nav a[href="${path}"]`).first()).toBeAttached();
};
/** The writes a page sends to an address, to prove a refused form sent nothing. */
const sent = (page, re, methods = ['POST', 'PUT', 'PATCH', 'DELETE']) => {
  const out = [];
  page.on('request', (r) => { if (methods.includes(r.method()) && re.test(r.url())) out.push(`${r.method()} ${r.url()}`); });
  return out;
};
/** Records the browser's confirm dialogs and answers each with `accept`. */
const dialogs = (page, accept = false) => {
  const seen = [];
  const on = (d) => { seen.push(d.message()); if (accept) d.accept(); else d.dismiss(); };
  page.on('dialog', on);
  return { seen, off: () => page.off('dialog', on) };
};
const denied = async (browser, info, c, roles, user, path, permission) => {
  const x = await open(browser, info, c, roles, user, path);
  await expect(x.page.locator('main')).toContainText(permission);
};
const meta = async (request, c, roles, user, path) => (await (await api(request, c, roles, user, 'get', path, undefined, false)).json()).meta;
const yearsAgo = (y) => `${Number(dayIST(0).slice(0, 4)) - y}${dayIST(0).slice(4)}`;

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(240_000); });

test('FR-61 P221 workers register: the count the server\'s, the search in the address kept on reload and Back from a worker, nothing matched, a reader without Register worker, denied', async ({ browser, request }, info) => {
  const g = await labSeed(request, `P221${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/labour/workers');
  const errors = watch(page);
  await viaMenu(page, '/labour/workers');
  const rows = page.locator('[data-testid="workers"] tbody tr[data-testid^="row-"]');
  const all = (await meta(request, g.c, 'HRMGR', g.u.hr, '/hr/workers?page=1&pageSize=25')).total;
  expect(all).toBe(5);
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows).toHaveCount(all);
  await expect(page.getByRole('button', { name: 'Register worker' })).toBeVisible();
  await everySize(page, page.getByTestId('workers'), 'p221-after', { selector: TARGETS });
  const search = page.getByRole('searchbox', { name: /Search Workers Register/ });
  await search.fill('Ramesh');
  await expect(page).toHaveURL(/q=Ramesh/);
  await expect(rows).toHaveCount((await meta(request, g.c, 'HRMGR', g.u.hr, '/hr/workers?page=1&pageSize=25&q=Ramesh')).total);
  await page.reload();
  await expect(search).toHaveValue('Ramesh');
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/labour/workers/worker\\?id=${g.workers.ramesh}`));
  await expect(page.getByTestId('worker')).toContainText('Ramesh Yadav');
  await page.goBack();
  await expect(page).toHaveURL(/q=Ramesh/);
  await expect(rows).toHaveCount(1);
  await search.fill('zzqx-none');
  await expect(rows).toHaveCount(0);
  const empty = page.getByTestId('workers').getByTestId('empty-state');
  await expect(empty.getByRole('heading', { name: 'No results for these filters', exact: true })).toBeVisible();
  await empty.getByRole('button', { name: 'Clear filters' }).click();
  await expect(search).toHaveValue('');
  await expect(rows).toHaveCount(all);
  // a site engineer sees the register (the workers of his sites) without Register worker
  const se = await open(browser, info, g.c, 'SE', g.u.se, '/labour/workers');
  await expect(se.page.getByTestId('list-count')).toBeVisible();
  await expect(se.page.getByRole('button', { name: 'Register worker' })).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/labour/workers', 'hr.worker.view');
  expect(errors).toEqual([]);
});

test('FR-62 P222 register worker: a summary before sending (each line moves to its field) with nothing sent, under 18 refused, the server\'s refusal with the values kept, sent once, Cancel asks, denied', async ({ browser, request }, info) => {
  const g = await labSeed(request, `P222${run}`);
  const { page } = await open(browser, info, g.c, 'SUBCO', g.u.sub, '/labour/workers/new');
  const errors = watch(page);
  await viaMenu(page, '/labour/workers/new');
  const writes = sent(page, /\/api\/v1\/hr\/workers/);
  await page.getByTestId('rw-send').click();
  const summary = page.getByTestId('rw-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Name: Give the worker\'s name');
  await expect(summary).toContainText('Date of birth: Give the date of birth');
  await expect(summary).toContainText(/Aadhaar.*Give the ID number/);
  await expect(summary).toContainText('Choose the labour contractor');
  expect(writes).toEqual([]);
  await summary.getByRole('link', { name: /Date of birth/ }).click();
  await expect(page.locator('#rw-f-dob')).toBeFocused();
  // under 18: said at once, and nothing can be sent
  await page.getByTestId('rw-name').fill('Kishan Manjhi');
  await page.getByTestId('rw-dob').fill(yearsAgo(16));
  await expect(page.getByTestId('rw-age')).toContainText('nobody under 18');
  await expect(page.getByTestId('rw-send')).toBeDisabled();
  await page.getByTestId('rw-dob').fill(yearsAgo(30));
  await expect(page.getByTestId('rw-age')).toHaveText('30 years');
  await page.getByTestId('rw-mobile').fill('9800099911');
  await page.locator('#rw-contractor').click(); await page.getByRole('option', { name: /Shiv Labour Supply/ }).click();
  await page.getByTestId('rw-trade').selectOption('MASON');
  await page.getByTestId('rw-state').fill('Jharkhand');
  // the ID number of a worker registered already: the server refuses it and every value stays
  await page.getByTestId('rw-aadhaar').fill(g.ids.ramesh);
  await page.getByTestId('rw-send').click();
  await expect(summary).toContainText(/This ID is registered already as LW-/);
  expect(writes.length).toBe(1);
  await expect(page.getByTestId('rw-name')).toHaveValue('Kishan Manjhi');
  await expect(page.getByTestId('rw-state')).toHaveValue('Jharkhand');
  await everySize(page, page.getByTestId('register-worker'), 'p222-after', { selector: TARGETS });
  // Cancel with something typed asks first; dismissed, the page stays
  const ask = dialogs(page, false);
  await page.getByTestId('rw-cancel').click();
  expect(ask.seen).toEqual(['Leave without saving what you typed?']);
  ask.off();
  await expect(page).toHaveURL(/\/labour\/workers\/new/);
  // a good number: sent once even when pressed twice
  const good = (() => { for (let d = 0; d < 10; d += 1) if (verhoeffValid(`23456789099${d}`)) return `23456789099${d}`; return null; })();
  await page.getByTestId('rw-aadhaar').fill(good);
  writes.length = 0;
  await page.getByTestId('rw-send').dblclick();
  await expect(page.getByTestId('wp-note-top')).toContainText('Sent for approval');
  expect(writes.filter((w) => w.startsWith('POST') && /\/hr\/workers$/.test(w)).length).toBe(1);
  await expect(page).not.toHaveURL(/sent=1/);
  await expect(page.getByTestId('wp-details')).toContainText(`XXXX-XXXX-${good.slice(-4)}`);
  await denied(browser, info, g.c, 'SE', g.u.se, '/labour/workers/new', 'hr.worker.create');
  expect(errors).toEqual([]);
});

test('FR-63 P223 worker: the record the server\'s with its read time, the tab in the address kept on reload, a reason asked on the page before anything is sent, a draft deleted only when confirmed, a reader without actions, denied', async ({ browser, request }, info) => {
  const g = await labSeed(request, `P223${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, `/labour/workers/worker?id=${g.workers.ramesh}`);
  const errors = watch(page);
  const w = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/workers/${g.workers.ramesh}`);
  await expect(page.getByTestId('worker')).toContainText(w.workerCode);
  await expect(page.getByTestId('wp-asof')).toHaveText(READ);
  await expect(page.getByTestId('worker')).toContainText('Cleared for work');
  await expect(page.getByTestId('wp-details')).toContainText(w.aadhaarMasked);
  await everySize(page, page.getByTestId('worker'), 'p223-after', { selector: TARGETS });
  await page.getByTestId('wp-tab-clearance').click();
  await expect(page).toHaveURL(/tab=clearance/);
  await page.reload();
  await expect(page.getByTestId('wp-clearance')).toBeVisible();
  await expect(page.getByTestId('wp-clearance')).toContainText('cleared');
  await page.getByTestId('wp-tab-details').click();
  await expect(page).not.toHaveURL(/tab=/);
  // the coordinator withdraws the registration waiting for the supervisor: the reason first
  const sub = await open(browser, info, g.c, 'SUBCO', g.u.sub, `/labour/workers/worker?id=${g.workers.waiting}`);
  const sErrors = watch(sub.page);
  const writes = sent(sub.page, /\/api\/v1\/hr\/workers/);
  await sub.page.getByTestId('wp-withdraw').click();
  await expect(sub.page.locator('#wp-f-reason')).toBeFocused();
  await sub.page.getByTestId('wp-reason').fill('no');
  await sub.page.getByTestId('wp-reason-go').click();
  await expect(sub.page.getByTestId('wp-reason-error')).toContainText('at least 5 characters');
  expect(writes).toEqual([]);
  await sub.page.getByTestId('wp-reason').fill('He went back to his village');
  await sub.page.getByTestId('wp-reason-go').dblclick();
  await expect(sub.page.getByTestId('wp-note-top')).toHaveText('The registration was withdrawn.');
  expect(writes.filter((x) => x.includes('/withdraw')).length).toBe(1);
  // the draft is deleted only once the coordinator confirms
  await sub.page.goto(`/labour/workers/worker?id=${g.workers.draft}`);
  writes.length = 0;
  const no = dialogs(sub.page, false);
  await sub.page.getByTestId('wp-delete').click();
  expect(no.seen[0]).toMatch(/^Delete the draft .+\? It cannot be undone\.$/);
  no.off();
  expect(writes).toEqual([]);
  const yes = dialogs(sub.page, true);
  await sub.page.getByTestId('wp-delete').click();
  await expect(sub.page).toHaveURL(/\/labour\/workers$/);
  yes.off();
  expect((await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/workers/${g.workers.draft}`, undefined, false)).status()).toBe(404);
  // "sent" is said once and leaves the address
  await sub.page.goto(`/labour/workers/worker?id=${g.workers.ramesh}&sent=1`);
  await expect(sub.page.getByTestId('wp-note-top')).toHaveText('Sent for approval.');
  await expect(sub.page).not.toHaveURL(/sent=1/);
  // the auditor reads the worker without any action
  const aud = await open(browser, info, g.c, 'AUD', g.u.aud, `/labour/workers/worker?id=${g.workers.ramesh}`);
  await expect(aud.page.getByTestId('worker')).toContainText('Ramesh Yadav');
  await expect(aud.page.getByTestId('wp-actions').getByRole('button')).toHaveCount(0);
  await expect(aud.page.getByTestId('wp-actions').getByRole('link')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', g.u.emp, `/labour/workers/worker?id=${g.workers.ramesh}`, 'hr.worker.view');
  expect([...errors, ...sErrors]).toEqual([]);
});

test('FR-64 P224 contractors: the contractors and their strength the server\'s, the count needing attention, the day in the address kept on reload and Back from a contractor, a reader, denied', async ({ browser, request }, info) => {
  const g = await labSeed(request, `P224${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/labour/contractors');
  const errors = watch(page);
  await viaMenu(page, '/labour/contractors');
  const list = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/labour/contractors?date=${dayIST(0)}`);
  await expect(page.getByTestId('lc-row')).toHaveCount(list.length);
  const attention = list.filter((c) => ['EXPIRING', 'EXPIRED', 'NO_LICENCE', 'OVER'].includes(c.state)).length;
  expect(attention).toBe(1);
  await expect(page.getByTestId('lc-asof')).toContainText(`Contractors: ${list.length} · need attention: ${attention} · `);
  await expect(page.getByTestId('lc-asof')).toHaveText(READ);
  await expect(page.locator('[data-testid="lc-row"][data-state="EXPIRING"]')).toContainText('Ganga Manpower');
  const shiv = list.find((c) => c.id === g.k1);
  await expect(page.locator('[data-testid="lc-row"][data-state="VALID"]')).toContainText(`${shiv.maxWorkers}${shiv.registered}`);
  await everySize(page, page.getByTestId('contractors'), 'p224-after', { selector: TARGETS });
  const day = dayIST(-1);
  await page.getByTestId('lc-date').fill(day);
  await expect(page).toHaveURL(new RegExp(`date=${day}`));
  await page.reload();
  await expect(page.getByTestId('lc-date')).toHaveValue(day);
  await page.getByRole('link', { name: 'Shiv Labour Supply' }).click();
  await expect(page.getByTestId('contractor')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('lc-date')).toHaveValue(day);
  await page.goto('/labour/contractors?date=not-a-day');
  await expect(page.getByTestId('lc-date')).toHaveValue(dayIST(0));
  const aud = await open(browser, info, g.c, 'AUD', g.u.aud, '/labour/contractors');
  await expect(aud.page.getByTestId('lc-row')).toHaveCount(list.length);
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/labour/contractors', 'hr.worker.view');
  expect(errors).toEqual([]);
});

test('FR-65 P225 contractor compliance: the record the server\'s, a summary before saving with the values kept and nothing sent, saved once, a change made meanwhile refused, a reader who cannot change it, denied', async ({ browser, request }, info) => {
  const g = await labSeed(request, `P225${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, `/labour/contractors/contractor?id=${g.k1}`);
  const errors = watch(page);
  const d = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/labour/contractors/${g.k1}`);
  await expect(page.getByTestId('cp-licence')).toHaveValue(d.compliance.clraLicenceNo);
  await expect(page.getByTestId('cp-max')).toHaveValue(String(d.compliance.maxWorkers));
  await expect(page.getByTestId('cp-asof')).toHaveText(READ);
  await expect(page.getByTestId('contractor')).toContainText('Licence in force');
  await everySize(page, page.getByTestId('contractor'), 'p225-after', { selector: TARGETS });
  const writes = sent(page, /\/api\/v1\/hr\/labour\/contractors/);
  await page.getByTestId('cp-licence').fill('');
  await page.getByTestId('cp-max').fill('2.5');
  await page.getByTestId('cp-save').click();
  const summary = page.getByTestId('cp-summary');
  await expect(summary).toContainText('Give the licence number with its validity');
  await expect(summary).toContainText('Give a whole number from 0');
  expect(writes).toEqual([]);
  await summary.getByRole('link', { name: /Most workers/i }).click();
  await expect(page.locator('#cp-f-max')).toBeFocused();
  await expect(page.getByTestId('cp-max')).toHaveValue('2.5');
  // somebody else saves meanwhile: the page's save is refused and what was typed stays
  await api(request, g.c, 'HRMGR', g.u.hr2, 'put', `/hr/labour/contractors/${g.k1}/compliance`, { clraLicenceNo: 'CLRA/2026/77', licenceValidUntil: d.compliance.licenceValidUntil, maxWorkers: 30, version: d.compliance.rowVersion });
  await page.getByTestId('cp-licence').fill('CLRA/2026/78');
  await page.getByTestId('cp-max').fill('40');
  await page.getByTestId('cp-save').click();
  await expect(page.getByTestId('cp-error')).toContainText(/changed|someone|meanwhile|version/i);
  await expect(page.getByTestId('cp-licence')).toHaveValue('CLRA/2026/78');
  expect((await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/labour/contractors/${g.k1}`)).compliance.maxWorkers).toBe(30);
  await page.reload();
  await expect(page.getByTestId('cp-max')).toHaveValue('30');
  writes.length = 0;
  await page.getByTestId('cp-max').fill('35');
  await page.getByTestId('cp-save').dblclick();
  await expect(page.getByTestId('cp-note')).toHaveText('The compliance was saved.');
  expect(writes.length).toBe(1);
  expect((await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/labour/contractors/${g.k1}`)).compliance.maxWorkers).toBe(35);
  // a site engineer reads the compliance and is told why it cannot be changed
  const se = await open(browser, info, g.c, 'SE', g.u.se, `/labour/contractors/contractor?id=${g.k1}`);
  await expect(se.page.getByTestId('cp-readonly')).toBeVisible();
  await expect(se.page.getByTestId('cp-licence')).toBeDisabled();
  await expect(se.page.getByTestId('cp-save')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', g.u.emp, `/labour/contractors/contractor?id=${g.k1}`, 'hr.worker.view');
  expect(errors).toEqual([]);
});

test('FR-66 P226 wage rates: the rates the server\'s, the open form in the address, a summary before sending with nothing sent, the minimum wage refusal with the values kept, what to pay, a reader without New rate, denied', async ({ browser, request }, info) => {
  const g = await labSeed(request, `P226${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/labour/wages');
  const errors = watch(page);
  await viaMenu(page, '/labour/wages');
  const all = (await meta(request, g.c, 'HRMGR', g.u.hr, '/hr/labour/wage-rates?page=1&pageSize=25')).total;
  expect(all).toBe(1);
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await everySize(page, page.getByTestId('wages'), 'p226-after', { selector: TARGETS });
  await page.getByTestId('wr-new').click();
  await expect(page).toHaveURL(/new=1/);
  await page.reload();
  await expect(page.getByTestId('wr-form')).toBeVisible();
  const writes = sent(page, /\/api\/v1\/hr\/labour\/wage-rates/);
  await page.getByTestId('wr-kind').selectOption('CONTRACT');
  await page.getByTestId('wr-send').click();
  const summary = page.getByTestId('wr-summary');
  await expect(summary).toContainText('Choose the contractor of the contract rate');
  await expect(summary).toContainText('Give the state');
  await expect(summary).toContainText('Give a rate above 0');
  expect(writes).toEqual([]);
  await page.locator('#wr-contractor').click(); await page.getByRole('option', { name: /Shiv Labour Supply/ }).click();
  await page.getByTestId('wr-state').fill('Bihar'); await page.getByTestId('wr-skill').selectOption('SKILLED'); await page.getByTestId('wr-rate').fill('300');
  await page.getByTestId('wr-save').dblclick();
  await expect(summary).toContainText('below the minimum wage of Bihar');
  expect(writes.length).toBe(1);
  await expect(page.getByTestId('wr-rate')).toHaveValue('300');
  await expect(page.getByTestId('wr-state')).toHaveValue('Bihar');
  await page.getByTestId('wr-rate').fill('450');
  await page.getByTestId('wr-save').click();
  await expect(page.getByTestId('wr-note')).toContainText('was saved as a draft');
  await expect(page).not.toHaveURL(/new=1/);
  await expect(page.getByTestId('list-count')).toHaveText(` (${all + 1})`);
  // what to pay: the minimum wage approved for Bihar
  await page.locator('#wp-contractor').click(); await page.getByRole('option', { name: /Shiv Labour Supply/ }).click();
  await page.getByTestId('wp-state').fill('Bihar');
  const ap = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/labour/wage-rates/applicable?contractorId=${g.k1}&stateCode=Bihar&skillCategory=SKILLED&payBasis=DAILY`);
  await expect(page.getByTestId('wr-applicable')).toContainText(String(ap.rate.rate));
  // a site engineer sees the rates without New rate, and the form stays closed for him even from the address
  const se = await open(browser, info, g.c, 'SE', g.u.se, '/labour/wages?new=1');
  await expect(se.page.getByTestId('list-count')).toBeVisible();
  await expect(se.page.getByTestId('wr-new')).toHaveCount(0);
  await expect(se.page.getByTestId('wr-form')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/labour/wages', 'hr.worker.view');
  expect(errors).toEqual([]);
});

test('FR-67 P227 labour cards: the approved workers the server\'s, the contractor and the workers picked in the address, a reissue asked first, the cards made once, denied without the print right', async ({ browser, request }, info) => {
  const g = await labSeed(request, `P227${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/labour/cards');
  const errors = watch(page);
  await viaMenu(page, '/labour/cards');
  const approved = (await meta(request, g.c, 'HRMGR', g.u.hr, '/hr/workers?pageSize=100&filter[status]=APPROVED&filter[workerStatus]=ACTIVE')).total;
  expect(approved).toBe(3);
  await expect(page.getByTestId('pc-row')).toHaveCount(approved);
  await expect(page.getByTestId('pc-asof')).toContainText(`Approved workers: ${approved} · picked: 0 · `);
  await expect(page.getByTestId('pc-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('cards'), 'p227-after', { selector: TARGETS });
  await page.locator('#pc-contractor').click(); await page.getByRole('option', { name: /Shiv Labour Supply/ }).click();
  await expect(page).toHaveURL(new RegExp(`contractor=${g.k1}`));
  const shiv = (await meta(request, g.c, 'HRMGR', g.u.hr, `/hr/workers?pageSize=100&filter[status]=APPROVED&filter[workerStatus]=ACTIVE&filter[contractorId]=${g.k1}`)).total;
  await expect(page.getByTestId('pc-row')).toHaveCount(shiv);
  await page.getByTestId('pc-pick').first().check();
  await expect(page).toHaveURL(/ids=\d+/);
  await page.reload();
  await expect(page.getByTestId('pc-row')).toHaveCount(shiv);
  await expect(page.getByTestId('pc-pick').first()).toBeChecked();
  const writes = sent(page, /\/api\/v1\/hr\/workers\/cards/);
  await page.getByTestId('pc-make').dblclick();
  await expect(page.getByTestId('pc-card')).toHaveCount(1);
  await expect(page.getByTestId('pc-card').locator('svg')).toBeVisible();
  expect(writes.length).toBe(1);
  // a reissue makes the old card stop working: it is asked first
  writes.length = 0;
  await page.getByTestId('pc-reissue').check();
  const no = dialogs(page, false);
  await page.getByTestId('pc-make').click();
  expect(no.seen[0]).toMatch(/^Reissue 1 card\(s\)\? The cards printed before stop working/);
  no.off();
  expect(writes).toEqual([]);
  const yes = dialogs(page, true);
  await page.getByTestId('pc-make').click();
  await expect(page.getByTestId('pc-card')).toContainText('card 2');
  yes.off();
  expect(writes.length).toBe(1);
  await denied(browser, info, g.c, 'SE', g.u.se, '/labour/cards', 'hr.worker.print');
  expect(errors).toEqual([]);
});

test('FR-68 P228 my HR: my day, month, balances and what waits the server\'s, the read time with Refresh, each count opening its list, the manager\'s door, denied without self-service', async ({ browser, request }, info) => {
  const g = await labSeed(request, `P228${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/my-hr');
  const errors = watch(page);
  await viaMenu(page, '/my-hr');
  const h = await api(request, g.c, 'EMP', g.u.emp, 'get', '/hr/ess/home');
  await expect(page.getByTestId('mh-who')).toContainText('Asha Kulkarni');
  await expect(page.getByTestId('mh-asof')).toContainText(READ);
  for (const k of ['present', 'absent', 'late', 'leave', 'missing']) await expect(page.getByTestId(`mh-month-${k}`)).toHaveText(String(h.month[k]));
  for (const b of h.balances) await expect(page.locator(`[data-testid="mh-balances"] dd[data-code="${b.code}"]`)).toHaveText(String(b.remaining));
  expect([h.pending.leave, h.pending.regularisations, h.pending.overtime, h.pending.profile]).toEqual([1, 1, 1, 1]);
  await expect(page.getByTestId('mh-pending')).toContainText(`Leave in approval: ${h.pending.leave}`);
  await expect(page.getByTestId('mh-pending')).toContainText(`Changes of your details: ${h.pending.profile}`);
  await expect(page.getByTestId('mh-today')).toContainText('At work');
  await expect(page.getByTestId('mh-actions').getByRole('link', { name: 'My team' })).toHaveCount(0);
  await everySize(page, page.getByTestId('my-hr'), 'p228-after', { selector: TARGETS });
  // Refresh reads the page again
  const reads = [];
  page.on('request', (r) => { if (r.url().includes('/api/v1/hr/ess/home')) reads.push(r.url()); });
  await page.getByTestId('mh-refresh').click();
  await expect.poll(() => reads.length).toBe(1);
  await page.getByTestId('mh-pending').getByRole('link', { name: /Leave in approval/ }).click();
  await expect(page).toHaveURL(/\/leave\/my/);
  // the supervisor, to whom Asha and Bhanu report, has the door to his team
  const ws = await open(browser, info, g.c, 'WSUP', g.u.ws, '/my-hr');
  await expect(ws.page.getByTestId('mh-actions').getByRole('link', { name: 'My team' })).toBeVisible();
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-guard`, '/my-hr', 'hr.ess.view');
  expect(errors).toEqual([]);
});

test('FR-69 P229 my attendance: the days and totals of the month the server\'s, the month in the address kept on reload and Back, a month to come refused, today\'s punch in India time, denied', async ({ browser, request }, info) => {
  const g = await labSeed(request, `P229${run}`);
  // Register rows are computed asynchronously after the seeded punch.
  // Compare the browser and API only after both can read the same day.
  await expect.poll(async () => {
    const data = await api(request, g.c, 'EMP', g.u.emp, 'get', '/hr/ess/attendance');
    return data.days.some(day => day.date === data.today.date);
  }).toBe(true);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/my-hr/attendance');
  const errors = watch(page);
  await viaMenu(page, '/my-hr/attendance');
  const now = await api(request, g.c, 'EMP', g.u.emp, 'get', '/hr/ess/attendance');
  await expect(page.getByTestId('ma-month')).toHaveValue(dayIST(0).slice(0, 7));
  await expect(page.getByTestId('ma-asof')).toContainText(`Days: ${now.days.length} · `);
  await expect(page.getByTestId('ma-asof')).toHaveText(READ);
  const inAt = now.today.punches.find((p) => p.type === 'IN');
  const ist = new Date(Date.parse(inAt.at) + 19_800_000).toISOString().slice(11, 16);
  await expect(page.getByTestId('ma-today')).toContainText(`In ${ist} (accepted)`);
  await everySize(page, page.getByTestId('my-attendance'), 'p229-after', { selector: TARGETS });
  await page.getByTestId('ma-month').fill(g.month);
  await expect(page).toHaveURL(new RegExp(`month=${g.month}`));
  const last = await api(request, g.c, 'EMP', g.u.emp, 'get', `/hr/ess/attendance?month=${g.month}`);
  expect(last.days.length).toBeGreaterThan(0);
  await expect(page.getByTestId('ma-row')).toHaveCount(last.days.length);
  await expect(page.getByTestId('ma-paid')).toHaveText(String(last.totals.paidDays));
  await expect(page.getByTestId('ma-lop')).toHaveText(String(last.totals.lopDays));
  await expect(page.getByTestId('ma-late')).toHaveText(String(last.totals.lateMarks));
  await expect(page.locator(`[data-testid="ma-row"][data-status="MISSING_PUNCH"]`)).toHaveCount(last.days.filter((x) => x.status === 'MISSING_PUNCH').length);
  await page.reload();
  await expect(page.getByTestId('ma-month')).toHaveValue(g.month);
  await expect(page.getByTestId('ma-row')).toHaveCount(last.days.length);
  await page.getByRole('link', { name: 'Correct a punch' }).click();
  await expect(page).toHaveURL(/\/att\/regularisation/);
  await page.goBack();
  await expect(page.getByTestId('ma-month')).toHaveValue(g.month);
  await page.goto(`/my-hr/attendance?month=${Number(dayIST(0).slice(0, 4)) + 1}-01`);
  await expect(page.getByTestId('ma-month')).toHaveValue(dayIST(0).slice(0, 7));
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-guard`, '/my-hr/attendance', 'hr.ess.view');
  expect(errors).toEqual([]);
});

test('FR-70 P230 profile change: my requests the server\'s, a summary before sending with nothing sent, the server\'s refusal with the values kept, sent once, denied', async ({ browser, request }, info) => {
  const g = await labSeed(request, `P230${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/my-hr/profile');
  const errors = watch(page);
  await viaMenu(page, '/my-hr/profile');
  const mine = await api(request, g.c, 'EMP', g.u.emp, 'get', '/hr/ess/profile-changes');
  expect(mine.length).toBe(1);
  await expect(page.getByTestId('pc-item')).toHaveCount(mine.length);
  await expect(page.getByTestId('pc-item').first()).toContainText('Contact details');
  await expect(page.getByTestId('pc-item').first()).toContainText('waiting for approval');
  await expect(page.getByTestId('pc-asof')).toContainText(`Requests: ${mine.length} · `);
  await expect(page.getByTestId('pc-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('profile-change'), 'p230-after', { selector: TARGETS });
  const writes = sent(page, /\/api\/v1\/hr\/employees\/me\/changes/);
  await page.getByTestId('pc-send').click();
  const summary = page.getByTestId('pc-summary');
  await expect(summary).toContainText('Type a new mobile number or e-mail');
  await expect(summary).toContainText('Say why (at least 5 characters)');
  expect(writes).toEqual([]);
  await page.getByTestId('pc-mobile').fill('12345');
  await page.getByTestId('pc-email').fill('asha@');
  await page.getByTestId('pc-send').click();
  await expect(summary).toContainText('A mobile number is 10 digits');
  await expect(summary).toContainText('Give an e-mail such as');
  await summary.getByRole('link', { name: /E-mail/ }).click();
  await expect(page.locator('#pc-f-email')).toBeFocused();
  expect(writes).toEqual([]);
  // a second change while one waits: the server refuses it and what was typed stays
  await page.getByTestId('pc-mobile').fill('9812345671');
  await page.getByTestId('pc-email').fill('');
  await page.getByTestId('pc-reason').fill('A second new phone');
  await page.getByTestId('pc-send').click();
  await expect(page.getByTestId('pc-error')).toContainText(/already waiting/);
  expect(writes.length).toBe(1);
  await expect(page.getByTestId('pc-mobile')).toHaveValue('9812345671');
  await expect(page.getByTestId('pc-reason')).toHaveValue('A second new phone');
  // Bhanu asks for his first change: sent once even when pressed twice
  const b = await open(browser, info, g.c, 'EMP', g.u.emp2, '/my-hr/profile');
  const bErrors = watch(b.page);
  const bWrites = sent(b.page, /\/api\/v1\/hr\/employees\/me\/changes/);
  await expect(b.page.getByTestId('pc-none')).toBeVisible();
  await b.page.getByTestId('pc-email').fill('bhanu.rao@example.com');
  await b.page.getByTestId('pc-reason').fill('My new e-mail address');
  await b.page.getByTestId('pc-send').dblclick();
  await expect(b.page.getByTestId('pc-note')).toHaveText('Your request was sent for approval.');
  expect(bWrites.length).toBe(1);
  await expect(b.page.getByTestId('pc-item')).toHaveCount(1);
  await expect(b.page.getByTestId('pc-email')).toHaveValue('');
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-guard`, '/my-hr/profile', 'hr.ess.view');
  expect([...errors, ...bErrors]).toEqual([]);
});
