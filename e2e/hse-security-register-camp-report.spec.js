import { test, expect } from '@playwright/test';
import { api, company, noOverflow, open, worker, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { readFile } from 'node:fs/promises';
import { evidence } from './output.js';

test('Security register and live camp occupancy in the HSE engineer shell', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const c = await company(request, 'C576' + info.project.name[0].toUpperCase());
  const s = world(c, 'reports', [['he', 'HSEE'], ['gd', 'GUARD'], ['ws', 'WSUP'], ['hm', 'HRMGR'], ['sm', 'SECMGR']]);
  const post = (role, user, path, body) => api(request, c, role, s.u(user), 'post', '/hse' + path, body);
  const incident = await post('GUARD', 'gd', '/security-incidents', { projectId: s.A, siteId: s.site, incidentType: 'THEFT', occurredAt: '2026-10-01T09:30', description: 'Missing gate equipment', lossEstimate: 125 });
  const camp = await post('HRMGR', 'hm', '/camps', { projectId: s.A, siteId: s.site, code: 'NORTH', name: 'North camp' });
  const room = await post('HRMGR', 'hm', '/camp-rooms', { campId: camp.id, block: 'A', roomNo: '101', beds: 4 });
  const resident = worker(c, 'Fixture resident', 'R577');
  const allocation = await post('WSUP', 'ws', '/allocations', { campId: camp.id, roomId: room.rooms[0].id, personType: 'WORKER', personId: resident.id });
  await post('WSUP', 'ws', '/allocations/' + allocation.id + '/check-in', {});
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), '/hse/security-incidents');
  const record = page.getByRole('link', { name: incident.docNo }).first();
  await expect(record).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p576/' + info.project.name + '.png'), fullPage: true });
  await expect(page.getByTestId('hse-si-form')).toHaveCount(0);
  if (info.project.name === 'mobile') {
    const opener = page.getByTestId('filter-sheet-open');
    await opener.click();
    await expect(page.getByTestId('filter-sheet')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
  }
  const search = page.getByRole('searchbox', { name: /security incidents/i });
  await search.fill('Missing gate equipment');
  await expect(page).toHaveURL(/Missing/);
  await record.click();
  await expect(page.getByTestId('hse-secinc-object')).toContainText('Missing gate equipment');
  await page.goBack();
  await expect(search).toHaveValue('Missing gate equipment');
  await expect(record).toBeVisible();
  await expect((await menu(page)).locator('a[href="/hse/security-incidents"]')).toHaveCount(1);
  await page.goto('/hse/camp');
  await expect(page.getByTestId('hse-occ-total')).toHaveText('4 beds, 1 occupied, 3 free');
  await expect(page.getByTestId('hse-occ-row')).toContainText('North camp');
  await noOverflow(page);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p577/' + info.project.name + '.png'), fullPage: true });
  // Keep the actual report rows and put the snapshot on the India calendar boundary.
  await page.route('**/api/v1/hse/camp-occupancy', async route => {
    const response = await route.fetch();
    const payload = await response.json();
    payload.data.asOf = '2026-10-31T18:30:00.000Z';
    await route.fulfill({ response, json: payload });
  });
  await page.reload();
  const timestamp = page.locator('time[datetime="2026-10-31T18:30:00.000Z"]');
  await expect(timestamp).toBeVisible();
  await expect(timestamp).toContainText(/Nov.*1,? 2026|1 Nov 2026/);
  await expect(page.getByTestId('hse-occ-export')).toHaveCount(0);
  await expect((await menu(page)).locator('a[href="/hse/camp"]')).toHaveCount(1);
  await page.goto('/hse/camp?muster=' + camp.id);
  await expect(page.getByTestId('hse-muster')).toContainText('Fixture resident');
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByTestId('hse-muster-pdf').click()]);
  expect((await readFile(await pdf.path())).subarray(0, 5).toString()).toBe('%PDF-');

  const empty = await post('HRMGR', 'hm', '/camps', { projectId: s.A, siteId: s.site, code: 'SOUTH', name: 'South camp' });
  const ws = (await open(browser, info, c, 'WSUP', s.u('ws'), '/hse/camp')).page;
  const filter = ws.getByTestId('hse-occ-filter');
  await filter.focus();
  await expect(filter).toBeFocused();
  expect((await filter.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await filter.selectOption(String(empty.id));
  await expect(ws.getByTestId('hse-occ-total')).toHaveText('0 beds, 0 occupied, 0 free');
  const path = '**/camp-occupancy?campId=' + camp.id;
  await ws.route(path, route => route.fulfill({ status: 503, body: '{}' }));
  await filter.selectOption(String(camp.id));
  await expect(ws.getByTestId('error-state')).toBeVisible();
  await expect(filter).toHaveValue(String(camp.id));
  await ws.unroute(path);
  await ws.getByTestId('error-state').getByRole('button').click();
  await expect(ws.getByTestId('hse-occ-row')).toHaveCount(1);
  await expect(ws.getByTestId('hse-occ-total')).toHaveText('4 beds, 1 occupied, 3 free');
  const [csv] = await Promise.all([ws.waitForEvent('download'), ws.getByTestId('hse-occ-export').click()]);
  expect((await readFile(await csv.path(), 'utf8')).trimEnd().split(/\r?\n/)).toEqual([
    '\uFEFFCamp,Beds,Occupied,Free,Occupancy %,In camp now', 'North camp,4,1,3,25,1',
  ]);

  const manager = (await open(browser, info, c, 'SECMGR', s.u('sm'), '/hse/security-incidents?id=' + incident.id)).page;
  const print = manager.getByTestId('hse-print');
  const printPath = '**/api/v1/hse/security-incidents/' + incident.id + '/print';
  await manager.route(printPath, route => route.abort());
  await print.click();
  await expect(manager.getByRole('alert')).toContainText(/export|download/i);
  await manager.unroute(printPath);
  const [incidentPdf] = await Promise.all([manager.waitForEvent('download'), manager.getByTestId('hse-print').click()]);
  expect((await readFile(await incidentPdf.path())).subarray(0, 5).toString()).toBe('%PDF-');
  const denied = (await open(browser, info, c, 'CSUP', 'site-supervisor', '/hse/security-incidents')).page;
  for (const route of ['/hse/security-incidents', '/hse/camp']) {
    await denied.goto(route);
    await expect(denied.getByTestId('no-permission')).toBeVisible();
    await expect((await menu(denied)).locator('a[href="' + route + '"]')).toHaveCount(0);
  }
  for (const [route, flag] of [['/hse/camp', 'ff.hse.p1907'], ['/hse/security-incidents', 'ff.hse.p1906']]) {
    await api(request, c, 'SYSADM', 'setup', 'patch', '/core/feature-flags/' + flag, {
      scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify rollout' });
    await page.goto(route);
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(page)).locator('a[href="' + route + '"]')).toHaveCount(0);
  }
});

test('A lost incident creation response recovers one report and the closure is approved', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const c = await company(request, 'I576' + info.project.name[0].toUpperCase());
  const s = world(c, 'closure', [['ss', 'SECSUP'], ['sm', 'SECMGR'], ['he', 'HSEE']]);
  const { page } = await open(browser, info, c, 'SECSUP', s.u('ss'), '/hse/security-incidents');
  await page.getByTestId('hse-si-form').locator('summary').click();
  await page.getByTestId('hse-project').selectOption(String(s.A));
  await page.getByTestId('hse-site').selectOption(String(s.site));
  const what = page.getByTestId('hse-si-what');
  await what.fill('Damaged site lock');
  const sent = [];
  await page.route('**/api/v1/hse/security-incidents', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    sent.push({ key: route.request().headers()['idempotency-key'], body: route.request().postDataJSON() });
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    if (sent.length === 1) return route.abort();
    return route.fulfill({ response });
  });
  const send = page.getByTestId('hse-si-send');
  await send.click();
  await expect(page.getByTestId('hse-si-error')).toBeVisible();
  await expect(what).toHaveValue('Damaged site lock');
  await page.clock.setFixedTime(new Date(Date.now() + 65_000));
  await send.click();
  const object = page.getByTestId('hse-secinc-object');
  await expect(object).toHaveAttribute('data-status', 'DRAFT');
  expect(sent).toHaveLength(2);
  expect(sent[0].key).toBeTruthy();
  expect(sent[0]).toEqual(sent[1]);
  await page.getByTestId('hse-si-inv').fill('Lock and storage area inspected');
  await page.getByTestId('hse-si-save').click();
  await expect(page.getByTestId('hse-si-note')).toBeVisible();
  await page.getByTestId('hse-submit').click();
  await expect(object).toHaveAttribute('data-status', 'SUBMITTED');
  const manager = (await open(browser, info, c, 'SECMGR', s.u('sm'), new URL(page.url()).pathname + new URL(page.url()).search)).page;
  await manager.getByTestId('hse-approve').click();
  await expect(manager.getByTestId('hse-secinc-object')).toHaveAttribute('data-status', 'APPROVED');
  await page.goto('/hse/camp');
  await expect(page.getByTestId('hse-occ-total')).toContainText('0 beds');
  await expect(page.getByTestId('hse-occ-row')).toHaveCount(0);
});
