import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { fill } from './hse-helpers.js';
import { evidence } from './output.js';

// PACK-62 (ADR-816): the Governed Reports page on desktop and phone. A company of its own; the client billing dataset is certified through
// the API (maker PCMGR, checker CFO); the person runs the builder, saves the report and schedules it. Nothing is sent: the schedule is only
// created, and no delivery worker runs in the browser test.
test('Governed reports: certified dataset, builder, saved report and schedule on desktop and phone', async ({ page, request }, info) => {
  const tag = info.project.name === 'mobile' ? 'M' : 'D';
  const user = `gov-${info.project.name}`;
  const headers = (roles, company, who = user) => ({ 'x-erp-roles': roles, 'x-erp-company': String(company), 'x-erp-user': who, 'idempotency-key': randomUUID() });
  const made = await request.post('/api/v1/iam/org/companies', { headers: headers('SYSADM', 1), data: { code: `GOV-${tag}`, legalName: 'Governed Reports Demo', shortName: 'Gov Demo' } });
  expect(made.status(), await made.text()).toBe(201);
  const { id: company } = (await made.json()).data;
  const db = new DatabaseSync(process.env.BI_E2E_DATABASE ?? 'data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  try {
    db.prepare("INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, 'Governed Reviewer', '[\"PM\"]', ?)").run(company, user, `${user}@example.com`);
    const flag = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'PACK-62 browser fixture', 0, 1)");
    for (const code of ['ff.bi.pack62', 'ff.bill.p2203']) flag.run(code, company);
    const project = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Ring road package', 'ROAD', 'ACTIVE')").run(company, `G62E-${tag}`).lastInsertRowid);
    const contract = fill(db, 'ctr_contracts', { company_id: company, org_project_id: project, contract_no: `G62C-${tag}`, title: 'Ring road package', contract_type: 'ITEM_RATE', original_paise: 200_000_000, status: 'APPROVED' });
    const bill = db.prepare(`INSERT INTO bill_client_bills (company_id, doc_no, bill_no, org_project_id, contract_id, seq_no, period_from, period_to, gross_paise, net_paise, status, client_state)
      VALUES (?, ?, ?, ?, ?, ?, '2026-10-01', '2026-10-31', ?, ?, 'APPROVED', 'SENT')`);
    bill.run(company, `GB1-${tag}`, `GB1-${tag}`, project, contract, 1, 100000000, 90000000);
    bill.run(company, `GB2-${tag}`, `GB2-${tag}`, project, contract, 2, 50000000, 45000000);
  } finally {
    db.close();
  }
  const cert = await request.post('/api/v1/bi/governed/datasets/client-billing/certification', { headers: headers('PCMGR', company, `${user}-maker`), data: { certify: true, reason: 'Reviewed definition and sources' } });
  expect(cert.status(), await cert.text()).toBe(201);
  const ok = await request.post(`/api/v1/bi/governed/certification-requests/${(await cert.json()).data.id}/decision`, { headers: headers('CFO', company, `${user}-checker`), data: { action: 'approve', comment: 'ok' } });
  expect(ok.status(), await ok.text()).toBe(200);

  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/socket\.io|WebSocket/.test(m.text())) errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  await page.addInitScript((identity) => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), { user, roles: 'PM', company: String(company) });
  await page.goto('/bi/governed');
  await expect(page.getByRole('heading', { name: 'Governed Reports', exact: true })).toBeVisible();
  await expect(page.getByText('Client billing · v1')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Project' }).check();
  await page.getByRole('checkbox', { name: 'Gross' }).check();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  const result = page.getByTestId('governed-result');
  await expect(result.getByRole('cell', { name: `G62E-${tag}` })).toBeVisible();
  await expect(result.getByRole('cell', { name: '₹ 15,00,000.00' })).toBeVisible();
  await page.getByLabel('Report name').fill('Billing by project');
  await page.getByRole('button', { name: 'Save report' }).click();
  await expect(page.getByText('Billing by project').first()).toBeVisible();
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Billing by project' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'no horizontal page scroll').toBeLessThanOrEqual(1);
  await page.screenshot({ path: evidence(`docs/erp/screenshots/PACK-62/${info.project.name}-governed-reports.png`), fullPage: true });
  expect(errors).toEqual([]);
});
