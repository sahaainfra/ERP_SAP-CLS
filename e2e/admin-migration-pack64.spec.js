import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { evidence } from './output.js';

// PACK-64 (ff.admin.pack64): the Migration Cockpit on a desktop and a 360 px phone with the opening registers. IT plans open payables; the
// template downloads; a dry run of a legacy extract is reconciled and its validation report downloads; the sign-off sheet of finance
// downloads as Excel and PDF.

test('Migration cockpit: an opening register planned, its template, a dry run with its validation report, the sign-off sheet', async ({ page, request }, info) => {
  test.setTimeout(90_000);
  const phone = info.project.name === 'mobile';
  const suffix = phone ? 'm' : 'd';
  const users = { it: `p64-it-${suffix}`, fin: `p64-fin-${suffix}` };
  const headers = (roles, company, user) => ({ 'x-erp-roles': roles, 'x-erp-company': String(company), 'x-erp-user': user, 'idempotency-key': randomUUID() });
  const created = await request.post('/api/v1/iam/org/companies', { headers: headers('SYSADM', 1, 'setup'), data: { code: `MGO-${suffix.toUpperCase()}`, legalName: 'Opening Balances Demo Infrastructure', shortName: 'Openings Demo' } });
  expect(created.status(), await created.text()).toBe(201);
  const { id: company } = (await created.json()).data;
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  try {
    for (const [k, r] of [['it', 'ITADM'], ['fin', 'FINEX']]) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json) VALUES (?, ?, ?, ?)').run(company, users[k], users[k], JSON.stringify([r]));
    const flag = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'Openings browser fixture', 0, 1)");
    flag.run('ff.admin.p2905', company); flag.run('ff.admin.pack64', company);
    db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, pan, partner_status, steward_role, created_by) VALUES (?, 'V-001', 'Sri Sai Steel Traders Pvt Ltd', 'Sai Steel', 'PRIVATE_LIMITED', 'AABCS1429B', 'ACTIVE', 'PROCMGR', 'e2e')").run(company);
  } finally {
    db.close();
  }
  const api = (roles, user, method, path, data) => request.fetch(`/api/v1${path}`, { method, headers: headers(roles, company, user), data });
  expect((await api('ITADM', users.it, 'POST', '/admin/migration/objects', { code: 'OB-AP', name: 'Open payables', kind: 'AP_OPEN_ITEMS', phase: 'OPEN_DOCUMENTS', sequence: 10, ownerRole: 'ACCMGR' })).status()).toBe(201);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error' && !/socket\.io|WebSocket/.test(message.text())) errors.push(message.text()); });
  await page.addInitScript((identity) => { if (!localStorage.getItem('erp.dev.identity')) localStorage.setItem('erp.dev.identity', JSON.stringify(identity)); }, { user: users.fin, roles: 'FINEX', company: String(company) });

  await page.goto('/admin/data-migration?object=OB-AP');
  const panel = page.getByTestId('mig-object');
  await expect(panel).toContainText('Open payables');
  const [template] = await Promise.all([page.waitForEvent('download'), page.getByTestId('mig-template').click()]);
  expect(template.suggestedFilename()).toBe('template-ap_open_items.xlsx');
  await page.getByRole('textbox', { name: 'Extract (CSV with a header row)' }).fill('partnerCode,docNo,docDate,dueDate,amount,outstanding\nV-001,SST/1101,10-01-2026,09-02-2026,"5,90,000.00","5,90,000.00"\n');
  await page.getByLabel('Legacy control total').fill('590000.00');
  await page.getByTestId('mig-go').click();
  const runRow = page.getByTestId('mig-runrow').first();
  await expect(runRow).toContainText('Total outstanding');
  await expect(runRow).toContainText('590000.00');
  const [report] = await Promise.all([page.waitForEvent('download'), runRow.getByTestId('mig-run-report').click()]);
  expect(report.suggestedFilename()).toMatch(/^migration-run-\d+\.xlsx$/);
  const sheet = page.getByTestId('mig-sheet');
  await sheet.getByLabel('Module').selectOption('FIN');
  const [xlsx] = await Promise.all([page.waitForEvent('download'), page.getByTestId('mig-sheet-xlsx').click()]);
  expect(xlsx.suggestedFilename()).toMatch(/^migration-signoff-fin-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByTestId('mig-sheet-pdf').click()]);
  expect(pdf.suggestedFilename()).toMatch(/^migration-signoff-fin-\d{4}-\d{2}-\d{2}\.pdf$/);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: evidence(`docs/erp/screenshots/PACK-64/migration-openings-${suffix}.png`), fullPage: false });
  expect(errors).toEqual([]);
});
