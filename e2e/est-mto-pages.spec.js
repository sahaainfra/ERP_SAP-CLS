import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, everySize, open, watch } from './cls-page-helpers.js';
import { estSeed } from './est-seed.js';

// Development-header mode (port 3100; ff.est.p0901 and ff.est.p0902 are on in test). The CLS checks of P291 Import Client BOQ, P292 Version Comparison, P293 Resource Summary, P294 Take-off Sheets, P295 Take-off Sheet,
// P296 Bar Bending Schedules, P297 BBS Editor, P298 BBS Summary by Diameter, P299 Revision Delta Report and P300 Material Requirement Explosion: each figure and count the server's own (the take-off, bending and
// explosion figures those of the golden case of e2e/mto.spec.js and tests/fixtures/bbs.golden.json), the state of each page in the address (kept on reload and Back), every form's problems said before anything is
// sent with the values kept, sending asked first, reasons asked on the page, India time, the hidden pages reached from their parent and not the menu, a role that reads only, a role that may not open the page,
// and three sizes. Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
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
const n3 = (v) => String(Number(v));

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(240_000); });

test('FR-131 P291 Import Client BOQ: what is missing said first, the server\'s problems in the summary, adding asked first, the estimate in the address, denied to QS', async ({ browser, request }, info) => {
  const g = await estSeed(request, `P291${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, `/est/import?id=${g.estimates.empty}`);
  const errors = watch(page);
  await viaMenu(page, '/est/import');
  await expect(page.getByTestId('imp-asof')).toContainText(READ);
  await expect(page.getByTestId('imp-has')).toContainText('0');
  const posts = sent(page, /\/est\/estimates\/\d+\/boq/);
  // nothing pasted: said, linked to the field, nothing sent
  await page.getByTestId('imp-check').click();
  await expect(page.getByTestId('imp-error')).toContainText("Paste the rows of the client's BOQ");
  await page.getByTestId('imp-error').getByRole('link').first().click();
  await expect(page.locator('#imp-rows')).toBeFocused();
  expect(posts).toEqual([]);
  // an item number twice: the server's problem in the summary, the paste kept
  const twice = 'A\tEarthwork\tA.1\tExcavation in foundations\tCUM\t1200\t450\nA\tEarthwork\tA.1\tBackfilling\tCUM\t300\t120';
  await page.getByTestId('imp-text').fill(twice);
  await page.getByTestId('imp-check').click();
  await expect(page.getByTestId('imp-error')).toContainText(/problem/i);
  await expect(page.getByTestId('imp-text')).toHaveValue(twice);
  await expect(page.getByTestId('imp-commit')).toBeDisabled();
  // the right rows: checked, then adding asked first
  await page.getByTestId('imp-text').fill('A\tEarthwork\tA.1\tExcavation in foundations\tCUM\t1200\t450\nA\tEarthwork\tA.2\tBackfilling\tCUM\t300\t120');
  await expect(page.getByTestId('imp-check-first')).toBeVisible();
  await page.getByTestId('imp-check').click();
  await expect(page.getByTestId('imp-ok')).toContainText('2');
  await expect(page.getByTestId('imp-preview').locator('tbody tr')).toHaveCount(2);
  await everySize(page, page.getByTestId('boq-import'), 'p291-after', { selector: TARGETS });
  const before = posts.length;
  const asked = answer(page, false); await page.getByTestId('imp-commit').click();
  expect(await asked).toMatch(/Add 2 rows to EST-\d+\/v1/);
  expect(posts.length).toBe(before);
  const yes = answer(page, true); await page.getByTestId('imp-commit').click(); await yes;
  await expect(page.getByTestId('imp-done')).toContainText('2');
  expect((await api(request, g.c, 'EST', g.u.est, 'get', `/est/estimates/${g.estimates.empty}`)).items.map((x) => x.itemNo)).toEqual(['A.1', 'A.2']);
  // the estimate in the address
  await page.reload();
  await expect(page.getByTestId('imp-estimate')).toHaveValue(String(g.estimates.empty));
  await expect(page.getByTestId('imp-has')).toContainText('2');
  expect(errors).toEqual([]);
  await denied(browser, info, g.c, 'QS', g.u.qs, '/est/import', 'est.estimate.import');
});

test('FR-132 P292 Version Comparison: the changes and counts the server\'s, said in words, the versions and "only changes" in the address, the same version twice said and not asked, denied', async ({ browser, request }, info) => {
  const g = await estSeed(request, `P292${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, `/est/compare?id=${g.estimates.v1}&with=${g.estimates.v2}`);
  const errors = watch(page);
  await viaMenu(page, '/est/compare');
  const c = await api(request, g.c, 'EST', g.u.est, 'get', `/est/estimates/${g.estimates.v1}/compare?with=${g.estimates.v2}`);
  await expect(page.getByTestId('cmp-asof')).toContainText(READ);
  await expect(page.getByTestId('cmp-row-A.1')).toHaveAttribute('data-change', 'CHANGED');
  await expect(page.getByTestId('cmp-row-A.1')).toContainText('Changed');
  await expect(page.getByTestId('cmp-row-C.1')).toHaveAttribute('data-change', 'ADDED');
  await expect(page.getByTestId('cmp-row-B.1')).toHaveCount(0);
  for (const r of c.rows.filter((x) => x.change !== 'SAME')) await expect(page.getByTestId(`cmp-amount-${r.itemNo}`)).toHaveText(Number(r.delta.amount) > 0 ? `+${r.delta.amount}` : String(r.delta.amount));
  await expect(page.getByTestId('cmp-counts')).toContainText(String(c.counts.changed));
  await expect(page.getByTestId('cmp-delta-selling')).toContainText(String(c.totals.delta.selling));
  await everySize(page, page.getByTestId('compare'), 'p292-after', { selector: TARGETS });
  // every item: in the address, kept on reload
  await page.getByTestId('cmp-only').uncheck();
  await expect(page).toHaveURL(/all=1/);
  await page.reload();
  await expect(page.getByTestId('cmp-row-B.1')).toHaveAttribute('data-change', 'SAME');
  await expect(page.getByTestId('cmp-only')).not.toBeChecked();
  // the same version twice: said, not asked
  const gets = sent(page, /\/api\/v1\/est\/estimates\/\d+\/compare/, ['GET']);
  await page.goto(`/est/compare?id=${g.estimates.v1}&with=${g.estimates.v1}`);
  await expect(page.getByTestId('cmp-same')).toHaveText('Choose two different versions to compare');
  expect(gets).toEqual([]);
  expect(errors).toEqual([]);
  await denied(browser, info, g.c, 'EMP', `${g.u.est}-emp`, '/est/compare', 'est.estimate.view');
});

test('FR-133 P293 Resource Summary: the headline figures and the rows the server\'s, the estimate and kind in the address, no resources told apart from zero, denied', async ({ browser, request }, info) => {
  const g = await estSeed(request, `P293${run}`);
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, `/est/resources?id=${g.estimates.v1}`);
  const errors = watch(page);
  await viaMenu(page, '/est/resources');
  const r = await api(request, g.c, 'EST', g.u.est, 'get', `/est/estimates/${g.estimates.v1}/resources`);
  // cement 100 CUM x 0.4 = 40 MT; steel 10 MT x 1.02 = 10.2 MT; labour 100 x 0.5 = 50 man-days; plant 10 x 6 = 60 hours
  expect([r.headline.cementMt, r.headline.steelMt, r.headline.labourManDays, r.headline.plantHours].map(n3)).toEqual(['40', '10.2', '50', '60']);
  await expect(page.getByTestId('res-cement')).toHaveText('40 MT');
  await expect(page.getByTestId('res-steel')).toHaveText('10.2 MT');
  await expect(page.getByTestId('res-labour')).toContainText('50');
  await expect(page.getByTestId('res-plant')).toContainText('60');
  await expect(page.getByTestId('res-row')).toHaveCount(r.rows.length);
  await expect(page.getByTestId('res-asof')).toContainText(READ);
  await everySize(page, page.getByTestId('resources'), 'p293-after', { selector: TARGETS });
  await page.getByTestId('res-type').selectOption('LABOUR');
  await expect(page).toHaveURL(/type=LABOUR/);
  const lab = await api(request, g.c, 'EST', g.u.est, 'get', `/est/estimates/${g.estimates.v1}/resources?type=LABOUR`);
  await expect(page.getByTestId('res-row')).toHaveCount(lab.rows.length);
  await page.reload();
  await expect(page.getByTestId('res-type')).toHaveValue('LABOUR');
  await expect(page.getByTestId('res-row')).toHaveCount(lab.rows.length);
  // an estimate without items: "no resources", not a table of zeros
  await page.goto(`/est/resources?id=${g.estimates.empty}`);
  await expect(page.getByTestId('res-none')).toBeVisible();
  await expect(page.getByTestId('res-table')).toHaveCount(0);
  expect(errors).toEqual([]);
  await denied(browser, info, g.c, 'EMP', `${g.u.est}-emp`, '/est/resources', 'est.estimate.view');
});

test('FR-134 P294 Take-off Sheets: rows the server\'s count, the search in the address kept on reload and Back, links by right, denied', async ({ browser, request }, info) => {
  const g = await estSeed(request, `P294${run}`);
  const { page } = await open(browser, info, g.c, 'QS', g.u.qs, '/est/takeoffs');
  const errors = watch(page);
  await viaMenu(page, '/est/takeoffs');
  const all = (await meta(request, g.c, 'QS', g.u.qs, '/est/takeoffs?page=1&pageSize=25')).total;
  await expect(listRows(page, 'takeoffs')).toHaveCount(all);
  await expect(page.getByTestId('takeoffs-links')).toContainText('Bar Bending Schedules');
  await everySize(page, page.getByTestId('takeoffs'), 'p294-after', { selector: TARGETS });
  const search = page.getByRole('searchbox').first();
  await search.fill('Tower');
  await expect(page).toHaveURL(/q=Tower/);
  await page.reload();
  await expect(search).toHaveValue('Tower');
  const some = (await meta(request, g.c, 'QS', g.u.qs, '/est/takeoffs?page=1&pageSize=25&q=Tower')).total;
  await expect(listRows(page, 'takeoffs')).toHaveCount(some);
  await listRows(page, 'takeoffs').first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/est\/takeoff\?id=\d+/);
  await page.goBack();
  await expect(page).toHaveURL(/q=Tower/);
  expect(errors).toEqual([]);
  await denied(browser, info, g.c, 'EMP', `${g.u.qs}-emp`, '/est/takeoffs', 'est.takeoff.view');
});

test('FR-135 P295 Take-off Sheet: header and lines checked first, named by line and field, values kept; the golden quantities; sending asked first; withdraw on the page; read only for the design lead; denied', async ({ browser, request }, info) => {
  const g = await estSeed(request, `P295${run}`);
  // the new sheet: the header checked first
  const { page } = await open(browser, info, g.c, 'QS', g.u.qs, '/est/takeoff?new=1');
  const errors = watch(page);
  await notInMenu(page, '/est/takeoff');
  const posts = sent(page, /\/est\/takeoffs/);
  await page.getByTestId('to-title').fill('To');
  await page.getByTestId('to-create').click();
  await expect(page.getByTestId('to-error')).toContainText('Give a title of at least 3 characters');
  await expect(page.getByTestId('to-error')).toContainText('Give the drawing number');
  await expect(page.getByTestId('to-error')).toContainText('Choose the project');
  expect(posts).toEqual([]);
  await expect(page.getByTestId('to-title')).toHaveValue('To');
  // the draft revision R1: the measured quantities as the golden case
  await page.goto(`/est/takeoff?id=${g.takeoffs.r1}`);
  await expect(page.getByTestId('takeoff')).toHaveAttribute('data-status', 'DRAFT');
  await expect(page.getByTestId('to-qty-0')).toHaveText('1.728'); await expect(page.getByTestId('to-qty-1')).toHaveText('5.4');
  await expect(page.getByTestId('to-items')).toContainText('7.128');
  await expect(page.getByTestId('to-asof')).toContainText(READ);
  await everySize(page, page.getByTestId('takeoff'), 'p295-after', { selector: TARGETS });
  // a line without description and length, a deduction above the measured: said by line and field, linked to the cell, nothing sent
  await page.getByTestId('to-desc-1').fill('');
  await page.getByTestId('to-length-1').fill('');
  await page.getByTestId('to-ded-0').fill('2');
  await page.getByTestId('to-save').click();
  const box = page.getByTestId('to-error');
  await expect(box).toContainText('Line 2 (B.1), Description: Describe the line');
  await expect(box).toContainText('Line 2 (B.1), Length: Give this dimension, 0 or more');
  await expect(box).toContainText('Line 1 (B.1), Deduct: The deductions are more than the measured quantity');
  await box.getByRole('link', { name: /Line 2 \(B\.1\), Length/ }).click();
  await expect(page.locator('#to-length-1')).toBeFocused();
  expect(posts).toEqual([]);
  await expect(page.getByTestId('to-ded-0')).toHaveValue('2');
  // corrected: saved once, the server's quantities
  await page.getByTestId('to-desc-1').fill('Beams B1'); await page.getByTestId('to-length-1').fill('5'); await page.getByTestId('to-ded-0').fill('0');
  await page.getByTestId('to-save').click();
  await expect(page.getByTestId('to-note')).toBeVisible();
  expect(posts.filter((p) => p.startsWith('PUT')).length).toBe(1);
  expect((await api(request, g.c, 'QS', g.u.qs, 'get', `/est/takeoffs/${g.takeoffs.r1}`)).items[0].qty).toBe('7.128');
  // sending asked first; withdraw asks its reason on the page
  const no = answer(page, false); await page.getByTestId('to-submit').click();
  expect(await no).toMatch(/Send TO-\d+ R1 to the checker with 2 lines/);
  await expect(page.getByTestId('takeoff')).toHaveAttribute('data-status', 'DRAFT');
  const yes = answer(page, true); await page.getByTestId('to-submit').click(); await yes;
  await expect(page.getByTestId('takeoff')).toHaveAttribute('data-status', 'SUBMITTED');
  await page.getByTestId('to-withdraw').click();
  await page.getByTestId('to-reason').fill('oops');
  await page.getByTestId('to-reason-go').click();
  await expect(page.getByTestId('to-reason-error')).toHaveText('Say why (at least 5 characters)');
  await page.getByTestId('to-reason').fill('the beams of grid A3 are missing');
  await page.getByTestId('to-reason-go').click();
  await expect(page.getByTestId('takeoff')).not.toHaveAttribute('data-status', 'SUBMITTED');
  expect(errors).toEqual([]);
  // the design lead reads the released revision: no editing
  const des = await open(browser, info, g.c, 'DESIGN', g.u.des, `/est/takeoff?id=${g.takeoffs.r0}`);
  await expect(des.page.getByTestId('takeoff')).toHaveAttribute('data-status', 'APPROVED');
  await expect(des.page.getByTestId('to-desc-0')).toBeDisabled();
  await expect(des.page.getByTestId('to-save')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', `${g.u.qs}-emp`, `/est/takeoff?id=${g.takeoffs.r0}`, 'est.takeoff.view');
});

test('FR-136 P296 Bar Bending Schedules: rows the server\'s count, the search in the address kept on reload and Back, links by right, denied', async ({ browser, request }, info) => {
  const g = await estSeed(request, `P296${run}`);
  const { page } = await open(browser, info, g.c, 'QS', g.u.qs, '/est/bbs');
  const errors = watch(page);
  await viaMenu(page, '/est/bbs');
  const all = (await meta(request, g.c, 'QS', g.u.qs, '/est/bbs?page=1&pageSize=25')).total;
  await expect(listRows(page, 'bbs-list')).toHaveCount(all);
  await expect(page.getByTestId('bbs-list-links')).toContainText('BBS Summary by Diameter');
  await everySize(page, page.getByTestId('bbs-list'), 'p296-after', { selector: TARGETS });
  const search = page.getByRole('searchbox').first();
  await search.fill('Columns');
  await expect(page).toHaveURL(/q=Columns/);
  await page.reload();
  await expect(search).toHaveValue('Columns');
  const some = (await meta(request, g.c, 'QS', g.u.qs, '/est/bbs?page=1&pageSize=25&q=Columns')).total;
  await expect(listRows(page, 'bbs-list')).toHaveCount(some);
  await listRows(page, 'bbs-list').first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/est\/bbs\/sheet\?id=\d+/);
  await page.goBack();
  await expect(page).toHaveURL(/q=Columns/);
  expect(errors).toEqual([]);
  await denied(browser, info, g.c, 'EMP', `${g.u.qs}-emp`, '/est/bbs', 'est.bb.view');
});

test('FR-137 P297 BBS Editor: the released weights the golden case; marks checked first by mark and field; a mark not worked out said in words; sending asked first; read only for the design lead; denied', async ({ browser, request }, info) => {
  const g = await estSeed(request, `P297${run}`);
  const { page } = await open(browser, info, g.c, 'QS', g.u.qs, `/est/bbs/sheet?id=${g.bbs.released}`);
  const errors = watch(page);
  await notInMenu(page, '/est/bbs/sheet');
  const x = await api(request, g.c, 'QS', g.u.qs, 'get', `/est/bbs/${g.bbs.released}`);
  expect(n3(x.weightKg)).toBe('551.902');
  await expect(page.getByTestId('bbs-weight')).toContainText('551.902');
  for (const d of x.byDia) await expect(page.getByTestId(`bbs-dia-row-${d.dia}`)).toContainText(n3(d.weightKg));
  await expect(page.getByTestId('bbs-cut-1')).toHaveText('1.612'); await expect(page.getByTestId('bbs-w-0')).toHaveText('532.8');
  await expect(page.getByTestId('bbs-asof')).toContainText(READ);
  await expect(page.getByTestId('bbs-save')).toHaveCount(0);
  // the draft schedule: a stirrup without its b, a mark twice
  await page.goto(`/est/bbs/sheet?id=${g.bbs.draft}`);
  await expect(page.getByTestId('bbs-no-lines')).toBeVisible();
  const puts = sent(page, /\/est\/bbs\/\d+\/lines/);
  await page.getByTestId('bbs-add').click(); await page.getByTestId('bbs-add').click();
  await page.getByTestId('bbs-mark-0').fill('S1'); await page.getByTestId('bbs-dia-0').selectOption('8'); await page.getByTestId('bbs-shape-0').selectOption('51'); await page.getByTestId('bbs-a-0').fill('0.3'); await page.getByTestId('bbs-members-0').fill('30');
  await expect(page.getByTestId('bbs-pending-0')).toHaveText('Not worked out: give b');
  await page.getByTestId('bbs-mark-1').fill('S1'); await page.getByTestId('bbs-a-1').fill('6');
  await page.getByTestId('bbs-save').click();
  const box = page.getByTestId('bbs-error');
  await expect(box).toContainText('Line 1 (S1), Length b (m): Give this length of the shape (0 to 100 m)');
  await expect(box).toContainText('Line 2 (S1), Bar mark: This bar mark is used twice for the member');
  await box.getByRole('link', { name: /Length b/ }).click();
  await expect(page.locator('#bbs-b-0')).toBeFocused();
  expect(puts).toEqual([]);
  await page.getByTestId('bbs-b-0').fill('0.45'); await page.getByTestId('bbs-mark-1').fill('B1');
  await expect(page.getByTestId('bbs-cut-0')).toHaveText('1.612');
  await page.getByTestId('bbs-save').click();
  await expect(page.getByTestId('bbs-note')).toBeVisible();
  expect(puts.length).toBe(1);
  const saved = await api(request, g.c, 'QS', g.u.qs, 'get', `/est/bbs/${g.bbs.draft}`);
  await expect(page.getByTestId('bbs-weight')).toContainText(n3(saved.weightKg));
  await everySize(page, page.getByTestId('bbs'), 'p297-after', { selector: TARGETS });
  const no = answer(page, false); await page.getByTestId('bbs-submit').click();
  expect(await no).toMatch(/Send BBS-\d+ R0 to the checker: 2 bar marks/);
  await expect(page.getByTestId('bbs')).toHaveAttribute('data-status', 'DRAFT');
  expect(errors).toEqual([]);
  const des = await open(browser, info, g.c, 'DESIGN', g.u.des, `/est/bbs/sheet?id=${g.bbs.released}`);
  await expect(des.page.getByTestId('bbs-mark-0')).toBeDisabled();
  await expect(des.page.getByTestId('bbs-save')).toHaveCount(0);
  await denied(browser, info, g.c, 'EMP', `${g.u.qs}-emp`, `/est/bbs/sheet?id=${g.bbs.released}`, 'est.bb.view');
});

test('FR-138 P298 BBS Summary by Diameter: the totals the server\'s and the golden case, the project in the address, no released schedule told apart from zero, denied', async ({ browser, request }, info) => {
  const g = await estSeed(request, `P298${run}`);
  const { page } = await open(browser, info, g.c, 'QS', g.u.qs, `/est/bbs-summary?projectId=${g.project}`);
  const errors = watch(page);
  await viaMenu(page, '/est/bbs-summary');
  const s = await api(request, g.c, 'QS', g.u.qs, 'get', `/est/bbs-summary?projectId=${g.project}`);
  expect(n3(s.totalKg)).toBe('551.902');
  await expect(page.getByTestId('bsum-total')).toContainText('551.902');
  await expect(page.getByTestId('bsum-total-row')).toContainText('551.902');
  for (const d of s.rows) await expect(page.getByTestId(`bsum-${d.dia}`)).toContainText(n3(d.weightKg));
  await expect(page.getByTestId('bsum-12')).toContainText('532.8'); await expect(page.getByTestId('bsum-8')).toContainText('19.102');
  await expect(page.getByTestId('bsum-count')).toHaveText(String(s.schedules.length));
  await expect(page.getByTestId('bsum-asof')).toContainText(READ);
  await everySize(page, page.getByTestId('bbs-summary'), 'p298-after', { selector: TARGETS });
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`projectId=${g.project}`));
  await expect(page.getByTestId('bsum-total')).toContainText('551.902');
  // the draft schedule alone: no released schedule, said as such
  await page.goto(`/est/bbs-summary?bbsId=${g.bbs.draft}`);
  await expect(page.getByTestId('bsum-none')).toBeVisible();
  await expect(page.getByTestId('bsum-table')).toHaveCount(0);
  await page.getByTestId('bsum-all').click();
  await expect(page).not.toHaveURL(/bbsId=/);
  expect(errors).toEqual([]);
  await denied(browser, info, g.c, 'EMP', `${g.u.qs}-emp`, '/est/bbs-summary', 'est.bb.view');
});

test('FR-139 P299 Revision Delta Report: the changes and counts the server\'s, the scope said, the first release said, denied', async ({ browser, request }, info) => {
  const g = await estSeed(request, `P299${run}`);
  const { page } = await open(browser, info, g.c, 'QS', g.u.qs, `/est/mto-delta?kind=takeoff&id=${g.takeoffs.r1}`);
  const errors = watch(page);
  await viaMenu(page, '/est/mto-delta');
  const d = await api(request, g.c, 'QS', g.u.qs, 'get', `/est/takeoffs/${g.takeoffs.r1}/delta`);
  await expect(page.getByTestId('delta-row-B.1')).toHaveAttribute('data-change', 'CHANGED');
  await expect(page.getByTestId('delta-row-B.1')).toContainText('Changed');
  await expect(page.getByTestId('delta-d-B.1')).toHaveText('+1.35');
  for (const k of ['added', 'removed', 'changed', 'same']) await expect(page.getByTestId(`delta-${k}`)).toHaveText(String(d.counts[k]));
  await expect(page.getByTestId('delta-head')).toContainText('drawing revision B');
  await expect(page.getByTestId('delta-scope')).toContainText('previous released revision');
  await expect(page.getByTestId('delta-asof')).toContainText(READ);
  await everySize(page, page.getByTestId('mto-delta'), 'p299-after', { selector: TARGETS });
  await page.goto(`/est/mto-delta?kind=takeoff&id=${g.takeoffs.r0}`);
  await expect(page.getByTestId('delta-head')).toContainText('the first release');
  await page.goto(`/est/mto-delta?kind=bbs&id=${g.bbs.released}`);
  await expect(page.getByTestId('delta-scope')).toContainText('By bar mark');
  expect(errors).toEqual([]);
  await denied(browser, info, g.c, 'EMP', `${g.u.qs}-emp`, '/est/mto-delta', 'est.takeoff.view');
});

test('FR-140 P300 Material Requirement Explosion: the quantities the server\'s and the golden case, stored or live said, denied', async ({ browser, request }, info) => {
  const g = await estSeed(request, `P300${run}`);
  const { page } = await open(browser, info, g.c, 'QS', g.u.qs, `/est/mto-explosion?kind=takeoff&id=${g.takeoffs.r0}`);
  const errors = watch(page);
  await viaMenu(page, '/est/mto-explosion');
  const r = await api(request, g.c, 'QS', g.u.qs, 'get', `/est/takeoffs/${g.takeoffs.r0}/explosion`);
  const code = `P300${run}`;
  // 5.778 CUM of M25: cement 2.311 MT + 2 % = 2.357; sand 2.427 CUM + 5 % = 2.548
  await expect(page.getByTestId(`exp-qty-${code}-CEM`)).toHaveText('2.357'); await expect(page.getByTestId(`exp-qty-${code}-SND`)).toHaveText('2.548');
  await expect(page.locator('[data-testid="exp-table"] tbody tr')).toHaveCount(r.rows.length);
  await expect(page.getByTestId('exp-head')).toContainText(r.stored ? /kept for estimation/i : /worked out/i);
  await expect(page.getByTestId('exp-asof')).toContainText(READ);
  await everySize(page, page.getByTestId('mto-explosion'), 'p300-after', { selector: TARGETS });
  // the draft R1: worked out live, 7.128 CUM: cement 2.851 x 1.02
  await page.goto(`/est/mto-explosion?kind=takeoff&id=${g.takeoffs.r1}`);
  const live = await api(request, g.c, 'QS', g.u.qs, 'get', `/est/takeoffs/${g.takeoffs.r1}/explosion`);
  expect(live.stored).toBe(false);
  await expect(page.getByTestId(`exp-qty-${code}-CEM`)).toHaveText(n3(live.rows.find((x) => x.itemCode === `${code}-CEM`).qty));
  expect(errors).toEqual([]);
  await denied(browser, info, g.c, 'EMP', `${g.u.qs}-emp`, '/est/mto-explosion', 'est.takeoff.view');
});
