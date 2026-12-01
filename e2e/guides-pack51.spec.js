import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { evidence } from './output.js';

// PACK-51 (30.09, 29.08): from a page's Help panel to the role-guide steps done on it, in the person's language, and to the section of the
// module's manual; the Guides tab of Help lists the site roles' tasks. Desktop 1280 px and phone 360 px, in Telugu.
test('PACK-51 Help on the DPR page opens its guide steps in Telugu and links to the module manual', async ({ page, request }, info) => {
  test.setTimeout(90_000);
  const sfx = info.project.name === 'mobile' ? 'M' : 'D';
  const created = await request.post('/api/v1/iam/org/companies', { headers: { 'x-erp-roles': 'SYSADM', 'x-erp-company': '1', 'x-erp-user': 'setup', 'idempotency-key': randomUUID() }, data: { code: `GD51-${sfx}`, legalName: 'Guide Demo Infra', shortName: 'Guide Demo' } });
  expect(created.status(), await created.text()).toBe(201);
  const company = (await created.json()).data.id;
  const db = new DatabaseSync('data/e2e.sqlite'); db.exec('PRAGMA busy_timeout = 8000;');
  try {
    db.prepare("INSERT INTO iam_users (company_id, username, display_name, roles_json) VALUES (?, ?, ?, '[\"SE\"]')").run(company, `gd-se-${sfx}`, `gd-se-${sfx}`);
    db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.admin.p2908', ?, 'PACK-51 fixture', 0, 1)").run(company);
  } finally { db.close(); }
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((v) => { localStorage.setItem('erp.dev.identity', JSON.stringify(v.id)); localStorage.setItem('erp.appearance', JSON.stringify({ theme: 'light', density: 'comfortable', language: 'te' })); }, { id: { user: `gd-se-${sfx}`, roles: 'SE', company: String(company) } });

  await page.goto('/site/dpr-entry');
  await page.getByTestId('hd-fab').click();
  await expect(page.getByTestId('hd-manual-here')).toHaveAttribute('href', '/help/documentation?kind=MODULE&q=module.site.');
  await page.getByTestId('hd-guide-here').click();
  const task = page.getByTestId('hd-guide-task');
  await expect(task).toContainText('రోజువారీ పురోగతి నివేదిక (DPR) నింపండి');
  await expect(task.locator('li')).toHaveCount(5);
  await expect(page.getByTestId('hd-guide-role')).toHaveValue('SE');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: evidence(`docs/erp/screenshots/pack51/${info.project.name}-guide-te.png`), fullPage: true });
  // the Foreman's tasks, and back to the page from the guide
  await page.getByTestId('hd-guide-role').selectOption('WSUP');
  await expect(page.getByTestId('hd-guide-tasks').locator('li')).toHaveCount(8);
  await page.getByTestId('hd-guide-tasks').getByText('మీ బృందం హాజరు నమోదు చేయండి').click();
  await page.getByTestId('hd-guide-open').click();
  await expect(page).toHaveURL(/\/att\/crew-punch$/);
  // a page without guide steps still links to its manual section
  await page.goto('/inv/stores');
  await page.getByTestId('hd-fab').click();
  await expect(page.getByTestId('hd-manual-here')).toBeVisible();
  await expect(page.getByTestId('hd-guide-here')).toHaveCount(0);
  expect(errors).toEqual([]);
});
