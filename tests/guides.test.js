import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registeredPages } from '../e2e/pages.js';
import { TEMPLATE_PERMISSIONS } from '../src/server/platform/authz/templates.js';
import { GUIDE_LANGS, ROLES, TASKS, tasksForRoute } from '../src/shared/guides/site-roles.js';
import { GUIDE_ROUTES } from '../src/shared/guides/routes.js';
import { allFiles } from '../scripts/build_guides.mjs';

// PACK-51 (30.09): the role guides of the site roles. Every step is tied to a page that exists and that the role may open; every task is in
// English, Hindi and Telugu with the same steps; the Help panel's small index and the printed guides follow the same source.
const pages = new Map(registeredPages().map((p) => [p.route, p]));
const DEVANAGARI = /[ऀ-ॿ]/; const TELUGU = /[ఀ-౿]/;

test('PACK-51 each guide task is done on a registered page, and every role can open the pages of its tasks', () => {
  for (const [id, task] of Object.entries(TASKS)) assert.ok(pages.has(task.route), `${id}: ${task.route} is not a registered page`);
  for (const role of ROLES) {
    assert.ok(TEMPLATE_PERMISSIONS[role.code], `${role.code} is a role template`);
    for (const id of role.tasks) {
      const page = pages.get(TASKS[id].route);
      assert.ok(!page.permission || TEMPLATE_PERMISSIONS[role.code].includes(page.permission), `${role.code} cannot open ${page.route} (${page.permission}) for task ${id}`);
    }
  }
  assert.deepEqual(ROLES.map((r) => r.code), ['SE', 'CSUP', 'WSUP', 'SK'], 'Site Engineer, Supervisor, Foreman, Store Keeper');
});

test('PACK-51 every task and role name is in English, Hindi and Telugu, with the same number of steps, in the right script', () => {
  for (const [id, task] of Object.entries(TASKS)) {
    for (const lang of GUIDE_LANGS) { assert.ok(task.title[lang]?.length > 3, `${id} title ${lang}`); assert.ok(task.steps[lang]?.length >= 3, `${id} steps ${lang}`); }
    assert.equal(task.steps.hi.length, task.steps.en.length, `${id}: Hindi has as many steps as English`);
    assert.equal(task.steps.te.length, task.steps.en.length, `${id}: Telugu has as many steps as English`);
    assert.ok(DEVANAGARI.test(task.title.hi) && task.steps.hi.every((s) => DEVANAGARI.test(s)), `${id} Hindi in Devanagari`);
    assert.ok(TELUGU.test(task.title.te) && task.steps.te.every((s) => TELUGU.test(s)), `${id} Telugu in Telugu script`);
  }
  for (const role of ROLES) for (const lang of GUIDE_LANGS) assert.ok(role.name[lang], `${role.code} ${lang}`);
  assert.ok(Object.values(TASKS).filter((x) => x.video).length >= 6, 'video scripts for the top tasks');
});

test('PACK-51 the Help panel\'s route index matches the guide tasks, and the printed guides are current', () => {
  const derived = {};
  for (const [id, task] of Object.entries(TASKS)) (derived[task.route] ??= []).push(id);
  assert.deepEqual(GUIDE_ROUTES, derived);
  assert.deepEqual(tasksForRoute('/inv/grn-new').map((x) => x.id), ['grn']);
  const files = allFiles();
  assert.equal(Object.keys(files).length, ROLES.length * 3 + 3);
  for (const [name, body] of Object.entries(files)) assert.equal(existsSync(`docs/erp/guides/${name}`) && readFileSync(`docs/erp/guides/${name}`, 'utf8'), body, `docs/erp/guides/${name} is current (node scripts/build_guides.mjs)`);
});
