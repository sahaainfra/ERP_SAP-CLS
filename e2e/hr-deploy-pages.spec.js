import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, everySize, open, watch } from './cls-page-helpers.js';
import { hrCompany, hrDeploy, hrJoin, hrRecruit } from './hr-seed.js';

// Development-header mode (port 3100; ff.hr.p0702, ff.hr.p0703 and ff.hr.p0704 are on in test). The CLS checks of P186 Offer Builder, P187 Onboarding Checklist, P188 Deployment Board, P189 Deployments,
// P190 Deployment, P191 New Deployment, P192 Crews & Gangs, P193 Crew, P194 Transfers, P195 Transfer, P196 Transfer Request, P197 Shifts, P198 Shift Editor, P199 Roster Planner and P200 Attendance
// Policies: each figure and count the server's own, the state of each page in the address (kept on reload and on Back from another page), the export of a list the same rows as the list, every form's
// problems said before anything is sent and nothing sent twice, a reader, the role that may not, a company with nothing yet, and three sizes. Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const rows = (page, root) => page.locator(`[data-testid="${root}"] tbody tr[data-testid^="row-"]`);
/** A list's total as the server counts it for this person and query. */
const total = async (request, h, roles, user, path) => (await (await api(request, h.c, roles, user, 'get', path, undefined, false)).json()).meta.total;
const viaMenu = async (page, path) => {
  await menu(page);
  await expect(page.locator(`nav a[href="${path}"]`).first()).toBeAttached();
};
const day = (n = 0) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
/** Records the browser's confirm dialogs and answers each with `accept`. */
const dialogs = (page, accept = false) => {
  const seen = [];
  const on = (d) => { seen.push(d.message()); if (accept) d.accept(); else d.dismiss(); };
  page.on('dialog', on);
  return { seen, off: () => page.off('dialog', on) };
};
const denied = async (browser, info, h, roles, user, path, permission) => {
  const x = await open(browser, info, h.c, roles, user, path);
  await expect(x.page.locator('main')).toContainText(permission);
};

/** The five List Reports: the count and rows the server's, the export the same rows, the search in the address kept on reload and on Back from a record, a search nothing matches, a reader with
 * their own count and no New, a role without access, and a company with nothing yet. */
async function listReport({ browser, request, info, h, roles, user, path, root, title, endpoint, exportPath, q, record, reader, deny, empty, newLabel, name }) {
  const { page } = await open(browser, info, h.c, roles, user, path);
  const errors = watch(page);
  await viaMenu(page, path);
  const all = await total(request, h, roles, user, `${endpoint}?page=1&pageSize=25`);
  expect(all).toBeGreaterThan(0);
  await expect(page.getByTestId('list-count')).toHaveText(` (${all})`);
  await expect(rows(page, root)).toHaveCount(all);
  if (exportPath) {
    const exp = await api(request, h.c, roles, user, 'get', exportPath, undefined, false);
    expect(exp.status()).toBe(200);
    expect(Number(exp.headers()['x-export-rows'])).toBe(all);
  } else await expect(page.getByTestId(root).getByRole('button', { name: 'Export' })).toHaveCount(0); // a list the server does not export offers no Export
  if (newLabel) await expect(page.locator('.lr-heading').getByRole('button', { name: newLabel })).toBeVisible();
  await everySize(page, page.getByTestId(root), `${name}-after`);
  // the search: in the address, kept on reload and on Back from the record
  await page.getByRole('searchbox', { name: new RegExp(`Search ${title}`) }).fill(q);
  await expect(page).toHaveURL(new RegExp(`q=${encodeURIComponent(q)}`));
  const one = await total(request, h, roles, user, `${endpoint}?page=1&pageSize=25&q=${encodeURIComponent(q)}`);
  expect(one).toBeGreaterThan(0);
  await expect(rows(page, root)).toHaveCount(one);
  await page.reload();
  await expect(page.getByRole('searchbox', { name: new RegExp(`Search ${title}`) })).toHaveValue(q);
  await expect(rows(page, root)).toHaveCount(one);
  await rows(page, root).first().getByRole('link').first().click();
  await expect(page).toHaveURL(record);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`q=${encodeURIComponent(q)}`));
  await expect(rows(page, root)).toHaveCount(one);
  // a search nothing matches: no rows, said
  await page.getByRole('searchbox', { name: new RegExp(`Search ${title}`) }).fill('zzqx-none');
  await expect(rows(page, root)).toHaveCount(0);
  await expect(page.getByTestId(root)).toContainText('No results for these filters');
  // a reader: their own count and no New; a role without access
  if (reader) {
    const r = await open(browser, info, h.c, reader.roles, reader.user, path);
    await expect(r.page.getByTestId('list-count')).toHaveText(` (${await total(request, h, reader.roles, reader.user, `${endpoint}?page=1&pageSize=25`)})`);
    if (newLabel) await expect(r.page.getByRole('button', { name: newLabel })).toHaveCount(0);
  }
  await denied(browser, info, h, deny.roles, deny.user, path, deny.permission);
  // a company with nothing yet: the page's own words
  const e = await hrCompany(request, `${name.toUpperCase()}E${run}`);
  const ep = await open(browser, info, e.c, 'HRMGR', e.u.hr, path);
  await expect(ep.page.getByTestId(root)).toContainText(empty);
  expect(errors).toEqual([]);
}

test('FR-26 P186 Offer Builder: opened from Offers, the facts the server\'s with the time read, a short reason said before anything is sent, the form\'s problems in a summary, Cancel asks, the saved CTC the server\'s, a reader, a role without access and no candidate', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P186${run}`);
  const r = await hrRecruit(request, h);
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr/offers');
  const errors = watch(page);
  await viaMenu(page, '/hr/offers');
  await rows(page, 'offers').first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/hr/offers/offer\\?id=${r.offer}`));
  const o = await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/offers/${r.offer}`);
  await expect(page.getByTestId('offer-builder')).toContainText(`Offer ${o.docNo}`);
  await expect(page.getByTestId('ob-asof')).toContainText('Read on');
  await expect(page.getByTestId('ob-facts')).toContainText('₹8,00,000');
  // a reason under five characters: said on the page, nothing sent
  await page.getByTestId('ob-withdraw').click();
  await page.getByTestId('ob-reason').fill('no');
  await page.getByTestId('ob-reason-go').click();
  await expect(page.getByTestId('ob-reason-form')).toContainText('at least 5 characters');
  expect((await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/offers/${r.offer}`)).status).toBe(o.status);
  await page.getByTestId('ob-reason').fill('The joining date is to be revised');
  await page.getByTestId('ob-reason-go').click();
  await expect(page.getByTestId('ob-note')).toContainText('Withdrawn');
  const w = await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/offers/${r.offer}`);
  expect(w.status).not.toBe(o.status);
  await expect(page.getByTestId('ob-ctc')).toBeVisible();
  await everySize(page, page.getByTestId('offer-builder'), 'p186-after');
  // the form's problems: said in a summary before anything is sent, each a link to its field
  await page.getByTestId('ob-ctc').fill('');
  await page.getByTestId('ob-doj').fill('2020-01-01');
  await page.getByTestId('ob-save').click();
  const summary = page.getByTestId('ob-summary');
  await expect(summary).toContainText('CTC a year');
  await expect(summary).toContainText('today or later');
  expect((await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/offers/${r.offer}`)).rowVersion).toBe(w.rowVersion);
  await summary.getByRole('link', { name: /CTC a year/ }).click();
  await expect(page.locator('#ob-f-ctc')).toBeFocused();
  // Cancel asks first when something was typed
  const d = dialogs(page);
  await page.getByTestId('ob-cancel-form').click();
  expect(d.seen.length).toBe(1);
  d.off();
  await expect(page).toHaveURL(new RegExp(`id=${r.offer}`));
  await page.getByTestId('ob-ctc').fill('820000');
  await page.getByTestId('ob-doj').fill(day(20));
  await page.getByTestId('ob-save').click();
  await expect(page.getByTestId('ob-summary')).toHaveCount(0);
  await expect.poll(async () => Number((await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/offers/${r.offer}`)).ctcAnnual)).toBe(820000);
  // a reader sees the offer and no action; a role without access; no candidate chosen
  const aud = await open(browser, info, h.c, 'AUD', h.u.aud, `/hr/offers/offer?id=${r.offer}`);
  await expect(aud.page.getByTestId('ob-facts')).toBeVisible();
  await expect(aud.page.getByTestId('ob-send-approval')).toHaveCount(0);
  await denied(browser, info, h, 'EMP', h.u.emp, `/hr/offers/offer?id=${r.offer}`, 'hr.offer.view');
  await page.goto('/hr/offers/offer');
  await expect(page.locator('main')).toContainText('Make an offer from a selected candidate');
  expect(errors).toEqual([]);
});

test('FR-27 P187 Onboarding Checklist: the counts and rows the server\'s, the status in the address kept on reload and on Back, complete and waive on the page with a short reason said first, the department\'s own tasks, a role without access and nothing open', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P187${run}`);
  await hrJoin(request, h, await hrRecruit(request, h));
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr/onboarding');
  const errors = watch(page);
  await viaMenu(page, '/hr/onboarding');
  const open0 = await api(request, h.c, 'HRMGR', h.u.hr, 'get', '/hr/onboarding?status=OPEN');
  expect(open0.rows.length).toBeGreaterThan(2);
  await expect(page.getByTestId('on-row')).toHaveCount(open0.rows.length);
  await expect(page.getByTestId('on-counts')).toContainText(`${open0.counts.open} open`);
  await expect(page.getByTestId('on-asof')).toContainText(`${open0.rows.length} tasks shown`);
  await everySize(page, page.getByTestId('onboarding'), 'p187-after');
  // waive with a short reason: said, nothing sent; then a proper reason
  await page.getByTestId('on-waive').first().click();
  await page.getByTestId('on-act-note').fill('no');
  await page.getByTestId('on-act-go').click();
  await expect(page.getByTestId('on-act-form')).toContainText('at least 5 characters');
  expect((await api(request, h.c, 'HRMGR', h.u.hr, 'get', '/hr/onboarding?status=OPEN')).rows.length).toBe(open0.rows.length);
  await page.getByTestId('on-act-note').fill('Given at the previous site office');
  await page.getByTestId('on-act-go').click();
  await expect(page.getByTestId('on-note')).toContainText('Waived:');
  await expect(page.getByTestId('on-row')).toHaveCount(open0.rows.length - 1);
  // complete with no note
  await page.getByTestId('on-complete').first().click();
  await page.getByTestId('on-act-go').click();
  await expect(page.getByTestId('on-note')).toContainText('Completed:');
  await expect(page.getByTestId('on-row')).toHaveCount(open0.rows.length - 2);
  const after = await api(request, h.c, 'HRMGR', h.u.hr, 'get', '/hr/onboarding?status=OPEN');
  expect(after.rows.length).toBe(open0.rows.length - 2);
  await expect(page.getByTestId('on-counts')).toContainText(`${after.counts.open} open`);
  // the status in the address: kept on reload and on Back from the joiner
  await page.getByTestId('on-status').selectOption('');
  await expect(page).toHaveURL(/status=ALL/);
  const all = await api(request, h.c, 'HRMGR', h.u.hr, 'get', '/hr/onboarding');
  await expect(page.getByTestId('on-row')).toHaveCount(all.rows.length);
  await page.reload();
  await expect(page.getByTestId('on-status')).toHaveValue('');
  await expect(page.getByTestId('on-row')).toHaveCount(all.rows.length);
  await page.getByTestId('on-row').first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/hr\/employees\/employee\?id=/);
  await page.goBack();
  await expect(page).toHaveURL(/status=ALL/);
  await expect(page.getByTestId('on-row')).toHaveCount(all.rows.length);
  // the IT department sees its own task; a site engineer may not; a company with no joiner says so
  const it = await open(browser, info, h.c, 'ITADM', h.u.it, '/hr/onboarding');
  await expect(it.page.getByTestId('on-row')).toHaveCount((await api(request, h.c, 'ITADM', h.u.it, 'get', '/hr/onboarding?status=OPEN')).rows.length);
  await denied(browser, info, h, 'SE', h.u.se, '/hr/onboarding', 'hr.onboarding.view');
  const e = await hrCompany(request, `P187E${run}`);
  const ep = await open(browser, info, e.c, 'HRMGR', e.u.hr, '/hr/onboarding');
  await expect(ep.page.getByTestId('onboarding')).toContainText('No task is open');
  expect(errors).toEqual([]);
});

test('FR-28 P188 Deployment Board: the counts the server\'s with the totals and the time read, the day and site in the address kept on reload and on Back, a move and its Undo, a role without access and a company with no deployment', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P188${run}`);
  await hrDeploy(request, h);
  const path = `/hr/deployment-board?siteId=${h.site}`;
  const { page } = await open(browser, info, h.c, 'PM', h.u.pm, path);
  const errors = watch(page);
  await viaMenu(page, '/hr/deployment-board');
  const b = await api(request, h.c, 'PM', h.u.pm, 'get', `/hr/deployment-board?siteId=${h.site}&date=${day()}`);
  const s = b.sites[0];
  await expect(page.getByTestId('db-site-count')).toHaveText(String(s.deployed));
  await expect(page.getByTestId('db-asof')).toContainText(`${b.sites.length} sites · ${s.deployed} deployed of ${s.planned} planned`);
  await expect(page.getByTestId('db-person')).toHaveCount(s.groups.reduce((n, g) => n + g.people.length, 0));
  await everySize(page, page.getByTestId('deployment-board'), 'p188-after');
  // a move to another crew waits for approval; Undo withdraws it
  const card = page.getByTestId('db-person').filter({ has: page.getByTestId('db-move') }).first();
  const who = (await card.locator('h4').innerText()).trim();
  await card.getByTestId('db-move').selectOption({ label: 'Fitters B' });
  await expect(page.getByTestId('db-undo')).toContainText(`${who} sent to Fitters B for approval`);
  await expect(page.getByTestId('db-person').filter({ hasText: who })).toContainText('Change waiting');
  await page.getByTestId('db-undo-go').click();
  await expect(page.getByTestId('db-undo')).toHaveCount(0);
  await expect(page.getByTestId('db-person').filter({ hasText: who })).not.toContainText('Change waiting');
  // the day in the address: a day before anyone was deployed shows nobody; kept on reload and on Back from a person
  await page.getByTestId('db-date').fill(day(-10));
  await expect(page).toHaveURL(new RegExp(`date=${day(-10)}`));
  const before = await api(request, h.c, 'PM', h.u.pm, 'get', `/hr/deployment-board?siteId=${h.site}&date=${day(-10)}`);
  await expect(page.getByTestId('db-site-count')).toHaveText(String(before.sites[0]?.deployed ?? 0));
  await page.reload();
  await expect(page.getByTestId('db-date')).toHaveValue(day(-10));
  await page.getByTestId('db-date').fill(day());
  await expect(page).not.toHaveURL(/date=/);
  await page.getByTestId('db-person').first().getByRole('link').click();
  await expect(page).toHaveURL(/\/hr\/deployments\/deployment\?id=/);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`siteId=${h.site}`));
  await expect(page.getByTestId('db-site-count')).toHaveText(String(s.deployed));
  // a role without access; a company with no deployment says so
  await denied(browser, info, h, 'EMP', h.u.emp, path, 'hr.deployment.view');
  const e = await hrCompany(request, `P188E${run}`);
  const ep = await open(browser, info, e.c, 'HRMGR', e.u.hr, '/hr/deployment-board');
  await expect(ep.page.getByTestId('deployment-board')).toContainText('No site to show');
  expect(errors).toEqual([]);
});

test('FR-29 P189 Deployments: the count the server\'s for HR and for the project manager, the export the same rows, search in the address kept on reload and Back, a role without access and an empty company', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P189${run}`);
  await hrDeploy(request, h);
  await listReport({ browser, request, info, h, roles: 'HRMGR', user: h.u.hr, path: '/hr/deployments', root: 'deployments', title: 'Deployments', endpoint: '/hr/deployments', exportPath: '/hr/deployments/export?format=csv', q: 'DEP-00002', record: /\/hr\/deployments\/deployment\?id=\d+/, reader: { roles: 'SE', user: h.u.se }, deny: { roles: 'EMP', user: h.u.emp, permission: 'hr.deployment.view' }, empty: 'No deployment here', newLabel: 'New deployment', name: 'p189' });
});

test('FR-30 P190 Deployment: opened from Deployments, the tab in the address kept on reload, the time read, a short reason said before anything is sent, a withdrawal the server\'s, an approver, a role without access and no deployment chosen', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P190${run}`);
  const d = await hrDeploy(request, h);
  const dep = await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/deployments/${d.deps[3]}`);
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, `/hr/deployments?q=${dep.docNo}`);
  const errors = watch(page);
  await rows(page, 'deployments').first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/hr/deployments/deployment\\?id=${dep.id}`));
  await expect(page.getByTestId('deployment-page')).toContainText(`${dep.docNo} · ${dep.person}`);
  await expect(page.getByTestId('dp-asof')).toContainText('Read on');
  // the tab in the address: kept on reload; a tab that does not exist opens Details
  await page.getByTestId('dp-tab-approvals').click();
  await expect(page).toHaveURL(/tab=approvals/);
  await expect(page.getByTestId('dp-approvals')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('dp-tab-approvals')).toHaveAttribute('aria-selected', 'true');
  await page.goto(`/hr/deployments/deployment?id=${dep.id}&tab=nothing`);
  await expect(page.getByTestId('dp-details')).toBeVisible();
  await everySize(page, page.getByTestId('deployment-page'), 'p190-after');
  // a reason under five characters: said on the page, nothing sent
  await page.getByTestId('dp-withdraw').click();
  await page.getByTestId('dp-reason').fill('no');
  await page.getByTestId('dp-reason-go').click();
  await expect(page.getByTestId('dp-reason-form')).toContainText('at least 5 characters');
  expect((await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/deployments/${dep.id}`)).status).toBe(dep.status);
  await page.getByTestId('dp-reason').fill('The posting date is to be checked');
  await page.getByTestId('dp-reason-go').click();
  await expect(page.getByTestId('dp-note')).toContainText('Withdrawn');
  expect((await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/deployments/${dep.id}`)).status).not.toBe(dep.status);
  // the project manager reads an approved one; a role without access; no deployment chosen
  const pm = await open(browser, info, h.c, 'PM', h.u.pm, `/hr/deployments/deployment?id=${d.deps[0]}`);
  await expect(pm.page.getByTestId('dp-when')).toContainText('In force today');
  await denied(browser, info, h, 'EMP', h.u.emp, `/hr/deployments/deployment?id=${dep.id}`, 'hr.deployment.view');
  await page.goto('/hr/deployments/deployment');
  await expect(page.locator('main')).toContainText('No deployment chosen');
  expect(errors).toEqual([]);
});

test('FR-31 P191 New Deployment: opened from Deployments, the problems said in a summary before anything is sent, the Bulk tab in the address, Cancel asks, a secondary posting sent once, and a role that may not deploy', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P191${run}`);
  await hrDeploy(request, h);
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr/deployments');
  const errors = watch(page);
  const before = await total(request, h, 'HRMGR', h.u.hr, '/hr/deployments?page=1&pageSize=25');
  await page.locator('.lr-heading').getByRole('button', { name: 'New deployment' }).click();
  await expect(page).toHaveURL(/\/hr\/deployments\/new/);
  await everySize(page, page.getByTestId('new-deployment'), 'p191-after');
  // nothing chosen: said in a summary, nothing sent
  await page.getByTestId('nd-send').click();
  const summary = page.getByTestId('nd-summary');
  await expect(summary).toContainText('Employee');
  await expect(summary).toContainText('Choose the project');
  expect(await total(request, h, 'HRMGR', h.u.hr, '/hr/deployments?page=1&pageSize=25')).toBe(before);
  await summary.getByRole('link', { name: /Employee/ }).click();
  await expect(page.locator('#nd-person input, input#nd-person').first()).toBeFocused();
  // an end before the start
  await page.getByTestId('nd-from').fill(day(2));
  await page.getByTestId('nd-to').fill(day(1));
  await page.getByTestId('nd-save').click();
  await expect(page.getByTestId('nd-summary')).toContainText('not before the first day');
  // the Bulk tab in the address, kept on reload
  await page.getByTestId('nd-mode-bulk').click();
  await expect(page).toHaveURL(/mode=bulk/);
  await page.reload();
  await expect(page.getByTestId('nd-bulk')).toBeVisible();
  await page.getByTestId('nd-mode-single').click();
  await expect(page).not.toHaveURL(/mode=/);
  // Cancel asks first when something was typed
  await page.getByTestId('nd-role').fill('Night supervisor');
  const d = dialogs(page);
  await page.getByTestId('nd-cancel').click();
  expect(d.seen.length).toBe(1);
  d.off();
  await expect(page).toHaveURL(/\/hr\/deployments\/new/);
  // a secondary posting of a deployed person: sent once
  await page.locator('#nd-person').click(); await page.getByRole('option', { name: /Rakesh Kulkarni/ }).first().click();
  await page.locator('#nd-project').click(); await page.getByRole('option', { name: /Ring Road/ }).first().click();
  await page.getByTestId('nd-primary').uncheck();
  await page.getByTestId('nd-from').fill(day());
  await page.getByTestId('nd-to').fill('');
  await page.getByTestId('nd-send').click();
  await expect(page.getByTestId('dp-sent')).toBeVisible();
  expect(await total(request, h, 'HRMGR', h.u.hr, '/hr/deployments?page=1&pageSize=25')).toBe(before + 1);
  await denied(browser, info, h, 'SE', h.u.se, '/hr/deployments/new', 'hr.deployment.create');
  expect(errors).toEqual([]);
});

test('FR-32 P192 Crews & Gangs: the count the server\'s, the export the same rows, search in the address kept on reload and Back, the New crew form in the address with its problems said first, a role without access and an empty company', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P192${run}`);
  await hrDeploy(request, h);
  await listReport({ browser, request, info, h, roles: 'HRMGR', user: h.u.hr, path: '/hr/crews', root: 'crews', title: 'Crews & Gangs', endpoint: '/hr/crews', exportPath: null, q: 'FIT-1', record: /\/hr\/crews\/crew\?id=\d+/, reader: { roles: 'SE', user: h.u.se }, deny: { roles: 'EMP', user: h.u.emp, permission: 'hr.crew.view' }, empty: 'No crew here', newLabel: 'New crew', name: 'p192' });
  // the New crew form: in the address, kept on reload; the problems said before anything is sent
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr/crews');
  const before = await total(request, h, 'HRMGR', h.u.hr, '/hr/crews?page=1&pageSize=25');
  await page.locator('.lr-heading').getByRole('button', { name: 'New crew' }).click();
  await expect(page).toHaveURL(/new=1/);
  await page.reload();
  await expect(page.getByTestId('cw-new-form')).toBeVisible();
  await page.getByTestId('cw-code').fill('x');
  await page.getByTestId('cw-create').click();
  const summary = page.getByTestId('cw-summary');
  await expect(summary).toContainText('Choose the site of the crew');
  await expect(summary).toContainText('A code of 2 to 20');
  await expect(summary).toContainText('A name of at least 2');
  expect(await total(request, h, 'HRMGR', h.u.hr, '/hr/crews?page=1&pageSize=25')).toBe(before);
  await page.locator('#cw-project').click(); await page.getByRole('option', { name: /Ring Road/ }).first().click();
  await page.locator('#cw-site').click(); await page.getByRole('option', { name: /Ring Road Site 1/ }).first().click();
  await page.getByTestId('cw-code').fill('MSN-1');
  await page.getByTestId('cw-name').fill('Masons A');
  await page.getByTestId('cw-create').click();
  await expect(page.getByTestId('crew-page')).toContainText('Masons A');
  expect(await total(request, h, 'HRMGR', h.u.hr, '/hr/crews?page=1&pageSize=25')).toBe(before + 1);
  await page.goBack();
  await expect(page).toHaveURL(/new=1/);
  await page.getByTestId('cw-close').click();
  await expect(page).not.toHaveURL(/new=1/);
});

test('FR-33 P193 Crew: opened from Crews, the members the server\'s with the time read, the tab in the address kept on reload, a member added once and ended after a question, a reader, a role without access and no crew chosen', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P193${run}`);
  const d = await hrDeploy(request, h);
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr/crews?q=FIT-1');
  const errors = watch(page);
  await rows(page, 'crews').first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/hr/crews/crew\\?id=${d.crew}`));
  const now = async () => (await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/crews/${d.crew}`)).members.filter((m) => m.current).length;
  await expect(page.getByTestId('cr-count')).toHaveText(String(await now()));
  await expect(page.getByTestId('cr-asof')).toContainText('Read on');
  await everySize(page, page.getByTestId('crew-page'), 'p193-after');
  // nobody chosen: said, nothing sent; then a member added
  const n0 = await now();
  await page.getByTestId('cr-add').click();
  await expect(page.getByTestId('cr-add-form')).toContainText('Choose the employee to add');
  expect(await now()).toBe(n0);
  await page.locator('#cr-person').click(); await page.getByRole('option', { name: /Venkat Rao/ }).first().click();
  await page.getByTestId('cr-add').click();
  await expect(page.getByTestId('cr-note')).toContainText('Added to the crew');
  await expect(page.getByTestId('cr-count')).toHaveText(String(n0 + 1));
  expect(await now()).toBe(n0 + 1);
  // ending a member asks first; No keeps them
  const no = dialogs(page);
  await page.getByTestId('cr-member').filter({ hasText: 'Venkat Rao' }).getByTestId('cr-end').click();
  expect(no.seen[0]).toContain('Venkat Rao');
  no.off();
  expect(await now()).toBe(n0 + 1);
  const yes = dialogs(page, true);
  await page.getByTestId('cr-member').filter({ hasText: 'Venkat Rao' }).getByTestId('cr-end').click();
  await expect(page.getByTestId('cr-note')).toContainText('left the crew today');
  yes.off();
  // ended today: the row shows today as the last day, and the count is the server's (a member is in the crew on the day they leave)
  await expect(page.getByTestId('cr-member').filter({ hasText: 'Venkat Rao' }).getByTestId('cr-end')).toHaveCount(0);
  await expect(page.getByTestId('cr-count')).toHaveText(String(await now()));
  // the tab in the address
  await page.getByTestId('cr-tab-timeline').click();
  await expect(page).toHaveURL(/tab=timeline/);
  await page.reload();
  await expect(page.getByTestId('cr-tab-timeline')).toHaveAttribute('aria-selected', 'true');
  // a site engineer reads the crew and cannot change it; a role without access; no crew chosen
  const se = await open(browser, info, h.c, 'SE', h.u.se, `/hr/crews/crew?id=${d.crew}`);
  await expect(se.page.getByTestId('cr-members')).toBeVisible();
  await expect(se.page.getByTestId('cr-add-form')).toHaveCount(0);
  await denied(browser, info, h, 'EMP', h.u.emp, `/hr/crews/crew?id=${d.crew}`, 'hr.crew.view');
  await page.goto('/hr/crews/crew');
  await expect(page.locator('main')).toContainText('No crew chosen');
  expect(errors).toEqual([]);
});

test('FR-34 P194 Transfers: the count the server\'s for HR and for the auditor, the export the same rows, search in the address kept on reload and Back, a role without access and an empty company', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P194${run}`);
  await hrDeploy(request, h);
  await listReport({ browser, request, info, h, roles: 'HRMGR', user: h.u.hr, path: '/hr/transfers', root: 'transfers', title: 'Transfers', endpoint: '/hr/transfers', exportPath: '/hr/transfers/export?format=csv', q: 'TRF-00001', record: /\/hr\/transfers\/transfer\?id=\d+/, reader: { roles: 'AUD', user: h.u.aud }, deny: { roles: 'SE', user: h.u.se, permission: 'hr.transfer.view' }, empty: 'No transfer here', newLabel: 'Transfer request', name: 'p194' });
});

test('FR-35 P195 Transfer: opened from Transfers, the tab in the address kept on reload, the time read, a short reason said before anything is sent, a withdrawal the server\'s, the receiving manager, a role without access and no transfer chosen', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P195${run}`);
  const d = await hrDeploy(request, h);
  const t = await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/transfers/${d.transfer}`);
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr/transfers');
  const errors = watch(page);
  await rows(page, 'transfers').first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/hr/transfers/transfer\\?id=${t.id}`));
  await expect(page.getByTestId('transfer-page')).toContainText(`${t.docNo} · ${t.employee}`);
  await expect(page.getByTestId('tp-to')).toContainText('River Bridge');
  await expect(page.getByTestId('tp-asof')).toContainText('Read on');
  await page.getByTestId('tp-tab-handover').click();
  await expect(page).toHaveURL(/tab=handover/);
  await expect(page.getByTestId('tp-handover')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('tp-tab-handover')).toHaveAttribute('aria-selected', 'true');
  await everySize(page, page.getByTestId('transfer-page'), 'p195-after');
  // a reason under five characters: said on the page, nothing sent
  await page.getByTestId('tp-withdraw').click();
  await page.getByTestId('tp-reason').fill('no');
  await page.getByTestId('tp-reason-go').click();
  await expect(page.getByTestId('tp-reason-form')).toContainText('at least 5 characters');
  expect((await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/transfers/${t.id}`)).status).toBe(t.status);
  await page.getByTestId('tp-reason').fill('The joining date moves by a week');
  await page.getByTestId('tp-reason-go').click();
  await expect(page.getByTestId('tp-note')).toContainText('Withdrawn');
  expect((await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/transfers/${t.id}`)).status).not.toBe(t.status);
  // the receiving project manager reads it; a role without access; no transfer chosen
  const pm2 = await open(browser, info, h.c, 'PM', h.u.pm2, `/hr/transfers/transfer?id=${t.id}`);
  await expect(pm2.page.getByTestId('tp-details')).toBeVisible();
  await denied(browser, info, h, 'SE', h.u.se, `/hr/transfers/transfer?id=${t.id}`, 'hr.transfer.view');
  await page.goto('/hr/transfers/transfer');
  await expect(page.locator('main')).toContainText('No transfer chosen');
  expect(errors).toEqual([]);
});

test('FR-36 P196 Transfer Request: opened from Transfers, the server\'s rules said in a summary before anything is sent, Cancel asks, a transfer sent once, and a role that may not', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P196${run}`);
  await hrDeploy(request, h);
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr/transfers');
  const errors = watch(page);
  const before = await total(request, h, 'HRMGR', h.u.hr, '/hr/transfers?page=1&pageSize=25');
  await page.locator('.lr-heading').getByRole('button', { name: 'Transfer request' }).click();
  await expect(page).toHaveURL(/\/hr\/transfers\/new/);
  await everySize(page, page.getByTestId('new-transfer'), 'p196-after');
  // nothing chosen, a relieving date in the past, a joining before it, a secondment with no return: said, nothing sent
  await page.getByTestId('nt-relieve').fill(day(-2));
  await page.getByTestId('nt-join').fill(day(-3));
  await page.getByTestId('nt-kind').selectOption('SECONDMENT');
  await page.getByTestId('nt-send').click();
  const summary = page.getByTestId('nt-summary');
  for (const said of ['Choose the employee', 'Choose the receiving project', 'today or later', 'after the last day at the old place', 'when the person returns', 'Say why']) await expect(summary).toContainText(said);
  expect(await total(request, h, 'HRMGR', h.u.hr, '/hr/transfers?page=1&pageSize=25')).toBe(before);
  await summary.getByRole('link', { name: /Reason/ }).click();
  await expect(page.locator('#nt-f-reason')).toBeFocused();
  // Cancel asks first when something was typed
  const d = dialogs(page);
  await page.getByTestId('nt-cancel').click();
  expect(d.seen.length).toBe(1);
  d.off();
  // a transfer sent once
  await page.getByTestId('nt-kind').selectOption('TRANSFER');
  await page.locator('#nt-employee').click(); await page.getByRole('option', { name: /Imran Shaikh/ }).first().click();
  await page.locator('#nt-project').click(); await page.getByRole('option', { name: /River Bridge/ }).first().click();
  await page.getByTestId('nt-relieve').fill(day(4));
  await page.getByTestId('nt-join').fill(day(6));
  await page.getByTestId('nt-reason').fill('The bridge needs a site engineer');
  await page.getByTestId('nt-send').click();
  await expect(page.getByTestId('tp-sent')).toContainText('receiving project manager');
  expect(await total(request, h, 'HRMGR', h.u.hr, '/hr/transfers?page=1&pageSize=25')).toBe(before + 1);
  await denied(browser, info, h, 'SE', h.u.se, '/hr/transfers/new', 'hr.transfer.create');
  expect(errors).toEqual([]);
});

test('FR-37 P197 Shifts: the count the server\'s for HR and a site engineer, the export the same rows, search in the address kept on reload and Back, a role without access and an empty company', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P197${run}`);
  await hrDeploy(request, h);
  await listReport({ browser, request, info, h, roles: 'HRMGR', user: h.u.hr, path: '/hr/attendance/shifts', root: 'shifts', title: 'Shifts', endpoint: '/hr/att/shifts', exportPath: '/hr/att/shifts/export?format=csv', q: 'NIGHT', record: /\/hr\/attendance\/shifts\/shift\?id=\d+/, reader: { roles: 'SE', user: h.u.se }, deny: { roles: 'EMP', user: h.u.emp, permission: 'att.shift.view' }, empty: 'No shift here', newLabel: 'New shift', name: 'p197' });
});

test('FR-38 P198 Shift Editor: opened from Shifts, the time read, the server\'s rules said in a summary before anything is saved, Close asks, a change saved once, a reader who cannot change, and a role without access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P198${run}`);
  const d = await hrDeploy(request, h);
  const { page } = await open(browser, info, h.c, 'HRMGR', h.u.hr, '/hr/attendance/shifts?q=GEN');
  const errors = watch(page);
  await rows(page, 'shifts').first().getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/hr/attendance/shifts/shift\\?id=${d.shifts.gen}`));
  await expect(page.getByTestId('se-asof')).toContainText('Read on');
  await expect(page.getByTestId('se-summary')).toContainText('9 h on site, 8 h paid');
  await everySize(page, page.getByTestId('shift-editor'), 'p198-after');
  // a name too short and overtime before a full day: said, nothing saved
  const s0 = await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/att/shifts/${d.shifts.gen}`);
  await page.getByTestId('se-name').fill('X');
  await page.getByTestId('se-ot').fill('6');
  await page.getByTestId('se-save').click();
  const summary = page.getByTestId('se-errors');
  await expect(summary).toContainText('A name of at least 2 characters');
  await expect(summary).toContainText('Overtime starts at or after a full day');
  expect((await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/att/shifts/${d.shifts.gen}`)).rowVersion).toBe(s0.rowVersion);
  await summary.getByRole('link', { name: /Overtime/ }).click();
  await expect(page.locator('#se-f-ot')).toBeFocused();
  // Close asks first when something was changed
  const dd = dialogs(page);
  await page.getByTestId('se-close').click();
  expect(dd.seen.length).toBe(1);
  dd.off();
  await page.getByTestId('se-name').fill('General day shift');
  await page.getByTestId('se-ot').fill('9');
  await page.getByTestId('se-save').click();
  await expect(page.getByTestId('se-note')).toContainText('Saved');
  expect((await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/att/shifts/${d.shifts.gen}`)).name).toBe('General day shift');
  // a new shift shorter than an hour with a code that is not allowed
  await page.goto('/hr/attendance/shifts/shift');
  await page.getByTestId('se-code').fill('bad code!');
  await page.getByTestId('se-name').fill('Short');
  await page.getByTestId('se-start').fill('09:00');
  await page.getByTestId('se-end').fill('09:30');
  await page.getByTestId('se-save').click();
  await expect(page.getByTestId('se-errors')).toContainText('A code of letters');
  await expect(page.getByTestId('se-errors')).toContainText('at least an hour');
  // a site engineer reads and cannot change; a role without access
  const se = await open(browser, info, h.c, 'SE', h.u.se, `/hr/attendance/shifts/shift?id=${d.shifts.gen}`);
  await expect(se.page.getByTestId('se-name')).toBeDisabled();
  await expect(se.page.getByTestId('se-save')).toHaveCount(0);
  await denied(browser, info, h, 'EMP', h.u.emp, `/hr/attendance/shifts/shift?id=${d.shifts.gen}`, 'att.shift.view');
  expect(errors).toEqual([]);
});

test('FR-39 P199 Roster Planner: the people and days the server\'s with the time read, the site, days and crew in the address kept on reload and on Back, a change refused on the page without a reason and sent once with one, a pattern checked first, a role without access and no site chosen', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P199${run}`);
  const d = await hrDeploy(request, h);
  const { page } = await open(browser, info, h.c, 'PM', h.u.pm, '/hr/attendance/roster');
  const errors = watch(page);
  await viaMenu(page, '/hr/attendance/roster');
  await expect(page.getByTestId('roster-planner')).toContainText('The planner shows the people deployed at a site');
  await page.goto(`/hr/attendance/roster?siteId=${h.site}`);
  const b = await api(request, h.c, 'PM', h.u.pm, 'get', `/hr/att/roster-board?siteId=${h.site}&from=${day()}&days=7`);
  await expect(page.getByTestId('rp-row')).toHaveCount(b.rows.length);
  await expect(page.getByTestId('rp-asof')).toContainText(`${b.rows.length} people · ${b.dates.length} days`);
  await everySize(page, page.getByTestId('roster-planner'), 'p199-after');
  // the days in the address: kept on reload
  await page.getByTestId('rp-days').selectOption('14');
  await expect(page).toHaveURL(/days=14/);
  await page.reload();
  await expect(page.getByTestId('rp-days')).toHaveValue('14');
  await expect(page.getByTestId('rp-asof')).toContainText('14 days');
  // the crew in the address
  await page.getByTestId('rp-crew').selectOption({ label: 'Fitters A' });
  await expect(page).toHaveURL(new RegExp(`crewId=${d.crew}`));
  const crewRows = (await api(request, h.c, 'PM', h.u.pm, 'get', `/hr/att/roster-board?siteId=${h.site}&crewId=${d.crew}&from=${day()}&days=14`)).rows.length;
  await expect(page.getByTestId('rp-row')).toHaveCount(crewRows);
  await page.getByTestId('rp-crew').selectOption('');
  await expect(page).not.toHaveURL(/crewId=/);
  // a change without a reason: said, nothing sent; with one: sent, and Undo withdraws it
  const changes = async () => (await api(request, h.c, 'PM', h.u.pm, 'get', `/hr/att/roster-changes?siteId=${h.site}`)).length;
  const c0 = await changes();
  await page.getByTestId('rp-reason').fill('');
  await page.getByTestId('rp-row').first().getByTestId('rp-change').nth(1).selectOption({ label: 'NIGHT' });
  await expect(page.getByTestId('rp-error')).toContainText('Give the reason for the changes first');
  expect(await changes()).toBe(c0);
  await page.getByTestId('rp-reason').fill('Night concreting on the deck');
  await page.getByTestId('rp-row').first().getByTestId('rp-change').nth(1).selectOption({ label: 'NIGHT' });
  await expect(page.getByTestId('rp-undo')).toContainText('sent for approval');
  expect(await changes()).toBe(c0 + 1);
  await page.getByTestId('rp-undo-go').click();
  await expect(page.getByTestId('rp-undo')).toHaveCount(0);
  // a pattern checked first: a name and every day
  await page.getByTestId('pt-create').click();
  await expect(page.getByTestId('pt-error')).toContainText('Choose a shift or Off for every day');
  await expect(page.getByTestId('rp-patterns')).toContainText('A name of at least 2 characters');
  await page.getByTestId('pt-name').fill('Rotation A');
  await page.getByTestId('pt-from').fill(day(3));
  for (const [i, v] of [[0, 'GEN'], [1, 'NIGHT'], [2, 'GEN']]) await page.getByTestId(`pt-day-${i}`).selectOption({ label: v });
  await page.getByTestId('pt-create').click();
  await expect(page.getByTestId('pt-note')).toContainText('Rotation A');
  await expect(page.getByTestId('rp-patterns')).toContainText('GEN → NIGHT → GEN → Off');
  // Back from Deployments keeps the plan
  await page.getByRole('link', { name: 'Deployments' }).last().click();
  await expect(page).toHaveURL(/\/hr\/deployments/);
  await page.goBack();
  await expect(page).toHaveURL(/days=14/);
  await expect(page.getByTestId('rp-days')).toHaveValue('14');
  await denied(browser, info, h, 'SE', h.u.se, `/hr/attendance/roster?siteId=${h.site}`, 'att.roster.view');
  expect(errors).toEqual([]);
});

test('FR-40 P200 Attendance Policies: the count the server\'s for HR and payroll, the export the same rows, search in the address kept on reload and Back, a role without access and an empty company', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const h = await hrCompany(request, `P200${run}`);
  await hrDeploy(request, h);
  await listReport({ browser, request, info, h, roles: 'HRMGR', user: h.u.hr, path: '/hr/attendance/policies', root: 'policies', title: 'Attendance Policies', endpoint: '/hr/att/policies', exportPath: '/hr/att/policies/export?format=csv', q: 'STD', record: /\/hr\/attendance\/policies\/policy\?id=\d+/, reader: { roles: 'PAY', user: h.u.pay }, deny: { roles: 'SE', user: h.u.se, permission: 'att.policy.view' }, empty: 'No policy here', newLabel: 'New policy', name: 'p200' });
});
