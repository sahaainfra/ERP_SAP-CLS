import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, everySize, open, watch } from './cls-page-helpers.js';
import { dscSeed } from './hr-seed.js';
import { bdSeed } from './bd-seed.js';

// Development-header mode (port 3100; ff.hr.p0713 and ff.bd.p0801 are on in test). The CLS checks of P261 Disciplinary Cases, P262 My Disciplinary Cases, P263 Business Development, P264 Leads,
// P265 Lead, P266 New Lead, P267 Opportunity Pipeline, P268 Opportunities, P269 Opportunity and P270 New Opportunity: each figure and count the server's own, the state of each page in the address
// (kept on reload), every form's problems said before anything is sent with the values kept, a decision, a move or a send asked first, reasons asked on the page, India time, the hidden pages
// reached from their parent and not the menu, the role that may not open the page, and three sizes. Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const dayIST = (n = 0) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i; // India time, as the page says it
const WHEN = /\d{2}-[A-Z][a-z]{2}-\d{4} \d{2}:\d{2}/; // a history line in India time
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not(.sr-only), textarea:visible';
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
  page.on('request', (r) => { if (methods.includes(r.method()) && re.test(r.url())) out.push(`${r.method()} ${r.url()}`); });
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

// Observe a fresh request so an in-flight response from before reload cannot satisfy the check.
async function expectBdRequest(page, method, path, key, value) {
  const request = await page.waitForRequest((r) => r.method() === method && new URL(r.url()).pathname === `/api/v1/bd/${path}`);
  if (key) expect(new URL(request.url()).searchParams.get(key), `${path} ${key}`).toBe(value);
  const response = await request.response();
  expect(response?.status(), `${method} /bd/${path}`).toBe(200);
}

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(240_000); });

test('FR-101 P261 disciplinary cases: the cases the server\'s, the case in the address, a new case and a step checked before sending with the values kept, a drop asked first, India time, denied', async ({ browser, request }, info) => {
  const g = await dscSeed(request, `P261${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/disciplinary');
  const errors = watch(page);
  await viaMenu(page, '/disciplinary');
  const cases = await api(request, g.c, 'HRMGR', g.u.hr, 'get', '/hr/disciplinary');
  await expect(page.getByTestId('dc-row')).toHaveCount(cases.length);
  await expect(page.getByTestId('dc-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('disciplinary'), 'p261-after', { selector: TARGETS });
  // the case shown: in the address, kept on reload, its timeline in India time
  await page.locator(`[data-testid="dc-row"][data-id="${g.cases.asha}"]`).getByTestId('dc-open').click();
  await expect(page).toHaveURL(new RegExp(`case=${g.cases.asha}`));
  await page.reload();
  await expect(page.getByTestId('dc-case')).toHaveAttribute('data-id', String(g.cases.asha));
  await expect(page.getByTestId('dc-timeline').locator('li').first()).toContainText(WHEN);
  await expect(page.getByTestId('dc-due-line')).toContainText(dayIST(3));
  // a new case: what is wrong said before anything is sent, what was typed kept
  const writes = sent(page, /\/hr\/disciplinary/);
  await page.getByTestId('dc-new').click();
  await page.getByTestId('dc-date').fill(dayIST(2));
  await page.getByTestId('dc-incident').fill('Fell');
  await page.getByTestId('dc-create').click();
  const summary = page.getByTestId('dc-form').getByTestId('dc-summary');
  await expect(summary).toContainText('Choose the employee the case concerns');
  await expect(summary).toContainText('Give the day of the incident, not after today');
  await expect(summary).toContainText('Say what happened (at least 10 characters)');
  await expect(page.getByTestId('dc-incident')).toHaveValue('Fell');
  await summary.getByRole('link', { name: /what happened/i }).click();
  await expect(page.getByTestId('dc-incident')).toBeFocused();
  expect(writes).toEqual([]);
  await page.getByTestId('dc-form-close').click();
  // a step: a short text said; dropping asks first, and nothing changes when the answer is no
  await page.locator(`[data-testid="dc-row"][data-id="${g.cases.bhanu}"]`).getByTestId('dc-open').click();
  await expect(page).toHaveURL(new RegExp(`case=${g.cases.bhanu}`));
  await page.getByTestId('dc-stage').selectOption('DROP');
  await page.getByTestId('dc-text').fill('Dup');
  await page.getByTestId('dc-step-go').click();
  await expect(page.getByTestId('dc-step').getByTestId('dc-summary')).toContainText('Write what is recorded (at least 5 characters)');
  expect(writes).toEqual([]);
  await page.getByTestId('dc-text').fill('Raised twice; the same absence is in the other case.');
  const asked = answer(page, false);
  await page.getByTestId('dc-step-go').click();
  expect(await asked).toBe(`Record "Drop" on ${g.cases.bhanuNo}? It cannot be taken back.`);
  expect(writes).toEqual([]);
  await expect(page.getByTestId('dc-text')).toHaveValue('Raised twice; the same absence is in the other case.');
  const yes = answer(page, true);
  await page.getByTestId('dc-step-go').click();
  await yes;
  await expect(page.getByTestId('dc-note')).toBeVisible();
  await expect(page.locator(`[data-testid="dc-row"][data-id="${g.cases.bhanu}"]`)).toHaveAttribute('data-status', 'DROPPED');
  expect(writes).toHaveLength(1);
  await denied(browser, info, g.c, 'EMP', g.u.emp, '/disciplinary', 'hr.disciplinary.view');
  expect(errors).toEqual([]);
});

test('FR-102 P262 my disciplinary cases: only the person\'s own without the file, the answer checked and asked first, India time, denied', async ({ browser, request }, info) => {
  const g = await dscSeed(request, `P262${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/disciplinary/mine');
  const errors = watch(page);
  await viaMenu(page, '/disciplinary/mine');
  const mine = await api(request, g.c, 'EMP', g.u.emp, 'get', '/hr/disciplinary');
  expect(mine.map((x) => x.id)).toEqual([g.cases.asha]);
  await expect(page.getByTestId('dc-row')).toHaveCount(1);
  await expect(page.getByTestId('dc-new')).toHaveCount(0);
  await expect(page.getByTestId('dc-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('disciplinary'), 'p262-after', { selector: TARGETS });
  await page.getByTestId('dc-open').click();
  await expect(page).toHaveURL(new RegExp(`/disciplinary/mine\\?case=${g.cases.asha}`));
  await expect(page.getByTestId('dc-incident-text')).toHaveCount(0);
  await expect(page.getByTestId('dc-timeline')).toContainText(WHEN);
  const writes = sent(page, /\/hr\/disciplinary/);
  await page.getByTestId('dc-answer').fill('Sorry');
  await page.getByTestId('dc-answer-send').click();
  await expect(page.getByTestId('dc-summary')).toContainText('Write your answer (at least 10 characters)');
  expect(writes).toEqual([]);
  await page.getByTestId('dc-answer').fill('The harness store was locked; I have arranged a second key.');
  const asked = answer(page, true);
  await page.getByTestId('dc-answer-send').click();
  expect(await asked).toBe(`Send your answer to the show-cause of ${g.cases.ashaNo}? It cannot be changed afterwards.`);
  await expect(page.getByTestId('dc-row')).toHaveAttribute('data-status', 'RESPONDED');
  expect(writes).toHaveLength(1);
  await page.reload();
  await expect(page.getByTestId('dc-case')).toHaveAttribute('data-id', String(g.cases.asha));
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/disciplinary/mine', 'hr.separation.view');
  expect(errors).toEqual([]);
});

test('FR-103 P263 business development: the figures the server\'s, the filters in the address, a wrong period said, Clear, the drill-down to the list, India time, denied', async ({ browser, request }, info) => {
  const g = await bdSeed(request, `P263${run}`);
  const { page } = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd');
  const errors = watch(page);
  await viaMenu(page, '/bd');
  const d = await api(request, g.c, 'BD', g.u.bd1, 'get', '/bd/reports/dashboard');
  await expect(page.getByTestId('tile-open')).toHaveText(String(d.tiles.openCount));
  await expect(page.getByTestId('bd-asof')).toHaveText(READ);
  await expect(page.getByTestId('bd-followups')).toContainText('Send the company credentials');
  await everySize(page, page.getByTestId('bd-dashboard'), 'p263-after', { selector: TARGETS });
  // a filter: in the address, kept on reload, the figures those of the server for it
  await page.getByTestId('bd-sector').selectOption('ROADS');
  await expect(page).toHaveURL(/sector=ROADS/);
  const roads = await api(request, g.c, 'BD', g.u.bd1, 'get', '/bd/reports/dashboard?sector=ROADS');
  await expect(page.getByTestId('tile-open')).toHaveText(String(roads.tiles.openCount));
  await Promise.all([expectBdRequest(page, 'GET', 'reports/dashboard', 'sector', 'ROADS'), page.reload()]);
  await expect(page.getByTestId('bd-sector')).toHaveValue('ROADS');
  await expect(page.getByTestId('tile-open')).toHaveText(String(roads.tiles.openCount));
  // a period that ends before it starts: said, the figures stay
  await page.getByTestId('bd-from').fill(dayIST(30));
  await page.getByTestId('bd-to').fill(dayIST(10));
  await expect(page.getByTestId('bd-period-error')).toHaveText('The end of the period cannot come before its start');
  await expect(page.getByTestId('tile-open')).toHaveText(String(roads.tiles.openCount));
  await page.getByTestId('bd-clear').click();
  await expect(page).not.toHaveURL(/sector=|from=|to=/);
  await expect(page.getByTestId('tile-open')).toHaveText(String(d.tiles.openCount));
  // the drill-down: the list of the stage
  await page.getByTestId('bd-by-stage').locator('[data-stage="PRE_BID"] a').click();
  await expect(page).toHaveURL(url => url.pathname === '/bd/opportunities' && url.searchParams.get('filter[stage]') === 'PRE_BID');
  await expect(listRows(page, 'opportunities')).toHaveCount(1);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, '/bd', 'bd.forecast.view');
  expect(errors).toEqual([]);
});

test('FR-104 P264 leads: the count the server\'s, the search in the address kept on reload and Back, the links by right, denied', async ({ browser, request }, info) => {
  const g = await bdSeed(request, `P264${run}`);
  const { page } = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/leads');
  const errors = watch(page);
  await viaMenu(page, '/bd/leads');
  const rows = listRows(page, 'leads');
  const all = (await meta(request, g.c, 'BD', g.u.bd1, '/bd/leads?page=1&pageSize=25')).total;
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows).toHaveCount(all);
  await everySize(page, page.getByTestId('leads'), 'p264-after', { selector: TARGETS });
  const search = page.getByRole('searchbox', { name: /Search Leads/ });
  await search.fill('Godavari');
  await expect(page).toHaveURL(/q=Godavari/);
  await page.reload();
  await expect(search).toHaveValue('Godavari');
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/bd/lead\\?id=${g.leads.won}`));
  await page.goBack();
  await expect(page).toHaveURL(/q=Godavari/);
  await expect(page.getByTestId('leads-links').getByRole('link', { name: 'Import from Excel' })).toBeVisible();
  // the estimation manager reads: no new lead, no import
  const est = await open(browser, info, g.c, 'EST', g.u.est, '/bd/leads');
  await expect(listRows(est.page, 'leads')).toHaveCount(all);
  await expect(est.page.getByRole('button', { name: 'New lead' })).toHaveCount(0);
  await expect(est.page.getByTestId('leads-links').getByRole('link', { name: 'Import from Excel' })).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, '/bd/leads', 'bd.lead.view');
  expect(errors).toEqual([]);
});

test('FR-105 P265 lead: reached from the list, the tab in the address, an interaction checked before sending, a withdrawal\'s reason on the page, India time, denied', async ({ browser, request }, info) => {
  const g = await bdSeed(request, `P265${run}`);
  const { page } = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/leads');
  const errors = watch(page);
  await notInMenu(page, '/bd/lead');
  await listRows(page, 'leads').filter({ hasText: 'Ring road flyover' }).getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/bd/lead\\?id=${g.leads.pending}`));
  await expect(page.getByTestId('lead')).toHaveAttribute('data-status', 'SUBMITTED');
  await expect(page.getByTestId('ld-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('lead'), 'p265-after', { selector: TARGETS });
  // the tab: in the address, kept on reload
  await page.getByTestId('tab-interactions').click();
  await expect(page).toHaveURL(/tab=interactions/);
  await page.reload();
  await expect(page.getByTestId('tab-interactions')).toHaveAttribute('aria-selected', 'true');
  // an interaction: what is wrong said, nothing sent, what was typed kept
  const writes = sent(page, /\/bd\//);
  await page.getByTestId('int-notes').fill('Hi');
  await page.getByTestId('int-next-date').fill(dayIST(5));
  await page.getByTestId('int-save').click();
  await expect(page.getByTestId('int-error')).toContainText('Write what happened (at least 3 characters)');
  await expect(page.getByTestId('int-error')).toContainText('Say what the next action is, or clear its date');
  await expect(page.getByTestId('int-notes')).toHaveValue('Hi');
  expect(writes).toEqual([]);
  // the approvals: in India time
  await page.getByTestId('tab-approvals').click();
  await expect(page.getByTestId('tl-approvals')).toContainText(WHEN);
  // withdrawing: its reason asked on the page
  await page.getByTestId('ld-withdraw').click();
  await page.getByTestId('ld-reason').fill('Vag');
  await page.getByTestId('ld-reason-go').click();
  await expect(page.getByTestId('ld-reason-error')).toHaveText('Give a reason (at least 5 characters).');
  expect(writes).toEqual([]);
  await page.getByTestId('ld-reason').fill('The client postponed the flyover');
  await page.getByTestId('ld-reason-go').click();
  await expect(page.getByTestId('ld-note')).toHaveText('Withdrawn.');
  await expect(page.getByTestId('lead')).not.toHaveAttribute('data-status', 'SUBMITTED');
  expect(writes).toHaveLength(1);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, `/bd/lead?id=${g.leads.pending}`, 'bd.lead.view');
  expect(errors).toEqual([]);
});

test('FR-106 P266 new lead: reached from the list, a summary before sending with the values kept, sending for review asked first, denied', async ({ browser, request }, info) => {
  const g = await bdSeed(request, `P266${run}`);
  const { page } = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/leads');
  const errors = watch(page);
  await notInMenu(page, '/bd/lead/new');
  await page.getByRole('button', { name: 'New lead' }).first().click();
  await expect(page).toHaveURL(/\/bd\/lead\/new$/);
  await expect(page.getByTestId('lead-new')).toBeVisible();
  await everySize(page, page.getByTestId('lead-new'), 'p266-after', { selector: TARGETS });
  const writes = sent(page, /\/bd\/leads/);
  await page.getByTestId('ld-title').fill('Hi');
  await page.getByTestId('ld-phone').fill('call me');
  await page.getByTestId('ld-email').fill('not-an-address');
  await page.getByTestId('ld-save').click();
  const summary = page.getByTestId('ld-error');
  await expect(summary).toContainText('Give the lead a title of at least 3 characters');
  await expect(summary).toContainText('A phone number has 7 to 20 digits, spaces, + and - only');
  await expect(summary).toContainText('Write a valid e-mail address');
  await expect(summary).toContainText('Name the client, or choose one from the partner master');
  await expect(page.getByTestId('ld-email')).toHaveValue('not-an-address');
  await summary.getByRole('link', { name: /E-mail/ }).click();
  await expect(page.getByTestId('ld-email')).toBeFocused();
  expect(writes).toEqual([]);
  await page.getByTestId('ld-title').fill(`Metro depot at Nagpur ${run}`);
  await page.getByTestId('ld-phone').fill('+91 98220 12345');
  await page.getByTestId('ld-email').fill('projects@example.com');
  await page.getByTestId('ld-client-name').fill('Nagpur Metro Rail');
  // sending for review needs the four ratings: said before anything is sent
  await page.getByTestId('ld-save-send').click();
  await expect(summary).toHaveText(/Rate budget, authority, need and timeline before it is sent for review/);
  expect(writes).toEqual([]);
  for (const k of ['budget', 'authority', 'need', 'timeline']) await page.getByTestId(`ld-${k}`).selectOption('YES');
  await page.getByTestId('ld-value').fill('90000000');
  const no = answer(page, false);
  await page.getByTestId('ld-save-send').click();
  expect(await no).toBe(`Send "Metro depot at Nagpur ${run}" for qualification? A colleague reviews it and it cannot be edited meanwhile.`);
  expect(writes).toEqual([]);
  const yes = answer(page, true);
  await page.getByTestId('ld-save-send').click();
  await yes;
  await expect(page.getByTestId('lead')).toHaveAttribute('data-status', 'SUBMITTED');
  await expect(page).toHaveURL(/\/bd\/lead\?id=\d+/);
  expect(writes).toHaveLength(1);
  await denied(browser, info, g.c, 'EST', g.u.est, '/bd/lead/new', 'bd.lead.create');
  expect(errors).toEqual([]);
});

test('FR-107 P267 pipeline: the totals the server\'s, the filters in the address, a move asked first and sent once, India time, denied', async ({ browser, request }, info) => {
  const g = await bdSeed(request, `P267${run}`);
  const { page } = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/pipeline');
  const errors = watch(page);
  await viaMenu(page, '/bd/pipeline');
  const b = await api(request, g.c, 'BD', g.u.bd1, 'get', '/bd/reports/board');
  const open6 = b.columns.filter((c) => !['WON', 'LOST'].includes(c.stage)).reduce((n, c) => n + c.count, 0);
  await expect(page.getByTestId('pp-count')).toHaveText(String(open6));
  await expect(page.getByTestId('pp-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('pipeline'), 'p267-after', { selector: TARGETS });
  const board = () => expectBdRequest(page, 'GET', 'reports/board', 'sector', 'BUILDING');
  await Promise.all([board(), page.getByTestId('pp-sector').selectOption('BUILDING')]);
  await expect(page).toHaveURL(/sector=BUILDING/);
  await Promise.all([board(), page.reload()]);
  await expect(page.getByTestId('pp-sector')).toHaveValue('BUILDING');
  await expect(page.getByTestId('pp-card')).toHaveCount(1);
  // a move: asked first; no sends nothing and the card stays
  const writes = sent(page, /\/bd\/opportunities\/\d+\/track/);
  const card = page.locator(`[data-testid="pp-card"][data-id="${g.opps.ident}"]`);
  const no = answer(page, false);
  await card.getByTestId('pp-move').selectOption('QUALIFIED');
  expect(await no).toBe('Move "District hospital at Nagpur" from Identified to Qualified? The probability of the new stage applies.');
  expect(writes).toEqual([]);
  await expect(page.locator('[data-testid="pp-col"][data-stage="IDENTIFIED"] [data-testid="pp-card"]')).toHaveCount(1);
  const yes = answer(page, true);
  await Promise.all([
    expectBdRequest(page, 'POST', `opportunities/${g.opps.ident}/track`),
    board(),
    card.getByTestId('pp-move').selectOption('QUALIFIED'),
    yes,
  ]);
  await expect(page.locator(`[data-testid="pp-col"][data-stage="QUALIFIED"] [data-testid="pp-card"][data-id="${g.opps.ident}"]`)).toHaveCount(1);
  await expect(page.getByTestId('pp-note')).toContainText('moved to Qualified');
  expect(writes).toHaveLength(1);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, '/bd/pipeline', 'bd.opportunity.view');
  expect(errors).toEqual([]);
});

test('FR-108 P268 opportunities: the count the server\'s, the filters and search in the address kept on reload and Back, the links by right, denied', async ({ browser, request }, info) => {
  const g = await bdSeed(request, `P268${run}`);
  const { page } = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/opportunities');
  const errors = watch(page);
  await viaMenu(page, '/bd/opportunities');
  const rows = listRows(page, 'opportunities');
  const all = (await meta(request, g.c, 'BD', g.u.bd1, '/bd/opportunities?page=1&pageSize=25')).total;
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows).toHaveCount(all);
  await everySize(page, page.getByTestId('opportunities'), 'p268-after', { selector: TARGETS });
  const search = page.getByRole('searchbox', { name: /Search Opportunities/ });
  const results = () => expectBdRequest(page, 'GET', 'opportunities', 'q', 'Solapur');
  await Promise.all([results(), search.fill('Solapur')]);
  await expect(page).toHaveURL(/q=Solapur/);
  await Promise.all([results(), page.reload()]);
  await expect(search).toHaveValue('Solapur');
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/bd/opportunity\\?id=${g.opps.sent}`));
  await page.goBack();
  await expect(page).toHaveURL(/q=Solapur/);
  // a filter in the address (the dashboard's drill-down) applies on reload
  await page.goto('/bd/opportunities?filter[sector]=BUILDING');
  await expect(rows).toHaveCount(1);
  await Promise.all([expectBdRequest(page, 'GET', 'opportunities', 'filter[sector]', 'BUILDING'), page.reload()]);
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId('opportunities-links').getByRole('link', { name: 'Opportunity Pipeline' })).toBeVisible();
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, '/bd/opportunities', 'bd.opportunity.view');
  expect(errors).toEqual([]);
});

test('FR-109 P269 opportunity: reached from the pipeline, the tab in the address, a move checked and asked first, marking lost asked first, the version kept, India time, read only for estimation, denied', async ({ browser, request }, info) => {
  const g = await bdSeed(request, `P269${run}`);
  const { page } = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/pipeline');
  const errors = watch(page);
  await notInMenu(page, '/bd/opportunity');
  await page.locator(`[data-testid="pp-card"][data-id="${g.opps.pre}"]`).getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/bd/opportunity\\?id=${g.opps.pre}`));
  await expect(page.getByTestId('opportunity')).toHaveAttribute('data-stage', 'PRE_BID');
  await expect(page.getByTestId('op-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('opportunity'), 'p269-after', { selector: TARGETS });
  await page.getByTestId('tab-pipeline').click();
  await expect(page).toHaveURL(/tab=pipeline/);
  await page.reload();
  await expect(page.getByTestId('tab-pipeline')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('tl-stages')).toContainText(WHEN);
  // the pipeline tab: what is wrong said, nothing sent
  const writes = sent(page, /\/bd\/opportunities\//);
  await page.getByTestId('op-track-prob').fill('150');
  await page.getByTestId('op-track-tender').fill(dayIST(60));
  await page.getByTestId('op-track-award').fill(dayIST(40));
  await page.getByTestId('op-track-save').click();
  await expect(page.getByTestId('op-track-error')).toContainText('Give a whole number from 0 to 100, or leave it empty');
  await expect(page.getByTestId('op-track-error')).toContainText('The award cannot come before the tender');
  await expect(page.getByTestId('op-track-prob')).toHaveValue('150');
  expect(writes).toEqual([]);
  // a stage change asks first
  await page.getByTestId('op-track-prob').fill('');
  await page.getByTestId('op-track-award').fill(dayIST(90));
  await page.getByTestId('op-track-stage').selectOption('TENDER_EXPECTED');
  const no = answer(page, false);
  await page.getByTestId('op-track-save').click();
  expect(await no).toBe('Move "Godavari bridge at Nashik" from Pre-bid to Tender expected? The probability of the new stage applies.');
  expect(writes).toEqual([]);
  const yes = answer(page, true);
  await page.getByTestId('op-track-save').click();
  await yes;
  await expect(page.getByTestId('opportunity')).toHaveAttribute('data-stage', 'TENDER_EXPECTED');
  expect(writes).toHaveLength(1);
  // marking lost asks first
  await page.getByTestId('op-lose').click();
  const lost = answer(page, false);
  await page.getByTestId('op-lose-save').click();
  expect(await lost).toBe('Mark "Godavari bridge at Nashik" lost? It leaves the pipeline.');
  expect(writes).toHaveLength(1);
  await page.getByTestId('op-lose-close').click();
  // the estimation manager reads only
  const est = await open(browser, info, g.c, 'EST', g.u.est, `/bd/opportunity?id=${g.opps.pre}`);
  await expect(est.page.getByTestId('opportunity')).toBeVisible();
  await expect(est.page.getByTestId('op-actions').getByRole('button')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', `${g.u.bd1}-e`, `/bd/opportunity?id=${g.opps.pre}`, 'bd.opportunity.view');
  expect(errors).toEqual([]);
});

test('FR-110 P270 new opportunity: reached from the list, a summary before sending with the values kept, a draft saved once, denied', async ({ browser, request }, info) => {
  const g = await bdSeed(request, `P270${run}`);
  const { page } = await open(browser, info, g.c, 'BD', g.u.bd1, '/bd/opportunities');
  const errors = watch(page);
  await notInMenu(page, '/bd/opportunity/new');
  await page.getByRole('button', { name: 'New opportunity' }).first().click();
  await expect(page).toHaveURL(/\/bd\/opportunity\/new$/);
  await expect(page.getByTestId('opp-new')).toBeVisible();
  await everySize(page, page.getByTestId('opp-new'), 'p270-after', { selector: TARGETS });
  const writes = sent(page, /\/bd\/opportunities/);
  await page.getByTestId('op-name').fill('AB');
  await page.getByTestId('op-probability').fill('101');
  await page.getByTestId('op-tender-date').fill(dayIST(60));
  await page.getByTestId('op-award-date').fill(dayIST(30));
  await page.getByTestId('op-save').click();
  const summary = page.getByTestId('op-form-error');
  await expect(summary).toContainText('Choose the client');
  await expect(summary).toContainText('Name the project (at least 3 characters)');
  await expect(summary).toContainText('Give a whole number from 0 to 100, or leave it empty');
  await expect(summary).toContainText('The award cannot come before the tender');
  await expect(page.getByTestId('op-name')).toHaveValue('AB');
  await summary.getByRole('link', { name: /Project/ }).click();
  await expect(page.getByTestId('op-name')).toBeFocused();
  expect(writes).toEqual([]);
  await page.locator('#op-client').click(); await page.locator('#op-client').fill('National'); await page.getByRole('option', { name: /National Highways/ }).first().click();
  await page.getByTestId('op-name').fill(`Ring road Kolhapur ${run}`);
  await page.getByTestId('op-probability').fill('');
  await page.getByTestId('op-award-date').fill(dayIST(120));
  await page.getByTestId('op-value').fill('30000000');
  await page.getByTestId('op-save').click();
  await expect(page.getByTestId('opportunity')).toHaveAttribute('data-status', 'DRAFT');
  await expect(page).toHaveURL(/\/bd\/opportunity\?id=\d+/);
  expect(writes).toHaveLength(1);
  await denied(browser, info, g.c, 'EST', g.u.est, '/bd/opportunity/new', 'bd.opportunity.create');
  expect(errors).toEqual([]);
});
