import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { setTheme } from './shell-helpers.js';

// page.route does not see requests that the application's service worker handles: block it so that the answers given here are the ones the page gets.
test.use({ serviceWorkers: 'block' });

// The database is shared by both viewport projects (run in order), so each test uses its own scope.
const identity = (roles, company = '1', user = 'e2e-user') => ({ user, roles, company });
// D-908: each test works in company ids of its own (90x1 here, 21/22 for the override test); company 1 is only the default.

async function open(page, id) {
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), id);
  const errors = [];
  // companies known only by id make the shell's background calls (device, presence) answer 4xx; a 5xx or a script error still counts
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource: the server responded with a status of 4\d\d/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/admin/feature-flags');
  return errors;
}

test('SYSADM sees the flags, toggles one with a reason and the page chip reacts at once', async ({ page }, info) => {
  const company = info.project.name === 'desktop' ? '21' : '22';
  const errors = await open(page, identity('SYSADM', company));
  await expect(page.getByRole('heading', { name: 'Feature Flags' })).toBeVisible();
  await expect(page).toHaveTitle(/Feature Flags/);
  const chip = page.getByTestId('page-flag-chip');
  await expect(chip).toContainText('ON'); // environment default in test
  await page.getByRole('button', { name: 'Add override' }).click();
  const add = page.getByRole('dialog', { name: 'Add a flag override' });
  await add.locator('select[name=key]').selectOption('ff.prog.p0002');
  await add.locator('select[name=level]').selectOption('company');
  await add.locator('input[name=companyId]').fill(company);
  await add.getByLabel(/Reason/).fill('turn off for this company');
  await add.getByRole('button', { name: 'Save override' }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  await expect(chip).toContainText('OFF'); // scoped users see the change immediately (AC-02)
  // refresh: the change persisted
  await page.reload();
  await expect(page.getByTestId('page-flag-chip')).toContainText('OFF');
  // toggle it back via the switch
  await page.getByPlaceholder('Search key or description').fill('ff.prog.p0002');
  await page.getByRole('switch', { name: new RegExp(`ff.prog.p0002 Company ${company}: OFF`) }).click();
  const toggle = page.getByRole('dialog', { name: /Turn ON ff.prog.p0002/ });
  await toggle.getByLabel(/Reason/).fill('back on after pilot');
  await toggle.getByRole('button', { name: 'Confirm change' }).click();
  await expect(page.getByTestId('page-flag-chip')).toContainText('ON');
  expect(errors).toEqual([]);
});

test('a too-short reason is blocked and the dialog can be cancelled', async ({ page }) => {
  await open(page, identity('SYSADM', '9031'));
  await page.getByRole('switch').first().click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel(/Reason/).fill('abcd'); // below the 5 character minimum; browser validation blocks submit
  await dlg.getByRole('button', { name: 'Confirm change' }).click();
  await expect(dlg).toBeVisible();
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('ITADM can view but the toggles are disabled with a reason', async ({ page }) => {
  await open(page, identity('ITADM', '9041'));
  await expect(page.getByRole('heading', { name: 'Feature Flags' })).toBeVisible();
  await expect(page.getByRole('switch').first()).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Add override' })).toBeDisabled();
});

test('a role without access sees the no-permission state', async ({ page }) => {
  await open(page, identity('PM', '9051'));
  await expect(page.getByTestId('no-permission')).toBeVisible();
});

test('search narrows the list and shows an empty state with a clear action', async ({ page }) => {
  await open(page, identity('SYSADM', '9061'));
  await page.getByPlaceholder('Search key or description').fill('zzz-no-such-flag');
  await expect(page.getByRole('heading', { name: 'No flags match' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.getByRole('switch').first()).toBeVisible();
});

test('a server failure shows the error state with a correlation id and retry', async ({ page }) => {
  await open(page, identity('SYSADM', '9071'));
  await page.route('**/api/v1/core/feature-flags?*', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on the server.', details: [], correlationId: 'corr-12345678' } }) }),
  );
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Could not load the feature flags' })).toBeVisible();
  await expect(page.getByText('corr-12345678')).toBeVisible();
  await page.unroute('**/api/v1/core/feature-flags?*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('switch').first()).toBeVisible();
});

test('CSV export downloads the filtered rows and existing columns', async ({ page }) => {
  await open(page, identity('SYSADM', '9081'));
  await page.getByPlaceholder('Search key or description').fill('ff.prog.p0002');
  await expect(page.getByRole('switch').first()).toHaveAccessibleName(/ff.prog.p0002/);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('feature-flags.csv');
  const [header, ...rows] = (await readFile(await file.path(), 'utf8')).trimEnd().split('\r\n');
  expect(header).toBe('Key,Level,Scope,Value,Default,Changed by,Changed at (IST),Version,Last reason');
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.every(row => row.startsWith('ff.prog.p0002,'))).toBe(true);
});

test('no horizontal page scroll and themes apply', async ({ page }) => {
  await open(page, identity('SYSADM', '9091'));
  await expect(page.getByRole('switch').first()).toBeVisible();
  // Wider fonts (as on Linux runners) must not cause sideways scrolling either.
  await page.addStyleTag({ content: '* { font-family: Verdana, sans-serif !important; }' });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  for (const theme of ['dark', 'high-contrast']) {
    await setTheme(page, theme);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  }
});

// PACK-70 (ff.core.pack70): the go-live card of the company: hidden while the flag is off; with it on, the gaps to close (in test most
// part flags are on by the environment default, the packs and the parts in progress are off) and the summary; no page scroll on a phone.
test('PACK-70 the go-live card shows what the company still has to switch on or off; hidden with the flag off', async ({ page, request }, info) => {
  const company = info.project.name === 'desktop' ? '23' : '24';
  const errors = await open(page, identity('SYSADM', company));
  await expect(page.getByRole('heading', { name: 'Feature Flags' })).toBeVisible();
  await expect(page.getByTestId('flag-golive')).toHaveCount(0);
  const h = { 'x-erp-user': 'e2e-user', 'x-erp-roles': 'SYSADM', 'x-erp-company': company, 'content-type': 'application/json', 'idempotency-key': `p70-${company}-${Date.now()}` };
  const res = await request.patch('/api/v1/core/feature-flags/ff.core.pack70', { headers: h, data: { scope: { level: 'company', companyId: Number(company) }, enabled: true, reason: 'go-live matrix for the e2e company' } });
  expect(res.status(), await res.text()).toBe(200);
  await page.reload();
  const card = page.getByTestId('flag-golive');
  await expect(card.getByRole('heading', { name: 'Go-live enablement' })).toBeVisible();
  await expect(card.getByTestId('golive-summary')).toContainText('flags');
  await expect(card.locator('[data-testid="golive-gap"]').first()).toBeVisible();
  await expect(card.locator('[data-testid="golive-gap"][data-gap="DISABLE"]').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `reports/e2e-evidence/screenshots/flags/${info.project.name}-pack70-golive.png`, fullPage: false });
  expect(errors).toEqual([]);
});

test('project override requires its project and retains the draft after a conflict', async ({ page }) => {
  await open(page, identity('SYSADM', '9031'));
  await page.getByRole('button', { name: 'Add override' }).click();
  const dialog = page.getByRole('dialog');
  const project = dialog.locator('[name=projectId]');
  const level = dialog.locator('[name=level]');
  await expect(project).toBeHidden();
  await level.selectOption('project');
  await expect(dialog.locator('[name=environment]')).toBeHidden();
  await dialog.getByLabel(/Reason/).fill('Synthetic project override');
  const save = dialog.getByRole('button', { name: 'Save override' });
  await save.click();
  await expect(project).toBeFocused();
  await project.fill('7');
  await page.route('**/api/v1/core/feature-flags/*', async route => {
    if (route.request().method() !== 'PATCH') return route.continue();
    await route.fulfill({ status: 409, json: { error: { code: 'CONFLICT', message: 'Version conflict', details: [] } } });
  });
  await save.click();
  await expect(dialog.getByRole('alert')).toContainText('Version conflict');
  await expect(project).toHaveValue('7');
  await expect(dialog.getByLabel(/Reason/)).toHaveValue('Synthetic project override');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Add override' }).click();
  await expect(level).toHaveValue('company');
  await expect(dialog.getByLabel(/Reason/)).toHaveValue('');
});

test('a failed CSV download can be retried', async ({ page }) => {
  await open(page, identity('SYSADM', '9081'));
  const pattern = '**/api/v1/core/feature-flags?*pageSize=200*';
  await page.route(pattern, route => route.abort('failed'));
  await page.getByRole('button', { name: 'Export CSV' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'CSV export failed' })).toBeVisible();
  await page.unroute(pattern);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toBe('feature-flags.csv');
});

test('SYSADM opens Feature Flags from the Technical Console and cancels an untouched override', async ({ page }) => {
  await open(page, identity('SYSADM', '1'));
  await page.goto('/admin/console');
  await page.getByTestId('console-admin-feature-flags').click();
  await expect(page).toHaveURL(/\/admin\/feature-flags$/);
  const add = page.getByRole('button', { name: 'Add override' });
  await add.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel(/Reason/)).toHaveValue('');
  await expect(dialog.locator('[name=companyId]')).toHaveValue('1');
  await expect(dialog.locator('[name=enabled]')).not.toBeChecked();
  for (const button of await dialog.getByRole('button').all()) {
    const box = await button.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(add).toBeFocused();
});
