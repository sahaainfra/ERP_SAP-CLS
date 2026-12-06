import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';
import { H, api, everySize, open, watch } from './cls-page-helpers.js';
import { partnersCompany, day } from './partners-seed.js';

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
