import { expect, test } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

const axe = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
test.use({ baseURL: 'http://localhost:3101', serviceWorkers: 'block' });

async function signIn(page, info) {
  const suffix = info.project.name === 'mobile' ? 'm' : 'd';
  await page.goto('/welcome');
  await page.getByLabel('Username, email or mobile').fill('scoped-' + suffix);
  await page.getByLabel('Password', { exact: true }).fill('Excavator-Test-9-Pw');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  return 'Scoped ' + suffix.toUpperCase();
}

test('P028 onboarding scope and account links', async ({ page }, info) => {
  const name = await signIn(page, info);
  const card = page.getByTestId('welcome-card');
  await expect(page.getByRole('heading', { name: 'Welcome, ' + name })).toBeVisible();
  await expect(card.locator('ol').getByRole('listitem')).toHaveCount(3);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p028/welcome-' + info.project.name + '.png'), fullPage: true });
  const profile = card.getByRole('link', { name: 'Complete your profile' });
  const security = card.getByRole('link', { name: 'Security and second step' });
  for (const link of [profile, security]) {
    expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await link.focus();
    await expect(link).toBeFocused();
    const href = await link.getAttribute('href');
    await link.press('Enter');
    await expect(page).toHaveURL(new RegExp(href + '$'));
    await page.goBack();
    await expect(card).toBeVisible();
  }
  await page.evaluate(axe);
  const issues = await page.evaluate(async () => (await window.axe.run('main')).violations.filter(v => ['critical', 'serious'].includes(v.impact)).map(v => v.id));
  expect(issues).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.goto('/admin/users');
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(card).toBeVisible();
  await expect((await menu(page)).getByRole('link')).toHaveText(['Welcome', 'My Profile', 'Security & MFA', 'My Sessions']);
});

test('P028 failed profile read can be retried while onboarding guidance stays available', async ({ page }, info) => {
  const name = await signIn(page, info);
  await expect(page.getByRole('heading', { name: 'Welcome, ' + name })).toBeVisible();
  const endpoint = '**/api/v1/iam/me';
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  await page.route(endpoint, async route => {
    await hold;
    await route.fulfill({ status: 503, json: { error: {
      code: 'UNAVAILABLE', message: 'Profile temporarily unavailable', correlationId: 'p028-profile',
    } } });
  });
  await page.reload();
  try { await expect(page.getByRole('status', { name: 'Loading your profile' })).toBeVisible(); }
  finally { release(); }
  await expect(page.getByTestId('welcome-card')).toBeVisible();
  await expect(page.getByText('p028-profile')).toBeVisible();
  await page.unroute(endpoint);
  await page.getByRole('button', { name: /try again|retry/i }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, ' + name })).toBeVisible();
  await expect(page.getByText('p028-profile')).toHaveCount(0);
});

test('P028 the company flag gates the onboarding menu and direct route', async ({ page }, info) => {
  const name = await signIn(page, info);
  await expect(page.getByRole('heading', { name: 'Welcome, ' + name })).toBeVisible();
  const db = new DatabaseSync('data/e2e-iam.sqlite');
  let inserted;
  try {
    db.exec('PRAGMA busy_timeout=8000');
    inserted = db.prepare("INSERT INTO core_feature_flags(key, company_id, enabled) VALUES ('ff.iam.p0203', ?, 0)").run(info.project.name === 'mobile' ? 2 : 1).lastInsertRowid;
    await page.reload();
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect(page.getByTestId('welcome-card')).toHaveCount(0);
    await expect((await menu(page)).locator('a[href="/welcome"]')).toHaveCount(0);
  } finally {
    if (inserted) db.prepare('DELETE FROM core_feature_flags WHERE id = ?').run(inserted);
    db.close();
  }
});

test('P028 ITADM lands outside onboarding and has no Welcome menu entry', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('erp.dev.identity', JSON.stringify({ user: 'p028-admin', roles: 'ITADM', company: '1' })));
  await page.goto('http://localhost:3100/welcome');
  await expect(page).toHaveURL(/\/home$/);
  await expect((await menu(page)).locator('a[href="/welcome"]')).toHaveCount(0);
  await expect(page.getByTestId('welcome-card')).toHaveCount(0);
});
