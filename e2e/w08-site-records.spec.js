import { test, expect } from '@playwright/test';
import { everySize, open, watch } from './cls-page-helpers.js';
import { siteRecordsSeed } from './w06-pages-seed.js';

// Parts 14.02 to 14.05 (DPR reports, site conditions, instructions, progress) through the site routes of W08.
// Development-header mode (port 3100). The CLS checks of P391 DPR Report, P392 DPR Compliance, P393 Weather, P394 Hindrances, P395 Site Diary, P396 Visitors, P397 Instructions, P398 Issue an
// Instruction, P399 Progress Dashboard and P400 Progress Report: each figure the server's (the recipes of e2e/site-dpr.spec.js, site-conditions.spec.js, site-instructions.spec.js and
// site-progress.spec.js), each page's state in the address (kept on reload), every form's problems said before anything is sent, sending, signing, approving and deleting asked first, India time,
// a lost connection said with a way to try again, a role that may not open the page, and three sizes. Each scenario checks desktop, tablet and phone itself.
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const DATE = /\d{2}[- ][A-Z][a-z]{2}[- ]\d{4}/;
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not([type=file]):not(.sr-only), textarea:visible';
const sent = (page, re, methods = ['POST', 'PUT', 'PATCH', 'DELETE']) => {
  const out = [];
  page.on('request', (r) => { if (methods.includes(r.method()) && re.test(r.url())) out.push(`${r.method()} ${r.url()}`); });
  return out;
};
const answer = (page, accept) => new Promise((resolve) => page.once('dialog', async (d) => { const m = d.message(); if (accept) await d.accept(); else await d.dismiss(); resolve(m); }));
const denied = async (browser, info, c, roles, user, path, permission) => {
  const x = await open(browser, info, c, roles, user, path);
  await expect(x.page.locator('main')).toContainText(permission);
};
const shift = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test.describe('site records, conditions, instructions and progress', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { test.setTimeout(180_000); g = await siteRecordsSeed(request, `W8R${run}`); });

  test('FR-231 P391 DPR Report: the period, day and site in the address, India time, the labour with row headers, a window over 93 days stopped before asking, a lost connection retried, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/site/dpr-report?date=${g.yesterday}&siteId=${g.site}`);
    const errors = watch(page);
    await expect(page.getByTestId('dr-count')).toContainText('1');
    await expect(page.getByTestId('dr-asof')).toContainText(READ);
    await expect(page.getByTestId('dr-labour-row').first().locator('th[scope=row]')).toContainText(/Mason/);
    await expect(page.getByTestId('dr-showing')).toContainText(DATE);
    await everySize(page, page.getByTestId('site-dpr-report'), 'p391-after', { selector: TARGETS });
    await page.reload();
    await expect(page.getByTestId('dr-date')).toHaveValue(g.yesterday);
    await expect(page.getByTestId('dr-site')).toHaveValue(String(g.site));
    const asks = [];
    page.on('request', (r) => { if (/\/site\/dprs\/report\?/.test(r.url())) asks.push(r.url()); });
    await page.goto(`/site/dpr-report?period=RANGE&from=${shift(g.today, -120)}&to=${g.today}`);
    await expect(page.getByTestId('dr-check')).toContainText(/93 days/);
    await expect(page.locator('#dr-to')).toHaveAttribute('aria-invalid', 'true');
    expect(asks).toEqual([]);
    await page.getByTestId('dr-from').fill(shift(g.today, -7));
    await expect(page.getByTestId('dr-check')).toHaveCount(0);
    await expect(page.getByTestId('dr-label')).toBeVisible();
    await page.route('**/site/dprs/report?*', (r) => r.abort());
    await page.getByTestId('dr-period').selectOption('WEEK');
    await expect(page.getByTestId('error-state')).toBeVisible();
    await page.unroute('**/site/dprs/report?*');
    await page.getByTestId('error-state').getByRole('button').first().click();
    await expect(page.getByTestId('dr-label')).toBeVisible();
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/dpr-report', 'site.dpr.report');
  });

  test('FR-232 P392 DPR Compliance: the window in the address, the totals with units, the days with row headers, a later end stopped before asking, the reports waiting in sight', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/site/dpr-compliance?from=${shift(g.today, -6)}&to=${g.today}&siteId=${g.site}`);
    const errors = watch(page);
    await expect(page.getByTestId('dc-asof')).toContainText(READ);
    await expect(page.getByTestId('dc-showing')).toContainText(DATE);
    await expect(page.getByTestId('dc-tiles').or(page.getByTestId('dc-empty')).first()).toBeVisible();
    if (await page.getByTestId('dc-site-row').count()) await expect(page.getByTestId('dc-site-row').first().locator('th[scope=row]')).toBeVisible();
    if (await page.getByTestId('dc-days').count()) await expect(page.getByTestId('dc-days').locator('th[scope=row]').first()).toContainText(DATE);
    await expect(page.getByTestId('dc-waiting')).toBeVisible();
    await everySize(page, page.getByTestId('site-dpr-compliance'), 'p392-after', { selector: TARGETS });
    await page.reload();
    await expect(page.getByTestId('dc-from')).toHaveValue(shift(g.today, -6));
    const asks = [];
    page.on('request', (r) => { if (/\/site\/dprs\/compliance\?/.test(r.url())) asks.push(r.url()); });
    await page.getByTestId('dc-from').fill(shift(g.today, 1));
    await expect(page.getByTestId('dc-check')).toBeVisible();
    await page.goto(`/site/dpr-compliance?from=${shift(g.today, -100)}&to=${g.today}`);
    await expect(page.getByTestId('dc-check')).toContainText(/93 days/);
    expect(asks).toEqual([]);
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/dpr-compliance', 'site.dpr.report');
  });

  test('FR-233 P393 Weather: the year in the address, the record in India time, a reading out of range and a shutdown without a reason stopped before sending, deleting asked first', async ({ browser }, info) => {
    const year = g.yesterday.slice(0, 4);
    const { page } = await open(browser, info, g.c, 'SE', g.U('se'), `/site/weather?year=${year}&chartSite=${g.site}`);
    const errors = watch(page);
    await expect(page.getByTestId('wx-asof')).toContainText(READ);
    await expect(page.getByTestId('wx-month-row').first().locator('th[scope=row]')).toBeVisible();
    await expect(page.getByTestId('wx-showing')).toContainText(year);
    await everySize(page, page.getByTestId('site-weather'), 'p393-after', { selector: TARGETS });
    await page.reload();
    await expect(page.getByTestId('wx-year')).toHaveValue(year);
    const posts = sent(page, /\/site\/weather/);
    await page.getByTestId('wx-rain').fill('3000');
    await page.getByTestId('wx-shutdown').check();
    await page.getByTestId('wx-save').click();
    await expect(page.getByTestId('wx-error')).toContainText(/2000/);
    await expect(page.getByTestId('wx-error')).toContainText(/5 characters/);
    await expect(page.locator('#wx-rain')).toHaveAttribute('aria-invalid', 'true');
    expect(posts).toEqual([]);
    await page.goto(`/site/weather?id=${g.weather}`);
    await expect(page.getByTestId('wx-rec-asof')).toContainText(READ);
    if (await page.getByTestId('wx-delete').count()) {
      const gone = sent(page, /\/site\/weather\/\d+/, ['DELETE']);
      const asked = answer(page, false);
      await page.getByTestId('wx-delete').click();
      expect(await asked).toBeTruthy();
      expect(gone).toEqual([]);
    }
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/weather', 'site.weather.view');
  });

  test('FR-234 P394 Hindrances: a new one checked, sending asked first, the record in India time with its history', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SE', g.U('se'), '/site/hindrances');
    const errors = watch(page);
    await expect(page.getByText(g.hinNo)).toBeVisible();
    await everySize(page, page.getByTestId('site-hindrances'), 'p394-after', { selector: TARGETS });
    await page.getByTestId('hin-new').click();
    const posts = sent(page, /\/site\/hindrances/);
    await page.getByTestId('hin-title').fill('ab');
    await page.getByTestId('hin-save').click();
    await expect(page.getByTestId('hin-error')).toContainText(/3 to 200/);
    expect(posts).toEqual([]);
    await page.goto(`/site/hindrances?id=${g.hin}`);
    await expect(page.getByTestId('hin-asof')).toContainText(READ);
    await expect(page.getByTestId('hin-history').locator('th[scope=row]').first()).toContainText(DATE);
    const acts = sent(page, /\/site\/hindrances\/\d+\//);
    if (await page.getByTestId('hin-submit').count()) {
      const asked = answer(page, false);
      await page.getByTestId('hin-submit').click();
      expect(await asked).toContain(g.hinNo);
      expect(acts).toEqual([]);
    }
    await page.goto(`/site/hindrances?id=${g.hin2}`);
    await expect(page.getByTestId('hin-object')).toBeVisible();
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/hindrances', 'site.hindrance.view');
  });

  test('FR-235 P395 Site Diary: a short note stopped before sending, signing asked first, the entry in India time, the list kept on Back', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SE', g.U('se'), '/site/diary');
    const errors = watch(page);
    await expect(page.getByTestId('site-diary')).toBeVisible();
    await everySize(page, page.getByTestId('site-diary'), 'p395-after', { selector: TARGETS });
    const posts = sent(page, /\/site\/diary/);
    if (await page.getByTestId('diary-text-input').count()) {
      await page.getByTestId('diary-text-input').fill('ok');
      await page.getByTestId('diary-save').click();
      await expect(page.getByTestId('diary-error')).toContainText(/3 to 4000/);
      expect(posts).toEqual([]);
    }
    await page.goto(`/site/diary?id=${g.diary}`);
    await expect(page.getByTestId('diary-asof')).toContainText(READ);
    if (await page.getByTestId('diary-sign').count()) {
      const asked = answer(page, false);
      await page.getByTestId('diary-sign').click();
      expect(await asked).toMatch(DATE);
      expect(posts).toEqual([]);
      await expect(page.getByTestId('diary-object')).toHaveAttribute('data-signed', '0');
    }
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/diary', 'site.diary.view');
  });

  test('FR-236 P396 Visitors: a visit checked before sending (name, purpose, time out before time in), the visit opened in India time, deleting asked first', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SE', g.U('se'), '/site/visitors');
    const errors = watch(page);
    await expect(page.getByText('R. Deshmukh')).toBeVisible();
    await everySize(page, page.getByTestId('site-visitors'), 'p396-after', { selector: TARGETS });
    const posts = sent(page, /\/site\/visitors/);
    if (await page.getByTestId('vis-form').count()) {
      await page.getByTestId('vis-name').fill('R');
      await page.getByTestId('vis-in').fill('11:00');
      await page.getByTestId('vis-out').fill('10:00');
      await page.getByTestId('vis-save').click();
      await expect(page.getByTestId('vis-error')).toContainText(/2 to 120/);
      await expect(page.getByTestId('vis-error')).toContainText(/after the start/);
      await expect(page.locator('#vis-out')).toHaveAttribute('aria-invalid', 'true');
      expect(posts).toEqual([]);
    }
    await page.goto(`/site/visitors?id=${g.visitor}`);
    await expect(page.getByTestId('vis-asof')).toContainText(READ);
    await expect(page.getByTestId('vis-name')).toHaveValue('R. Deshmukh');
    if (await page.getByTestId('vis-delete').count()) {
      const asked = answer(page, false);
      await page.getByTestId('vis-delete').click();
      expect(await asked).toBeTruthy();
      expect(posts).toEqual([]);
    }
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/visitors', 'site.visitor.view');
  });

  test('FR-237 P397 Instructions: the tabs as links in the address, the tracker in India time, the instruction with row headers, sending asked first, closing without a note stopped', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), '/site/instructions');
    const errors = watch(page);
    await expect(page.getByText(g.insNo).first()).toBeVisible();
    await expect(page.getByTestId('ins-tracker-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('site-instructions'), 'p397-after', { selector: TARGETS });
    await page.getByTestId('ins-tab-ISSUED').click();
    await expect(page).toHaveURL(/filter%5Bdirection%5D=ISSUED|filter\[direction\]=ISSUED/);
    await expect(page.getByTestId('ins-tab-ISSUED')).toHaveAttribute('aria-current', 'page');
    await page.reload();
    await expect(page.getByTestId('ins-tab-ISSUED')).toHaveAttribute('aria-current', 'page');
    const acts = sent(page, /\/site\/instructions\/\d+/);
    await page.goto(`/site/instructions?id=${g.memo}`);
    await expect(page.getByTestId('ins-asof')).toContainText(READ);
    if (await page.getByTestId('ins-submit').count()) {
      const asked = answer(page, false);
      await page.getByTestId('ins-submit').click();
      expect(await asked).toContain(g.memoNo);
      expect(acts).toEqual([]);
    }
    await page.goto(`/site/instructions?id=${g.ins}`);
    await expect(page.getByTestId('ins-history').locator('th[scope=row]').first()).toContainText(DATE);
    if (await page.getByTestId('ins-close-open').count()) {
      await page.getByTestId('ins-close-open').click();
      if (await page.getByTestId('ins-close-go').count()) {
        await page.getByTestId('ins-close-go').click();
        await expect(page.getByTestId('ins-obj-error')).toContainText(/5 characters/);
        expect(acts).toEqual([]);
      }
    }
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/instructions', 'site.instruction.view');
  });

  test('FR-238 P398 Issue an Instruction: the form checked before sending (subject, who it is from, recipients), issuing asked first with the recipients named', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), '/site/instruction-issue');
    const errors = watch(page);
    await expect(page.getByTestId('ins-form')).toBeVisible();
    await everySize(page, page.getByTestId('site-instruction-issue'), 'p398-after', { selector: TARGETS });
    const posts = sent(page, /\/site\/instructions/);
    await page.getByTestId('ins-type').selectOption('ISI');
    await page.getByTestId('ins-subject').fill('ab');
    await page.getByTestId('ins-send').click();
    await expect(page.getByTestId('ins-error')).toContainText(/3 to 200/);
    await expect(page.locator('#ins-subject')).toHaveAttribute('aria-invalid', 'true');
    expect(posts).toEqual([]);
    if (await page.getByTestId('ins-site').count()) await page.getByTestId('ins-site').selectOption(String(g.site));
    await page.getByTestId('ins-subject').fill('Clear the access road');
    if (await page.getByTestId('ins-from').count() && !(await page.getByTestId('ins-from').inputValue())) await page.getByTestId('ins-from').fill('Project manager');
    await page.getByTestId('ins-send').click();
    await expect(page.getByTestId('ins-recipients-error')).toBeVisible();
    expect(posts).toEqual([]);
    const crew = page.getByTestId(`ins-crew-${g.crew}`);
    if (await crew.count()) {
      await crew.check();
      const asked = answer(page, false);
      await page.getByTestId('ins-send').click();
      expect(await asked).toContain('Masons gang');
      expect(posts).toEqual([]);
    }
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'SE', g.U('se'), '/site/instruction-issue', 'site.instruction.create');
  });

  test('FR-239 P399 Progress Dashboard: the project, day and mode in the address, a later day held to today, the curve\'s values as a table, India time, a lost connection retried', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/site/progress?projectId=${g.pid}&asOf=${g.yesterday}`);
    const errors = watch(page);
    await expect(page.getByTestId('prg-read')).toContainText(READ);
    await expect(page.getByTestId('prg-asof')).toHaveValue(g.yesterday);
    await expect(page.getByTestId('prg-wbs-row').first().locator('th[scope=row]')).toBeVisible();
    await page.getByTestId('prg-curve-values').locator('summary').click();
    await expect(page.getByTestId('prg-curve-row').first().locator('th[scope=row]')).toBeVisible();
    await everySize(page, page.getByTestId('site-progress'), 'p399-after', { selector: TARGETS });
    await page.reload();
    await expect(page.getByTestId('prg-project')).toHaveValue(String(g.pid));
    await expect(page.getByTestId('prg-asof')).toHaveValue(g.yesterday);
    await page.goto(`/site/progress?projectId=${g.pid}&asOf=2099-01-01`);
    await expect(page.getByTestId('prg-asof')).toHaveValue(g.today);
    await page.route('**/site/progress/dashboard?*', (r) => r.abort());
    await page.getByTestId('prg-asof').fill(g.yesterday);
    await expect(page.getByTestId('error-state')).toBeVisible();
    await page.unroute('**/site/progress/dashboard?*');
    await page.getByTestId('error-state').getByRole('button').first().click();
    await expect(page.getByTestId('prg-read')).toContainText(READ);
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/site/progress?projectId=${g.pid}`, 'site.period.view');
  });

  test('FR-240 P400 Progress Report: the project, day and node in the address, the totals labelled, row headers, an export with a working label and a note that it holds the whole project', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/site/progress-report?projectId=${g.pid}&asOf=${g.yesterday}`, { acceptDownloads: true });
    const errors = watch(page);
    await expect(page.getByTestId('rep-read')).toContainText(READ);
    await expect(page.getByTestId('rep-total-actual')).toContainText('%');
    await expect(page.getByTestId('rep-wbs-row').first().locator('th[scope=row]')).toBeVisible();
    await expect(page.getByTestId('rep-activity-row').first().locator('th[scope=row]')).toContainText(/A10|A20|M1/);
    await everySize(page, page.getByTestId('site-progress-report'), 'p400-after', { selector: TARGETS });
    await page.getByTestId('rep-wbs').selectOption(String(g.w1));
    await expect(page).toHaveURL(new RegExp(`wbsId=${g.w1}`));
    await page.reload();
    await expect(page.getByTestId('rep-wbs')).toHaveValue(String(g.w1));
    await expect(page.getByTestId('rep-export-scope')).toBeVisible();
    const file = page.waitForEvent('download');
    await page.getByTestId('rep-export-csv').click();
    expect((await file).suggestedFilename()).toMatch(/\.csv$/);
    await expect(page.getByTestId('rep-file-note')).toContainText(/CSV/);
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/site/progress-report?projectId=${g.pid}`, 'site.period.view');
  });
});
