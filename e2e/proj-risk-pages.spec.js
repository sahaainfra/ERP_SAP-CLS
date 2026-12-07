import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, everySize, open, watch } from './cls-page-helpers.js';
import { projRiskSeed } from './proj-risk-seed.js';

// Development-header mode (port 3100). The CLS checks of P321 Meetings, P322 Meeting, P323 Action Item Tracker, P324 Risk Dashboard, P325 Risk and Opportunity Register, P326 Risk, P327 Issue Log,
// P328 Issue, P329 Project Map and P330 Chainage Progress Strip Chart: each figure the server's own (the recipes of e2e/meetings.spec.js, risk.spec.js and gis.spec.js), the state of each page in the
// address (kept on reload and on Back), every form's problems said before anything is sent with the values kept and linked to the field, sending, deleting, the thresholds and contingency asked first,
// reasons asked on the page instead of a browser prompt, a change by another person refused and not overwritten, India time, the hidden pages reached from their parent and not the menu, a project-scoped
// reader (the commercial manager for meetings, a director for risks and issues, a quantity surveyor for the map), a role that may not open the page, and three sizes. Each scenario checks desktop, tablet
// and phone itself.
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
const download = async (page, click) => { const [d] = await Promise.all([page.waitForEvent('download'), click()]); return d.suggestedFilename(); };

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test('FR-161 P321 Meetings: the server\'s meetings, a new meeting said first, the list state in the address and kept on Back, New by right, denied to BD', async ({ browser, request }, info) => {
  const g = await projRiskSeed(request, `P321${run}`);
  const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), '/proj/meetings');
  const errors = watch(page);
  await viaMenu(page, '/proj/meetings');
  const list = await api(request, g.c, 'PM', g.U('pm'), 'get', '/proj/meetings');
  expect((list.rows ?? list).length).toBe(2);
  await expect(page.getByTestId('meetings')).toContainText('Weekly progress meeting 12');
  await expect(page.getByTestId('meetings')).toContainText('Coordination with the consultant');
  // an empty meeting: said, linked to the field, nothing sent, the values kept
  const posts = sent(page, /\/proj\/meetings/);
  await page.getByTestId('mtg-new').click();
  await page.getByTestId('mtg-f-title').fill('Safety walk 3');
  await page.getByTestId('mtg-f-date').fill('');
  await page.getByTestId('mtg-f-create').click();
  await expect(page.getByTestId('mtg-error')).toContainText(/choose the project/i);
  await expect(page.getByTestId('mtg-error')).toContainText(/give a date/i);
  await page.getByTestId('mtg-error').getByRole('link').first().click();
  await expect(page.locator('#mtg-f-project')).toBeFocused();
  await expect(page.getByTestId('mtg-f-title')).toHaveValue('Safety walk 3');
  expect(posts).toEqual([]);
  await everySize(page, page.getByTestId('meetings'), 'p321-after', { selector: TARGETS });
  await page.getByTestId('mtg-new').click();
  // the search in the address, kept on reload and on Back from a meeting
  const search = page.getByRole('searchbox').first();
  await search.fill('Coordination'); await search.press('Enter');
  await expect(page).toHaveURL(/Coordination/);
  await page.reload();
  await expect(page.getByRole('searchbox').first()).toHaveValue('Coordination');
  await expect(page.getByTestId('meetings')).not.toContainText('Weekly progress meeting 12');
  await page.getByRole('row', { name: /Coordination with the consultant/ }).getByRole('link').first().click();
  await expect(page.getByTestId('meeting')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('searchbox').first()).toHaveValue('Coordination');
  expect(errors).toEqual([]);
  const com = await open(browser, info, g.c, 'COMMGR', g.U('com'), '/proj/meetings');
  await expect(com.page.getByTestId('meetings')).toContainText('Weekly progress meeting 12');
  await expect(com.page.getByTestId('mtg-new')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/proj/meetings', 'proj.meeting.view');
});

test('FR-162 P322 Meeting: reached from the list and not the menu, the minutes said first on the right tab, a change by another person refused, sending and deleting asked, revising asks why, the PDF, read-only for COMMGR, denied to BD', async ({ browser, request }, info) => {
  const g = await projRiskSeed(request, `P322${run}`);
  const { page } = await open(browser, info, g.c, 'SE', g.U('se'), `/proj/meeting?id=${g.draft}`);
  const errors = watch(page);
  await notInMenu(page, '/proj/meeting');
  await expect(page.getByTestId('mtg-asof')).toContainText(READ);
  await expect(page.getByTestId('meeting')).toHaveAttribute('data-status', 'DRAFT');
  // the tab in the address, kept on reload
  await page.getByTestId('tab-actions').click();
  await expect(page).toHaveURL(/tab=actions/);
  await page.reload();
  await expect(page.getByTestId('mtg-actions-tab')).toBeVisible();
  // an action without its owner and an empty agenda item: said, the tab of the first problem opened, nothing sent, the values kept
  const patches = sent(page, /\/proj\/meetings\/\d+$/, ['PATCH']);
  await page.getByTestId('act-add').click();
  await page.getByTestId('act-desc-0').fill('Share the revised drawings');
  await page.getByTestId('tab-minutes').click();
  await page.getByTestId('agenda-add').click();
  await page.getByTestId('mtg-save').click();
  await expect(page.getByTestId('mtg-error')).toContainText(/give the agenda item/i);
  await expect(page.getByTestId('mtg-error')).toContainText(/name who owns the action/i);
  await expect(page.getByTestId('mtg-minutes')).toBeVisible();
  expect(patches).toEqual([]);
  await page.getByTestId('agenda-0').fill('Drawings pending from the consultant');
  await page.getByTestId('tab-actions').click();
  await expect(page.getByTestId('act-desc-0')).toHaveValue('Share the revised drawings');
  await page.getByRole('button', { name: /remove.*action 1/i }).click();
  await everySize(page, page.getByTestId('meeting'), 'p322-after', { selector: TARGETS });
  // another person changes it meanwhile: this save is refused, not overwritten
  const x = await api(request, g.c, 'SE', g.U('se'), 'get', `/proj/meetings/${g.draft}`);
  await api(request, g.c, 'SE', g.U('se'), 'patch', `/proj/meetings/${g.draft}`, { location: 'Consultant office', version: x.rowVersion });
  await page.getByTestId('mtg-save').click();
  await expect(page.getByTestId('mtg-error')).toBeVisible();
  await page.getByTestId('tab-minutes').click();
  await expect(page.getByTestId('agenda-0')).toHaveValue('Drawings pending from the consultant');
  await page.getByTestId('mtg-undo').click();
  await page.reload();
  await expect(page.getByTestId('meeting')).toContainText('Consultant office');
  // sending to the chair is asked first with what it touches; dismissed: nothing sent
  const acts = sent(page, /\/proj\/meetings\/\d+/, ['POST', 'DELETE']);
  const said = answer(page, false); await page.getByTestId('mtg-submit').click();
  expect(await said).toMatch(/to the chair/);
  expect(acts).toEqual([]);
  expect(errors).toEqual([]);
  // deleting a draft (the project manager may) is asked first with the title; dismissed: nothing sent
  const pmd = await open(browser, info, g.c, 'PM', g.U('pm'), `/proj/meeting?id=${g.draft}`);
  const dels = sent(pmd.page, /\/proj\/meetings\/\d+$/, ['DELETE']);
  const del = answer(pmd.page, false); await pmd.page.getByTestId('mtg-delete').click();
  expect(await del).toContain('Coordination with the consultant');
  expect(dels).toEqual([]);
  // the issued minutes: issued in India time, the PDF, revising asks why on the page
  const pm = await open(browser, info, g.c, 'PM', g.U('pm'), `/proj/meeting?id=${g.meeting}`);
  await expect(pm.page.getByTestId('mtg-issued')).toContainText(IST);
  await expect(pm.page.getByTestId('mtg-save')).toHaveCount(0);
  expect(await download(pm.page, () => pm.page.getByTestId('mtg-pdf').click())).toMatch(/\.pdf$/);
  const revs = sent(pm.page, /\/amend$/);
  await pm.page.getByTestId('mtg-revise').click();
  await pm.page.getByTestId('mtg-reason').fill('due');
  await pm.page.getByTestId('mtg-reason-go').click();
  await expect(pm.page.getByTestId('mtg-reason-error')).toBeVisible();
  await pm.page.getByTestId('mtg-reason-close').click();
  expect(revs).toEqual([]);
  await pm.page.getByTestId('tab-approvals').click();
  await expect(pm.page.getByTestId('mtg-changes')).toContainText(IST);
  const com = await open(browser, info, g.c, 'COMMGR', g.U('com'), `/proj/meeting?id=${g.meeting}`);
  await expect(com.page.getByTestId('meeting')).toBeVisible();
  await expect(com.page.getByTestId('mtg-revise')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/proj/meeting?id=${g.meeting}`, 'proj.meeting.view');
});

test('FR-163 P323 Action Item Tracker: the server\'s figures read in India time, the row opens the meeting\'s actions and Back returns, read for COMMGR, denied to BD', async ({ browser, request }, info) => {
  const g = await projRiskSeed(request, `P323${run}`);
  const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), '/proj/action-tracker');
  const errors = watch(page);
  await viaMenu(page, '/proj/action-tracker');
  await expect(page.getByTestId('trk-asof')).toContainText(READ);
  const s = await api(request, g.c, 'PLAN', g.U('plan'), 'get', '/proj/meeting-actions/summary');
  await expect(page.getByTestId('trk-total')).toHaveText(String(s.total));
  await expect(page.getByTestId('trk-open')).toHaveText(String(s.open));
  await expect(page.getByTestId('trk-total')).toHaveText('1');
  await expect(page.getByTestId('action-tracker')).toContainText('Mobilise the second excavator');
  await everySize(page, page.getByTestId('action-tracker'), 'p323-after', { selector: TARGETS });
  await page.getByRole('row', { name: /Mobilise the second excavator/ }).getByRole('link').first().click();
  await expect(page.getByTestId('mtg-actions-tab')).toBeVisible();
  await expect(page.getByTestId('act-view')).toHaveAttribute('data-status', 'OPEN');
  await page.goBack();
  await expect(page.getByTestId('action-tracker')).toContainText('Mobilise the second excavator');
  expect(errors).toEqual([]);
  const com = await open(browser, info, g.c, 'COMMGR', g.U('com'), '/proj/action-tracker');
  await expect(com.page.getByTestId('trk-figures')).toBeVisible();
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/proj/action-tracker', 'proj.meeting.view');
});

test('FR-164 P324 Risk Dashboard: the KPIs reconcile with the register, the cells and tiles open the register, the trend as a table, the thresholds said first and asked, a review asked, read for DIR, denied to BD', async ({ browser, request }, info) => {
  const g = await projRiskSeed(request, `P324${run}`);
  const none = await open(browser, info, g.c, 'PM', g.U('pm'), '/proj/risk-dashboard');
  await expect(none.page.getByTestId('risk-dashboard')).toContainText(/choose a project/i);
  const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/proj/risk-dashboard?projectId=${g.id}`);
  const errors = watch(page);
  await viaMenu(page, '/proj/risk-dashboard');
  await expect(page.getByTestId('rk-asof')).toContainText(READ);
  // the figures are the server's and reconcile with the register: 35,00,000 + 3,00,000
  const reg = await api(request, g.c, 'PM', g.U('pm'), 'get', `/proj/risks?filter[projectId]=${g.id}`);
  expect((reg.rows ?? reg).length).toBe(2);
  await expect(page.getByTestId('rk-risk-emv')).toContainText('38,00,000.00');
  await expect(page.getByTestId('rk-tile-risks')).toContainText('2');
  await expect(page.getByTestId('rk-tile-critical')).toContainText('1');
  await expect(page.getByTestId('rk-cell-4-5')).toHaveAttribute('data-count', '1');
  await expect(page.getByTestId('rk-cell-1-1')).toHaveAttribute('data-count', '0');
  await expect(page.getByTestId('rk-pool')).toContainText('1,00,00,000.00');
  await expect(page.getByTestId('rk-trend-table')).toContainText('38,00,000.00');
  await everySize(page, page.getByTestId('risk-dashboard'), 'p324-after', { selector: TARGETS });
  // thresholds out of order: said, linked, nothing sent; then asked first
  const puts = sent(page, /\/proj\/risk-settings/);
  await page.getByTestId('rk-cfg-high').fill('4');
  await page.getByTestId('rk-cfg-save').click();
  await expect(page.getByTestId('rk-cfg-error')).toContainText(/above the one before/i);
  await page.getByTestId('rk-cfg-error').getByRole('link').first().click();
  await expect(page.locator('#rk-cfg-high')).toBeFocused();
  await page.getByTestId('rk-cfg-high').fill('12');
  const no = answer(page, false); await page.getByTestId('rk-cfg-save').click();
  expect(await no).toMatch(/high 12/);
  expect(puts).toEqual([]);
  const yes = answer(page, true); await page.getByTestId('rk-cfg-save').click(); await yes;
  await expect(page.getByTestId('rk-note')).toBeVisible();
  // a review: prepared, its sending asked first
  await page.getByTestId('rk-review-period').fill('2026-11');
  await page.getByTestId('rk-review-new').click();
  await expect(page.getByTestId('rk-review-2026-11')).toBeVisible();
  const subs = sent(page, /\/risk-reviews\/\d+\/submit/);
  const ask = answer(page, false); await page.getByTestId('rk-review-submit-2026-11').click();
  expect(await ask).toContain('2026-11');
  expect(subs).toEqual([]);
  // a heat-map cell opens the register for that cell
  await page.getByTestId('rk-cell-4-5').getByRole('link').click();
  await expect(page).toHaveURL(/filter%5Bprobability%5D=4|filter\[probability\]=4/);
  await expect(page.getByTestId('risks')).toContainText('Monsoon delays the foundation concreting');
  expect(errors).toEqual([]);
  const dir = await open(browser, info, g.c, 'DIR', g.U('dir'), `/proj/risk-dashboard?projectId=${g.id}`);
  await expect(dir.page.getByTestId('rk-risk-emv')).toContainText('38,00,000.00');
  await expect(dir.page.getByTestId('rk-cfg')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/proj/risk-dashboard?projectId=${g.id}`, 'proj.risk.view');
});

test('FR-165 P325 Risk and Opportunity Register: the server\'s rows for the project, a new risk said first, the list state in the address and kept on Back, New by right, denied to BD', async ({ browser, request }, info) => {
  const g = await projRiskSeed(request, `P325${run}`);
  const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/proj/risks?filter[projectId]=${g.id}`);
  const errors = watch(page);
  await viaMenu(page, '/proj/risks');
  await expect(page.getByTestId('risks')).toContainText('Monsoon delays the foundation concreting');
  await expect(page.getByTestId('risks')).toContainText('Cement price rises');
  // a title too short, an amount in words: said, linked, nothing sent, the values kept
  const posts = sent(page, /\/proj\/risks$/);
  await page.getByTestId('rk-new').click();
  await page.getByTestId('rk-f-title').fill('ab');
  await page.getByTestId('rk-f-ml').fill('20 lakh');
  await page.getByTestId('rk-create').click();
  await expect(page.getByTestId('rk-error')).toContainText(/3 to 200/);
  await expect(page.getByTestId('rk-error')).toContainText(/amount/i);
  await expect(page.getByTestId('rk-f-ml')).toHaveValue('20 lakh');
  await page.getByTestId('rk-error').getByRole('link', { name: /title/i }).click();
  await expect(page.locator('#rk-f-title')).toBeFocused();
  expect(posts).toEqual([]);
  await everySize(page, page.getByTestId('risks'), 'p325-after', { selector: TARGETS });
  await page.getByTestId('rk-new').click();
  const search = page.getByRole('searchbox').first();
  await search.fill('Cement'); await search.press('Enter');
  await expect(page).toHaveURL(/Cement/);
  await expect(page).toHaveURL(/projectId/);
  await page.reload();
  await expect(page.getByRole('searchbox').first()).toHaveValue('Cement');
  await expect(page.getByTestId('risks')).not.toContainText('Monsoon delays');
  await page.getByRole('row', { name: /Cement price rises/ }).getByRole('link').first().click();
  await expect(page.getByTestId('risk')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('searchbox').first()).toHaveValue('Cement');
  expect(errors).toEqual([]);
  const dir = await open(browser, info, g.c, 'DIR', g.U('dir'), `/proj/risks?filter[projectId]=${g.id}`);
  await expect(dir.page.getByTestId('risks')).toContainText('Cement price rises');
  await expect(dir.page.getByTestId('rk-new')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/proj/risks', 'proj.risk.view');
});

test('FR-166 P326 Risk: reached from the register and not the menu, the assessment said first, a change by another person refused, a reading checked, the closure justified, contingency said first and asked, read-only for DIR, denied to BD', async ({ browser, request }, info) => {
  const g = await projRiskSeed(request, `P326${run}`);
  const { page } = await open(browser, info, g.c, 'SE', g.U('se'), `/proj/risk?id=${g.critical}`);
  const errors = watch(page);
  await notInMenu(page, '/proj/risk');
  await expect(page.getByTestId('rk-asof')).toContainText(READ);
  await expect(page.getByTestId('risk')).toHaveAttribute('data-level', 'CRITICAL');
  await expect(page.getByTestId('rk-emv')).toContainText('35,00,000.00');
  // a title too short and a delay in part days: said, linked, nothing sent, the values kept
  const patches = sent(page, /\/proj\/risks\/\d+$/, ['PATCH']);
  await page.getByTestId('rk-title').fill('x');
  await page.getByTestId('rk-days-max').fill('2.5');
  await page.getByTestId('rk-save').click();
  await expect(page.getByTestId('rk-error')).toContainText(/3 to 200/);
  await expect(page.getByTestId('rk-error')).toContainText(/whole days/i);
  await page.getByTestId('rk-error').getByRole('link').first().click();
  await expect(page.locator('#rk-title')).toBeFocused();
  expect(patches).toEqual([]);
  // another person changes it meanwhile: this save is refused, not overwritten
  const x = await api(request, g.c, 'SE', g.U('se'), 'get', `/proj/risks/${g.critical}`);
  await api(request, g.c, 'SE', g.U('se'), 'patch', `/proj/risks/${g.critical}`, { effect: 'Concreting stops for a month', rowVersion: x.rowVersion });
  await page.getByTestId('rk-title').fill('Monsoon delays the raft concreting');
  await page.getByTestId('rk-days-max').fill('40');
  await page.getByTestId('rk-save').click();
  await expect(page.getByTestId('rk-error')).toBeVisible();
  await expect(page.getByTestId('rk-title')).toHaveValue('Monsoon delays the raft concreting');
  await page.getByTestId('rk-undo').click();
  // the tab in the address; a reading in part units said, then a whole one fires the trigger
  await page.getByTestId('tab-response').click();
  await expect(page).toHaveURL(/tab=response/);
  await page.reload();
  const reads = sent(page, /\/reading$/);
  await page.getByTestId('rk-reading-0').fill('12.5');
  await page.getByTestId('rk-reading-save-0').click();
  await expect(page.getByTestId('rk-reading-error-0')).toBeVisible();
  expect(reads).toEqual([]);
  await page.getByTestId('rk-reading-0').fill('120');
  await page.getByTestId('rk-reading-save-0').click();
  await expect(page.getByTestId('rk-fired-0')).toBeVisible();
  await everySize(page, page.getByTestId('risk'), 'p326-after', { selector: TARGETS });
  // a closure without a justification of 10: said, nothing sent
  const closes = sent(page, /\/submit$/);
  await page.getByTestId('rk-close').click();
  await page.getByTestId('rk-close-reason').fill('Cast');
  await page.getByTestId('rk-close-send').click();
  await expect(page.getByTestId('rk-close-error')).toContainText(/10 characters/);
  await expect(page.getByTestId('rk-close-reason')).toHaveValue('Cast');
  expect(closes).toEqual([]);
  await page.getByTestId('tab-history').click();
  await expect(page.getByTestId('rk-history')).toContainText(IST);
  expect(errors).toEqual([]);
  // contingency (the project manager): said first, asked first
  const pm = await open(browser, info, g.c, 'PM', g.U('pm'), `/proj/risk?id=${g.critical}&tab=contingency`);
  const conts = sent(pm.page, /\/contingency$/);
  await pm.page.getByTestId('rk-cont-save').click();
  await expect(pm.page.getByTestId('rk-cont-error')).toContainText(/amount/i);
  await pm.page.getByTestId('rk-cont-amount').fill('2000000'); await pm.page.getByTestId('rk-cont-reason').fill('Monsoon reserve for the foundations');
  const no = answer(pm.page, false); await pm.page.getByTestId('rk-cont-save').click();
  expect(await no).toContain('20,00,000.00');
  expect(conts).toEqual([]);
  const yes = answer(pm.page, true); await pm.page.getByTestId('rk-cont-save').click(); await yes;
  await expect(pm.page.getByTestId('rk-cont-row')).toContainText('20,00,000.00');
  const dir = await open(browser, info, g.c, 'DIR', g.U('dir'), `/proj/risk?id=${g.critical}`);
  await expect(dir.page.getByTestId('risk')).toBeVisible();
  await expect(dir.page.getByTestId('rk-save')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/proj/risk?id=${g.critical}`, 'proj.risk.view');
});

test('FR-167 P327 Issue Log: the server\'s issues, a new issue said first, the list state in the address and kept on Back, New by right, denied to BD', async ({ browser, request }, info) => {
  const g = await projRiskSeed(request, `P327${run}`);
  await api(request, g.c, 'SE', g.U('se'), 'post', '/proj/issues', { projectId: g.id, title: 'Batching plant power failure', priority: 'MEDIUM', ownerUser: g.U('se') });
  const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/proj/issues?filter[projectId]=${g.id}`);
  const errors = watch(page);
  await viaMenu(page, '/proj/issues');
  await expect(page.getByTestId('issues')).toContainText('Tower crane breakdown');
  await expect(page.getByTestId('issues')).toContainText('Batching plant power failure');
  const posts = sent(page, /\/proj\/issues$/);
  await page.getByTestId('iss-new').click();
  await page.getByTestId('iss-f-title').fill('Rebar short supply');
  await page.getByTestId('iss-f-cost').fill('one lakh');
  await page.getByTestId('iss-f-days').fill('-2');
  await page.getByTestId('iss-create').click();
  await expect(page.getByTestId('iss-error')).toContainText(/amount/i);
  await expect(page.getByTestId('iss-error')).toContainText(/whole days/i);
  await page.getByTestId('iss-error').getByRole('link', { name: /cost/i }).click();
  await expect(page.locator('#iss-f-cost')).toBeFocused();
  await expect(page.getByTestId('iss-f-title')).toHaveValue('Rebar short supply');
  expect(posts).toEqual([]);
  await everySize(page, page.getByTestId('issues'), 'p327-after', { selector: TARGETS });
  await page.getByTestId('iss-new').click();
  const search = page.getByRole('searchbox').first();
  await search.fill('crane'); await search.press('Enter');
  await expect(page).toHaveURL(/crane/);
  await page.reload();
  await expect(page.getByRole('searchbox').first()).toHaveValue('crane');
  await expect(page.getByTestId('issues')).not.toContainText('Batching plant');
  await page.getByRole('row', { name: /Tower crane breakdown/ }).getByRole('link').first().click();
  await expect(page.getByTestId('issue')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('searchbox').first()).toHaveValue('crane');
  expect(errors).toEqual([]);
  const dir = await open(browser, info, g.c, 'DIR', g.U('dir'), `/proj/issues?filter[projectId]=${g.id}`);
  await expect(dir.page.getByTestId('issues')).toContainText('Tower crane breakdown');
  await expect(dir.page.getByTestId('iss-new')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/proj/issues', 'proj.issue.view');
});

test('FR-168 P328 Issue: reached from the log and not the menu, the resolution said first and kept, resolved in India time, reopening asks why, read-only for DIR, denied to BD', async ({ browser, request }, info) => {
  const g = await projRiskSeed(request, `P328${run}`);
  const { page } = await open(browser, info, g.c, 'SE', g.U('se'), `/proj/issue?id=${g.issue}`);
  const errors = watch(page);
  await notInMenu(page, '/proj/issue');
  await expect(page.getByTestId('iss-asof')).toContainText(READ);
  await expect(page.getByTestId('iss-cost')).toContainText('1,50,000.00');
  await page.getByTestId('iss-start').click();
  await expect(page.getByTestId('issue')).toHaveAttribute('data-status', 'IN_PROGRESS');
  const subs = sent(page, /\/submit$/);
  await page.getByTestId('iss-resolution-input').fill('Fixed');
  await page.getByTestId('iss-resolve-btn').click();
  await expect(page.getByTestId('iss-error')).toContainText(/10 characters/);
  await page.getByTestId('iss-error').getByRole('link').first().click();
  await expect(page.locator('#iss-resolution-input')).toBeFocused();
  await expect(page.getByTestId('iss-resolution-input')).toHaveValue('Fixed');
  expect(subs).toEqual([]);
  await everySize(page, page.getByTestId('issue'), 'p328-after', { selector: TARGETS });
  await page.getByTestId('iss-resolution-input').fill('The gearbox was replaced and the crane recommissioned');
  await page.getByTestId('iss-resolve-btn').click();
  await expect(page.getByTestId('issue')).toHaveAttribute('data-status', 'RESOLVED');
  await expect(page.getByTestId('iss-resolution')).toContainText(IST);
  await expect(page.getByTestId('iss-history')).toContainText(IST);
  expect(errors).toEqual([]);
  const pm = await open(browser, info, g.c, 'PM', g.U('pm'), `/proj/issue?id=${g.issue}`);
  const amends = sent(pm.page, /\/amend$/);
  await pm.page.getByTestId('iss-amend').click();
  await pm.page.getByTestId('iss-reason').fill('no');
  await pm.page.getByTestId('iss-reason-go').click();
  await expect(pm.page.getByTestId('iss-reason-error')).toBeVisible();
  expect(amends).toEqual([]);
  await pm.page.getByTestId('iss-reason').fill('The crane failed again on the next lift');
  await pm.page.getByTestId('iss-reason-go').click();
  await expect(pm.page.getByTestId('issue')).not.toHaveAttribute('data-status', 'RESOLVED');
  const dir = await open(browser, info, g.c, 'DIR', g.U('dir'), `/proj/issue?id=${g.issue}`);
  await expect(dir.page.getByTestId('issue')).toBeVisible();
  await expect(dir.page.getByTestId('iss-resolve')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/proj/issue?id=${g.issue}`, 'proj.issue.view');
});

test('FR-169 P329 Project Map: the server\'s places and progress, list mode in the address, the totals, read for QS, denied to BD', async ({ browser, request }, info) => {
  const g = await projRiskSeed(request, `P329${run}`);
  const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/proj/map?projectId=${g.id}`);
  const errors = watch(page);
  await viaMenu(page, '/proj/map');
  await expect(page.getByTestId('gis-asof')).toContainText(READ);
  const m = await api(request, g.c, 'PLAN', g.U('plan'), 'get', `/proj/gis/map?projectId=${g.id}`);
  await expect(page.getByTestId('gis-summary')).toContainText(`${m.summary.located} of ${m.summary.locations}`);
  await expect(page.getByTestId('gis-loc-CH0')).toContainText('100%');
  await expect(page.getByTestId('gis-loc-CH1')).toContainText('50%');
  await expect(page.getByTestId('gis-loc-CH2')).toContainText('0%');
  await page.getByTestId('gis-list-mode').click();
  await expect(page).toHaveURL(/view=list/);
  await page.reload();
  await expect(page.getByTestId('project-map')).toHaveAttribute('data-mode', 'list');
  await expect(page.getByTestId('gis-list')).toContainText('Chainage CH2');
  await everySize(page, page.getByTestId('project-map'), 'p329-after', { selector: TARGETS });
  await page.getByTestId('gis-list-mode').click();
  await expect(page).not.toHaveURL(/view=list/);
  expect(errors).toEqual([]);
  const qs = await open(browser, info, g.c, 'QS', g.U('qs'), `/proj/map?projectId=${g.id}&view=list`);
  await expect(qs.page.getByTestId('gis-loc-CH1')).toContainText('50%');
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/proj/map?projectId=${g.id}`, 'proj.gis.view');
});

test('FR-170 P330 Strip Chart: the server\'s segments and totals, the activity in the address, progress said first and kept, the Excel file, read for QS, denied to BD', async ({ browser, request }, info) => {
  const g = await projRiskSeed(request, `P330${run}`);
  await api(request, g.c, 'PLAN', g.U('plan'), 'post', '/proj/gis/progress', { projectId: g.id, locationId: g.locs.CH0, activity: 'Sub-base', pct: '40', asOf: g.day(0) });
  const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/proj/strip-chart?projectId=${g.id}`);
  const errors = watch(page);
  await viaMenu(page, '/proj/strip-chart');
  await expect(page.getByTestId('strip-asof')).toContainText(READ);
  await expect(page.getByTestId('strip-total-Earthwork')).toContainText('50%');
  await expect(page.getByTestId('strip-seg-0-CH1')).toHaveAttribute('data-pct', '50');
  await expect(page.getByTestId('strip-region')).toHaveAttribute('role', 'region');
  // the activity in the address, kept on reload
  await page.getByTestId('strip-activity').selectOption('Earthwork');
  await expect(page).toHaveURL(/activity=Earthwork/);
  await page.reload();
  await expect(page.getByTestId('strip-activity')).toHaveValue('Earthwork');
  await expect(page.getByTestId('strip-table')).not.toContainText('Sub-base');
  // progress without its location and over 100 %: said, linked, nothing sent, the values kept
  const posts = sent(page, /\/gis\/progress/);
  await page.getByTestId('rec-activity').fill('Earthwork');
  await page.getByTestId('rec-pct').fill('120');
  await page.getByTestId('rec-save').click();
  await expect(page.getByTestId('strip-error')).toContainText(/choose the location/i);
  await expect(page.getByTestId('strip-error')).toContainText(/0 to 100/);
  await page.getByTestId('strip-error').getByRole('link').first().click();
  await expect(page.locator('#rec-location')).toBeFocused();
  await expect(page.getByTestId('rec-activity')).toHaveValue('Earthwork');
  expect(posts).toEqual([]);
  await everySize(page, page.getByTestId('strip-chart'), 'p330-after', { selector: TARGETS });
  await page.getByTestId('rec-location').selectOption({ label: 'CH2 · Chainage CH2' });
  await page.getByTestId('rec-pct').fill('50');
  await page.getByTestId('rec-save').click();
  await expect(page.getByTestId('strip-note')).toBeVisible();
  await expect(page.getByTestId('strip-seg-0-CH2')).toHaveAttribute('data-pct', '50');
  expect(await download(page, () => page.getByTestId('strip-export-xlsx').click())).toMatch(/\.xlsx$/);
  expect(errors).toEqual([]);
  const qs = await open(browser, info, g.c, 'QS', g.U('qs'), `/proj/strip-chart?projectId=${g.id}`);
  await expect(qs.page.getByTestId('strip-total-Earthwork')).toContainText('66.67%');
  await expect(qs.page.getByTestId('strip-record')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/proj/strip-chart?projectId=${g.id}`, 'proj.gis.view');
});
