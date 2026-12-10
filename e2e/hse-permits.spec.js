import { test, expect } from '@playwright/test';
import { api, certify, company, location, noOverflow, open, watch, world, worker } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

// Part 19.02 in the browser: the HSE officer defines a permit type; the site engineer requests a permit on the phone layout; the HSE engineer decides in the worklist; the board shows it active;
// a failed gas reading suspends it; the permit is closed with the handback. Desktop and mobile.
const OUT = evidence('docs/erp/screenshots/hse-permits');
const shot = async (page, name, info) => page.screenshot({ path: `${OUT}/${info.project.name}-${name}.png`, fullPage: true });
test('Permit to work: type, request, issue, board, gas-test suspension, resume and closure with handback', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const t = `p${info.project.name === 'mobile' ? 'm' : 'd'}${Date.now().toString(36).slice(-4)}`; const c = await company(request, t.toUpperCase()); const s = world(c, t, [['se', 'SE'], ['he', 'HSEE'], ['ho', 'HSEO'], ['pm', 'PM']]); const w = worker(c, 'Arun Welder', `W${t.slice(-3)}`); const loc = location(c, s.A, 'ROOF', 'Terrace roof'); certify(c, w.id, 'WAH', '2030-01-01');
  await api(request, c, 'HSEO', s.u('ho'), 'post', '/hse/permit-types', { code: 'WAH', name: 'Work at height', riskClass: 'NORMAL', requiredCerts: ['WAH'], requiresGasTest: true, gases: ['O2'], maxHours: 12 });
  const ho = await open(browser, info, c, 'HSEO', s.u('ho'), '/hse/permit-types'); const errors = watch(ho.page); await expect(ho.page.getByTestId('hse-permit-types')).toBeVisible(); await ho.page.getByText('New permit type').click(); await ho.page.getByTestId('hse-pt-code').fill('LIFT'); await ho.page.getByTestId('hse-pt-name').fill('Lifting operation'); await ho.page.getByTestId('hse-pt-save').click(); await expect(ho.page.getByTestId('hse-pt-note')).toBeVisible(); await noOverflow(ho.page); await shot(ho.page, '1-types', info);
  const se = await open(browser, info, c, 'SE', s.u('se'), '/hse/permit-request'); const p = se.page; await expect(p.getByTestId('hse-permit-request')).toBeVisible(); await p.getByTestId('hse-project').selectOption(String(s.A)); await p.getByTestId('hse-site').selectOption(String(s.site)); await p.getByTestId('hse-pm-type').selectOption({ label: 'Work at height' }); await p.getByTestId('hse-pm-location').selectOption(String(loc));
  await p.getByTestId('hse-pm-title').fill('Fix the parapet'); await p.getByTestId('hse-pm-supervisor').fill('Foreman Raju'); await expect(p.getByTestId('hse-pm-type-info')).toContainText('WAH'); await p.getByTestId('hse-pm-search').fill('Arun'); await p.getByTestId('hse-pm-pick').first().click(); await expect(p.getByTestId('hse-pm-workers')).toContainText('Arun Welder'); await noOverflow(p); await shot(p, '2-request', info);
  await p.getByTestId('hse-pm-save').click(); await expect(p.getByTestId('hse-permit-object')).toHaveAttribute('data-status', 'DRAFT'); await expect(p.getByTestId('hse-permit-problems')).toContainText('O2 gas test'); await p.getByTestId('hse-gas-reading').fill('20.9'); await p.getByTestId('hse-gas-add').click(); await expect(p.getByTestId('hse-permit-gas-list')).toContainText('Safe'); await expect(p.getByTestId('hse-permit-problems')).toHaveCount(0);
  await p.getByTestId('hse-submit').click(); await expect(p.getByTestId('hse-permit-object')).toHaveAttribute('data-status', 'SUBMITTED'); await noOverflow(p); await shot(p, '3-submitted', info);
  const he = await open(browser, info, c, 'HSEE', s.u('he'), '/hse/permit-approvals'); const h = he.page; await expect(h.getByTestId('hse-pa-card')).toHaveCount(1); await shot(h, '4-approvals', info);
  const reason = h.getByTestId('hse-pa-comment');
  await expect(reason).toHaveValue('');
  const endpoint = '**/api/v1/workflow/tasks/*/act';
  const attempts = [];
  await h.route(endpoint, async route => {
    attempts.push({ body: route.request().postDataJSON(), key: route.request().headers()['idempotency-key'] });
    if (attempts.length === 1) {
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      await route.abort();
    } else {
      await route.continue();
    }
  });
  for (const action of ['return', 'reject']) {
    await h.getByTestId('hse-pa-' + action).click();
    await expect(reason).toBeFocused();
    await expect(reason).toHaveAttribute('aria-invalid', 'true');
    await expect(h.getByRole('alert').filter({ hasText: 'at least 5' })).toBeVisible();
  }
  expect(attempts).toHaveLength(0);
  await reason.fill('  Evidence reviewed  ');
  for (const action of ['return', 'reject', 'approve']) {
    const box = await h.getByTestId('hse-pa-' + action).boundingBox();
    expect(Math.min(box.height, box.width)).toBeGreaterThanOrEqual(44);
  }
  await noOverflow(h);
  await h.getByTestId('hse-pa-approve').click();
  await expect(h.getByTestId('hse-pa-error')).toBeVisible();
  await expect(reason).toHaveValue('  Evidence reviewed  ');
  await h.getByTestId('hse-pa-approve').click();
  await expect(h.getByTestId('hse-pa-note')).toBeVisible();
  await expect(h.getByTestId('hse-pa-empty')).toBeVisible();
  expect(attempts).toHaveLength(2);
  expect(attempts[0].key).toBeTruthy();
  expect(attempts[1]).toEqual(attempts[0]);
  expect(attempts[0].body).toEqual({ action: 'approve', comment: 'Evidence reviewed' });
  await h.goto('/hse/permit-board'); await expect(h.getByTestId('hse-board-card')).toHaveCount(1); await expect(h.getByTestId('hse-board-totals')).toContainText('1 active'); await noOverflow(h); await shot(h, '5-board', info);
  await h.getByTestId('hse-board-card').getByRole('link').first().click(); await expect(h.getByTestId('hse-permit-object')).toHaveAttribute('data-permit', 'ACTIVE'); await h.getByTestId('hse-gas-gas').selectOption('O2'); await h.getByTestId('hse-gas-reading').fill('17'); await h.getByTestId('hse-gas-add').click(); await expect(h.getByTestId('hse-permit-object')).toHaveAttribute('data-permit', 'SUSPENDED'); await expect(h.getByTestId('hse-permit-suspended')).toContainText('outside the safe limit'); await noOverflow(h); await shot(h, '6-suspended', info);
  await h.getByTestId('hse-gas-reading').fill('20.8'); await h.getByTestId('hse-gas-add').click(); await h.getByTestId('hse-permit-resume').click(); await expect(h.getByTestId('hse-permit-object')).toHaveAttribute('data-permit', 'ACTIVE');
  await p.reload(); await p.getByTestId('hse-hb-work').check(); await p.getByTestId('hse-hb-clear').check(); await p.getByTestId('hse-hb-go').click(); await expect(p.getByTestId('hse-permit-object')).toHaveAttribute('data-permit', 'CLOSED'); await expect(p.getByTestId('hse-permit-handback')).toBeVisible(); await noOverflow(p); await shot(p, '7-closed', info);
  await ho.page.goto('/hse/permits'); await expect(ho.page.getByTestId('hse-permits')).toBeVisible(); await noOverflow(ho.page); await shot(ho.page, '8-register', info); expect(errors, errors.join('\n')).toEqual([]);
});

test('Permit Approvals menu and direct link respect the approver permission and rollout', async ({ browser, request }, info) => {
  const path = '/hse/permit-approvals';
  const c = await company(request, 'P551' + info.project.name[0].toUpperCase());
  const s = world(c, 'worklist', [['he', 'HSEE'], ['cs', 'CSUP']]);
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  await expect(page.getByTestId('hse-pa-empty')).toBeVisible();
  const link = 'a[href="' + path + '"]';
  await expect((await menu(page)).locator(link)).toHaveCount(1);
  const supervisor = (await open(browser, info, c, 'CSUP', s.u('cs'), path)).page;
  await expect(supervisor.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(supervisor)).locator(link)).toHaveCount(0);
  await api(request, c, 'SYSADM', 'admin', 'patch', '/core/feature-flags/ff.hse.p1902', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify permit approvals rollout',
  });
  await page.goto(path);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator(link)).toHaveCount(0);
});

test('HSEE returns and rejects submitted permits with a reason', async ({ browser, request }, info) => {
  const c = await company(request, 'DEC' + info.project.name[0].toUpperCase());
  const s = world(c, 'decision', [['he', 'HSEE'], ['se', 'SE'], ['ho', 'HSEO']]);
  const place = location(c, s.A, 'BAY', 'Service bay');
  const person = worker(c, 'Fixture installer', 'W551');
  const type = await api(request, c, 'HSEO', s.u('ho'), 'post', '/hse/permit-types', {
    code: 'REP', name: 'Repair', riskClass: 'NORMAL', maxHours: 12,
  });
  const localTime = hours => new Date(Date.now() + (5.5 + hours) * 3600000).toISOString().slice(0, 16);
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), '/hse/permit-approvals');
  for (const [action, status] of [['return', 'RETURNED'], ['reject', 'REJECTED']]) {
    const permit = await api(request, c, 'SE', s.u('se'), 'post', '/hse/permits', {
      projectId: s.A, siteId: s.site, locationId: place, typeId: type.id, title: 'Inspect service bay',
      supervisor: 'Fixture supervisor', validFrom: localTime(0), validTo: localTime(4), workers: [{ kind: 'WORKER', id: person.id }],
    });
    await api(request, c, 'SE', s.u('se'), 'post', '/hse/permits/' + permit.id + '/submit');
    await page.reload();
    const card = page.getByTestId('hse-pa-card');
    await expect(card.getByRole('link')).toHaveAttribute('href', '/hse/permits?id=' + permit.id);
    await card.getByTestId('hse-pa-comment').fill('Review site isolation');
    await card.getByTestId('hse-pa-' + action).click();
    await expect(page.getByTestId('hse-pa-empty')).toBeVisible();
    const saved = await api(request, c, 'SE', s.u('se'), 'get', '/hse/permits/' + permit.id);
    expect(saved.status).toBe(status);
  }
});
