import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, everySize, open, watch } from './cls-page-helpers.js';
import { projBoqSeed } from './proj-boq-seed.js';

// Development-header mode (port 3100). The CLS checks of P311 Location Breakdown, P312 Work Packages, P313 Work Package, P314 BOQ Versions, P315 BOQ, P316 Import BOQ, P317 WBS and Location Mapping,
// P318 BOQ Reports, P319 Project Team and P320 Stakeholders: each figure the server's own (the recipes of e2e/structure.spec.js, boq.spec.js and meetings.spec.js), the state of each page in the address
// (kept on reload and on Back), every form's problems said before anything is sent with the values kept and linked to the field, deleting, closing, freezing, mapping and importing asked first, reasons
// asked on the page instead of a browser prompt, a change by another person refused and not overwritten, India time, the hidden pages reached from their parent and not the menu, the project-scoped
// reader (a site engineer: read-only, rates and contacts masked), a role that may not open the page, and three sizes. Each scenario checks desktop, tablet and phone itself.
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
const sheet = (bad) => ['Bill\tSection\tItem No\tDescription of work\tUnit\tQty\tRate (Rs)',
  'Bill 2 Drainage\tCulverts\t3.01\tHume pipe 900 mm\tRMT\t120\t4850.00', `Bill 2 Drainage\tCulverts\t${bad ? '' : '3.02'}\tHeadwall in M20\tCUM\t${bad ? 'ten' : '10'}\t7200.00`].join('\n');

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test('FR-151 P311 Location Breakdown: a location said first, the chainage view in the address, deleting asked with what it touches, read-only for SE, denied to BD', async ({ browser, request }, info) => {
  const g = await projBoqSeed(request, `P311${run}`);
  const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/proj/locations?projectId=${g.id}`);
  const errors = watch(page);
  await viaMenu(page, '/proj/locations');
  await expect(page.getByTestId('loc-asof')).toContainText(READ);
  await expect(page.locator('[data-testid="loc-row"][data-code="BLK-A-F1"]')).toBeVisible();
  const posts = sent(page, /\/proj\/locations/);
  // an empty location: said, linked to the field, nothing sent
  await page.getByTestId('loc-add-root').click();
  await page.getByTestId('loc-f-save').click();
  await expect(page.getByTestId('loc-form-error')).toBeVisible();
  await page.getByTestId('loc-form-error').getByRole('link').first().click();
  await expect(page.locator('#loc-f-code')).toBeFocused();
  // a chainage that ends before it starts: said, the values kept
  await page.getByTestId('loc-f-type').selectOption('CHAINAGE');
  await page.getByTestId('loc-f-code').fill('CH-5-9'); await page.getByTestId('loc-f-name').fill('km 5 to 9');
  await page.getByTestId('loc-f-from').fill('9000'); await page.getByTestId('loc-f-to').fill('5000');
  await page.getByTestId('loc-f-save').click();
  await expect(page.getByTestId('loc-form-error')).toContainText(/before its start/i);
  await expect(page.getByTestId('loc-f-from')).toHaveValue('9000');
  expect(posts).toEqual([]);
  await page.getByTestId('loc-f-from').fill('5000'); await page.getByTestId('loc-f-to').fill('9000');
  await page.getByTestId('loc-f-save').click();
  await expect(page.locator('[data-testid="loc-row"][data-code="CH-5-9"]')).toBeVisible();
  await everySize(page, page.getByTestId('locations'), 'p311-after', { selector: TARGETS });
  // deleting is asked first with the code
  const dels = sent(page, /\/proj\/locations\/\d+/, ['DELETE']);
  const no = answer(page, false); await page.getByTestId('loc-delete-CH-5-9').click();
  expect(await no).toContain('CH-5-9');
  expect(dels).toEqual([]);
  // the chainage view in the address, kept on reload
  await page.getByTestId('loc-view-chainage').click();
  await expect(page).toHaveURL(/tab=chainage/);
  await page.reload();
  await expect(page.getByTestId('loc-chainage')).toContainText('5+000');
  await expect(page.getByTestId('loc-chainage')).toHaveAttribute('role', 'region');
  expect(errors).toEqual([]);
  const se = await open(browser, info, g.c, 'SE', g.U('se'), `/proj/locations?projectId=${g.id}`);
  await expect(se.page.getByTestId('loc-tree')).toBeVisible();
  await expect(se.page.getByTestId('loc-add-root')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/proj/locations?projectId=${g.id}`, 'proj.wbs.view');
});

test('FR-152 P312 Work Packages: the server\'s work packages, the list state in the address and kept on Back, New by right, denied to BD', async ({ browser, request }, info) => {
  const g = await projBoqSeed(request, `P312${run}`);
  const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), '/proj/work-packages');
  const errors = watch(page);
  await viaMenu(page, '/proj/work-packages');
  const list = await api(request, g.c, 'PLAN', g.U('plan'), 'get', '/proj/work-packages');
  expect((list.rows ?? list).length).toBe(2);
  await expect(page.getByTestId('work-packages')).toContainText('WP-EW');
  await expect(page.getByTestId('work-packages')).toContainText('WP-PV');
  await expect(page.getByRole('button', { name: /new work package/i })).toBeVisible();
  await everySize(page, page.getByTestId('work-packages'), 'p312-after', { selector: TARGETS });
  const search = page.getByRole('searchbox').first();
  await search.fill('WP-PV'); await search.press('Enter');
  await expect(page).toHaveURL(/WP-PV/);
  await page.reload();
  await expect(page.getByRole('searchbox').first()).toHaveValue('WP-PV');
  await expect(page.getByTestId('work-packages')).not.toContainText('WP-EW');
  // a work package opened from the list and Back return to the same rows
  await page.getByRole('link', { name: /WP-PV/ }).first().click();
  await expect(page.getByTestId('work-package')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('searchbox').first()).toHaveValue('WP-PV');
  expect(errors).toEqual([]);
  const se = await open(browser, info, g.c, 'SE', g.U('se'), '/proj/work-packages');
  await expect(se.page.getByTestId('work-packages')).toContainText('WP-EW');
  await expect(se.page.getByRole('button', { name: /new work package/i })).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/proj/work-packages', 'proj.wbs.view');
});

test('FR-153 P313 Work Package: reached from the list and not the menu, a change by another person refused, a code said first, closing and reopening asked, read-only for SE, denied to BD', async ({ browser, request }, info) => {
  const g = await projBoqSeed(request, `P313${run}`);
  const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/proj/work-package?id=${g.wp}`);
  const errors = watch(page);
  await notInMenu(page, '/proj/work-package');
  await expect(page.getByTestId('wp-asof')).toContainText(READ);
  await expect(page.getByTestId('work-package')).toHaveAttribute('data-status', 'ACTIVE');
  // another person changes it meanwhile: this save is refused, not overwritten
  const x = await api(request, g.c, 'PLAN', g.U('plan'), 'get', `/proj/work-packages/${g.wp}`);
  await api(request, g.c, 'PLAN', g.U('plan'), 'patch', `/proj/work-packages/${g.wp}`, { name: 'Earthwork, changed elsewhere', version: x.rowVersion });
  await page.getByTestId('wp-f-name').fill('Earthwork by own gangs, phase 1');
  await page.getByTestId('wp-save').click();
  await expect(page.getByTestId('wp-error')).toContainText(/changed by someone else/i);
  await expect(page.getByTestId('wp-f-name')).toHaveValue('Earthwork by own gangs, phase 1');
  await page.reload();
  await expect(page.getByTestId('wp-f-name')).toHaveValue('Earthwork, changed elsewhere');
  // an empty code: said, linked, nothing sent
  const posts = sent(page, /\/proj\/work-packages/);
  await page.getByTestId('wp-f-code').fill('');
  await page.getByTestId('wp-save').click();
  await expect(page.getByTestId('wp-error')).toBeVisible();
  await page.getByTestId('wp-error').getByRole('link').first().click();
  await expect(page.locator('#wp-f-code')).toBeFocused();
  expect(posts).toEqual([]);
  await page.reload();
  await everySize(page, page.getByTestId('work-package'), 'p313-after', { selector: TARGETS });
  // closing is asked first; then reopened
  const no = answer(page, false); await page.getByTestId('wp-close').click();
  expect(await no).toContain('WP-EW');
  expect(posts).toEqual([]);
  const yes = answer(page, true); await page.getByTestId('wp-close').click(); await yes;
  await expect(page.getByTestId('work-package')).toHaveAttribute('data-status', 'CLOSED');
  const again = answer(page, true); await page.getByTestId('wp-reopen').click(); await again;
  await expect(page.getByTestId('work-package')).toHaveAttribute('data-status', 'ACTIVE');
  expect(errors).toEqual([]);
  const se = await open(browser, info, g.c, 'SE', g.U('se'), `/proj/work-package?id=${g.wp}`);
  await expect(se.page.getByTestId('work-package')).toBeVisible();
  await expect(se.page.getByTestId('wp-save')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/proj/work-package?id=${g.wp}`, 'proj.wbs.view');
});

test('FR-154 P314 BOQ Versions: the server\'s versions, a new version said first, the list state in the address and kept on Back, read-only for SE, denied to BD', async ({ browser, request }, info) => {
  const g = await projBoqSeed(request, `P314${run}`);
  const { page } = await open(browser, info, g.c, 'QS', g.U('qs'), '/proj/versions');
  const errors = watch(page);
  await viaMenu(page, '/proj/versions');
  const t = await api(request, g.c, 'QS', g.U('qs'), 'get', `/proj/versions/${g.tender}`);
  const k = await api(request, g.c, 'QS', g.U('qs'), 'get', `/proj/versions/${g.contract}`);
  await expect(page.getByTestId('boq-versions')).toContainText(t.docNo);
  await expect(page.getByTestId('boq-versions')).toContainText(k.docNo);
  await expect(page.getByTestId('bq-links')).toBeVisible();
  // a new version without project or name, then from a version without the version: said, linked, nothing sent
  const posts = sent(page, /\/proj\/versions$/);
  await page.getByTestId('bq-new').click();
  await page.getByTestId('bq-f-create').click();
  await expect(page.getByTestId('bq-error').getByRole('link')).toHaveCount(2);
  await page.getByTestId('bq-error').getByRole('link').first().click();
  await expect(page.locator('#bq-f-project')).toBeFocused();
  await page.getByTestId('bq-f-project').selectOption(String(g.id)); await page.getByTestId('bq-f-name').fill('Tender BOQ, revision 2'); await page.getByTestId('bq-f-from').selectOption('VERSION');
  await page.getByTestId('bq-f-create').click();
  await expect(page.getByTestId('bq-error')).toContainText(/version to copy/i);
  await expect(page.getByTestId('bq-f-name')).toHaveValue('Tender BOQ, revision 2');
  expect(posts).toEqual([]);
  await page.getByTestId('bq-new').click();
  await everySize(page, page.getByTestId('boq-versions'), 'p314-after', { selector: TARGETS });
  const search = page.getByRole('searchbox').first();
  await search.fill(k.docNo); await search.press('Enter');
  await expect(page).toHaveURL(new RegExp(k.docNo));
  await page.reload();
  await expect(page.getByRole('searchbox').first()).toHaveValue(k.docNo);
  await page.getByRole('link', { name: new RegExp(k.docNo) }).first().click();
  await expect(page.getByTestId('boq-version')).toHaveAttribute('data-type', 'CONTRACT');
  await page.goBack();
  await expect(page.getByRole('searchbox').first()).toHaveValue(k.docNo);
  expect(errors).toEqual([]);
  const se = await open(browser, info, g.c, 'SE', g.U('se'), '/proj/versions');
  await expect(se.page.getByTestId('boq-versions')).toContainText(t.docNo);
  await expect(se.page.getByTestId('bq-new')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/proj/versions', 'proj.version.view');
});

test('FR-155 P315 BOQ: the server\'s total, the tab in the address, a quantity and a line said first, deleting asked, a change withdrawn with its reason on the page, frozen in India time, Excel with its file, rates masked for SE, denied to BD', async ({ browser, request }, info) => {
  const g = await projBoqSeed(request, `P315${run}`);
  const { page } = await open(browser, info, g.c, 'QS', g.U('qs'), `/proj/version?id=${g.tender}`);
  const errors = watch(page);
  await notInMenu(page, '/proj/version');
  await expect(page.getByTestId('boq-asof')).toContainText(READ);
  await expect(page.getByTestId('boq-total')).toContainText('17,60,733.75');
  await expect(page.getByTestId('boq-items')).toHaveText('4');
  await expect(page.getByTestId('boq-grid')).toHaveAttribute('role', 'region');
  const posts = sent(page, /\/proj\/(boq-lines|versions)/);
  // a quantity changed in its row: a word is said and not sent; a number is
  await page.getByTestId('boq-qty-2.02').click();
  await page.getByTestId('boq-qty-input-2.02').fill('forty five');
  await page.getByTestId('boq-qty-save-2.02').click();
  await expect(page.getByTestId('boq-qty-form-2.02')).toContainText(/give a number/i);
  expect(posts).toEqual([]);
  await page.getByTestId('boq-qty-input-2.02').fill('45');
  await page.getByTestId('boq-qty-save-2.02').click();
  await expect(page.locator('[data-testid="boq-row"][data-code="2.02"]')).toContainText('45');
  await expect(page.getByTestId('boq-total')).toContainText('18,10,183.75');
  // a line without code or description: said, linked, nothing sent
  const n = posts.length;
  await page.getByTestId('boq-add-line').click();
  await page.getByTestId('bl-qty').fill('ten');
  await page.getByTestId('bl-save').click();
  await expect(page.getByTestId('bl-error')).toBeVisible();
  await page.getByTestId('bl-error').getByRole('link').first().click();
  await expect(page.locator('#bl-code')).toBeFocused();
  await expect(page.getByTestId('bl-qty')).toHaveValue('ten');
  expect(posts.length).toBe(n);
  await page.getByTestId('boq-add-line').click();
  await everySize(page, page.getByTestId('boq-version'), 'p315-after', { selector: TARGETS });
  // deleting a line and the version asked first
  const no = answer(page, false); await page.getByTestId('boq-del-2.02').click();
  expect(await no).toContain('2.02');
  const no2 = answer(page, false); await page.getByTestId('boq-delete').click();
  expect(await no2).toMatch(/BOQ-\d+/);
  expect(posts.length).toBe(n);
  // the frozen contract: in India time; a change of mapping raised, then withdrawn with its reason asked on the page
  const lines = await api(request, g.c, 'QS', g.U('qs'), 'get', `/proj/versions/${g.contract}/lines`);
  const l102 = lines.lines.find((l) => l.code === '1.02');
  await api(request, g.c, 'QS', g.U('qs'), 'post', `/proj/versions/${g.contract}/amend`, { reason: 'The embankment is built in the pavement zone', ops: [{ lineId: l102.id, splits: [{ wbsId: g.wbs.pave, qty: '850' }] }] });
  await page.goto(`/proj/version?id=${g.contract}`);
  await expect(page.getByTestId('boq-frozen')).toContainText(IST);
  await expect(page.getByTestId('boq-add-line')).toHaveCount(0);
  await page.getByTestId('tab-changes').click();
  await expect(page).toHaveURL(/tab=changes/);
  await page.reload();
  await expect(page.getByTestId('tab-changes')).toHaveAttribute('aria-selected', 'true');
  await page.locator('[data-testid^="boq-change-withdraw-"]').click();
  const cPosts = sent(page, /\/proj\/boq-changes\/\d+\/withdraw/);
  await page.getByTestId('boq-change-reason').fill('no');
  await page.getByTestId('boq-change-reason-go').click();
  await expect(page.getByTestId('boq-change-reason-error')).toBeVisible();
  expect(cPosts).toEqual([]);
  await page.getByTestId('boq-change-reason').fill('The zones are being redrawn');
  await page.getByTestId('boq-change-reason-go').click();
  await expect(page.getByTestId('boq-change')).not.toHaveAttribute('data-status', 'SUBMITTED');
  expect(cPosts.length).toBe(1);
  // Excel, with its file
  await page.getByTestId('tab-items').click();
  const dl = page.waitForEvent('download'); await page.getByTestId('boq-xlsx').click();
  expect((await dl).suggestedFilename()).toMatch(/\.xlsx$/);
  await expect(page.getByTestId('boq-note')).toBeVisible();
  expect(errors).toEqual([]);
  const se = await open(browser, info, g.c, 'SE', g.U('se'), `/proj/version?id=${g.tender}`);
  await expect(se.page.getByTestId('boq-items')).toHaveText('4');
  await expect(se.page.getByTestId('boq-total')).toHaveCount(0);
  await expect(se.page.getByTestId('boq-add-line')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/proj/version?id=${g.tender}`, 'proj.version.view');
});

test('FR-156 P316 Import BOQ: the first step said before going on, the wrong rows listed and nothing made, importing asked with the rows and the total, denied to SE', async ({ browser, request }, info) => {
  const g = await projBoqSeed(request, `P316${run}`);
  const { page } = await open(browser, info, g.c, 'QS', g.U('qs'), '/proj/boq-import');
  const errors = watch(page);
  await viaMenu(page, '/proj/boq-import');
  const posts = sent(page, /\/proj\/versions\/import/);
  // Next with nothing: what is missing said and linked, the wizard stays on the first step
  await page.getByTestId('imp2-next1').click();
  await expect(page.getByTestId('imp2-error').getByRole('link')).toHaveCount(2);
  await page.getByTestId('imp2-error').getByRole('link').first().click();
  await expect(page.locator('#imp2-project')).toBeFocused();
  await expect(page.getByTestId('boq-import-wizard')).toHaveAttribute('data-step', '1');
  expect(posts).toEqual([]);
  await page.getByTestId('imp2-project').selectOption(String(g.id)); await page.getByTestId('imp2-name').fill('Drainage BOQ');
  await page.getByTestId('imp2-text').fill(sheet(true));
  await expect(page.getByTestId('imp2-count')).toContainText('2');
  await everySize(page, page.getByTestId('boq-import-wizard'), 'p316-after', { selector: TARGETS });
  // the wrong rows: listed with their row numbers, nothing made
  await page.getByTestId('imp2-next1').click(); await page.getByTestId('imp2-next2').click();
  await expect(page.getByTestId('imp2-errors-count')).toHaveText('2');
  await expect(page.getByTestId('imp2-errors')).toHaveAttribute('role', 'region');
  await expect(page.getByTestId('imp2-commit')).toBeDisabled();
  await page.getByRole('button', { name: /^Back$/ }).click(); await page.getByRole('button', { name: /^Back$/ }).click();
  await page.getByTestId('imp2-text').fill(sheet(false)); await page.getByTestId('imp2-next1').click(); await page.getByTestId('imp2-next2').click();
  await expect(page.getByTestId('imp2-errors-count')).toHaveText('0');
  await expect(page.getByTestId('imp2-total')).toContainText('6,54,000.00');
  // importing asked first with the rows and the total
  const n = posts.length;
  const no = answer(page, false); await page.getByTestId('imp2-commit').click();
  expect(await no).toMatch(/2 rows.*6,54,000\.00/);
  expect(posts.length).toBe(n);
  const yes = answer(page, true); await page.getByTestId('imp2-commit').click(); await yes;
  await expect(page.getByTestId('boq-version')).toHaveAttribute('data-type', 'TENDER', { timeout: 20_000 });
  await expect(page.getByTestId('boq-items')).toHaveText('2');
  expect(errors).toEqual([]);
  await denied(browser, info, g.c, 'SE', g.U('se'), '/proj/boq-import', 'proj.boq.import');
});

test('FR-157 P317 Mapping: nothing chosen said, mapping several asked, splits that do not add up and a norm without its unit said first, a frozen change needs its reason, read-only for SE, denied to BD', async ({ browser, request }, info) => {
  const g = await projBoqSeed(request, `P317${run}`);
  const { page } = await open(browser, info, g.c, 'QS', g.U('qs'), `/proj/boq-mapping?versionId=${g.tender}`);
  const errors = watch(page);
  await notInMenu(page, '/proj/boq-mapping');
  await expect(page.getByTestId('map-asof')).toContainText(READ);
  await expect(page.locator('[data-testid="map-row"][data-code="1.01"]')).toHaveAttribute('data-mapped', 'MAPPED');
  const posts = sent(page, /\/proj\/(versions\/\d+\/mapping|boq-lines)/);
  // nothing chosen: said, nothing sent
  await page.getByTestId('map-bulk-apply').click();
  await expect(page.getByTestId('map-error')).toBeVisible();
  await page.getByTestId('map-error').getByRole('link').last().click();
  await expect(page.locator('#map-bulk-wbs')).toBeFocused();
  // two items to one node, asked first with the count and the node
  await page.getByLabel('Select 2.02').check(); await page.getByTestId('map-bulk-wbs').selectOption({ label: '2 Pavement' });
  const no = answer(page, false); await page.getByTestId('map-bulk-apply').click();
  expect(await no).toMatch(/1 items? .*2 Pavement/);
  expect(posts).toEqual([]);
  const yes = answer(page, true); await page.getByTestId('map-bulk-apply').click(); await yes;
  await expect(page.locator('[data-testid="map-row"][data-code="2.02"]')).toHaveAttribute('data-mapped', 'MAPPED');
  // splits of 2.01 (95 CUM): 60 + 30 do not add up: said, kept, not sent
  const n = posts.length;
  await page.getByTestId('map-splits-2.01').click(); await page.getByTestId('split-add').click(); await page.getByTestId('split-add').click();
  await page.getByTestId('split-wbs-0').selectOption({ label: '2 Pavement' }); await page.getByTestId('split-qty-0').fill('60');
  await page.getByTestId('split-wbs-1').selectOption({ label: '1 Earthwork' }); await page.getByTestId('split-qty-1').fill('30');
  await page.getByTestId('split-save').click();
  await expect(page.getByTestId('split-error')).toContainText(/add up/i);
  await expect(page.getByTestId('split-qty-1')).toHaveValue('30');
  expect(posts.length).toBe(n);
  await page.getByTestId('split-qty-1').fill('35'); await page.getByTestId('split-save').click();
  await expect(page.locator('[data-testid="map-row"][data-code="2.01"]')).toHaveAttribute('data-mapped', 'MAPPED');
  // a norm without its unit: said and linked
  await page.getByTestId('map-norms-2.02').click(); await page.getByTestId('norm-add').click();
  await page.getByTestId('norm-desc-0').fill('Paver finisher'); await page.getByTestId('norm-qty-0').fill('0.02');
  await page.getByTestId('norm-save').click();
  await page.getByTestId('norm-error').getByRole('link').first().click();
  await expect(page.locator('#norm-uom-0')).toBeFocused();
  await page.getByTestId('norm-uom-0').fill('HR'); await page.getByTestId('norm-save').click();
  await expect(page.getByTestId('map-note')).toBeVisible();
  await everySize(page, page.getByTestId('boq-mapping'), 'p317-after', { selector: TARGETS });
  // the frozen contract: a change needs why, in five characters
  await page.goto(`/proj/boq-mapping?versionId=${g.contract}`);
  await page.getByTestId('map-splits-1.02').click();
  await page.getByTestId('split-qty-0').fill('850'); await page.getByTestId('split-reason').fill('why');
  const m = posts.length; await page.getByTestId('split-save').click();
  await expect(page.getByTestId('split-error')).toContainText(/at least 5/i);
  expect(posts.length).toBe(m);
  expect(errors).toEqual([]);
  const se = await open(browser, info, g.c, 'SE', g.U('se'), `/proj/boq-mapping?versionId=${g.tender}`);
  await expect(se.page.getByTestId('map-grid')).toBeVisible();
  await expect(se.page.getByTestId('map-bulk')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/proj/boq-mapping?versionId=${g.tender}`, 'proj.version.view');
});

test('FR-158 P318 BOQ Reports: the server\'s abstract, the comparison and the unmapped items, the tab and both versions in the address, rates masked for SE, denied to BD', async ({ browser, request }, info) => {
  const g = await projBoqSeed(request, `P318${run}`);
  const { page } = await open(browser, info, g.c, 'QS', g.U('qs'), `/proj/boq-reports?versionId=${g.contract}`);
  const errors = watch(page);
  await viaMenu(page, '/proj/boq-reports');
  await expect(page.getByTestId('rep-asof')).toContainText(READ);
  await expect(page.getByTestId('rep-total')).toContainText('17,60,733.75');
  await expect(page.getByTestId('rep-abstract-row').first()).toContainText('Bill 1');
  await everySize(page, page.getByTestId('boq-reports'), 'p318-after', { selector: TARGETS });
  // the comparison: the tab and both versions in the address, kept on reload
  await page.getByTestId('tab-compare').click();
  await expect(page).toHaveURL(/tab=compare/);
  await page.getByTestId('rep-against').selectOption(String(g.tender));
  await expect(page).toHaveURL(new RegExp(`compare=${g.tender}`));
  await page.reload();
  await expect(page.getByTestId('tab-compare')).toHaveAttribute('aria-selected', 'true');
  const cmp = await api(request, g.c, 'QS', g.U('qs'), 'get', `/proj/versions/compare?a=${g.contract}&b=${g.tender}`);
  await expect(page.getByTestId('cmp-changed')).toHaveText(String(cmp.counts.changed));
  await expect(page.getByTestId('cmp-added')).toHaveText(String(cmp.counts.added));
  // the unmapped items are the server's
  await page.getByTestId('tab-unmapped').click();
  const um = await api(request, g.c, 'QS', g.U('qs'), 'get', `/proj/versions/${g.contract}/unmapped`);
  await expect(page.getByTestId('rep-unmapped-row')).toHaveCount(um.count);
  await expect(page).toHaveURL(/tab=unmapped/);
  expect(errors).toEqual([]);
  const se = await open(browser, info, g.c, 'SE', g.U('se'), `/proj/boq-reports?versionId=${g.contract}`);
  await expect(se.page.getByTestId('rep-abstract')).toBeVisible();
  await expect(se.page.getByTestId('rep-total')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/proj/boq-reports', 'proj.version.view');
});

test('FR-159 P319 Project Team: a request said first, withdrawing asks why on the page, read-only for SE, denied to BD', async ({ browser, request }, info) => {
  const g = await projBoqSeed(request, `P319${run}`);
  const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/proj/team?projectId=${g.id}`);
  const errors = watch(page);
  await viaMenu(page, '/proj/team');
  await expect(page.getByTestId('team-asof')).toContainText(READ);
  const row = page.locator(`[data-testid="team-row"][data-user="${g.U('newbie')}"]`);
  await expect(row).toHaveAttribute('data-status', 'REQUESTED');
  // a request without a person, a role or a reason: said, linked, nothing sent
  const posts = sent(page, /\/proj\/team/);
  await page.getByTestId('team-add').click();
  await page.getByTestId('team-reason').fill('why');
  await page.getByTestId('team-send').click();
  await expect(page.getByTestId('team-form-error').getByRole('link')).toHaveCount(3);
  await page.getByTestId('team-form-error').getByRole('link').first().click();
  await expect(page.locator('#team-user')).toBeFocused();
  await expect(page.getByTestId('team-reason')).toHaveValue('why');
  expect(posts).toEqual([]);
  await everySize(page, page.getByTestId('team'), 'p319-after', { selector: TARGETS });
  // withdrawing asks why on the page: too short is said and not sent
  await page.getByTestId(`team-withdraw-${g.U('newbie')}`).click();
  await page.getByTestId('team-reason-panel').fill('no');
  await page.getByTestId('team-reason-panel-go').click();
  await expect(page.getByTestId('team-reason-panel-error')).toBeVisible();
  expect(posts).toEqual([]);
  await page.getByTestId('team-reason-panel').fill('The quantity surveyor joins next month');
  await page.getByTestId('team-reason-panel-go').click();
  await expect(row).not.toHaveAttribute('data-status', 'REQUESTED');
  expect(posts.length).toBe(1);
  expect(errors).toEqual([]);
  const se = await open(browser, info, g.c, 'SE', g.U('se'), `/proj/team?projectId=${g.id}`);
  await expect(se.page.getByTestId('team-table')).toBeVisible();
  await expect(se.page.getByTestId('team-add')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/proj/team?projectId=${g.id}`, 'proj.team.view');
});

test('FR-160 P320 Stakeholders: a stakeholder and a line said first, the tab in the address, deleting asked, Excel with its file, contacts hidden from SE, denied to BD', async ({ browser, request }, info) => {
  const g = await projBoqSeed(request, `P320${run}`);
  const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/proj/stakeholders?projectId=${g.id}`);
  const errors = watch(page);
  await viaMenu(page, '/proj/stakeholders');
  await expect(page.getByTestId('stk-asof')).toContainText(READ);
  await expect(page.locator('[data-testid="stk-row"][data-name="A. Joshi"]')).toContainText('a.joshi@pwd.example');
  // no organisation and a wrong e-mail: said, linked, the values kept, nothing sent
  const posts = sent(page, /\/proj\/(stakeholders|comm-matrix)/);
  await page.getByTestId('stk-add').click();
  await page.getByTestId('stk-f-name').fill('R. Kulkarni'); await page.getByTestId('stk-f-email').fill('r.kulkarni at mahametro');
  await page.getByTestId('stk-save').click();
  await expect(page.getByTestId('stk-form-error').getByRole('link')).toHaveCount(2);
  await page.getByTestId('stk-form-error').getByRole('link').first().click();
  await expect(page.locator('#stk-f-org')).toBeFocused();
  await expect(page.getByTestId('stk-f-email')).toHaveValue('r.kulkarni at mahametro');
  expect(posts).toEqual([]);
  await everySize(page, page.getByTestId('stakeholders'), 'p320-after', { selector: TARGETS });
  // deleting is asked with the name
  const no = answer(page, false); await page.locator('[data-testid^="stk-delete-"]').first().click();
  expect(await no).toMatch(/A\. Joshi|S\. Pawar/);
  expect(posts).toEqual([]);
  // Excel, with its file
  const dl = page.waitForEvent('download'); await page.getByTestId('stk-xlsx').click();
  expect((await dl).suggestedFilename()).toMatch(/\.xlsx$/);
  // the matrix tab in the address; an empty line said; deleting a line asked
  await page.getByTestId('tab-matrix').click();
  await expect(page).toHaveURL(/tab=matrix/);
  await page.reload();
  await expect(page.getByTestId('tab-matrix')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('comm-add').click(); await page.getByTestId('comm-save').click();
  await page.getByTestId('comm-form-error').getByRole('link').first().click();
  await expect(page.locator('#comm-f-info')).toBeFocused();
  const no2 = answer(page, false); await page.locator('[data-testid^="comm-delete-"]').first().click();
  expect(await no2).toContain('Weekly progress report');
  expect(posts).toEqual([]);
  expect(errors).toEqual([]);
  const se = await open(browser, info, g.c, 'SE', g.U('se'), `/proj/stakeholders?projectId=${g.id}`);
  await expect(se.page.getByTestId('stk-email').first()).toHaveText(/hidden/i);
  await expect(se.page.getByTestId('stk-add')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/proj/stakeholders?projectId=${g.id}`, 'proj.stakeholder.view');
});
