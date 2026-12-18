// Parts 23.07–23.08 (briefs P661–P665): e-invoices, e-way bills, GST settings, the GSTR-2B reconciliation and the GST & TDS returns.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { api, noOverflow, open } from './hse-helpers.js';
import { gstWorld, userOf } from './gst-fixture.js';

// P661–P665 at desktop, tablet and phone on the GST fixture (e2e/gst-fixture.js: five tax invoices, one IRN generated and one failed at the IRP, an e-way
// bill, the settings in force and a second version waiting for the CFO, GSTR-2B of last month imported, the ITC review waiting for the CFO, GSTR-1
// prepared): the registers keep their tab and search in the address and on Back and export every row with the grant only; e-way bills open under their
// own route for the store; a form opened by its link is refused to who may not save it; the forms check before they send with a focused error summary
// and keep what was typed; the actions ask on the page; a missing record says so; the period, category, review, quarter and tab are kept in the address;
// exports and filing are offered only with their grant.
const worlds = {};
const worldOf = (request, info) => { worlds[info.project.name] ??= gstWorld(request, `gs${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[info.project.name]; };
const download = async (page, button) => { const [file] = await Promise.all([page.waitForEvent('download'), button.click()]); return { name: file.suggestedFilename(), text: readFileSync(await file.path()).toString() }; };
const csvOf = async (page, root) => {
  const exports = root.getByTestId('export-menu');
  if (!(await exports.getByRole('button', { name: 'CSV' }).isVisible())) await exports.locator('summary').click();
  const { text } = await download(page, exports.getByRole('button', { name: 'CSV' })); await page.keyboard.press('Escape'); return text;
};
const esc = (s) => s.replace(/[/.\-()]/g, '\\$&');
// an e-invoice or e-way bill: its number in the table; on a phone the card begins with its document or its EWB number
const einv = (root, x) => root.getByRole('link', { name: new RegExp(`^(${esc(x.docNo)}|${esc(x.documentNo)})(?![0-9_/-])`) });
const ewb = (root, x) => root.getByRole('link', { name: new RegExp(`^(${esc(x.docNo)}${x.ewbNo ? `|${esc(x.ewbNo)}` : ''})(?![0-9_/-])`) });
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, userOf(w, role), path);

test('P661 e-invoices: search and tab in the address and kept on Back, export with the grant, a missing e-invoice says so, cancel asks on the page (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/e-invoices');
  const list = page.getByTestId('gst-register');
  const csv = await csvOf(page, list);
  expect(csv).toContain(w.einv.docNo); expect(csv).toContain(w.failed.docNo);
  await list.getByRole('searchbox').first().fill(w.einv.documentNo);
  await expect(page).toHaveURL(/q=/);
  await expect(einv(list, w.failed)).toHaveCount(0);
  await einv(list, w.einv).first().click();
  await expect(page.getByTestId('gst-einvoice')).toHaveAttribute('data-status', 'GENERATED');
  await page.goBack();
  await expect(page.getByTestId('gst-register').getByRole('searchbox').first()).toHaveValue(w.einv.documentNo);
  // the tab is kept in the address; the list's own search does not follow into the other tab; Left and Right move between the tabs
  await page.getByTestId('gst-tab-ewb').click();
  await expect(page).toHaveURL(/tab=ewb/); await expect(page).not.toHaveURL(/q=/);
  await expect(ewb(page.getByTestId('gst-ewb-list'), w.ewb).first()).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('gst-tab-ewb')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('gst-tab-ewb').focus(); await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('gst-tab-due')).toBeFocused(); await expect(page).toHaveURL(/tab=due/);
  await page.goto('/finance/e-invoices?id=999999');
  await expect(page.getByTestId('gst-missing')).toBeVisible();
  await expect(page.getByTestId('no-permission')).toHaveCount(0);
  // cancelling the IRN is asked on the page; the reason is required; Not now gives the focus back and nothing changed
  await page.goto(`/finance/e-invoices?id=${w.einv.id}`);
  await page.getByTestId('gst-cancel').click();
  await expect(page.getByTestId('gst-ask').getByRole('heading')).toBeFocused();
  await page.getByTestId('gst-ask-ok').click();
  await expect(page.getByTestId('gst-ask-errors')).toBeFocused();
  await expect(page.getByTestId('gst-ask-reason')).toHaveAttribute('maxlength', '100');
  await page.getByTestId('gst-ask-cancel').click();
  await expect(page.getByTestId('gst-cancel')).toBeFocused();
  await expect(page.getByTestId('gst-einvoice')).toHaveAttribute('data-status', 'GENERATED');
  await noOverflow(page);
  await context.close();

  // the finance executive reads the register and retries the failed IRN, but holds no export
  const fin = await as(browser, info, w, 'FINEX', `/finance/e-invoices?id=${w.failed.id}`);
  await expect(fin.page.getByTestId('gst-einvoice')).toHaveAttribute('data-status', 'FAILED');
  await expect(fin.page.getByTestId('gst-einv-error')).toBeVisible();
  await expect(fin.page.getByTestId('gst-retry')).toBeVisible();
  await fin.page.goto('/finance/e-invoices');
  await expect(einv(fin.page.getByTestId('gst-register'), w.einv).first()).toBeVisible();
  await expect(fin.page.getByTestId('export-menu')).toHaveCount(0);
  await fin.context.close();
});

test('P662 e-way bills: the store opens them under their own route, the vehicle form checks and keeps what was typed, a changed bill asks to reload, the new form is refused by link to the CFO (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const stm = await as(browser, info, w, 'STOREMGR', '/finance/e-way-bills');
  const { page } = stm;
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('e-Way Bill Register');
  await expect(page.getByTestId('gst-tab-einv')).toHaveCount(0);
  await expect(page.getByTestId('export-menu')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'e-Invoice & e-Way Bill Register' })).toHaveCount(0);
  await page.getByTestId('gst-ewb-list').getByRole('searchbox').first().fill('TS09EA1234');
  await expect(page).toHaveURL(/q=TS09EA1234/);
  await ewb(page.getByTestId('gst-ewb-list'), w.ewb).first().click();
  await expect(page).toHaveURL(new RegExp(`/finance/e-way-bills\\?ewb=${w.ewb.id}`));
  await expect(page.getByTestId('gst-ewb')).toBeVisible();
  // Part B: checked on the page (registration number, place, reason); what was typed stays; Not now gives the focus back
  await page.getByTestId('gst-ewb-vehicle-open').click();
  await expect(page.getByTestId('gst-ewb-vehicle').getByRole('heading')).toBeFocused();
  await page.getByTestId('gst-ewb-newveh').fill('TS 09');
  await page.getByTestId('gst-ewb-partb').click();
  await expect(page.getByTestId('gst-ewb-vehicle-errors')).toBeFocused();
  await expect(page.getByTestId('gst-ewb-newveh')).toHaveValue('TS 09');
  await page.getByTestId('gst-ewb-vehicle-cancel').click();
  await expect(page.getByTestId('gst-ewb-vehicle-open')).toBeFocused();
  // someone changes the vehicle meanwhile: the update is refused with Reload, the values stay, and it goes through after the reload
  await page.getByTestId('gst-ewb-vehicle-open').click();
  const cur = await api(request, w.c, 'ACCMGR', userOf(w, 'ACCMGR'), 'get', `/fin/ewaybills/${w.ewb.id}`);
  await api(request, w.c, 'ACCMGR', userOf(w, 'ACCMGR'), 'post', `/fin/ewaybills/${w.ewb.id}/vehicle`, { vehicleNo: 'TS09EB5678', fromPlace: 'Hyderabad', reasonCode: '4', remark: 'Truck changed at the depot', version: cur.version });
  await page.getByTestId('gst-ewb-newveh').fill('MH12AB1234');
  await page.getByTestId('gst-ewb-vehicle-place').fill('Zaheerabad');
  await page.getByTestId('gst-ewb-vehicle-remark').fill('Breakdown on NH65');
  await page.getByTestId('gst-ewb-partb').click();
  await expect(page.getByTestId('gst-ewb-reload')).toBeVisible();
  await expect(page.getByTestId('gst-ewb-newveh')).toHaveValue('MH12AB1234');
  // Hold the refresh so even a fast server exercises the stale-version window.
  const refresh = `**/api/v1/fin/ewaybills/${w.ewb.id}`;
  const gate = Promise.withResolvers();
  await page.route(refresh, async route => { await gate.promise; await route.continue(); }, { times: 1 });
  try {
    const requested = page.waitForRequest(refresh);
    await page.getByTestId('gst-ewb-reload').click();
    await requested;
    await expect(page.getByTestId('gst-ewb-partb')).toBeDisabled();
    await expect(page.getByTestId('gst-ewb-newveh')).toHaveValue('MH12AB1234');
  } finally {
    gate.resolve();
  }
  await expect(page.getByTestId('gst-ewb')).toContainText('TS09EB5678');
  await page.getByTestId('gst-ewb-partb').click();
  await expect(page.getByTestId('gst-note')).toBeVisible();
  await expect(page.getByTestId('gst-ewb')).toContainText('MH12AB1234');
  // the back link stays under the store's own route
  await page.getByRole('link', { name: 'e-Way Bill Register', exact: true }).click();
  await expect(page).toHaveURL(/\/finance\/e-way-bills(\?|$)/);
  await noOverflow(stm.page);
  await stm.context.close();

  // the accounts manager exports every e-way bill; the new form checks before it sends and Not now gives the focus back
  const acc = await as(browser, info, w, 'ACCMGR', '/finance/e-way-bills');
  expect(await csvOf(acc.page, acc.page.getByTestId('gst-ewb-list'))).toContain(w.ewb.docNo);
  await acc.page.getByRole('button', { name: 'New e-way bill' }).click();
  await expect(acc.page).toHaveURL(/new=1/);
  await expect(acc.page.getByTestId('gst-ewb-form').getByRole('heading')).toBeFocused();
  await acc.page.getByTestId('gst-ewb-go').click();
  await expect(acc.page.getByTestId('gst-ewb-errors')).toBeFocused();
  await acc.page.getByTestId('gst-ewb-close').click();
  await expect(acc.page.getByRole('button', { name: 'New e-way bill' })).toBeFocused();
  await acc.page.goto('/finance/e-way-bills?ewb=999999');
  await expect(acc.page.getByTestId('gst-missing')).toBeVisible();
  await acc.context.close();
  const cfo = await as(browser, info, w, 'CFO', '/finance/e-way-bills?new=1');
  await expect(cfo.page.getByTestId('no-permission')).toBeVisible();
  await expect(cfo.page.getByTestId('gst-ewb-form')).toHaveCount(0);
  await cfo.context.close();
});

test('P663 GST settings: the form checks every field with units and keeps what was typed, a valid version goes to the CFO, a bad import is said, the decision needs a comment, the roles see only what they hold (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/gst-settings');
  await expect(page.getByTestId('gst-set-inforce')).toContainText(w.settings[0].docNo);
  // an untouched draft is not sent: the note is required; wrong amounts and days are said at their fields; Not now gives the focus back
  await page.getByTestId('gst-set-new').click();
  await expect(page.getByTestId('gst-set-form').getByRole('heading', { level: 2 })).toBeFocused();
  await page.getByTestId('gst-set-go').click();
  await expect(page.getByTestId('gst-set-errors')).toBeFocused();
  await expect(page.getByTestId('gst-set-errors')).toContainText('Why it changes');
  await page.getByTestId('gst-set-aato').fill('12 crore');
  await page.getByTestId('gst-set-irnWindowDays').fill('0');
  await page.getByTestId('gst-set-note').fill('E-way bill alert at 6 hours');
  await page.getByTestId('gst-set-go').click();
  await expect(page.getByTestId('gst-set-errors')).toBeFocused();
  await expect(page.getByTestId('gst-set-errors').getByRole('link')).toHaveCount(2);
  await expect(page.getByTestId('gst-set-aato')).toHaveValue('12 crore');
  await expect(page.getByTestId('gst-set-note')).toHaveValue('E-way bill alert at 6 hours');
  await page.getByTestId('gst-set-close').click();
  await expect(page.getByTestId('gst-set-new')).toBeFocused();
  // a valid version is made and sent to the CFO
  await page.getByTestId('gst-set-new').click();
  await page.getByTestId('gst-set-ewayAlertHours').fill('6');
  await page.getByTestId('gst-set-note').fill('Alert the transport desk six hours before expiry');
  await page.getByTestId('gst-set-go').click();
  await expect(page.getByTestId('gst-note')).toBeVisible();
  await expect(page.getByTestId('gst-set-form')).toHaveCount(0);
  await expect(page.getByRole('listitem').filter({ hasText: 'Alert the transport desk six hours before expiry' })).toBeVisible();
  // a file that is not exported settings is said on the page
  await page.getByTestId('gst-set-import').setInputFiles({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('not json') });
  await expect(page.getByTestId('gst-page-errors')).toBeFocused();
  await page.goto('/finance/gst-settings?id=999999');
  await expect(page.getByTestId('gst-missing')).toBeVisible();
  await noOverflow(page);
  await context.close();

  // the CFO's decision: returning needs a comment, said at the field
  const cfo = await as(browser, info, w, 'CFO', `/finance/gst-settings?id=${w.settings[1].id}`);
  await expect(cfo.page.getByTestId('gst-set-version')).toHaveAttribute('data-status', 'SUBMITTED');
  await cfo.page.getByTestId('gst-set-return').click();
  await expect(cfo.page.getByTestId('gst-set-errors')).toBeFocused();
  await expect(cfo.page.getByTestId('gst-set-version')).toHaveAttribute('data-status', 'SUBMITTED');
  await expect(cfo.page.getByTestId('gst-set-new')).toHaveCount(0);
  await cfo.context.close();
  // the finance executive reads and checks GSTINs but makes no version; a role without the grant is refused
  const fin = await as(browser, info, w, 'FINEX', '/finance/gst-settings');
  await expect(fin.page.getByTestId('gst-gstins')).toBeVisible();
  await expect(fin.page.getByTestId('gst-set-new')).toHaveCount(0);
  await expect(fin.page.getByTestId('gst-set-import')).toHaveCount(0);
  await expect(fin.page.getByTestId('gst-set-export')).toHaveCount(0);
  await fin.context.close();
  const qs = await as(browser, info, w, 'QS', '/finance/gst-settings');
  await expect(qs.page.getByTestId('no-permission')).toBeVisible();
  await qs.context.close();
});

test('P664 reconciliation: period and category in the address, the file is required, follow-up asks on the page, the ITC review keeps its link and is offered only to who reads it, exports with the grant (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/gst-reconciliation');
  await expect(page.getByTestId('rec-scope')).toContainText(w.period);
  await expect(page.getByTestId('rec-matched')).toHaveText('1');
  await page.getByTestId('rec-import').click();
  await expect(page.getByTestId('rec-errors')).toBeFocused();
  await page.getByTestId('rec-cat-MISSING_IN_2B').click();
  await expect(page).toHaveURL(/cat=MISSING_IN_2B/);
  await page.reload();
  await expect(page.getByTestId('rec-cat-MISSING_IN_2B')).toHaveAttribute('aria-selected', 'true');
  const missing = page.getByTestId('rec-missing2b').first();
  await missing.getByRole('button', { name: /Follow/ }).click();
  await expect(page.getByTestId('rec-ask').getByRole('heading')).toBeFocused();
  await page.getByTestId('rec-ask-ok').click();
  await expect(page.getByTestId('rec-ask-errors')).toBeFocused();
  await page.getByTestId('rec-ask-cancel').click();
  await expect(missing.getByRole('button', { name: /Follow/ })).toBeFocused();
  // a month after this one is said at its field and the page keeps the month it shows
  await page.getByTestId('rec-period').fill('2099-01');
  await expect(page.getByText('A month such as 2026-10, not after this month.')).toBeVisible();
  await expect(page.getByTestId('rec-scope')).toContainText(w.period);
  // the ITC review: its link is kept in the address and opens again after a reload
  await page.goto('/finance/gst-reconciliation?tab=itc');
  await page.getByTestId('itc-reviews').getByRole('button', { name: new RegExp(w.period) }).first().click();
  await expect(page).toHaveURL(new RegExp(`review=${w.review.id}`));
  await page.reload();
  await expect(page.getByTestId('itc-review')).toHaveAttribute('data-status', 'SUBMITTED');
  await page.goto('/finance/gst-reconciliation?tab=itc&review=999999');
  await expect(page.getByTestId('gst-missing')).toBeVisible();
  await noOverflow(page);
  await context.close();

  // the CFO exports 2B but does not re-run the match; returning the review needs a comment
  const cfo = await as(browser, info, w, 'CFO', '/finance/gst-reconciliation');
  const { text } = await download(cfo.page, cfo.page.getByTestId('rec-export'));
  expect(text).toContain('INV/101');
  await expect(cfo.page.getByTestId('rec-rematch')).toHaveCount(0);
  await expect(cfo.page.getByTestId('rec-import')).toHaveCount(0);
  await cfo.page.goto(`/finance/gst-reconciliation?tab=itc&review=${w.review.id}`);
  await cfo.page.getByTestId('itc-return').click();
  await expect(cfo.page.getByTestId('itc-errors')).toBeFocused();
  await expect(cfo.page.getByTestId('itc-review')).toHaveAttribute('data-status', 'SUBMITTED');
  await cfo.context.close();
  // the finance executive reads the reconciliation only: no ITC tab (a link to it falls back), no export
  const fin = await as(browser, info, w, 'FINEX', '/finance/gst-reconciliation?tab=itc');
  await expect(fin.page.getByTestId('rec-worklist')).toBeVisible();
  await expect(fin.page.getByTestId('rec-tab-itc')).toHaveCount(0);
  await expect(fin.page.getByTestId('rec-export')).toHaveCount(0);
  await expect(fin.page.getByTestId('no-permission')).toHaveCount(0);
  await fin.context.close();
});

test('P665 returns: scope and totals of the period, export only with the grant, marking filed asks for the ARN on the page, the TDS quarter and challan are checked, the tab is kept (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/gst-returns');
  await expect(page.getByTestId('ret-scope')).toContainText(w.period);
  await expect(page.getByTestId('ret-scope')).toContainText(w.own);
  await expect(page.getByTestId('ret-totals')).toHaveAttribute('aria-label', new RegExp(w.period));
  await page.getByTestId('ret-file-GSTR1').click();
  await expect(page.getByTestId('ret-ask').getByRole('heading')).toBeFocused();
  await page.getByTestId('ret-ask-reason').fill('AB1');
  await page.getByTestId('ret-ask-ok').click();
  await expect(page.getByTestId('ret-ask-errors')).toBeFocused();
  await expect(page.getByTestId('ret-ask-errors')).toContainText('5 to 30');
  await expect(page.getByTestId('ret-ask-reason')).toHaveValue('AB1');
  await page.getByTestId('ret-ask-cancel').click();
  await expect(page.getByTestId('ret-file-GSTR1')).toBeFocused();
  const { name, text } = await download(page, page.getByTestId('ret-export-GSTR1'));
  expect(name).toBe(`gstr1-${w.period}.json`); expect(text).toContain(w.own);
  // the TDS statement: the tab and the quarter in the address; a wrong quarter and an incomplete challan are said at their fields
  await page.getByTestId('ret-tab-tds').click();
  await expect(page).toHaveURL(/tab=tds/);
  await page.reload();
  await expect(page.getByTestId('ret-tds')).toBeVisible();
  await page.getByTestId('tds-quarter').fill('2026-Q9');
  await expect(page.getByText('A quarter such as 2026-27-Q3, not after this one.')).toBeVisible();
  await page.getByTestId('tds-quarter').fill('');
  await page.goto('/finance/gst-returns?tab=tds');
  await page.getByTestId('tds-bsr').fill('12');
  await page.getByTestId('tds-prepare').click();
  await expect(page.getByTestId('tds-errors')).toBeFocused();
  await expect(page.getByTestId('tds-bsr')).toHaveValue('12');
  await noOverflow(page);
  await context.close();

  // the finance executive reads the returns but exports and files nothing
  const fin = await as(browser, info, w, 'FINEX', '/finance/gst-returns');
  await expect(fin.page.getByTestId('ret-GSTR1')).toBeVisible();
  await expect(fin.page.getByTestId('ret-export-GSTR1')).toHaveCount(0);
  await expect(fin.page.getByTestId('ret-file-GSTR1')).toHaveCount(0);
  await fin.context.close();
  const qs = await as(browser, info, w, 'QS', '/finance/gst-returns');
  await expect(qs.page.getByTestId('no-permission')).toBeVisible();
  await qs.context.close();
});
