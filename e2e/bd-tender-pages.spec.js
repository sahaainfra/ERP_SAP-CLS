import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, company, everySize, open, people, watch } from './cls-page-helpers.js';
import { tdrSeed } from './bd-seed.js';

// Development-header mode (port 3100; ff.bd.p0801, ff.bd.p0802 and ff.bd.p0803 are on in test). The CLS checks of P271 Clients, P272 Client 360, P273 Tender Dashboard, P274 Tender Register,
// P275 Tender, P276 New Tender, P277 Bid / No-Bid, P278 Bid / No-Bid Evaluation, P279 Tender Calendar and P280 Credentials Library: each figure and count the server's own, the state of each page
// in the address (kept on reload and Back), every form's problems said before anything is sent with the values kept, a send, a ready, a stance change asked first, reasons asked on the page,
// India time, the hidden pages reached from their parent and not the menu, the role that reads only, the role that may not open the page, and three sizes. Each scenario checks desktop, tablet
// and phone itself.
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
const pick = async (page, id, text, name) => { await page.locator(`#${id}`).click(); await page.locator(`#${id}`).fill(text); await page.getByRole('option', { name }).first().click(); };

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(240_000); });

test('FR-111 P271 clients: the count the server\'s, the search in the address kept on reload and Back, the partner master link by right, denied', async ({ browser, request }, info) => {
  const g = await tdrSeed(request, `P271${run}`);
  const { page } = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/clients');
  const errors = watch(page);
  await viaMenu(page, '/bd/clients');
  const rows = listRows(page, 'clients');
  const all = (await meta(request, g.c, 'BD', g.u.bd1, '/bd/clients?page=1&pageSize=25')).total;
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows).toHaveCount(all);
  await everySize(page, page.getByTestId('clients'), 'p271-after', { selector: TARGETS });
  const search = page.getByRole('searchbox', { name: /Search Clients/ });
  await search.fill('Highways');
  await expect(page).toHaveURL(/q=Highways/);
  await page.reload();
  await expect(search).toHaveValue('Highways');
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/bd/client\\?id=${g.nhai}`));
  await page.goBack();
  await expect(page).toHaveURL(/q=Highways/);
  await expect(rows).toHaveCount(1);
  // the partner master at its registered page (before, the link went to /mdm/partners, which is not a page); without the right, named without a link
  await expect(page.getByTestId('clients-hint').getByRole('link')).toHaveAttribute('href', '/admin/partners');
  const com = await open(browser, info, g.c, 'COMMGR', g.u.com, '/bd/clients');
  const comPerms = (await api(request, g.c, 'COMMGR', g.u.com, 'get', '/core/session')).permissions ?? [];
  if (!comPerms.includes('mdm.record.view')) await expect(com.page.getByTestId('clients-hint').getByRole('link')).toHaveCount(0);
  await expect(page.getByTestId('clients-links').getByRole('link', { name: 'Tender Register' })).toBeVisible();
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, '/bd/clients', 'bd.client.view');
  expect(errors).toEqual([]);
});

test('FR-112 P272 client 360: reached from the list, the figures the server\'s, the tab in the address, a contact checked before sending, a stance change asked first, India time, denied', async ({ browser, request }, info) => {
  const g = await tdrSeed(request, `P272${run}`);
  const { page } = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/clients');
  const errors = watch(page);
  await notInMenu(page, '/bd/client');
  await listRows(page, 'clients').filter({ hasText: 'National Highways' }).getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/bd/client\\?id=${g.nhai}`));
  const c = await api(request, g.c, 'BD', g.u.bd1, 'get', `/bd/clients/${g.nhai}`);
  await expect(page.getByTestId('c360-open')).toHaveText(String(c.stats.open));
  await expect(page.getByTestId('c360-lost')).toHaveText(String(c.stats.lost));
  await expect(page.getByTestId('c360-opp')).toHaveCount(c.opportunities.length);
  await expect(page.getByTestId('c360-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('client360'), 'p272-after', { selector: TARGETS });
  // the tab: in the address, kept on reload
  await page.getByTestId('tab-contacts').click();
  await expect(page).toHaveURL(/tab=contacts/);
  await page.reload();
  await expect(page.getByTestId('tab-contacts')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('contact')).toHaveCount(2);
  // a new contact: what is wrong said, nothing sent, what was typed kept
  const writes = sent(page, /\/bd\/(clients|contacts)/);
  await page.getByTestId('ct-name').fill('R');
  await page.getByTestId('ct-mobile').fill('call me');
  await page.getByTestId('ct-email').fill('nobody@');
  await page.getByTestId('ct-level').fill('7');
  await page.getByTestId('ct-save').click();
  const summary = page.getByTestId('ct-error');
  await expect(summary).toContainText('Give the contact\'s name (at least 2 characters)');
  await expect(summary).toContainText('A phone number has 7 to 20 digits, spaces, + and - only');
  await expect(summary).toContainText('Write a valid e-mail address');
  await expect(summary).toContainText('Give the influence as a whole number from 1 to 5');
  await expect(page.getByTestId('ct-mobile')).toHaveValue('call me');
  await summary.getByRole('link', { name: /Influence/ }).click();
  await expect(page.getByTestId('ct-level')).toBeFocused();
  expect(writes).toEqual([]);
  // a stance change asks first: no sends nothing and the stance stays
  const eng = page.locator(`[data-testid="contact"][data-id="${g.contacts.eng}"]`);
  const no = answer(page, false);
  await eng.getByTestId('contact-stance').selectOption('BLOCKER');
  expect(await no).toBe('Change the stance of S. Kulkarni from Neutral to Blocker?');
  expect(writes).toEqual([]);
  await expect(eng).toHaveAttribute('data-stance', 'NEUTRAL');
  await expect(eng.getByTestId('contact-stance')).toHaveValue('NEUTRAL');
  const yes = answer(page, true);
  await eng.getByTestId('contact-stance').selectOption('BLOCKER');
  await yes;
  await expect(eng).toHaveAttribute('data-stance', 'BLOCKER');
  await expect(page.getByTestId('c360-note')).toHaveText('Contact updated.');
  expect(writes).toHaveLength(1);
  // removing asks first
  const keep = answer(page, false);
  await eng.getByTestId('contact-remove').click();
  expect(await keep).toBe('Remove S. Kulkarni from the influence map? Who reports to them is kept without a manager.');
  expect(writes).toHaveLength(1);
  // an interaction's date in the list; the estimation manager reads the figures
  const est = await open(browser, info, g.c, 'EST', g.u.est, `/bd/client?id=${g.nhai}`);
  await expect(est.page.getByTestId('c360-open')).toHaveText(String((await api(request, g.c, 'EST', g.u.est, 'get', `/bd/clients/${g.nhai}`)).stats.open));
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, `/bd/client?id=${g.nhai}`, 'bd.client.view');
  expect(errors).toEqual([]);
});

test('FR-113 P273 tender dashboard: the figures the server\'s, the drill-down to the register the same tenders, no tender said as such, India time, denied', async ({ browser, request }, info) => {
  const g = await tdrSeed(request, `P273${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, '/bd/tender-dashboard');
  const errors = watch(page);
  await viaMenu(page, '/bd/tender-dashboard');
  const d = await api(request, g.c, 'EST', g.u.est, 'get', '/bd/tender-reports/dashboard');
  await expect(page.getByTestId('tile-live')).toHaveText(String(d.tiles.live));
  await expect(page.getByTestId('tile-due')).toHaveText(String(d.tiles.dueThisWeek));
  await expect(page.getByTestId('tile-awaiting')).toHaveText(String(d.tiles.awaitingDecision));
  await expect(page.getByTestId('tile-ratio')).toContainText(d.tiles.bidRatio == null ? '—' : `${d.tiles.bidRatio}%`);
  for (const s of d.byStage) await expect(page.locator(`[data-testid="tdash-stages"] li[data-stage="${s.stage}"]`)).toHaveAttribute('data-count', String(s.count));
  await expect(page.getByTestId('tdash-upcoming').locator('li')).toHaveCount(d.upcoming.length);
  await expect(page.getByTestId('tdash-approvals').getByRole('link')).toHaveCount(d.myActions.approvals > 0 ? 1 : 0);
  await expect(page.getByTestId('tdash-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('tender-dashboard'), 'p273-after', { selector: TARGETS });
  // the live tenders: the register shows the same tenders, kept on reload
  await page.getByTestId('tile-live').click();
  await expect(page).toHaveURL(url => url.pathname === '/bd/tenders' && url.searchParams.get('filter[stage][in]') === 'OPEN,BID,READY');
  await expect(listRows(page, 'tenders')).toHaveCount(d.tiles.live);
  await page.reload();
  await expect(listRows(page, 'tenders')).toHaveCount(d.tiles.live);
  await page.goBack();
  // a stage's drill-down
  const bid = d.byStage.find((s) => s.stage === 'BID');
  await page.locator('[data-testid="tdash-stages"] li[data-stage="BID"] a').click();
  await expect(listRows(page, 'tenders')).toHaveCount(bid.count);
  // no tender at all: said, not a row of zeros; no ratio
  const empty = await company(request, `P273E${run}`);
  people(empty, [[`p273e-${run}`, ['EST'], 'Esha Empty']]);
  const e = await open(browser, info, empty, 'EST', `p273e-${run}`, '/bd/tender-dashboard');
  await expect(e.page.getByTestId('tender-dashboard')).toContainText('No tenders yet');
  await expect(e.page.getByTestId('tdash-stages')).toHaveCount(0);
  await expect(e.page.getByTestId('tile-ratio')).toContainText('—');
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, '/bd/tender-dashboard', 'bd.tender.view');
  expect(errors).toEqual([]);
});

test('FR-114 P274 tender register: the count the server\'s, the search and filter in the address kept on reload and Back, the new tender by right, denied', async ({ browser, request }, info) => {
  const g = await tdrSeed(request, `P274${run}`);
  const { page } = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/tenders');
  const errors = watch(page);
  await viaMenu(page, '/bd/tenders');
  const rows = listRows(page, 'tenders');
  const all = (await meta(request, g.c, 'BD', g.u.bd1, '/bd/tenders?page=1&pageSize=25')).total;
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows).toHaveCount(all);
  await everySize(page, page.getByTestId('tenders'), 'p274-after', { selector: TARGETS });
  const search = page.getByRole('searchbox', { name: /Search Tender Register/ });
  await search.fill('Solapur');
  await expect(page).toHaveURL(/q=Solapur/);
  await page.reload();
  await expect(search).toHaveValue('Solapur');
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/bd/tender\\?id=${g.tenders.open}`));
  await page.goBack();
  await expect(page).toHaveURL(/q=Solapur/);
  await expect(rows).toHaveCount(1);
  // a filter in the address (the dashboard's drill-down) applies on reload and equals the server's count
  const bidCount = (await meta(request, g.c, 'BD', g.u.bd1, '/bd/tenders?page=1&pageSize=25&filter[stage]=BID')).total;
  await page.goto('/bd/tenders?filter[stage]=BID');
  await expect(rows).toHaveCount(bidCount);
  await page.reload();
  await expect(rows).toHaveCount(bidCount);
  await expect(page.getByRole('button', { name: 'New tender' }).first()).toBeVisible();
  await expect(page.getByTestId('tenders-links').getByRole('link', { name: 'Import from Excel' })).toHaveCount(0);
  // the commercial manager reads all tenders: no new tender
  const com = await open(browser, info, g.c, 'COMMGR', g.u.com, '/bd/tenders');
  await expect(listRows(com.page, 'tenders')).toHaveCount((await meta(request, g.c, 'COMMGR', g.u.com, '/bd/tenders?page=1&pageSize=25')).total);
  await expect(com.page.getByRole('button', { name: 'New tender' })).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, '/bd/tenders', 'bd.tender.view');
  expect(errors).toEqual([]);
});

test('FR-115 P275 tender: reached from the register, a change checked before sending with the values kept, sending and marking ready asked first, a withdrawal\'s reason on the page, the tab in the address, India time, read only, denied', async ({ browser, request }, info) => {
  const g = await tdrSeed(request, `P275${run}`);
  const { page } = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/tenders');
  const errors = watch(page);
  await notInMenu(page, '/bd/tender');
  await listRows(page, 'tenders').filter({ hasText: 'Water treatment plant' }).getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/bd/tender\\?id=${g.tenders.draft}`));
  await expect(page.getByTestId('tender')).toHaveAttribute('data-status', 'DRAFT');
  await expect(page.getByTestId('td-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('tender'), 'p275-after', { selector: TARGETS });
  // a change: what is wrong said, nothing sent, what was typed kept
  const writes = sent(page, /\/bd\/tenders/);
  await page.getByTestId('td-edit').click();
  await page.getByTestId('td-name').fill('Pump');
  await page.getByTestId('td-period').fill('0');
  await page.getByTestId('td-prebid').fill(dayIST(-5));
  await page.getByTestId('td-save').click();
  const summary = page.getByTestId('td-error');
  await expect(summary).toContainText('Give the name of the work (at least 5 characters)');
  await expect(summary).toContainText('Give a whole number of months from 1 to 240');
  await expect(summary).toContainText('This date cannot come before the one above it');
  await expect(page.getByTestId('td-name')).toHaveValue('Pump');
  await summary.getByRole('link', { name: /Completion period/ }).click();
  await expect(page.getByTestId('td-period')).toBeFocused();
  expect(writes).toEqual([]);
  await page.getByTestId('td-name').fill('Water treatment plant at Satara, phase 1');
  await page.getByTestId('td-period').fill('18');
  await page.getByTestId('td-prebid').fill(dayIST(5));
  // sending for registration needs the reference, the deadline and the cost: said before anything is sent
  await page.getByTestId('td-save-send').click();
  await expect(summary).toContainText('Give the tender reference before sending it for registration');
  await expect(summary).toContainText('Give the submission deadline before sending it for registration');
  await expect(summary).toContainText('Give the estimated cost before sending it for registration');
  expect(writes).toEqual([]);
  await page.getByTestId('td-reference').fill(`SMC/${run}/WTP-1`);
  await page.getByTestId('td-cost').fill('120000000');
  await page.getByTestId('td-submission').fill(`${dayIST(25)}T15:00`);
  const no = answer(page, false);
  await page.getByTestId('td-save-send').click();
  expect(await no).toBe('Send "Water treatment plant at Satara, phase 1" for registration? A colleague of the estimation team reviews it and it cannot be edited meanwhile.');
  expect(writes).toEqual([]);
  const yes = answer(page, true);
  await page.getByTestId('td-save-send').click();
  await yes;
  await expect(page.getByTestId('tender')).toHaveAttribute('data-status', 'SUBMITTED');
  expect(writes).toHaveLength(2);
  // withdrawing: its reason asked on the page
  await page.getByTestId('td-withdraw').click();
  await page.getByTestId('td-reason').fill('Oops');
  await page.getByTestId('td-reason-go').click();
  await expect(page.getByTestId('td-reason-error')).toHaveText('Give a reason (at least 5 characters).');
  expect(writes).toHaveLength(2);
  await page.getByTestId('td-reason').fill('The council moved the pre-bid meeting');
  await page.getByTestId('td-reason-go').click();
  await expect(page.getByTestId('td-note')).toHaveText('Withdrawn.');
  await expect(page.getByTestId('tender')).not.toHaveAttribute('data-status', 'SUBMITTED');
  expect(writes).toHaveLength(3);
  // the registered tender: the tab in the address, the approvals in India time
  await page.goto(`/bd/tender?id=${g.tenders.bid}`);
  await page.getByTestId('tab-approvals').click();
  await expect(page).toHaveURL(/tab=approvals/);
  await page.reload();
  await expect(page.getByTestId('tab-approvals')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('tl-approvals')).toContainText(WHEN);
  // the estimation manager: the capacity's figures checked first; marking ready asked first, the server's refusal said
  const est = await open(browser, info, g.c, 'EST', g.u.est, `/bd/tender?id=${g.tenders.bid}`);
  const estWrites = sent(est.page, /\/bd\/tenders/);
  const docNo = (await api(request, g.c, 'EST', g.u.est, 'get', `/bd/tenders/${g.tenders.bid}`)).docNo;
  await est.page.getByTestId('cap-turnover').fill('-5');
  await est.page.getByTestId('cap-save').click();
  await expect(est.page.getByTestId('td-error')).toContainText('Give an amount of 0 or more');
  expect(estWrites).toEqual([]);
  const notYet = answer(est.page, false);
  await est.page.getByTestId('td-ready').click();
  expect(await notYet).toBe(`Mark ${docNo} ready for submission? Estimation and the submission team are told.`);
  expect(estWrites).toEqual([]);
  const go = answer(est.page, true);
  await est.page.getByTestId('td-ready').click();
  await go;
  await expect(est.page.getByTestId('td-error')).toBeVisible();
  await expect(est.page.getByTestId('tender')).toHaveAttribute('data-stage', 'BID');
  expect(estWrites).toHaveLength(1);
  // the commercial manager reads only
  const com = await open(browser, info, g.c, 'COMMGR', g.u.com, `/bd/tender?id=${g.tenders.bid}`);
  await expect(com.page.getByTestId('tender')).toBeVisible();
  await expect(com.page.getByTestId('td-actions').getByRole('button')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, `/bd/tender?id=${g.tenders.bid}`, 'bd.tender.view');
  expect(errors).toEqual([]);
});

test('FR-116 P276 new tender: reached from the register, a summary before sending with the values kept, a draft saved once, denied', async ({ browser, request }, info) => {
  const g = await tdrSeed(request, `P276${run}`);
  const { page } = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/tenders');
  const errors = watch(page);
  await notInMenu(page, '/bd/tender/new');
  await page.getByRole('button', { name: 'New tender' }).first().click();
  await expect(page).toHaveURL(/\/bd\/tender\/new$/);
  await expect(page.getByTestId('tender-new')).toBeVisible();
  await everySize(page, page.getByTestId('tender-new'), 'p276-after', { selector: TARGETS });
  const writes = sent(page, /\/bd\/tenders/);
  await page.getByTestId('td-name').fill('Road');
  await page.getByTestId('td-emd').fill('-100');
  await page.getByTestId('td-publish').fill(dayIST(2));
  await page.getByTestId('td-submission').fill(`${dayIST(20)}T15:00`);
  await page.getByTestId('td-opening').fill(`${dayIST(20)}T11:00`);
  await page.getByTestId('td-save').click();
  const summary = page.getByTestId('td-error');
  await expect(summary).toContainText('Choose the authority from the partner master');
  await expect(summary).toContainText('Give the name of the work (at least 5 characters)');
  await expect(summary).toContainText('Give an amount of 0 or more');
  await expect(summary).toContainText('This date cannot come before the one above it');
  await expect(page.getByTestId('td-name')).toHaveValue('Road');
  await summary.getByRole('link', { name: /Name of work/ }).click();
  await expect(page.getByTestId('td-name')).toBeFocused();
  expect(writes).toEqual([]);
  await pick(page, 'td-client', 'State PWD', /State PWD/);
  await page.getByTestId('td-name').fill(`Bus depot at Kolhapur ${run}`);
  await page.getByTestId('td-emd').fill('500000');
  await page.getByTestId('td-opening').fill(`${dayIST(20)}T16:00`);
  await page.getByTestId('td-save').click();
  await expect(page.getByTestId('tender')).toHaveAttribute('data-status', 'DRAFT');
  await expect(page).toHaveURL(/\/bd\/tender\?id=\d+/);
  expect(writes).toHaveLength(1);
  await denied(browser, info, g.c, 'COMMGR', g.u.com, '/bd/tender/new', 'bd.tender.create');
  expect(errors).toEqual([]);
});

test('FR-117 P277 bid / no-bid: the count the server\'s, the search in the address kept on reload and Back, the line about where a decision is made, denied', async ({ browser, request }, info) => {
  const g = await tdrSeed(request, `P277${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, '/bd/bid-decisions');
  const errors = watch(page);
  await viaMenu(page, '/bd/bid-decisions');
  const rows = listRows(page, 'bid-decisions');
  const all = (await meta(request, g.c, 'EST', g.u.est, '/bd/bid-decisions?page=1&pageSize=25')).total;
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows).toHaveCount(all);
  await expect(page.getByTestId('bids-hint')).toBeVisible();
  await everySize(page, page.getByTestId('bid-decisions'), 'p277-after', { selector: TARGETS });
  const search = page.getByRole('searchbox', { name: /Search Bid \/ No-Bid/ });
  await search.fill('Solapur');
  await expect(page).toHaveURL(/q=Solapur/);
  await page.reload();
  await expect(search).toHaveValue('Solapur');
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/bd/bid-decision\\?id=${g.decisions.draft}`));
  await page.goBack();
  await expect(page).toHaveURL(/q=Solapur/);
  // business development reads the decisions of its tenders: no line about making one
  const bd = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/bid-decisions');
  await expect(listRows(bd.page, 'bid-decisions')).toHaveCount((await meta(request, g.c, 'BD', g.u.bd1, '/bd/bid-decisions?page=1&pageSize=25')).total);
  await expect(bd.page.getByTestId('bids-hint')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, '/bd/bid-decisions', 'bd.bid_decision.view');
  expect(errors).toEqual([]);
});

test('FR-118 P278 bid / no-bid evaluation: reached from the list, the score worked out, a decision checked before sending with the values kept, sending asked first, a withdrawal\'s reason on the page, India time, read only, denied', async ({ browser, request }, info) => {
  const g = await tdrSeed(request, `P278${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, '/bd/bid-decisions');
  const errors = watch(page);
  await notInMenu(page, '/bd/bid-decision');
  await listRows(page, 'bid-decisions').filter({ hasText: 'Solapur' }).getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/bd/bid-decision\\?id=${g.decisions.draft}`));
  await expect(page.getByTestId('bid-decision')).toHaveAttribute('data-status', 'DRAFT');
  await expect(page.getByTestId('bid-total')).toHaveText('74/100');
  await expect(page.getByTestId('bid-recommendation')).toHaveText('Bid');
  const cap = (await api(request, g.c, 'EST', g.u.est, 'get', `/bd/tenders/${g.tenders.open}`)).bidCapacity;
  await expect(page.getByTestId('bid-capacity')).toHaveText(cap == null ? '—' : /₹/);
  await expect(page.getByTestId('bid-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('bid-decision'), 'p278-after', { selector: TARGETS });
  const writes = sent(page, /\/bd\/bid-decisions/);
  const tenderNo = (await api(request, g.c, 'EST', g.u.est, 'get', `/bd/tenders/${g.tenders.open}`)).docNo;
  await page.getByTestId('bid-edit').click();
  await page.getByTestId('bid-COMPETITION').selectOption('');
  await page.getByTestId('bid-save').click();
  const summary = page.getByTestId('bid-error');
  await expect(summary).toContainText('Competition: Score it from 1 to 5');
  await expect(page.getByTestId('bid-total')).toHaveText('—');
  await summary.getByRole('link', { name: /Competition/ }).click();
  await expect(page.getByTestId('bid-COMPETITION')).toBeFocused();
  expect(writes).toEqual([]);
  // a score below the line with Bid: the reason asked for, with the score in the words
  for (const k of ['STRATEGIC_FIT', 'MARGIN', 'RISK', 'CAPACITY', 'COMPETITION']) await page.getByTestId(`bid-${k}`).selectOption('2');
  await expect(page.getByTestId('bid-total')).toHaveText('40/100');
  await expect(page.getByTestId('bid-against')).toBeVisible();
  await page.getByTestId('bid-reasons').fill('Strategic');
  await page.getByTestId('bid-save').click();
  await expect(summary).toContainText('The score is 40 (the line is 60), which recommends No bid: say why the decision differs (at least 10 characters)');
  await expect(page.getByTestId('bid-reasons')).toHaveValue('Strategic');
  expect(writes).toEqual([]);
  await page.getByTestId('bid-reasons').fill('A first work for this authority in the state; we accept a thin margin.');
  const no = answer(page, false);
  await page.getByTestId('bid-save-send').click();
  expect(await no).toBe(`Send the evaluation of ${tenderNo} for approval: score 40, decision Bid? A colleague of the estimation team and then the director decide.`);
  expect(writes).toEqual([]);
  const yes = answer(page, true);
  await page.getByTestId('bid-save-send').click();
  await yes;
  await expect(page.getByTestId('bid-decision')).toHaveAttribute('data-status', 'SUBMITTED');
  expect(writes).toHaveLength(2);
  await page.getByTestId('bid-withdraw').click();
  await page.getByTestId('bid-reason').fill('No');
  await page.getByTestId('bid-reason-go').click();
  await expect(page.getByTestId('bid-reason-error')).toHaveText('Give a reason (at least 5 characters).');
  await page.getByTestId('bid-reason').fill('The director asked for the site visit first');
  await page.getByTestId('bid-reason-go').click();
  await expect(page.getByTestId('bid-note')).toHaveText('Withdrawn.');
  expect(writes).toHaveLength(3);
  // the approved decision: its approvals in India time; business development reads only
  const bd = await open(browser, info, g.c, 'BD', g.u.bd1, `/bd/bid-decision?id=${g.decisions.approved}`);
  await expect(bd.page.getByTestId('bid-decision')).toHaveAttribute('data-status', 'APPROVED');
  await expect(bd.page.getByTestId('tl-approvals')).toContainText(WHEN);
  await expect(bd.page.getByTestId('bid-actions').getByRole('button')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, `/bd/bid-decision?id=${g.decisions.approved}`, 'bd.bid_decision.view');
  expect(errors).toEqual([]);
});

test('FR-119 P279 tender calendar: the dates the server\'s for the month, the month in the address kept on reload, a wrong month dropped, Today, India time, denied', async ({ browser, request }, info) => {
  const g = await tdrSeed(request, `P279${run}`);
  const { page } = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/tender-calendar');
  const errors = watch(page);
  await viaMenu(page, '/bd/tender-calendar');
  const month = dayIST(0).slice(0, 7);
  const last = (m) => { const x = new Date(`${m}-01T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() + 1); x.setUTCDate(0); return x.toISOString().slice(0, 10); };
  const events = async (m) => (await api(request, g.c, 'BD', g.u.bd1, 'get', `/bd/tender-reports/calendar?from=${m}-01&to=${last(m)}`)).events;
  const now = await events(month);
  await expect(page.getByTestId('cal-scope')).toHaveText(`${month}-01 to ${last(month)} (India time): ${now.length} dates.`);
  await expect(page.getByTestId('cal-agenda').locator('li')).toHaveCount(now.length);
  await expect(page.getByTestId('cal-asof')).toHaveText(READ);
  await expect(page.getByTestId('cal-today')).toBeDisabled();
  await everySize(page, page.getByTestId('tender-calendar'), 'p279-after', { selector: TARGETS });
  // the next month: in the address, kept on reload, the server's dates
  await page.getByTestId('cal-next').click();
  const next = new Date(`${month}-01T00:00:00Z`); next.setUTCMonth(next.getUTCMonth() + 1); const nm = next.toISOString().slice(0, 7);
  await expect(page).toHaveURL(new RegExp(`month=${nm}`));
  await page.reload();
  await expect(page.getByTestId('cal-month')).toHaveAttribute('data-month', nm);
  const later = await events(nm);
  await expect(page.getByTestId('cal-scope')).toContainText(`${later.length} dates`);
  await page.getByTestId('cal-today').click();
  await expect(page).not.toHaveURL(/month=/);
  await expect(page.getByTestId('cal-month')).toHaveAttribute('data-month', month);
  // a month that is not one: the current month
  await page.goto('/bd/tender-calendar?month=2027-13');
  await expect(page.getByTestId('cal-month')).toHaveAttribute('data-month', month);
  // a date opens its tender
  if (now.length) {
    await page.getByTestId('cal-agenda').locator('li').first().getByRole('link').click();
    await expect(page).toHaveURL(/\/bd\/tender\?id=\d+/);
  }
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, '/bd/tender-calendar', 'bd.tender.view');
  expect(errors).toEqual([]);
});

test('FR-120 P280 credentials: the count the server\'s, the credential in the address kept on reload, a new one checked before sending with the values kept and saved once, read only for business development, denied', async ({ browser, request }, info) => {
  const g = await tdrSeed(request, `P280${run}`);
  const { page } = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/credentials');
  const errors = watch(page);
  await viaMenu(page, '/bd/credentials');
  const rows = listRows(page, 'credentials');
  const all = (await meta(request, g.c, 'BD', g.u.bd1, '/bd/credentials?page=1&pageSize=25')).total;
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows).toHaveCount(all);
  await expect(page.getByRole('button', { name: 'Add credential' })).toHaveCount(0);
  await everySize(page, page.getByTestId('credentials'), 'p280-after', { selector: TARGETS });
  // a row opens its credential (before, the table had no way to): in the address, kept on reload, its tenders linked
  await rows.filter({ hasText: 'Bhima bridge' }).getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`cred=${g.creds.cert}`));
  await expect(page.getByTestId('cr-detail')).toHaveAttribute('data-id', String(g.creds.cert));
  await page.reload();
  await expect(page.getByTestId('cr-detail')).toHaveAttribute('data-id', String(g.creds.cert));
  await expect(page.getByTestId('cr-asof')).toHaveText(READ);
  await expect(page.getByTestId('cr-used').getByRole('link')).toHaveCount(1);
  await page.getByTestId('cr-detail-close').click();
  await expect(page).not.toHaveURL(/cred=/);
  // the estimation manager adds one: what is wrong said, nothing sent, what was typed kept
  const est = await open(browser, info, g.c, 'EST', g.u.est, '/bd/credentials');
  const writes = sent(est.page, /\/bd\/credentials/);
  await est.page.getByRole('button', { name: 'Add credential' }).first().click();
  await est.page.getByTestId('cr-name').fill('WO');
  await est.page.getByTestId('cr-value').fill('-1');
  await est.page.getByTestId('cr-completed').fill('2024-03-31');
  await est.page.getByTestId('cr-valid').fill('2024-01-01');
  await est.page.getByTestId('cr-save').click();
  const summary = est.page.getByTestId('cr-form').getByTestId('cr-error');
  await expect(summary).toContainText('Give the credential a title of at least 3 characters');
  await expect(summary).toContainText('Give an amount of 0 or more');
  await expect(summary).toContainText('Valid until cannot come before the completion');
  await expect(est.page.getByTestId('cr-name')).toHaveValue('WO');
  await summary.getByRole('link', { name: /Valid until/ }).click();
  await expect(est.page.getByTestId('cr-valid')).toBeFocused();
  expect(writes).toEqual([]);
  await est.page.getByTestId('cr-name').fill(`Kolhapur flyover work order ${run}`);
  await est.page.getByTestId('cr-value').fill('90000000');
  await est.page.getByTestId('cr-valid').fill('2029-03-31');
  await est.page.getByTestId('cr-save').click();
  await expect(est.page.getByTestId('cr-note')).toContainText('added');
  await expect(est.page.getByTestId('cr-detail')).toContainText(`Kolhapur flyover work order ${run}`);
  await expect(est.page).toHaveURL(/cred=\d+/);
  expect(writes).toHaveLength(1);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, '/bd/credentials', 'bd.credential.view');
  expect(errors).toEqual([]);
});
