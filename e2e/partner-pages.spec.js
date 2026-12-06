import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';
import { H, api, everySize, open, watch } from './cls-page-helpers.js';
import { partnersCompany, day, gst } from './partners-seed.js';

// Development-header mode (port 3100; ff.mdm.p0604 is on in test). P169 Business Partners (BusinessPartnersPage.jsx) and P170 Partner 360 (PartnerPage.jsx): the quick filters and the list's own
// search, sort and page in the address matching the server, Back from a partner, the export of what matches, the expiry window's last day, nothing matching; the open tab in the address, the decision
// figures with what each counts and an as-of time reconciling with the rows of their tab, no document said apart from zero, a reason checked with a link to it, and a reader without the keeper's actions.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const viaMenu = async (page, path) => {
  await page.goto(path);
  await menu(page);
  await expect(page.locator(`nav a[href="${path}"]`).first()).toBeAttached();
};
/** The server's own count for a register query. */
const serverTotal = async (request, g, query) => {
  const res = await request.get(`/api/v1/mdm/partners/register?${query}`, { headers: H('PROCMGR', g.c, g.u.proc) });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).meta.total;
};
const rows = (page) => page.locator('[data-testid="business-partners"] tbody tr[data-testid^="row-"]');

test('FR-09 P169 Business Partners: quick filters, search and page in the address matching the server, Back from a partner, the export of what matches, the expiry window\'s last day, nothing matching, a phone and a reader', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(300_000);
  const g = await partnersCompany(request, `P169${run}`);
  // a steel vendor whose insurance ends on the 30th day (inside the window), a transporter whose ends on the 31st (outside), a labour prospect, and 26 cement prospects so the list runs to a second page
  const steel = await g.active(g.vendor());
  const kaveri = await g.active(g.vendor({ legalName: 'Kaveri Transport Company', tradeName: 'Kaveri', constitution: 'PARTNERSHIP', pan: 'AAFFK4321K', roles: ['TRANSPORTER'], categories: ['TRANSPORT'], gstins: [], bank: null, tds: [{ section: '194C' }] }));
  await g.prospect(g.vendor({ legalName: 'Narmada Labour Contractors', tradeName: 'Narmada', constitution: 'PROPRIETORSHIP', pan: 'AAAPN5555N', categories: ['LABOUR'], gstins: [], bank: null, tds: [] }));
  await api(request, g.c, 'PROCMGR', g.u.proc, 'post', `/mdm/partners/${steel.id}/documents`, { docType: 'INSURANCE', docNo: 'POL-30', validFrom: day(-300), validUntil: day(30) });
  await api(request, g.c, 'PROCMGR', g.u.proc, 'post', `/mdm/partners/${kaveri.id}/documents`, { docType: 'INSURANCE', docNo: 'POL-31', validFrom: day(-300), validUntil: day(31) });
  for (let i = 0; i < 26; i += 1) {
    const n = String(1000 + i);
    await g.prospect(g.vendor({ legalName: `Bhavani Cement Depot ${n}`, tradeName: `Bhavani ${n}`, pan: `AABCB${n}B`, categories: ['CEMENT'], gstins: [], bank: null, acknowledgeDuplicates: true }));
  }
  const total = await serverTotal(request, g, 'page=1&pageSize=25');
  expect(total).toBe(29);
  // a direct link to the second page
  const { page } = await open(browser, info, g.c, 'PROCMGR', g.u.proc, '/admin/partners?page=2');
  const errors = watch(page);
  const pager = page.locator('[data-testid="business-partners"] .pager');
  await expect(pager).toContainText(`${total} business partners, page 2 of 2`);
  await expect(rows(page)).toHaveCount(total - 25);
  // a role: written into the address, back to page 1, the count the server gives
  await page.getByTestId('bp-role').selectOption('VENDOR');
  await expect(page).toHaveURL(/role=VENDOR/);
  await expect(page).not.toHaveURL(/page=2/);
  const vendors = await serverTotal(request, g, 'page=1&pageSize=25&filter[roles][contains]=VENDOR');
  await expect(pager).toContainText(`${vendors} business partners, page 1 of 2`);
  await expect(page.getByTestId('bp-said')).toContainText('Vendor');
  // a category and a search: in the address, the server's count
  await page.getByTestId('bp-category').fill('steel');
  await expect(page).toHaveURL(/category=STEEL/);
  await expect(rows(page)).toHaveCount(await serverTotal(request, g, 'page=1&pageSize=25&filter[roles][contains]=VENDOR&filter[categories][contains]=STEEL'));
  await expect(rows(page)).toHaveCount(1);
  await page.getByTestId('bp-category').fill('');
  await page.getByRole('searchbox', { name: 'Search Business Partners' }).fill('Bhavani');
  await expect(page).toHaveURL(/q=Bhavani/);
  await expect(pager).toContainText(`${await serverTotal(request, g, 'q=Bhavani&page=1&pageSize=25&filter[roles][contains]=VENDOR')} business partners`);
  // the export holds what matches (every page), not just the page shown
  await page.getByTestId('export-menu').locator('summary').click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-menu').getByRole('button', { name: 'CSV' }).click()]);
  const csv = (await readFile(await file.path(), 'utf8')).trim().split('\n');
  expect(csv[0]).toContain('Legal name');
  expect(csv.filter((l) => /^BP-/.test(l))).toHaveLength(26);
  expect(csv.join('\n')).not.toContain('Kaveri');
  // open a partner and come Back: the same filters, search and page
  await page.getByTestId('bp-said').getByTestId('bp-clear').click();
  await expect(page).not.toHaveURL(/role=/);
  await page.getByRole('searchbox', { name: 'Search Business Partners' }).fill('Kaveri');
  await page.getByTestId('bp-role').selectOption('TRANSPORTER');
  await expect(rows(page)).toHaveCount(1);
  await rows(page).first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/admin\/partners\/partner\?id=/);
  await page.goBack();
  await expect(page).toHaveURL(/role=TRANSPORTER/);
  await expect(page).toHaveURL(/q=Kaveri/);
  await expect(page.getByTestId('bp-role')).toHaveValue('TRANSPORTER');
  await expect(rows(page)).toHaveCount(1);
  // the expiry window: its last day said, the 30th day in, the 31st out (the server's own count)
  await page.goto('/admin/partners?expiring=1');
  await expect(page.getByTestId('bp-expiring')).toBeChecked();
  const [y, m, d] = day(30).split('-');
  await expect(page.getByTestId('bp-said')).toContainText(`${d}-${new Date(Date.UTC(Number(y), Number(m) - 1, 1)).toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })}-${y}`);
  await expect(rows(page)).toHaveCount(await serverTotal(request, g, `page=1&pageSize=25&filter[nextExpiry][lte]=${day(30)}`));
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Shree Ganesh Steel');
  await everySize(page, page.getByTestId('business-partners'), 'p169-after');
  // a reload keeps it
  await page.reload();
  await expect(page.getByTestId('bp-expiring')).toBeChecked();
  await expect(rows(page)).toHaveCount(1);
  // nothing matches: said, and cleared
  await page.goto('/admin/partners?category=NOSUCH');
  await expect(page.getByTestId('business-partners')).toContainText('No partner matches');
  await page.getByTestId('bp-clear').click();
  await expect(pager).toContainText(`${total} business partners`);
  // a phone: the quick filters fold into a sheet that says what they narrow
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/admin/partners?role=VENDOR');
  await expect(page.getByTestId('bp-sheet')).not.toHaveAttribute('open', '');
  await expect(page.getByTestId('bp-sheet-toggle')).toContainText('Vendor');
  await page.getByTestId('bp-sheet-toggle').click();
  await expect(page.getByTestId('bp-role')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  // a site engineer reads the list without New partner, the PAN masked
  const se = await open(browser, info, g.c, 'SE', g.u.se, '/admin/partners?q=Kaveri');
  await expect(rows(se.page)).toHaveCount(1);
  await expect(se.page.getByRole('button', { name: 'New partner' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New partner' }).first()).toBeVisible();
  await viaMenu(page, '/admin/partners');
  expect(errors).toEqual([]);
});

test('FR-10 P170 Partner 360: the tab in the address, the decision figures first with what each counts and an as-of time reconciling with their rows, no document said apart from zero, a reason checked with a link, and a reader', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const g = await partnersCompany(request, `P170${run}`);
  const v = await g.active(g.vendor({ msmeNo: 'UDYAM-MH-26-0012345', msmeCategory: 'SMALL' }));
  await api(request, g.c, 'PROCMGR', g.u.proc, 'post', `/mdm/partners/${v.id}/documents`, { docType: 'INSURANCE', docNo: 'POL-778899', validFrom: day(-360), validUntil: day(10) });
  await api(request, g.c, 'PROCMGR', g.u.proc, 'post', `/mdm/partners/${v.id}/documents`, { docType: 'PF_REGISTRATION', docNo: 'PF-1', validFrom: day(-700), validUntil: day(-5) });
  const bare = await g.active(g.vendor({ legalName: 'Kaveri Transport Company', tradeName: 'Kaveri', constitution: 'PARTNERSHIP', pan: 'AAFFK4321K', roles: ['TRANSPORTER'], categories: ['TRANSPORT'], gstins: [], bank: null, tds: [{ section: '194C' }] }));
  const { page } = await open(browser, info, g.c, 'PROCMGR', g.u.proc, `/admin/partners/partner?id=${v.id}`);
  const errors = watch(page);
  // the decision figures come first, with the time they were read; the documents figure opens the tab whose rows make it up
  const figures = page.getByTestId('pp-figures').locator('dt');
  await expect(figures.nth(0)).toHaveText('Payments');
  await expect(figures.nth(1)).toHaveText('Documents');
  await expect(page.getByTestId('pp-asof')).toContainText('As of');
  await expect(page.getByTestId('pp-docs-figure')).toContainText('1 expired');
  await page.getByTestId('pp-docs-link').click();
  await expect(page).toHaveURL(/tab=documents/);
  await expect(page.getByTestId('pp-doc').filter({ hasText: 'Expired' })).toHaveCount(1);
  // the Activity tab: in the address, each figure with what it counts, the same numbers as the rows of their tab
  await page.getByTestId('pp-tab-activity').click();
  await expect(page).toHaveURL(/tab=activity/);
  await expect(page.getByTestId('pp-activity-asof')).toContainText('As of');
  await expect(page.getByTestId('pp-tile-expired-value')).toHaveText('1');
  await expect(page.getByTestId('pp-tile-due-value')).toHaveText('1');
  await expect(page.getByTestId('pp-tile-expired')).toContainText('last valid day has passed');
  await expect(page.getByTestId('pp-tile-payments')).toBeVisible();
  const tiles = page.locator('.pp-tile dt');
  await expect(tiles.nth(0)).toHaveText('Payments');
  await expect(tiles.nth(1)).toHaveText('Documents expired');
  await expect(page.getByTestId('pp-tile-gstins-value')).toHaveText('1');
  await page.getByTestId('pp-tile-gstins-open').click();
  await expect(page).toHaveURL(/tab=gstins/);
  await expect(page.getByTestId('pp-gstins').locator('tbody tr')).toHaveCount(1);
  await page.getByTestId('pp-tab-activity').click();
  await expect(page.getByTestId('pp-tile-banks-value')).toHaveText('1');
  await page.getByTestId('pp-tile-banks-open').click();
  await expect(page.getByTestId('pp-bank')).toHaveCount(1);
  // a reload keeps the tab; Back from another page brings it back
  await page.getByTestId('pp-tab-activity').click();
  await page.reload();
  await expect(page.getByTestId('pp-activity')).toBeVisible();
  await everySize(page, page.getByTestId('partner-page'), 'p170-after');
  await page.getByTestId('partner-page').locator('.pp-back a').click();
  await expect(page).toHaveURL(/\/admin\/partners$/);
  await page.goBack();
  await expect(page).toHaveURL(/tab=activity/);
  await expect(page.getByTestId('pp-activity')).toBeVisible();
  // a partner without a document with an expiry: said, not a zero
  await page.goto(`/admin/partners/partner?id=${bare.id}&tab=activity`);
  await expect(page.getByTestId('pp-docs-figure')).toContainText('No document with an expiry on file');
  await expect(page.getByTestId('pp-tile-expired-value')).toContainText('No document with an expiry on file');
  await expect(page.getByTestId('pp-tile-gstins-value')).toHaveText('0');
  // a reason too short: said with a link to it, nothing changed; then put on hold
  await page.goto(`/admin/partners/partner?id=${v.id}`);
  await page.getByTestId('pp-hold').click();
  await page.getByTestId('pp-reason').fill('no');
  await page.getByTestId('pp-action-go').click();
  const summary = page.getByTestId('pp-action-form').getByTestId('error-summary');
  await expect(summary).toContainText('Correct the field below');
  await summary.getByRole('link').first().click();
  await expect(page.locator('#f-reason')).toBeFocused();
  await expect(page.getByTestId('pp-reason')).toHaveValue('no');
  expect((await api(request, g.c, 'PROCMGR', g.u.proc, 'get', `/mdm/partners/${v.id}`)).status).toBe('ACTIVE');
  await page.getByTestId('pp-reason').fill('Quality dispute on the last steel lot');
  await page.getByTestId('pp-action-go').click();
  await expect(page.getByTestId('pp-note')).toContainText('Saved');
  await expect(page.getByTestId('partner-page')).toContainText('On hold');
  // a blacklist needs 10 characters
  await page.goto(`/admin/partners/partner?id=${bare.id}`);
  await page.getByTestId('pp-blacklist').click();
  await page.getByTestId('pp-reason').fill('bad work');
  await page.getByTestId('pp-action-go').click();
  await expect(page.getByTestId('pp-action-form').getByTestId('error-summary')).toContainText('at least 10 characters');
  // a site engineer reads the figures without the actions
  const se = await open(browser, info, g.c, 'SE', g.u.se, `/admin/partners/partner?id=${v.id}&tab=activity`);
  await expect(se.page.getByTestId('pp-tile-expired-value')).toHaveText('1');
  await expect(se.page.getByTestId('pp-hold')).toHaveCount(0);
  await expect(se.page.getByTestId('pp-release')).toHaveCount(0);
  await viaMenu(page, '/admin/partners/partner');
  expect(errors).toEqual([]);
});

/** The summary's link moves focus to the field it names. */
const linkFocuses = async (page, summary, text, fieldId) => {
  await summary.getByRole('link', { name: text }).first().click();
  await expect(page.locator(`#${fieldId}`)).toBeFocused();
};

test('FR-11 P171 Partner Registration: each step checked with links to the field, the step in the address, an untouched form keeping nothing, a kept registration offered back, a lost answer registered once, a duplicate met, someone else\'s change met, Cancel asked, and a reader refused', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const g = await partnersCompany(request, `P171${run}`);
  const { page } = await open(browser, info, g.c, 'PROCMGR', g.u.proc, '/admin/partners/new');
  const errors = watch(page);
  const draft = () => page.evaluate(() => localStorage.getItem('erp.mdm.partner-draft'));
  // an untouched form keeps nothing and Cancel leaves without asking
  await expect(page.getByTestId('pr-legal')).toBeVisible();
  expect(await draft()).toBeNull();
  await page.getByTestId('pr-cancel').click();
  await expect(page).toHaveURL(/\/admin\/partners$/);
  expect(await draft()).toBeNull();
  await page.goto('/admin/partners/new');
  // Next with nothing: said with a link to each field, nothing kept
  await page.getByTestId('pr-next').click();
  const summary = page.getByTestId('pr-error').getByTestId('error-summary');
  await expect(summary).toContainText('Correct the fields below');
  await expect(summary.getByRole('link')).toHaveCount(4);
  await linkFocuses(page, summary, 'Legal name', 'f-legalName');
  await linkFocuses(page, summary, 'Roles', 'f-roles');
  // wrong PAN and Udyam: said, the entries kept
  await page.getByTestId('pr-legal').fill('Sahyadri Cement Agencies Private Limited');
  await page.getByTestId('pr-constitution').selectOption('PRIVATE_LIMITED');
  await page.getByTestId('pr-pan').fill('ABC123');
  await page.getByTestId('pr-udyam').fill('UDYAM-1');
  await page.getByTestId('pr-role-VENDOR').check();
  await page.getByTestId('pr-next').click();
  await expect(summary).toContainText('five letters, four digits and a letter');
  await expect(summary).toContainText('UDYAM-MH-26-0012345');
  await expect(page.getByTestId('pr-pan')).toHaveValue('ABC123');
  await expect(page).not.toHaveURL(/step=/);
  const pan = 'AABCS7777S';
  await page.getByTestId('pr-pan').fill(pan);
  await page.getByTestId('pr-udyam').fill('');
  await page.getByTestId('pr-next').click();
  await expect(page).toHaveURL(/step=gst/);
  // the GST step: a GSTIN of another PAN, a short PIN and no address: said with links
  await page.getByTestId('pr-add-gstin').click();
  await page.getByTestId('pr-gst-state').selectOption('MH');
  await page.getByTestId('pr-gstin').fill(gst('AAFFK4321K'));
  await page.getByTestId('pr-pin').fill('41');
  await page.getByTestId('pr-next').click();
  await expect(summary).toContainText('Characters 3 to 12 of the GSTIN are the PAN');
  await expect(summary).toContainText('A PIN code is 6 digits');
  await linkFocuses(page, summary, 'GST registration 1: GSTIN', 'f-gstins-0-gstin');
  await linkFocuses(page, summary, 'Address 1: Address', 'f-addresses-0-address');
  await page.getByTestId('pr-gstin').fill(gst(pan));
  await page.getByTestId('pr-addr').fill('Gat 45, Chakan MIDC');
  await page.getByTestId('pr-addr-state').selectOption('MH');
  await page.getByTestId('pr-pin').fill('410501');
  // a reload: the step stays in the address and the kept registration is offered back, not filled in silently
  expect(await draft()).toContain('Sahyadri');
  await page.reload();
  await expect(page.getByTestId('pr-kept')).toContainText('Sahyadri Cement Agencies');
  await expect(page.getByTestId('pr-gstin')).toHaveCount(0);
  await page.getByTestId('pr-resume').click();
  await expect(page.getByTestId('pr-gstin')).toHaveValue(gst(pan));
  await page.getByTestId('pr-next').click();
  await expect(page).toHaveURL(/step=contacts/);
  // contacts: a short mobile and a broken e-mail
  await page.getByTestId('pr-contact-name').fill('Vijay Jadhav');
  await page.getByTestId('pr-contact-mobile').fill('12345');
  await page.getByTestId('pr-contact-email').fill('vijay@');
  await page.getByTestId('pr-next').click();
  await expect(summary).toContainText('10 digits starting 6 to 9');
  await expect(summary).toContainText('name@example.com');
  await page.getByTestId('pr-contact-mobile').fill('9822077771');
  await page.getByTestId('pr-contact-email').fill('accounts@sahyadri.example.com');
  await page.getByTestId('pr-next').click();
  // bank: a short account number and a bad IFSC
  await page.getByTestId('pr-acct').fill('12');
  await page.getByTestId('pr-ifsc').fill('SBI1');
  await page.getByTestId('pr-acct-name').fill('Sahyadri Cement Agencies Pvt Ltd');
  await page.getByTestId('pr-next').click();
  await expect(summary).toContainText('9 to 18 digits');
  await expect(summary).toContainText('four letters, a zero');
  await page.getByTestId('pr-acct').fill('50200077771234');
  await page.getByTestId('pr-ifsc').fill('HDFC0001234');
  await page.getByTestId('pr-next').click();
  await expect(page).toHaveURL(/step=review/);
  await expect(page.getByTestId('pr-review')).toContainText('account ending 1234, HDFC0001234');
  await everySize(page, page.getByTestId('partner-registration'), 'p171-after');
  // Cancel with entries: asked; Keep editing keeps them
  await page.getByTestId('pr-cancel').click();
  await expect(page.getByTestId('pr-ask')).toBeVisible();
  await page.getByTestId('pr-stay').click();
  await expect(page.getByTestId('pr-review')).toBeVisible();
  // the answer to Send is lost after the server registered it: said; sent again, registered once
  let lost = true;
  await page.route('**/api/v1/mdm/partners', async (route) => { if (route.request().method() !== 'POST') return route.continue(); if (lost) { lost = false; await route.fetch(); return route.abort('connectionreset'); } return route.continue(); });
  await page.getByTestId('pr-send').click();
  await expect(summary).toContainText('No answer arrived');
  await page.getByTestId('pr-send').click();
  await expect(page).toHaveURL(/\/admin\/partners\/partner\?id=\d+&sent=1/);
  await page.unroute('**/api/v1/mdm/partners');
  const reg = await request.get(`/api/v1/mdm/partners/register?q=${pan}&page=1&pageSize=25`, { headers: H('PROCMGR', g.c, g.u.proc) });
  expect((await reg.json()).meta.total).toBe(1);
  expect(await draft()).toBeNull();
  // the same PAN again: already registered, Send refused
  await page.goto('/admin/partners/new');
  await page.getByTestId('pr-legal').fill('Sahyadri Cement Agencies');
  await page.getByTestId('pr-pan').fill(pan);
  await expect(page.getByTestId('pr-duplicates')).toContainText('Sahyadri Cement Agencies Private Limited');
  await page.getByTestId('pr-cancel').click();
  await page.getByTestId('pr-leave').click();
  // a prospect changed by someone else after it was opened: said, with their version to load
  const narmada = g.vendor({ legalName: 'Narmada Labour Contractors', tradeName: 'Narmada', constitution: 'PROPRIETORSHIP', pan: 'AAAPN5555N', gstins: [], bank: null, tds: [] });
  const pr = await g.prospect(narmada);
  await page.goto(`/admin/partners/new?id=${pr.id}&step=review`);
  await expect(page.getByTestId('pr-review')).toContainText('Narmada Labour Contractors');
  const cur = await api(request, g.c, 'PROCMGR', g.u.proc2, 'get', `/mdm/partners/${pr.id}`);
  await api(request, g.c, 'PROCMGR', g.u.proc2, 'put', `/mdm/partners/${pr.id}`, { ...narmada, bank: undefined, tradeName: 'Narmada LC', version: cur.rowVersion });
  await page.getByTestId('pr-save').click();
  await expect(summary).toContainText('Someone else changed this partner');
  await page.getByTestId('pr-theirs').click();
  await page.getByTestId('pr-step-identity').click();
  await expect(page.locator('#f-tradeName')).toHaveValue('Narmada LC');
  // a site engineer, who reads partners, may not register one
  const se = await open(browser, info, g.c, 'SE', g.u.se, '/admin/partners/new');
  await expect(se.page.getByTestId('pr-next')).toHaveCount(0);
  await expect(se.page.locator('main')).toContainText('mdm.partner.edit');
  await viaMenu(page, '/admin/partners/new');
  expect(errors).toEqual([]);
});

test('FR-12 P172 Partner Approvals: each kind\'s count the number of its rows and of the server\'s worklist, the kind and "waits for me" in the address kept on reload and Back, an empty kind said, a failed refresh kept, a phone, and a reader refused', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const g = await partnersCompany(request, `P172${run}`);
  // an active vendor with an insurance expiring in 10 days and a bank change asked for; a transporter sent for approval (the second procurement manager decides it)
  const v = await g.active(g.vendor());
  await api(request, g.c, 'PROCMGR', g.u.proc, 'post', `/mdm/partners/${v.id}/documents`, { docType: 'INSURANCE', docNo: 'POL-10', validFrom: day(-300), validUntil: day(10) });
  await api(request, g.c, 'PROCMGR', g.u.proc, 'post', `/mdm/partners/${v.id}/banks`, { accountNo: '55667788990011', ifsc: 'HDFC0001234', accountName: 'Shree Ganesh Steel Traders Pvt Ltd', reason: 'The partner moved its account to HDFC' });
  await api(request, g.c, 'PROCMGR', g.u.proc, 'post', '/mdm/partners', { ...g.vendor({ legalName: 'Kaveri Transport Company', tradeName: 'Kaveri', constitution: 'PARTNERSHIP', pan: 'AAFFK4321K', roles: ['TRANSPORTER'], categories: ['TRANSPORT'], gstins: [], bank: null }), submit: true });
  const server = await api(request, g.c, 'PROCMGR', g.u.proc2, 'get', '/mdm/partners/queue');
  const byKind = (k) => server.rows.filter((r) => r.kind === k).length;
  const { page } = await open(browser, info, g.c, 'PROCMGR', g.u.proc2, '/admin/partners/approvals');
  const errors = watch(page);
  // every row the server gives, each kind's count its rows, the counts adding up
  await expect(page.getByTestId('pa-row')).toHaveCount(server.rows.length);
  await expect(page.getByTestId('pa-count-all')).toHaveText(`(${server.rows.length})`);
  for (const k of ['REGISTRATION', 'BANK', 'STATUS', 'DOCUMENT']) await expect(page.getByTestId(`pa-count-${k}`)).toHaveText(`(${byKind(k)})`);
  expect(byKind('REGISTRATION') + byKind('BANK') + byKind('STATUS') + byKind('DOCUMENT')).toBe(server.rows.length);
  await expect(page.getByTestId('pa-summary')).toContainText(`${server.rows.length} shown of ${server.rows.length} waiting`);
  await expect(page.getByTestId('pa-row').first()).toContainText('Waits for you');
  // a kind: in the address, the server's own rows of that kind
  await page.getByTestId('pa-kind-DOCUMENT').click();
  await expect(page).toHaveURL(/kind=DOCUMENT/);
  await expect(page.getByTestId('pa-row')).toHaveCount(byKind('DOCUMENT'));
  const kindRows = await api(request, g.c, 'PROCMGR', g.u.proc2, 'get', '/mdm/partners/queue?kind=DOCUMENT');
  expect(kindRows.rows.length).toBe(byKind('DOCUMENT'));
  await expect(page.getByTestId('pa-row').first()).toContainText('expires soon');
  // a reload keeps it; open the partner and come Back to the same kind
  await page.reload();
  await expect(page.getByTestId('pa-kind-DOCUMENT')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('pa-row').first().getByRole('link').click();
  await expect(page).toHaveURL(/tab=documents/);
  await page.goBack();
  await expect(page).toHaveURL(/kind=DOCUMENT/);
  await expect(page.getByTestId('pa-row')).toHaveCount(byKind('DOCUMENT'));
  // what waits for me: the registration only
  await page.getByTestId('pa-kind-all').click();
  await page.getByTestId('pa-mine').check();
  await expect(page).toHaveURL(/mine=1/);
  await expect(page.getByTestId('pa-row')).toHaveCount(server.rows.filter((r) => r.mine).length);
  await expect(page.getByTestId('pa-decide')).toHaveCount(server.rows.filter((r) => r.mine).length);
  await page.getByTestId('pa-mine').uncheck();
  await everySize(page, page.getByTestId('partner-approvals'), 'p172-after');
  // an empty kind: said, with a way back to everything
  await page.getByTestId('pa-kind-STATUS').click();
  await expect(page.getByTestId('pa-empty')).toContainText('Nothing here: Blacklisting');
  await page.getByTestId('pa-clear').click();
  await expect(page.getByTestId('pa-row')).toHaveCount(server.rows.length);
  // a refresh refused: the rows kept, the time they were read said, Try again
  let cut = true;
  await page.route('**/api/v1/mdm/partners/queue**', (r) => (cut ? r.abort() : r.continue()));
  await page.getByTestId('pa-refresh').click();
  await expect(page.getByTestId('pa-stale')).toContainText('could not be refreshed');
  await expect(page.getByTestId('pa-row')).toHaveCount(server.rows.length);
  cut = false;
  await page.getByTestId('pa-retry').click();
  await expect(page.getByTestId('pa-stale')).toHaveCount(0);
  await page.unroute('**/api/v1/mdm/partners/queue**');
  // a phone: the rows are labelled cards, no sideways scroll
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.getByTestId('pa-row').first().locator('[data-label="Kind"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  // a site engineer may not see the worklist
  const se = await open(browser, info, g.c, 'SE', g.u.se, '/admin/partners/approvals');
  await expect(se.page.getByTestId('pa-row')).toHaveCount(0);
  await expect(se.page.locator('main')).toContainText('mdm.partner.queue');
  await viaMenu(page, '/admin/partners/approvals');
  expect(errors).toEqual([]);
});
