import { test, expect } from '@playwright/test';
import { subWorld } from './ctr-fixture.js';
import { axeScan, bigEnough, loadAxe, noOverflow } from './cls-page-helpers.js';
import { menu } from './shell-helpers.js';
import { api, open } from './hse-helpers.js';
import { evidence } from './output.js';

test('P631 invoice hub filters, invoice navigation and access', async ({ browser, request }, info) => {
  test.setTimeout(120000);
  const { c, s, sb1 } = await subWorld(request, 'h631' + info.project.name[0]);
  // The approval and the accounts payable posting are separate events. The hub reads a snapshot on entry.
  await expect.poll(async () => (await api(request, c, 'QS', s.u('qs'), 'get', `/bill/sub-bills/${sb1.id}`)).payableState, { timeout: 20_000 }).toBe('POSTED');
  const path = '/bill/invoice-hub';
  const { page } = await open(browser, info, c, 'QS', s.u('qs'), path);
  const hub = page.getByTestId('bill-hub');
  const rows = hub.getByTestId('bill-hub-row');
  await expect(rows).toHaveCount(1);
  await expect(rows.getByRole('link')).toHaveAttribute('href', `/bill/sub-bills?id=${sb1.id}`);
  await page.screenshot({ path: evidence(`docs/erp/screenshots/p631/${info.project.name}.png`), fullPage: true });
  const kind = hub.getByTestId('bill-hub-type');
  const stage = hub.getByTestId('bill-hub-stage');
  const clear = hub.getByTestId('bill-hub-clear');
  const kindBox = await kind.boundingBox();
  const stageBox = await stage.boundingBox();
  if (info.project.use.viewport.width >= 900) expect(stageBox.y).toBe(kindBox.y);
  else expect(stageBox.y).toBeGreaterThan(kindBox.y);
  await expect(clear).toBeDisabled();
  await expect(kind).toHaveAccessibleName('Kind');
  await expect(stage).toHaveAccessibleName('Stage');
  await expect(rows).toHaveAttribute('data-stage', 'PAYABLE');
  await expect(rows).toContainText('51,600.00');
  await expect(hub.getByTestId('bill-hub-k-open')).toContainText('0');
  await noOverflow(page);
  await bigEnough(hub);
  await loadAxe(page);
  expect(await axeScan(hub)).toEqual([]);

  await hub.getByTestId('bill-hub-t-SUBCONTRACTOR').click();
  await expect(kind).toHaveValue('SUBCONTRACTOR');
  await hub.getByTestId('bill-hub-s-PAYABLE').click();
  await expect(stage).toHaveValue('PAYABLE');
  await expect(hub.getByTestId('bill-hub-s-PAYABLE')).toHaveAttribute('aria-pressed', 'true');
  await rows.getByRole('link').click();
  await expect(page.getByTestId('bill-sb-object')).toBeVisible();
  await page.goBack();
  await expect(kind).toHaveValue('SUBCONTRACTOR');
  await expect(stage).toHaveValue('PAYABLE');
  await expect(rows).toHaveCount(1);

  const read = '**/api/v1/bill/invoice-hub?type=SUBCONTRACTOR&stage=BLOCKED';
  await page.route(read, route => route.abort());
  await stage.selectOption('BLOCKED');
  const retry = hub.getByTestId('error-state').getByRole('button');
  await expect(retry).toBeVisible();
  await expect(stage).toHaveValue('BLOCKED');
  await expect(kind).toHaveValue('SUBCONTRACTOR');
  await expect(rows).toHaveCount(0);
  await page.unroute(read);
  await retry.click();
  await expect(hub.locator('.empty-state')).toBeVisible();
  await clear.click();
  await expect(rows).toHaveCount(1);
  await page.goto(path + '?stage=UNKNOWN');
  await hub.getByRole('alert').getByRole('link').click();
  await expect(stage).toBeFocused();
  await expect(stage).toHaveAttribute('aria-invalid', 'true');
  await clear.click();
  await expect(rows).toHaveCount(1);
  const entry = 'a[href="/bill/invoice-hub"]';
  await expect((await menu(page)).locator(entry)).toHaveCount(1);
  await page.context().close();

  const finance = await open(browser, info, c, 'FINEX', s.u('fin'), path + '?type=VENDOR&stage=BLOCKED');
  await expect(finance.page.getByTestId('bill-hub-row')).toHaveCount(1);
  await expect(finance.page.getByTestId('bill-hub-row')).toHaveAttribute('data-stage', 'BLOCKED');
  await finance.context.close();

  const denied = await open(browser, info, c, 'SUBCO', s.u('sub'), path);
  await expect(denied.page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied.page)).locator(entry)).toHaveCount(0);
  await denied.context.close();
  await api(request, c, 'SYSADM', 'fixture-admin', 'patch', '/core/feature-flags/ff.bill.p2206', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify invoice hub availability',
  });
  const off = await open(browser, info, c, 'QS', s.u('qs'), path);
  await expect(off.page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(off.page)).locator(entry)).toHaveCount(0);
  await off.context.close();
});
