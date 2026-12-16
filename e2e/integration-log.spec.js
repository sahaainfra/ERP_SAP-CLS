import { expect, test } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { menu, openSecondaryActions } from './shell-helpers.js';
import { evidence } from './output.js';

test.use({ serviceWorkers: 'block' });
const path = '/admin/integrations/log';
const api = '/api/v1/core/integration-logs';

async function enter(page, co, role, url = path) {
  await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), co.identity(role));
  await page.goto(url);
}

function seed(co) {
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite');
  const code = 'mail.' + co.id;
  try {
    db.exec('PRAGMA busy_timeout=8000');
    const connector = db.prepare("INSERT INTO core_connectors(company_id,code,name,type,provider,created_by) VALUES(?,?,'Fixture','email','sandbox','fixture')").run(co.id, code).lastInsertRowid;
    const insert = db.prepare("INSERT INTO core_integration_logs(company_id,connector_id,direction,operation,status,http_status,duration_ms,attempts,correlation_id,error,created_at,request_redacted) VALUES(?,?,'outbound','send',?,503,?,2,?,'Retry, later',?,'[redacted]')");
    let id;
    for (let n = 0; n < 26; n++) {
      id = insert.run(co.id, connector, 'failure', n, 'ref-' + n, n === 25 ? '2026-12-01T23:59:59.999Z' : '2026-12-01T00:00:00.000Z').lastInsertRowid;
    }
    insert.run(co.id, connector, 'failure', 99, 'ref-before', '2026-11-30T23:59:59.999Z');
    insert.run(co.id, connector, 'failure', 99, 'ref-after', '2026-12-02T00:00:00.000Z');
    insert.run(co.id, connector, 'success', 99, 'ref-success', '2026-12-01T12:00:00.000Z');
    return { id: Number(id), code };
  } finally { db.close(); }
}

test('filtered pages, audited CSV, redacted detail, and Back agree with company records', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P018', info);
  const fixture = seed(co);
  const other = await isolatedCompany(request, 'P018X', info);
  const outside = seed(other);
  expect((await request.get(api + '/' + outside.id, { headers: co.headers() })).status()).toBe(404);
  await enter(page, co, 'SYSADM', '/admin/about');
  await (await menu(page)).getByRole('link', { name: 'Integration Log', exact: true }).click();
  const trigger = page.getByRole('button', { name: /^Filters/ });
  await expect(page.getByRole('heading', { name: 'Integration Log', exact: true })).toBeVisible();
  const phone = page.viewportSize().width < 768;
  if (phone) { await trigger.focus(); await page.keyboard.press('Enter'); }
  await page.getByLabel('Connector', { exact: true }).selectOption(fixture.code);
  await page.getByLabel('Direction', { exact: true }).selectOption('outbound');
  await page.getByLabel('Status', { exact: true }).selectOption('failure');
  await page.getByLabel('From (UTC)').fill('2026-12-01');
  await page.getByLabel('To (UTC)').fill('2026-12-01');
  await page.getByLabel('Sort by').selectOption('duration_ms');
  if (phone) {
    await page.screenshot({ path: evidence('docs/erp/screenshots/p018/mobile-sheet.png') });
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  }
  await page.getByRole('searchbox').fill('ref-');
  await expect(page.getByText('26 calls, page 1 of 2')).toBeVisible();
  const first = await request.get(api, { headers: co.headers(), params: Object.fromEntries(new URL(page.url()).searchParams) });
  expect(first.ok()).toBe(true);
  const data = (await first.json()).data;
  expect(data).toHaveLength(25);
  await expect(page.locator('tbody tr td[data-label="Correlation ID"]')).toHaveText(data.map(r => r.correlationId));
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('26 calls, page 2 of 2')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  const row = page.getByTestId('log-' + fixture.id);
  await expect(row).toContainText('ref-25');
  const listUrl = page.url();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p018/' + info.project.name + '-filtered.png') });
  await openSecondaryActions(page);
  const download = page.waitForEvent('download');
  const audit = page.waitForRequest(req => req.url().endsWith('/core/audit/export-log') && req.method() === 'POST');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const csv = await download;
  expect(csv.suggestedFilename()).toBe('integration-log.csv');
  expect(await readFile(await csv.path(), 'utf8')).toBe('Time (IST),Connector,Direction,Operation,Status,HTTP,Duration ms,Attempts,Correlation ID,Error\r\n02-Dec-2026 05:29,' + fixture.code + ',outbound,send,failure,503,25,2,ref-25,"Retry, later"\r\n');
  expect((await audit).postDataJSON()).toMatchObject({ rows: 1, sensitive: true, filters: Object.fromEntries(new URL(listUrl).searchParams) });
  const details = row.getByRole('button');
  expect((await details.boundingBox()).height).toBeGreaterThanOrEqual(44);
  const entry = '**/core/integration-logs/' + fixture.id;
  await page.route(entry, route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Detail temporarily unavailable', correlationId: 'p018-detail' } } }));
  await details.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('alert')).toContainText('p018-detail');
  await page.unroute(entry);
  await dialog.getByRole('button', { name: /retry|try again/i }).click();
  await expect(page.getByTestId('log-detail')).toContainText('[redacted]');
  await expect(page).toHaveURL(new RegExp('entry=' + fixture.id));
  await page.goBack();
  await expect(page).toHaveURL(listUrl);
  await expect(details).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goForward();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(listUrl);
  await page.goto(listUrl.replace('page=2', 'page=99'));
  await expect(page.getByText('26 calls, page 2 of 2')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('new filters suppress stale exports and support retry and empty states', async ({ page, request }) => {
  const co = await isolatedCompany(request, 'P018E', test.info());
  await enter(page, co, 'ITADM');
  await expect(page.getByText('No call has been made to an outside service yet.')).toBeVisible();
  seed(co);
  await page.reload();
  const button = page.getByRole('button', { name: 'Export CSV' });
  await openSecondaryActions(page);
  await expect(button).toBeEnabled();
  if (page.viewportSize().width < 600) await page.keyboard.press('Escape');
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/core/integration-logs?**', async route => {
    await gate;
    await route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Temporary failure', correlationId: 'p018-retry' } } });
  });
  await page.getByRole('searchbox').fill('missing');
  try {
    await openSecondaryActions(page);
    await expect(button).toBeDisabled();
    await expect(page.locator('tbody tr')).toHaveCount(0);
  } finally { release(); }
  if (page.viewportSize().width < 600) await page.keyboard.press('Escape');
  await expect(page.getByRole('alert')).toContainText('p018-retry');
  await page.unroute('**/core/integration-logs?**');
  await page.getByRole('button', { name: /retry|try again/i }).click();
  await expect(page.getByText('Nothing matches those filters.')).toBeVisible();
  await openSecondaryActions(page);
  await expect(button).toBeDisabled();
});

test('log route and menu enforce permission and company flag', async ({ page, context, request }, info) => {
  const co = await isolatedCompany(request, 'P018R', info);
  await enter(page, co, 'PM');
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(page)).getByRole('link', { name: 'Integration Log', exact: true })).toHaveCount(0);
  const flag = await request.patch('/api/v1/core/feature-flags/ff.core.p0108', { headers: co.headers(), data: { scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Fixture flag check' } });
  expect(flag.ok()).toBe(true);
  const admin = await context.newPage();
  await enter(admin, co, 'SYSADM');
  await expect(admin.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(admin)).getByRole('link', { name: 'Integration Log', exact: true })).toHaveCount(0);
});
