import { test, expect } from '@playwright/test';
import { trackPageRequests } from './page-requests.js';
import { DatabaseSync } from 'node:sqlite';

// Development-header mode (port 3100). Work Chat packs, each with its flag on for its own company:
// PACK-40/43 a message written offline waits in the outbox under a connection banner and is sent once, after the connection returns;
// PACK-41 an approval step is decided from the record card in a conversation, and the conversation shows the decision;
// PACK-42 a voice note is recorded (the browser's fake microphone) and sent as one Opus recording, on the phone profile as well.
const H = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}` });
const api = async (request, c, roles, user, method, path, data) => {
  const res = await request[method](`/api/v1${path}`, { headers: H(roles, c, user), data });
  expect(res.status(), `${method} ${path}: ${await res.text()}`).toBeLessThan(300);
  return (await res.json()).data;
};
function people(c, list) {
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  for (const [name, roles, display] of list) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, name, display, JSON.stringify(roles), `${name}@example.com`);
  db.close();
}
async function company(request, code, flags) {
  const c = (await api(request, 1, 'SYSADM', 'e2e-setup', 'post', '/iam/org/companies', { code, legalName: `${code} Infra Pvt Ltd`, shortName: code })).id;
  for (const f of flags) {
    const r = await request.patch(`/api/v1/core/feature-flags/${f}`, { headers: H('SYSADM', c, 'e2e-setup'), data: { scope: { level: 'company', companyId: c }, enabled: true, reason: `e2e: ${f}` } });
    expect(r.status(), await r.text()).toBeLessThan(300);
  }
  return c;
}
const open = async (browser, info, c, roles, user, path) => {
  const { baseURL, viewport, hasTouch } = info.project.use;
  const context = await browser.newContext({ baseURL, viewport, hasTouch, permissions: ['microphone'] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user, roles, company: String(c) });
  const settled = trackPageRequests(page, { dataOnly: true });
  await page.goto(path);
  return { page, context, errors, settled };
};
test.afterEach(async ({ browser }) => { for (const ctx of browser.contexts()) await ctx.close(); });
const tagOf = (info) => (info.project.name === 'mobile' ? 'M' : 'D');

test('PACK-40 PACK-43 a message written offline waits under the connection banner and is sent once when the connection returns', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const tag = tagOf(info);
  const c = await company(request, `P40${tag}`, ['ff.msg.pack40', 'ff.msg.pack43']);
  const a = `p40a${tag.toLowerCase()}`; const b = `p40b${tag.toLowerCase()}`;
  people(c, [[a, ['PM'], 'Asha Planner'], [b, ['SE'], 'Bala Engineer']]);
  const { id } = await api(request, c, 'PM', a, 'post', '/msg/conversations', { type: 'DIRECT', members: [b] });
  const { page, context, errors, settled } = await open(browser, info, c, 'PM', a, `/collab/messages?c=${id}`);
  await expect(page.getByTestId('composer')).toBeVisible();
  // Let the initial thread fetch and connection setup finish before disconnecting.
  await expect.poll(settled, { timeout: 20_000 }).toEqual([]);
  // A quota failure while offline puts this message into the in-memory fallback.
  await page.evaluate(() => {
    const persist = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('erp.msg.outbox.') && !navigator.onLine) throw new DOMException('Storage full', 'QuotaExceededError');
      return persist.call(this, key, value);
    };
  });
  await context.setOffline(true);
  await expect(page.getByTestId('msg-connection')).toHaveAttribute('data-state', 'offline');
  await page.getByTestId('compose-input').fill('Pour postponed to Monday');
  await page.getByTestId('compose-send').click();
  await expect(page.getByTestId('msg-pending')).toHaveAttribute('data-state', 'WAITING');
  await expect(page.getByTestId('msg-connection')).toContainText('1 message waits');
  await context.setOffline(false);
  await expect(page.getByTestId('msg-pending')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('msg').filter({ hasText: 'Pour postponed to Monday' })).toHaveCount(1);
  const list = await api(request, c, 'SE', b, 'get', `/msg/conversations/${id}/messages`);
  expect(list.rows.filter((m) => m.body === 'Pour postponed to Monday')).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('PACK-41 an approval step is decided from the record card in a conversation, through the workflow engine', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const tag = tagOf(info);
  const c = await company(request, `P41${tag}`, ['ff.msg.pack41']);
  const pd = `p41d${tag.toLowerCase()}`; const pm = `p41m${tag.toLowerCase()}`;
  people(c, [[pd, ['PD'], 'Dev Director'], [pm, ['PM'], 'Mala Manager']]);
  const project = await api(request, c, 'PM', pm, 'post', '/iam/org/projects', { code: `P41${tag}`, name: 'Flyover', type: 'ROAD' });
  const doc = await api(request, c, 'PD', pd, 'post', '/eng/sample-docs', { title: 'Shuttering plates', amount: '250000.00', projectId: project.id });
  await api(request, c, 'PD', pd, 'post', `/eng/sample-docs/${doc.id}/submit`, {});
  const { id } = await api(request, c, 'PD', pd, 'post', '/msg/conversations', { type: 'DIRECT', members: [pm] });
  await api(request, c, 'PD', pd, 'post', `/msg/conversations/${id}/messages`, { body: 'Please approve the plates', recordLinks: [{ entity: 'sample_doc', id: String(doc.id) }] });
  const { page, errors } = await open(browser, info, c, 'PM', pm, `/collab/messages?c=${id}`);
  const card = page.getByTestId('msg').getByTestId('record-card-approval');
  await expect(card.getByTestId('card-approve')).toBeVisible();
  await card.getByTestId('card-approve').click();
  await expect(card.getByTestId('card-decided')).toBeVisible();
  await expect(page.getByTestId('msg-system').filter({ hasText: 'approved' })).toBeVisible();
  const wf = await api(request, c, 'PD', pd, 'get', `/workflow/documents/ENG_SAMPLE_DOC/${doc.id}`);
  expect(wf.history.some((h) => h.event === 'APPROVED' && h.actor === pm)).toBe(true);
  expect(errors).toEqual([]);
});

test('PACK-42 a voice note is recorded with the microphone and sent as one Opus recording', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const tag = tagOf(info);
  const c = await company(request, `P42${tag}`, ['ff.msg.pack42']);
  const a = `p42a${tag.toLowerCase()}`; const b = `p42b${tag.toLowerCase()}`;
  people(c, [[a, ['SE'], 'Ravi Engineer'], [b, ['PM'], 'Uma Manager']]);
  const { id } = await api(request, c, 'SE', a, 'post', '/msg/conversations', { type: 'DIRECT', members: [b] });
  const { page, errors } = await open(browser, info, c, 'SE', a, `/collab/messages?c=${id}`);
  const mic = page.getByRole('button', { name: 'Record a voice note' });
  await expect(mic).toBeVisible();
  await mic.click();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await expect(page.getByRole('list', { name: 'Attached' })).toContainText(/voice-\d+\.(webm|ogg|m4a)/);
  await page.getByTestId('compose-send').click();
  await expect(page.getByTestId('msg').filter({ has: page.locator('.msg-voice, audio, [data-testid^="voice"]') }).first()).toBeAttached();
  const sent = (await api(request, c, 'PM', b, 'get', `/msg/conversations/${id}/messages`)).rows.at(-1);
  expect(sent.kind).toBe('VOICE');
  expect(sent.attachments[0].name).toMatch(/\.(webm|ogg)$/);
  expect(errors).toEqual([]);
});
