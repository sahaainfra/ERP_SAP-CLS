// Parts 24.05, 24.02 and 25.01 (briefs P696–P700): post payroll and create payment, full-and-final settlement, my payslips, tax declarations and the
// portal users.
import { test, expect } from '@playwright/test';
import { expectDeniedRoute, H, iso, noOverflow, open } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { settleWorld } from './settle-fixture.js';

// P696–P700 at desktop, tablet and phone on the fixture of e2e/settle-fixture.js (approved runs of March, September and October; September posted and
// its transfer released, waiting for the bank; a drafted settlement and a leaver ready for one; declarations sent and verified; a supplier's portal
// accounts, one invited and one active): each form checks what the server checks before sending, in a summary that takes the focus, puts the server's
// answers (a value date before today, an RTGS below its floor, a stale version, a verified declaration, a revoked account) in the summary or at their
// field and keeps what was typed; the step, the tab, the year and the list's search are kept in the address and Back restores the list; a run, a
// transfer, a settlement or an account that does not exist says so; holding, cancelling, returning and revoking are asked on the page; roles that only
// read are offered nothing to change and the server agrees; the menu and the direct link refuse the roles without the grant (M-01: nothing scrolls
// sideways).
const worlds = {};
const worldOf = (request, info) => { worlds[info.project.name] ??= settleWorld(request, `sp${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[info.project.name]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, w.u(role), path);
const call = (request, w, role, method, path, data) => request[method](`/api/v1${path}`, { headers: H(role, w.c, w.u(role)), data });
const refused = async (request, w, role, method, path, data) => expect((await call(request, w, role, method, path, data)).status()).toBe(403);
const denied = (browser, info, w, role, path) => expectDeniedRoute(browser, info, w.c, role, w.u(role), path);
const param = (page, k) => new URL(page.url()).searchParams.get(k);

test('P696 posting and payment: posted from the page; the transfer form checked and refused below the RTGS floor; a hold asked on the page; the bank answer checked line by line; read-only roles; missing records (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'PAY', '/payroll/posting');
  await expect(page.getByTestId(`pp-runrow-${w.oct}`)).toBeVisible(); await expect(page.getByTestId('pp-scope')).toContainText('3 approved run');
  await expect((await menu(page)).locator('a[href="/payroll/posting"]')).toHaveCount(1);
  if (await page.locator('.sh-drawer[open]').isVisible()) await page.keyboard.press('Escape');
  // keyboard: the tabs move with the arrow keys and the tab is kept in the address
  await page.getByTestId('pp-tab-staff').focus(); await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('pp-tab-wage')).toHaveAttribute('aria-selected', 'true'); await expect(page.getByTestId('pp-tab-wage')).toBeFocused();
  await expect.poll(() => param(page, 'tab')).toBe('wage'); await page.reload(); await expect(page.getByTestId('pp-tab-wage')).toHaveAttribute('aria-selected', 'true');
  // October: not posted; post it, and the next step opens with the step in the address
  await page.goto(`/payroll/posting?run=${w.oct}`); await expect(page.getByTestId('pp-step-post')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('pp-balanced')).toHaveText('Yes');
  await page.getByTestId('pp-post-btn').click(); await expect(page.getByTestId('pp-next-pay')).toBeVisible();
  await page.getByTestId('pp-next-pay').click(); await expect.poll(() => param(page, 'step')).toBe('pay');
  await expect(page.getByTestId('pp-topay')).toHaveText('2');
  // a hold is asked on the page: no reason is said at its field; Not now leaves the salary
  await page.getByTestId(`pp-hold-${w.ravi}`).click(); await expect(page.getByTestId('pp-hold-ask')).toBeVisible();
  await page.getByTestId('pp-hold-ask-ok').click(); await expect(page.getByTestId('pp-hold-ask-errors')).toBeFocused();
  await page.getByTestId('pp-hold-ask-cancel').click(); await expect(page.getByTestId('pp-hold-ask')).toHaveCount(0);
  // the transfer: a value date before today is said at its field; the bank stays chosen
  await page.getByTestId('pp-paydate').fill(iso(-1)); await page.getByTestId('pp-prepare').click();
  await expect(page.getByTestId('pp-new-errors')).toBeFocused(); await expect(page.getByTestId('pp-paydate')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('pp-bank')).toHaveValue(String(w.bank));
  // RTGS below ₹2 lakh a salary: the server's answer at the mode, the date kept
  await page.getByTestId('pp-paydate').fill(iso(0)); await page.getByTestId('pp-mode').selectOption('RTGS'); await page.getByTestId('pp-prepare').click();
  await expect(page.getByTestId('pp-mode')).toHaveAttribute('aria-invalid', 'true'); await expect(page.getByTestId('pp-paydate')).toHaveValue(iso(0));
  await page.getByTestId('pp-mode').selectOption('NEFT'); await page.getByTestId('pp-prepare').click();
  await expect(page.getByTestId('pp-note')).toContainText('prepared');
  const tr = (await (await call(request, w, 'PAY', 'get', `/pay/posting/runs/${w.oct}`)).json()).data.transfers[0];
  await expect(page.getByTestId(`pp-transfer-${tr.id}`)).toHaveAttribute('data-status', 'DRAFT');
  // who prepared it does not release it; cancelling is asked on the page
  await expect(page.getByTestId(`pp-release-${tr.id}`)).toHaveCount(0);
  await page.getByTestId(`pp-cancel-${tr.id}`).click(); await expect(page.getByTestId(`pp-cancel-ask-${tr.id}`)).toBeVisible();
  await page.getByTestId(`pp-cancel-ask-${tr.id}-cancel`).click(); await expect(page.getByTestId(`pp-transfer-${tr.id}`)).toHaveAttribute('data-status', 'DRAFT');
  // the payslips step of September: generating says how many
  await page.goto(`/payroll/posting?run=${w.sept}&step=payslips`); await expect(page.getByTestId('pp-step-payslips')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('pp-generate').click(); await expect(page.getByTestId('pp-note')).toContainText(/generated|background/);
  // a run or a transfer that does not exist says so, with the way back
  await page.goto('/payroll/posting?run=999999'); await expect(page.getByTestId('pay-missing')).toBeVisible();
  await page.goto('/payroll/posting?transfer=999999'); await expect(page.getByTestId('pay-missing')).toBeVisible();
  await noOverflow(page); await context.close();

  // the accounts manager records the bank's answer of September: nothing entered, a short UTR, a date before the value date, then paid
  const acc = await as(browser, info, w, 'ACCMGR', `/payroll/posting?transfer=${w.transfer}`);
  await expect(acc.page.getByTestId('pp-step-pay')).toHaveAttribute('aria-selected', 'true');
  await acc.page.getByTestId(`pp-open-${w.transfer}`).click(); await expect(acc.page.getByTestId(`pp-lines-${w.transfer}`)).toBeVisible();
  const lines = (await (await call(request, w, 'ACCMGR', 'get', `/pay/transfers/${w.transfer}`)).json()).data.items; const ravi = lines.find((l) => l.employee.includes('Ravi'));
  await acc.page.getByTestId(`pp-confirm-${w.transfer}`).click(); await expect(acc.page.getByTestId(`pp-confirm-errors-${w.transfer}`)).toBeFocused();
  await acc.page.getByTestId(`pp-utr-${ravi.id}`).fill('ABC123'); await acc.page.getByTestId(`pp-paidon-${ravi.id}`).fill(iso(-1)); await acc.page.getByTestId(`pp-confirm-${w.transfer}`).click();
  await expect(acc.page.getByTestId(`pp-utr-${ravi.id}`)).toHaveAttribute('aria-invalid', 'true'); await expect(acc.page.getByTestId(`pp-paidon-${ravi.id}`)).toHaveAttribute('aria-invalid', 'true');
  await acc.page.getByTestId(`pp-utr-${ravi.id}`).fill('hdfcn5202612140001'); await expect(acc.page.getByTestId(`pp-utr-${ravi.id}`)).toHaveValue('HDFCN5202612140001');
  await acc.page.getByTestId(`pp-paidon-${ravi.id}`).fill(iso(0)); await acc.page.getByTestId(`pp-confirm-${w.transfer}`).click();
  await expect(acc.page.getByTestId('pp-note')).toContainText('recorded'); await expect(acc.page.getByTestId(`pp-line-${ravi.id}`)).toContainText('HDFCN5202612140001');
  await noOverflow(acc.page); await acc.context.close();

  // the auditor reads the run: nothing to change, and the server agrees
  const aud = await as(browser, info, w, 'AUD', `/payroll/posting?run=${w.oct}`);
  await expect(aud.page.getByTestId('pp-readonly')).toBeVisible(); await expect(aud.page.getByTestId('pp-post-btn')).toHaveCount(0);
  await aud.context.close();
  await refused(request, w, 'AUD', 'post', `/pay/posting/runs/${w.march}/post`, {});
  await refused(request, w, 'HRMGR', 'post', `/pay/transfers/${tr.id}/release`, {});
  await denied(browser, info, w, 'EMP', '/payroll/posting'); await denied(browser, info, w, 'X-SUP', '/payroll/posting');
});

test('P697 full and final: adjustments checked, kept after a stale version and saved after Reload; the tab in the address; prepare and export only with their grants; read-only roles; a missing settlement (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'PAY', '/payroll/fnf');
  await expect(page.getByTestId(`ff-row-${w.fnf}`)).toBeVisible(); await expect(page.getByTestId(`ff-start-${w.sepArjun}`)).toBeVisible(); await expect(page.getByTestId('ff-export')).toBeVisible();
  await page.getByTestId(`ff-row-${w.fnf}`).click(); await expect(page.getByTestId('ff-object')).toHaveAttribute('data-status', 'DRAFT');
  // keyboard tabs, kept in the address and after a reload
  await page.getByTestId('ff-tab-details').focus(); await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('ff-tab-adjust')).toBeFocused(); await expect.poll(() => param(page, 'tab')).toBe('adjust');
  await page.reload(); await expect(page.getByTestId('ff-tab-adjust')).toHaveAttribute('aria-selected', 'true');
  // an empty adjustment: the summary takes the focus and names each field
  await page.getByTestId('ff-add').click(); await page.getByTestId('ff-save').click();
  await expect(page.getByTestId('ff-adjust-errors')).toBeFocused();
  for (const f of ['label', 'amount', 'reason']) await expect(page.getByTestId(`ff-${f}-0`)).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('ff-label-0').fill('Site allowance'); await page.getByTestId('ff-amount-0').fill('-5'); await page.getByTestId('ff-reason-0').fill('Agreed at the exit interview');
  await page.getByTestId('ff-save').click(); await expect(page.getByTestId('ff-amount-0')).toHaveAttribute('aria-invalid', 'true'); await expect(page.getByTestId('ff-label-0')).toHaveValue('Site allowance');
  // changed by someone else meanwhile: the conflict with Reload, the rows kept; after Reload the save goes through
  const before = (await (await call(request, w, 'PAY', 'get', `/pay/fnf/${w.fnf}`)).json()).data;
  expect((await call(request, w, 'PAY', 'patch', `/pay/fnf/${w.fnf}`, { version: before.version, remarks: 'Checked by the second payroll officer' })).status()).toBe(200);
  await page.getByTestId('ff-amount-0').fill('1500.50'); await page.getByTestId('ff-save').click();
  await expect(page.getByTestId('ff-reload')).toBeVisible(); await expect(page.getByTestId('ff-amount-0')).toHaveValue('1500.50');
  await page.getByTestId('ff-reload').click(); await page.getByTestId('ff-save').click();
  await expect(page.getByTestId('ff-note')).toBeVisible(); await expect(page.getByTestId('ff-label-0')).toHaveValue('Site allowance'); await expect(page.getByTestId('ff-save')).toBeDisabled();
  // a settlement that does not exist says so
  await page.goto('/payroll/fnf?id=999999'); await expect(page.getByTestId('pay-missing')).toBeVisible();
  await noOverflow(page); await context.close();
  // the auditor: no prepare, no export, the adjustments read-only; the CFO reads the adjustments
  // The list is lazy-loaded after the auditor's menu resolves.
  const aud = await open(browser, info, w.c, 'AUD', w.u('AUD'), '/payroll/fnf', { probe: true });
  await aud.settle();
  await expect(aud.page.getByTestId(`ff-row-${w.fnf}`)).toBeVisible(); await expect(aud.page.getByTestId(`ff-start-${w.sepArjun}`)).toHaveCount(0); await expect(aud.page.getByTestId('ff-export')).toHaveCount(0);
  await expect(aud.page.getByTestId('ff-who-prepares')).toBeVisible();
  await aud.page.goto(`/payroll/fnf?id=${w.fnf}&tab=adjust`); await expect(aud.page.getByTestId('ff-adjust-readonly')).toBeVisible(); await expect(aud.page.getByTestId('ff-save')).toHaveCount(0);
  await expect(aud.page.getByTestId('ff-readonly')).toBeVisible();
  await aud.context.close();
  await refused(request, w, 'AUD', 'post', '/pay/fnf', { separationId: w.sepArjun });
  await refused(request, w, 'AUD', 'get', '/pay/fnf/export');
  await denied(browser, info, w, 'EMP', '/payroll/fnf'); await denied(browser, info, w, 'ACCMGR', '/payroll/fnf');
});

test('P698 my payslips: the year kept in the address with its totals; the download; an account without an employee told so; no grant (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'EMP', '/payroll/my-payslips');
  await expect(page.getByTestId('my-slip-2026-09')).toBeVisible(); await expect(page.getByTestId('my-slip-2026-03')).toBeVisible();
  await expect(page.getByTestId('my-count')).toHaveText('2'); await expect(page.getByTestId('my-scope')).toContainText('2 payslip');
  await page.getByTestId('my-fy').selectOption('2026-27'); await expect.poll(() => param(page, 'fy')).toBe('2026-27');
  await expect(page.getByTestId('my-slip-2026-03')).toHaveCount(0); await expect(page.getByTestId('my-count')).toHaveText('1'); await expect(page.getByTestId('my-total')).toContainText('47,000');
  await page.reload(); await expect(page.getByTestId('my-fy')).toHaveValue('2026-27');
  const dl = page.waitForEvent('download'); await page.getByTestId('my-download-2026-09').click(); expect((await dl).suggestedFilename()).toBe('payslip-2026-09.pdf');
  await expect(page.getByTestId('my-file-error')).toHaveCount(0);
  await noOverflow(page); await context.close();
  // an internal user whose account is not linked to an employee: told so, not a fault to retry
  const cfo = await as(browser, info, w, 'PROCMGR', '/payroll/my-payslips');
  await expect(cfo.page.getByTestId('pay-unavailable')).toContainText('not linked'); await expect(cfo.page.getByTestId('error-state')).toHaveCount(0);
  await cfo.context.close();
  // the site engineer (Arjun) has none yet
  const se = await as(browser, info, w, 'SE', '/payroll/my-payslips'); await expect(se.page.getByTestId('my-slips')).toContainText('No payslip yet'); await se.context.close();
  await refused(request, w, 'X-SUP', 'get', '/pay/payslips/mine');
  await denied(browser, info, w, 'X-SUP', '/payroll/my-payslips');
});

test('P699 tax declarations: the year checked and kept; amounts checked; sent; a verified declaration refused and what was typed kept; verify and return only for payroll (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info); const fy = '2026-27';
  const { page, context } = await as(browser, info, w, 'EMP', '/payroll/declarations');
  // the untouched draft: no declaration yet, the new regime
  await expect(page.getByTestId('dc-scope')).toContainText(fy); await expect(page.getByTestId('dc-status')).toHaveCount(0); await expect(page.getByTestId('dc-new-note')).toBeVisible();
  // a wrong year is said at its field; the last good one stays in use
  await page.getByTestId('dc-fy').fill('20'); await expect(page.getByTestId('dc-fy')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('dc-scope')).toContainText(fy); await expect(page.getByTestId('dc-mine')).toBeVisible();
  // the verified year: said so, nothing to send
  await page.getByTestId('dc-fy').fill('2025-26'); await expect(page.getByTestId('dc-locked')).toBeVisible(); await expect(page.getByTestId('dc-submit')).toHaveCount(0);
  await expect.poll(() => param(page, 'fy')).toBe('2025-26'); await expect(page.getByTestId('dc-mine')).toContainText('80C');
  await page.getByTestId('dc-fy').fill(fy);
  // the old regime by the keyboard; an amount that is not one, then sent
  await page.getByTestId('dc-regime-NEW').focus(); await page.keyboard.press('ArrowRight'); await expect(page.getByTestId('dc-regime-OLD')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('dc-sec80C').fill('abc'); await page.getByTestId('dc-sec80D').fill('25000.555'); await page.getByTestId('dc-save').click();
  await expect(page.getByTestId('dc-errors')).toBeFocused(); await expect(page.getByTestId('dc-sec80C')).toHaveAttribute('aria-invalid', 'true'); await expect(page.getByTestId('dc-sec80D')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('dc-sec80C').fill('150000'); await page.getByTestId('dc-sec80D').fill('25000'); await page.getByTestId('dc-submit').click();
  await expect(page.getByTestId('dc-note')).toContainText('Sent'); await expect(page.getByTestId('dc-status')).toContainText('With payroll');
  // payroll verifies it meanwhile: the next change is refused and what was typed stays
  const mine = (await (await call(request, w, 'PAY', 'get', `/pay/declarations?fy=${fy}`)).json()).data.find((x) => x.employeeId === w.ravi);
  expect((await call(request, w, 'PAY', 'post', `/pay/declarations/${mine.id}/verify`, { action: 'verify' })).status()).toBe(200);
  await page.getByTestId('dc-sec80D').fill('30000'); await page.getByTestId('dc-save').click();
  await expect(page.getByTestId('dc-errors')).toContainText('verified'); await expect(page.getByTestId('dc-sec80D')).toHaveValue('30000');
  await noOverflow(page); await context.close();
  // payroll returns Sita's on the page: the note is needed
  const pay = await as(browser, info, w, 'PAY', '/payroll/declarations');
  await expect(pay.page.getByTestId(`dc-row-${w.declSita}`)).toHaveAttribute('data-status', 'SUBMITTED'); await expect(pay.page.getByTestId(`dc-row-${w.declSita}`)).toContainText('80C');
  await pay.page.getByTestId(`dc-return-${w.declSita}`).click(); await pay.page.getByTestId('dc-return-ask-ok').click(); await expect(pay.page.getByTestId('dc-return-ask-errors')).toBeFocused();
  await pay.page.getByTestId('dc-return-ask-reason').fill('Attach the 80C proof of the PPF deposit'); await pay.page.getByTestId('dc-return-ask-ok').click();
  await expect(pay.page.getByTestId(`dc-row-${w.declSita}`)).toHaveAttribute('data-status', 'RETURNED');
  await pay.context.close();
  // HR sees the list and who verifies, without the buttons; the server agrees; HR's own account is not an employee
  const hr = await as(browser, info, w, 'HRMGR', '/payroll/declarations');
  await expect(hr.page.getByTestId('dc-who-verifies')).toBeVisible(); await expect(hr.page.getByTestId('dc-all').getByRole('button', { name: 'Verify' })).toHaveCount(0);
  await expect(hr.page.getByTestId('dc-unlinked')).toBeVisible();
  await hr.context.close();
  await refused(request, w, 'HRMGR', 'post', `/pay/declarations/${w.declSita}/verify`, { action: 'verify' });
  await denied(browser, info, w, 'SE', '/payroll/declarations'); await denied(browser, info, w, 'X-SUP', '/payroll/declarations');
});

test('P700 portal users: the search in the address; Manage opens the account and Back returns to the list as it was; the notice and the share checked; revoking asked, refused on a stale account and reloaded; no grant (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info); const [invited, active] = w.accounts;
  const { page, context } = await as(browser, info, w, 'SYSADM', `/admin/portal-users?q=${encodeURIComponent(active)}`);
  await expect(page.getByTestId('pu-page')).toContainText(active); await expect(page.getByTestId('pu-page')).not.toContainText(invited);
  await expect((await menu(page)).locator('a[href="/admin/portal-users"]')).toHaveCount(1);
  if (await page.locator('.sh-drawer[open]').isVisible()) await page.keyboard.press('Escape');
  const manage = async (account) => {
    await page.locator(`[aria-label="Actions for ${account}"]`).filter({ visible: true }).first().click();
    await page.getByRole('menuitem', { name: 'Manage account' }).or(page.getByRole('button', { name: 'Manage account' })).filter({ visible: true }).first().click();
  };
  await manage(active); await expect(page.getByTestId('pu-account')).toHaveAttribute('data-status', 'ACTIVE');
  expect(param(page, 'account')).toBe(active); expect(param(page, 'q')).toBe(active);
  // the notice: nothing typed, a subject too short, then sent
  await page.getByTestId('pu-actions').locator('summary').click();
  await page.getByTestId('pu-notice-btn').click(); await expect(page.getByTestId('pu-notice-errors')).toBeFocused();
  await expect(page.getByTestId('pu-subject')).toHaveAttribute('aria-invalid', 'true'); await expect(page.getByTestId('pu-body')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('pu-subject').fill('Hi'); await page.getByTestId('pu-body').fill('The December purchase order is issued.'); await page.getByTestId('pu-notice-btn').click();
  await expect(page.getByTestId('pu-subject')).toHaveAttribute('aria-invalid', 'true'); await expect(page.getByTestId('pu-body')).toHaveValue('The December purchase order is issued.');
  await page.getByTestId('pu-subject').fill('Purchase order issued');
  const [notice] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'POST' && /^\/api\/v1\/portal\/admin\/accounts\/\d+\/notices$/.test(new URL(r.url()).pathname)),
    page.getByTestId('pu-notice-btn').click(),
  ]);
  expect(notice.status()).toBe(201);
  await notice.finished();
  await expect(page.getByTestId('pu-notice-note')).toBeVisible(); await expect(page.getByTestId('pu-subject')).toHaveValue('');
  // the share: not a number; then a revision that does not exist, refused by the server with the value kept
  await page.getByTestId('pu-version').fill('x'); await page.getByTestId('pu-share-btn').click(); await expect(page.getByTestId('pu-version')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('pu-version').fill('999999'); await page.getByTestId('pu-share-btn').click();
  await expect(page.getByTestId('pu-share-errors')).toBeVisible(); await expect(page.getByTestId('pu-version')).toHaveValue('999999');
  // Back closes the account; the list keeps its search
  await page.goBack(); await expect(page.getByTestId('pu-account')).toHaveCount(0); expect(param(page, 'q')).toBe(active);
  await expect(page.getByTestId('pu-page')).toContainText(active); await expect(page.getByTestId('pu-page')).not.toContainText(invited);
  // the invited account, revoked by someone else meanwhile: the conflict with Reload, then nothing left to revoke
  await page.goto(`/admin/portal-users?q=${encodeURIComponent(invited)}`); await manage(invited); await expect(page.getByTestId('pu-account')).toHaveAttribute('data-status', 'INVITED');
  const acc = (await (await call(request, w, 'SYSADM', 'get', `/portal/admin/accounts?q=${encodeURIComponent(invited)}`)).json()).data.find((a) => a.account === invited);
  await page.getByTestId('pu-revoke').click(); await expect(page.getByTestId('pu-revoke-ask')).toBeVisible();
  await page.getByTestId('pu-revoke-ask-cancel').click(); await expect(page.getByTestId('pu-revoke-ask')).toHaveCount(0);
  expect((await call(request, w, 'SYSADM', 'post', `/portal/admin/accounts/${acc.id}/revoke`, { version: acc.version })).status()).toBe(200);
  await page.getByTestId('pu-revoke').click(); await page.getByTestId('pu-revoke-ask-ok').click();
  await expect(page.getByTestId('pu-error')).toContainText('Reload'); await page.getByTestId('pu-reload').click();
  await expect(page.getByTestId('pu-account')).toHaveAttribute('data-status', 'REVOKED'); await expect(page.getByTestId('pu-revoke')).toHaveCount(0);
  // an account that is not in the list says so
  await page.goto('/admin/portal-users?account=PTL-NONE'); await expect(page.getByTestId('pu-missing')).toBeVisible();
  await noOverflow(page); await context.close();
  // the buyer may invite but not see the accounts; the supplier has no grant
  await refused(request, w, 'PROCMGR', 'get', '/portal/admin/accounts');
  await denied(browser, info, w, 'PROCMGR', '/admin/portal-users'); await denied(browser, info, w, 'X-SUP', '/admin/portal-users');
});
