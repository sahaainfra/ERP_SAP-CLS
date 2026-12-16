import { auditEvidence } from './output.js';
import { mkdirSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { noOverflow, open, watch } from './hse-helpers.js';
import { ctrWorld } from './ctr-fixture.js';

// The approval bar every CTR document shares (DocBar): withdraw, cancel and amend ask for the reason in the page, not in a browser prompt;
// a reason under five characters is named on its field and kept; a refusal from the server keeps the question and its reason; "Not now"
// closes the question; a print that fails says so in the page.
// Checked on a contract (all three actions and print), an amendment (cancel) and a bank guarantee (no amend), at desktop, tablet and phone.
const shot = async (page, name, info) => { const dir = auditEvidence('ctr-docbar/result'); mkdirSync(dir, { recursive: true }); await page.waitForTimeout(300); await page.screenshot({ path: `${dir}/${info.project.name}-${name}.png`, fullPage: true }); };
const noDialogs = (page) => page.on('dialog', (d) => { throw new Error(`a browser dialog opened: ${d.message()}`); });

test('FR-06 DocBar withdraw, cancel and amend ask in the page and keep the reason; a failed print shows in the page', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const tag = `d${info.project.name[0]}${Date.now().toString(36).slice(-5)}`; const w = await ctrWorld(request, tag);
  const { page } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), `/ctr/contracts?id=${w.k2.id}`); const errors = watch(page); noDialogs(page);
  const k = page.getByTestId('ctr-contract-object'); await expect(k).toHaveAttribute('data-status', 'DRAFT');
  // send the draft, then withdraw it: the question opens with the focus in its field, a short reason is refused on the field and kept
  await page.getByTestId('ctr-submit').click(); await expect(k).toHaveAttribute('data-status', 'SUBMITTED');
  await page.getByTestId('ctr-withdraw').click(); const ask = page.getByTestId('ctr-withdraw-ask'); await expect(ask).toBeVisible();
  await expect(page.getByTestId('ctr-withdraw')).toHaveAttribute('aria-expanded', 'true'); await expect(ask.getByTestId('ctr-withdraw-ask-value')).toBeFocused();
  await ask.getByTestId('ctr-withdraw-ask-value').fill('oops'); await ask.getByTestId('ctr-withdraw-ask-ok').click();
  await expect(ask.locator('.field-error')).toHaveText('Say why (at least 5 characters).'); await expect(ask.getByTestId('ctr-withdraw-ask-value')).toHaveValue('oops'); await expect(ask.getByTestId('ctr-withdraw-ask-value')).toBeFocused(); await expect(k).toHaveAttribute('data-status', 'SUBMITTED');
  await noOverflow(page); await loadAxe(page); expect(await axeScan(ask)).toEqual([]); await shot(page, 'withdraw-short', info);
  await ask.getByTestId('ctr-withdraw-ask-value').fill('Wrong completion date entered'); await expect(ask.locator('.field-error')).toHaveCount(0); await ask.getByTestId('ctr-withdraw-ask-ok').click();
  await expect(k).toHaveAttribute('data-status', 'DRAFT'); await expect(page.getByTestId('ctr-note').last()).toHaveText('Withdrawn.'); await expect(page.getByTestId('ctr-withdraw-ask')).toHaveCount(0);
  // cancel: "Not now" closes the question without a call; a reason cancels the draft
  await page.getByTestId('ctr-cancel').click(); await page.getByTestId('ctr-cancel-ask').getByRole('button', { name: 'Not now' }).click(); await expect(page.getByTestId('ctr-cancel-ask')).toHaveCount(0); await expect(k).toHaveAttribute('data-status', 'DRAFT');
  await page.getByTestId('ctr-cancel').click(); await page.getByTestId('ctr-cancel-ask-value').fill('Duplicate of the bridge contract'); await page.getByTestId('ctr-cancel-ask-ok').click(); await expect(k).toHaveAttribute('data-status', 'CANCELLED');
  // amend the approved contract; a print that fails is said in the page
  await page.goto(`/ctr/contracts?id=${w.k1.id}`); await expect(k).toHaveAttribute('data-status', 'APPROVED');
  await page.route('**/api/v1/ctr/contracts/*/print', (r) => r.abort()); await page.getByTestId('ctr-print').click(); await expect(page.getByTestId('ctr-error').last()).toHaveText('The file could not be downloaded.'); await page.unroute('**/api/v1/ctr/contracts/*/print');
  await page.getByTestId('ctr-amend').click(); await page.getByTestId('ctr-amend-ask-value').fill('Service road added by the engineer'); await noOverflow(page); await shot(page, 'amend', info);
  // the fixture's contract already has a draft amendment, so the server refuses another: the refusal is shown and the question keeps the reason
  await page.getByTestId('ctr-amend-ask-ok').click(); await expect(page.getByTestId('ctr-error').last()).toContainText('An amendment of this contract is already being prepared.');
  await expect(page.getByTestId('ctr-amend-ask-value')).toHaveValue('Service road added by the engineer'); await expect(k).toHaveAttribute('data-status', 'APPROVED');
  // the same bar on another document: the draft amendment; an approved guarantee shows no Amend, which the server always refuses (it is changed by an extension, reduction or release)
  await page.goto(`/ctr/amendments?id=${w.am.id}`); await page.getByTestId('ctr-cancel').click(); await expect(page.getByTestId('ctr-cancel-ask-value')).toBeFocused(); await noOverflow(page); await shot(page, 'amendment-cancel', info);
  await page.getByTestId('ctr-cancel-ask').getByRole('button', { name: 'Not now' }).click(); await expect(page.getByTestId('ctr-cancel')).toHaveAttribute('aria-expanded', 'false'); await expect(page.getByTestId('ctr-cancel')).toBeFocused();
  await page.goto(`/ctr/bank-guarantees?id=${w.pbg.id}`); await expect(page.getByTestId('ctr-print')).toBeVisible(); await expect(page.getByTestId('ctr-amend')).toHaveCount(0);
  // a reader sees none of the three
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), `/ctr/contracts?id=${w.k1.id}`); await expect(pm.page.getByTestId('ctr-contract-object')).toBeVisible();
  for (const a of ['withdraw', 'cancel', 'amend']) await expect(pm.page.getByTestId(`ctr-${a}`)).toHaveCount(0);
  await pm.context.close(); expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-03 FR-06 obligation done and amendment value ask in the page; a short note or a value past the limit is named on its field', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const tag = `o${info.project.name[0]}${Date.now().toString(36).slice(-5)}`; const w = await ctrWorld(request, tag);
  const { page } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), `/ctr/contracts?id=${w.k1.id}`); const errors = watch(page); noDialogs(page);
  await page.getByTestId('ctr-tab-obligations-btn').click(); await expect(page.getByTestId('ctr-ob-done')).toHaveCount(3);
  // the contract's own obligations tab: a note under three characters is refused on its field; "Not now" returns the focus; a note marks it done
  await page.getByTestId('ctr-ob-done').first().click(); const ask = page.getByTestId('ctr-ob-done-ask'); await expect(ask.getByTestId('ctr-ob-done-ask-value')).toBeFocused();
  await ask.getByTestId('ctr-ob-done-ask-value').fill('ok'); await ask.getByTestId('ctr-ob-done-ask-ok').click(); await expect(ask.locator('.field-error')).toHaveText('Say what was done (at least 3 characters).'); await expect(page.getByTestId('ctr-ob-done')).toHaveCount(3);
  await noOverflow(page); await loadAxe(page); expect(await axeScan(ask)).toEqual([]); await shot(page, 'obligation-short', info);
  await ask.getByRole('button', { name: 'Not now' }).click(); await expect(ask).toHaveCount(0); await expect(page.getByTestId('ctr-ob-done').first()).toBeFocused();
  await page.getByTestId('ctr-ob-done').first().click(); await page.getByTestId('ctr-ob-done-ask-value').fill('Report sent to the engineer'); await page.getByTestId('ctr-ob-done-ask-ok').click();
  await expect(page.getByTestId('ctr-ob-done')).toHaveCount(2); await expect(page.getByTestId('ctr-ob-done-ask')).toHaveCount(0);
  // the draft amendment's value: the question starts from the current value; an empty value cannot be sent, one past the limit is refused; a number is saved
  await page.goto(`/ctr/amendments?id=${w.am.id}`); await page.getByTestId('ctr-am-edit-value').click(); const v = page.getByTestId('ctr-am-value-ask-value'); await expect(v).toHaveValue('50000000'); await expect(v).toBeFocused();
  await v.fill(''); await expect(page.getByTestId('ctr-am-value-ask-ok')).toBeDisabled(); await v.fill('1e14'); await page.getByTestId('ctr-am-value-ask-ok').click(); await expect(page.getByTestId('ctr-am-value-ask').locator('.field-error')).toHaveText('Give the change in value as a number (a decrease is negative).');
  await noOverflow(page); await shot(page, 'amendment-value', info);
  await v.fill('62500000'); await page.getByTestId('ctr-am-value-ask-ok').click(); await expect(page.getByTestId('ctr-am-value-ask')).toHaveCount(0); await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
  await page.getByTestId('ctr-am-edit-value').click(); await expect(page.getByTestId('ctr-am-value-ask-value')).toHaveValue('62500000');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-04 FR-03 milestone achieved and policy renewal ask in the page; short evidence or a short reason is named on its field', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const tag = `m${info.project.name[0]}${Date.now().toString(36).slice(-5)}`; const w = await ctrWorld(request, tag);
  const { page } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), `/ctr/contracts?id=${w.k1.id}`); const errors = watch(page); noDialogs(page);
  // the approved contract's two milestones: evidence under three characters is refused on its field and kept; "Not now" returns the focus; evidence marks it achieved
  await page.getByTestId('ctr-tab-milestones-btn').click(); await expect(page.getByTestId('ctr-ms-row')).toHaveCount(2); await expect(page.getByTestId('ctr-ms-achieve')).toHaveCount(2);
  await page.getByTestId('ctr-ms-achieve').first().click(); const ask = page.getByTestId('ctr-ms-achieve-ask'); await expect(ask.getByTestId('ctr-ms-achieve-ask-value')).toBeFocused();
  await ask.getByTestId('ctr-ms-achieve-ask-value').fill('ok'); await ask.getByTestId('ctr-ms-achieve-ask-ok').click();
  await expect(ask.locator('.field-error')).toHaveText('Say what shows it is achieved (at least 3 characters).'); await expect(ask.getByTestId('ctr-ms-achieve-ask-value')).toHaveValue('ok'); await expect(page.getByTestId('ctr-ms-achieve')).toHaveCount(2);
  await noOverflow(page); await loadAxe(page); expect(await axeScan(ask)).toEqual([]); await shot(page, 'milestone-short', info);
  await ask.getByRole('button', { name: 'Not now' }).click(); await expect(ask).toHaveCount(0); await expect(page.getByTestId('ctr-ms-achieve').first()).toBeFocused();
  await page.getByTestId('ctr-ms-achieve').first().click(); await page.getByTestId('ctr-ms-achieve-ask-value').fill('Engineer joint measurement JM/14/03 signed'); await page.getByTestId('ctr-ms-achieve-ask-ok').click();
  await expect(page.getByTestId('ctr-ms-achieve')).toHaveCount(1); await expect(page.getByTestId('ctr-ms-achieve-ask')).toHaveCount(0);
  // the approved CAR policy: a short reason is refused on its field; a reason opens the renewal as a new draft policy
  await page.goto(`/ctr/insurances?id=${w.car.id}`); await expect(page.getByTestId('ctr-ins-object')).toBeVisible();
  await page.getByTestId('ctr-ins-renew').click(); const r = page.getByTestId('ctr-ins-renew-ask'); await expect(r.getByTestId('ctr-ins-renew-ask-value')).toBeFocused();
  await r.getByTestId('ctr-ins-renew-ask-value').fill('due'); await r.getByTestId('ctr-ins-renew-ask-ok').click(); await expect(r.locator('.field-error')).toHaveText('Say why (at least 5 characters).');
  await noOverflow(page); await shot(page, 'renew-short', info);
  await r.getByTestId('ctr-ins-renew-ask-value').fill('Policy expires before completion'); await r.getByTestId('ctr-ins-renew-ask-ok').click();
  await expect(page).not.toHaveURL(new RegExp(`[?&]id=${w.car.id}(&|$)`)); await expect(page.getByTestId('ctr-ins-object')).toHaveAttribute('data-status', 'DRAFT');
  expect(errors, errors.join('\n')).toEqual([]);
});
