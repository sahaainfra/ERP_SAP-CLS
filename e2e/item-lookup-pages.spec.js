import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';
import { api, company, everySize, open, people, watch } from './cls-page-helpers.js';

// Development-header mode (port 3100; ff.mdm.p16608, ff.mdm.p0602 and ff.mdm.p0603 are on in test). P156 Labour Code Rules and P157 Pay Components (the shared CommonMasterPage.jsx), P158 Lookup List
// Manager (LookupListManagerPage.jsx), P159 Item Master (ItemMasterPage.jsx with ListReport's address state) and P160 Item (ItemPage.jsx): filters and dates in the address that match the server, the
// list checked on the page with an error summary, a switch with unsaved edits asked first, someone else's change met and a lost answer saved once; the category and the list's search kept through an item
// and Back; the item's tab in the address, its actions checked, a conflict met and a lost answer acted on once, read-only for a non-steward. Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const IST = (n = 0) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const run = Date.now().toString(36).slice(-4).toUpperCase();
async function setup(request, code) {
  const c = await company(request, `${code}${run}`);
  const t = code.toLowerCase();
  const u = { acc: `${t}-acc`, proc: `${t}-proc`, proc2: `${t}-proc2`, sys: `${t}-sys`, sys2: `${t}-sys2`, se: `${t}-se`, emp: `${t}-emp` };
  people(c, [[u.acc, ['ACCMGR'], 'Anita Accounts'], [u.proc, ['PROCMGR'], 'Pramod Purchase'], [u.proc2, ['PROCMGR'], 'Priya Purchase'], [u.sys, ['SYSADM'], 'Sam Admin'], [u.sys2, ['SYSADM'], 'Sara Admin'], [u.se, ['SE'], 'Seema Engineer'], [u.emp, ['EMP'], 'Esha Employee']]);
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
/** An item through its approval by a second purchase manager (the steward of the category). */
async function item(request, c, u, name, grade = 'OPC 53', catCode = 'CEMENT') {
  const cats = (await api(request, c, 'PROCMGR', u.proc, 'get', '/mdm/item-categories')).rows;
  const r = await api(request, c, 'PROCMGR', u.proc, 'post', '/mdm/items', { justification: 'Needed on the Alpha project', categoryId: cats.find((x) => x.code === catCode).id, itemType: 'MATERIAL', name, baseUom: 'MT', spec: { grade, standard: grade.startsWith('OPC') ? 'IS 269' : 'IS 1489', packing: '50 kg bag' }, stockTracked: true, standardRate: '7200', uoms: [{ uom: 'BAG', factorToBase: '0.05' }] });
  const tasks = await api(request, c, 'PROCMGR', u.proc2, 'get', '/workflow/tasks?mine=assigned');
  await api(request, c, 'PROCMGR', u.proc2, 'post', `/workflow/tasks/${tasks.rows.find((x) => x.instance.id === r.workflow.id).id}/act`, { action: 'approve', comment: 'checked the specification' });
  return { ...r.item, cats };
}

test('FR-01 P156 Labour Code Rules: the code filter in the address (refused by the server before), totals and export, the day before and the day the Codes apply, read-only for the checker', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const { c, u } = await setup(request, 'P156');
  const { page } = await open(browser, info, c, 'ACCMGR', u.acc, '/admin/master-data/common/labour-rules?filter=WAGES');
  const errors = watch(page);
  await expect(page.getByTestId('cm-filter-labour-rules')).toHaveValue('WAGES');
  const server = await api(request, c, 'ACCMGR', u.acc, 'get', '/mdm/common/labour-rules?codeKind=WAGES&limit=200');
  await expect(page.getByTestId('cm-total-labour-rules')).toHaveText(String(server.total));
  await expect(page.getByTestId('cm-row-labour-rules')).toHaveCount(server.rows.length);
  await expect(page.getByTestId('cm-summary-labour-rules')).toContainText('Code on Wages');
  await expect(page.getByTestId('cm-retry-labour-rules')).toHaveCount(0);
  expect(await csvLines(page, 'cm-csv-labour-rules')).toHaveLength(server.total + 1);
  await everySize(page, page.getByTestId('cm-page-labour-rules'), 'p156-after');
  // the date boundary of the Codes (21-11-2025): the page answers what the server answers on each day
  await page.getByTestId('cm-filter-labour-rules').selectOption('');
  for (const [date, shown] of [['2025-11-20', '20-Nov-2025'], ['2025-11-21', '21-Nov-2025']]) {
    await page.getByTestId('cm-asof-labour-rules').fill(date);
    const on = await api(request, c, 'ACCMGR', u.acc, 'get', `/mdm/common/labour-rules?asOf=${date}&limit=1`);
    await expect(page.getByTestId('cm-total-labour-rules')).toHaveText(String(on.total));
    await expect(page.getByTestId('cm-inforce-labour-rules')).toContainText(shown);
  }
  await expect(page).toHaveURL(/asOf=2025-11-21/);
  // the purchase manager reads the rules and has nothing to change
  const p = await open(browser, info, c, 'PROCMGR', u.proc, '/admin/master-data/common/labour-rules');
  await expect(p.page.getByTestId('cm-row-labour-rules').first()).toBeVisible();
  await expect(p.page.getByTestId('cm-new-labour-rules')).toHaveCount(0);
  await viaMenu(page, '/admin/master-data/common/labour-rules');
  expect(errors).toEqual([]);
});

test('FR-02 P157 Pay Components: the wage class in the address (refused by the server before), totals and export, an empty result said, a viewer and an employee', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const { c, u } = await setup(request, 'P157');
  const { page } = await open(browser, info, c, 'ACCMGR', u.acc, '/admin/master-data/common/pay-components?filter=EXCLUDED');
  const errors = watch(page);
  const server = await api(request, c, 'ACCMGR', u.acc, 'get', '/mdm/common/pay-components?wageClass=EXCLUDED&limit=200');
  await expect(page.getByTestId('cm-total-pay-components')).toHaveText(String(server.total));
  await expect(page.getByTestId('cm-row-pay-components')).toHaveCount(server.rows.length);
  for (const r of server.rows) await expect(page.getByTestId('cm-page-pay-components')).toContainText(r.code);
  await expect(page.getByTestId('cm-summary-pay-components')).toContainText('Excluded');
  expect(await csvLines(page, 'cm-csv-pay-components')).toHaveLength(server.total + 1);
  await everySize(page, page.getByTestId('cm-page-pay-components'), 'p157-after');
  // a search that finds nothing: said, with the filters, and cleared in one step
  await page.goto('/admin/master-data/common/pay-components?q=ZZNOTHING');
  await expect(page.getByTestId('cm-total-pay-components')).toHaveText('0');
  await expect(page.getByTestId('cm-row-pay-components')).toHaveCount(0);
  await page.getByTestId('cm-clear-pay-components').click();
  await expect(page).not.toHaveURL(/ZZNOTHING/);
  const all = await api(request, c, 'ACCMGR', u.acc, 'get', '/mdm/common/pay-components?limit=1');
  await expect(page.getByTestId('cm-total-pay-components')).toHaveText(String(all.total));
  const p = await open(browser, info, c, 'PROCMGR', u.proc, '/admin/master-data/common/pay-components');
  await expect(p.page.getByTestId('cm-new-pay-components')).toHaveCount(0);
  const emp = await open(browser, info, c, 'EMP', u.emp, '/admin/master-data/common/pay-components');
  await expect(emp.page.getByRole('heading', { name: /You do not have access/ })).toBeVisible();
  await viaMenu(page, '/admin/master-data/common/pay-components');
  expect(errors).toEqual([]);
});

test('FR-03 P158 Lookup List Manager: list and search in the address, totals, the grid checked with an error summary, unsaved edits asked before switching, someone else\'s change met, a lost answer saved once', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const { c, u } = await setup(request, 'P158');
  const { page } = await open(browser, info, c, 'SYSADM', u.sys, '/admin/master-data/lookup-manager?list=WEATHER&q=rain');
  const errors = watch(page);
  const server = await api(request, c, 'SYSADM', u.sys, 'get', '/mdm/lookup-lists/WEATHER?all=true&lang=en');
  const rain = server.rows.filter((r) => /rain/i.test(`${r.code} ${r.labelEn} ${r.labelHi ?? ''}`));
  await expect(page.getByTestId('llm-list')).toHaveValue('WEATHER');
  await expect(page.getByTestId('llm-total')).toHaveText(String(server.rows.length));
  await expect(page.getByTestId('llm-active')).toHaveText(String(server.rows.filter((r) => r.active).length));
  await expect(page.getByTestId('llm-shown')).toHaveText(String(rain.length));
  await expect(page.getByTestId('llm-row')).toHaveCount(rain.length);
  await expect(page.getByTestId('llm-summary')).toContainText('Search "rain"');
  await expect(page.getByTestId('llm-dirty')).toHaveText('None');
  // nothing switched off yet: said, not an empty grid
  await page.getByTestId('llm-show').selectOption('inactive');
  await expect(page).toHaveURL(/show=inactive/);
  await expect(page.getByTestId('llm-empty')).toBeVisible();
  await page.getByTestId('llm-show').selectOption('all');
  await page.getByTestId('llm-q').fill('');
  await expect(page.getByTestId('llm-row')).toHaveCount(server.rows.length);
  await everySize(page, page.getByTestId('mdm-lookup-manager'), 'p158-after');

  // a new value with a label but no code, another with a code already in the list, no reason: the summary names them and links to the cell; the entries stay
  await page.getByTestId('llm-add').click();
  await page.getByTestId('llm-en').last().fill('Dust storm');
  await page.getByTestId('llm-add').click();
  await page.getByTestId('llm-code').last().fill(server.rows[0].code);
  await page.getByTestId('llm-en').last().fill('Again');
  await expect(page.getByTestId('llm-dirty')).toHaveText('2');
  await page.getByTestId('llm-save').click();
  const summary = page.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Give a code');
  await expect(summary).toContainText(`${server.rows[0].code} is already in row 1`);
  await expect(summary).toContainText('Say why');
  await summary.getByRole('link').filter({ hasText: 'Give a code' }).click();
  await expect(page.locator(`#f-values-${server.rows.length}-code`)).toBeFocused();
  await expect(page.getByTestId('llm-en').nth(server.rows.length)).toHaveValue('Dust storm');
  await everySize(page, page.getByTestId('mdm-lookup-manager'), 'p158-after-errors');

  // switching list with unsaved edits asks first; staying keeps them
  await page.getByTestId('llm-list').selectOption('DELAY_CAUSE');
  await expect(page.getByTestId('llm-unsaved')).toBeVisible();
  await page.getByTestId('llm-stay').click();
  await expect(page.getByTestId('llm-list')).toHaveValue('WEATHER');
  await expect(page.getByTestId('llm-en').nth(server.rows.length)).toHaveValue('Dust storm');

  // the second administrator saves a change meanwhile: this save is refused as a conflict, the edits stay, and Reload shows theirs
  await page.locator(`#f-values-${server.rows.length}-code`).fill('DUST');
  await page.getByTestId('llm-code').last().fill('SMOG');
  await page.getByTestId('llm-en').last().fill('Smog');
  await page.getByTestId('llm-reason').fill('Dust storms and smog stop work at the sites');
  const theirs = server.rows.map((r, i) => ({ code: r.code, labelEn: i === 0 ? `${r.labelEn} sky` : r.labelEn, labelHi: r.labelHi, sortOrder: (i + 1) * 10, active: r.active }));
  await api(request, c, 'SYSADM', u.sys2, 'put', '/mdm/lookup-lists/WEATHER', { values: theirs, reason: 'Wording agreed with the site teams' });
  await page.getByTestId('llm-save').click();
  await expect(summary).toContainText('Someone else changed this list');
  await expect(page.getByTestId('llm-reason')).toHaveValue('Dust storms and smog stop work at the sites');
  await expect(page.getByTestId('llm-code').last()).toHaveValue('SMOG');
  await page.getByTestId('llm-reload').click();
  await expect(page.getByTestId('llm-en').first()).toHaveValue(`${server.rows[0].labelEn} sky`);
  await expect(page.getByTestId('llm-dirty')).toHaveText('None');

  // a lost answer: said, the edits kept; pressing Save again saves them once
  await page.getByTestId('llm-add').click();
  await page.getByTestId('llm-code').last().fill('DUST');
  await page.getByTestId('llm-en').last().fill('Dust storm');
  await page.getByTestId('llm-reason').fill('Dust storms stop work at the Rajasthan sites');
  let cut = true;
  await page.route('**/api/v1/mdm/lookup-lists/WEATHER', async (route) => {
    if (route.request().method() !== 'PUT' || !cut) return route.continue();
    cut = false;
    await route.fetch();
    await route.abort('connectionreset');
  });
  await page.getByTestId('llm-save').click();
  await expect(summary).toContainText('No answer arrived');
  await expect(page.getByTestId('llm-code').last()).toHaveValue('DUST');
  await page.getByTestId('llm-save').click();
  await expect(page.getByTestId('llm-note')).toContainText('1 added');
  const after = await api(request, c, 'SYSADM', u.sys, 'get', '/mdm/lookup-lists/WEATHER?all=true&lang=en');
  expect(after.rows.filter((r) => r.code === 'DUST')).toHaveLength(1);
  await expect(page.getByTestId('llm-total')).toHaveText(String(after.rows.length));
  await page.reload();
  await expect(page.getByTestId('llm-list')).toHaveValue('WEATHER');

  // the accounts manager reads lists in the register, but the manager is not theirs
  const a = await open(browser, info, c, 'ACCMGR', u.acc, '/admin/master-data/lookup-manager');
  await expect(a.page.getByRole('heading', { name: /You do not have access/ })).toBeVisible();
  await viaMenu(page, '/admin/master-data/lookup-manager');
  expect(errors).toEqual([]);
});

test('FR-04 P159 Item Master: the category and the list\'s search in the address match the server, kept through an item and Back, the tree folded on a phone, an unknown category said', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const { c, u } = await setup(request, 'P159');
  const one = await item(request, c, u, 'OPC 53 grade cement');
  await item(request, c, u, 'PPC fly ash cement', 'PPC');
  const cement = one.cats.find((x) => x.code === 'CEMENT');
  const { page } = await open(browser, info, c, 'PROCMGR', u.proc, `/admin/items?category=${cement.id}`);
  const errors = watch(page);
  await expect(page.getByTestId('im-scope')).toContainText(cement.name);
  const server = await api(request, c, 'PROCMGR', u.proc, 'get', `/mdm/items/register?filter[categoryId][in]=${cement.id}&page=1&pageSize=25`);
  await expect(page.locator('[data-testid^="row-"]')).toHaveCount(server.length ?? server.rows?.length ?? 2);
  await page.getByRole('searchbox', { name: /Search/ }).fill('OPC');
  await expect(page).toHaveURL(/q=OPC/);
  await expect(page).toHaveURL(new RegExp(`category=${cement.id}`));
  await expect(page.locator('[data-testid^="row-"]')).toHaveCount(1);
  await everySize(page, page.getByTestId('item-master'), 'p159-after');
  // open the item, then the link back: the same category and search
  await page.locator('[data-testid^="row-"]').first().getByRole('link').first().click();
  await expect(page.getByTestId('item-page')).toBeVisible();
  await page.getByTestId('item-page').locator('.it-back a').click();
  await expect(page).toHaveURL(new RegExp(`category=${cement.id}`));
  await expect(page.getByRole('searchbox', { name: /Search/ })).toHaveValue('OPC');
  await expect(page.locator('[data-testid^="row-"]')).toHaveCount(1);
  await expect(page.getByTestId('im-scope')).toBeVisible();
  // on a phone the tree folds behind a button that names the category
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.getByTestId('im-cat-all')).toBeHidden();
  await expect(page.getByTestId('im-cats-toggle')).toContainText(cement.name);
  await page.getByTestId('im-cats-toggle').click();
  await expect(page.getByTestId('im-cats-toggle')).toHaveAttribute('aria-expanded', 'true');
  await page.getByTestId('im-cat-all').click();
  await expect(page).not.toHaveURL(/category=/);
  await expect(page.getByTestId('im-scope')).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  // a category that is not this company's: said, and every item shown
  await page.goto('/admin/items?category=999999');
  await expect(page.getByTestId('im-scope-unknown')).toBeVisible();
  await viaMenu(page, '/admin/items');
  expect(errors).toEqual([]);
});

test('FR-05 P160 Item: the tab in the address, a change checked with an error summary and the entries kept, someone else\'s change met, a lost answer acted on once, read-only for a non-steward', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const { c, u } = await setup(request, 'P160');
  const it = await item(request, c, u, 'OPC 53 grade cement');
  const { page } = await open(browser, info, c, 'PROCMGR', u.proc, `/admin/items/item?id=${it.id}&tab=uoms`);
  const errors = watch(page);
  await expect(page.getByTestId('it-tab-uoms')).toHaveAttribute('aria-selected', 'true');
  await page.reload();
  await expect(page.getByTestId('it-uoms')).toBeVisible();
  await page.getByTestId('it-tab-spec').click();
  await expect(page).toHaveURL(/tab=spec/);
  await everySize(page, page.getByTestId('item-page'), 'p160-after');

  // an empty name and a rate in words: the summary is focused, names both, links to the field; the description typed stays
  await page.getByTestId('it-edit').click();
  await page.getByTestId('it-edit-name').fill('');
  await page.getByTestId('it-edit-rate').fill('seven thousand');
  await page.getByTestId('it-edit-desc').fill('Bags of 50 kg from the approved makes');
  await page.getByTestId('it-edit-save').click();
  const summary = page.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Give the item a name');
  await expect(summary).toContainText('A rate in rupees');
  await summary.getByRole('link').filter({ hasText: 'Give the item a name' }).click();
  await expect(page.locator('#f-name')).toBeFocused();
  await expect(page.getByTestId('it-edit-desc')).toHaveValue('Bags of 50 kg from the approved makes');
  await everySize(page, page.getByTestId('it-edit-form'), 'p160-after-errors');

  // someone else changes the item first: a conflict, the entries stay, Reload brings their version
  await page.getByTestId('it-edit-name').fill('OPC 53 grade cement (bulk)');
  await page.getByTestId('it-edit-rate').fill('7250');
  const now = await api(request, c, 'PROCMGR', u.proc2, 'get', `/mdm/items/${it.id}`);
  await api(request, c, 'PROCMGR', u.proc2, 'put', `/mdm/items/${it.id}`, { description: 'Changed by the other steward', version: now.rowVersion });
  await page.getByTestId('it-edit-save').click();
  await expect(summary).toContainText('changed by someone else');
  await expect(page.getByTestId('it-edit-name')).toHaveValue('OPC 53 grade cement (bulk)');
  await page.getByTestId('it-reload').click();
  await expect(page.getByTestId('it-edit-form')).toHaveCount(0);

  // a lost answer: said, the entries kept; pressing Save again changes the item once
  await page.getByTestId('it-edit').click();
  await page.getByTestId('it-edit-rate').fill('7250');
  await page.getByTestId('it-edit-reason').fill('Rate agreed for the quarter');
  let cut = true;
  await page.route(`**/api/v1/mdm/items/${it.id}`, async (route) => {
    if (route.request().method() !== 'PUT' || !cut) return route.continue();
    cut = false;
    await route.fetch();
    await route.abort('connectionreset');
  });
  const before = await api(request, c, 'PROCMGR', u.proc, 'get', `/mdm/items/${it.id}`);
  await page.getByTestId('it-edit-save').click();
  await expect(summary).toContainText('No answer arrived');
  await expect(page.getByTestId('it-edit-rate')).toHaveValue('7250');
  await page.getByTestId('it-edit-save').click();
  await expect(page.getByTestId('it-done')).toHaveText('Saved.');
  await expect(page.getByTestId('it-rate')).toContainText('7250');
  const after = await api(request, c, 'PROCMGR', u.proc, 'get', `/mdm/items/${it.id}`);
  expect(after.rowVersion).toBe(before.rowVersion + 1);

  // a new version from yesterday and a short reason: refused on the page; out of use needs a reason
  await page.getByTestId('it-version').click();
  await page.getByTestId('it-v-from').fill(IST(-1));
  await page.getByTestId('it-v-why').fill('Bulk');
  await page.getByTestId('it-v-send').click();
  await expect(summary).toContainText('today or a later date');
  await expect(summary).toContainText('at least 10 characters');
  await expect(page.getByTestId('it-v-why')).toHaveValue('Bulk');
  await page.getByTestId('it-status').click();
  await page.getByTestId('it-status-confirm').click();
  await expect(summary).toContainText('Say why');

  // a site engineer reads the item: no action
  const se = await open(browser, info, c, 'SE', u.se, `/admin/items/item?id=${it.id}`);
  await expect(se.page.getByTestId('item-page')).toBeVisible();
  await expect(se.page.getByTestId('it-actions')).toHaveCount(0);
  await viaMenu(page, '/admin/items/item');
  expect(errors).toEqual([]);
});
