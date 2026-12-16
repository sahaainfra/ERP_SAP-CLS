// Parts 30.07–30.09 (briefs P753–P755): the accessibility validation (report), the operations runbooks (report) and the documentation
// library (list report) at 1280, 768 and 360 px, with the release reviewer (IT: records sweeps and sessions, fixes issues, deploys through
// the pipeline, keeps the rota, generates the manuals) and the UAT participant (the auditor: reads and exports); the system administrator
// approves a runbook; a manual's owner decides the manuals waiting for them; a field user reads their own manuals.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { open, watch } from './hse-helpers.js';
import { menu, openSecondaryActions } from './shell-helpers.js';
import { bdWorld } from './bd-fixture.js';

// P753 IT: the scope line (who ran the latest run); the list's count equal to the server; a one-letter search said; a search, its count
// and its CSV export (outcome, rows equal to the list with the search); Clear; a result that does not exist and the way back; a commit that
// is not one said and kept, then the issue fixed; a failed session without what failed said, then recorded. The auditor reads and exports,
// with no record or fix; the project director is refused; a company with nothing swept says "not tested", never zero findings.
// P754 IT: the scope line; a filter with nothing is "no deployment matches" (Clear); the CSV export's rows; a runbook that does not exist;
// a shift that ends before it starts said, then added; a shift cancelled after asking; a page acknowledged. The system administrator
// approves a runbook; the auditor reads with no sync; a company with nothing recorded says so.
// P755 IT: a one-letter search said (the page stays); a filter with nothing (Clear); the CSV export's rows. A field user sees the manuals of
// their role, with no package-wide figures; an owner's reject is checked (a selection, a reason) and the outcome said; X-CLI is refused.
const small = (page, root) => page.getByTestId(root).locator(':is(button, a, select, input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, summary):visible')
  .evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => n.outerHTML.slice(0, 90)));
const noOverflow = (page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const worlds = {};
const worldOf = async (request, info) => { const w = await (worlds[info.project.name] ??= bdWorld(request, `d${info.project.name[0]}${Date.now().toString(36).slice(-5)}`)); w.bind(request); return w; };
const as = (browser, info, w, role, path, empty = false) => open(browser, info, empty ? w.empty : w.c, role, `${w.u(role)}${empty ? '-e' : ''}`, path);
const linked = async (page, info, href, n) => { await expect((await menu(page)).locator(`a[href="${href}"]`)).toHaveCount(n); if (info.project.name !== 'desktop') await page.keyboard.press('Escape'); };
const refused = async (browser, info, w, role, path) => {
  const { page, context } = await as(browser, info, w, role, path);
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await linked(page, info, path, 0);
  await context.close();
};
const csvRows = (file) => { const lines = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split('\r\n'); const end = lines.indexOf(''); return lines.slice(1, end < 0 ? undefined : end).length; };
const exportCsv = async (page, item) => {
  await page.getByTestId('ph-more').click();
  const dl = page.waitForEvent('download');
  await page.getByTestId(item).click();
  return (await dl).path();
};
const healthy = async (page, root, errors) => { expect(await small(page, root)).toEqual([]); await noOverflow(page); expect(errors).toEqual([]); };

test('FR-02 FR-04 BR-01 P753 accessibility validation: scope, search, export rows, missing result, checked fix and session, not tested', async ({ browser, request }, info) => {
  test.setTimeout(Number(process.env.P753_TIMEOUT ?? 420_000));
  const w = await worldOf(request, info);
  const A = '/admin/accessibility-validation';
  const o = await w.call('ITADM', 'GET', '/tst/a11y');
  let { page, context } = await as(browser, info, w, 'ITADM', A);
  let errors = watch(page);
  const root = page.getByTestId('tst-a11y');
  await expect(root).toHaveAttribute('data-verdict', 'FAIL');
  await expect(page.getByTestId('ax-asof')).toContainText(o.runs[0].runNo);
  await expect(page.getByTestId('ax-asof')).toContainText(w.u('ITADM'));
  await expect(page.getByTestId('ax-filter-summary')).toContainText(`${o.results.total} result`);
  await linked(page, info, A, 1);
  // a one-letter search is said under the field and changes nothing
  await page.getByRole('searchbox', { name: /^Search a page/ }).fill('d');
  await page.getByTestId('ax-search').getByRole('button', { name: 'Search' }).click();
  await expect(page.getByTestId('ax-search').getByRole('alert')).toContainText('at least 2 characters');
  await expect(page).toHaveURL(A);
  await page.getByRole('searchbox', { name: /^Search a page/ }).fill('dprs');
  await page.getByTestId('ax-search').getByRole('button', { name: 'Search' }).click();
  await expect(page).toHaveURL(/q=dprs/);
  const found = (await w.call('ITADM', 'GET', '/tst/a11y?q=dprs')).results.total;
  await expect(page.getByTestId('ax-filter-summary')).toContainText(`${found} result(s) · Open or fixed · "dprs"`);
  await expect(page.getByTestId('ax-row')).toHaveCount(found);
  // the export holds the list with the search
  const file = await exportCsv(page, 'ax-export-csv');
  expect(csvRows(file)).toBe(found);
  await expect(page.getByTestId('ax-export-outcome')).toContainText(`Saved ${found} result(s)`);
  await page.getByTestId('ax-clear').click();
  await expect(page).toHaveURL(A);
  // a result that does not exist, then back
  await page.goto(`${A}?result=99999999`);
  await expect(page.getByTestId('ai-missing')).toContainText('That result does not exist');
  await page.getByRole('button', { name: 'Back to every issue' }).click();
  await expect(page).toHaveURL(A);
  // the blocker's panel: a commit that is not one is said and kept, then the issue is fixed
  await page.goto(`${A}?result=${w.blocker.id}`);
  await expect(page.getByTestId('ax-panel-provenance')).toContainText(w.u('ITADM'));
  await page.getByTestId('ax-commit').fill('xyz');
  await page.getByTestId('ax-fix').click();
  await expect(page.getByTestId('ax-fix-errors')).toContainText('7 to 40 characters');
  await expect(page.getByTestId('ax-commit')).toHaveValue('xyz');
  await page.getByTestId('ax-commit').fill('abc1234');
  await page.getByTestId('ax-fix').click();
  await expect(page.getByTestId('ax-panel-notice')).toContainText('abc1234');
  await expect(page.getByTestId('ax-panel-issue')).toHaveAttribute('data-issue', 'FIXED');
  // a failed session says what failed before it is sent; then it is recorded
  await page.goto(A);
  await openSecondaryActions(page);
  await page.getByTestId('ax-record').click();
  await page.getByTestId('mf-journey').fill('Approve leave with TalkBack');
  await page.getByTestId('mf-result').selectOption('FAIL');
  await page.getByTestId('mf-save').click();
  await expect(page.getByTestId('mf-errors')).toContainText('what failed');
  await page.getByTestId('mf-notes').fill('The approve button is read without its name.');
  await page.getByTestId('mf-save').click();
  await expect(page.getByTestId('ax-notice')).toContainText('Approve leave with TalkBack');
  await healthy(page, 'tst-a11y', errors);
  await context.close();
  // the auditor reads and exports; no record, no fix
  ({ page, context } = await as(browser, info, w, 'AUD', `${A}?result=${w.consoleIssue.id}`));
  errors = watch(page);
  await expect(page.getByTestId('ax-panel')).toBeVisible();
  await expect(page.getByTestId('ax-record')).toHaveCount(0);
  await expect(page.getByTestId('ax-fix-form')).toHaveCount(0);
  await healthy(page, 'tst-a11y', errors);
  await context.close();
  await refused(browser, info, w, 'PD', A);
  // nothing swept: "not tested", never zero findings
  ({ page, context } = await as(browser, info, w, 'AUD', A, true));
  await expect(page.getByTestId('tst-a11y')).toHaveAttribute('data-verdict', 'NOT_TESTED');
  await expect(page.getByTestId('ax-nodata')).toContainText('this is not a pass');
  await expect(page.getByTestId('ax-blockers')).toContainText('Not tested');
  await context.close();
});

test('FR-01 FR-03 FR-05 P754 operations runbooks: scope, filter summary, export rows, missing runbook, checked shift, cancel and acknowledge', async ({ browser, request }, info) => {
  test.setTimeout(Number(process.env.P753_TIMEOUT ?? 420_000));
  const w = await worldOf(request, info);
  const O = '/admin/operations-runbooks';
  let { page, context } = await as(browser, info, w, 'ITADM', O);
  let errors = watch(page);
  await expect(page.getByTestId('op-asof')).toContainText('latest deployment');
  await linked(page, info, O, 1);
  const total = (await w.call('ITADM', 'GET', '/tst/ops')).deployments.total;
  await expect(page.getByTestId('op-filter-summary')).toContainText(`${total} deployment(s)`);
  // a filter with nothing is not "no deployments"
  await page.goto(`${O}?environment=production&status=FAILED`);
  await expect(page.getByTestId('op-deployments')).toContainText('No deployment matches');
  await expect(page.getByTestId('op-filter-summary')).toContainText('0 deployment(s) · Production · Failed');
  await page.getByTestId('op-clear').click();
  await expect(page.getByTestId('op-dep')).toHaveCount(total);
  // the export holds the filtered list
  await page.goto(`${O}?environment=staging`);
  const staging = (await w.call('ITADM', 'GET', '/tst/ops?environment=staging')).deployments.total;
  expect(csvRows(await exportCsv(page, 'op-export-csv'))).toBe(staging);
  await expect(page.getByTestId('op-export-outcome')).toContainText(`Saved ${staging} deployment(s) · Staging as CSV.`);
  // a runbook that does not exist; one that does, with its approval state
  await page.goto(`${O}?tab=runbooks&runbook=no-such-runbook`);
  await expect(page.getByTestId('ai-missing')).toContainText('That runbook does not exist');
  await page.goto(`${O}?tab=runbooks&runbook=rollback`);
  await expect(page.getByTestId('op-runbook-state')).toContainText('Approved version 1');
  // the rota: a shift that ends before it starts is said, then a shift is added; one is cancelled after asking; a page acknowledged
  await page.goto(`${O}?tab=oncall`);
  const later = (h) => { const d = new Date(Date.now() + h * 3_600_000 + 5.5 * 3_600_000); return d.toISOString().slice(0, 16); };
  await page.getByTestId('os-user').fill(w.u('AUD'));
  await page.getByTestId('os-from').fill(later(10));
  await page.getByTestId('os-to').fill(later(9));
  await page.getByTestId('os-save').click();
  await expect(page.getByTestId('os-errors')).toContainText('ends after it starts');
  await page.getByTestId('os-to').fill(later(18));
  await page.getByTestId('os-save').click();
  await expect(page.getByTestId('op-oncall-notice')).toContainText(`Shift added: ${w.u('AUD')}`);
  await page.getByTestId(`op-cancel-${w.l1.id}`).click();
  await page.getByTestId(`op-cancel-yes-${w.l1.id}`).click();
  await expect(page.getByTestId('op-oncall-notice')).toContainText('L1 shift');
  await page.getByTestId(`op-ack-${w.pageSent}`).click();
  await expect(page.getByTestId('op-oncall-notice')).toContainText('acknowledged');
  await healthy(page, 'tst-ops', errors);
  await context.close();
  // the system administrator approves the deploy runbook
  ({ page, context } = await as(browser, info, w, 'SYSADM', `${O}?tab=runbooks`));
  errors = watch(page);
  await page.getByTestId('op-approve-deploy').click();
  await expect(page.getByTestId('op-runbook-notice')).toContainText('is approved');
  await expect(page.locator('[data-testid="op-runbook"][data-code="deploy"]')).toHaveAttribute('data-status', 'APPROVED');
  await healthy(page, 'tst-ops', errors);
  await context.close();
  // the auditor reads, with no sync; an empty company says nothing is recorded
  ({ page, context } = await as(browser, info, w, 'AUD', O, true));
  await expect(page.getByTestId('op-asof')).toContainText('no deployment recorded yet');
  await expect(page.getByTestId('op-sync')).toHaveCount(0);
  await expect(page.getByTestId('op-rehearsal')).toContainText('Not run');
  await context.close();
  await refused(browser, info, w, 'SE', O);
});

test('FR-01 FR-02 AC-01 P755 documentation library: short search, filter summary, export rows, scoped counts, checked decisions', async ({ browser, request }, info) => {
  test.setTimeout(Number(process.env.P753_TIMEOUT ?? 420_000));
  const w = await worldOf(request, info);
  const D = '/help/documentation';
  let { page, context } = await as(browser, info, w, 'ITADM', D);
  let errors = watch(page);
  await expect(page.getByTestId('dl-asof')).toContainText('DOC-');
  await linked(page, info, D, 1);
  // a one-letter search is said; the page stays
  await page.getByRole('searchbox', { name: /^Search manuals/ }).fill('x');
  await page.getByTestId('dl-search').getByRole('button', { name: 'Search' }).click();
  await expect(page.getByTestId('dl-search').getByRole('alert')).toContainText('at least 2 characters');
  await expect(page.getByTestId('dl-row').first()).toBeVisible();
  await page.goto(`${D}?kind=GUIDE&status=APPROVED`);
  await expect(page.getByTestId('dl-filter-summary')).toContainText('0 manual(s) · Guide · Approved');
  await page.getByTestId('dl-clear').click();
  const all = (await w.call('ITADM', 'GET', '/tst/manuals')).total;
  await expect(page.getByTestId('dl-row')).toHaveCount(all);
  expect(csvRows(await exportCsv(page, 'dl-export-csv'))).toBe(all);
  await expect(page.getByTestId('dl-export-outcome')).toContainText(`Saved ${all} manual(s)`);
  await healthy(page, 'tst-docs', errors);
  await context.close();
  // a field user reads the manuals of their role, with no package-wide figures
  ({ page, context } = await as(browser, info, w, 'SE', D));
  errors = watch(page);
  const mine = (await w.call('SE', 'GET', '/tst/manuals')).total;
  await expect(page.getByTestId('dl-row')).toHaveCount(mine);
  await expect(page.getByTestId('dl-list')).not.toContainText(/\d+ manuals · \d+ approved/);
  await expect(page.getByTestId('dl-filter-summary')).toContainText(`${mine} manual(s)`);
  await healthy(page, 'tst-docs', errors);
  await context.close();
  // the owner's decisions are checked: a selection, then a reason to reject; the outcome is said
  ({ page, context } = await as(browser, info, w, 'HRMGR', `${D}?status=SUBMITTED`));
  errors = watch(page);
  await page.getByTestId('dl-reject').click();
  await expect(page.getByTestId('dl-decide-errors')).toContainText('Select at least one');
  await page.getByTestId('dl-pick-quickref.SE.en').check();
  await page.getByTestId('dl-reject').click();
  await expect(page.getByTestId('dl-decide-errors')).toContainText('Say why');
  await page.getByTestId('dl-comment').fill('The DPR card misses the photo step');
  await page.getByTestId('dl-reject').click();
  await expect(page.getByTestId('dl-decided')).toContainText('1 manual(s) rejected');
  await healthy(page, 'tst-docs', errors);
  await context.close();
  await refused(browser, info, w, 'X-CLI', D);
  ({ page, context } = await as(browser, info, w, 'SE', D, true));
  await expect(page.getByTestId('tst-docs')).toContainText('No manuals yet');
  await context.close();
});
