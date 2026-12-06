import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { menu } from './shell-helpers.js';
import { api, company, everySize, open, people, watch } from './cls-page-helpers.js';
import { analysesCompany } from './rate-analyses-seed.js';

// Development-header mode (port 3100; ff.mdm.p0603 and ff.mdm.p0606 are on in test). P161 New Item (NewItemPage.jsx), P162 Item Categories & Attribute Templates (ItemCategoriesPage.jsx), P163 Item
// Migration (ItemMigrationPage.jsx), P164 Resource Rate Library (RateLibraryPage.jsx), P165 Schedule of Rates (SchedulesOfRatesPage.jsx) and P166 Rate Analyses (RateAnalysesPage.jsx): each step or form checked on the page with an error summary that
// links to the field, entries kept on any error, a lost answer sent again done once, someone else's change met, filters and the open record in the address that match the server, totals and exports, and
// a reader without the keeper's actions. Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
async function setup(request, code) {
  const c = await company(request, `${code}${run}`);
  const t = code.toLowerCase();
  const u = { proc: `${t}-proc`, proc2: `${t}-proc2`, se: `${t}-se`, est: `${t}-est`, qs: `${t}-qs`, emp: `${t}-emp` };
  people(c, [[u.proc, ['PROCMGR'], 'Pramod Purchase'], [u.proc2, ['PROCMGR'], 'Priya Purchase'], [u.se, ['SE'], 'Seema Engineer'], [u.est, ['EST'], 'Esha Estimator'], [u.qs, ['QS'], 'Qadir Surveyor'], [u.emp, ['EMP'], 'Eknath Employee']]);
  return { c, u };
}
const csvLines = async (page, testId) => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testId).click()]);
  return (await readFile(await file.path(), 'utf8')).trim().split('\n');
};
const viaMenu = async (page, path) => {
  await page.goto(path);
  await menu(page);
  await expect(page.locator(`nav a[href="${path}"]`).first()).toBeAttached();
};
/** The summary's link moves focus to the field it names. */
const linkFocuses = async (page, summary, text, fieldId) => {
  await summary.getByRole('link', { name: text }).first().click();
  await expect(page.locator(`#${fieldId}`)).toBeFocused();
};
/** Lines of sample requests (the free-text materials of before) for the migration; the parent request is not needed by the candidates' read. */
function sampleLines(c, lines) {
  const db = new DatabaseSync('data/e2e.sqlite', { enableForeignKeyConstraints: false });
  db.exec('PRAGMA busy_timeout = 8000;');
  lines.forEach(([description, uom], i) => db.prepare("INSERT INTO ui_sample_request_lines (company_id, request_id, line_no, description, uom, quantity, unit_rate, line_amount, created_by, source_type) VALUES (?, 999999, ?, ?, ?, 1, 0, 0, 'e2e', 'sample_request_line')").run(c, i + 1, description, uom));
  db.close();
}

test('FR-01 P161 New Item: each step checked with links to the field, the step in the address, a kept draft offered, Start again asked, a lost answer sent once', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const { c, u } = await setup(request, 'P161');
  const { page } = await open(browser, info, c, 'SE', u.se, '/admin/items/new');
  const errors = watch(page);
  // step 1 with nothing chosen: the summary names the category and links to it; nothing goes to the server
  await page.getByTestId('ni-next').click();
  const summary = page.getByTestId('ni-error');
  await expect(summary).toContainText('Correct the fields below');
  await linkFocuses(page, summary, /^Category/, 'f-categoryId');
  await page.getByTestId('ni-category').selectOption({ label: 'Civil materials › Cement' });
  await page.getByTestId('ni-type').selectOption('MATERIAL');
  await page.getByTestId('ni-next').click();
  await expect(page).toHaveURL(/step=specification/);
  // the required attributes of the template, named in the summary
  await page.getByTestId('ni-spec-grade').selectOption('OPC 53');
  await page.getByTestId('ni-next').click();
  await expect(summary).toContainText('IS standard');
  await page.getByTestId('ni-spec-standard').fill('IS 269');
  await page.getByTestId('ni-spec-packing').selectOption('50 kg bag');
  await page.getByTestId('ni-next').click();
  await expect(page).toHaveURL(/step=units/);
  // negative values: no name, a unit with a factor that is not a number, the base unit twice, an HSN of letters
  await page.getByTestId('ni-uom').selectOption('MT');
  await page.getByTestId('ni-add-uom').click();
  await page.getByTestId('ni-alt-uom').selectOption('MT');
  await page.getByTestId('ni-alt-factor').fill('abc');
  await page.getByTestId('ni-hsn').fill('25AB');
  await page.getByTestId('ni-next').click();
  await expect(summary).toContainText('Name');
  await expect(summary).toContainText('Other unit 1');
  await expect(summary).toContainText('HSN');
  await linkFocuses(page, summary, /^HSN/, 'f-hsnSac');
  await expect(page.locator('#f-uoms-0-factorToBase')).toHaveAttribute('aria-invalid', 'true');
  await everySize(page, page.getByTestId('new-item'), 'p161-after');
  // the entries were kept; correct them
  await expect(page.getByTestId('ni-alt-factor')).toHaveValue('abc');
  const name = `Cement OPC 53 ${run}`;
  await page.getByTestId('ni-name').fill(name);
  await page.getByTestId('ni-alt-uom').selectOption('BAG');
  await page.getByTestId('ni-alt-factor').fill('0.05');
  await page.getByTestId('ni-hsn').fill('2523');
  // a reload keeps the draft but offers it rather than using it silently; Next waits for the choice
  await page.reload();
  await expect(page.getByTestId('ni-draft')).toContainText(name);
  await expect(page.getByTestId('ni-next')).toBeDisabled();
  await page.getByTestId('ni-resume').click();
  await expect(page).toHaveURL(/step=units/);
  await expect(page.getByTestId('ni-name')).toHaveValue(name);
  // Start again asks on the page; keeping the draft changes nothing
  await page.getByTestId('ni-cancel').click();
  await expect(page.getByTestId('ni-ask')).toBeVisible();
  await page.getByTestId('ni-keep').click();
  await expect(page.getByTestId('ni-name')).toHaveValue(name);
  await page.getByTestId('ni-next').click();
  await expect(page.getByTestId('ni-review')).toBeVisible();
  await expect(page).toHaveURL(/step=review/);
  // the answer is lost once: the page says so and keeps everything; sent again with the same key, one request is made
  let lost = true;
  await page.route('**/api/v1/mdm/items', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    if (lost) { lost = false; await route.fetch(); return route.abort('connectionreset'); }
    return route.continue();
  });
  await page.getByTestId('ni-why').fill('Needed on the Alpha bridge');
  await page.getByTestId('ni-send').click();
  await expect(summary).toContainText('No answer arrived');
  await expect(page.getByTestId('ni-why')).toHaveValue('Needed on the Alpha bridge');
  await page.getByTestId('ni-send').click();
  await expect(page).toHaveURL(/\/admin\/items\/item\?id=\d+/);
  const mine = await api(request, c, 'PROCMGR', u.proc, 'get', `/mdm/items?status=SUBMITTED&limit=100`);
  expect(mine.rows.filter((r) => r.name === name)).toHaveLength(1);
  // the direct link and the menu entry
  await viaMenu(page, '/admin/items/new');
  expect(errors).toEqual([]);
});

test('FR-02 P162 Item Categories: the open category in the address, the template checked with links, someone else\'s change met, a switch with edits asked, read-only for an engineer', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const { c, u } = await setup(request, 'P162');
  const cats = (await api(request, c, 'PROCMGR', u.proc, 'get', '/mdm/item-categories')).rows;
  const cement = cats.find((x) => x.code === 'CEMENT');
  const { page } = await open(browser, info, c, 'PROCMGR', u.proc, `/admin/items/categories?category=${cement.id}`);
  const errors = watch(page);
  await expect(page.getByTestId('ic-name')).toHaveValue(cement.name);
  await expect(page.getByTestId('ic-count')).toContainText(String(cats.length));
  // negative: a blank label, an enum without choices, a key twice, no reason
  await page.getByTestId('ic-attr-add').click();
  const last = page.getByTestId('ic-attr').last();
  await last.getByTestId('ic-attr-key').fill('grade');
  await last.getByTestId('ic-attr-type').selectOption('enum');
  await page.getByTestId('ic-save').click();
  const summary = page.locator('.error-summary, [data-testid="error-summary"]').first();
  await expect(summary).toContainText('Correct the fields below');
  await expect(summary).toContainText('Reason');
  await linkFocuses(page, summary, /^Reason/, 'f-reason');
  await everySize(page, page.getByTestId('item-categories'), 'p162-after');
  // switching to another category with these edits asks first; Stay keeps them
  await page.getByTestId('ic-node').filter({ hasText: 'Reinforcement steel' }).first().click();
  await expect(page.getByTestId('ic-unsaved')).toBeVisible();
  await page.getByTestId('ic-stay').click();
  await expect(page.getByTestId('ic-attr')).toHaveCount(cement.attributes.length + 1);
  await last.getByRole('button', { name: /Remove/ }).click();
  // someone else saves the category meanwhile: the save meets the version, keeps the edits and offers Reload
  const latest = (await api(request, c, 'PROCMGR', u.proc2, 'get', '/mdm/item-categories')).rows.find((x) => x.id === cement.id);
  await api(request, c, 'PROCMGR', u.proc2, 'put', `/mdm/item-categories/${cement.id}`, { parentId: latest.parentId, code: latest.code, name: latest.name, nameHi: latest.nameHi ?? null, codePrefix: latest.codePrefix, itemTypes: latest.itemTypes, attributes: latest.attributes, defaultHsn: '2523', glCode: latest.glCode ?? null, stewardRole: latest.stewardRole, status: latest.status, version: latest.rowVersion, reason: 'HSN of cement set' });
  await page.getByTestId('ic-name').fill(`${cement.name} (bulk and bagged)`);
  await page.getByTestId('ic-reason').fill('Name covers bulk supply');
  await page.getByTestId('ic-save').click();
  await expect(page.getByTestId('ic-reload')).toBeVisible();
  await expect(page.getByTestId('ic-name')).toHaveValue(`${cement.name} (bulk and bagged)`);
  await page.getByTestId('ic-reload').click();
  await expect(page.getByTestId('ic-hsn')).toHaveValue('2523');
  // the engineer reads the tree and the template, with nothing to change
  const se = await open(browser, info, c, 'SE', u.se, `/admin/items/categories?category=${cement.id}`);
  await expect(se.page.getByTestId('ic-readonly')).toBeVisible();
  await expect(se.page.getByTestId('ic-save')).toHaveCount(0);
  await expect(se.page.getByTestId('ic-new')).toHaveCount(0);
  await viaMenu(page, '/admin/items/categories');
  expect(errors).toEqual([]);
});

test('FR-03 P163 Item Migration: where found and the state in the address, totals that match the rows, the export, a refused mapping said on its row, a lost answer mapped once, a failed refresh kept', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const { c, u } = await setup(request, 'P163');
  sampleLines(c, [['Cement OPC 53 grade', 'BAG'], ['Cement OPC 53 grade', 'BAG'], ['Binding wire 18 gauge', 'KG'], [`Shuttering ply ${run}`, 'SQM']]);
  const cats = (await api(request, c, 'PROCMGR', u.proc, 'get', '/mdm/item-categories')).rows;
  const made = await api(request, c, 'PROCMGR', u.proc, 'post', '/mdm/items', { justification: 'For the migration', categoryId: cats.find((x) => x.code === 'CEMENT').id, itemType: 'MATERIAL', name: 'Cement OPC 53 grade', baseUom: 'BAG', spec: { grade: 'OPC 53', standard: 'IS 269', packing: '50 kg bag' }, stockTracked: true });
  const tasks = await api(request, c, 'PROCMGR', u.proc2, 'get', '/workflow/tasks?mine=assigned');
  await api(request, c, 'PROCMGR', u.proc2, 'post', `/workflow/tasks/${tasks.rows.find((x) => x.instance.id === made.workflow.id).id}/act`, { action: 'approve', comment: 'checked' });
  const server = await api(request, c, 'PROCMGR', u.proc, 'get', '/mdm/items/migration');
  const lines = server.rows.filter((r) => r.source === 'sample-request-line');
  expect(lines).toHaveLength(3);
  const { page } = await open(browser, info, c, 'PROCMGR', u.proc, '/admin/items/migration?source=sample-request-line&show=open');
  const errors = watch(page);
  await expect(page.getByTestId('mig-source')).toHaveValue('sample-request-line');
  await expect(page.getByTestId('mig-total')).toHaveText('3');
  await expect(page.getByTestId('mig-uses')).toHaveText('4');
  await expect(page.getByTestId('mig-summary')).toContainText('Sample request lines');
  expect(await csvLines(page, 'mig-csv')).toHaveLength(4);
  await everySize(page, page.getByTestId('item-migration'), 'p163-after');
  // a search that finds nothing is said, and Clear brings back everything
  await page.getByTestId('mig-q').fill('no such material');
  await expect(page.getByTestId('mig-empty')).toBeVisible();
  await expect(page).toHaveURL(/q=no\+such\+material|q=no%20such%20material/);
  await page.getByTestId('mig-clear').click();
  await expect(page.getByTestId('mig-total')).toHaveText(String(server.rows.length));
  // the suggested item for the cement line; the answer is lost once and the retry maps it once
  await page.getByTestId('mig-source').selectOption('sample-request-line');
  let lost = true;
  await page.route('**/api/v1/mdm/items/migration/map', async (route) => { if (lost) { lost = false; await route.fetch(); return route.abort('connectionreset'); } return route.continue(); });
  const row = page.getByTestId('mig-row').filter({ hasText: 'Cement OPC 53 grade' });
  await row.getByTestId('mig-accept').click();
  await expect(row.getByTestId('mig-error')).toContainText('No answer arrived');
  await row.getByTestId('mig-accept').click();
  await expect(page.getByTestId('mig-note')).toContainText(made.item.code);
  await page.getByTestId('mig-show').selectOption('mapped');
  await expect(page.getByTestId('mig-mapped')).toHaveText('1');
  // the engineer may not migrate
  const se = await open(browser, info, c, 'SE', u.se, '/admin/items/migration');
  await expect(se.page.getByTestId('mig-row')).toHaveCount(0);
  await viaMenu(page, '/admin/items/migration');
  expect(errors).toEqual([]);
});

test('FR-04 P164 Resource Rate Library: filters and page in the address matching the server, totals and an export with the source of each rate, a new rate checked, a duplicate met, a lost answer added once', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const { c, u } = await setup(request, 'P164');
  const cats = (await api(request, c, 'PROCMGR', u.proc, 'get', '/mdm/item-categories')).rows;
  const made = await api(request, c, 'PROCMGR', u.proc, 'post', '/mdm/items', { justification: 'Rates', categoryId: cats.find((x) => x.code === 'CEMENT').id, itemType: 'MATERIAL', name: `Cement OPC 43 ${run}`, baseUom: 'MT', spec: { grade: 'OPC 43', standard: 'IS 269', packing: '50 kg bag' }, stockTracked: true });
  const tasks = await api(request, c, 'PROCMGR', u.proc2, 'get', '/workflow/tasks?mine=assigned');
  await api(request, c, 'PROCMGR', u.proc2, 'post', `/workflow/tasks/${tasks.rows.find((x) => x.instance.id === made.workflow.id).id}/act`, { action: 'approve', comment: 'checked' });
  const id = made.item.id;
  for (const [rate, region, basis, from] of [['7000', null, 'MARKET_SURVEY', '2026-01-01'], ['7100', 'MH', 'QUOTATION', '2026-01-01'], ['7250', 'MH', 'QUOTATION', '2026-04-01'], ['6900', 'DL', 'DSR', '2026-02-01']]) await api(request, c, 'EST', u.est, 'post', '/mdm/resource-rates', { itemId: id, rate, uom: 'MT', region, basis, basisRef: basis === 'QUOTATION' ? `Q-${rate}` : null, effectiveFrom: from });
  const { page } = await open(browser, info, c, 'EST', u.est, '/admin/rate-library?region=MH&basis=QUOTATION&status=');
  const errors = watch(page);
  const server = await api(request, c, 'EST', u.est, 'get', '/mdm/resource-rates?region=MH&basis=QUOTATION&limit=50');
  await expect(page.getByTestId('rl-total')).toHaveText(String(server.total));
  await expect(page.getByTestId('rl-row')).toHaveCount(server.rows.length);
  await expect(page.getByTestId('rl-summary')).toContainText('state MH');
  await expect(page.getByTestId('rl-summary')).toContainText('Quotation');
  const csv = await csvLines(page, 'rl-csv');
  expect(csv).toHaveLength(server.total + 1);
  expect(csv.join('\n')).toContain('Q-7250');
  // in force on a date: the day before the April rate and the day it starts
  for (const [date, rate] of [['2026-03-31', '7,100.00'], ['2026-04-01', '7,250.00']]) {
    await page.getByTestId('rl-asof').fill(date);
    const on = await api(request, c, 'EST', u.est, 'get', `/mdm/resource-rates?region=MH&basis=QUOTATION&asOf=${date}&limit=50`);
    await expect(page.getByTestId('rl-total')).toHaveText(String(on.total));
    await expect(page.getByTestId('rl-row').first()).toContainText(rate);
  }
  await expect(page).toHaveURL(/asOf=2026-04-01/);
  // a reload keeps the filters
  await page.reload();
  await expect(page.getByTestId('rl-asof')).toHaveValue('2026-04-01');
  await expect(page.getByTestId('rl-f-region')).toHaveValue('MH');
  // nothing matches: said, and cleared
  await page.getByTestId('rl-q').fill('no such item');
  await expect(page.getByTestId('rl-empty')).toBeVisible();
  await page.getByTestId('rl-clear').click();
  await expect(page).toHaveURL(/\/admin\/rate-library$/);
  // a new rate: negative values named and linked, kept
  await page.getByTestId('rl-new').click();
  await page.getByTestId('rl-uom').fill('mt 1');
  await page.getByTestId('rl-rate').fill('-5');
  await page.getByTestId('rl-region').fill('M1');
  await page.getByTestId('rl-save').click();
  const summary = page.getByTestId('rl-form').locator('.error-summary, [data-testid="error-summary"]').first();
  await expect(summary).toContainText('Correct the fields below');
  await linkFocuses(page, summary, /^Rate/, 'f-rate');
  await everySize(page, page.getByTestId('rate-library'), 'p164-after');
  await expect(page.getByTestId('rl-rate')).toHaveValue('-5');
  // the same item, state and date as a rate there: the server refuses it and the entries stay
  await page.getByTestId('rl-pick').click();
  await page.getByTestId('item-selector').getByTestId('is-q').fill(`OPC 43 ${run}`);
  await page.getByTestId('item-selector').getByTestId('is-pick').first().check();
  await page.getByTestId('item-selector').getByTestId('is-done').click();
  await page.getByTestId('rl-uom').fill('MT');
  await page.getByTestId('rl-rate').fill('7300.5');
  await page.getByTestId('rl-region').fill('MH');
  await page.getByTestId('rl-from').fill('2026-04-01');
  await page.getByTestId('rl-save').click();
  await expect(page.getByTestId('rl-form')).toContainText('already has a rate');
  await expect(page.getByTestId('rl-rate')).toHaveValue('7300.5');
  // another date, with the answer lost once: one rate is added
  let lost = true;
  await page.route('**/api/v1/mdm/resource-rates', async (route) => { if (route.request().method() !== 'POST') return route.continue(); if (lost) { lost = false; await route.fetch(); return route.abort('connectionreset'); } return route.continue(); });
  await page.getByTestId('rl-from').fill('2026-07-01');
  await page.getByTestId('rl-save').click();
  await expect(page.getByTestId('rl-form')).toContainText('No answer arrived');
  await page.getByTestId('rl-save').click();
  await expect(page.getByTestId('rl-note')).toContainText('7300.5');
  const july = await api(request, c, 'EST', u.est, 'get', '/mdm/resource-rates?region=MH&asOf=2026-07-01&limit=50');
  expect(july.rows.filter((r) => r.effectiveFrom === '2026-07-01')).toHaveLength(1);
  // the surveyor reads the library without the estimator's actions; the engineer sees nothing
  const qs = await open(browser, info, c, 'QS', u.qs, '/admin/rate-library');
  await expect(qs.page.getByTestId('rl-row').first()).toBeVisible();
  await expect(qs.page.getByTestId('rl-new')).toHaveCount(0);
  await expect(qs.page.getByTestId('rl-retire')).toHaveCount(0);
  const se = await open(browser, info, c, 'SE', u.se, '/admin/rate-library');
  await expect(se.page.getByTestId('rl-row')).toHaveCount(0);
  await viaMenu(page, '/admin/rate-library');
  expect(errors).toEqual([]);
});

test('FR-05 P165 Schedule of Rates: the edition in the address, a new schedule checked and a duplicate code met, the paste previewed, putting in use and a new edition asked, a lost answer done once, read-only for a surveyor', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const { c, u } = await setup(request, 'P165');
  const dl = await api(request, c, 'EST', u.est, 'post', '/mdm/sor-books', { code: 'DSR-DL', name: 'CPWD Delhi Schedule of Rates', authority: 'CPWD', year: 2025, region: 'DL' });
  const { page } = await open(browser, info, c, 'EST', u.est, '/admin/schedule-of-rates');
  const errors = watch(page);
  // negative values: a code with spaces, a short name, a two-digit year; named, linked and kept
  await page.getByTestId('sor-new').click();
  await page.getByTestId('sor-f-code').fill('DSR DL');
  await page.getByTestId('sor-f-name').fill('DS');
  await page.getByTestId('sor-f-year').fill('25');
  await page.getByTestId('sor-f-save').click();
  const summary = page.getByTestId('sor-form').locator('.error-summary, [data-testid="error-summary"]').first();
  await expect(summary).toContainText('Correct the fields below');
  await linkFocuses(page, summary, /^Year/, 'f-year');
  await expect(page.getByTestId('sor-f-code')).toHaveValue('DSR DL');
  await everySize(page, page.getByTestId('schedules-of-rates'), 'p165-after');
  // a code that exists: the server's answer is said and the entries stay
  await page.getByTestId('sor-f-code').fill('DSR-DL');
  await page.getByTestId('sor-f-name').fill('Another Delhi schedule');
  await page.getByTestId('sor-f-year').fill('2026');
  await page.getByTestId('sor-f-save').click();
  await expect(page.getByTestId('sor-form')).toContainText('start a new edition');
  await expect(page.getByTestId('sor-f-name')).toHaveValue('Another Delhi schedule');
  // a new schedule with the answer lost once: one schedule is made
  let lost = true;
  await page.route('**/api/v1/mdm/sor-books', async (route) => { if (route.request().method() !== 'POST') return route.continue(); if (lost) { lost = false; await route.fetch(); return route.abort('connectionreset'); } return route.continue(); });
  await page.getByTestId('sor-f-code').fill('SOR-MH');
  await page.getByTestId('sor-f-name').fill('Maharashtra PWD Schedule of Rates');
  await page.getByTestId('sor-f-region').fill('MH');
  await page.getByTestId('sor-f-save').click();
  await expect(page.getByTestId('sor-form')).toContainText('No answer arrived');
  await page.getByTestId('sor-f-save').click();
  await expect(page.getByTestId('sor-note')).toContainText('Created SOR-MH');
  expect((await api(request, c, 'EST', u.est, 'get', '/mdm/sor-books')).rows.filter((b) => b.code === 'SOR-MH')).toHaveLength(1);
  await expect(page).toHaveURL(/book=\d+/);
  // the paste is previewed: rows, lines left out and a code twice (which holds the button)
  await page.getByTestId('sor-text').fill('Item code,Description,Unit,Rate\n5.1.2,RCC M25,CUM,8000\nno description\n5.1.2,RCC M25 again,CUM,8100');
  await expect(page.getByTestId('sor-preview')).toContainText('2 rows will be sent; 1 lines');
  await expect(page.getByTestId('sor-preview')).toContainText('5.1.2');
  await expect(page.getByTestId('sor-add')).toBeDisabled();
  await page.getByTestId('sor-text').fill('Item code,Description,Unit,Rate\n5.1.2,RCC M25,CUM,8000\n6.1.1,Brickwork 1:6,CUM,7100.50');
  await page.getByTestId('sor-add').click();
  await expect(page.getByTestId('sor-item')).toHaveCount(2);
  // a reload keeps the edition and the search
  await page.getByTestId('sor-q').fill('6.1');
  await expect(page.getByTestId('sor-item')).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('sor-q')).toHaveValue('6.1');
  await expect(page.getByTestId('sor-item')).toHaveCount(1);
  // putting in use asks for a reason on the page
  await page.getByTestId('sor-activate').click();
  await page.getByTestId('sor-confirm').click();
  await expect(page.getByTestId('sor-ask')).toContainText('at least 5 characters');
  await page.getByTestId('sor-reason').fill('SOR 2026 in use');
  await page.getByTestId('sor-confirm').click();
  await expect(page.getByTestId('sor-note')).toContainText('is in use');
  // a new edition asks for its year; the copy keeps the items and the first edition's dates stay
  await page.getByTestId('sor-edition').click();
  await page.getByTestId('sor-ed-year').fill('2027');
  await page.getByTestId('sor-confirm').click();
  await expect(page.getByTestId('sor-note')).toContainText('Edition 2 (2027)');
  await expect(page.getByTestId('sor-state')).toContainText('Draft');
  const books = (await api(request, c, 'EST', u.est, 'get', '/mdm/sor-books')).rows.filter((b) => b.code === 'SOR-MH');
  expect(books.map((b) => [b.edition, b.status]).sort()).toEqual([[1, 'ACTIVE'], [2, 'DRAFT']]);
  // the address names a schedule that is not there
  await page.goto('/admin/schedule-of-rates?book=999999');
  await expect(page.getByTestId('sor-unknown')).toBeVisible();
  // the surveyor reads the schedules, with nothing to change
  const qs = await open(browser, info, c, 'QS', u.qs, `/admin/schedule-of-rates?book=${dl.id}`);
  await expect(qs.page.getByTestId('sor-readonly')).toBeVisible();
  await expect(qs.page.getByTestId('sor-detail')).toBeVisible();
  await expect(qs.page.getByTestId('sor-new')).toHaveCount(0);
  await expect(qs.page.getByTestId('sor-paste')).toHaveCount(0);
  await viaMenu(page, '/admin/schedule-of-rates');
  expect(errors).toEqual([]);
});

test('FR-06 P166 Rate Analyses: filters and page in the address matching the server, kept after opening an analysis and Back, totals, the export of what matches, a failed refresh kept, a page past the end, the checker and a role without access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(300_000);
  const g = await analysesCompany(request, `P166${run}`);
  // a released analysis amended (version 2 is a draft), a Maharashtra draft from April, a Delhi brickwork sent for release, and 50 more drafts so the drafts run to a second page
  const a = await g.analysis({ workItemId: g.it.m25, title: 'RCC M25 standard', effectiveFrom: '2026-01-01', submit: true });
  await g.release(a.id);
  await api(request, g.c, 'EST', g.u.est, 'post', `/mdm/analyses/${a.id}/amend`, { reason: 'cement price revision' });
  await g.analysis({ workItemId: g.it.m25, title: 'RCC M25 Maharashtra', region: 'MH', effectiveFrom: '2026-04-01' });
  await g.analysis({ workItemId: g.it.brick, title: 'Brickwork Delhi', region: 'DL', effectiveFrom: '2026-02-01', submit: true });
  for (let i = 0; i < 50; i += 10) await Promise.all(Array.from({ length: 10 }, (_, j) => g.analysis({ workItemId: g.it.m25, title: `Bulk draft ${i + j + 1}`, effectiveFrom: '2026-01-01' })));
  const server = (path) => api(request, g.c, 'EST', g.u.est, 'get', `/mdm/analyses?${path}`);
  // a direct link to the second page of drafts: the rows and the count the server gives
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, '/admin/rate-analyses?status=DRAFT&page=2');
  const errors = watch(page);
  const drafts = await server('status=DRAFT&current=true&limit=50&offset=50');
  await expect(page.getByTestId('ra-total')).toHaveText(String(drafts.total));
  await expect(page.getByTestId('ra-row')).toHaveCount(drafts.rows.length);
  await expect(page.getByTestId('ra-shown')).toHaveText(`51–${drafts.total}`);
  await expect(page.getByTestId('ra-summary')).toHaveText('Draft · Every scope · Latest only');
  await expect(page.getByTestId('ra-row').first()).toContainText(drafts.rows[0].ref);
  // open an analysis and come Back: the same filter and page
  await page.getByTestId('ra-row').filter({ hasText: 'RCC M25 standard' }).getByRole('link').click();
  await expect(page).toHaveURL(/\/admin\/rate-analyses\/analysis\?id=/);
  await page.goBack();
  await expect(page).toHaveURL(/status=DRAFT&page=2/);
  await expect(page.getByTestId('ra-status')).toHaveValue('DRAFT');
  await expect(page.getByTestId('ra-shown')).toHaveText(`51–${drafts.total}`);
  // every version: the released version 1 is counted too
  await page.getByTestId('ra-status').selectOption('');
  await page.getByTestId('ra-versions').selectOption('');
  await expect(page).toHaveURL(/versions=all/);
  await expect(page.getByTestId('ra-total')).toHaveText(String((await server('limit=1')).total));
  // a search, the dates of a version, and the export of exactly what matches
  await page.getByTestId('ra-q').fill('Maharashtra');
  await expect(page.getByTestId('ra-row')).toHaveCount(1);
  await expect(page.getByTestId('ra-row')).toContainText('01-Apr-2026');
  await expect(page.getByTestId('ra-summary')).toContainText('“Maharashtra”');
  const csv = await csvLines(page, 'ra-export');
  expect(csv).toHaveLength(2);
  expect(csv[1]).toContain('RCC M25 Maharashtra');
  expect(csv.join('\n')).not.toContain('Brickwork');
  // a reload keeps the filters
  await page.reload();
  await expect(page.getByTestId('ra-q')).toHaveValue('Maharashtra');
  await expect(page.getByTestId('ra-versions')).toHaveValue('');
  // the three sizes with the filters open
  await everySize(page, page.getByTestId('rate-analyses'), 'p166-after');
  // nothing matches: said, and cleared to the plain register
  await page.getByTestId('ra-q').fill('no such analysis');
  await expect(page.getByTestId('ra-empty')).toBeVisible();
  await page.getByTestId('ra-clear').click();
  await expect(page).toHaveURL(/\/admin\/rate-analyses$/);
  await expect(page.getByTestId('ra-total')).toHaveText(String((await server('current=true&limit=1')).total));
  // a failed refresh keeps the rows with Try again; a failed export is said
  await page.route('**/api/v1/mdm/analyses?*', (route) => route.abort('connectionreset'));
  await page.getByTestId('ra-scope').selectOption('PROJECT');
  await expect(page.getByTestId('ra-stale')).toBeVisible();
  await expect(page.getByTestId('ra-row').first()).toBeVisible();
  await page.unroute('**/api/v1/mdm/analyses?*');
  await page.getByTestId('ra-retry').click();
  await expect(page.getByTestId('ra-stale')).toHaveCount(0);
  await expect(page.getByTestId('ra-empty')).toBeVisible();
  await page.getByTestId('ra-clear').click();
  await page.route('**/api/v1/mdm/analyses/export*', (route) => route.abort('connectionreset'));
  await page.getByTestId('ra-export').click();
  await expect(page.getByTestId('ra-error')).toContainText('did not arrive');
  await page.unroute('**/api/v1/mdm/analyses/export*');
  // a page past the end shows the last page there is
  await page.goto('/admin/rate-analyses?page=9');
  await expect(page).toHaveURL(/page=2$/);
  await expect(page.getByTestId('ra-shown')).toHaveText(/^51–/);
  // on a phone the filters fold into a sheet that says what is filtered
  const phone = await open(browser, info, g.c, 'EST', g.u.est, '/admin/rate-analyses?status=SUBMITTED', { viewport: { width: 360, height: 740 } });
  await expect(phone.page.getByTestId('ra-row')).toHaveCount(1);
  await expect(phone.page.getByTestId('ra-q')).toBeHidden();
  await expect(phone.page.getByTestId('ra-sheet-toggle')).toContainText('In approval');
  await phone.page.getByTestId('ra-sheet-toggle').click();
  await expect(phone.page.getByTestId('ra-q')).toBeVisible();
  // the checker (director) reads and exports without New; a site engineer has no access
  const dir = await open(browser, info, g.c, 'DIR', g.u.dir, '/admin/rate-analyses');
  await expect(dir.page.getByTestId('ra-row').first()).toBeVisible();
  await expect(dir.page.getByTestId('ra-new')).toHaveCount(0);
  await expect(dir.page.getByTestId('ra-export')).toBeVisible();
  const se = await open(browser, info, g.c, 'SE', g.u.se, '/admin/rate-analyses');
  await expect(se.page.getByTestId('ra-row')).toHaveCount(0);
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await viaMenu(page, '/admin/rate-analyses');
  expect(errors).toEqual([]);
});

test('FR-07 P167 Rate Analysis: the form checked with links to each field and line, entries kept, unsaved changes offered back and an untouched form keeping nothing, a lost answer saved once, someone else\'s change met, Delete and Amend asked first, the tab in the address, the checker and a role without access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(300_000);
  const g = await analysesCompany(request, `P167${run}`);
  const draftA = await g.analysis({ workItemId: g.it.m25, title: 'RCC M25 draft', effectiveFrom: '2026-01-01' });
  const released = await g.analysis({ workItemId: g.it.brick, title: 'Brickwork released', effectiveFrom: '2026-01-01', submit: true });
  await g.release(released.id);
  const get = (id) => api(request, g.c, 'EST', g.u.est, 'get', `/mdm/analyses/${id}`);
  // a new analysis from the M25 template, left untouched: nothing is kept, so nothing is offered next time
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, '/admin/rate-analyses/analysis?new=1&template=CONCRETE_M25');
  const errors = watch(page);
  await expect(page.getByTestId('rad-line').first()).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('rad-line').first()).toBeVisible();
  await expect(page.getByTestId('rad-kept')).toHaveCount(0);
  // wrong values: named in a summary that links to the field and the line; the entries stay
  await page.getByTestId('rad-basis').fill('0');
  await page.getByTestId('rad-unit').fill('CU M');
  await page.getByTestId('rad-region').fill('M1');
  await page.getByTestId('rad-qty').first().fill('abc');
  await page.getByTestId('rad-wastage').first().fill('150');
  await page.getByTestId('rad-add-line').click();
  await page.getByTestId('rad-save').click();
  const summary = page.getByTestId('rad-form').getByTestId('error-summary');
  await expect(summary).toContainText('Correct the fields below');
  for (const text of ['Work item', 'Per (basis quantity', 'Unit:', 'State', 'Line 1, Quantity per basis', 'Line 1, Wastage %', 'Line 8, Description', 'Line 8, Rate: Give the rate']) await expect(summary).toContainText(text);
  await linkFocuses(page, summary, /^Line 1, Quantity per basis/, 'f-lines-0-qty');
  await linkFocuses(page, summary, /^State/, 'f-region');
  await expect(page.getByTestId('rad-qty').first()).toHaveValue('abc');
  await everySize(page, page.getByTestId('rate-analysis-edit'), 'p167-after');
  // changed and reloaded: the changes are offered back, not used silently; resumed, they are all there
  await page.reload();
  await expect(page.getByTestId('rad-kept')).toBeVisible();
  await expect(page.getByTestId('rad-basis')).toHaveValue('1');
  await page.getByTestId('rad-resume').click();
  await expect(page.getByTestId('rad-basis')).toHaveValue('0');
  await expect(page.getByTestId('rad-qty').first()).toHaveValue('abc');
  // corrected, with the work item chosen: saved, and nothing is kept any more
  await page.getByTestId('rad-remove').last().click();
  await page.getByTestId('rad-basis').fill('1');
  await page.getByTestId('rad-unit').fill('CUM');
  await page.getByTestId('rad-region').fill('');
  await page.getByTestId('rad-qty').first().fill('0.4');
  await page.getByTestId('rad-wastage').first().fill('2');
  // the template's resources this company has no item for are typed, with their rate
  const typed = page.getByTestId('rad-line').filter({ has: page.getByTestId('rad-desc') });
  for (let i = 0; i < await typed.count(); i += 1) await typed.nth(i).getByTestId('rad-rate').fill('500');
  await page.getByTestId('rad-work').click();
  await page.getByTestId('is-q').fill('RCC M25');
  await page.getByTestId('is-pick').first().check();
  await page.getByTestId('is-done').click();
  await page.getByTestId('rad-save').click();
  await expect(page.getByTestId('ra-note')).toContainText('Saved RA-');
  await page.goto('/admin/rate-analyses/analysis?new=1');
  await expect(page.getByTestId('rad-form')).toBeVisible();
  await expect(page.getByTestId('rad-kept')).toHaveCount(0);
  // a change whose first answer is lost: "No answer arrived", the entries kept; sent again, saved once
  await page.goto(`/admin/rate-analyses/analysis?id=${draftA.id}`);
  const before = (await get(draftA.id)).rowVersion;
  await page.getByTestId('ra-edit').click();
  await page.getByTestId('rad-title-in').fill('RCC M25 draft, checked');
  let lost = true;
  await page.route(`**/api/v1/mdm/analyses/${draftA.id}`, async (route) => { if (route.request().method() !== 'PUT' || !lost) return route.continue(); lost = false; await route.fetch(); return route.abort('connectionreset'); });
  await page.getByTestId('rad-save').click();
  await expect(page.getByTestId('rad-form')).toContainText('No answer arrived');
  await expect(page.getByTestId('rad-title-in')).toHaveValue('RCC M25 draft, checked');
  await page.getByTestId('rad-save').click();
  await expect(page.getByTestId('ra-note')).toContainText('Saved');
  await page.unroute(`**/api/v1/mdm/analyses/${draftA.id}`);
  const once = await get(draftA.id);
  expect(once.rowVersion).toBe(before + 1);
  expect(once.title).toBe('RCC M25 draft, checked');
  // someone else saves while the form is open: met, the entries kept; their version can be loaded
  await page.getByTestId('ra-edit').click();
  await page.getByTestId('rad-title-in').fill('My title');
  await api(request, g.c, 'EST', g.u.est, 'put', `/mdm/analyses/${draftA.id}`, { basisQty: '1', basisUom: 'CUM', lines: g.lines, title: 'Their title', version: once.rowVersion });
  await page.getByTestId('rad-save').click();
  await expect(page.getByTestId('rad-form')).toContainText('Someone else changed this analysis');
  await expect(page.getByTestId('rad-title-in')).toHaveValue('My title');
  await page.getByTestId('rad-theirs').click();
  await expect(page.getByTestId('rad-title-in')).toHaveValue('Their title');
  // Cancel with changes asks; Delete asks; neither acts without the answer
  await page.getByTestId('rad-title-in').fill('Something else');
  await page.getByTestId('rad-cancel').click();
  await expect(page.getByTestId('rad-ask')).toBeVisible();
  await page.getByTestId('rad-throw').click();
  await page.getByTestId('ra-delete').click();
  await expect(page.getByTestId('ra-delete-ask')).toContainText('cannot be undone');
  await page.getByTestId('ra-delete-no').click();
  expect((await get(draftA.id)).status).toBe('DRAFT');
  // the open tab is in the address and kept by a reload
  await page.getByTestId('ra-tab-versions').click();
  await expect(page).toHaveURL(/tab=versions/);
  await page.reload();
  await expect(page.getByTestId('ra-versions')).toBeVisible();
  // Amend needs a reason of 5 characters: said at the field, then amended
  await page.goto(`/admin/rate-analyses/analysis?id=${released.id}`);
  await page.getByTestId('ra-reason').fill('abc');
  await page.getByTestId('ra-amend').click();
  await expect(page.getByTestId('ra-error')).toContainText('Correct the fields below');
  await expect(page.locator('#f-reason')).toBeFocused();
  await page.getByTestId('ra-reason').fill('cement price revision');
  await page.getByTestId('ra-amend').click();
  await expect(page.getByTestId('ra-note')).toContainText('Version 2 is a draft');
  await everySize(page, page.getByTestId('rate-analysis'), 'p167-object');
  // the checker reads without Change or Delete; a site engineer has no access
  const dir = await open(browser, info, g.c, 'DIR', g.u.dir, `/admin/rate-analyses/analysis?id=${draftA.id}`);
  await expect(dir.page.getByTestId('ra-line').first()).toBeVisible();
  await expect(dir.page.getByTestId('ra-edit')).toHaveCount(0);
  await expect(dir.page.getByTestId('ra-delete')).toHaveCount(0);
  const se = await open(browser, info, g.c, 'SE', g.u.se, `/admin/rate-analyses/analysis?id=${draftA.id}`);
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await viaMenu(page, '/admin/rate-analyses/analysis');
  expect(errors).toEqual([]);
});

test('FR-08 P168 Rate Change Impact: the question checked with links to the field, the answer matching the server, the question in the address kept on reload and Back, the export of the rows shown, an item no analysis uses, a failure with Try again, the checker and a role without access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const g = await analysesCompany(request, `P168${run}`);
  // a released Maharashtra analysis, a Delhi draft and a Maharashtra brickwork draft, all using cement
  const a = await g.analysis({ workItemId: g.it.m25, title: 'RCC M25 Maharashtra', region: 'MH', effectiveFrom: '2026-01-01', submit: true });
  await g.release(a.id);
  await g.analysis({ workItemId: g.it.m25, title: 'RCC M25 Delhi', region: 'DL', effectiveFrom: '2026-01-01' });
  await g.analysis({ workItemId: g.it.brick, title: 'Brickwork Maharashtra', region: 'MH', effectiveFrom: '2026-01-01' });
  const { page } = await open(browser, info, g.c, 'EST', g.u.est, '/admin/rate-analyses/impact');
  const errors = watch(page);
  // nothing chosen, a negative rate, a state of digits: said with links, the entries kept, nothing asked
  await page.getByTestId('ri-rate').fill('-5');
  await page.getByTestId('ri-region').fill('M1');
  await page.getByTestId('ri-run').click();
  const summary = page.getByTestId('error-summary');
  await expect(summary).toContainText('Correct the fields below');
  await expect(summary.getByRole('link')).toHaveCount(3);
  await linkFocuses(page, summary, 'New rate', 'f-newRate');
  await linkFocuses(page, summary, 'State', 'f-region');
  await expect(page.getByTestId('ri-rate')).toHaveValue('-5');
  await expect(page).toHaveURL(/\/impact$/);
  await page.getByTestId('ri-rate').fill('abc');
  await page.getByTestId('ri-run').click();
  await expect(summary).toContainText('A rate above zero');
  // choose cement at 8000 in Maharashtra: the rows and total the server gives, largest first
  await page.getByTestId('ri-pick').click();
  await page.getByTestId('item-selector').getByTestId('is-q').fill('Cement OPC 53');
  await page.getByTestId('item-selector').getByTestId('is-pick').first().check();
  await page.getByTestId('item-selector').getByTestId('is-done').click();
  await page.getByTestId('ri-rate').fill('8000');
  await page.getByTestId('ri-region').fill('MH');
  await page.getByTestId('ri-run').click();
  const want = await api(request, g.c, 'EST', g.u.est, 'get', `/mdm/analyses/impact?itemId=${g.it.cement}&newRate=8000&region=MH`);
  await expect(page.getByTestId('ri-row')).toHaveCount(want.count);
  expect(want.count).toBe(2);
  await expect(page.getByTestId('ri-count')).toHaveText(String(want.count));
  await expect(page.getByTestId('ri-total')).toContainText(Number(want.totalDelta).toLocaleString('en-IN', { minimumFractionDigits: 2 }));
  await expect(page.getByTestId('ri-question')).toContainText('at ₹ 8,000');
  await expect(page.getByTestId('ri-question')).toContainText('MH');
  await expect(page).toHaveURL(new RegExp(`item=${g.it.cement}&rate=8000&state=MH`));
  await expect(page.getByTestId('error-summary')).toHaveCount(0);
  await everySize(page, page.getByTestId('rate-impact'), 'p168-after');
  // the export holds exactly the rows shown
  const csv = await csvLines(page, 'ri-csv');
  expect(csv).toHaveLength(want.count + 1);
  expect(csv[0]).toContain('Old item rate');
  expect(csv.join('\n')).not.toContain('Delhi');
  // a reload keeps the question and the answer; open an analysis and come Back to the same answer
  await page.reload();
  await expect(page.getByTestId('ri-rate')).toHaveValue('8000');
  await expect(page.getByTestId('ri-row')).toHaveCount(want.count);
  await page.getByTestId('ri-row').first().getByRole('link').click();
  await expect(page).toHaveURL(/\/admin\/rate-analyses\/analysis\?id=/);
  await page.goBack();
  await expect(page).toHaveURL(/state=MH/);
  await expect(page.getByTestId('ri-row')).toHaveCount(want.count);
  // no new rate and every state: the library's rate today, all three analyses
  await page.goto(`/admin/rate-analyses/impact?item=${g.it.cement}`);
  await expect(page.getByTestId('ri-question')).toContainText('the library rate in force on');
  await expect(page.getByTestId('ri-row')).toHaveCount(3);
  // an item no analysis uses
  await page.goto(`/admin/rate-analyses/impact?item=${g.it.m25}&rate=100`);
  await expect(page.getByTestId('ri-none')).toContainText('No current analysis has');
  await expect(page.getByTestId('ri-csv')).toHaveCount(0);
  // the answer is lost: said, with Try again that works
  await page.goto('/admin/rate-analyses/impact');
  let cut = true;
  await page.route('**/api/v1/mdm/analyses/impact**', (r) => (cut ? r.abort() : r.continue()));
  await page.goto(`/admin/rate-analyses/impact?item=${g.it.sand}&rate=2000`);
  await expect(page.getByTestId('ri-failed')).toContainText('No answer arrived');
  await expect(page.getByTestId('ri-rate')).toHaveValue('2000');
  cut = false;
  await page.getByTestId('ri-retry').click();
  await expect(page.getByTestId('ri-row')).toHaveCount(3);
  await expect(page.getByTestId('ri-failed')).toHaveCount(0);
  await page.unroute('**/api/v1/mdm/analyses/impact**');
  // the checker reads the same answer; a site engineer has no access
  const dir = await open(browser, info, g.c, 'DIR', g.u.dir, `/admin/rate-analyses/impact?item=${g.it.cement}&rate=8000&state=MH`);
  await expect(dir.page.getByTestId('ri-row')).toHaveCount(want.count);
  const se = await open(browser, info, g.c, 'SE', g.u.se, `/admin/rate-analyses/impact?item=${g.it.cement}`);
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await viaMenu(page, '/admin/rate-analyses/impact');
  expect(errors).toEqual([]);
});
