import { expect, test } from '@playwright/test';
import { api, company, noOverflow, open, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

const gate = '/hse/visitor-gate';
async function fixture(browser, request, info) {
  const tag = 'vg' + Date.now().toString(36).slice(-6);
  const c = await company(request, tag.toUpperCase());
  const s = world(c, tag, [['guard', 'GUARD'], ['host', 'SE']]);
  return { c, s, ...await open(browser, info, c, 'GUARD', s.u('guard'), gate) };
}

test('P571 walk-in form at the guard gate', async ({ request, browser }, info) => {
  const { s, page, context } = await fixture(browser, request, info);
  await expect(page.getByTestId('hse-vis-name')).toHaveValue('');
  await expect(page.getByTestId('hse-vis-save')).toBeDisabled();
  await page.getByTestId('hse-vis-badge').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('hse-vis-briefed')).toBeFocused();
  await expect(page.getByTestId('hse-vis-in')).toBeDisabled();
  await expect(page.getByTestId('hse-vis-last')).toHaveCount(0);
  await page.getByTestId('hse-project').selectOption(String(s.A));
  await page.getByTestId('hse-site').selectOption(String(s.site));
  await page.getByTestId('hse-vis-name').fill('Sample Visitor');
  await page.getByTestId('hse-vis-host').selectOption(s.u('host'));
  await page.getByTestId('hse-vis-purpose').fill('Site orientation');
  await noOverflow(page);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: evidence('docs/erp/screenshots/visitor-gate') + '/' + info.project.name + '.png', fullPage: true });
  await expect((await menu(page)).locator('a[href="' + gate + '"]')).toHaveCount(1);
  await context.close();
});

test('P571 retains gate inputs and retries committed operations once', async ({ request, browser }, info) => {
  test.setTimeout(90000);
  const { c, s, page, context } = await fixture(browser, request, info);
  const options = '**/api/v1/hse/visitors/options';
  await page.route(options, route => route.abort());
  await page.reload();
  const errorState = page.getByTestId('error-state');
  await expect(errorState).toBeVisible();
  const badge = page.getByTestId('hse-vis-badge');
  await badge.fill('VIS:sample');
  await page.unroute(options);
  await errorState.getByRole('button').click();
  await expect(page.getByTestId('hse-vis-name')).toBeVisible();
  await expect(badge).toHaveValue('VIS:sample');
  for (const action of ['in', 'out', 'save']) {
    expect((await page.getByTestId('hse-vis-' + action).boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await page.getByTestId('hse-project').selectOption(String(s.A));
  await page.getByTestId('hse-site').selectOption(String(s.site));
  const name = page.getByTestId('hse-vis-name');
  await name.fill('  ');
  await page.getByTestId('hse-vis-host').selectOption(s.u('guard'));
  await page.getByTestId('hse-vis-purpose').fill('Site orientation');
  const save = page.getByTestId('hse-vis-save');
  await expect(save).toBeDisabled();
  await name.fill('Sample Visitor');
  const summary = page.getByTestId('hse-vis-error');
  async function loseResponse(path, button) {
    let result;
    await page.route(path, async route => {
      const response = await route.fetch();
      expect(response.ok()).toBeTruthy();
      result = (await response.json()).data;
      await route.abort();
    }, { times: 1 });
    await button.click();
    await expect(summary).toBeVisible();
    return result;
  }
  const visit = await loseResponse('**/api/v1/hse/visitors', save);
  await expect(name).toHaveValue('Sample Visitor');
  await save.click();
  const last = page.getByTestId('hse-vis-last');
  await expect(last).toContainText('Approved');
  const rows = await api(request, c, 'GUARD', s.u('guard'), 'get', '/hse/visitors');
  expect(rows).toHaveLength(1);
  await badge.fill(visit.badge);
  const enter = page.getByTestId('hse-vis-in');
  for (const [path, button, state] of [
    ['check-in', enter, 'Inside'], ['check-out', page.getByTestId('hse-vis-out'), 'Left'],
  ]) {
    await loseResponse('**/api/v1/hse/visitors/' + path, button);
    await expect(badge).toHaveValue(visit.badge);
    await button.click();
    await expect(last).toContainText(state);
    await badge.fill(visit.badge);
  }
  await enter.click();
  await expect(summary).toContainText(/no entry/i);
  await expect(badge).toHaveValue(visit.badge);
  await context.close();
});

test('P571 enforces the gate permission and company flag', async ({ request, browser }, info) => {
  const { c, s, page, context } = await fixture(browser, request, info);
  // The two denials are independent reads in separate contexts. Both must
  // finish before the company flag changes or the refusal could be ambiguous.
  await Promise.all(['HSEE', 'CSUP'].map(async role => {
    const denied = await open(browser, info, c, role, role.toLowerCase(), gate);
    try {
      await expect(denied.page.getByTestId('no-permission'), role).toContainText('hse.visitor.checkin');
      await expect((await menu(denied.page)).locator('a[href="' + gate + '"]'), role).toHaveCount(0);
    } finally {
      await denied.context.close();
    }
  }));
  await api(request, c, 'SYSADM', s.u('admin'), 'patch', '/core/feature-flags/ff.hse.p1906', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Gate availability check',
  });
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + gate + '"]')).toHaveCount(0);
  await context.close();
});
