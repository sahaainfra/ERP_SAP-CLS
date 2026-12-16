// Parts 25.01 and 26.01 (briefs P701–P704): the portal invitation form, the commissioning register, a commissioning system and the test pack report.
import { test, expect } from '@playwright/test';
import { H, noOverflow, open } from './hse-helpers.js';
import { menu, openSecondaryActions } from './shell-helpers.js';
import { DATES, tncWorld } from './tnc-fixture.js';

// P701–P704 at desktop, tablet and phone on the fixture of e2e/tnc-fixture.js (two projects; systems FW-01 ready for MC, HV-01 with a failed and an
// open sheet, a linked class A snag and three test packs, PS-01 of the other project with one; a supplier with an uninvited and an invited
// contact). Each form checks what the server checks before sending, in a summary that takes the focus and at the field, puts the server's
// refusals (a contact already invited, a system code already used, a test date after today) there too and keeps what was typed; an untouched
// form leaves no draft and a typed one is offered back; roles that only read are offered nothing to change and the server agrees; a system that
// does not exist says so with the way back; the test pack report states its scope, its totals add up to the rows, a date range is inclusive and
// one that ends before it starts is not applied; the menu and the direct link refuse the roles without the grant (M-01: nothing scrolls sideways).
const worlds = {};
// the report counts packs that P703 records: it reads a world of its own (`r`)
const worldOf = (request, info, own = '') => { const k = `${info.project.name}${own}`; worlds[k] ??= tncWorld(request, `t${own || 'p'}${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[k]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, w.rolesOf(role), w.u(role), path);
const call = (request, w, role, method, path, data) => request[method](`/api/v1${path}`, { headers: H(w.rolesOf(role), w.c, w.u(role)), data });
const denied = async (browser, info, w, role, path) => { const { page, context } = await as(browser, info, w, role, path); await expect(page.getByTestId('no-permission')).toBeVisible(); const nav = await menu(page); await expect(nav.locator(`a[href="${path}"]`)).toHaveCount(0); await context.close(); };
const draftOf = async (request, w, role, code) => { const r = await call(request, w, role, 'get', `/ui/drafts/${code}`); return r.ok() ? (await r.json()).data ?? null : null; };

test('P701 invite a portal user: checked fields in a summary, a current invitation refused at the form, the link shown once, drafts kept and not made untouched, roles without the grant refused (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'PROCMGR', '/admin/portal-invite');
  await expect(page.getByTestId('pi-page')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/admin/portal-invite"]')).toHaveCount(1);
  if (await page.locator('.sh-drawer[open]').isVisible()) await page.keyboard.press('Escape');
  // untouched: nothing is saved as a draft
  await page.getByTestId('pi-partner').focus(); await page.getByTestId('pi-role').focus();
  await page.waitForTimeout(2_000); expect(await draftOf(request, w, 'PROCMGR', 'portal.invitation')).toBeNull();
  // nothing typed: both ids are said in the summary, which takes the focus, and at their fields
  await page.getByTestId('pi-save').click();
  const errors = page.getByTestId('pi-errors'); await expect(errors).toBeFocused();
  await expect(errors).toContainText('Partner ID: Enter the partner ID'); await expect(errors).toContainText('Contact ID: Enter the contact ID');
  await expect(page.getByTestId('pi-partner')).toHaveAttribute('aria-invalid', 'true');
  await errors.getByRole('link', { name: /Contact ID/ }).click(); await expect(page.getByTestId('pi-contact')).toBeFocused();
  // a contact already invited: the server's 409 in the summary with the way to the list; what was typed is kept
  await page.getByTestId('pi-partner').fill(String(w.partner)); await page.getByTestId('pi-contact').fill(String(w.contacts[1]));
  await page.getByTestId('pi-save').click();
  await expect(errors).toContainText('already has a current account or an invitation'); await expect(page.getByTestId('pi-find')).toHaveAttribute('href', '/admin/portal-users');
  await expect(page.getByTestId('pi-partner')).toHaveValue(String(w.partner)); await expect(page.getByTestId('pi-contact')).toHaveValue(String(w.contacts[1]));
  // no such contact for the partner: said at the contact id
  await page.getByTestId('pi-contact').fill('999999'); await page.getByTestId('pi-save').click();
  await expect(errors).toContainText('No active contact or stakeholder matches'); await expect(page.getByTestId('pi-contact')).toHaveAttribute('aria-invalid', 'true');
  // a typed form is kept as a draft and offered back after a reload
  await page.getByTestId('pi-contact').fill(String(w.contacts[0])); await page.getByTestId('pi-role').focus();
  await expect.poll(() => draftOf(request, w, 'PROCMGR', 'portal.invitation').then((d) => d?.payload?.contactId ?? null), { timeout: 10_000 }).toBe(String(w.contacts[0]));
  await page.reload(); await expect(page.getByTestId('draft-banner')).toBeVisible();
  await page.getByTestId('draft-banner').getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByTestId('pi-contact')).toHaveValue(String(w.contacts[0]));
  // the stakeholder form offers only the client and consultant roles; back to the partner contact keeps a role it allows
  await page.getByTestId('pi-source').selectOption('stakeholder'); await expect(page.getByTestId('pi-role').locator('option')).toHaveText(['Client', 'Consultant']);
  await page.getByTestId('pi-source').selectOption('partner'); await page.getByTestId('pi-partner').fill(String(w.partner)); await page.getByTestId('pi-contact').fill(String(w.contacts[0])); await page.getByTestId('pi-role').selectOption('X-SUP');
  // a valid invitation: the single-use link once, the account and the way to it; the draft is gone
  await page.getByTestId('pi-save').click();
  await expect(page.getByTestId('pi-done')).toContainText('is invited'); await expect(page.getByTestId('pi-link')).toContainText('/portal#invite=');
  await expect.poll(() => draftOf(request, w, 'PROCMGR', 'portal.invitation')).toBeNull();
  await expect(page.getByTestId('pi-open')).toHaveAttribute('href', /\/admin\/portal-users\?account=PTL-/);
  await noOverflow(page); await context.close();
  // the system administrator and the portal user do not invite: neither the menu nor the direct link, and the server agrees
  for (const role of ['SYSADM', 'X-SUP']) await denied(browser, info, w, role, '/admin/portal-invite');
  expect((await call(request, w, 'SYSADM', 'post', '/portal/admin/invitations', { partnerId: w.partner, contactId: w.contacts[0], portalType: 'X-SUP' })).status()).toBe(403);
});

test('P702 commissioning register: the new system form checked and its duplicate code refused at the field, offered only to who may make one, project filter in the address, menu and direct link (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const w = await worldOf(request, info);
  // the auditor reads: no new system, and the server agrees
  { const { page, context } = await as(browser, info, w, 'AUD', '/close/commissioning');
    await expect(page.getByTestId('cm-row')).toHaveCount(3); await expect(page.getByTestId('cm-add')).toHaveCount(0);
    const nav = await menu(page); await expect(nav.locator('a[href="/close/commissioning"]')).toHaveCount(1); await expect(nav.locator('a[href="/close/commissioning/system"]')).toHaveCount(0);
    await context.close(); }
  expect((await call(request, w, 'AUD', 'post', '/close/commissioning/systems', { projectId: w.projectA, code: 'X-1', name: 'Not allowed' })).status()).toBe(403);
  const { page, context } = await as(browser, info, w, 'QCE', '/close/commissioning');
  await expect(page.getByTestId('cm-scope')).toContainText('3 system(s) across the 2 project(s)');
  await page.getByTestId('cm-project').selectOption(String(w.projectB));
  await expect(page.getByTestId('cm-row')).toHaveCount(1); await expect(page.getByTestId('cm-scope')).toContainText('1 system(s) of project');
  expect(new URL(page.url()).searchParams.get('projectId')).toBe(String(w.projectB));
  await page.goBack(); await expect(page.getByTestId('cm-row')).toHaveCount(3);
  // the form: nothing valid typed, each field said in the summary that takes the focus
  await page.getByTestId('cm-add').click(); await expect(page.getByTestId('cm-add')).toHaveAttribute('aria-expanded', 'true');
  await page.getByTestId('ns-code').fill('FW 02'); await page.getByTestId('ns-name').fill('F'); await page.getByTestId('ns-save').click();
  const errors = page.getByTestId('ns-errors'); await expect(errors).toBeFocused();
  for (const s of ['Project: Choose the project', 'Code: Enter a code', 'Name: Enter a name']) await expect(errors).toContainText(s);
  await expect(page.getByTestId('ns-code')).toHaveValue('FW 02');
  // a code the project already has: the server's 409 at the code, what was typed kept
  await page.getByTestId('ns-project').selectOption(String(w.projectA)); await page.getByTestId('ns-code').fill('FW-01'); await page.getByTestId('ns-name').fill('Fire water again');
  await page.getByTestId('ns-save').click(); await expect(errors).toContainText('already has a system FW-01');
  await expect(page.getByTestId('ns-code')).toHaveAttribute('aria-invalid', 'true'); await expect(page.getByTestId('ns-name')).toHaveValue('Fire water again');
  // a valid system opens on its own page
  await page.getByTestId('ns-code').fill('FW-02'); await page.getByTestId('ns-save').click();
  await expect(page.getByTestId('close-system')).toHaveAttribute('data-stage', 'CONSTRUCTION'); await expect(page.getByRole('heading', { level: 1 })).toContainText('FW-02 Fire water again');
  await expect.poll(() => draftOf(request, w, 'QCE', 'close.new_system')).toBeNull();
  await noOverflow(page); await context.close();
  for (const role of ['X-CLI', 'SYSADM']) await denied(browser, info, w, role, '/close/commissioning');
});

test('P703 commissioning system: a failure needs its note at the row, each test pack recorded with its own witness and date, a future date refused, read-only roles, a missing system and the way back (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'QCE', `/close/commissioning/system?id=${w.hv}`);
  await expect(page.getByTestId('close-system')).toBeVisible();
  // a failure without a note: said at the row's note and in the summary; then recorded with one
  await page.getByTestId(`sheet-fail-${w.openSheet}`).click();
  await expect(page.getByTestId('sys-sheet-errors')).toContainText('Say what failed'); await expect(page.getByTestId(`sheet-note-${w.openSheet}`)).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('sys-sheet-errors').getByRole('link').click(); await expect(page.getByTestId(`sheet-note-${w.openSheet}`)).toBeFocused();
  await page.getByTestId(`sheet-note-${w.openSheet}`).fill('Coil leak at header'); await page.getByTestId(`sheet-fail-${w.openSheet}`).click();
  await expect(page.locator(`[data-testid="sys-sheet"][data-class="B"]`)).toHaveAttribute('data-status', 'FAILED');
  // each pack keeps its own witness and date: typing on the function test leaves the loop check empty
  await page.getByTestId(`pack-witness-${w.packFunc}`).fill('R'); await expect(page.getByTestId(`pack-witness-${w.packLoop}`)).toHaveValue('');
  await page.getByTestId(`pack-pass-${w.packFunc}`).click();
  const errors = page.getByTestId('pack-errors'); await expect(errors).toContainText('Witnessed by: Enter who witnessed'); await expect(errors).toContainText('Tested on: Enter the date');
  // the server refuses a date after today (the browser's date field also stops at today); typed values are kept
  await page.getByTestId(`pack-witness-${w.packFunc}`).fill('R. Iyer'); await page.getByTestId(`pack-date-${w.packFunc}`).fill(DATES.passed);
  await page.getByTestId(`pack-pass-${w.packFunc}`).click(); await expect(page.locator('[data-testid="pack-row"]').nth(2)).toHaveAttribute('data-status', 'PASSED');
  // the way back is the register, with the system's project
  await openSecondaryActions(page);
  await page.getByTestId('sys-back').click(); await expect(page.getByTestId('close-commissioning')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('projectId')).toBe(String(w.projectA));
  // a system that does not exist; no system chosen
  await page.goto('/close/commissioning/system?id=999999'); await expect(page.getByTestId('tnc-missing')).toContainText('This system does not exist');
  await page.goto('/close/commissioning/system'); await expect(page.getByTestId('close-system')).toHaveAttribute('data-state', 'none');
  await noOverflow(page); await context.close();
  expect((await call(request, w, 'QCE', 'post', `/close/commissioning/test-packs/${w.packLoop}/record`, { result: 'PASSED', witnessedBy: 'R. Iyer', testedOn: '2999-01-01' })).status()).toBe(422);
  // the project manager and the auditor read: nothing to record, and the server agrees
  { const { page: p2, context: c2 } = await as(browser, info, w, 'AUD', `/close/commissioning/system?id=${w.hv}`);
    await expect(p2.getByTestId('sys-readonly')).toBeVisible(); await expect(p2.locator('[data-testid^="sheet-pass-"], [data-testid^="pack-pass-"], [data-testid="sys-tag-form"]')).toHaveCount(0);
    await c2.close(); }
  expect((await call(request, w, 'AUD', 'post', `/close/commissioning/sheets/${w.failedSheet}/record`, { result: 'PASSED' })).status()).toBe(403);
  await denied(browser, info, w, 'X-CLI', `/close/commissioning/system?id=${w.hv}`);
});

test('P704 test pack report: scope and date context, totals that add up to the rows, a project kept to itself, an inclusive day, a range that ends before it starts, an empty result (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const w = await worldOf(request, info, 'r');
  const { page, context } = await as(browser, info, w, 'PM', '/close/test-packs');
  await expect(page.getByTestId('pack-row')).toHaveCount(4);
  await expect(page.getByTestId('tp-scope')).toContainText('All 2 projects you can see · All results · All tests · Any test date'); await expect(page.getByTestId('tp-scope')).toContainText('(IST)');
  const n = async (id) => Number((await page.getByTestId(id).innerText()).match(/\d+/)[0]);
  const sum = async () => (await n('tp-k-passed')) + (await n('tp-k-failed')) + (await n('tp-k-planned')) + ((await page.getByTestId('tp-k-cancelled').count()) ? await n('tp-k-cancelled') : 0);
  expect(await sum()).toBe(await page.getByTestId('pack-row').count()); expect(await n('tp-k-total')).toBe(4);
  await expect(page.getByTestId('tp-summary')).toHaveText('4 test packs: 2 passed, 1 failed, 1 planned, 0 cancelled.');
  // a project: only its packs, nothing of the other project
  await page.getByTestId('tp-project').selectOption(String(w.projectA));
  await expect(page.getByTestId('pack-row')).toHaveCount(3); await expect(page.getByTestId('pack-table')).not.toContainText('PS-01'); expect(await sum()).toBe(3);
  await page.getByTestId('tp-clear').click(); await expect(page.getByTestId('pack-row')).toHaveCount(4);
  // the dates are inclusive: the first of December gives the two packs tested that day, the last of November the one
  await page.goto(`/close/test-packs?from=${DATES.failed}&to=${DATES.failed}`); await expect(page.getByTestId('pack-row')).toHaveCount(2);
  await page.goto(`/close/test-packs?to=${DATES.passed}`); await expect(page.getByTestId('pack-row')).toHaveCount(1);
  // a range that ends before it starts is said and not applied
  await page.goto('/close/test-packs?from=2026-12-02&to=2026-12-01'); await expect(page.getByTestId('tp-date-error')).toContainText('not applied'); await expect(page.getByTestId('pack-row')).toHaveCount(4);
  // nothing matches: said, with the way to clear the filters
  await page.goto(`/close/test-packs?projectId=${w.projectB}&status=FAILED`); await expect(page.getByTestId('empty-state')).toContainText('No test packs match');
  expect(await n('tp-k-total')).toBe(0); await page.getByTestId('tp-clear-empty').click(); await expect(page.getByTestId('pack-row')).toHaveCount(4);
  // a system code opens its system
  await page.getByTestId('pack-table').getByRole('link', { name: 'PS-01' }).click(); await expect(page.getByTestId('close-system')).toBeVisible();
  await noOverflow(page); await context.close();
  for (const role of ['X-CLI', 'SYSADM']) await denied(browser, info, w, role, '/close/test-packs');
  expect((await call(request, w, 'X-CLI', 'get', '/close/commissioning/test-packs')).status()).toBe(403);
});
