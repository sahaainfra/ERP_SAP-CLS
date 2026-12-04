import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

test.use({ serviceWorkers: 'block' });
const path = '/admin/operations/dead-letters';
const api = '/api/v1/core/events/dlq';

function database() {
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout=8000');
  return db;
}

function seed(co, count) {
  const db = database();
  try {
    const payload = JSON.stringify({ companyId: co.id, data: { result: 'sample', password: randomUUID() } });
    const outbox = db.prepare("INSERT INTO core_outbox(event_type,aggregate_id,payload,published_at) VALUES('core.sample','1',?,CURRENT_TIMESTAMP)").run(payload);
    const insert = db.prepare(`INSERT INTO core_inbox(consumer,event_id,outbox_id,event_type,company_id,status,attempts,next_attempt_at,last_error,created_at)
      VALUES(?,?,?,'core.sample',?,?,3,'2099-01-01','Retry, later',?)`);
    const ids = [];
    for (let n = 0; n < count; n++) {
      ids.push(Number(insert.run('example.delivery', 'sample-' + co.id + '-' + n, outbox.lastInsertRowid, co.id, 'DEAD', n === 0 ? '2026-11-30T00:00:00Z' : '2026-12-01T00:00:00Z').lastInsertRowid));
    }
    if (ids.length > 2) db.prepare('UPDATE core_inbox SET updated_at=? WHERE id=?').run('2026-12-02T00:00:00Z', ids[2]);
    insert.run('other.consumer', 'other-' + co.id, outbox.lastInsertRowid, co.id, 'DEAD', '2026-12-01T00:00:00Z');
    insert.run('example.delivery', 'discarded-' + co.id, outbox.lastInsertRowid, co.id, 'DISCARDED', '2026-12-01T00:00:00Z');
    return ids;
  } finally { db.close(); }
}

async function enter(page, co, role, url = path) {
  await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), co.identity(role));
  await page.goto(url);
}

test('SYSADM filters and exports the exact page and restores the masked payload with browser history', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P019', info);
  const ids = seed(co, 26);
  seed(await isolatedCompany(request, 'P019X', info), 1);
  await enter(page, co, 'SYSADM', '/admin/about');
  await (await menu(page)).getByRole('link', { name: 'Dead Letters', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dead-Letter Queue' })).toBeVisible();
  const phone = page.viewportSize().width < 768;
  const filter = page.getByRole('button', { name: 'Filters', exact: true });
  if (phone) await filter.click();
  await page.getByRole('searchbox', { name: 'Consumer' }).fill('example.delivery');
  await page.getByRole('combobox', { name: /Sort by/ }).selectOption('-updatedAt');
  if (phone) {
    await page.screenshot({ path: evidence('docs/erp/screenshots/p019/mobile-sheet.png') });
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(filter).toBeFocused();
  }
  await expect(page.getByText('26 events, page 1 of 2')).toBeVisible();
  const list = await (await request.get(api + '?filter[consumer]=example.delivery&sort=-updatedAt', { headers: co.headers() })).json();
  expect(list.data.map(r => r.id)).toEqual([ids[2], ...ids.slice(3).reverse(), ids[1]]);
  await expect(page.locator('tbody tr')).toHaveCount(25);
  expect(await page.locator('tbody tr').evaluateAll(rows => rows.map(row => row.dataset.testid))).toEqual(list.data.map(r => 'letter-' + r.id));
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const row = page.getByTestId('letter-' + ids[0]);
  await expect(row).toContainText('View only');
  await expect(page.getByRole('button', { name: /Discard the event/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  const listUrl = page.url();
  const summary = row.locator('summary');
  await summary.focus();
  await summary.press('Enter');
  await expect(row.locator('pre')).toContainText('"password": "***"');
  await expect(page).toHaveURL(new RegExp('entry=' + ids[0]));
  await page.goBack();
  await expect(page).toHaveURL(listUrl);
  await expect(row.locator('pre')).toBeHidden();
  await expect(summary).toBeFocused();
  await page.goForward();
  await expect(row.locator('pre')).toBeVisible();
  await page.goBack();
  expect((await summary.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p019/after-' + info.project.name + '.png') });
  const pending = page.waitForEvent('download');
  const audit = page.waitForRequest(req => req.url().endsWith('/core/audit/export-log') && req.method() === 'POST');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const csv = await pending;
  expect(csv.suggestedFilename()).toBe('dead-letters.csv');
  expect(await readFile(await csv.path(), 'utf8')).toBe('Consumer,Event type,Event ID,Status,Attempts,Last error,Updated (IST)\r\nexample.delivery,core.sample,sample-' + co.id + '-0,DEAD,3,"Retry, later",30-Nov-2026 05:30\r\n');
  expect((await audit).postDataJSON()).toMatchObject({ rows: 1, sensitive: true, filters: Object.fromEntries(new URL(listUrl).searchParams) });
  const overshoot = new URL(listUrl);
  overshoot.searchParams.set('page', '99');
  await page.goto(overshoot.href);
  await expect(page).toHaveURL(listUrl);
  await expect(row).toBeVisible();
});

test('ITADM can discard and re-drive with a reason, audit and outbox event', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P019A', info);
  const ids = seed(co, 2);
  await enter(page, co, 'ITADM');
  for (const [index, label, action, eventType] of [[0, 'Discard', 'discard', 'core.event.discarded'], [1, 'Re-drive', 'redrive', 'core.event.redriven']]) {
    const row = page.getByTestId('letter-' + ids[index]);
    await row.getByRole('button', { name: label + ' the event for example.delivery', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(/Reason/).fill('Verified fixture resolution');
    await dialog.getByRole('button', { name: label, exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(row).toHaveCount(0);
    const db = database();
    try {
      expect(db.prepare('SELECT reason FROM core_audit_log WHERE entity=? AND entity_id=? AND action=?').get('core_inbox', String(ids[index]), action)?.reason).toBe('Verified fixture resolution');
      expect(db.prepare('SELECT COUNT(*) AS n FROM core_outbox WHERE event_type=? AND aggregate_id=?').get(eventType, String(ids[index])).n).toBe(1);
    } finally { db.close(); }
  }
});

test('read failures recover and empty, denied and disabled companies see the correct state', async ({ page, request, context }, info) => {
  const co = await isolatedCompany(request, 'P019E', info);
  seed(co, 1);
  await enter(page, co, 'SYSADM');
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeEnabled();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/core/events/dlq?**', async route => {
    await gate;
    return route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Temporary failure', correlationId: 'p019-retry' } } });
  });
  const phone = page.viewportSize().width < 768;
  if (phone) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByTestId('dlq-status').selectOption('PENDING');
  if (phone) await page.getByRole('button', { name: 'Done' }).click();
  try {
    await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
    await expect(page.locator('tbody tr')).toHaveCount(0);
  } finally { release(); }
  await expect(page.getByRole('alert')).toContainText('p019-retry');
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  await page.unroute('**/core/events/dlq?**');
  await page.getByRole('button', { name: /retry|try again/i }).click();
  await expect(page.getByRole('heading', { name: 'Nothing here' })).toBeVisible();
  const denied = await context.newPage();
  await enter(denied, co, 'PM');
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).getByRole('link', { name: 'Dead Letters', exact: true })).toHaveCount(0);
  const flag = await request.patch('/api/v1/core/feature-flags/ff.core.p0104', { headers: co.headers(), data: { scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Fixture flag check' } });
  expect(flag.ok()).toBe(true);
  const disabled = await context.newPage();
  await enter(disabled, co, 'SYSADM');
  await expect(disabled.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(disabled)).getByRole('link', { name: 'Dead Letters', exact: true })).toHaveCount(0);
});
