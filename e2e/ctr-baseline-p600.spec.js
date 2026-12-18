import { auditEvidence } from './output.js';
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { open } from './hse-helpers.js';
import { ctrSubWorld } from './ctr-fixture.js';

// Keep the original audit captures unchanged when this spec runs in CI.
const ROUTES = [['work-orders', 'ctr-work-orders'], ['wo-margin', 'ctr-wo-margin-report'], ['subcontractors', 'ctr-subcontractors'], ['sub-compliance', 'ctr-sub-compliance'], ['sub-strength', 'ctr-sub-strength'], ['variations', 'ctr-variations'], ['variation-summary', 'ctr-var-summary'], ['claims', 'ctr-claims'], ['claim-watchlist', 'ctr-watchlist'], ['disputes', 'ctr-disputes']];
test('P600–P609 baseline', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const tag = `b${info.project.name[0]}${Date.now().toString(36).slice(-5)}`; const w = await ctrSubWorld(request, tag);
  const dir = auditEvidence('p600-p609/baseline'); mkdirSync(dir, { recursive: true });
  const { page, settle } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), '/ctr/work-orders', { probe: true });
  for (const [r, id] of ROUTES) {
    await page.goto(`/ctr/${r}`);
    await expect(page.getByTestId(id)).toBeVisible();
    // The shell polls in the background. Wait for page data and fonts on each route.
    await settle();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${dir}/${info.project.name}-${r}.png`, fullPage: true });
  }
  const m = await page.evaluate(() => [...document.querySelectorAll('main a, main button, main input, main select, main summary')].filter((e) => e.getClientRects().length).map((e) => { const b = e.getBoundingClientRect(); return [b.width, b.height]; }).filter(([wd, h]) => wd < 44 || h < 44).length);
  console.log(`${info.project.name} wide=${await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)} small-last-page=${m}`);
});
