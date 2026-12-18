import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/controls/dashboard';
async function fixture(request, info) {
  const company = await isolatedCompany(request, 'P086', info);
  const controls = await request.get('/api/v1/pcs/control-points', { headers: company.headers() });
  expect(controls.ok()).toBeTruthy();
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite');
  try {
    // The API's job runner can be writing to this same fixture database.
    // Reserve the write lock once so the dashboard never sees a partial seed.
    db.exec('PRAGMA busy_timeout = 8000; BEGIN IMMEDIATE;');
    const { id } = db.prepare("SELECT id FROM pcs_control_points WHERE company_id=? AND code='CP-ENG-01'").get(company.id);
    const project = code => Number(db.prepare("INSERT INTO org_projects(company_id,code,name,type) VALUES (?,?,?,'ROAD')").run(company.id, code, code + ' works').lastInsertRowid);
    const first = project('NORTH');
    const second = project('SOUTH');
    const exception = db.prepare(`INSERT INTO pcs_exceptions(company_id,control_id,control_code,exception_no,entity,entity_id,project_id,status,raised_by,reason_code,justification,value_at_risk,created_at,emergency,regularise_by)
      VALUES (?,?,'CP-ENG-01',?,'sample_doc',?,?,?,'maker','ONE_TIME','Synthetic inspection delay',125000,strftime('%Y-%m-%dT12:00:00Z','now',?),?,?)`);
    for (const [n, p, status, days, late] of [[1,first,'PENDING',-45,true],[2,first,'DRAFT',-2,false],[3,second,'APPROVED',-5,false]]) {
      exception.run(company.id,id,'EXC-0'+n,String(n),p,status,days+' days',Number(late),late ? '2020-01-01T00:00:00Z' : null);
    }
    db.prepare(`INSERT INTO pcs_check_results(company_id,control_id,control_code,entity,entity_id,result,mode,user_id,project_id,value_at_risk)
      VALUES (?,?,'CP-ENG-01','sample_doc','1','WARN','WARN','maker',?,125000)`).run(company.id,id,first);
    db.exec('COMMIT');
    return { company, first };
  } finally { db.close(); }
}
test('P086 auditor sees active exposure, charts and rollout through menu and direct entry', async ({ page, request }, info) => {
  const { company } = await fixture(request, info);
  await page.addInitScript(id => localStorage.setItem('erp.dev.identity', JSON.stringify(id)), company.identity('AUD','auditor'));
  await page.goto(path);
  await expect(page.getByTestId('cd-open')).toHaveText('2');
  await expect(page.getByTestId('cd-emergency')).toHaveText('1');
  await expect(page.getByTestId('cd-rollout')).toContainText('Observe');
  await expect(page.getByRole('region', { name: 'Top failing controls' })).toContainText('CP-ENG-01');
  await page.screenshot({ path: evidence('docs/erp/screenshots/p086/' + info.project.name + '.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await expect((await menu(page)).locator('a[href="/controls/dashboard"]')).toHaveCount(1);
});

test('P086 project and period reconcile with register, chart table and downloads', async ({ page, context, request }, info) => {
  const { company, first } = await fixture(request, info);
  await page.addInitScript(id => localStorage.setItem('erp.dev.identity', JSON.stringify(id)), company.identity('AUD','auditor'));
  await page.goto(path);
  const search = page.getByRole('search', { name: 'Filter the dashboard' });
  await search.locator('select').first().selectOption(String(first));
  await search.locator('select').nth(1).selectOption('30');
  await expect(page.getByTestId('cd-open')).toHaveText('1');
  await expect(page.getByTestId('cd-oldest')).toContainText(/44|45/);
  const trend = page.locator('figure').first();
  await trend.getByRole('button', { name: 'Show as table' }).click();
  await expect(trend.locator('tbody tr')).toHaveCount(1);
  await expect(trend.locator('tbody td').last()).toHaveText('1');
  const save = async (name, filename) => {
    const pending = page.waitForEvent('download');
    await trend.getByRole('button', { name, exact: true }).click();
    const file = await pending;
    expect(file.suggestedFilename()).toBe(filename);
    return readFile(await file.path());
  };
  expect((await save('CSV', 'exceptions-by-week.csv')).toString()).toContain('Exceptions raised');
  await trend.getByRole('button', { name: 'Show as chart' }).click();
  expect((await save('PNG', 'exceptions-by-week.png')).subarray(1,4).toString()).toBe('PNG');
  await context.setOffline(true);
  await expect(page.getByText('Offline. Showing the last loaded dashboard.')).toBeVisible();
  await context.setOffline(false);
  for (const metric of ['cd-open', 'cd-emergency', 'cd-pending']) {
    const link = page.getByTestId(metric).locator('xpath=ancestor::a');
    await link.focus();
    expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await link.press('Enter');
    await expect(page.getByTestId('ex-totals')).toContainText('1 exception');
    await expect(page.getByRole('link', { name: 'EXC-01' })).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('cd-open')).toHaveText('1');
    await expect(search.locator('select').nth(1)).toHaveValue('30');
  }
});

test('P086 empty dashboard, denied requester and disabled company flag', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P86GATE', info);
  await page.addInitScript(id => {
    if (!localStorage.getItem('erp.dev.identity')) localStorage.setItem('erp.dev.identity', JSON.stringify(id));
  }, company.identity('PM','approver'));
  await page.goto(path);
  await expect(page.getByTestId('cd-open')).toHaveText('0');
  await expect(page.getByRole('heading', { name: /No exception in this period/i })).toBeVisible();
  await page.evaluate(id => localStorage.setItem('erp.dev.identity', JSON.stringify(id)), company.identity('SK','unrelated'));
  await page.reload();
  await expect(page.getByTestId('cd-tiles')).toHaveCount(0);
  await expect((await menu(page)).locator('a[href="/controls/dashboard"]')).toHaveCount(0);
  expect((await request.get('/api/v1/pcs/dashboard', { headers: company.headers('SK','unrelated') })).status()).toBe(403);
  const off = await request.patch('/api/v1/core/feature-flags/ff.eng.p0404', { headers: company.headers(), data: {
    scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Verify dashboard entry',
  } });
  expect(off.ok()).toBeTruthy();
  await page.evaluate(id => localStorage.setItem('erp.dev.identity', JSON.stringify(id)), company.identity('PD','maker'));
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/controls/dashboard"]')).toHaveCount(0);
});

test('P086 failed refresh recovers without showing another period or a false zero', async ({ page, request }, info) => {
  const { company } = await fixture(request, info);
  await page.addInitScript(id => localStorage.setItem('erp.dev.identity', JSON.stringify(id)), company.identity('PD','maker'));
  await page.goto(path);
  await expect(page.getByTestId('cd-open')).toHaveText('2');
  await page.route('**/pcs/dashboard?days=180', route => route.fulfill({ status: 503, json: {
    error: { code: 'UNAVAILABLE', message: 'Dashboard temporarily unavailable', correlationId: 'dashboard-retry' },
  } }));
  await page.getByRole('search', { name: 'Filter the dashboard' }).locator('select').nth(1).selectOption('180');
  await expect(page.getByTestId('cd-tiles')).toHaveCount(0);
  await expect(page.getByTestId('error-state')).toContainText('Dashboard temporarily unavailable');
  await page.unroute('**/pcs/dashboard?days=180');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('cd-open')).toHaveText('2');
  const source = await readFile('node_modules/axe-core/axe.min.js', 'utf8');
  await page.evaluate(source);
  const findings = await page.evaluate(async () => {
    const result = await window.axe.run(document.querySelector('main'), { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa'] } });
    return result.violations.filter(v => ['serious','critical'].includes(v.impact)).map(v => v.id);
  });
  expect(findings).toEqual([]);
});
