import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, everySize, open, watch } from './cls-page-helpers.js';
import { perfSeed } from './hr-seed.js';

// Development-header mode (port 3100; ff.hr.p0711 and ff.hr.p0712 are on in test). The CLS checks of P241 Team Performance, P242 Goal Setting, P243 Appraisal Review, P244 Appraisal Reviews,
// P245 Feedback & One-to-One, P246 KPI Library & Cycles, P247 My Claims & Advances, P248 Expense Claim, P249 Travel Request and P250 Advance Request: each figure and count the server's own, the
// state of each page in the address (kept on reload), every form's problems said before anything is sent with the values kept (as they are when the server refuses), a delete, an activation or a
// computation asked first, reasons asked on the page, India time, the role that may not open the page, and three sizes. Each scenario checks desktop, tablet and phone itself.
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

test('FR-81 P241 team performance: the figures the server\'s, a figure shows its people in the address, Compute again asked first and reported, India time, denied', async ({ browser, request }, info) => {
  const g = await perfSeed(request, `P241${run}`);
  const { page } = await open(browser, info, g.c, 'WSUP', g.u.ws, '/performance/team');
  const errors = watch(page);
  await viaMenu(page, '/performance/team');
  const team = await api(request, g.c, 'WSUP', g.u.ws, 'get', '/hr/performance/team');
  await expect(page.getByTestId('tp-people')).toHaveText(String(team.summary.people));
  await expect(page.getByTestId('tp-reviews')).toHaveText(String(team.summary.reviewsWaiting));
  await expect(page.getByTestId('tp-goals')).toHaveText(String(team.summary.goalsWaiting));
  await expect(page.getByTestId('tp-row')).toHaveCount(team.people.length);
  await expect(page.getByTestId('tp-shown')).toHaveText(`${team.people.length} people shown.`);
  await expect(page.getByTestId('tp-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('team-performance'), 'p241-after', { selector: TARGETS });
  // the reviews to write: shown, said, in the address and kept on reload
  const waiting = team.people.filter((p) => p.review && p.review.stage === 'MANAGER' && p.review.status === 'DRAFT');
  expect(waiting.length).toBeGreaterThan(0);
  await page.getByTestId('tp-tile-reviews').click();
  await expect(page).toHaveURL(/show=reviews/);
  await expect(page.getByTestId('tp-tile-reviews')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('tp-row')).toHaveCount(waiting.length);
  await expect(page.getByTestId('tp-shown')).toContainText(`${waiting.length} of ${team.people.length} people shown: reviews to write.`);
  await page.reload();
  await expect(page.getByTestId('tp-row')).toHaveCount(waiting.length);
  await page.getByTestId('tp-clear').click();
  await expect(page).not.toHaveURL(/show=/);
  await expect(page.getByTestId('tp-row')).toHaveCount(team.people.length);
  // Compute again: asked first, nothing sent when not; then one person at a time and reported
  const writes = sent(page, /\/api\/v1\/hr\/performance\/compute/);
  let asked = answer(page, false);
  await page.getByTestId('tp-refresh').click();
  expect(await asked).toContain(`Compute the KPIs of the ${team.people.length} people shown again?`);
  expect(writes).toEqual([]);
  asked = answer(page, true);
  await page.getByTestId('tp-refresh').click();
  await asked;
  await expect(page.getByTestId('tp-note').or(page.getByTestId('tp-error'))).toBeVisible();
  await expect(page.getByTestId('tp-refresh')).toBeEnabled();
  expect(writes.length).toBe(team.people.length);
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/performance/team', 'hr.perf.team');
  expect(errors).toEqual([]);
});

test('FR-82 P242 goal setting: the weight left the server\'s, a summary before saving with the values kept, a delete asked, the goal looked at in the address, a return\'s reason on the page, denied', async ({ browser, request }, info) => {
  const g = await perfSeed(request, `P242${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/performance/goals');
  const errors = watch(page);
  await viaMenu(page, '/performance/goals');
  const mine = await api(request, g.c, 'EMP', g.u.emp, 'get', '/hr/performance/goals');
  await expect(page.getByTestId('gs-row')).toHaveCount(mine.goals.length);
  await expect(page.getByTestId('gs-left')).toContainText(`${mine.weightLeft}% of the weight is left`);
  await expect(page.getByTestId('gs-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('goals'), 'p242-after', { selector: TARGETS });
  // a goal with no title and a weight of 0: the summary, nothing sent, the values kept
  const writes = sent(page, /\/api\/v1\/hr\/performance\/goals/);
  await page.getByTestId('gs-target').fill('Every Monday');
  await page.getByTestId('gs-weight').fill('0');
  await page.getByTestId('gs-save').click();
  const summary = page.getByTestId('gs-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Write the goal (at least 3 characters).');
  await expect(summary).toContainText('Give a whole number from 1 to 100.');
  expect(writes).toEqual([]);
  await expect(page.getByTestId('gs-target')).toHaveValue('Every Monday');
  // the draft goal: an edit in the address, kept on reload
  const draft = page.locator(`[data-testid="gs-row"][data-id="${g.goals.draft}"]`);
  await draft.getByTestId('gs-edit').click();
  await expect(page).toHaveURL(new RegExp(`edit=${g.goals.draft}`));
  await page.reload();
  await expect(page.getByTestId('gs-title')).toHaveValue('Safety walk every week');
  await page.getByTestId('gs-close').click();
  await expect(page).not.toHaveURL(/edit=/);
  // deleted only when asked
  const asked = answer(page, false);
  await draft.getByTestId('gs-delete').click();
  expect(await asked).toContain('Delete the goal "Safety walk every week"?');
  expect(writes).toEqual([]);
  await expect(draft).toHaveCount(1);
  // the manager: the person in the address; returning asks its reason on the page
  const m = await open(browser, info, g.c, 'WSUP', g.u.ws, `/performance/goals?who=${g.people.asha}`);
  const proposed = m.page.locator(`[data-testid="gs-row"][data-id="${g.goals.sent}"]`);
  await expect(proposed).toBeVisible();
  const mWrites = sent(m.page, /\/api\/v1\/hr\/performance\/goals/);
  await proposed.getByTestId('gs-return').click();
  await m.page.getByTestId('gs-reason').fill('Vag');
  await m.page.getByTestId('gs-reason-go').click();
  await expect(m.page.getByTestId('gs-reason-error')).toContainText('at least 5 characters');
  await expect(m.page.getByTestId('gs-reason')).toHaveValue('Vag');
  expect(mWrites).toEqual([]);
  await m.page.getByTestId('gs-reason').fill('Say which wall and by which date');
  await m.page.getByTestId('gs-reason-go').click();
  await expect(m.page.getByTestId('gs-note')).toHaveText('The goal was returned.');
  expect(mWrites.length).toBe(1);
  await expect(proposed).toHaveAttribute('data-status', 'RETURNED');
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/performance/goals', 'hr.perf.own');
  expect(errors).toEqual([]);
});

test('FR-83 P243 appraisal review: the ratings the server\'s, the manager review\'s summary before sending with the values kept, sent once, the history in India time, direct link only, denied', async ({ browser, request }, info) => {
  const g = await perfSeed(request, `P243${run}`);
  const { page } = await open(browser, info, g.c, 'WSUP', g.u.ws, `/performance/review?id=${g.reviews.asha}`);
  const errors = watch(page);
  // hidden from the menu: opened from the list or a link
  await menu(page);
  await expect(page.locator('nav a[href="/performance/review"]')).toHaveCount(0);
  const r = await api(request, g.c, 'WSUP', g.u.ws, 'get', `/hr/reviews/${g.reviews.asha}`);
  expect(r.stage).toBe('MANAGER');
  await expect(page.getByTestId('rv-self-rating')).toHaveText(String(r.selfRating));
  await expect(page.getByTestId('rv-asof')).toHaveText(READ);
  await expect(page.getByTestId('rv-history')).toContainText(WHEN);
  await everySize(page, page.getByTestId('review'), 'p243-after', { selector: TARGETS });
  // nothing chosen and a short comment: the summary, nothing sent, the comment kept
  const writes = sent(page, /\/api\/v1\/hr\/reviews\//);
  await page.getByTestId('rv-comments').fill('Good');
  await page.getByTestId('rv-manager-send').click();
  const summary = page.getByTestId('rv-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Rating: Choose a rating from 1 to 5.');
  await expect(summary).toContainText('What you did and how: Write at least 5 characters.');
  expect(writes).toEqual([]);
  await expect(page.getByTestId('rv-comments')).toHaveValue('Good');
  await summary.getByRole('link', { name: /Rating/ }).click();
  await expect(page.locator('#rv-f-rating')).toBeFocused();
  await page.getByTestId('rv-rating').selectOption('4');
  await page.getByTestId('rv-comments').fill('Good formwork, kept the pours on time');
  await page.getByTestId('rv-manager-send').click();
  await expect(page.getByTestId('rv-note')).toHaveText('Sent.');
  expect(writes.length).toBe(1);
  await expect(page.getByTestId('rv-manager-form')).toHaveCount(0);
  const after = await api(request, g.c, 'WSUP', g.u.ws, 'get', `/hr/reviews/${g.reviews.asha}`);
  expect(after.stage).not.toBe('MANAGER');
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, `/performance/review?id=${g.reviews.asha}`, 'hr.review.view');
  expect(errors).toEqual([]);
});

test('FR-84 P244 appraisal reviews: the count the server\'s, the search in the address kept on reload and Back, the links only to pages the person may open, denied', async ({ browser, request }, info) => {
  const g = await perfSeed(request, `P244${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/performance/reviews');
  const errors = watch(page);
  await viaMenu(page, '/performance/reviews');
  const rows = listRows(page, 'reviews');
  const all = (await meta(request, g.c, 'HRMGR', g.u.hr, '/hr/reviews?page=1&pageSize=25')).total;
  expect(all).toBe(g.reviews.made);
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows).toHaveCount(all);
  await everySize(page, page.getByTestId('reviews'), 'p244-after', { selector: TARGETS });
  const search = page.getByRole('searchbox', { name: /Search Appraisal Reviews/ });
  await search.fill('Asha');
  await expect(page).toHaveURL(/q=Asha/);
  await expect(rows).toHaveCount((await meta(request, g.c, 'HRMGR', g.u.hr, '/hr/reviews?page=1&pageSize=25&q=Asha')).total);
  await page.reload();
  await expect(search).toHaveValue('Asha');
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/performance/review\\?id=${g.reviews.asha}`));
  await expect(page.getByTestId('review')).toContainText('Asha Kulkarni');
  await page.goBack();
  await expect(page).toHaveURL(/q=Asha/);
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId('rl-links').getByRole('link', { name: 'KPI Library & Cycles' })).toBeVisible();
  // the employee: their own review, and no link to the library
  const e = await open(browser, info, g.c, 'EMP', g.u.emp, '/performance/reviews');
  await expect(listRows(e.page, 'reviews')).toHaveCount(1);
  await expect(e.page.getByTestId('rl-links').getByRole('link', { name: 'KPI Library & Cycles' })).toHaveCount(0);
  await expect(e.page.getByTestId('rl-launch')).toHaveCount(0);
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/performance/reviews', 'hr.review.view');
  expect(errors).toEqual([]);
});

test('FR-85 P245 feedback: the notes the server\'s in India time, the kind in the address, a summary before sending with the text kept, sent once, denied', async ({ browser, request }, info) => {
  const g = await perfSeed(request, `P245${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/performance/feedback');
  const errors = watch(page);
  await viaMenu(page, '/performance/feedback');
  const notes = await api(request, g.c, 'EMP', g.u.emp, 'get', '/hr/performance/feedback');
  await expect(page.getByTestId('fb-row')).toHaveCount(notes.length);
  await expect(page.getByTestId('fb-list')).toContainText('Kept the pour on time in the rain');
  await expect(page.getByTestId('fb-row').first()).toContainText(WHEN);
  await expect(page.getByTestId('fb-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('feedback'), 'p245-after', { selector: TARGETS });
  // the kind is in the address
  await page.getByTestId('fb-kind').selectOption('FEEDBACK');
  await expect(page).toHaveURL(/kind=FEEDBACK/);
  await page.reload();
  await expect(page.getByTestId('fb-kind')).toHaveValue('FEEDBACK');
  await page.getByTestId('fb-kind').selectOption('RECOGNITION');
  await expect(page).not.toHaveURL(/kind=/);
  // no person and two letters: the summary, nothing sent, the text kept
  const writes = sent(page, /\/api\/v1\/hr\/performance\/feedback/);
  await page.getByTestId('fb-body').fill('Ok');
  await page.getByTestId('fb-send').click();
  const summary = page.getByTestId('fb-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Choose the person.');
  await expect(summary).toContainText('Write at least 3 characters.');
  expect(writes).toEqual([]);
  await expect(page.getByTestId('fb-body')).toHaveValue('Ok');
  // the supervisor (whose lookup holds the team): feedback to Asha, sent once, and Asha reads it
  const m = await open(browser, info, g.c, 'WSUP', g.u.ws, '/performance/feedback?kind=FEEDBACK');
  await expect(m.page.getByTestId('fb-kind')).toHaveValue('FEEDBACK');
  const mWrites = sent(m.page, /\/api\/v1\/hr\/performance\/feedback/);
  await m.page.locator('#fb-person').click();
  await m.page.locator('#fb-person').fill('Asha');
  await m.page.getByRole('option', { name: /Asha Kulkarni/ }).first().click();
  await m.page.getByTestId('fb-body').fill('Check the cover blocks before every pour');
  await m.page.getByTestId('fb-send').click();
  await expect(m.page.getByTestId('fb-note')).toHaveText('Saved.');
  expect(mWrites.length).toBe(1);
  await expect(m.page.getByTestId('fb-body')).toHaveValue('');
  await page.reload();
  await expect(page.getByTestId('fb-row')).toHaveCount(notes.length + 1);
  await expect(page.getByTestId('fb-list')).toContainText('Check the cover blocks before every pour');
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/performance/feedback', 'hr.perf.own');
  expect(errors).toEqual([]);
});

test('FR-86 P246 KPI library: the rows the server\'s, the tab in the address, a summary before saving with the values kept, an activation asked first, denied', async ({ browser, request }, info) => {
  const g = await perfSeed(request, `P246${run}`);
  const { page } = await open(browser, info, g.c, 'HRMGR', g.u.hr, '/performance/kpis');
  const errors = watch(page);
  await viaMenu(page, '/performance/kpis');
  const kpis = await api(request, g.c, 'HRMGR', g.u.hr, 'get', '/hr/performance/kpis');
  await expect(page.getByTestId('kl-row')).toHaveCount(kpis.length);
  await expect(page.getByTestId('kl-asof')).toHaveText(READ);
  await everySize(page, page.getByTestId('kpi-library'), 'p246-after', { selector: TARGETS });
  // a bad code and no name: the summary, nothing sent, the values kept
  const writes = sent(page, /\/api\/v1\/hr\/performance\/(kpis|cycles)/);
  await page.getByTestId('kl-code').fill('x');
  await page.getByTestId('kl-target').fill('75');
  await page.getByTestId('kl-save').click();
  const summary = page.getByTestId('kl-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Code: Use 2 to 30 letters, digits, - or _.');
  await expect(summary).toContainText('Name: Give a name (at least 2 characters).');
  expect(writes).toEqual([]);
  await expect(page.getByTestId('kl-code')).toHaveValue('X');
  await expect(page.getByTestId('kl-target')).toHaveValue('75');
  // saved, then activated by a second person once asked
  await page.getByTestId('kl-code').fill(`SAFE${run}`);
  await page.getByTestId('kl-name').fill('Safety walks done');
  await page.getByTestId('kl-save').click();
  await expect(page.getByTestId('kl-note')).toHaveText('Saved. A second person activates it.');
  expect(writes.length).toBe(1);
  await expect(page.getByTestId('kl-row')).toHaveCount(kpis.length + 1);
  const h2 = await open(browser, info, g.c, 'HRMGR', g.u.hr2, '/performance/kpis');
  const row = h2.page.getByTestId('kl-row').filter({ hasText: `SAFE${run}` });
  const h2Writes = sent(h2.page, /\/api\/v1\/hr\/performance\/kpis/);
  let asked = answer(h2.page, false);
  await row.getByTestId('kl-activate').click();
  expect(await asked).toContain(`Activate the KPI SAFE${run}?`);
  expect(h2Writes).toEqual([]);
  asked = answer(h2.page, true);
  await row.getByTestId('kl-activate').click();
  await asked;
  await expect(h2.page.getByTestId('kl-note')).toHaveText('The KPI is active.');
  expect(h2Writes.length).toBe(1);
  // the cycles tab: in the address, kept on reload, the cycles the server's
  await page.getByTestId('kl-tab-cycles').click();
  await expect(page).toHaveURL(/tab=cycles/);
  await page.reload();
  await expect(page.getByTestId('kl-tab-cycles')).toHaveAttribute('aria-selected', 'true');
  const cycles = await api(request, g.c, 'HRMGR', g.u.hr, 'get', '/hr/performance/cycles');
  await expect(page.getByTestId('cy-row')).toHaveCount(cycles.length);
  await expect(page.getByTestId('cy-asof')).toHaveText(READ);
  await denied(browser, info, g.c, 'PM', g.u.pm, '/performance/kpis', 'hr.perf.configure');
  expect(errors).toEqual([]);
});

test('FR-87 P247 my claims and advances: the counts the server\'s, the list shown in the address, Back from a claim to the same rows, denied', async ({ browser, request }, info) => {
  const g = await perfSeed(request, `P247${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/expenses');
  const errors = watch(page);
  await viaMenu(page, '/expenses');
  const rows = listRows(page, 'my-expenses');
  const claims = (await meta(request, g.c, 'EMP', g.u.emp, '/hr/claims?page=1&pageSize=25')).total;
  expect(claims).toBe(2);
  await expect(page.getByTestId('list-count')).toHaveText(` (${claims})`);
  await expect(rows).toHaveCount(claims);
  await everySize(page, page.getByTestId('my-expenses'), 'p247-after', { selector: TARGETS });
  // the advances: in the address, kept on reload
  await page.getByTestId('me-tab-advances').click();
  await expect(page).toHaveURL(/tab=advances/);
  await page.reload();
  await expect(page.getByTestId('me-tab-advances')).toHaveAttribute('aria-selected', 'true');
  await expect(rows).toHaveCount((await meta(request, g.c, 'EMP', g.u.emp, '/hr/advances?page=1&pageSize=25')).total);
  // the travel requests: a request opens and Back returns to the same list
  await page.getByTestId('me-tab-travel').click();
  await expect(page).toHaveURL(/tab=travel/);
  await expect(rows).toHaveCount((await meta(request, g.c, 'EMP', g.u.emp, '/hr/travel-requests?page=1&pageSize=25')).total);
  await rows.filter({ hasText: g.trips.ashaNo }).getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/expenses/travel\\?id=${g.trips.asha}`));
  await expect(page.getByTestId('travel')).toContainText(g.trips.ashaNo);
  await page.goBack();
  await expect(page).toHaveURL(/tab=travel/);
  await expect(page.getByTestId('me-tab-travel')).toHaveAttribute('aria-selected', 'true');
  // the links: the approvals (a manager approves their team's) but not the analysis, which needs hr.expense.report
  await expect(page.getByTestId('me-links').getByRole('link', { name: 'Claim Approvals' })).toBeVisible();
  await expect(page.getByTestId('me-links').getByRole('link', { name: 'Expense Analysis' })).toHaveCount(0);
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/expenses', 'hr.claim.view');
  expect(errors).toEqual([]);
});

test('FR-88 P248 expense claim: the totals the server\'s, a summary naming the line before saving with the values kept, a delete asked, a withdrawal\'s reason on the page, India time, denied', async ({ browser, request }, info) => {
  const g = await perfSeed(request, `P248${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, `/expenses/claim?id=${g.claims.draft}`);
  const errors = watch(page);
  const c = await api(request, g.c, 'EMP', g.u.emp, 'get', `/hr/claims/${g.claims.draft}`);
  await expect(page.getByTestId('cl-line')).toHaveCount(c.lines.length);
  await expect(page.getByTestId('cl-total')).toContainText(Number(c.total).toLocaleString('en-IN', { minimumFractionDigits: 2 }));
  await expect(page.getByTestId('cl-asof')).toHaveText(READ);
  await expect(page.getByTestId('cl-history')).toContainText(WHEN);
  await everySize(page, page.getByTestId('claim'), 'p248-after', { selector: TARGETS });
  // a short purpose and a line without its description: the summary names the line, nothing sent, the values kept
  const writes = sent(page, /\/api\/v1\/hr\/claims/);
  await page.getByTestId('cl-purpose').fill('Au');
  await page.locator('#cl-l0-description').fill('');
  await page.getByTestId('cl-save').click();
  const summary = page.getByTestId('cl-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('What it was for: Say what it was for (at least 3 characters).');
  await expect(summary).toContainText('Line 1 · Description: Describe the expense (at least 2 characters).');
  expect(writes).toEqual([]);
  await expect(page.getByTestId('cl-purpose')).toHaveValue('Au');
  await summary.getByRole('link', { name: /Line 1 · Description/ }).click();
  await expect(page.locator('#cl-l0-description')).toBeFocused();
  // the draft is deleted only when asked
  const asked = answer(page, false);
  await page.getByTestId('cl-delete').click();
  expect(await asked).toContain('Delete the draft');
  expect(writes).toEqual([]);
  // the sent claim: withdrawn with its reason, asked on the page
  const s = await open(browser, info, g.c, 'EMP', g.u.emp, `/expenses/claim?id=${g.claims.sent}`);
  const sWrites = sent(s.page, /\/api\/v1\/hr\/claims/);
  await s.page.getByTestId('cl-withdraw').click();
  await s.page.getByTestId('cl-reason').fill('Oops');
  await s.page.getByTestId('cl-reason-go').click();
  await expect(s.page.getByTestId('cl-reason-error')).toContainText('at least 5 characters');
  await expect(s.page.getByTestId('cl-reason')).toHaveValue('Oops');
  expect(sWrites).toEqual([]);
  await s.page.getByTestId('cl-reason').fill('The hotel bill is wrong, I will add it again');
  await s.page.getByTestId('cl-reason-go').click();
  await expect(s.page.getByTestId('cl-note')).toHaveText('The claim was withdrawn.');
  expect(sWrites.length).toBe(1);
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, `/expenses/claim?id=${g.claims.sent}`, 'hr.claim.view');
  expect(errors).toEqual([]);
});

test('FR-89 P249 travel request: an advance above the cost refused on the page with the values kept, saved and sent once, a delete asked, the history in India time, denied', async ({ browser, request }, info) => {
  const g = await perfSeed(request, `P249${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/expenses/travel');
  const errors = watch(page);
  await everySize(page, page.getByTestId('travel'), 'p249-after', { selector: TARGETS });
  const writes = sent(page, /\/api\/v1\/hr\/travel-requests/);
  await page.getByTestId('tr-purpose').fill('Vendor visit for the precast panels');
  await page.getByTestId('tr-from').fill('Pune');
  await page.getByTestId('tr-to').fill('Mumbai');
  await page.getByTestId('tr-start').fill(dayIST(10));
  await page.getByTestId('tr-end').fill(dayIST(9));
  await page.getByTestId('tr-cost').fill('4000');
  await page.getByTestId('tr-advance').fill('5000');
  await page.getByTestId('tr-send').click();
  const summary = page.getByTestId('tr-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Back on: The trip cannot end before it starts.');
  await expect(summary).toContainText('Advance wanted (₹): The advance cannot be more than the estimated cost.');
  expect(writes).toEqual([]);
  await expect(page.getByTestId('tr-advance')).toHaveValue('5000');
  await expect(page.getByTestId('tr-to')).toHaveValue('Mumbai');
  await page.getByTestId('tr-end').fill(dayIST(11));
  await page.getByTestId('tr-advance').fill('2000');
  await page.getByTestId('tr-save').click();
  await expect(page).toHaveURL(/\/expenses\/travel\?id=\d+/);
  await expect(page.getByTestId('tr-note')).toHaveText('The request was saved.');
  expect(writes.length).toBe(1);
  const id = Number(new URL(page.url()).searchParams.get('id'));
  const r = await api(request, g.c, 'EMP', g.u.emp, 'get', `/hr/travel-requests/${id}`);
  expect(r.advance).toBe(2000);
  await expect(page.getByTestId('tr-asof')).toHaveText(READ);
  await expect(page.getByTestId('tr-history')).toContainText(WHEN);
  // deleted only when asked; then the list of trips
  let asked = answer(page, false);
  await page.getByTestId('tr-delete').click();
  expect(await asked).toContain(`Delete the draft ${r.docNo}?`);
  expect(writes.length).toBe(1);
  asked = answer(page, true);
  await page.getByTestId('tr-delete').click();
  await asked;
  await expect(page).toHaveURL(/\/expenses\?tab=travel/);
  expect(writes.length).toBe(2);
  // the sent trip: withdrawing asks its reason on the page
  const s = await open(browser, info, g.c, 'EMP', g.u.emp, `/expenses/travel?id=${g.trips.asha}`);
  await s.page.getByTestId('tr-withdraw').click();
  await s.page.getByTestId('tr-reason-go').click();
  await expect(s.page.getByTestId('tr-reason-error')).toContainText('at least 5 characters');
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/expenses/travel', 'hr.travel_request.view');
  expect(errors).toEqual([]);
});

test('FR-90 P250 advance request: a summary before saving with the values kept, a second salary advance refused by the server with the values kept, a withdrawal\'s reason on the page, India time, denied', async ({ browser, request }, info) => {
  const g = await perfSeed(request, `P250${run}`);
  const { page } = await open(browser, info, g.c, 'EMP', g.u.emp, '/expenses/advance');
  const errors = watch(page);
  await everySize(page, page.getByTestId('advance'), 'p250-after', { selector: TARGETS });
  const writes = sent(page, /\/api\/v1\/hr\/advances/);
  await page.getByTestId('ad-instalments').fill('40');
  await page.getByTestId('ad-send').click();
  const summary = page.getByTestId('ad-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Amount (₹): Give an amount above 0.');
  await expect(summary).toContainText('What it was for: Say what it is for (at least 3 characters).');
  await expect(summary).toContainText('Recovered in instalments: Give a whole number of instalments from 1 to 36.');
  expect(writes).toEqual([]);
  await expect(page.getByTestId('ad-instalments')).toHaveValue('40');
  // a second salary advance while one is open: the server refuses, the values stay
  await page.getByTestId('ad-amount').fill('5000');
  await page.getByTestId('ad-purpose').fill('School fees for the term');
  await page.getByTestId('ad-instalments').fill('2');
  await page.getByTestId('ad-send').click();
  await expect(summary).toContainText(/one at a time/i);
  expect(writes.length).toBe(1);
  await expect(page).toHaveURL(/\/expenses\/advance$/);
  await expect(page.getByTestId('ad-amount')).toHaveValue('5000');
  await expect(page.getByTestId('ad-purpose')).toHaveValue('School fees for the term');
  // the open advance: the figures the server's, the history in India time, a withdrawal asks its reason on the page
  const s = await open(browser, info, g.c, 'EMP', g.u.emp, `/expenses/advance?id=${g.advance}`);
  const a = await api(request, g.c, 'EMP', g.u.emp, 'get', `/hr/advances/${g.advance}`);
  await expect(s.page.getByTestId('ad-figures')).toContainText(Number(a.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 }));
  await expect(s.page.getByTestId('ad-asof')).toHaveText(READ);
  await expect(s.page.getByTestId('ad-history')).toContainText(WHEN);
  const sWrites = sent(s.page, /\/api\/v1\/hr\/advances/);
  await s.page.getByTestId('ad-withdraw').click();
  await s.page.getByTestId('ad-reason').fill('No');
  await s.page.getByTestId('ad-reason-go').click();
  await expect(s.page.getByTestId('ad-reason-error')).toContainText('at least 5 characters');
  expect(sWrites).toEqual([]);
  await s.page.getByTestId('ad-reason').fill('The school gave a fee waiver');
  await s.page.getByTestId('ad-reason-go').click();
  await expect(s.page.getByTestId('ad-note')).toHaveText('The advance was withdrawn.');
  expect(sWrites.length).toBe(1);
  await denied(browser, info, g.c, 'GUARD', `${g.u.emp}-g`, '/expenses/advance', 'hr.advance.view');
  expect(errors).toEqual([]);
});
