import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { evidence } from './output.js';

// PACK-63 (ff.ai.pack63): the AI policy card of AI Features & Enablement on a desktop and a 360 px phone. A director opts the company in
// (the DPDP notice must be accepted first), sets the company cap, and the card shows it; an auditor reads the policy and cannot change it.

test('AI policy: opt-in with the notice, the company cap, read-only for the auditor', async ({ page, request }, info) => {
  const phone = info.project.name === 'mobile';
  const suffix = phone ? 'm' : 'd';
  const users = { dir: `pol-dir-${suffix}`, aud: `pol-aud-${suffix}` };
  const headers = (roles, company, user) => ({ 'x-erp-roles': roles, 'x-erp-company': String(company), 'x-erp-user': user, 'idempotency-key': randomUUID() });
  const created = await request.post('/api/v1/iam/org/companies', { headers: headers('SYSADM', 1, 'setup'), data: { code: `AIP-${suffix.toUpperCase()}`, legalName: 'AI Policy Infrastructure', shortName: 'AI Policy' } });
  expect(created.status(), await created.text()).toBe(201);
  const { id: company } = (await created.json()).data;
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  try {
    for (const [k, r] of [['dir', 'DIR'], ['aud', 'AUD']]) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json) VALUES (?, ?, ?, ?)').run(company, users[k], users[k], JSON.stringify([r]));
    const flag = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'AI policy browser fixture', 0, 1)");
    for (const code of ['ff.ai.p2801', 'ff.ai.pack63']) flag.run(code, company);
    const gate = db.prepare("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (?, ?, ?, 'PASSED', 'e2e', CURRENT_TIMESTAMP)");
    gate.run(company, 'G1', 'Platform Gate'); gate.run(company, 'G2', 'Workforce Gate');
  } finally {
    db.close();
  }
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error' && !/socket\.io|WebSocket/.test(message.text())) errors.push(message.text()); });
  await page.addInitScript((identity) => { if (!localStorage.getItem('erp.dev.identity')) localStorage.setItem('erp.dev.identity', JSON.stringify(identity)); }, { user: users.dir, roles: 'DIR', company: String(company) });

  await page.goto('/ai/features');
  const card = page.getByTestId('ai-policy');
  await expect(card).toContainText('The company has not opted in');
  await expect(card).toContainText('AADHAAR');
  await page.getByTestId('ai-policy-optin').check();
  await expect(page.getByTestId('ai-policy-save')).toBeDisabled();
  await page.getByTestId('ai-policy-accept').check();
  await card.getByLabel('Monthly cap for all AI (₹)').fill('25000');
  await page.getByTestId('ai-policy-save').click();
  await expect(card).toContainText(`Opted in by ${users.dir}`);
  await expect(page.getByTestId('ai-policy-spend')).toContainText('25,000');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: evidence(`docs/erp/screenshots/PACK-63/ai-policy-${suffix}.png`), fullPage: false });

  // the auditor reads it and has no form
  await page.evaluate((identity) => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), { user: users.aud, roles: 'AUD', company: String(company) });
  await page.goto('/ai/features');
  await expect(page.getByTestId('ai-policy')).toContainText('Opted in');
  await expect(page.getByTestId('ai-policy-save')).toHaveCount(0);
  expect(errors).toEqual([]);
});
