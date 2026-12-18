import { registeredPages } from '../e2e/pages.js';
import { routeLabel } from '../src/shared/i18n/routeLabel.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { governedPagePermissions } from '../src/shared/governedAccess.js';
import { entryFor, guard } from '../src/client/platform/shell/nav.js';
import { canWith, menuFor } from '../src/client/platform/access/index.js';

const access = {
  companyWide: ['org.view', 'core.fy.view'],
  anywhere: ['org.view', 'core.fy.view', 'org.project.manage'],
  scopes: { 'org.project.manage': { projects: [3], sites: [9] } },
};

test('FR-10 can(permission, record): company-wide holds for any record, a scoped grant only for its own projects and sites', () => {
  assert.equal(canWith(access, 'org.view'), true);
  assert.equal(canWith(access, 'org.view', { projectId: 99 }), true, 'held for the whole company');
  assert.equal(canWith(access, 'org.project.manage'), true, 'held somewhere');
  assert.equal(canWith(access, 'org.project.manage', { projectId: 3 }), true);
  assert.equal(canWith(access, 'org.project.manage', { projectId: 4 }), false);
  assert.equal(canWith(access, 'org.project.manage', { siteId: 9 }), true);
  assert.equal(canWith(access, 'org.project.manage', { siteId: 10 }), false);
  assert.equal(canWith(access, 'org.project.manage', {}), false, 'a company-level record is not reached by a scoped grant');
  assert.equal(canWith(access, 'core.settings.configure'), false, 'deny by default');
  assert.equal(canWith(null, 'org.view'), false, 'nothing is shown before the access is known');
});

test('menu filtering by permission keeps entries the person holds anywhere', () => {
  const routes = [{ path: '/a', permission: 'org.view' }, { path: '/b', permission: 'iam.role.view' }, { path: '/c' }, { path: '/d', permission: 'org.project.manage' }];
  assert.deepEqual(menuFor(access, routes).map((r) => r.path), ['/a', '/c', '/d']);
  assert.deepEqual(menuFor(null, routes).map((r) => r.path), ['/c']);
});

test('Governed Reports admits source readers and certifiers through the menu and the route', () => {
  const route = { path: '/bi/governed', permission: governedPagePermissions };
  for (const permission of governedPagePermissions) {
    const access = { companyWide: [], anywhere: [permission] };
    assert.deepEqual(menuFor(access, [route]), [route]);
    assert.equal(guard({ groups: [] }, route.path, { knownRoute: true, route, permissions: [permission] }).ok, true);
  }
  assert.deepEqual(menuFor({ companyWide: [], anywhere: ['proj.project.view'] }, [route]), []);
  assert.equal(guard({ groups: [] }, route.path, { knownRoute: true, route, permissions: [] }).reason, 'permission');
});

test('Work Management requires the signed-in preview navigation entry even on a direct link', () => {
  const page = registeredPages(['ui']).find(p => p.route === '/agentic');
  assert.equal(page.label, 'Agentic Work Management');
  assert.equal(page.permission, 'self');
  assert.throws(() => routeLabel('shell.missing.key'), /Missing route label/);
  const route = { path: page.route, permission: page.permission };
  const options = { knownRoute: true, route, permissions: ['tsk.team.view'] };
  assert.equal(guard({ groups: [] }, route.path, options).reason, 'permission');
  const entry = { code: 'agentic', route: route.path };
  const nav = { groups: [{ code: 'g-mywork', label: 'My Work', placement: 'sidebar', pages: [entry] }] };
  assert.deepEqual(guard(nav, route.path, options), { ok: true, entry: entryFor(nav, route.path) });
});
