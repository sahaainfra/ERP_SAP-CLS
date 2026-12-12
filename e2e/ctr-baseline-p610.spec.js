import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { open } from './hse-helpers.js';
import { ctrPvcWorld, mbWorld } from './ctr-fixture.js';

// One-off capture of P610–P615 as they stood before the page work, kept for the audit report (not in a config's testMatch).
const dir = 'audit-reports/p610-p615/baseline';
const small = (page) => page.evaluate(() => [...document.querySelectorAll('main a, main button, main input, main select, main summary')].filter((e) => e.getClientRects().length).map((e) => { const b = e.getBoundingClientRect(); return [b.width, b.height]; }).filter(([wd, h]) => wd < 44 || h < 44).length);
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
async function snap(page, info, name, path, id) { await page.goto(path); await expect(page.getByTestId(id)).toBeVisible(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(400); await page.screenshot({ path: `${dir}/${info.project.name}-${name}.png`, fullPage: true }); console.log(`${info.project.name} ${name} wide=${await wide(page)} small=${await small(page)}`); }
test('P610–P615 baseline', async ({ browser, request }, info) => {
  test.setTimeout(300_000); mkdirSync(dir, { recursive: true }); const tag = `v${info.project.name[0]}${Date.now().toString(36).slice(-5)}`;
  const w = await ctrPvcWorld(request, tag);
  const qs = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/ctr/pvc'); await snap(qs.page, info, 'pvc', '/ctr/pvc', 'ctr-pvc');
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/ctr/pvc'); await snap(pm.page, info, 'pvc-pm', '/ctr/pvc', 'ctr-pvc');
  const cm = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), '/ctr/escalations'); const p = cm.page;
  await snap(p, info, 'escalations', '/ctr/escalations', 'ctr-escalations'); await snap(p, info, 'escalation-new', '/ctr/escalations?new=1', 'ctr-es-form');
  await p.getByTestId('ctr-es-save').evaluate((b) => b.disabled).then((d) => console.log(`${info.project.name} escalation save disabled on an empty form: ${d}`));
  await snap(p, info, 'escalation-approved', `/ctr/escalations?id=${w.es1.id}`, 'ctr-es-object'); await snap(p, info, 'ld-exposure', '/ctr/ld-exposure', 'ctr-ld');
  await snap(p, info, 'ld-exposure-project', `/ctr/ld-exposure?projectId=${w.s.A}`, 'ctr-ld');
  await snap(pm.page, info, 'escalations-pm', '/ctr/escalations', 'ctr-escalations'); await snap(pm.page, info, 'ld-exposure-pm', '/ctr/ld-exposure', 'ctr-ld');
  const m = await mbWorld(request, `${tag}m`);
  const se = await open(browser, info, m.c, 'SE', m.s.u('se'), '/bill/mb-record'); await snap(se.page, info, 'mb-record', '/bill/mb-record', 'bill-mb-form');
  await snap(se.page, info, 'mb-entries', '/bill/mb-entries', 'bill-mb-list'); await snap(se.page, info, 'mb-entry-draft', `/bill/mb-entries?id=${m.e2.id}`, 'bill-mb-object');
  const mq = await open(browser, info, m.c, 'QS', m.s.u('qs'), '/bill/mb-abstract'); await mq.page.waitForLoadState('networkidle'); await mq.page.getByTestId('bill-abs-project').selectOption(String(m.s.A)); await mq.page.waitForTimeout(600); await mq.page.screenshot({ path: `${dir}/${info.project.name}-mb-abstract.png`, fullPage: true });
  const mp = await open(browser, info, m.c, 'PM', m.s.u('pm'), '/bill/mb-abstract'); await mp.page.waitForLoadState('networkidle'); await mp.page.waitForTimeout(400); await mp.page.screenshot({ path: `${dir}/${info.project.name}-mb-abstract-pm.png`, fullPage: true });
  console.log(`${info.project.name} abstract for the project manager: ${(await mp.page.locator('main').innerText()).slice(0, 160).replace(/\s+/g, ' ')}`);
});
