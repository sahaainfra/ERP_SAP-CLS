import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, everySize, open, watch } from './cls-page-helpers.js';
import { estProjSeed } from './est-proj-seed.js';

// Development-header mode (port 3100). The CLS checks of P301 Estimate Review, P302 Bid Price, P303 Projects, P304 Project, P305 Project Setup Wizard, P306 Project from Award, P307 Baseline Packs,
// P308 Baseline Pack, P309 Baseline vs Current and P310 WBS Editor: each figure the server's own (the recipes of e2e/review.spec.js, project.spec.js, baseline.spec.js and structure.spec.js), the state of
// each page in the address (kept on reload), every form's problems said before anything is sent with the values kept and linked to the field, sending, deleting and applying asked first, reasons asked
// on the page instead of a browser prompt, India time, the hidden pages reached from their parent and not the menu, a role that reads only or masked, a role that may not open the page, and three sizes.
// Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
const IST = /\d{2}-[A-Z][a-z]{2}-\d{4}/;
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
const packBody = (g, code) => ({ tenderId: g.tenders.open, basics: { code, name: 'Four-laning of NH-48, package 4', type: 'ROAD', sector: null }, contract: { startDate: '2026-12-01', dlpMonths: 24, retentionPct: '5', mobAdvancePct: '10', ldSummary: null }, sites: [], team: { pmUser: g.U('pm'), directorUser: g.U('pd') }, setup: {}, milestones: [], clauses: [] });

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test('FR-141 P301 Estimate Review: the checklist said before sending, the approval asked first, the tab in the address, history in India time, masked for QS, denied to PM', async ({ browser, request }, info) => {
  const g = await estProjSeed(request, `P301${run}`);
  await api(request, g.c, 'EST', g.U('est'), 'post', `/est/estimates/${g.estimate}/submit`, {});
  const { page } = await open(browser, info, g.c, 'COMMGR', g.U('com'), `/est/review?id=${g.estimate}`);
  const errors = watch(page);
  await viaMenu(page, '/est/review');
  await expect(page.getByTestId('rev-asof')).toContainText(READ);
  await expect(page.getByTestId('rev-task')).toBeVisible();
  await expect(page.getByTestId('rev-bid')).toContainText('23,70,620.00');
  const posts = sent(page, /\/est\/estimates\/\d+\/review/);
  // a note without words: said, linked to the field, nothing sent
  await page.getByTestId('rev-note-btn').click();
  await expect(page.getByTestId('rev-check-error')).toBeVisible();
  await page.getByTestId('rev-check-error').getByRole('link').first().click();
  await expect(page.locator('#rev-comments')).toBeFocused();
  expect(posts).toEqual([]);
  // the approval: every item, asked first with the estimate named
  const items = page.locator('[data-testid^="rev-item-"]');
  for (let i = 0; i < await items.count(); i += 1) await items.nth(i).check();
  await expect(page.getByTestId('rev-ticked')).toContainText(String(await items.count()));
  await page.getByTestId('rev-comments').fill('Checked against the take-off and the library');
  await everySize(page, page.getByTestId('review'), 'p301-after', { selector: TARGETS });
  const no = answer(page, false); await page.getByTestId('rev-approve').click();
  expect(await no).toMatch(/EST-\d+/);
  expect(posts).toEqual([]);
  await expect(page.getByTestId('rev-comments')).toHaveValue('Checked against the take-off and the library');
  const yes = answer(page, true); await page.getByTestId('rev-approve').click(); await yes;
  await expect(page.getByTestId('rev-note')).toBeVisible();
  // the tab in the address; the review in India time
  await page.getByTestId('tab-reviews').click();
  await expect(page).toHaveURL(/tab=reviews/);
  await page.reload();
  await expect(page.getByTestId('rev-at').first()).toContainText(IST);
  expect(errors).toEqual([]);
  // a quantity surveyor sees no costs; a project manager may not open it
  const qs = await open(browser, info, g.c, 'QS', g.U('qs'), `/est/review?id=${g.estimate}`);
  await expect(qs.page.getByTestId('rev-masked')).toBeVisible();
  await expect(qs.page.getByTestId('rev-profit')).toHaveCount(0);
  await denied(browser, info, g.c, 'PM', g.U('pm'), `/est/review?id=${g.estimate}`, 'est.review.view');
});

test('FR-142 P302 Bid Price: the discount and its reason said first, sending asked first and only once saved, withdrawing asks why on the page, read-only for the commercial manager, denied to PM', async ({ browser, request }, info) => {
  const g = await estProjSeed(request, `P302${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.U('est'), `/est/bid-price?id=${g.estimate}`);
  const errors = watch(page);
  await viaMenu(page, '/est/bid-price');
  await expect(page.getByTestId('bid-asof')).toContainText(READ);
  await expect(page.getByTestId('sum-bid')).toContainText('23,70,620.00');
  const posts = sent(page, /\/est\/estimates\/\d+\/bid-summary/);
  // above 100 and a short reason: said, kept, nothing sent
  await page.getByTestId('bid-pct').fill('120'); await page.getByTestId('bid-save').click();
  await expect(page.getByTestId('bid-error')).toBeVisible();
  await page.getByTestId('bid-error').getByRole('link').first().click();
  await expect(page.locator('#bid-pct')).toBeFocused();
  await page.getByTestId('bid-pct').fill('3'); await page.getByTestId('bid-reason').fill('cheap'); await page.getByTestId('bid-save').click();
  await expect(page.getByTestId('bid-error')).toBeVisible();
  await expect(page.getByTestId('bid-reason')).toHaveValue('cheap');
  expect(posts).toEqual([]);
  // the live price is the server's formula: 3 % off, with 18 % GST
  await page.getByTestId('bid-reason').fill('to beat the expected L1 by a small margin');
  await expect(page.getByTestId('bid-live-price')).toContainText('22,99,501.40');
  await expect(page.getByTestId('bid-unsaved')).toBeVisible();
  await page.getByTestId('bid-save').click();
  await expect(page.getByTestId('bid-price')).toHaveAttribute('data-status', 'DRAFT');
  await everySize(page, page.getByTestId('bid-price'), 'p302-after', { selector: TARGETS });
  const before = posts.length;
  const no = answer(page, false); await page.getByTestId('bid-send').click(); await no;
  expect(posts.length).toBe(before);
  const yes = answer(page, true); await page.getByTestId('bid-send').click(); await yes;
  await expect(page.getByTestId('bid-price')).toHaveAttribute('data-status', 'SUBMITTED');
  // withdrawing asks why on the page: too short is said and not sent
  await page.getByTestId('bid-withdraw').click();
  await page.getByTestId('bid-withdraw-reason').fill('no');
  const n = posts.length;
  await page.getByTestId('bid-withdraw-reason-go').click();
  await expect(page.getByTestId('bid-withdraw-reason-error')).toBeVisible();
  expect(posts.length).toBe(n);
  await page.getByTestId('bid-withdraw-reason').fill('The client extended the bid date');
  await page.getByTestId('bid-withdraw-reason-go').click();
  await expect(page.getByTestId('bid-price')).toHaveAttribute('data-status', 'DRAFT');
  expect(errors).toEqual([]);
  const com = await open(browser, info, g.c, 'COMMGR', g.U('com'), `/est/bid-price?id=${g.estimate}`);
  await expect(com.page.getByTestId('bid-readonly')).toBeVisible();
  await expect(com.page.getByTestId('bid-save')).toHaveCount(0);
  await denied(browser, info, g.c, 'PM', g.U('pm'), `/est/bid-price?id=${g.estimate}`, 'est.review.view');
});

test('FR-143 P303 Projects: the server\'s projects, the list state in the address, the ways to start by right, denied to EST', async ({ browser, request }, info) => {
  const g = await estProjSeed(request, `P303${run}`);
  const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), '/proj/projects');
  const errors = watch(page);
  await viaMenu(page, '/proj/projects');
  const list = await api(request, g.c, 'PM', g.U('pm'), 'get', '/proj/projects');
  await expect(page.getByTestId('projects')).toContainText(`P303${run}-SET`);
  expect(list.length ?? list.rows?.length).toBeGreaterThan(0);
  // a project manager may not start one: no new project, no from award
  await expect(page.getByTestId('projects-from-award')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /new project/i })).toHaveCount(0);
  await everySize(page, page.getByTestId('projects'), 'p303-after', { selector: TARGETS });
  // the search in the address, kept on reload
  const search = page.getByRole('searchbox').first();
  await search.fill('Riverside'); await search.press('Enter');
  await expect(page).toHaveURL(/Riverside/);
  await page.reload();
  await expect(page.getByRole('searchbox').first()).toHaveValue('Riverside');
  await expect(page.getByTestId('projects')).toContainText(`P303${run}-SET`);
  expect(errors).toEqual([]);
  const pcm = await open(browser, info, g.c, 'PCMGR', g.U('pcm'), '/proj/projects');
  await expect(pcm.page.getByTestId('projects-links')).toBeVisible();
  await expect(pcm.page.getByTestId('projects-from-award')).toBeVisible();
  await denied(browser, info, g.c, 'EST', g.U('est'), '/proj/projects', 'proj.project.view');
});

test('FR-144 P304 Project: reached from the list and not the menu, the tab in the address, a milestone said first, withdrawing asks why on the page, deleting asked, read-only for PM, denied to EST', async ({ browser, request }, info) => {
  const g = await estProjSeed(request, `P304${run}`);
  const { page } = await open(browser, info, g.c, 'PCMGR', g.U('pcm'), '/proj/projects');
  const errors = watch(page);
  await notInMenu(page, '/proj/project');
  await page.getByRole('link', { name: new RegExp(`P304${run}-SET`) }).first().click();
  await expect(page.getByTestId('project')).toHaveAttribute('data-status', 'SUBMITTED');
  await expect(page.getByTestId('proj-asof')).toContainText(READ);
  const posts = sent(page, /\/proj\/projects\/\d+/);
  // withdrawing asks why on the page; too short is said and not sent
  await page.getByTestId('proj-withdraw').click();
  await page.getByTestId('proj-reason').fill('no');
  await page.getByTestId('proj-reason-go').click();
  await expect(page.getByTestId('proj-reason-error')).toBeVisible();
  expect(posts).toEqual([]);
  await page.getByTestId('proj-reason').fill('The client changed the school plot');
  await page.getByTestId('proj-reason-go').click();
  await expect(page.getByTestId('project')).toHaveAttribute('data-status', 'DRAFT');
  // the milestones tab in the address; an empty milestone said first
  await page.getByTestId('tab-milestones').click();
  await expect(page).toHaveURL(/tab=milestones/);
  await page.reload();
  await expect(page.getByTestId('tab-milestones')).toHaveAttribute('aria-selected', 'true');
  const msPosts = sent(page, /\/proj\/.*milestones/);
  await page.getByTestId('ms-save').click();
  await expect(page.getByTestId('ms-error')).toBeVisible();
  expect(msPosts).toEqual([]);
  await page.getByTestId('ms-code').fill('M1'); await page.getByTestId('ms-name').fill('Foundation complete'); await page.getByTestId('ms-date').fill('2027-03-31');
  await page.getByTestId('ms-save').click();
  await expect(page.getByTestId('ms-M1')).toBeVisible();
  await everySize(page, page.getByTestId('project'), 'p304-after', { selector: TARGETS });
  // deleting the draft is asked first with its code
  const dels = sent(page, /\/proj\/projects\/\d+$/, ['DELETE']);
  const no = answer(page, false); await page.getByTestId('proj-delete').click();
  expect(await no).toContain(`P304${run}-SET`);
  expect(dels).toEqual([]);
  expect(errors).toEqual([]);
  const pm = await open(browser, info, g.c, 'PM', g.U('pm'), `/proj/project?id=${g.setupProject}`);
  await expect(pm.page.getByTestId('project')).toBeVisible();
  await expect(pm.page.getByTestId('proj-delete')).toHaveCount(0);
  await denied(browser, info, g.c, 'EST', g.U('est'), `/proj/project?id=${g.setupProject}`, 'proj.project.view');
});

test('FR-145 P305 Project Setup Wizard: Next says what the step needs and links the field, the draft restored and cleared only when asked, denied to PM', async ({ browser, request }, info) => {
  const g = await estProjSeed(request, `P305${run}`);
  const { page } = await open(browser, info, g.c, 'PCMGR', g.U('pcm'), '/proj/wizard');
  const errors = watch(page);
  await viaMenu(page, '/proj/wizard');
  const posts = sent(page, /\/proj\/projects/);
  await page.getByTestId('wiz-next').click();
  await expect(page.getByTestId('wiz-step-problems')).toBeVisible();
  await page.getByTestId('wiz-step-problems').getByRole('link').first().click();
  await expect(page.locator('#wz-code')).toBeFocused();
  expect(posts).toEqual([]);
  await page.getByTestId('wz-code').fill(`W${run}`); await page.getByTestId('wz-name').fill('Riverside college block');
  await everySize(page, page.getByTestId('wizard'), 'p305-after', { selector: TARGETS });
  // the draft kept in this browser: restored on reload, cleared only when asked
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.getByTestId('wiz-restored')).toBeVisible();
  await expect(page.getByTestId('wz-code')).toHaveValue(`W${run}`);
  const no = answer(page, false); await page.getByTestId('wiz-start-again').click(); await no;
  await expect(page.getByTestId('wz-code')).toHaveValue(`W${run}`);
  const yes = answer(page, true); await page.getByTestId('wiz-start-again').click(); await yes;
  await expect(page.getByTestId('wz-code')).toHaveValue('');
  expect(posts).toEqual([]);
  expect(errors).toEqual([]);
  await denied(browser, info, g.c, 'PM', g.U('pm'), '/proj/wizard', 'proj.project.create');
});

test('FR-146 P306 Project from Award: the code, the name and half a clause said first, creating asked first with what is copied, the pack opened, denied to PM', async ({ browser, request }, info) => {
  const g = await estProjSeed(request, `P306${run}`);
  const { page } = await open(browser, info, g.c, 'PCMGR', g.U('pcm'), `/proj/from-award?tenderId=${g.tenders.open}`);
  const errors = watch(page);
  await viaMenu(page, '/proj/from-award');
  await expect(page.getByTestId('fa-asof')).toContainText(READ);
  await expect(page.getByTestId('fa-value')).toContainText('9,72,00,000.00');
  const posts = sent(page, /\/proj\/projects\/from-award/);
  await page.getByTestId('fa-code').fill('X');
  await page.getByTestId('bl-add-clause').click(); await page.getByTestId('bl-clause-title-0').fill('Liquidated damages');
  await page.getByTestId('fa-create').click();
  await expect(page.getByTestId('fa-error')).toBeVisible();
  await expect(page.getByTestId('fa-error').getByRole('link')).toHaveCount(2);
  await page.getByTestId('fa-error').getByRole('link').nth(1).click();
  await expect(page.locator('#bl-clause-summary-0')).toBeFocused();
  await expect(page.getByTestId('bl-clause-title-0')).toHaveValue('Liquidated damages');
  expect(posts).toEqual([]);
  await page.getByTestId('fa-code').fill(`P306${run}-NX`);
  await page.getByTestId('bl-clause-summary-0').fill('0.05 % of the contract value per day, capped at 10 %');
  await everySize(page, page.getByTestId('from-award'), 'p306-after', { selector: TARGETS });
  const no = answer(page, false); await page.getByTestId('fa-create').click();
  expect(await no).toMatch(new RegExp(`P306${run}-NX.*3`));
  expect(posts).toEqual([]);
  const yes = answer(page, true); await page.getByTestId('fa-create').click(); await yes;
  await expect(page.getByTestId('baseline-pack')).toHaveAttribute('data-status', 'DRAFT', { timeout: 20_000 });
  expect(posts.length).toBe(1);
  expect(errors).toEqual([]);
  await denied(browser, info, g.c, 'PM', g.U('pm'), '/proj/from-award', 'proj.project.create');
});

test('FR-147 P307 Baseline Packs: the server\'s packs, the list state in the address, the links by right, denied to QS', async ({ browser, request }, info) => {
  const g = await estProjSeed(request, `P307${run}`);
  const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), '/proj/baseline-packs');
  const errors = watch(page);
  await viaMenu(page, '/proj/baseline-packs');
  const x = await api(request, g.c, 'PM', g.U('pm'), 'get', `/proj/baseline-packs/${g.pack}`);
  await expect(page.getByTestId('baseline-packs')).toContainText(x.docNo);
  await expect(page.getByTestId('packs-links')).toBeVisible();
  await everySize(page, page.getByTestId('baseline-packs'), 'p307-after', { selector: TARGETS });
  const search = page.getByRole('searchbox').first();
  await search.fill(x.docNo); await search.press('Enter');
  await expect(page).toHaveURL(new RegExp(encodeURIComponent(x.docNo).replace(/[-/]/g, '.')));
  await page.reload();
  await expect(page.getByRole('searchbox').first()).toHaveValue(x.docNo);
  // the pack opens from the list (the page is not in the menu)
  await notInMenu(page, '/proj/baseline-pack');
  await page.getByRole('link', { name: x.docNo }).first().click();
  await expect(page.getByTestId('baseline-pack')).toHaveAttribute('data-status', 'APPROVED');
  expect(errors).toEqual([]);
  await denied(browser, info, g.c, 'QS', g.U('qs'), '/proj/baseline-packs', 'proj.baseline_pack.view');
});

test('FR-148 P308 Baseline Pack: signed off in India time, correcting asks why on the page, half a clause and a meeting without attendees said first, deleting asked, denied to QS', async ({ browser, request }, info) => {
  const g = await estProjSeed(request, `P308${run}`);
  const draft = (await api(request, g.c, 'PCMGR', g.U('pcm'), 'post', '/proj/projects/from-award', packBody(g, `P308${run}-NX`))).pack.id;
  // the signed-off pack: the project director corrects it with a reason asked on the page
  const { page } = await open(browser, info, g.c, 'PD', g.U('pd'), `/proj/baseline-pack?id=${g.pack}`);
  const errors = watch(page);
  await expect(page.getByTestId('pack-asof')).toContainText(READ);
  await expect(page.getByTestId('pack-signed')).toContainText(IST);
  const posts = sent(page, /\/proj\/baseline-packs/);
  await page.getByTestId('pack-amend').click();
  await page.getByTestId('pack-reason').fill('no');
  await page.getByTestId('pack-reason-go').click();
  await expect(page.getByTestId('pack-reason-error')).toBeVisible();
  expect(posts).toEqual([]);
  await page.getByTestId('pack-reason-close').click();
  await expect(page.getByTestId('pack-reason-form')).toHaveCount(0);
  // the tab in the address
  await page.getByTestId('tab-approvals').click();
  await expect(page).toHaveURL(/tab=approvals/);
  await page.reload();
  await expect(page.getByTestId('tab-approvals')).toHaveAttribute('aria-selected', 'true');
  await everySize(page, page.getByTestId('baseline-pack'), 'p308-after', { selector: TARGETS });
  expect(errors).toEqual([]);
  // the draft: half a clause said first; deleting asked
  const pcm = await open(browser, info, g.c, 'PCMGR', g.U('pcm'), `/proj/baseline-pack?id=${draft}`);
  const pcmErrors = watch(pcm.page);
  const pcmPosts = sent(pcm.page, /\/proj\/baseline-packs/);
  await pcm.page.getByTestId('pack-edit').click();
  await pcm.page.getByTestId('bl-add-clause').click(); await pcm.page.getByTestId('bl-clause-summary-0').fill('Paid within 30 days of the bill');
  await pcm.page.getByTestId('pack-clauses-save').click();
  await expect(pcm.page.getByTestId('pack-clauses-error')).toBeVisible();
  await pcm.page.getByTestId('pack-clauses-error').getByRole('link').first().click();
  await expect(pcm.page.locator('#bl-clause-title-0')).toBeFocused();
  expect(pcmPosts).toEqual([]);
  const no = answer(pcm.page, false); await pcm.page.getByTestId('pack-delete').click();
  expect(await no).toMatch(/BLP|-/);
  expect(pcmPosts).toEqual([]);
  expect(pcmErrors).toEqual([]);
  // the handover meeting by the project manager: no attendee said first
  const pm = await open(browser, info, g.c, 'PM', g.U('pm'), `/proj/baseline-pack?id=${draft}&tab=handover`);
  const pmPosts = sent(pm.page, /\/proj\/.*meetings/);
  await pm.page.getByTestId('pack-add-meeting').click();
  await pm.page.getByTestId('meeting-save').click();
  await expect(pm.page.getByTestId('meeting-error')).toBeVisible();
  await pm.page.getByTestId('meeting-error').getByRole('link').first().click();
  await expect(pm.page.locator('#att-name-0')).toBeFocused();
  expect(pmPosts).toEqual([]);
  await denied(browser, info, g.c, 'QS', g.U('qs'), `/proj/baseline-pack?id=${g.pack}`, 'proj.baseline_pack.view');
});

test('FR-149 P309 Baseline vs Current: the project in the address, the baseline the server\'s by section, the table labelled, denied to QS', async ({ browser, request }, info) => {
  const g = await estProjSeed(request, `P309${run}`);
  const { page } = await open(browser, info, g.c, 'PD', g.U('pd'), '/proj/baseline-compare');
  const errors = watch(page);
  await viaMenu(page, '/proj/baseline-compare');
  await page.getByTestId('cmp-project').selectOption(String(g.awardProject));
  await expect(page).toHaveURL(new RegExp(`projectId=${g.awardProject}`));
  await expect(page.getByTestId('cmp-asof')).toContainText(READ);
  await expect(page.getByRole('region', { name: /baseline/i }).first()).toBeVisible();
  const r = await api(request, g.c, 'PD', g.U('pd'), 'get', `/proj/baseline-report?projectId=${g.awardProject}`, undefined, false).then((x) => x.json()).catch(() => null);
  await expect(page.getByTestId('cmp-sections').locator('li')).toHaveCount(r?.data?.sections?.length ?? 2);
  await expect(page.getByTestId('cmp-links')).toBeVisible();
  await everySize(page, page.getByTestId('baseline-compare'), 'p309-after', { selector: TARGETS });
  await page.reload();
  await expect(page.getByTestId('cmp-project')).toHaveValue(String(g.awardProject));
  await expect(page.getByTestId('cmp-table')).toBeVisible();
  expect(errors).toEqual([]);
  await denied(browser, info, g.c, 'QS', g.U('qs'), `/proj/baseline-compare?projectId=${g.awardProject}`, 'proj.baseline_pack.view');
});

test('FR-150 P310 WBS Editor: a node said first, balancing and deleting asked, the tab in the address, Excel with its file, read-only for SE, denied to BD', async ({ browser, request }, info) => {
  const g = await estProjSeed(request, `P310${run}`);
  const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/proj/wbs?projectId=${g.wbs.a}`);
  const errors = watch(page);
  await viaMenu(page, '/proj/wbs');
  await expect(page.getByTestId('wbs-asof')).toContainText(READ);
  await expect(page.locator('[data-testid="wbs-row"][data-code="2.1"]')).toBeVisible();
  const posts = sent(page, /\/proj\/wbs/);
  // a node without a name and a weight above 100: said, linked, kept, nothing sent
  await page.getByTestId('wbs-add-root').click();
  await page.getByTestId('wbs-f-weight').fill('120');
  await page.getByTestId('wbs-f-save').click();
  await expect(page.getByTestId('wbs-node-error')).toBeVisible();
  await page.getByTestId('wbs-node-error').getByRole('link').first().click();
  await expect(page.locator('#wbs-f-name')).toBeFocused();
  await expect(page.getByTestId('wbs-f-weight')).toHaveValue('120');
  expect(posts).toEqual([]);
  // balancing and deleting asked first
  const no = answer(page, false); await page.getByTestId('wbs-normalise').click(); await no;
  const no2 = answer(page, false); await page.getByTestId('wbs-delete-2.1').click();
  expect(await no2).toContain('2.1');
  expect(posts).toEqual([]);
  // Excel downloads with its name
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('wbs-xlsx').click()]);
  expect(dl.suggestedFilename()).toMatch(/\.xlsx$/);
  await everySize(page, page.getByTestId('wbs'), 'p310-after', { selector: TARGETS });
  // the tab in the address
  await page.getByTestId('tab-versions').click();
  await expect(page).toHaveURL(/tab=versions/);
  await page.reload();
  await expect(page.getByTestId('tab-versions')).toHaveAttribute('aria-selected', 'true');
  expect(errors).toEqual([]);
  const se = await open(browser, info, g.c, 'SE', g.U('se'), `/proj/wbs?projectId=${g.wbs.a}`);
  await expect(se.page.getByTestId('wbs-tree')).toBeVisible();
  await expect(se.page.getByTestId('wbs-add-root')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/proj/wbs?projectId=${g.wbs.a}`, 'proj.wbs.view');
});
