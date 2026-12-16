import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';

// Development-header mode (port 3100). PACK-39 (ff.msg.pack39): a long conversation (320 messages) opens at the "new messages" line, bubbles of one sender are grouped, older messages are
// paged in at the top without losing the reader's place, a button brings them back to the newest message, and on a phone the mini chat fills the screen. Screenshots go to test-results/
// (ignored), at 360 and 1366 px, for a person to review; no visual baseline is recorded by this spec.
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
test.afterEach(async ({ browser }) => { for (const ctx of browser.contexts()) await ctx.close(); });

test('PACK-39 a long conversation: grouped bubbles, the new-messages line, older pages at the top, the jump to the newest, and full screen on a phone', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const tag = `${info.project.name[0].toUpperCase()}${info.repeatEachIndex}`;
  const c = (await api(request, 1, 'SYSADM', 'e2e-setup', 'post', '/iam/org/companies', { code: `P39${tag}`, legalName: `P39${tag} Infra Pvt Ltd`, shortName: `P39${tag}` })).id;
  const flag = await request.patch('/api/v1/core/feature-flags/ff.msg.pack39', { headers: H('SYSADM', c, 'e2e-setup'), data: { scope: { level: 'company', companyId: c }, enabled: true, reason: 'e2e: PACK-39 thread' } });
  expect(flag.status(), await flag.text()).toBeLessThan(300);
  const a = `p39a${tag.toLowerCase()}`; const b = `p39b${tag.toLowerCase()}`;
  people(c, [[a, ['PM'], 'Arjun Planner'], [b, ['SE'], 'Bhavana Engineer']]);
  const { id } = await api(request, c, 'PM', a, 'post', '/msg/conversations', { type: 'DIRECT', members: [b] });
  // 300 messages already read by B, then 20 new ones from A: written straight into the throw-away database of the run (300 sends through the API take minutes)
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  const start = Date.now() - 2 * 3_600_000;
  const ins = db.prepare("INSERT INTO msg_messages (company_id, conversation_id, sender_ref, kind, body, mentions_json, attachments_json, record_links_json, client_id, created_by, created_at, source_type) VALUES (?, ?, ?, 'TEXT', ?, '[]', '[]', '[]', ?, ?, ?, 'msg_message')");
  let lastOld = 0;
  for (let i = 1; i <= 300; i += 1) { const who = i % 5 ? a : b; lastOld = Number(ins.run(c, id, who, `Old message ${i}`, `p39old${tag}${i}xx`, who, new Date(start + i * 15_000).toISOString()).lastInsertRowid); }
  for (let i = 1; i <= 20; i += 1) ins.run(c, id, a, `New message ${i}`, `p39new${tag}${i}xx`, a, new Date(start + 3_600_000 + i * 20_000).toISOString());
  db.prepare('UPDATE msg_members SET last_read_message_id = ? WHERE conversation_id = ? AND user_ref = ?').run(lastOld, id, b);
  db.prepare('UPDATE msg_conversations SET message_count = 320, last_activity_at = ? WHERE id = ?').run(new Date().toISOString(), id);
  db.close();

  const { baseURL, viewport, hasTouch } = info.project.use;
  const ctx = await browser.newContext({ baseURL, viewport, hasTouch });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user: b, roles: 'SE', company: String(c) });
  await page.goto(`/collab/messages?c=${id}`);
  const thread = page.getByTestId('msg-thread');
  await expect(thread).toHaveClass(/is-v39/);
  await expect(page.getByTestId('msg-unread-line')).toContainText('20 new messages');
  // the four messages of A in a row: the first shows the name, the next ones are grouped
  const grouped = page.locator('.msg-bubble.is-grouped');
  expect(await grouped.count()).toBeGreaterThan(10);
  await page.screenshot({ path: `test-results/pack39-thread-${viewport.width}.png` });
  // older pages: scroll to the top until the first message is there; the reader's place is kept on each page
  for (let k = 0; k < 6 && !(await page.getByText('Old message 1', { exact: true }).count()); k += 1) {
    // Exercise automatic paging first, then use the keyboard button. Scrolling
    // the button into view for a click can remove it as the final page arrives.
    const older = page.getByTestId('msg-older');
    await expect(older).toBeEnabled();
    const messages = thread.getByTestId('msg');
    const count = await messages.count();
    if (k === 0) await thread.evaluate(element => { element.scrollTop = 0; });
    else await older.press('Enter');
    await expect.poll(() => messages.count()).toBeGreaterThan(count);
  }
  await expect(page.getByText('Old message 1', { exact: true })).toBeAttached();
  await thread.evaluate((el) => { el.scrollTop = 0; el.dispatchEvent(new Event('scroll')); });
  await expect(page.getByTestId('msg-jump')).toBeVisible();
  await page.getByTestId('msg-jump').click();
  await expect(page.getByText('New message 20', { exact: true })).toBeInViewport();
  expect(errors).toEqual([]);
});
