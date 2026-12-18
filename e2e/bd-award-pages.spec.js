import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, company, everySize, open, people, watch } from './cls-page-helpers.js';
import { awdSeed } from './bd-seed.js';

// Development-header mode (port 3100; ff.bd.p0803 and ff.est.p0901 are on in test). The CLS checks of P281 EMD & Fee Register, P282 EMD / Fee, P283 Bid Submission, P284 Bid Opening Results, P285 Competitor Analysis,
// P286 Award / Loss, P287 Awards & Losses, P288 Estimates, P289 Estimate and P290 New Estimate: each figure and count the server's own, the state of each page in the address (kept on reload and Back), every form's
// problems said before anything is sent with the values kept, sending asked first, reasons asked on the page, India time, the hidden pages reached from their parent and not the menu, the role that reads only, the role
// that may not open the page, and three sizes. Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const dayIST = (n = 0) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
const WHEN = /\d{2}-[A-Z][a-z]{2}-\d{4} \d{2}:\d{2}/;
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
const meta = async (request, c, roles, user, path) => (await (await api(request, c, roles, user, 'get', path, undefined, false)).json()).meta;
const listRows = (page, root) => page.locator(`[data-testid="${root}"] tbody tr[data-testid^="row-"]`);

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(240_000); });

const digits = (s) => String(s).replace(/[^\d.]/g, '');
const money = (n) => Number(n).toFixed(2);

test('FR-121 P281 EMD register: the count and the ageing the server\'s, the search in the address kept on reload and Back, read in India time, links by right, denied', async ({ browser, request }, info) => {
  const g = await awdSeed(request, `P281${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, '/bd/emd');
  const errors = watch(page);
  await viaMenu(page, '/bd/emd');
  const rows = listRows(page, 'emd-register');
  const all = (await meta(request, g.c, 'EST', g.u.est, '/bd/emd?page=1&pageSize=25')).total;
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows).toHaveCount(all);
  const age = await api(request, g.c, 'EST', g.u.est, 'get', '/bd/emd/ageing');
  await expect(page.getByTestId('emd-held')).toHaveAttribute('data-count', String(age.held.count));
  await expect(page.getByTestId('emd-due')).toHaveAttribute('data-count', String(age.due.count));
  await expect(page.getByTestId('emd-asof')).toContainText(READ);
  await everySize(page, page.getByTestId('emd-register'), 'p281-after', { selector: TARGETS });
  const search = page.getByRole('searchbox', { name: /Search EMD/ });
  await search.fill('Solapur');
  await expect(page).toHaveURL(/q=Solapur/);
  await page.reload();
  await expect(search).toHaveValue('Solapur');
  const some = (await meta(request, g.c, 'EST', g.u.est, '/bd/emd?page=1&pageSize=25&q=Solapur')).total;
  await expect(rows).toHaveCount(some);
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/bd\/emd\/record\?id=\d+/);
  await page.goBack();
  await expect(page).toHaveURL(/q=Solapur/);
  await expect(rows).toHaveCount(some);
  await expect(page.getByTestId('emd-links').getByRole('link', { name: 'Tender Register' })).toBeVisible();
  // accounts reads the register without the tender links
  const acc = await open(browser, info, g.c, 'ACCMGR', g.u.acc, '/bd/emd');
  await expect(listRows(acc.page, 'emd-register')).toHaveCount((await meta(request, g.c, 'ACCMGR', g.u.acc, '/bd/emd?page=1&pageSize=25')).total);
  await expect(acc.page.getByTestId('emd-links')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, '/bd/emd', 'bd.emd.view');
  expect(errors).toEqual([]);
});

test('FR-122 P282 EMD / fee: reached from the register, a request checked before sending with the values kept, sending asked first, the withdrawal\'s reason on the page, the instrument checked first, read only, denied', async ({ browser, request }, info) => {
  const g = await awdSeed(request, `P282${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, '/bd/emd');
  const errors = watch(page);
  await notInMenu(page, '/bd/emd/record');
  await page.goto(`/bd/emd/record?id=${g.emd.draft}`);
  await expect(page.getByTestId('emd')).toHaveAttribute('data-status', 'DRAFT');
  await expect(page.getByTestId('emd-asof')).toContainText(READ);
  const d = await api(request, g.c, 'EST', g.u.est, 'get', `/bd/emd/${g.emd.draft}`);
  expect(Number(digits(await page.getByTestId('emd-fig-amount').textContent()))).toBe(Number(d.amount));
  const writes = sent(page, /\/bd\/emd/);
  const no = answer(page, false);
  await page.getByTestId('emd-submit').click();
  expect(await no).toMatch(new RegExp(`^Send the EMD of .+ for ${d.tenderNo} to finance\\?`));
  expect(writes).toEqual([]);
  const yes = answer(page, true);
  await page.getByTestId('emd-submit').click();
  await yes;
  await expect(page.getByTestId('emd')).toHaveAttribute('data-status', 'SUBMITTED');
  expect(writes).toHaveLength(1);
  await page.getByTestId('emd-withdraw').click();
  await page.getByTestId('emd-reason').fill('No');
  await page.getByTestId('emd-reason-go').click();
  await expect(page.getByTestId('emd-reason-error')).toHaveText('Give a reason (at least 5 characters).');
  expect(writes).toHaveLength(1);
  await page.getByTestId('emd-reason').fill('The bank changed the guarantee format');
  await page.getByTestId('emd-reason-go').click();
  await expect(page.getByTestId('emd-note')).toHaveText('Withdrawn.');
  expect(writes).toHaveLength(2);
  // a new request: an exemption without its reason and a day after the submission said first
  await page.goto(`/bd/emd/record?tenderId=${g.tenders.open}&kind=EMD`);
  await expect(page.getByTestId('emd-new')).toBeVisible();
  await everySize(page, page.getByTestId('emd-new'), 'p282-after-new', { selector: TARGETS });
  await page.getByTestId('emd-mode').selectOption('EXEMPT');
  await page.getByTestId('emd-exemption').fill('MSE');
  await page.getByTestId('emd-needed').fill(dayIST(40));
  await page.getByTestId('emd-send').click();
  const summary = page.getByTestId('emd-error');
  await expect(summary).toContainText('Say why the tender is exempt (at least 5 characters)');
  await expect(summary).toContainText('Needed on or before the submission');
  await expect(page.getByTestId('emd-exemption')).toHaveValue('MSE');
  await summary.getByRole('link', { name: /Needed by/ }).click();
  await expect(page.getByTestId('emd-needed')).toBeFocused();
  expect(writes).toHaveLength(2);
  // accounts records the instrument of the approved fee: checked first
  const acc = await open(browser, info, g.c, 'ACCMGR', g.u.acc, `/bd/emd/record?id=${g.emd.openFee}`);
  const accWrites = sent(acc.page, /\/bd\/emd/);
  await expect(acc.page.getByTestId('emd')).toHaveAttribute('data-status', 'APPROVED');
  await acc.page.getByTestId('emd-instrument-no').fill('U1');
  await acc.page.getByTestId('emd-issued').fill(dayIST(2));
  await acc.page.getByTestId('emd-issue-save').click();
  await expect(acc.page.getByTestId('emd-error')).toContainText('Give the number of the instrument (at least 3 characters)');
  await expect(acc.page.getByTestId('emd-error')).toContainText('Give the date it was issued, today or earlier');
  expect(accWrites).toEqual([]);
  await acc.page.getByTestId('emd-instrument-no').fill('UTR99001122');
  await acc.page.getByTestId('emd-issued').fill(dayIST(0));
  await acc.page.getByTestId('emd-issue-save').click();
  await expect(acc.page.getByTestId('emd-instrument')).toContainText('UTR99001122');
  expect(accWrites).toHaveLength(1);
  // the held guarantee: business development reads it without actions; the three sizes
  const bd = await open(browser, info, g.c, 'BD', g.u.bd1, `/bd/emd/record?id=${g.emd.bg}`);
  await expect(bd.page.getByTestId('emd')).toHaveAttribute('data-status', 'APPROVED');
  await expect(bd.page.getByTestId('emd-actions').getByRole('button')).toHaveCount(0);
  await expect(bd.page.getByTestId('tl-approvals')).toContainText(WHEN);
  await everySize(bd.page, bd.page.getByTestId('emd'), 'p282-after', { selector: TARGETS });
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, `/bd/emd/record?id=${g.emd.bg}`, 'bd.emd.view');
  expect(errors).toEqual([]);
});

test('FR-123 P283 submission: the checklist the server\'s, the price checked before saving with the values kept, sending asked first and the server\'s refusal said, read only, denied', async ({ browser, request }, info) => {
  const g = await awdSeed(request, `P283${run}`);
  const E = (m, p, d) => api(request, g.c, 'EST', g.u.est, m, p, d);
  // the second tender made ready for a submission: its decision approved, its capacity and eligibility
  const sentDec = await E('post', `/bd/bid-decisions/${g.decisions.draft}/submit`, {});
  for (const [roles, user] of [['EST', g.u.est2], ['DIR', g.u.dir]]) await g.decide(roles, user, sentDec.workflowInstanceId ?? (await E('get', `/bd/bid-decisions/${g.decisions.draft}`)).workflowInstanceId);
  let tn = await E('get', `/bd/tenders/${g.tenders.open}`);
  await E('post', `/bd/tenders/${tn.id}/track`, { bcTurnover: 4_000_000_000, bcCommitments: 1_000_000_000, version: tn.rowVersion });
  tn = await E('get', `/bd/tenders/${tn.id}`);
  for (const e of tn.eligibility.rows.filter((r) => r.result !== 'PASS')) await E('patch', `/bd/eligibility/${e.id}`, e.auto ? { requirement: 100_000_000, our: 200_000_000, version: e.rowVersion } : { result: 'PASS', version: e.rowVersion });
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, `/bd/tender?id=${g.tenders.open}`);
  const errors = watch(page);
  await notInMenu(page, '/bd/submission');
  await page.goto(`/bd/submission?tenderId=${g.tenders.open}`);
  await expect(page.getByTestId('submission-new')).toBeVisible();
  const writes = sent(page, /\/bd\/submissions/);
  await page.getByTestId('sub-start').click();
  await expect(page.getByTestId('submission')).toHaveAttribute('data-status', 'DRAFT');
  await expect(page.getByTestId('sub-asof')).toContainText(READ);
  const s = await E('get', `/bd/tenders/${g.tenders.open}/submission`);
  await expect(page.getByTestId('sub-progress')).toHaveText(`${s.done}/${s.items.length}`);
  await page.getByTestId(`sub-item-${s.items[0].code}`).click();
  await expect(page.getByTestId('sub-progress')).toHaveText(`${s.done + 1}/${s.items.length}`);
  const before = writes.length;
  await page.getByTestId('sub-estimate').fill('400000000');
  await page.getByTestId('sub-bid-amount').fill('398000000');
  await page.getByTestId('sub-adjustment-reason').fill('Cheaper');
  await page.getByTestId('sub-save').click();
  const summary = page.getByTestId('sub-error');
  await expect(summary).toContainText('The bid differs from the estimate: say why (at least 10 characters)');
  await expect(page.getByTestId('sub-adjustment-reason')).toHaveValue('Cheaper');
  await summary.getByRole('link', { name: /Why the bid differs/ }).click();
  await expect(page.getByTestId('sub-adjustment-reason')).toBeFocused();
  expect(writes).toHaveLength(before);
  await page.getByTestId('sub-adjustment-reason').fill('Steel prices eased since the estimate');
  await page.getByTestId('sub-save').click();
  await expect(page.getByTestId('sub-note')).toBeVisible();
  await expect(page.getByTestId('sub-bid')).toContainText('39,80,00,000');
  expect(writes).toHaveLength(before + 1);
  // sending asks first; the server refuses while the EMD and the fee are not in place, and says so
  const no = answer(page, false);
  await page.getByTestId('sub-submit').click();
  expect(await no).toMatch(new RegExp(`^Send the bid of ${tn.docNo} for approval: .+, checklist 1 of ${s.items.length}\\?`));
  expect(writes).toHaveLength(before + 1);
  const yes = answer(page, true);
  await page.getByTestId('sub-submit').click();
  await yes;
  await expect(summary).toBeVisible();
  await expect(page.getByTestId('submission')).toHaveAttribute('data-status', 'DRAFT');
  expect(writes).toHaveLength(before + 2);
  // the recorded submission: business development reads it; the three sizes
  const bd = await open(browser, info, g.c, 'BD', g.u.bd1, `/bd/submission?tenderId=${g.tenders.bid}`);
  await expect(bd.page.getByTestId('submission')).toHaveAttribute('data-status', 'APPROVED');
  await expect(bd.page.getByTestId('sub-submitted')).toContainText('CPPP/ACK/55102');
  await expect(bd.page.getByTestId('sub-submit')).toHaveCount(0);
  await expect(bd.page.getByTestId('sub-estimate')).toBeDisabled();
  await everySize(bd.page, bd.page.getByTestId('submission'), 'p283-after', { selector: TARGETS });
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, `/bd/submission?tenderId=${g.tenders.bid}`, 'bd.submission.view');
  expect(errors).toEqual([]);
});

test('FR-124 P284 opening results: reached from the submission, the ranks the server\'s, the lines checked before saving with the values kept, a line removed by its name, read only, denied', async ({ browser, request }, info) => {
  const g = await awdSeed(request, `P284${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, `/bd/submission?tenderId=${g.tenders.bid}`);
  const errors = watch(page);
  await notInMenu(page, '/bd/bid-results');
  await page.getByTestId('sub-results').click();
  await expect(page).toHaveURL(new RegExp(`/bd/bid-results\\?tenderId=${g.tenders.bid}`));
  const r = await api(request, g.c, 'EST', g.u.est, 'get', `/bd/tenders/${g.tenders.bid}/results`);
  for (const [i, row] of r.rows.entries()) await expect(page.getByTestId(`res-rank-${i}`)).toHaveText(row.rank ? `L${row.rank}` : '—');
  await expect(page.getByTestId('res-our-rank')).toContainText(`L${r.ourRank}`);
  await expect(page.getByTestId('res-asof')).toContainText(READ);
  await everySize(page, page.getByTestId('bid-results'), 'p284-after', { selector: TARGETS });
  const writes = sent(page, /\/results/);
  await page.getByTestId('res-name-1').fill('Dilip Buildcon');
  await page.getByTestId('res-save').click();
  await expect(page.getByTestId('res-error')).toContainText('A bidder is listed twice');
  expect(writes).toEqual([]);
  await page.getByTestId('res-name-1').fill('Ashoka Buildcon');
  await page.getByTestId('res-quoted-2').fill('');
  await page.getByTestId('res-save').click();
  await expect(page.getByTestId('res-error')).toContainText('Give the price of Dilip Buildcon');
  await page.getByTestId('res-error').getByRole('link').first().click();
  await expect(page.getByTestId('res-quoted-2')).toBeFocused();
  expect(writes).toEqual([]);
  await expect(page.getByRole('button', { name: 'Remove Dilip Buildcon' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove Dilip Buildcon' }).click();
  await page.getByTestId('res-save').click();
  await expect(page.getByTestId('res-note')).toBeVisible();
  expect(writes).toHaveLength(1);
  expect((await api(request, g.c, 'EST', g.u.est, 'get', `/bd/tenders/${g.tenders.bid}/results`)).rows).toHaveLength(2);
  // business development reads the results
  const bd = await open(browser, info, g.c, 'BD', g.u.bd1, `/bd/bid-results?tenderId=${g.tenders.bid}`);
  await expect(bd.page.getByTestId('res-name-0')).toBeDisabled();
  await expect(bd.page.getByTestId('res-save')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, `/bd/bid-results?tenderId=${g.tenders.bid}`, 'bd.award.view');
  expect(errors).toEqual([]);
});

test('FR-125 P285 competitor analysis: the competitors the server\'s, the filter and the competitor opened in the address kept on reload, a wrong period said, no opening said as such, denied', async ({ browser, request }, info) => {
  const g = await awdSeed(request, `P285${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, '/bd/competitors');
  const errors = watch(page);
  await viaMenu(page, '/bd/competitors');
  const a = await api(request, g.c, 'EST', g.u.est, 'get', '/bd/competitor-reports');
  await expect(page.getByTestId('comp-row')).toHaveCount(a.competitors.length);
  await expect(page.getByTestId('comp-asof')).toContainText(READ);
  await everySize(page, page.getByTestId('competitors'), 'p285-after', { selector: TARGETS });
  await page.getByTestId('comp-region').selectOption('WEST');
  await expect(page).toHaveURL(/region=WEST/);
  const west = await api(request, g.c, 'EST', g.u.est, 'get', '/bd/competitor-reports?region=WEST');
  await page.reload();
  await expect(page.getByTestId('comp-region')).toHaveValue('WEST');
  await expect(page.getByTestId('comp-row')).toHaveCount(west.competitors.length);
  const ashoka = a.competitors.find((x) => x.name === 'Ashoka Buildcon');
  await page.getByTestId(`comp-open-${ashoka.id}`).click();
  await expect(page).toHaveURL(new RegExp(`comp=${ashoka.id}`));
  await page.reload();
  await expect(page.getByTestId('comp-detail')).toHaveAttribute('data-id', String(ashoka.id));
  await expect(page.getByTestId('comp-bid').getByRole('link')).toHaveCount(1);
  await page.getByTestId('comp-detail-close').click();
  await expect(page).not.toHaveURL(/comp=/);
  await page.getByTestId('comp-from').fill('2026-12-10');
  await page.getByTestId('comp-to').fill('2026-12-01');
  await expect(page.getByTestId('comp-period-error')).toHaveText('The period ends before it starts: change From or To.');
  await page.getByTestId('comp-clear').click();
  await expect(page).not.toHaveURL(/region=|from=|to=/);
  // a company with no opening yet
  const empty = await company(request, `P285E${run}`);
  people(empty, [[`p285e-${run}`, ['EST'], 'Esha Empty']]);
  const e = await open(browser, info, empty, 'EST', `p285e-${run}`, '/bd/competitors');
  await expect(e.page.getByTestId('comp-empty')).toContainText('No opening results yet');
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, '/bd/competitors', 'bd.competitor.view');
  expect(errors).toEqual([]);
});

test('FR-126 P286 award: reached from the list, the outcome checked before sending with the values kept, sending asked first, the withdrawal\'s reason on the page, a round checked first, read only, denied', async ({ browser, request }, info) => {
  const g = await awdSeed(request, `P286${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, '/bd/awards');
  const errors = watch(page);
  await notInMenu(page, '/bd/award');
  await listRows(page, 'awards').first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/bd/award\\?id=${g.award}`));
  await expect(page.getByTestId('award')).toHaveAttribute('data-status', 'DRAFT');
  await expect(page.getByTestId('aw-asof')).toContainText(READ);
  await everySize(page, page.getByTestId('award'), 'p286-after', { selector: TARGETS });
  const docNo = (await api(request, g.c, 'EST', g.u.est, 'get', `/bd/tenders/${g.tenders.bid}`)).docNo;
  const writes = sent(page, /\/bd\/(awards|tenders\/\d+\/negotiations)/);
  await page.getByTestId('aw-loa').fill('');
  await page.getByTestId('aw-loa-date').fill(dayIST(3));
  await page.getByTestId('aw-value').fill('0');
  await page.getByTestId('aw-save').click();
  const summary = page.getByTestId('aw-error');
  await expect(summary).toContainText('Give the number of the letter of acceptance');
  await expect(summary).toContainText('Give the date of the letter of acceptance, today or earlier');
  await expect(summary).toContainText('Give the contract value of the award, above 0');
  await expect(page.getByTestId('aw-value')).toHaveValue('0');
  await summary.getByRole('link', { name: /Contract value/ }).click();
  await expect(page.getByTestId('aw-value')).toBeFocused();
  expect(writes).toEqual([]);
  await page.getByTestId('aw-loa').fill('NHAI/LOA/119');
  await page.getByTestId('aw-loa-date').fill(dayIST(0));
  await page.getByTestId('aw-value').fill('492000000');
  const no = answer(page, false);
  await page.getByTestId('aw-send').click();
  expect(await no).toBe(`Send the award of ${docNo} for approval: letter NHAI/LOA/119, contract value ₹ 49,20,00,000? A colleague of the estimation team and then the director decide.`);
  expect(writes).toEqual([]);
  const yes = answer(page, true);
  await page.getByTestId('aw-send').click();
  await yes;
  await expect(page.getByTestId('award')).toHaveAttribute('data-status', 'SUBMITTED');
  expect(writes).toHaveLength(2);
  await page.getByTestId('aw-withdraw').click();
  await page.getByTestId('aw-reason').fill('No');
  await page.getByTestId('aw-reason-go').click();
  await expect(page.getByTestId('aw-reason-error')).toHaveText('Give a reason (at least 5 characters).');
  await page.getByTestId('aw-reason').fill('The client revised the contract value');
  await page.getByTestId('aw-reason-go').click();
  await expect(page.getByTestId('aw-note')).toHaveText('Withdrawn.');
  expect(writes).toHaveLength(3);
  // a negotiation round: what was discussed asked first
  await page.getByTestId('aw-neg-notes').fill('ok');
  await page.getByTestId('aw-neg-save').click();
  await expect(summary).toContainText('Write what was discussed (at least 5 characters)');
  expect(writes).toHaveLength(3);
  await page.getByTestId('aw-neg-notes').fill('The client agreed to the revised value');
  await page.getByTestId('aw-neg-save').click();
  await expect(page.getByTestId('aw-round')).toHaveCount(2);
  expect(writes).toHaveLength(4);
  // business development reads the award
  const bd = await open(browser, info, g.c, 'BD', g.u.bd1, `/bd/award?id=${g.award}`);
  await expect(bd.page.getByTestId('aw-loa')).toBeDisabled();
  await expect(bd.page.getByTestId('aw-send')).toHaveCount(0);
  await expect(bd.page.getByTestId('aw-actions').getByRole('button')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, `/bd/award?id=${g.award}`, 'bd.award.view');
  expect(errors).toEqual([]);
});

test('FR-127 P287 awards: the count the server\'s, the search in the address kept on reload and Back, the line about where an outcome is recorded by right, denied', async ({ browser, request }, info) => {
  const g = await awdSeed(request, `P287${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, '/bd/awards');
  const errors = watch(page);
  await viaMenu(page, '/bd/awards');
  const rows = listRows(page, 'awards');
  const all = (await meta(request, g.c, 'EST', g.u.est, '/bd/awards?page=1&pageSize=25')).total;
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows).toHaveCount(all);
  await expect(page.getByTestId('awards-hint')).toBeVisible();
  await everySize(page, page.getByTestId('awards'), 'p287-after', { selector: TARGETS });
  const search = page.getByRole('searchbox', { name: /Search Awards/ });
  await search.fill('Godavari');
  await expect(page).toHaveURL(/q=Godavari/);
  await page.reload();
  await expect(search).toHaveValue('Godavari');
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/bd/award\\?id=${g.award}`));
  await page.goBack();
  await expect(page).toHaveURL(/q=Godavari/);
  await expect(rows).toHaveCount(1);
  const bd = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/awards');
  await expect(listRows(bd.page, 'awards')).toHaveCount((await meta(request, g.c, 'BD', g.u.bd1, '/bd/awards?page=1&pageSize=25')).total);
  await expect(bd.page.getByTestId('awards-hint')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, '/bd/awards', 'bd.award.view');
  expect(errors).toEqual([]);
});

test('FR-128 P288 estimates: the count the server\'s, the search in the address kept on reload and Back, New estimate by right, read for the quantity surveyor, denied', async ({ browser, request }, info) => {
  const g = await awdSeed(request, `P288${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, '/est/estimates');
  const errors = watch(page);
  await viaMenu(page, '/est/estimates');
  const rows = listRows(page, 'estimates');
  const all = (await meta(request, g.c, 'EST', g.u.est, '/est/estimates?page=1&pageSize=25')).total;
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows).toHaveCount(all);
  await expect(page.getByRole('button', { name: 'New estimate' }).first()).toBeVisible();
  await everySize(page, page.getByTestId('estimates'), 'p288-after', { selector: TARGETS });
  const search = page.getByRole('searchbox', { name: /Search Estimates/ });
  await search.fill('Godavari');
  await expect(page).toHaveURL(/q=Godavari/);
  await page.reload();
  await expect(search).toHaveValue('Godavari');
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/est/estimate\\?id=${g.estimates.priced}`));
  await page.goBack();
  await expect(page).toHaveURL(/q=Godavari/);
  await expect(rows).toHaveCount(1);
  const qs = await open(browser, info, g.c, 'QS', g.u.qs, '/est/estimates');
  await expect(listRows(qs.page, 'estimates')).toHaveCount((await meta(request, g.c, 'QS', g.u.qs, '/est/estimates?page=1&pageSize=25')).total);
  await expect(qs.page.getByRole('button', { name: 'New estimate' })).toHaveCount(0);
  await expect(qs.page.getByTestId('estimates-links')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, '/est/estimates', 'est.estimate.view');
  expect(errors).toEqual([]);
});

test('FR-129 P289 estimate: reached from the list, the figures the server\'s, the tab in the address, the grid checked before saving with the values kept, sending asked first, the withdrawal\'s reason on the page, masked for the quantity surveyor, denied', async ({ browser, request }, info) => {
  const g = await awdSeed(request, `P289${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, '/est/estimates');
  const errors = watch(page);
  await notInMenu(page, '/est/estimate');
  await listRows(page, 'estimates').filter({ hasText: 'Godavari' }).getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/est/estimate\\?id=${g.estimates.priced}`));
  const e = await api(request, g.c, 'EST', g.u.est, 'get', `/est/estimates/${g.estimates.priced}`);
  await expect(page.getByTestId('estimate')).toHaveAttribute('data-status', 'DRAFT');
  expect(digits(await page.getByTestId('est-selling').textContent())).toBe(money(e.totals.selling));
  expect(digits(await page.getByTestId('est-cost').textContent())).toBe(money(e.totals.totalCost));
  await expect(page.getByTestId('est-asof')).toContainText(READ);
  await everySize(page, page.getByTestId('estimate'), 'p289-after', { selector: TARGETS });
  // the tab in the address
  await page.getByTestId('tab-sections').click();
  await expect(page).toHaveURL(/tab=sections/);
  await page.reload();
  await expect(page.getByTestId('est-sections')).toBeVisible();
  await page.getByTestId('tab-items').click();
  await expect(page).not.toHaveURL(/tab=/);
  // the grid: what is wrong said with the row, nothing sent, what was typed kept
  const writes = sent(page, /\/est\/estimates/);
  await page.getByTestId('it-desc-1').fill('');
  await page.getByTestId('it-no-2').fill('A.1');
  await page.getByTestId('it-qty-0').fill('-1');
  await page.getByTestId('it-save').click();
  const summary = page.getByTestId('est-error');
  await expect(summary).toContainText('Describe the item');
  await expect(summary).toContainText('This item number is used twice');
  await expect(summary).toContainText('Give a quantity of 0 or more');
  await expect(page.getByTestId('it-no-2')).toHaveValue('A.1');
  await summary.getByRole('link', { name: /Item A\.1, Quantity/ }).click();
  await expect(page.getByTestId('it-qty-0')).toBeFocused();
  expect(writes).toEqual([]);
  await page.getByTestId('it-desc-1').fill('RCC M35 in piers');
  await page.getByTestId('it-no-2').fill('B.2');
  await page.getByTestId('it-qty-0').fill('1200');
  await page.getByTestId('it-save').click();
  await expect(page.getByTestId('est-note')).toHaveText('Items saved and priced.');
  expect(writes).toHaveLength(1);
  // sending asks first; withdrawing asks its reason on the page
  const no = answer(page, false);
  await page.getByTestId('est-submit').click();
  expect(await no).toMatch(new RegExp(`^Send ${e.ref.replace('/', '\\/')} for approval: selling .+, 3 items\\?`));
  expect(writes).toHaveLength(1);
  const yes = answer(page, true);
  await page.getByTestId('est-submit').click();
  await yes;
  await expect(page.getByTestId('estimate')).toHaveAttribute('data-status', 'SUBMITTED');
  expect(writes).toHaveLength(2);
  await page.getByTestId('est-withdraw').click();
  await page.getByTestId('est-reason').fill('No');
  await page.getByTestId('est-reason-go').click();
  await expect(page.getByTestId('est-reason-error')).toHaveText('Say why (at least 5 characters)');
  await page.getByTestId('est-reason').fill('The client issued an addendum to the BOQ');
  await page.getByTestId('est-reason-go').click();
  await expect(page.getByTestId('est-note')).toHaveText('Withdrawn.');
  expect(writes).toHaveLength(3);
  await page.getByTestId('tab-approvals').click();
  await expect(page.getByTestId('est-history')).toContainText(WHEN);
  // the quantity surveyor sees no cost
  const qs = await open(browser, info, g.c, 'QS', g.u.qs, `/est/estimate?id=${g.estimates.priced}`);
  await expect(qs.page.getByTestId('est-masked')).toBeVisible();
  await expect(qs.page.getByTestId('est-cost')).toHaveCount(0);
  await expect(qs.page.getByTestId('est-actions').getByRole('button', { name: 'Send for approval' })).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, `/est/estimate?id=${g.estimates.priced}`, 'est.estimate.view');
  expect(errors).toEqual([]);
});

test('FR-130 P290 new estimate: reached from the list, the header checked before creating with the values kept, created once, no registered tender said as such, denied', async ({ browser, request }, info) => {
  const g = await awdSeed(request, `P290${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, '/est/estimates');
  const errors = watch(page);
  await notInMenu(page, '/est/estimate/new');
  // The form can render before its approved tenders arrive.
  const [tenders] = await Promise.all([
    page.waitForResponse(response => {
      const url = new URL(response.url());
      return response.request().method() === 'GET' && url.pathname === '/api/v1/bd/tenders' && url.searchParams.get('filter[status]') === 'APPROVED';
    }),
    page.getByRole('button', { name: 'New estimate' }).first().click(),
  ]);
  expect(tenders.status()).toBe(200);
  await expect(page).toHaveURL(/\/est\/estimate\/new$/);
  await expect(page.getByTestId('est-new-asof')).toContainText(READ);
  await everySize(page, page.getByTestId('estimate-new'), 'p290-after', { selector: TARGETS });
  const writes = sent(page, /\/est\/estimates/);
  await page.getByTestId('est-title').fill('Br');
  await page.getByTestId('est-basis').fill(dayIST(3));
  await page.getByTestId('est-region').fill('M1');
  await page.getByTestId('est-gstPct').fill('-1');
  await page.getByTestId('est-create').click();
  const summary = page.getByTestId('est-error');
  await expect(summary).toContainText('Choose the tender');
  await expect(summary).toContainText('Give a title of at least 3 characters, or leave it empty');
  await expect(summary).toContainText('Give the basis date of the rates, today or earlier');
  await expect(summary).toContainText('Give a state code of letters, such as MH');
  await expect(summary).toContainText('Give a percentage of 0 or more');
  await expect(page.getByTestId('est-region')).toHaveValue('M1');
  await summary.getByRole('link', { name: /Basis date/ }).click();
  await expect(page.getByTestId('est-basis')).toBeFocused();
  expect(writes).toEqual([]);
  await page.getByTestId('est-tender').selectOption(String(g.tenders.bid));
  await page.getByTestId('est-title').fill(`Godavari bridge, second estimate ${run}`);
  await page.getByTestId('est-basis').fill(dayIST(0));
  await page.getByTestId('est-region').fill('MH');
  await page.getByTestId('est-gstPct').fill('18');
  const [created] = await Promise.all([
    page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/est/estimates'),
    page.getByTestId('est-create').click(),
  ]);
  expect(created.status()).toBe(201);
  const id = (await created.json()).data.id;
  expect(id).toBeGreaterThan(0);
  await expect(page).toHaveURL(`/est/estimate?id=${id}`);
  await expect(page.getByTestId('estimate')).toHaveAttribute('data-status', 'DRAFT');
  expect(writes).toHaveLength(1);
  // a company with no registered tender
  const empty = await company(request, `P290E${run}`);
  people(empty, [[`p290e-${run}`, ['EST'], 'Esha Empty']]);
  const e = await open(browser, info, empty, 'EST', `p290e-${run}`, '/est/estimate/new');
  await expect(e.page.getByTestId('est-no-tenders')).toBeVisible();
  await denied(browser, info, g.c, 'QS', g.u.qs, '/est/estimate/new', 'est.estimate.create');
  expect(errors).toEqual([]);
});
