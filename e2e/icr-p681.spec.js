// Part 23.15 (briefs P681–P682): the inter-company reconciliation and the consolidated statements.
import { test, expect } from '@playwright/test';
import { H, api, iso, noOverflow, open } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { icrWorld, userOf } from './icr-fixture.js';

// P681–P682 at desktop, tablet and phone on the fixture of e2e/icr-fixture.js (a parent and its 100 % subsidiary; today a posted, a waiting and a draft
// charge and a one-sided line on the parent's receivable; last month only the parent's own books): the reconciliation's day is kept in the address and a
// later day is said at its field; the pair, the one-sided line and the waiting transaction are shown from both companies; the consolidation's month, period
// and statement are kept in the address and the statements are keyboard tabs; a later month is said at its field and a month outside the years says so;
// the accounts manager saves a draft run, the CFO finalises it after a question on the page, the question shows the server's refusal when the month still
// has unmatched balances and its conflict when the run was finalised elsewhere; the director and the auditor read and export, nothing more; the menu and the
// direct link refuse the finance executive.
const worlds = {};
const worldOf = (request, info) => { worlds[info.project.name] ??= icrWorld(request, `icr${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[info.project.name]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, userOf(w, role), path);
const status = (page, text) => page.getByRole('status').filter({ hasText: text });
const later = (days) => iso(days);
const nextMonth = () => { const d = new Date(`${iso(0).slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 7); };
const download = async (page, testid, ext) => { const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testid).click()]); expect(file.suggestedFilename()).toMatch(ext); };

test('P681 reconciliation: the day kept in the address and a later day said at its field; the pair, the one-sided line and the waiting charge from both sides; menu and direct link with the grant (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/ic-reconciliation');
  // today: the pair matches (the posted charge is in both books), the one-sided line and the waiting charge are listed
  await expect(status(page, `As of ${iso(0)}: 1 pair(s), 1 one-sided line(s), 1 transaction(s) waiting or disputed.`)).toBeVisible();
  await expect(page.getByTestId(`icr-pair-${w.sub}`)).toContainText('Matched');
  await expect(page.getByTestId(`icr-pair-${w.sub}`)).toContainText(/Ours ₹\s?1,25,000\.00/);
  await expect(page.getByTestId('icr-strays')).toContainText(/Dr ₹\s?10,000\.00/);
  await expect(page.getByTestId('icr-strays').getByRole('link')).toHaveAttribute('href', /\/finance\/journals\?id=\d+$/);
  await expect(page.getByTestId('icr-open')).toContainText(w.waiting.docNo);
  await expect(page.getByTestId('icr-open')).not.toContainText(w.draft.docNo);
  await expect(page).toHaveURL(/\/finance\/ic-reconciliation$/);
  // a later day is said at its field, the day typed kept and the figures of today stay
  await page.getByTestId('icr-asof').fill(later(3));
  await expect(page.getByTestId('icr-asof')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Enter a calendar date up to today.')).toBeVisible();
  await expect(page.getByTestId('icr-asof')).toHaveValue(later(3));
  await expect(page.getByTestId(`icr-pair-${w.sub}`)).toBeVisible();
  await expect(page).not.toHaveURL(/asOf=/);
  // the last day of last month: nothing had happened between the two yet; the day is kept in the address and a reload keeps it
  const before = `${w.last}-28`;
  await page.getByTestId('icr-asof').fill(before);
  await expect(page).toHaveURL(new RegExp(`asOf=${before}$`));
  await expect(status(page, `As of ${before}: 1 pair(s), 0 one-sided line(s), 0 transaction(s) waiting or disputed.`)).toBeVisible();
  await expect(page.getByTestId(`icr-pair-${w.sub}`)).toContainText(/Ours ₹\s?0\.00/);
  await page.reload();
  await expect(page.getByTestId('icr-asof')).toHaveValue(before);
  await expect(page.getByTestId('icr-strays')).toContainText('None.');
  // the waiting charge opens the transaction
  await page.goto('/finance/ic-reconciliation');
  await page.getByTestId('icr-open').getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`/finance/inter-company\\?id=${w.waiting.id}$`));
  await noOverflow(page);
  await context.close();
  // the subsidiary sees the same pair from its side
  const sub = await open(browser, info, w.sub, 'ACCMGR', w.sacc, '/finance/ic-reconciliation');
  await expect(sub.page.getByTestId(`icr-pair-${w.c}`)).toContainText(/Theirs ₹\s?1,25,000\.00/);
  await expect(sub.page.getByTestId('icr-strays')).toContainText('None.');
  await sub.context.close();
  // the director reads it from the menu; the finance executive has neither the menu entry nor the direct link
  const dir = await as(browser, info, w, 'DIR', '/finance');
  await (await menu(dir.page)).locator('a[href="/finance/ic-reconciliation"]').click();
  await expect(dir.page.getByTestId(`icr-pair-${w.sub}`)).toBeVisible();
  await dir.context.close();
  const fin = await as(browser, info, w, 'FINEX', '/finance');
  await expect((await menu(fin.page)).locator('a[href="/finance/ic-reconciliation"]')).toHaveCount(0);
  await fin.page.goto('/finance/ic-reconciliation');
  await expect(fin.page.getByTestId('no-permission')).toBeVisible();
  await expect(fin.page.getByTestId('icr-pairs')).toHaveCount(0);
  await fin.context.close();
});

test('P682 consolidation: month, period and statement kept in the address; keyboard tabs; a later month and a month outside the years; a draft run, finalising asked with the refusal and the conflict shown; read-only roles (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/consolidation');
  // last month by default: the parent's books, nothing to eliminate, everything matches
  await expect(status(page, `2026-04-01 – `)).toBeVisible();
  await expect(page.getByTestId('con-unmatched')).toContainText('None');
  await expect(page.getByTestId('con-check')).toHaveText('The eliminations net to zero and the consolidated balance sheet balances.');
  await expect(page).toHaveURL(/\/finance\/consolidation$/);
  // the statements are tabs: the arrow key moves to the next and the address keeps it; the period too; a reload keeps all three
  await page.getByTestId('con-tab-BS').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('con-tab-PL')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('con-tab-PL')).toBeFocused();
  await expect(page.getByTestId('con-PL')).toBeVisible();
  await page.getByTestId('con-basis').selectOption('MONTH');
  await expect(page).toHaveURL(/tab=PL/); await expect(page).toHaveURL(/basis=MONTH/);
  await expect(status(page, `${w.last}-01 – `)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('con-PL')).toBeVisible();
  await expect(page.getByTestId('con-basis')).toHaveValue('MONTH');
  // a month that has not started is said at its field and nothing is run for it
  await page.getByTestId('con-period').fill(nextMonth());
  await expect(page.getByTestId('con-period')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Enter a month that has started, as month and year.')).toBeVisible();
  await expect(page.getByTestId('con-run')).toBeDisabled();
  // a month no financial year of the parent covers says so
  await page.getByTestId('con-period').fill('2019-06');
  await expect(page.getByTestId('con-no-year')).toContainText('No financial year of the parent covers 2019-06');
  await expect(page.getByTestId('con-run')).toHaveCount(0);
  // the accounts manager saves a draft of last month (year to date); it may not finalise
  await page.goto('/finance/consolidation');
  await page.getByTestId('con-run').click();
  await expect(page.getByTestId('con-note')).toHaveText(`Run CON/${w.last}/YTD/1 saved as a draft.`);
  await expect(page.getByTestId('con-runs')).toContainText(`CON/${w.last}/YTD/1 · Draft`);
  await expect(page.locator('[data-testid^="con-finalise-"]')).toHaveCount(0);
  await noOverflow(page);
  await context.close();
  const runs = await api(request, w.c, 'CFO', userOf(w, 'CFO'), 'get', '/fin/consolidations');
  const lastRun = runs.find((r) => r.docNo === `CON/${w.last}/YTD/1`);
  // the director and the auditor read and export; they are offered neither the run nor finalising, and the server agrees
  for (const role of ['DIR', 'AUD']) {
    const r = await as(browser, info, w, role, '/finance/consolidation');
    await expect(r.page.getByTestId('con-assets')).toBeVisible();
    await expect(r.page.getByTestId('con-run')).toHaveCount(0);
    await expect(r.page.locator('[data-testid^="con-finalise-"]')).toHaveCount(0);
    if (role === 'DIR') await download(r.page, 'con-export', /^consolidated-\d{4}-\d{2}-ytd\.csv$/);
    await r.context.close();
  }
  const refused = await request.post('/api/v1/fin/consolidations', { headers: H('DIR', w.c, userOf(w, 'DIR')), data: { period: w.last, basis: 'YTD' } });
  expect(refused.status()).toBe(403);
  // the CFO: this month still has the waiting charge and the one-sided line, so finalising its run is refused in the question, which keeps the run a draft
  const cfo = await as(browser, info, w, 'CFO', `/finance/consolidation?period=${iso(0).slice(0, 7)}`);
  await expect(cfo.page.getByTestId('con-check')).toContainText('cannot be finalised until everything matches');
  await cfo.page.getByTestId('con-run').click();
  await expect(cfo.page.getByTestId('con-note')).toContainText(`Run CON/${iso(0).slice(0, 7)}/YTD/1 saved as a draft.`);
  const now = (await api(request, w.c, 'CFO', userOf(w, 'CFO'), 'get', '/fin/consolidations')).find((r) => r.docNo === `CON/${iso(0).slice(0, 7)}/YTD/1`);
  await cfo.page.getByTestId(`con-finalise-${now.id}`).click();
  await expect(cfo.page.getByTestId('con-ask').getByRole('heading')).toBeFocused();
  await cfo.page.getByTestId('con-ask-ok').click();
  await expect(cfo.page.getByTestId('con-ask-errors')).toContainText('cannot be finalised: unmatched inter-company balances');
  await expect(cfo.page.getByTestId(`con-run-${now.id}`)).toContainText('Draft');
  await cfo.page.getByTestId('con-ask-cancel').click();
  await expect(cfo.page.getByTestId('con-ask')).toHaveCount(0);
  await expect(cfo.page.getByTestId(`con-finalise-${now.id}`)).toBeFocused();
  // last month's draft finalises
  await cfo.page.getByTestId(`con-finalise-${lastRun.id}`).click();
  await cfo.page.getByTestId('con-ask-ok').click();
  await expect(cfo.page.getByTestId('con-note')).toHaveText(`CON/${w.last}/YTD/1 finalised.`);
  await expect(cfo.page.getByTestId(`con-run-${lastRun.id}`)).toContainText('Final');
  await expect(cfo.page.getByTestId(`con-finalise-${lastRun.id}`)).toHaveCount(0);
  // a second draft of last month, finalised elsewhere while the question is open: the conflict is said in the question and the list catches up
  const second = await api(request, w.c, 'ACCMGR', userOf(w, 'ACCMGR'), 'post', '/fin/consolidations', { period: w.last, basis: 'YTD' });
  await cfo.page.reload();
  await cfo.page.getByTestId(`con-finalise-${second.id}`).click();
  await api(request, w.c, 'CFO', userOf(w, 'CFO'), 'post', `/fin/consolidations/${second.id}/finalise`, {});
  await cfo.page.getByTestId('con-ask-ok').click();
  await expect(cfo.page.getByTestId('con-ask-errors')).toContainText('Only a draft run is finalised.');
  await expect(cfo.page.getByTestId(`con-run-${second.id}`)).toContainText('Final');
  await expect(cfo.page.getByTestId(`con-run-${lastRun.id}`)).toContainText('Superseded');
  await cfo.page.getByTestId('con-ask-cancel').click();
  // the eliminations tab
  await cfo.page.getByTestId('con-tab-EL').click();
  await expect(cfo.page).toHaveURL(/tab=EL/);
  await expect(cfo.page.getByTestId('con-EL')).toBeVisible();
  await cfo.context.close();
  // the finance executive: neither the menu entry nor the direct link
  const fin = await as(browser, info, w, 'FINEX', '/finance');
  await expect((await menu(fin.page)).locator('a[href="/finance/consolidation"]')).toHaveCount(0);
  await fin.page.goto('/finance/consolidation');
  await expect(fin.page.getByTestId('no-permission')).toBeVisible();
  await fin.context.close();
});
