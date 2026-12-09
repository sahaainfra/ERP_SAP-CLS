// Parts 17.04-17.07: fuel stores, fuel reports and anomalies, maintenance, job cards, hire and the fleet control tower (P501-P510) at three sizes, with the restricted roles.
import { DatabaseSync } from 'node:sqlite';
import { test, expect } from '@playwright/test';
import { everySize, open, watch } from './cls-page-helpers.js';
import { plantOpsSeed } from './w06-pages-seed.js';
import plant from '../src/shared/i18n/locales/en/plant.js';

// Parts 17.04-17.07 through the routes of W08. Development-header mode (port 3100). The CLS checks of P501 Fuel Tanks, P502 Fuel Reports, P503 Fuel Anomalies, P504 Maintenance, P505 PM Schedule,
// P506 Job Cards, P507 Hire Agreements, P508 Hire Bill, P509 Hire Comparison and P510 Fleet Tower: state kept in the address and on Back, the time each view was read, problems said before
// anything is sent and linked to the field with what was typed kept, actions asked first, reasons asked on the page, the scope and units of each report and its total row (no division by zero),
// key figures first with what they mean and a table of every figure, a role that may not open the page, and three sizes.
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not([type=file]):not(.sr-only), textarea:visible';
const pc = (k) => plant[`check.${k}`];
const iso = (n) => new Date(Date.now() + 5.5 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const param = (page, k) => new URL(page.url()).searchParams.get(k);
const sent = (page, re, methods = ['POST', 'PUT', 'PATCH', 'DELETE']) => {
  const out = [];
  page.on('request', (r) => { if (methods.includes(r.method()) && re.test(r.url())) out.push(`${r.method()} ${r.url()}`); });
  return out;
};
const denied = async (browser, info, c, roles, user, path, permission) => {
  const x = await open(browser, info, c, roles, user, path);
  await expect(x.page.locator('main')).toContainText(permission);
};
/** A confirmation: answered no first (nothing is sent), then yes. */
const answer = (page, yes) => page.once('dialog', (d) => (yes ? d.accept() : d.dismiss()));
/** The list keeps its search in the address: a record opened from it and Back show the same search and rows. */
async function keptOnBack(page, listCode, q, id) {
  const list = page.getByTestId(`list-${listCode}`);
  await list.locator('.lr-search').fill(q);
  await expect.poll(() => param(page, 'q')).toBe(q);
  await expect(list.getByTestId(`row-${id}`)).toBeVisible();
  await list.getByTestId(`row-${id}`).getByRole('link').first().click();
  await expect(page).toHaveURL(/id=\d+/);
  await page.goBack();
  await expect(page.getByTestId(`list-${listCode}`).locator('.lr-search')).toHaveValue(q);
  await expect(page.getByTestId(`list-${listCode}`).getByTestId(`row-${id}`)).toBeVisible();
}
const rows = (statement, ...args) => { const db = new DatabaseSync('data/e2e.sqlite'); db.exec('PRAGMA busy_timeout = 8000;'); try { return db.prepare(statement).all(...args); } finally { db.close(); } };
/** A reason asked on the page: under 5 characters is refused there, then the reason goes. */
async function why(page, testid, reason) {
  await page.getByTestId(testid).fill('abc'); await page.getByTestId(`${testid}-go`).click();
  await expect(page.getByTestId(`${testid}-error`)).toContainText(pc('reason5'));
  await page.getByTestId(testid).fill(reason); await page.getByTestId(`${testid}-go`).click();
}

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test.describe('the fuel, maintenance, hire and fleet pages', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { test.setTimeout(240_000); g = await plantOpsSeed(request, `W8O${run}`); });

  test('FR-341 P501 Fuel Tanks: the book and room said, a receipt checked first with values kept and asked, a receipt cancelled with its reason on the page, denied to SE', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), '/plant/fuel-tanks');
    const errors = watch(page); const posts = sent(page, /\/api\/v1\/plant\/fuel\/tanks\/\d+\/receipts$/);
    await expect(page.getByTestId('ft-asof')).toContainText(READ);
    await expect(page.getByTestId('ft-row').filter({ hasText: g.tankCode })).toContainText('2,250');
    await expect(page.getByTestId('ft-receipt-row').filter({ hasText: g.receiptNo })).toBeVisible();
    await page.getByTestId('ft-row').filter({ hasText: g.tankCode }).getByTestId('ft-receive').click();
    await expect.poll(() => param(page, 'receive')).toBe(String(g.tank));
    await expect(page.getByTestId('ft-room')).toContainText('2,250');
    await page.getByTestId('ft-litres').fill('0'); await page.getByTestId('ft-bill').fill('HP/3300');
    await page.getByTestId('ft-receive-save').click();
    await expect(page.getByTestId('ft-error')).toContainText(pc('litres'));
    await expect(page.getByTestId('ft-bill')).toHaveValue('HP/3300');
    expect(posts).toEqual([]);
    await page.getByTestId('ft-litres').fill('300'); await page.getByTestId('ft-rate-in').fill('93');
    await everySize(page, page.getByTestId('plant-fuel-tanks'), 'p501-tanks', { selector: TARGETS });
    answer(page, false); await page.getByTestId('ft-receive-save').click(); expect(posts).toEqual([]);
    answer(page, true); await page.getByTestId('ft-receive-save').click();
    await expect(page.getByTestId('ft-note')).toBeVisible();
    expect(posts).toHaveLength(1);
    // the earlier receipt is cancelled: its reason is asked on the page
    await page.getByTestId('ft-receipt-row').filter({ hasText: g.receiptNo }).getByTestId('ft-receipt-cancel').click();
    await why(page, 'ft-why', 'Bill HP/2211 entered against the wrong tank');
    await expect(page.getByTestId('ft-receipt-row').filter({ hasText: g.receiptNo })).toContainText(plant['f.cancelledLabel']);
    await denied(browser, info, g.c, 'SE', g.U('se'), '/plant/fuel-tanks', 'plant.fuel.receive');
    expect(errors).toEqual([]);
  });

  test('FR-342 P502 Fuel Reports: tab, period and project kept in the address and on Back, the scope and litres said, totals at the foot, a long period said first, denied to SE', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), '/plant/fuel-reports');
    const errors = watch(page);
    await expect(page.getByTestId('fr-asof')).toContainText(READ);
    await expect(page.getByTestId('fr-scope')).toBeVisible();
    await expect(page.getByTestId('fr-recon-total')).toBeVisible();
    await page.getByTestId('fr-project').selectOption(String(g.pid));
    await expect.poll(() => param(page, 'projectId')).toBe(String(g.pid));
    await page.getByTestId('fr-tab-cons').click();
    await expect.poll(() => param(page, 'tab')).toBe('cons');
    await expect(page.getByTestId('fr-cons-total')).toBeVisible();
    await expect(page.getByTestId('fr-basis')).toContainText(plant['f.consBasis'].slice(0, 20));
    await page.reload();
    await expect(page.getByTestId('fr-project')).toHaveValue(String(g.pid));
    await expect(page.getByTestId('fr-cons-total')).toBeVisible();
    await everySize(page, page.getByTestId('plant-fuel-reports'), 'p502-cons', { selector: TARGETS });
    await page.getByTestId('fr-tab-recon').click();
    await page.getByTestId('fr-from').fill(iso(-200));
    await expect(page.getByTestId('fr-error')).toContainText(pc('period92'));
    await page.getByTestId('fr-error').getByRole('link').first().click();
    await expect(page.locator('#fr-to-i')).toBeFocused();
    await page.getByTestId('fr-from').fill(iso(-20));
    await expect(page.getByTestId('fr-recon-total')).toBeVisible();
    await denied(browser, info, g.c, 'SE', g.U('se'), '/plant/fuel-reports', 'plant.fuel.report');
    expect(errors).toEqual([]);
  });

  test('FR-343 P503 Fuel Anomalies: the counts open the list filtered, the list kept on Back, an explanation checked first and asked, the loss confirmed with a reason, denied to SE', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PMSUP', g.U('sup'), '/plant/fuel-anomalies');
    const errors = watch(page); const posts = sent(page, /\/api\/v1\/plant\/fuel\/anomalies\/\d+\/explain$/);
    await expect(page.getByTestId('fa-sum-open')).toContainText('2');
    await expect(page.getByTestId('fa-sum-high')).toContainText('1');
    await page.getByTestId('fa-sum-open').click();
    await expect.poll(() => param(page, 'filter[status]')).toBe('OPEN');
    await keptOnBack(page, 'plant.fuel_anomalies', g.fa1No, g.fa1);
    await everySize(page, page.getByTestId('plant-fuel-anomalies'), 'p503-list', { selector: TARGETS });
    await page.goto(`/plant/fuel-anomalies?id=${g.fa1}`);
    await expect(page.getByTestId('fa-object')).toBeVisible();
    await expect(page.getByTestId('fa-asof')).toContainText(READ);
    await expect(page.getByTestId('fa-evidence')).toContainText(plant['f.det.norm']);
    await page.getByTestId('fa-reason').selectOption('OTHER'); await page.getByTestId('fa-text').fill('Too short');
    await page.getByTestId('fa-send').click();
    await expect(page.getByTestId('fa-error')).toContainText(pc('explain15'));
    await expect(page.getByTestId('fa-text')).toHaveValue('Too short');
    expect(posts).toEqual([]);
    await page.getByTestId('fa-reason').selectOption('HEAVY_DUTY'); await page.getByTestId('fa-text').fill('Breaking rock at the cutting all shift');
    await everySize(page, page.getByTestId('plant-fa'), 'p503-anomaly', { selector: TARGETS });
    answer(page, false); await page.getByTestId('fa-send').click(); expect(posts).toEqual([]);
    answer(page, true); await page.getByTestId('fa-send').click();
    await expect(page.getByTestId('fa-note')).toBeVisible();
    // the plant manager confirms the tank variance as a loss, with the reason on the page
    const pm = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), `/plant/fuel-anomalies?id=${g.fa2}`);
    await pm.page.getByTestId('fa-confirm').click();
    await why(pm.page, 'fa-why', 'Dip and book differ after the night shift; loss accepted');
    await expect(pm.page.getByTestId('fa-note')).toBeVisible();
    await denied(browser, info, g.c, 'SE', g.U('se'), '/plant/fuel-anomalies', 'plant.fuel.report');
    expect(errors).toEqual([]);
  });

  test('FR-344 P504 Maintenance: decision tiles first, the project kept in the address, the reliability period and basis said, MTBF and MTTR totals at the foot, denied to SE', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), '/plant/maintenance');
    const errors = watch(page);
    await expect(page.getByTestId('md-asof')).toContainText(READ);
    const tiles = page.getByTestId('md-tiles').locator('[data-testid^="md-tile-"]');
    await expect(tiles.first()).toHaveAttribute('data-testid', 'md-tile-overdue');
    await expect(page.getByTestId('md-due-row').first()).toBeVisible();
    await expect(page.getByTestId('md-metrics-total')).toBeVisible();
    await expect(page.getByTestId('md-basis')).toBeVisible();
    await page.getByTestId('md-project').selectOption(String(g.pid));
    await expect.poll(() => param(page, 'projectId')).toBe(String(g.pid));
    await page.reload();
    await expect(page.getByTestId('md-project')).toHaveValue(String(g.pid));
    await expect(page.getByTestId('md-scope')).toBeVisible();
    await everySize(page, page.getByTestId('plant-maintenance'), 'p504-dash', { selector: TARGETS });
    await page.getByTestId('md-tile-overdue').click();
    await expect(page).toHaveURL(/\/plant\/pm-schedule\?state=OVERDUE/);
    await denied(browser, info, g.c, 'SE', g.U('se'), '/plant/maintenance', 'plant.maint.report');
    expect(errors).toEqual([]);
  });

  test('FR-345 P505 PM Schedule: tab and state kept in the address, a plan checked first with values kept, stopping a plan asked first, denied to SE', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), '/plant/pm-schedule');
    const errors = watch(page); const posts = sent(page, /\/api\/v1\/plant\/pm\/plans(\/\d+)?$/);
    await expect(page.getByTestId('ps-asof')).toContainText(READ);
    await expect(page.getByTestId('ps-row').filter({ hasText: g.ex1Code }).first()).toBeVisible();
    await expect(page.getByTestId('ps-counts')).toBeVisible();
    await page.getByTestId('ps-state').selectOption('DUE');
    await expect.poll(() => param(page, 'state')).toBe('DUE');
    await page.getByTestId('ps-tab-plans').click();
    await expect.poll(() => param(page, 'tab')).toBe('plans');
    await page.reload();
    await expect(page.getByTestId('ps-plan-row').first()).toBeVisible();
    await page.getByTestId('ps-new').click();
    await page.getByTestId('ps-code').fill(`${g.T}-TYR`); await page.getByTestId('ps-task').fill('ab'); await page.getByTestId('ps-interval').fill('0');
    await page.getByTestId('ps-create').click();
    await expect(page.getByTestId('ps-error')).toContainText(pc('task3'));
    await expect(page.getByTestId('ps-error')).toContainText(pc('intervalNeeded'));
    await expect(page.getByTestId('ps-code')).toHaveValue(`${g.T}-TYR`);
    expect(posts).toEqual([]);
    await everySize(page, page.getByTestId('plant-pm-schedule'), 'p505-plans', { selector: TARGETS });
    await page.getByTestId('ps-form-close').click();
    const row = page.getByTestId('ps-plan-row').filter({ hasText: `${g.T}-GRS` });
    answer(page, false); await row.getByTestId('ps-toggle').click(); expect(posts).toEqual([]);
    answer(page, true); await row.getByTestId('ps-toggle').click();
    await expect(page.getByTestId('ps-note')).toBeVisible();
    expect(rows('SELECT plan_status AS s FROM plt_pm_plans WHERE id = ?', g.classPlan)[0].s).toBe('INACTIVE');
    await denied(browser, info, g.c, 'SE', g.U('se'), '/plant/pm-schedule', 'plant.pm.view');
    expect(errors).toEqual([]);
  });

  test('FR-346 P506 Job Cards: the list kept on Back, a new card checked first with values kept, sending asked, the figures of the closed card, denied to SE', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PMSUP', g.U('sup'), '/plant/job-cards');
    const errors = watch(page);
    await keptOnBack(page, 'plant.job_cards', g.jobNo, g.job);
    await everySize(page, page.getByTestId('plant-job-cards'), 'p506-list', { selector: TARGETS });
    await page.goto('/plant/job-cards?new=1');
    const posts = sent(page, /\/api\/v1\/plant\/job-cards$/);
    await page.getByTestId('jn-save').click();
    await expect(page.getByTestId('jn-error')).toContainText(pc('machine'));
    await expect(page.getByTestId('jn-error')).toContainText(pc('complaint3'));
    await page.getByTestId('jn-mechanic').fill('Ramesh');
    await page.getByTestId('jn-error').getByRole('link').first().click();
    await expect(page.locator('#jn-equipment-i')).toBeFocused();
    await expect(page.getByTestId('jn-mechanic')).toHaveValue('Ramesh');
    expect(posts).toEqual([]);
    await everySize(page, page.getByTestId('plant-job-new'), 'p506-new', { selector: TARGETS });
    // the draft breakdown card of EX2: sent, asked first
    await page.goto(`/plant/job-cards?id=${g.job}`);
    await expect(page.getByTestId('jc-asof')).toContainText(READ);
    const acts = sent(page, /\/api\/v1\/plant\/job-cards\/\d+\/submit$/);
    answer(page, false); await page.getByTestId('jc-submit').click(); expect(acts).toEqual([]);
    answer(page, true); await page.getByTestId('jc-submit').click();
    await expect(page.getByTestId('jc-object')).toHaveAttribute('data-status', /SUBMITTED|APPROVED/);
    await everySize(page, page.getByTestId('plant-jc'), 'p506-card', { selector: TARGETS });
    // the closed card shows its history in IST
    await page.goto(`/plant/job-cards?id=${g.jobDone}`);
    await expect(page.getByTestId('jc-details')).toContainText('4');
    await denied(browser, info, g.c, 'SE', g.U('se'), '/plant/job-cards', 'plant.job_card.view');
    expect(errors).toEqual([]);
  });

  test('FR-347 P507 Hire Agreements: the list kept on Back, an agreement checked first with values kept, sending asked, a draft cancelled with its reason on the page, denied to SE', async ({ browser }, info) => {
    expect(g.agrStatus).toBe('APPROVED');
    const { page } = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), '/plant/hire-agreements');
    const errors = watch(page);
    await keptOnBack(page, 'plant.hire_agreements', g.agrNo, g.agr);
    await everySize(page, page.getByTestId('plant-hire-agreements'), 'p507-list', { selector: TARGETS });
    await page.goto('/plant/hire-agreements?new=1');
    const posts = sent(page, /\/api\/v1\/plant\/hire-agreements$/);
    await page.getByTestId('hn-rate').fill('0'); await page.getByTestId('hn-gstPct').fill('120'); await page.getByTestId('hn-to').fill(iso(-30));
    await page.getByTestId('hn-save').click();
    await expect(page.getByTestId('hn-error')).toContainText(pc('machine'));
    await expect(page.getByTestId('hn-error')).toContainText(pc('rateNeeded'));
    await expect(page.getByTestId('hn-error')).toContainText(pc('pct100'));
    await expect(page.getByTestId('hn-error')).toContainText(pc('toBeforeFrom'));
    await expect(page.getByTestId('hn-gstPct')).toHaveValue('120');
    expect(posts).toEqual([]);
    await everySize(page, page.getByTestId('plant-hire-new'), 'p507-new', { selector: TARGETS });
    // the approved agreement: its bills and the link to bill it
    await page.goto(`/plant/hire-agreements?id=${g.agr}`);
    await expect(page.getByTestId('ha-asof')).toContainText(READ);
    await expect(page.getByTestId('ha-bills')).toContainText(g.billNo);
    await expect(page.getByTestId('ha-history')).toContainText('IST');
    await everySize(page, page.getByTestId('ha-object'), 'p507-agreement', { selector: TARGETS });
    // the draft agreement of EX2: sending asked, then withdrawn or cancelled with the reason on the page
    await page.goto(`/plant/hire-agreements?id=${g.agr2}`);
    const acts = sent(page, /\/api\/v1\/plant\/hire-agreements\/\d+\/(submit|cancel)$/);
    answer(page, false); await page.getByTestId('ha-submit').click(); expect(acts).toEqual([]);
    await page.getByTestId('ha-cancel').click();
    await why(page, 'ha-why', 'The subcontractor no longer needs the second machine');
    await expect(page.getByTestId('ha-note')).toBeVisible();
    expect(acts.filter((x) => /cancel$/.test(x))).toHaveLength(1);
    await denied(browser, info, g.c, 'SE', g.U('se'), '/plant/hire-agreements', 'plant.hire_agreement.view');
    expect(errors).toEqual([]);
  });

  test('FR-348 P508 Hire Bill: the agreement kept in the address, the period checked first (it must have ended, a dispute says why), figures before saving, saving asked, denied to SE', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), `/plant/hire-bill?agreementId=${g.agr}`);
    const errors = watch(page); const posts = sent(page, /\/api\/v1\/plant\/hire-bills(\/preview)?$/);
    await expect(page.getByTestId('hc-agreement')).toHaveValue(String(g.agr));
    await page.getByTestId('hc-from').fill(iso(-4)); await page.getByTestId('hc-to').fill(iso(1)); await page.getByTestId('hc-dispute-hrs').fill('-3');
    await page.getByTestId('hc-preview').click();
    await expect(page.getByTestId('hc-error')).toContainText(pc('periodNotEnded'));
    await expect(page.getByTestId('hc-error')).toContainText(pc('disputeReason'));
    await page.getByTestId('hc-error').getByRole('link').first().click();
    await expect(page.locator('#hc-to-i')).toBeFocused();
    await expect(page.getByTestId('hc-dispute-hrs')).toHaveValue('-3');
    expect(posts).toEqual([]);
    await page.getByTestId('hc-to').fill(iso(-1)); await page.getByTestId('hc-dispute-hrs').fill(''); await page.getByTestId('hc-preview').click();
    await expect(page.getByTestId('hc-result')).toBeVisible();
    await expect(page.getByTestId('hc-billable')).toBeVisible();
    await everySize(page, page.getByTestId('plant-hire-bill'), 'p508-bill', { selector: TARGETS });
    const saves = posts.filter((x) => /hire-bills$/.test(x)).length;
    answer(page, false); await page.getByTestId('hc-save').click();
    expect(posts.filter((x) => /hire-bills$/.test(x))).toHaveLength(saves);
    answer(page, true); await page.getByTestId('hc-save').click();
    await expect(page).toHaveURL(/\/plant\/hire-agreements\?bill=\d+/);
    await expect(page.getByTestId('hb-object')).toBeVisible();
    await denied(browser, info, g.c, 'SE', g.U('se'), '/plant/hire-bill', 'plant.hire_bill.create');
    expect(errors).toEqual([]);
  });

  test('FR-349 P509 Hire Comparison: the period kept in the address, its scope and units said, the cost parts and a total row, a long period said first, denied to SE', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), '/plant/hire-comparison');
    const errors = watch(page);
    await expect(page.getByTestId('hp-asof')).toContainText(READ);
    await expect(page.getByTestId('hp-scope')).toBeVisible();
    await expect(page.getByTestId('hp-row').first()).toBeVisible();
    await expect(page.getByTestId('hp-total')).toBeVisible();
    await expect(page.getByTestId('hp-basis')).toBeVisible();
    await page.getByTestId('hp-from').fill(iso(-60));
    await expect.poll(() => param(page, 'from')).toBe(iso(-60));
    await page.reload();
    await expect(page.getByTestId('hp-from')).toHaveValue(iso(-60));
    await everySize(page, page.getByTestId('plant-hire-comparison'), 'p509-report', { selector: TARGETS });
    await page.getByTestId('hp-from').fill(iso(-900));
    await expect(page.getByTestId('hp-error')).toContainText(pc('period800'));
    await denied(browser, info, g.c, 'SE', g.U('se'), '/plant/hire-comparison', 'plant.hire.report');
    expect(errors).toEqual([]);
  });

  test('FR-350 P510 Fleet Tower: decision tiles first with units and what they mean, project and period kept in the address, every figure in the machine table with totals, alerts and positions, denied to SE', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), '/plant/fleet-tower');
    const errors = watch(page);
    await expect(page.getByTestId('ft-asof')).toContainText(READ);
    const tiles = page.getByTestId('ft-tiles').locator('[data-testid^="ft-tile-"]');
    await expect(tiles.first()).toHaveAttribute('data-testid', 'ft-tile-alerts');
    await expect(page.getByTestId('ft-tile-fleet')).toBeVisible();
    await expect(page.getByTestId('ft-defs')).toBeVisible();
    await expect(page.getByTestId('ft-machine-row').first()).toBeVisible();
    await expect(page.getByTestId('ft-machines-total')).toBeVisible();
    await expect(page.getByTestId('ft-alert-row').first()).toHaveAttribute('data-kind', 'HOURS_MISMATCH');
    await expect(page.getByTestId('ft-map-point').first()).toBeVisible();
    await page.getByTestId('ft-project').selectOption(String(g.pid));
    await page.getByTestId('ft-from').fill(iso(-60));
    await expect.poll(() => param(page, 'projectId')).toBe(String(g.pid));
    await page.reload();
    await expect(page.getByTestId('ft-from')).toHaveValue(iso(-60));
    await expect(page.getByTestId('ft-scope')).toBeVisible();
    await everySize(page, page.getByTestId('plant-fleet-tower'), 'p510-tower', { selector: TARGETS });
    await page.getByTestId('ft-from').fill(iso(-900));
    await expect(page.getByTestId('ft-error')).toContainText(pc('period800'));
    await denied(browser, info, g.c, 'SE', g.U('se'), '/plant/fleet-tower', 'plant.fleet.view');
    expect(errors).toEqual([]);
  });
});
