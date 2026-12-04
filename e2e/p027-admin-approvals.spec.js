import { expect, test } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/admin/approvals';
test.use({ serviceWorkers: 'block' });

async function ask(request, co, code) {
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite');
  let id;
  try {
    db.exec('PRAGMA busy_timeout=8000');
    id = Number(db.prepare(`INSERT INTO core_schedules(code, company_id, description, cron, job_type, enabled)
      VALUES(?, ?, 'Synthetic check', '0 3 * * *', 'core.housekeeping', 0)`).run(code + co.id, co.id).lastInsertRowid);
  } finally { db.close(); }
  const res = await request.post('/api/v1/core/schedules/' + id + '/change-requests', {
    headers: co.headers('ITADM', 'maker'), data: { changes: { enabled: true }, reason: 'Enable synthetic check' },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await res.json()).data;
}

async function open(page, co, role = 'SYSADM', user = 'reviewer') {
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), co.identity(role, user));
  await page.goto(path);
}

test('P027 rejection needs a real comment and recovers from a failed decision', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P027', info);
  const change = await ask(request, co, 'fixture.reject_');
  await open(page, co);
  const card = page.getByTestId('request-' + change.id);
  const reject = card.getByRole('button', { name: /^Reject / });
  const comment = card.getByRole('textbox');
  await expect(reject).toBeVisible();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p027/inbox-' + info.project.name + '.png'), fullPage: true });
  const endpoint = '**/change-requests/' + change.id + '/act';
  const writes = [];
  page.on('request', r => { if (r.url().endsWith('/' + change.id + '/act')) writes.push(r.postDataJSON()); });
  await comment.fill('   ');
  await reject.click();
  await expect(comment).toHaveAttribute('aria-invalid', 'true');
  await expect(comment).toBeFocused();
  expect(writes).toEqual([]);
  await comment.fill('Schedule requires revision');
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  await page.route(endpoint, async route => {
    await wait;
    await route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Decision temporarily unavailable', correlationId: 'p027-retry' } } });
  });
  await reject.click();
  try { await expect(reject).toBeDisabled(); } finally { release(); }
  await expect(page.getByRole('alert').filter({ hasText: 'p027-retry' })).toBeVisible();
  await expect(comment).toHaveValue('Schedule requires revision');
  await page.unroute(endpoint);
  await reject.click();
  await expect(card).toHaveCount(0);
  expect(writes.at(-1)).toEqual({ action: 'reject', version: change.version, comment: 'Schedule requires revision' });
  const saved = await request.get('/api/v1/core/change-requests/' + change.id, { headers: co.headers() });
  const decision = (await saved.json()).data;
  expect(decision.status).toBe('REJECTED');
  expect(decision.steps).toMatchObject([{ decision: 'REJECTED', comment: 'Schedule requires revision', decidedBy: 'reviewer' }]);
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite', { readOnly: true });
  try {
    const audit = db.prepare("SELECT reason FROM core_audit_log WHERE entity = 'core_change_requests' AND entity_id = ? AND action = 'rejected'").all(String(change.id));
    expect(audit).toEqual([{ reason: 'Schedule requires revision' }]);
    const events = db.prepare("SELECT COUNT(*) AS n FROM core_outbox WHERE event_type = 'core.change_request.rejected' AND aggregate_id = ?").get(String(change.id));
    expect(events.n).toBe(1);
  } finally { db.close(); }
  await expect(page.getByRole('heading', { name: 'Nothing is waiting' })).toBeVisible();
});

test('P027 scope, approval, menu and direct access', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P027S', info);
  const other = await isolatedCompany(request, 'P027X', info);
  const change = await ask(request, co, 'fixture.approve_');
  const hidden = await ask(request, other, 'fixture.foreign_');
  for (const [role, user, state] of [['ITADM', 'maker', 'maker'], ['PM', 'viewer', 'no-permission'], ['SYSADM', 'reviewer', 'allowed'], ['SYSADM', 'reviewer', 'flag-off']]) {
    if (state === 'flag-off') {
      const res = await request.patch('/api/v1/core/feature-flags/ff.core.p0106', { headers: co.headers(), data: {
        scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Verify approvals access',
      } });
      expect(res.ok()).toBeTruthy();
    }
    const tab = await page.context().newPage();
    await open(tab, co, role, user);
    const card = tab.getByTestId('request-' + change.id);
    if (state === 'maker') {
      await expect(card).toContainText('You raised this request');
      await expect(card.getByRole('button')).toHaveCount(0);
    } else if (state === 'allowed') {
      await expect(card).toBeVisible();
      await expect(tab.getByTestId('request-' + hidden.id)).toHaveCount(0);
      await expect(tab.getByText(/1 request.*Page 1/i)).toBeVisible();
      const details = card.locator('summary');
      expect((await details.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await details.press('Enter');
      await expect(card.locator('pre')).toContainText('enabled');
      expect(await tab.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await card.getByRole('button', { name: /^Approve / }).click();
      await expect(tab.getByRole('heading', { name: 'Nothing is waiting' })).toBeVisible();
      const saved = await request.get('/api/v1/core/change-requests/' + change.id, { headers: co.headers() });
      expect((await saved.json()).data.status).toBe('APPROVED');
    } else { await expect(tab.getByTestId(state)).toBeVisible(); }
    await expect((await menu(tab)).locator('a[href="' + path + '"]')).toHaveCount(['maker', 'allowed'].includes(state) ? 1 : 0);
    await tab.close();
  }
});

test('P027 all pending requests are reachable and deciding the last row restores valid bounds', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P027P', info);
  const oldest = await ask(request, co, 'fixture.last_');
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite');
  try {
    db.exec('PRAGMA busy_timeout=8000');
    const insert = db.prepare(`INSERT INTO core_change_requests
      (company_id, type, title, target_type, target_id, payload_json, reason, chain_json, requested_by, created_at)
      SELECT company_id, type, ?, target_type, target_id, payload_json, reason, chain_json, requested_by, ?
      FROM core_change_requests WHERE id = ?`);
    for (let i = 0; i < 100; i++) insert.run('Pending check ' + i, i % 2 ? '2026-03-31T18:29:59Z' : '2026-03-31T18:30:00Z', oldest.id);
  } finally { db.close(); }
  await open(page, co);
  const cards = page.getByRole('list', { name: 'Requests waiting for a decision' }).getByRole('listitem');
  await expect(cards).toHaveCount(100);
  await expect(cards.nth(0)).toContainText('31-Mar-2026 23:59');
  await expect(cards.nth(1)).toContainText('01-Apr-2026 00:00');
  await expect(page.getByText('101 requests, page 1 of 2')).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(cards).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await cards.getByRole('button', { name: /^Approve / }).click();
  await expect(page.getByText('100 requests, page 1 of 1')).toBeVisible();
  await expect(cards).toHaveCount(100);
});
