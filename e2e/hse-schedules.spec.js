import { expect, test } from '@playwright/test';
import { api, company, db, fill, noOverflow, open, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

const path = '/hse/inspection-schedules';

function checklist(c) {
  const d = db();
  try {
    return fill(d, 'qa_checklist_templates', { company_id: c, code: 'ACCESS', name: 'Access checklist', module: 'HSE', status: 'APPROVED' });
  } finally { d.close(); }
}

test('HSEE reads and returns to a filtered inspection schedule', async ({ browser, request }, info) => {
  const c = await company(request, 'S563' + info.project.name[0].toUpperCase());
  const s = world(c, 'cycle-' + info.project.name, [['he', 'HSEE'], ['se', 'SE'], ['cs', 'CSUP']]);
  const body = { code: 'WEEKLY', title: 'Access tower checks', registerType: 'SCAFFOLD',
    projectId: s.A, siteId: s.site, templateId: checklist(c), frequencyDays: 7, nextDue: '2026-01-15' };
  const item = await api(request, c, 'HSEE', s.u('he'), 'post', path, body);
  await api(request, c, 'HSEE', s.u('he'), 'post', path, { ...body, code: 'MONTHLY', title: 'Electrical checks', registerType: 'ELECTRICAL', frequencyDays: 30, nextDue: '2030-01-12' });
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  const list = page.getByTestId('list-hse.schedules');
  await expect(list.getByTestId('list-count')).toHaveText('(2)');
  await expect(list.getByText(item.title, { exact: true }).first()).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p563/' + info.project.name + '.png'), fullPage: true });
  await expect(list.getByTestId('export-menu')).toHaveCount(0);
  const search = list.getByRole('searchbox');
  await search.fill('Missing schedule');
  await expect(list.getByTestId('list-count')).toHaveText('(0)');
  await search.fill('tower');
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  if (info.project.name === 'mobile') {
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
  }
  const record = list.getByRole('link', { name: /WEEKLY/ });
  expect((await record.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await record.click();
  const detail = page.getByTestId('hse-schedule-detail');
  await expect(detail.getByRole('heading', { name: item.title })).toBeVisible();
  await expect(detail).toContainText('Access checklist');
  await expect(detail).toContainText('Overdue');
  await page.goBack();
  await expect(search).toHaveValue('tower');

  const d = db();
  try {
    const put = d.prepare("INSERT INTO hse_inspection_schedules (company_id, org_project_id, org_site_id, code, title, register_type, template_id, frequency_days, next_due) VALUES (?, ?, ?, ?, 'Depot checks', 'EQUIPMENT', ?, 7, '2030-02-01')");
    for (let n = 1; n <= 27; n++) put.run(c, s.A, s.site, 'DEP-' + String(n).padStart(2, '0'), body.templateId);
  } finally { d.close(); }
  await page.goto(path + '?q=Depot&filter[type]=EQUIPMENT&sort=code&page=2');
  await expect(list.getByTestId('list-count')).toHaveText('(27)');
  await expect(list.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await list.getByRole('link', { name: /DEP-27/ }).click();
  await expect(detail).toContainText('DEP-27');
  await page.goBack();
  await expect(list.getByRole('link', { name: /DEP-26/ })).toBeVisible();
  const params = new URL(page.url()).searchParams;
  expect(['q', 'filter[type]', 'sort', 'page'].map(k => params.get(k))).toEqual(['Depot', 'EQUIPMENT', 'code', '2']);
  if (info.project.name === 'desktop') {
    await list.getByTestId('views-menu').locator('summary').click();
    await list.getByLabel('View name').fill('Depot inspections');
    await list.getByRole('button', { name: 'Save view' }).click();
    await expect(list.getByTestId('list-notice')).toContainText('Depot inspections');
  }
  const href = 'a[href="' + path + '"]';
  await expect((await menu(page)).locator(href)).toHaveCount(1);
  const viewer = (await open(browser, info, c, 'SE', s.u('se'), path)).page;
  const requests = [];
  viewer.on('request', req => requests.push(new URL(req.url()).pathname));
  await viewer.reload();
  await expect(viewer.getByTestId('list-count')).toHaveText('(29)');
  await expect(viewer.getByTestId('hse-sch-form')).toHaveCount(0);
  expect(requests).not.toContain('/api/v1/hse/inspection-schedules/options');
  const denied = (await open(browser, info, c, 'CSUP', s.u('cs'), path + '?id=' + item.id)).page;
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).locator(href)).toHaveCount(0);
  await api(request, c, 'SYSADM', 'admin', 'patch', '/core/feature-flags/ff.hse.p1904', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Check inspection schedule rollout',
  });
  await page.goto(path);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator(href)).toHaveCount(0);
});

test('HSEE creates one schedule when lookup and save responses are interrupted', async ({ browser, request }, info) => {
  const c = await company(request, 'R563' + info.project.name[0].toUpperCase());
  const s = world(c, 'retry-' + info.project.name, [['he', 'HSEE']]);
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  const form = page.getByTestId('hse-sch-form');
  await form.locator('summary').click();
  const save = form.getByTestId('hse-sch-save');
  await expect(form.getByRole('status')).toContainText('approved checklist');
  await expect(save).toBeDisabled();
  const template = checklist(c);
  const options = '**/api/v1/hse/inspection-schedules/options';
  await page.route(options, route => route.abort());
  await page.reload();
  await form.locator('summary').click();
  await form.getByTestId('hse-sch-code').fill('MONTHLY');
  await form.getByTestId('hse-sch-title').fill('Monthly tower checks');
  await expect(form.getByTestId('error-state')).toBeVisible();
  await page.unroute(options);
  await form.getByTestId('error-state').getByRole('button').click();
  await form.getByTestId('hse-project').selectOption(String(s.A));
  await form.getByTestId('hse-site').selectOption(String(s.site));
  await form.getByTestId('hse-sch-template').selectOption(String(template));
  const frequency = form.getByRole('spinbutton');
  await frequency.fill('0');
  await save.click();
  await expect(frequency).toBeFocused();
  await frequency.fill('30');
  const keys = [];
  await page.route('**/api/v1/hse/inspection-schedules', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    keys.push(route.request().headers()['idempotency-key']);
    if (keys.length > 1) return route.continue();
    expect((await route.fetch()).status()).toBe(201);
    await route.abort();
  });
  await save.click();
  await expect(form.getByTestId('hse-sch-error')).toBeVisible();
  await expect(form.getByTestId('hse-sch-title')).toHaveValue('Monthly tower checks');
  await save.click();
  await expect(form.getByTestId('hse-sch-note')).toBeVisible();
  await expect(save).toBeDisabled();
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
  await expect(page.getByTestId('list-count')).toHaveText('(1)');
});
