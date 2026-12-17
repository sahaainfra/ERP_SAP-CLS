// Parts 26.03 and 26.04 (briefs P709–P712): the defects liability overview, a period, the complaints and the closeouts.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { H, noOverflow, open } from './hse-helpers.js';
import { menu, openSecondaryActions } from './shell-helpers.js';
import { dlpWorld } from './dlp-fixture.js';

// P709–P712 at desktop, tablet and phone on the fixture of e2e/dlp-fixture.js (Tower A with the Podium period running to 2028 and five
// complaints, the Tower A period ending in 7 days with one, the Pump house B period ended and ready; a closeout draft for Tower A). Each test
// reads a world of its own, since each changes it. The overview's tiles and total add up to the rows its filters show; every form checks what
// the server checks before sending, in a summary that takes the focus and at the field, and keeps what was typed; a change made by someone else
// offers a reload; roles that only read are offered nothing to change and the server agrees; the complaints' rows and export follow the
// filters in the address; nothing scrolls sideways (M-01).
const worlds = {};
const worldOf = (request, info, own) => { const k = `${info.project.name}${own}`; worlds[k] ??= dlpWorld(request, `d${own}${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[k]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, w.u(role), path);
const call = (request, w, role, method, path, data) => request[method](`/api/v1${path}`, { headers: H(role, w.c, w.u(role)), data });
const denied = async (browser, info, w, role, path) => {
  // The route guard cannot decide until the navigation request has completed.
  const { page, context, settle } = await open(browser, info, w.c, role, w.u(role), path, { probe: true });
  try {
    await settle();
    await expect(page.getByTestId('no-permission')).toBeVisible();
    const nav = await menu(page);
    await expect(nav.locator(`a[href="${path}"]`)).toHaveCount(0);
  } finally {
    await context.close();
  }
};
const pdf = (name) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n% ${name}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`) });
const row = (page, testid, attr, value) => page.locator(`[data-testid="${testid}"][${attr}="${value}"]`);
const download = async (page, testid) => { const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testid).click()]); return readFileSync(await d.path(), 'utf8'); };
const tile = (page, id) => page.getByTestId(id);

test('P709 defects liability overview: filters in the address, tiles and total add up to the rows shown, scope and day, readers and refusals (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const w = await worldOf(request, info, 'o');
  const server = (await (await call(request, w, 'PM', 'get', '/close/dlp/dashboard')).json()).data;
  const { page, context } = await as(browser, info, w, 'PM', '/close/dlp');
  await expect(page.getByTestId('dl-row')).toHaveCount(3);
  await expect(page.getByTestId('dl-scope')).toContainText(`3 period(s) · Project: All projects · Status: All statuses · Days counted to ${w.today}`);
  // without a filter the server's own totals: 3 active (1 within 30 days), 1 ended, 5 open and 1 overdue complaint, and the table's total agrees
  await expect(tile(page, 'dl-k-active')).toContainText(String(server.totals.active)); await expect(tile(page, 'dl-k-active')).toContainText('1 end within 30 days');
  await expect(tile(page, 'dl-k-ended')).toContainText('1'); await expect(tile(page, 'dl-k-open')).toContainText('5'); await expect(tile(page, 'dl-k-overdue')).toContainText('1');
  await expect(page.getByTestId('dl-total')).toContainText('Total of the 3 period(s) shown'); await expect(page.getByTestId('dl-total')).toContainText('5');
  expect(server.totals).toMatchObject({ active: 3, endingIn30: 1, ended: 1, openComplaints: 5, overdue: 1 });
  // the project filter: in the address, and the tiles count what it shows
  await page.getByTestId('dl-project').selectOption(String(w.projectB));
  await expect(page.getByTestId('dl-row')).toHaveCount(1); expect(new URL(page.url()).searchParams.get('projectId')).toBe(String(w.projectB));
  await expect(tile(page, 'dl-k-active')).toContainText('1'); await expect(tile(page, 'dl-k-ended')).toContainText('1'); await expect(tile(page, 'dl-k-open')).toContainText('0');
  await expect(page.getByTestId('dl-scope')).toContainText(`Project: ${w.T}B`);
  // the overdue tile opens the complaints of the same project
  await expect(tile(page, 'dl-k-overdue').locator('a').first()).toHaveAttribute('href', `/close/dlp/complaints?projectId=${w.projectB}&overdue=1`);
  await page.getByTestId('dl-status').selectOption('COMPLETED'); await expect(page.getByTestId('empty-state')).toContainText('No periods match');
  await page.goBack(); await expect(page.getByTestId('dl-row')).toHaveCount(1);
  await page.getByTestId('dl-clear').click(); await expect(page.getByTestId('dl-row')).toHaveCount(3);
  // a period opens; Back returns to the overview
  await page.getByRole('link', { name: /DLP\// }).last().click(); await expect(page.getByTestId('close-dlp-period')).toBeVisible();
  await page.goBack(); await expect(page.getByTestId('dl-row')).toHaveCount(3);
  await noOverflow(page);
  await expect((await menu(page)).locator('a[href="/close/dlp"]')).toHaveCount(1); await context.close();
  // a reader (the auditor) sees the same totals; the client and the administrator hold no dlp.view, from the menu or the link
  { const r = await as(browser, info, w, 'AUD', '/close/dlp'); await expect(r.page.getByTestId('dl-row')).toHaveCount(3); await expect(tile(r.page, 'dl-k-open')).toContainText('5'); await r.context.close(); }
  for (const role of ['X-CLI', 'SYSADM']) await denied(browser, info, w, role, '/close/dlp');
});

test('P710 a period: complaints and claims checked in a summary, assigned, rectified, verified with a recovery, a stale claim reloaded, completion requested; readers told (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'p');
  const at = `/close/dlp/period?id=${w.pPodium}`;
  // the project manager logs a complaint
  { const { page, context } = await as(browser, info, w, 'PM', at);
    await expect(page.getByTestId('dc-row')).toHaveCount(5);
    await page.getByTestId('dc-add').click();
    const errors = page.getByTestId('dc-errors'); await expect(errors).toBeFocused();
    await expect(errors).toContainText('Enter the day it was reported'); await expect(errors).toContainText('Enter who reported it'); await expect(errors).toContainText('Describe it');
    await expect(page.getByTestId('dc-by')).toHaveAttribute('aria-invalid', 'true');
    await page.getByTestId('dc-on').fill('2999-01-01'); await page.getByTestId('dc-by').fill('Client FM'); await page.getByTestId('dc-desc').fill('Damp patch on the podium soffit'); await page.getByTestId('dc-sev').selectOption('MAJOR');
    await page.getByTestId('dc-add').click(); await expect(errors).toContainText(`within the period, from 2026-06-01 to ${w.today}`);
    await expect(page.getByTestId('dc-desc')).toHaveValue('Damp patch on the podium soffit');
    await page.getByTestId('dc-on').fill(w.today); await page.getByTestId('dc-add').click();
    await expect(page.getByTestId('dc-added')).toContainText('is logged; its response is due by'); await expect(page.getByTestId('dc-row')).toHaveCount(6);
    await expect(page.getByTestId('dc-desc')).toHaveValue('');
    // claims: empty, an asset whose warranty ended, then a valid one, and one moved on by someone else meanwhile
    await page.getByTestId('wc-add').click();
    const wErr = page.getByTestId('wc-errors'); await expect(wErr).toBeFocused(); await expect(wErr).toContainText('Choose the asset');
    await page.getByTestId('wc-asset').selectOption(String(w.lift)); await page.getByTestId('wc-on').fill('2026-12-01'); await page.getByTestId('wc-desc').fill('Lift door sensor fault');
    await page.getByTestId('wc-add').click(); await expect(wErr).toContainText('The warranty of LIFT-01 ended on 2026-08-31'); await expect(page.getByTestId('wc-on')).toHaveAttribute('aria-invalid', 'true');
    await page.getByTestId('wc-asset').selectOption(String(w.fcu)); await page.getByTestId('wc-add').click();
    await expect(page.getByTestId('wc-added')).toContainText('is made'); await expect(page.getByTestId('dp-claim')).toHaveCount(2);
    expect((await call(request, w, 'PM', 'post', `/close/dlp/claims/${w.claim}`, { status: 'REJECTED' })).status()).toBe(200);
    await page.getByTestId(`dp-claim-ACCEPTED-${w.claim}`).click();
    await expect(page.getByTestId('wc-move-errors')).toBeVisible(); await page.getByTestId('wc-reload').click();
    await expect(row(page, 'dp-claim', 'data-status', 'REJECTED')).toHaveCount(1);
    await noOverflow(page); await context.close(); }
  // the QA/QC engineer assigns: a subcontractor needs its name
  { const { page, context } = await as(browser, info, w, 'QCE', at);
    const assign = page.getByTestId(`dc-assign-${w.c1}`); await assign.click(); await expect(assign).toHaveAttribute('aria-expanded', 'true');
    await page.getByTestId(`dc-type-${w.c1}`).selectOption('SUBCONTRACTOR'); await page.getByTestId(`dc-save-${w.c1}`).click();
    await expect(page.getByTestId('dc-act-errors')).toContainText('Choose the subcontractor or supplier');
    await page.getByTestId(`dc-partner-${w.c1}`).selectOption(String(w.partner)); await page.getByTestId(`dc-save-${w.c1}`).click();
    await expect(page.getByTestId('dc-done')).toContainText('is assigned'); await expect(row(page, 'dc-row', 'data-status', 'ASSIGNED')).toHaveCount(2);
    // the rectifier does not verify: rectified by the engineer, then no Verify for them
    await page.getByTestId(`dc-rectify-${w.c1}`).click(); await page.getByTestId(`dc-note-${w.c1}`).fill('Slab joint resealed'); await page.getByTestId(`dc-file-${w.c1}`).setInputFiles(pdf('seal.pdf'));
    await page.getByTestId(`dc-save-${w.c1}`).click(); await expect(page.getByTestId('dc-done')).toContainText('someone else verifies it');
    await expect(page.getByTestId(`dc-self-${w.c1}`)).toBeVisible(); await expect(page.getByTestId(`dc-verify-${w.c1}`)).toHaveCount(0);
    await context.close(); }
  // the site engineer rectifies DLC-2: the note and the evidence are asked for, then recorded
  { const { page, context } = await as(browser, info, w, 'SE', at);
    await page.getByTestId(`dc-rectify-${w.c2}`).click(); await page.getByTestId(`dc-save-${w.c2}`).click();
    const errors = page.getByTestId('dc-act-errors'); await expect(errors).toBeFocused(); await expect(errors).toContainText('Say what was done'); await expect(errors).toContainText('Choose the evidence');
    await page.getByTestId(`dc-note-${w.c2}`).fill('Tile replaced and grouted'); await page.getByTestId(`dc-file-${w.c2}`).setInputFiles(pdf('tile.pdf'));
    await page.getByTestId(`dc-save-${w.c2}`).click(); await expect(page.getByTestId('dc-done')).toContainText('is recorded');
    await expect(page.getByTestId(`dc-verify-${w.c2}`)).toHaveCount(0); await context.close(); }
  // the QA/QC engineer verifies DLC-2 (a subcontractor's): a send-back needs its note, a recovery its format; closed with a recovery
  { const { page, context } = await as(browser, info, w, 'QCE', at);
    await page.getByTestId(`dc-verify-${w.c2}`).click(); await page.getByTestId(`dc-back-${w.c2}`).click();
    const errors = page.getByTestId('dc-act-errors'); await expect(errors).toContainText('Say what is still wrong');
    await page.getByTestId(`dc-recovery-${w.c2}`).fill('12.345'); await page.getByTestId(`dc-close-${w.c2}`).click(); await expect(errors).toContainText('Enter an amount in rupees');
    await page.getByTestId(`dc-recovery-${w.c2}`).fill('2500.50'); await page.getByTestId(`dc-close-${w.c2}`).click();
    await expect(page.getByTestId('dc-done')).toContainText('is verified'); await expect(row(page, 'dc-row', 'data-status', 'CLOSED')).toHaveCount(2);
    // the own crew's DLC-3 has no recovery
    await page.getByTestId(`dc-verify-${w.c3}`).click(); await expect(page.getByTestId(`dc-no-recovery-${w.c3}`)).toBeVisible(); await expect(page.getByTestId(`dc-recovery-${w.c3}`)).toHaveCount(0);
    await context.close(); }
  const c2 = (await (await call(request, w, 'PM', 'get', `/close/dlp/periods/${w.pPodium}`)).json()).data.complaintList.find((c) => c.id === w.c2);
  expect(c2.recovery).toBe(2500.5);
  // the auditor reads: told who acts, offered nothing, and the server refuses its complaint
  { const { page, context } = await as(browser, info, w, 'AUD', at);
    await expect(page.getByTestId('dp-readonly')).toBeVisible(); await expect(page.getByTestId('dp-complaint-form')).toHaveCount(0); await expect(page.getByTestId('dp-claim-form')).toHaveCount(0);
    await expect(page.locator('[data-testid^="dc-assign-"], [data-testid^="dc-verify-"], [data-testid^="dc-rectify-"]')).toHaveCount(0);
    await expect(page.getByTestId('dp-who-requests')).toBeVisible(); await context.close(); }
  expect((await call(request, w, 'AUD', 'post', `/close/dlp/periods/${w.pPodium}/complaints`, { reportedOn: w.today, reportedBy: 'Auditor', description: 'Not allowed here' })).status()).toBe(403);
  // the ended period of Pump house B is ready: its completion is requested
  { const { page, context } = await as(browser, info, w, 'PM', `/close/dlp/period?id=${w.pB}`);
    await expect(page.getByTestId('dp-ready')).toHaveAttribute('data-ready', 'yes'); await expect(page.getByTestId('dp-scope')).toContainText('The period ended');
    await page.getByTestId('dp-complete').click(); await expect(page.getByTestId('dp-requested')).toBeVisible();
    await expect(page.getByTestId('close-dlp-period')).toHaveAttribute('data-status', 'COMPLETION_REVIEW'); await expect(page.getByTestId('dp-in-approval')).toBeVisible();
    await context.close(); }
  // no period chosen, and one that does not exist: said, with the way back
  { const { page, context } = await as(browser, info, w, 'PM', '/close/dlp/period');
    await expect(page.getByTestId('close-dlp-period')).toHaveAttribute('data-state', 'none'); await expect(page.getByTestId('dp-back')).toBeVisible();
    await page.goto('/close/dlp/period?id=999999'); await expect(page.getByTestId('dl-missing')).toContainText('This period does not exist');
    await page.getByTestId('dp-back').click(); await expect(page.getByTestId('close-dlp')).toBeVisible(); await context.close(); }
  // the period is in no menu; the client is refused its link
  await denied(browser, info, w, 'X-CLI', at.split('?')[0]);
});

test('P711 complaints: status, overdue and project in the address, rows open their period, export with the same filters only for dlp.export (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const w = await worldOf(request, info, 'c');
  const { page, context } = await as(browser, info, w, 'PM', '/close/dlp/complaints');
  await expect(page.getByTestId('dc-row')).toHaveCount(6); await expect(page.getByTestId('dc-scope')).toContainText('6 complaint(s) · Project: All projects');
  await page.getByTestId('dc-overdue').check();
  await expect(page.getByTestId('dc-row')).toHaveCount(1); await expect(page.getByTestId('dc-row')).toContainText('Fire alarm panel fault');
  expect(new URL(page.url()).searchParams.get('overdue')).toBe('1');
  await page.getByTestId('dc-overdue').uncheck(); await page.getByTestId('dc-status').selectOption('OPEN');
  await expect(page.getByTestId('dc-row')).toHaveCount(3);
  await page.getByTestId('dc-project').selectOption(String(w.projectA)); await expect(page.getByTestId('dc-row')).toHaveCount(3);
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ status: 'OPEN', projectId: String(w.projectA) });
  // the export: its scope, the same filters, a count when done
  await expect(page.getByTestId('dc-export-scope')).toContainText('the 3 complaint(s) of these filters');
  await openSecondaryActions(page);
  const csv = await download(page, 'dc-export');
  expect(csv).toMatch(/Water seepage/); expect(csv).toMatch(/Loose handrail/); expect(csv).not.toMatch(/Cracked lobby tile|Paint touch-up/);
  await expect(page.getByTestId('dc-exported')).toContainText('3 complaint(s) were exported');
  // a row opens its period; Back keeps the filters
  await page.getByRole('link', { name: /DLC\// }).first().click(); await expect(page.getByTestId('close-dlp-period')).toBeVisible();
  await page.goBack(); await expect(page.getByTestId('dc-row')).toHaveCount(3); await expect(page.getByTestId('dc-status')).toHaveValue('OPEN');
  // project B has none: Clear filters
  await page.getByTestId('dc-project').selectOption(String(w.projectB)); await expect(page.getByTestId('empty-state')).toContainText('No complaints match');
  await page.getByTestId('dc-clear-empty').click(); await expect(page.getByTestId('dc-row')).toHaveCount(6);
  // the link of a notification marks its complaint
  await page.goto(`/close/dlp/complaints?id=${w.c4}`); await expect(row(page, 'dc-row', 'aria-current', 'true')).toContainText('Fire alarm panel fault');
  await noOverflow(page);
  await expect((await menu(page)).locator('a[href="/close/dlp/complaints"]')).toHaveCount(1); await context.close();
  // the QA/QC engineer reads them without the export, and the server agrees
  { const r = await as(browser, info, w, 'QCE', '/close/dlp/complaints'); await expect(r.page.getByTestId('dc-row')).toHaveCount(6); await openSecondaryActions(r.page); await expect(r.page.getByTestId('dc-export')).toHaveCount(0); await r.context.close(); }
  expect((await call(request, w, 'QCE', 'get', '/close/dlp/complaints/export')).status()).toBe(403);
  for (const role of ['X-CLI', 'SYSADM']) await denied(browser, info, w, role, '/close/dlp/complaints');
});

test('P712 closeouts: started only by who may, the project checked and an existing closeout said at it, export only for cls.export with its scope (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const w = await worldOf(request, info, 'l');
  // readers: the auditor exports but starts nothing; the accounts manager reads only, and the server refuses its export and its start
  { const { page, context } = await as(browser, info, w, 'AUD', '/close/closures');
    await expect(page.getByTestId('cl-row')).toHaveCount(1); await expect(page.getByTestId('cl-start-form')).toHaveCount(0); await expect(page.getByTestId('cl-who-starts')).toBeVisible();
    await expect(page.getByTestId('cl-export-scope')).toContainText('every closeout you can see (1)');
    await openSecondaryActions(page);
    const csv = await download(page, 'cl-export'); expect(csv).toMatch(/CLS\//); await expect(page.getByTestId('cl-exported')).toContainText('1 closeout(s) were exported');
    await context.close(); }
  { const { page, context } = await as(browser, info, w, 'ACCMGR', '/close/closures');
    await expect(page.getByTestId('cl-row')).toHaveCount(1); await expect(page.getByTestId('cl-export')).toHaveCount(0); await expect(page.getByTestId('cl-start-form')).toHaveCount(0); await context.close(); }
  expect((await call(request, w, 'ACCMGR', 'get', '/close/closures/export')).status()).toBe(403);
  expect((await call(request, w, 'AUD', 'post', '/close/closures', { projectId: w.projectB })).status()).toBe(403);
  const { page, context } = await as(browser, info, w, 'PM', '/close/closures');
  await expect(page.getByTestId('cl-scope')).toContainText('1 closeout(s)');
  await page.getByTestId('cl-start').click();
  const errors = page.getByTestId('cl-start-errors'); await expect(errors).toBeFocused(); await expect(errors).toContainText('Choose the project');
  await page.getByTestId('cl-project').selectOption(String(w.projectA)); await page.getByTestId('cl-start').click();
  await expect(errors).toContainText('already has a closeout'); await expect(page.getByTestId('cl-project')).toHaveAttribute('aria-invalid', 'true');
  // the server says the same (409)
  expect((await call(request, w, 'PM', 'post', '/close/closures', { projectId: w.projectA })).status()).toBe(409);
  await noOverflow(page);
  await page.getByTestId('cl-project').selectOption(String(w.projectB)); await page.getByTestId('cl-start').click();
  await expect(page.getByTestId('close-closure')).toBeVisible(); expect(new URL(page.url()).pathname).toBe('/close/closure');
  await page.goBack(); await expect(page.getByTestId('cl-row')).toHaveCount(2); await expect(tile(page, 'cl-k-DRAFT')).toContainText('2');
  await expect((await menu(page)).locator('a[href="/close/closures"]')).toHaveCount(1); await context.close();
  for (const role of ['X-CLI', 'SYSADM']) await denied(browser, info, w, role, '/close/closures');
});
