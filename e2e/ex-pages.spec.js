import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, everySize, open, watch } from './cls-page-helpers.js';
import { exitSeed } from './hr-seed.js';

// Development-header mode (port 3100; ff.hr.p0712 and ff.hr.p0713 are on in test). The CLS checks of P251 Claim Approvals, P252 Expense Analysis, P253 Expense Policies, P254 Resignation,
// P255 Separations, P256 Separation, P257 My Clearance Items, P258 Grievances, P259 Raise Grievance and P260 Grievance: each figure and count the server's own, the state of each page in the
// address (kept on reload), every form's problems said before anything is sent with the values kept, a decision, a release or an anonymous send asked first, reasons asked on the page, India time,
// the hidden pages reached from their parent and not the menu, the role that may not open the page, and three sizes. Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const dayIST = (n = 0) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i; // India time, as the page says it
const WHEN = /\d{2}-[A-Z][a-z]{2}-\d{4} \d{2}:\d{2}/; // a history line in India time
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not(.sr-only), textarea:visible';
const inr = (n) => `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const viaMenu = async (page, path) => {
  await menu(page);
  await expect(page.locator(`nav a[href="${path}"]`).first()).toBeAttached();
};
const notInMenu = async (page, path) => {
  await menu(page);
  await expect(page.locator(`nav a[href="${path}"]`)).toHaveCount(0);
};
/** The writes a page sends to an address, to prove a refused form sent nothing. */
const sent = (page, re, methods = ['POST', 'PUT', 'PATCH', 'DELETE']) => {
  const out = [];
  page.on('request', (r) => { if (methods.includes(r.method()) && re.test(r.url()) && !/\/preview$/.test(r.url())) out.push(`${r.method()} ${r.url()}`); });
  return out;
};
/** Answers the next browser confirm with `accept` and keeps what it asked. */
const answer = (page, accept) => new Promise((resolve) => page.once('dialog', async (d) => { const m = d.message(); if (accept) await d.accept(); else await d.dismiss(); resolve(m); }));
const denied = async (browser, info, c, roles, user, path, permission) => {
  const x = await open(browser, info, c, roles, user, path);
  await expect(x.page.locator('main')).toContainText(permission);
};
const meta = async (request, c, roles, user, path) => (await (await api(request, c, roles, user, 'get', path, undefined, false)).json()).meta;
const listRows = (page, root) => page.locator(`[data-testid="${root}"] tbody tr[data-testid^="row-"]`);

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(240_000); });

test('FR-91 P251 claim approvals: the counts the server\'s, the kind in the address, an approval asked first, a return\'s reason and a payment reference on the page, denied', async ({ browser, request }, info) => {
  const g = await exitSeed(request, `P251${run}`);
  const { page } = await open(browser, info, g.c, 'WSUP', g.u.ws, '/expenses/approvals');
  const errors = watch(page);
  await viaMenu(page, '/expenses/approvals');
  const d = await api(request, g.c, 'WSUP', g.u.ws, 'get', '/hr/expenses/approvals');
  const of = (k) => d.items.filter((x) => x.kind === k).length;
  await expect(page.getByTestId('ca-kind-all')).toHaveText(`All (${d.items.length})`);
  for (const [k, label] of [['claim', 'Claim'], ['advance', 'Advance'], ['travel', 'Travel']]) await expect(page.getByTestId(`ca-kind-${k}`)).toHaveText(`${label} (${of(k)})`);
  await expect(page.getByTestId('ca-row')).toHaveCount(d.items.length);
  await expect(page.getByTestId('ca-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('approvals'), 'p251-after', { selector: TARGETS });
  // the kind: in the address and kept on reload
  await page.getByTestId('ca-kind-advance').click();
  await expect(page).toHaveURL(/kind=advance/);
  await expect(page.getByTestId('ca-row')).toHaveCount(of('advance'));
  await page.reload();
  await expect(page.getByTestId('ca-kind-advance')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('ca-row')).toHaveCount(of('advance'));
  await page.getByTestId('ca-kind-all').click();
  await expect(page).not.toHaveURL(/kind=/);
  // a return: its reason asked on the page, a short one said and nothing sent
  const writes = sent(page, /\/api\/v1\/hr\/expenses\/approvals\/bulk/);
  await page.getByTestId('ca-pick-all').check();
  await expect(page.getByTestId('ca-picked')).toHaveText(`${d.items.length} of ${d.items.length} picked`);
  await page.getByTestId('ca-return').click();
  await expect(page.getByTestId('ca-reason')).toBeFocused();
  await page.getByTestId('ca-reason').fill('Vag');
  await page.getByTestId('ca-reason-go').click();
  await expect(page.getByTestId('ca-reason-error')).toHaveText('Write the reason first (at least 5 characters).');
  await expect(page.getByTestId('ca-reason')).toHaveValue('Vag');
  expect(writes).toEqual([]);
  await page.getByTestId('ca-reason-close').click();
  // an approval: asked first with the records named, nothing sent when not
  await page.getByTestId('ca-pick-all').uncheck();
  const claim = page.getByTestId('ca-row').filter({ hasText: 'CLM-' });
  const claimNo = await claim.getAttribute('data-doc');
  await claim.getByTestId('ca-pick').check();
  let asked = answer(page, false);
  await page.getByTestId('ca-approve').click();
  expect(await asked).toBe(`Approve 1 records: ${claimNo}?`);
  expect(writes).toEqual([]);
  asked = answer(page, true);
  await page.getByTestId('ca-approve').click();
  await asked;
  await expect(page.getByTestId('ca-note')).toHaveText('1 decided.');
  expect(writes.length).toBe(1);
  await expect(page.getByTestId('ca-row')).toHaveCount(d.items.length - 1);
  // accounts: Bhanu's claim passed (asked first) and its payment reference asked on the page
  const acc = await open(browser, info, g.c, 'ACCMGR', g.u.acc, '/expenses/approvals');
  const accErrors = watch(acc.page);
  const row = acc.page.getByTestId('ca-pass-row').filter({ hasText: g.bhanuClaimNo });
  await expect(row).toBeVisible();
  asked = answer(acc.page, true);
  await row.getByTestId('ca-pass').click();
  expect(await asked).toContain(g.bhanuClaimNo);
  await expect(acc.page.getByTestId('ca-note')).toHaveText('The claim was passed for payment.');
  await acc.page.getByTestId('ca-pay-row').filter({ hasText: g.bhanuClaimNo }).getByTestId('ca-paid').click();
  await acc.page.getByTestId('ca-pay').fill('N');
  await acc.page.getByTestId('ca-pay-go').click();
  await expect(acc.page.getByTestId('ca-pay-error')).toBeVisible();
  await acc.page.getByTestId('ca-pay').fill('NEFT-7781');
  await acc.page.getByTestId('ca-pay-go').click();
  await expect(acc.page.getByTestId('ca-note')).toHaveText('The payment was recorded.');
  expect((await api(request, g.c, 'ACCMGR', g.u.acc, 'get', `/hr/claims/${g.bhanuClaim}`)).status).toBe('PAID');
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/expenses/approvals', 'hr.claim.approve');
  expect(errors).toEqual([]);
  expect(accErrors).toEqual([]);
});

test('FR-92 P252 expense analysis: the figures the server\'s for the year to date, a wrong period said without reading, the period in the address kept on reload, the links by permission, denied', async ({ browser, request }, info) => {
  const g = await exitSeed(request, `P252${run}`);
  const { page } = await open(browser, info, g.c, 'ACCMGR', g.u.acc, '/expenses/analysis');
  const errors = watch(page);
  await viaMenu(page, '/expenses/analysis');
  const today = dayIST(0);
  const fy = Number(today.slice(5, 7)) >= 4 ? `${today.slice(0, 4)}-04-01` : `${Number(today.slice(0, 4)) - 1}-04-01`;
  const a = await api(request, g.c, 'ACCMGR', g.u.acc, 'get', `/hr/expenses/analysis?from=${fy}&to=${today}`);
  expect(a.lines).toBeGreaterThan(0);
  await expect(page.getByTestId('an-from')).toHaveValue(fy);
  await expect(page.getByTestId('an-to')).toHaveValue(today);
  await expect(page.getByTestId('an-total')).toHaveText(inr(a.total));
  await expect(page.getByTestId('an-lines')).toHaveText(String(a.lines));
  await expect(page.getByTestId('an-scope')).toHaveText(`${fy} to ${today} · All projects`);
  await expect(page.getByTestId('an-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('analysis'), 'p252-after', { selector: TARGETS });
  // an end before the start: said, the address and the figures stay as they were
  await page.getByTestId('an-to').fill(dayIST(-400));
  const summary = page.getByTestId('an-summary');
  await expect(summary).toContainText('To: The end date cannot be before the start date.');
  await expect(page).not.toHaveURL(/to=/);
  await expect(page.getByTestId('an-total')).toHaveText(inr(a.total));
  await summary.getByRole('link', { name: /To/ }).click();
  await expect(page.getByTestId('an-to')).toBeFocused();
  // a period that is right: read, in the address and kept on reload
  const from = dayIST(-20);
  await page.getByTestId('an-to').fill(today);
  await page.getByTestId('an-from').fill(from);
  await expect(page).toHaveURL(new RegExp(`from=${from}`));
  const b = await api(request, g.c, 'ACCMGR', g.u.acc, 'get', `/hr/expenses/analysis?from=${from}&to=${today}`);
  await expect(page.getByTestId('an-total')).toHaveText(inr(b.total));
  await page.reload();
  await expect(page.getByTestId('an-from')).toHaveValue(from);
  await expect(page.getByTestId('an-scope')).toHaveText(`${from} to ${today} · All projects`);
  await expect(page.getByTestId('an-links').getByRole('link', { name: 'Expense Policies' })).toBeVisible();
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/expenses/analysis', 'hr.expense.report');
  expect(errors).toEqual([]);
});

test('FR-93 P253 expense policies: the rows the server\'s, a summary before saving with the values kept, the policy edited in the address, an activation asked first, denied', async ({ browser, request }, info) => {
  const g = await exitSeed(request, `P253${run}`);
  const { page } = await open(browser, info, g.c, 'ACCMGR', g.u.acc, '/expenses/policies');
  const errors = watch(page);
  await viaMenu(page, '/expenses/policies');
  const list = await api(request, g.c, 'ACCMGR', g.u.acc, 'get', '/hr/expenses/policies');
  await expect(page.getByTestId('po-row')).toHaveCount(list.length);
  await expect(page.locator(`[data-testid="po-row"][data-id="${g.policies.lodging}"]`)).toHaveAttribute('data-status', 'ACTIVE');
  await expect(page.getByTestId('po-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('policies'), 'p253-after', { selector: TARGETS });
  // a wrong grade and no figure: the summary, nothing sent, the values kept
  const writes = sent(page, /\/api\/v1\/hr\/expenses\/policies/);
  await page.getByTestId('po-grade').fill('G 3!');
  await page.getByTestId('po-save').click();
  const summary = page.getByTestId('po-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Grade: Enter a grade of up to 20 capital letters and digits, or * for every grade.');
  await expect(summary).toContainText('Limit for a line (₹): Enter at least one limit, per diem, mileage rate or receipt threshold.');
  expect(writes).toEqual([]);
  await expect(page.getByTestId('po-grade')).toHaveValue('G 3!');
  await page.getByTestId('po-grade').fill('G4');
  await page.getByTestId('po-limit').fill('2500');
  await page.getByTestId('po-save').click();
  await expect(page.getByTestId('po-note')).toHaveText('Saved. Somebody else activates it.');
  expect(writes.length).toBe(1);
  await expect(page.getByTestId('po-row')).toHaveCount(list.length + 1);
  // the policy edited: in the address, opened again on reload, closed
  await page.locator(`[data-testid="po-row"][data-id="${g.policies.lodging}"]`).getByTestId('po-edit').click();
  await expect(page).toHaveURL(new RegExp(`edit=${g.policies.lodging}`));
  await page.reload();
  await expect(page.getByTestId('po-form')).toHaveAttribute('aria-label', /^Edit: G3/);
  await expect(page.getByTestId('po-limit')).toHaveValue('3000');
  await page.getByTestId('po-close').click();
  await expect(page).not.toHaveURL(/edit=/);
  // the CFO activates the per diem: asked first, nothing changed when not
  const cfo = await open(browser, info, g.c, 'CFO', g.u.cfo, '/expenses/policies');
  const draft = cfo.page.locator(`[data-testid="po-row"][data-id="${g.policies.perDiem}"]`);
  let asked = answer(cfo.page, false);
  await draft.getByTestId('po-activate').click();
  expect(await asked).toMatch(/^Activate the policy G3 · .+\? Claims from its start date are checked against it\.$/);
  await expect(draft).toHaveAttribute('data-status', 'DRAFT');
  asked = answer(cfo.page, true);
  await draft.getByTestId('po-activate').click();
  await asked;
  await expect(cfo.page.getByTestId('po-note')).toHaveText('The policy is active.');
  await expect(draft).toHaveAttribute('data-status', 'ACTIVE');
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/expenses/policies', 'hr.expense.configure');
  expect(errors).toEqual([]);
});

test('FR-94 P254 resignation: a summary before sending with the values kept, sending asked first and done once, a withdrawal\'s reason on the page, India time, denied', async ({ browser, request }, info) => {
  const g = await exitSeed(request, `P254${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/exit/resign');
  const errors = watch(page);
  await viaMenu(page, '/exit/resign');
  await expect(page.getByTestId('resignation')).toHaveAttribute('data-status', 'NONE');
  await expect(page.getByTestId('rs-policy')).toContainText('Asha Kulkarni');
  await expect(page.getByTestId('rs-asof')).toHaveText(READ);
  await expect(page.getByTestId('rs-preview')).toContainText('Last working day');
  await everySize(page, page.getByTestId('resignation'), 'p254-after', { selector: TARGETS });
  // a short reason and a day after today: the summary, nothing sent, the values kept
  const writes = sent(page, /\/api\/v1\/hr\/separations/);
  await page.getByTestId('rs-reason').fill('Go');
  await page.getByTestId('rs-submitted').fill(dayIST(3));
  await page.getByTestId('rs-send').click();
  const summary = page.getByTestId('rs-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Reason: Give the reason in at least 5 characters.');
  await expect(summary).toContainText('Submitted on: The date you resign on cannot be after today.');
  expect(writes).toEqual([]);
  await expect(page.getByTestId('rs-reason')).toHaveValue('Go');
  await page.getByTestId('rs-reason').fill('Admitted to a master’s programme');
  await page.getByTestId('rs-submitted').fill(dayIST(0));
  await expect(page.getByTestId('rs-preview')).toContainText('Last working day');
  let asked = answer(page, false);
  await page.getByTestId('rs-send').click();
  expect(await asked).toMatch(/^Send your resignation with the last working day \d{4}-\d{2}-\d{2}\? Your manager and HR will be asked to approve it\.$/);
  expect(writes).toEqual([]);
  asked = answer(page, true);
  await page.getByTestId('rs-send').click();
  await asked;
  await expect(page.getByTestId('resignation')).toHaveAttribute('data-status', 'SUBMITTED');
  expect(writes.length).toBe(1);
  // the withdrawal: its reason asked on the page
  await page.getByTestId('rs-withdraw').click();
  await expect(page.getByTestId('rs-reason')).toBeFocused();
  await page.getByTestId('rs-reason').fill('Vag');
  await page.getByTestId('rs-reason-go').click();
  await expect(page.getByTestId('rs-reason-error')).toHaveText('Give a reason (at least 5 characters).');
  expect(writes.length).toBe(1);
  await page.getByTestId('rs-reason').fill('The programme was postponed');
  await page.getByTestId('rs-reason-go').click();
  await expect(page.getByTestId('rs-note')).toHaveText('Resignation withdrawn.');
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/exit/resign', 'hr.separation.create');
  expect(errors).toEqual([]);
});

test('FR-95 P255 separations: the count the server\'s, the search and the open form in the address, a summary before sending, closing a typed form asked first, the analysis, denied', async ({ browser, request }, info) => {
  const g = await exitSeed(request, `P255${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/exit/separations');
  const errors = watch(page);
  await viaMenu(page, '/exit/separations');
  const rows = listRows(page, 'separations');
  const all = (await meta(request, g.c, 'HRMGR', g.u.hr, '/hr/separations?page=1&pageSize=25')).total;
  expect(all).toBeGreaterThan(0);
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows).toHaveCount(all);
  const an = await api(request, g.c, 'HRMGR', g.u.hr, 'get', '/hr/separations/analytics?');
  await expect(page.getByTestId('sl-leavers')).toHaveText(String(an.leavers));
  await expect(page.getByTestId('sl-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('separations'), 'p255-after', { selector: TARGETS });
  // the search: in the address, kept on reload; a separation opens and Back returns to the same rows
  const search = page.getByRole('searchbox', { name: /Search Separations/ });
  await search.fill('Bhanu');
  await expect(page).toHaveURL(/q=Bhanu/);
  await page.reload();
  await expect(search).toHaveValue('Bhanu');
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/exit/separation\\?id=${g.sep}`));
  await expect(page.getByTestId('separation')).toContainText('Bhanu Rao');
  await page.goBack();
  await expect(page).toHaveURL(/q=Bhanu/);
  await expect(rows).toHaveCount(1);
  // the termination form: in the address, kept on reload; nothing chosen said before sending
  const writes = sent(page, /\/api\/v1\/hr\/separations/);
  await page.getByRole('button', { name: 'Initiate termination' }).first().click();
  await expect(page).toHaveURL(/new=1/);
  await page.reload();
  await expect(page.getByTestId('sl-terminate')).toBeVisible();
  await page.getByTestId('sl-reason').fill('Poor');
  await page.getByTestId('sl-send').click();
  const summary = page.getByTestId('sl-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Employee: Choose the employee.');
  await expect(summary).toContainText('Reason: Give the reason in at least 5 characters.');
  expect(writes).toEqual([]);
  await expect(page.getByTestId('sl-reason')).toHaveValue('Poor');
  // closing with something typed: asked first
  let asked = answer(page, false);
  await page.getByTestId('sl-close').click();
  expect(await asked).toBe('Close the termination form? What you typed will be lost.');
  await expect(page.getByTestId('sl-terminate')).toBeVisible();
  asked = answer(page, true);
  await page.getByTestId('sl-close').click();
  await asked;
  await expect(page.getByTestId('sl-terminate')).toHaveCount(0);
  await expect(page).not.toHaveURL(/new=/);
  await expect(page.getByTestId('sl-links').getByRole('link', { name: 'Grievances' })).toBeVisible();
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/exit/separations', 'hr.separation.view_all');
  expect(errors).toEqual([]);
});

test('FR-96 P256 separation: direct link only, the clearances and the full-and-final the server\'s, a waiver\'s reason on the page, the history in India time and words, denied', async ({ browser, request }, info) => {
  const g = await exitSeed(request, `P256${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, `/exit/separation?id=${g.sep}`);
  const errors = watch(page);
  await notInMenu(page, '/exit/separation');
  const s = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/separations/${g.sep}`);
  expect(s.status).toBe('APPROVED');
  await expect(page.getByTestId('separation')).toHaveAttribute('data-status', 'APPROVED');
  await expect(page.getByTestId('sp-clr-row')).toHaveCount(s.clearances.length);
  await expect(page.getByTestId('sp-clr-said')).toHaveText(`0 of ${s.clearances.length} departments done`);
  await expect(page.getByTestId('fnf-claims')).toContainText('600.00');
  await expect(page.getByTestId('fnf-release')).toBeDisabled();
  await expect(page.getByTestId('sp-asof')).toHaveText(READ);
  const history = page.getByTestId('sp-history');
  await expect(history).toContainText(WHEN);
  await expect(history).toContainText('Approval step started');
  await expect(history).not.toContainText('STEP_STARTED');
  await everySize(page, page.getByTestId('separation'), 'p256-after', { selector: TARGETS });
  // a waiver: its reason asked on the page, a short one said and nothing sent
  const writes = sent(page, /\/api\/v1\/hr\/clearances\//);
  await page.getByTestId('sp-waive').first().click();
  await expect(page.getByTestId('sp-reason')).toBeFocused();
  await page.getByTestId('sp-reason').fill('Vag');
  await page.getByTestId('sp-reason-go').click();
  await expect(page.getByTestId('sp-reason-error')).toHaveText('Give a reason (at least 5 characters).');
  expect(writes).toEqual([]);
  await page.getByTestId('sp-reason').fill('Handled by the IT head offline');
  await page.getByTestId('sp-reason-go').click();
  await expect(page.getByTestId('sp-note')).toHaveText('Clearance waived.');
  expect(writes.length).toBe(1);
  await expect(page.getByTestId('sp-clr-said')).toHaveText(`1 of ${s.clearances.length} departments done`);
  // the exit interview: no rating said before saving
  if (await page.getByTestId('sp-iv-save').count()) {
    const iv = sent(page, /\/interview$/);
    await page.getByTestId('sp-iv-save').click();
    await expect(page.getByTestId('sp-iv-summary')).toContainText('Choose a rating from 1 to 5.');
    expect(iv).toEqual([]);
  }
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, `/exit/separation?id=${g.sep}`, 'hr.separation.view');
  expect(errors).toEqual([]);
});

test('FR-97 P257 my clearance items: the counts the server\'s, a figure shows its clearances in the address, a wrong amount said before saving with the values kept, saved once, denied', async ({ browser, request }, info) => {
  const g = await exitSeed(request, `P257${run}`);
  const { page } = await open(browser, info, g.c, 'ITADM', g.u.it, '/exit/clearances');
  const errors = watch(page);
  await viaMenu(page, '/exit/clearances');
  const list = await api(request, g.c, 'ITADM', g.u.it, 'get', '/hr/clearances');
  const late = list.filter((x) => x.tone === 'RED').length;
  expect(late).toBeGreaterThan(0);
  await expect(page.getByTestId('cw-n-all')).toHaveText(String(list.length));
  await expect(page.getByTestId('cw-n-RED')).toHaveText(String(late));
  await expect(page.getByTestId('cw-item')).toHaveCount(list.length);
  await expect(page.getByTestId('cw-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('clearances'), 'p257-after', { selector: TARGETS });
  // the late ones: shown, said, in the address and kept on reload
  await page.getByTestId('cw-tile-RED').click();
  await expect(page).toHaveURL(/tone=RED/);
  await expect(page.getByTestId('cw-shown')).toHaveText(`Showing ${late} of ${list.length} clearances: Late.`);
  await page.reload();
  await expect(page.getByTestId('cw-tile-RED')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('cw-item')).toHaveCount(late);
  await page.getByTestId('cw-tile-all').click();
  await expect(page).not.toHaveURL(/tone=/);
  // an amount to recover below 0: the summary, nothing sent, the value kept; changed but not saved said
  const item = page.getByTestId('cw-item').filter({ hasText: 'Bhanu Rao' });
  const writes = sent(page, /\/api\/v1\/hr\/clearances\//);
  await item.getByTestId('cw-recovery').first().fill('-5');
  await expect(item.getByTestId('cw-unsaved')).toHaveText('Changed here but not saved yet.');
  await item.getByTestId('cw-save').click();
  const summary = item.getByTestId('cw-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Enter an amount in rupees, 0 or more.');
  expect(writes).toEqual([]);
  await expect(item.getByTestId('cw-recovery').first()).toHaveValue('-5');
  await item.getByTestId('cw-recovery').first().fill('0');
  await item.getByTestId('cw-all').click();
  await item.getByTestId('cw-save').click();
  await expect(page.getByTestId('cw-note')).toHaveText('Clearance saved.');
  expect(writes.length).toBe(1);
  await expect(item.getByTestId('cw-unsaved')).toHaveCount(0);
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/exit/clearances', 'hr.clearance.view');
  expect(errors).toEqual([]);
});

test('FR-98 P258 grievances: the count the server\'s, the search in the address and never the code, a wrong code said before asking, accepting asked first, a reopening\'s reason on the page, denied', async ({ browser, request }, info) => {
  const g = await exitSeed(request, `P258${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/grievances');
  const errors = watch(page);
  await viaMenu(page, '/grievances');
  const rows = listRows(page, 'grievances');
  const all = (await meta(request, g.c, 'HRMGR', g.u.hr, '/hr/grievances?page=1&pageSize=25')).total;
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows).toHaveCount(all);
  await everySize(page, page.getByTestId('grievances'), 'p258-after', { selector: TARGETS });
  const search = page.getByRole('searchbox', { name: /Search Grievances/ });
  await search.fill('Overtime');
  await expect(page).toHaveURL(/q=Overtime/);
  await page.reload();
  await expect(search).toHaveValue('Overtime');
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/grievances/grievance\\?id=${g.grv}`));
  await page.goBack();
  await expect(page).toHaveURL(/q=Overtime/);
  // an anonymous grievance, noted and resolved by HR
  const anon = await api(request, g.c, 'EMP', g.u.emp, 'post', '/hr/grievances', { category: 'SAFETY', subject: `Loose scaffold ${run}`, description: 'The scaffold at block B shakes when two people stand on it.', anonymous: true, complainantType: 'EMPLOYEE', submit: true });
  const found = await api(request, g.c, 'HRMGR', g.u.hr, 'get', `/hr/grievances?q=${encodeURIComponent(`Loose scaffold ${run}`)}`);
  const id = (Array.isArray(found) ? found : found.rows)[0].id;
  await api(request, g.c, 'HRMGR', g.u.hr, 'post', `/hr/grievances/${id}/note`, { text: 'Scaffolder sent to block B', shared: true });
  await api(request, g.c, 'HRMGR', g.u.hr, 'post', `/hr/grievances/${id}/resolve`, { resolution: 'The scaffold was re-tied and tagged.' });
  // the person follows it by its code: a wrong code said and nothing asked, the code never in the address
  const e = await open(browser, info, g.c, 'EMP', g.u.emp, '/grievances');
  const eErrors = watch(e.page);
  const tracks = [];
  e.page.on('request', (r) => { if (/\/grievances\/track/.test(r.url())) tracks.push(r.url()); });
  await e.page.getByTestId('gl-code').fill('ABC');
  await e.page.getByTestId('gl-track-go').click();
  await expect(e.page.getByTestId('gl-summary')).toContainText('A tracking code is 12 letters and digits');
  expect(tracks).toEqual([]);
  await expect(e.page.getByTestId('gl-code')).toHaveValue('ABC');
  await e.page.getByTestId('gl-code').fill(anon.trackingCode.toLowerCase());
  await e.page.getByTestId('gl-track-go').click();
  await expect(e.page.getByTestId('gl-tracked')).toContainText('Scaffolder sent to block B');
  await expect(e.page.getByTestId('gl-notes')).toContainText(WHEN);
  await expect(e.page.getByTestId('gl-resolution')).toHaveText('The scaffold was re-tied and tagged.');
  expect(e.page.url()).not.toContain(anon.trackingCode);
  expect(e.page.url().toLowerCase()).not.toContain(anon.trackingCode.toLowerCase());
  // accepting: asked first; reopening: its reason asked on the page
  const asked = answer(e.page, false);
  await e.page.getByTestId('gl-accept').click();
  expect(await asked).toMatch(/^Accept the resolution of GRV-\d+\? The grievance is closed\.$/);
  await e.page.getByTestId('gl-reopen').click();
  await e.page.getByTestId('gl-reason').fill('Vag');
  await e.page.getByTestId('gl-reason-go').click();
  await expect(e.page.getByTestId('gl-reason-error')).toHaveText('Give a reason (at least 5 characters).');
  await e.page.getByTestId('gl-reason').fill('It still shakes at the top lift');
  await e.page.getByTestId('gl-reason-go').click();
  await expect(e.page.getByTestId('gl-note')).toHaveText('Grievance reopened.');
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/grievances', 'hr.grievance.view');
  expect(errors).toEqual([]);
  expect(eErrors).toEqual([]);
});

test('FR-99 P259 raise grievance: a summary before sending with the values kept, an anonymous send asked first and done once, the code shown once, a draft opens its page, denied', async ({ browser, request }, info) => {
  const g = await exitSeed(request, `P259${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/grievances/new');
  const errors = watch(page);
  await viaMenu(page, '/grievances/new');
  await everySize(page, page.getByTestId('raise-grievance'), 'p259-after', { selector: TARGETS });
  // too short: the summary, nothing sent, the values kept
  const writes = sent(page, /\/api\/v1\/hr\/grievances/);
  await page.getByTestId('rg-subject').fill('Wa');
  await page.getByTestId('rg-description').fill('Bad water');
  await page.getByTestId('rg-send').click();
  const summary = page.getByTestId('rg-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Subject: Give a subject of at least 3 characters.');
  await expect(summary).toContainText('What happened: Say what happened (at least 10 characters).');
  expect(writes).toEqual([]);
  await expect(page.getByTestId('rg-subject')).toHaveValue('Wa');
  await summary.getByRole('link', { name: /Subject/ }).click();
  await expect(page.getByTestId('rg-subject')).toBeFocused();
  // anonymous: asked first, nothing sent when not; then once, and the code shown
  await page.getByTestId('rg-category').selectOption('ACCOMMODATION');
  await page.getByTestId('rg-subject').fill('Drinking water at the labour camp');
  await page.getByTestId('rg-description').fill('The water filter at the camp has not worked for a week.');
  await page.getByTestId('rg-anonymous').check();
  await expect(page.getByTestId('rg-anon-hint')).toBeVisible();
  await expect(page.getByTestId('rg-save')).toHaveCount(0);
  let asked = answer(page, false);
  await page.getByTestId('rg-send').click();
  expect(await asked).toContain('Send this grievance anonymously?');
  expect(writes).toEqual([]);
  asked = answer(page, true);
  await page.getByTestId('rg-send').click();
  await asked;
  await expect(page.getByTestId('rg-code')).toHaveText(/^[0-9A-F]{12}$/);
  expect(writes.length).toBe(1);
  await expect(page.getByTestId('rg-copy')).toBeVisible();
  // a draft that is not anonymous opens its page
  await page.goto('/grievances/new');
  await page.getByTestId('rg-subject').fill('Helmet sizes in the store');
  await page.getByTestId('rg-description').fill('The store has no small helmets for the new batch.');
  await page.getByTestId('rg-save').click();
  await expect(page).toHaveURL(/\/grievances\/grievance\?id=\d+/);
  await expect(page.getByTestId('grievance')).toHaveAttribute('data-status', 'DRAFT');
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/grievances/new', 'hr.grievance.create');
  expect(errors).toEqual([]);
});

test('FR-100 P260 grievance: direct link only, a short note or officer said before sending with the text kept, each action\'s text on the page, accepting and sending asked first, India time, denied', async ({ browser, request }, info) => {
  const g = await exitSeed(request, `P260${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, `/grievances/grievance?id=${g.grv}`);
  const errors = watch(page);
  await notInMenu(page, '/grievances/grievance');
  await expect(page.getByTestId('grievance')).toHaveAttribute('data-status', 'SUBMITTED');
  await expect(page.getByTestId('gv-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('grievance'), 'p260-after', { selector: TARGETS });
  // a short note: the summary, nothing sent, the text kept
  const writes = sent(page, /\/api\/v1\/hr\/grievances\//);
  await page.getByTestId('gv-text').fill('ok');
  await page.getByTestId('gv-note-add').click();
  const summary = page.getByTestId('gv-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Note: Write a note of at least 3 characters.');
  expect(writes).toEqual([]);
  await expect(page.getByTestId('gv-text')).toHaveValue('ok');
  await page.getByTestId('gv-text').fill('Payroll asked for the overtime sheet');
  await page.getByTestId('gv-note-add').click();
  await expect(page.getByTestId('gv-note')).toHaveText('Note added.');
  await expect(page.getByTestId('gv-notes')).toContainText(WHEN);
  await expect(page.getByTestId('gv-text')).toHaveValue('');
  // a short officer: said, nothing sent
  if (await page.getByTestId('gv-officer').count()) {
    const before = writes.length;
    await page.getByTestId('gv-officer').fill('x');
    await page.getByTestId('gv-assign-go').click();
    await expect(summary).toContainText('Officer (user name): Enter the officer\'s user name (at least 2 characters).');
    expect(writes.length).toBe(before);
  }
  // resolving: the resolution asked on the page
  await page.getByTestId('gv-resolve').click();
  await expect(page.getByTestId('gv-reason')).toBeFocused();
  await page.getByTestId('gv-reason').fill('Paid');
  await page.getByTestId('gv-reason-go').click();
  await expect(page.getByTestId('gv-reason-error')).toHaveText('Give a reason (at least 5 characters).');
  await page.getByTestId('gv-reason').fill('The overtime is added to this month\'s payslip.');
  await page.getByTestId('gv-reason-go').click();
  await expect(page.getByTestId('grievance')).toHaveAttribute('data-status', 'RESOLVED');
  await expect(page.getByTestId('gv-resolution')).toHaveText('The overtime is added to this month\'s payslip.');
  // the complainant: accepting asked first
  const e = await open(browser, info, g.c, 'EMP', g.u.emp, `/grievances/grievance?id=${g.grv}`);
  const eErrors = watch(e.page);
  let asked = answer(e.page, false);
  await e.page.getByTestId('gv-accept').click();
  expect(await asked).toBe(`Accept the resolution of ${g.grvNo}? The grievance is closed.`);
  await expect(e.page.getByTestId('grievance')).toHaveAttribute('data-status', 'RESOLVED');
  asked = answer(e.page, true);
  await e.page.getByTestId('gv-accept').click();
  await asked;
  await expect(e.page.getByTestId('grievance')).toHaveAttribute('data-status', 'CLOSED');
  // a draft: sending asked first
  await e.page.goto(`/grievances/grievance?id=${g.grvDraft}`);
  await expect(e.page.getByTestId('grievance')).toHaveAttribute('data-status', 'DRAFT');
  asked = answer(e.page, true);
  await e.page.getByTestId('gv-submit').click();
  expect(await asked).toMatch(/^Send GRV-\d+\? HR is told and the date to resolve by starts\.$/);
  await expect(e.page.getByTestId('grievance')).toHaveAttribute('data-status', 'SUBMITTED');
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, `/grievances/grievance?id=${g.grv}`, 'hr.grievance.view');
  expect(errors).toEqual([]);
  expect(eErrors).toEqual([]);
});
