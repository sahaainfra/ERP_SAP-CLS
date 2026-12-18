import { test, expect } from '@playwright/test';
import { api, company, fill, db, noOverflow, open, watch, world, worker } from './hse-helpers.js';
import { evidence } from './output.js';

// Part 19.06 in the browser: a guard registers a walk-in visitor at the gate; the host approves; the guard lets the visitor in and out by badge; a patrol scan is recorded; the roster is made and approved; a security incident is reported and investigated. Desktop and mobile.
const OUT = evidence('docs/erp/screenshots/hse-security');
const shot = async (page, name, info) => page.screenshot({ path: `${OUT}/${info.project.name}-${name}.png`, fullPage: true });
test('Security: visitor gate with host approval, patrol scan, roster board, security incident', async ({ browser, request }, info) => {
  test.setTimeout(150_000);
  const t = `y${info.project.name === 'mobile' ? 'm' : 'd'}${Date.now().toString(36).slice(-4)}`; const c = await company(request, t.toUpperCase()); const s = world(c, t, [['gd', 'GUARD'], ['se', 'SE'], ['ss', 'SECSUP'], ['sm', 'SECMGR'], ['pm', 'PM']]); const g = worker(c, 'Guard Ganesh', `G${t.slice(-3)}`);
  const d = db(); const ag = fill(d, 'mdm_partners', { company_id: c, code: `AG${t.slice(-3)}`, legal_name: 'Safe Guards Agency', partner_status: 'ACTIVE' }); d.prepare('UPDATE lab_workers SET contractor_id = ? WHERE id = ?').run(ag, g.id); fill(d, 'lab_contractor_compliance', { company_id: c, contractor_id: ag, licence_valid_until: '2035-01-01' }); d.close();
  const post = await api(request, c, 'SECMGR', s.u('sm'), 'post', '/hse/security-posts', { projectId: s.A, siteId: s.site, code: 'GATE-1', name: 'Main gate', requiredGuards: 1, agencyId: ag }); const cp = await api(request, c, 'SECSUP', s.u('ss'), 'post', '/hse/checkpoints', { siteId: s.site, postId: post.id, code: 'CP-1', name: 'North fence', intervalMin: 60 });
  const gd = await open(browser, info, c, 'GUARD', s.u('gd'), '/hse/visitor-gate', { reportPath: '/api/v1/hse/visitors/options' }); const p = gd.page; const errors = watch(p);
  await expect(p.getByTestId('hse-visitor-gate')).toBeVisible(); await p.getByTestId('hse-project').selectOption(String(s.A)); await p.getByTestId('hse-site').selectOption(String(s.site)); await p.getByTestId('hse-vis-name').fill('Anil Sharma'); await p.getByTestId('hse-vis-id').fill('123456789012'); await p.getByTestId('hse-vis-host').selectOption(s.u('se')); await p.getByTestId('hse-vis-purpose').fill('Review of the slab work'); await noOverflow(p); await shot(p, '1-gate', info);
  await p.getByTestId('hse-vis-save').click(); await expect(p.getByTestId('hse-vis-last')).toContainText('Waiting for the host');
  await p.goto('/hse/visitors'); await expect(p.getByTestId('hse-visitors')).toBeVisible(); await p.getByRole('link', { name: /VIS/ }).first().click(); await expect(p.getByTestId('hse-visitor-object')).toHaveAttribute('data-state', 'AWAITING_HOST'); const url = p.url().replace(/^https?:\/\/[^/]+/, '');
  const se = await open(browser, info, c, 'SE', s.u('se'), url); await se.page.getByTestId('hse-vis-approve').click(); await expect(se.page.getByTestId('hse-visitor-object')).toHaveAttribute('data-state', 'APPROVED'); await expect(se.page.getByTestId('hse-vis-badge-card')).toBeVisible(); const badge = (await se.page.getByTestId('hse-vis-badge-card').locator('code').innerText()).trim(); await noOverflow(se.page); await shot(se.page, '2-approved', info);
  await p.goto('/hse/visitor-gate'); await p.getByTestId('hse-vis-badge').fill(badge); await p.getByTestId('hse-vis-in').click(); await expect(p.getByTestId('hse-vis-last')).toContainText('Inside'); await p.getByTestId('hse-vis-badge').fill(badge); await p.getByTestId('hse-vis-out').click(); await expect(p.getByTestId('hse-vis-last')).toContainText('Left');
  await p.goto('/hse/patrol-scan'); await p.getByTestId('hse-pat-badge').fill(g.badge); await p.getByTestId('hse-pat-token').fill(cp.token); await noOverflow(p); await p.getByTestId('hse-pat-go').click(); await expect(p.getByTestId('hse-pat-done-row')).toHaveCount(1); await shot(p, '3-patrol', info);
  const ss = await open(browser, info, c, 'SECSUP', s.u('ss'), '/hse/patrol-compliance'); await ss.page.getByTestId('hse-pc-site').selectOption(String(s.site)); await expect(ss.page.getByTestId('hse-pc-table')).toBeVisible(); await noOverflow(ss.page); await shot(ss.page, '4-compliance', info);
  await ss.page.goto('/hse/rosters?new=1'); await ss.page.getByTestId('hse-project').selectOption(String(s.A)); await ss.page.getByTestId('hse-site').selectOption(String(s.site)); await ss.page.getByTestId('hse-ros-post').selectOption(String(post.id)); await ss.page.getByTestId('hse-ros-guard').selectOption({ index: 1 }); await ss.page.getByTestId('hse-ros-add').click(); await expect(ss.page.getByTestId('hse-ros-count')).toContainText('1 assignment');
  const keys = [];
  await ss.page.route('**/api/v1/hse/rosters', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    keys.push(route.request().headers()['idempotency-key']);
    const response = await route.fetch();
    if (keys.length === 1) {
      expect(response.status()).toBe(201);
      return route.abort();
    }
    return route.fulfill({ response });
  });
  await ss.page.getByTestId('hse-ros-save').click();
  await expect(ss.page.getByTestId('hse-ros-error')).toBeVisible();
  await expect(ss.page.getByTestId('hse-ros-count')).toContainText('1 assignment');
  await ss.page.getByTestId('hse-ros-save').click();
  await expect(ss.page.getByTestId('hse-roster-object')).toHaveAttribute('data-status', 'DRAFT');
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
 await ss.page.getByTestId('hse-submit').click(); await expect(ss.page.getByTestId('hse-roster-object')).toHaveAttribute('data-status', 'SUBMITTED'); const rurl = ss.page.url().replace(/^https?:\/\/[^/]+/, '');
  const sm = await open(browser, info, c, 'SECMGR', s.u('sm'), rurl); await sm.page.getByTestId('hse-approve').click(); await expect(sm.page.getByTestId('hse-roster-object')).toHaveAttribute('data-status', 'APPROVED'); await sm.page.goto('/hse/rosters'); await sm.page.getByTestId('hse-rb-site').selectOption(String(s.site)); await expect(sm.page.getByTestId('hse-rb-row')).toHaveCount(1); await noOverflow(sm.page); await shot(sm.page, '5-roster', info);
  await p.goto('/hse/security-incidents'); await p.getByText('Report a security incident').click(); await p.getByTestId('hse-project').selectOption(String(s.A)); await p.getByTestId('hse-site').selectOption(String(s.site)); await p.getByTestId('hse-si-what').fill('Ten bags of cement missing from the open yard'); await p.getByTestId('hse-si-send').click(); await expect(p.getByTestId('hse-secinc-object')).toHaveAttribute('data-status', 'DRAFT'); await noOverflow(p); await shot(p, '6-incident', info);
  const pm = await open(browser, info, c, 'PM', s.u('pm'), '/hse/security-incidents'); await expect(pm.page.getByTestId('hse-security-incidents')).toBeVisible(); await noOverflow(pm.page);
  expect(errors, errors.join('\n')).toEqual([]);
});
