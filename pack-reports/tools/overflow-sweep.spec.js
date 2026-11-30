// PACK-44: every registered page (the denominator of 30.03: e2e/pages.js) on a phone, at 320, 375 and 430 px in English and at 320 px in Hindi and Telugu,
// as a super administrator. For each visit:
//   critical  the page itself scrolls sideways (document wider than the screen): the person has to pan the whole page;
//   clipped   an element of the page reaches past the right edge of the screen while no scrolling box of its own holds it (a table in its .table-wrap is fine).
// Results: pack-reports/overflow-sweep.json; a screenshot of each critical visit in pack-reports/overflow-sweep/ (ignored by git).
//   PW_EXE=/opt/pw-browsers/chromium npx playwright test -c pack-reports/tools/playwright.overflow.config.js
/* global document, getComputedStyle, window */ // measure() runs in the page
import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { registeredPages } from '../../e2e/pages.js';

const OUT = 'pack-reports/overflow-sweep';
const ONLY = process.env.SWEEP_ONLY ? new Set(process.env.SWEEP_ONLY.split(',')) : null;
const RUNS = (process.env.SWEEP_RUNS ?? 'en:320,en:375,en:430,hi:320,te:320').split(',').map((x) => { const [lang, w] = x.split(':'); return { lang, width: Number(w) }; });
const H = (company, user) => ({ 'x-erp-user': user, 'x-erp-roles': 'SYSADM', 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `sw-${Date.now()}-${Math.random().toString(36).slice(2)}` });

const measure = () => {
  const vw = document.documentElement.clientWidth;
  const critical = document.documentElement.scrollWidth - vw;
  const scrolls = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) return true; } return false; };
  const out = [];
  const main = document.querySelector('main') ?? document.body;
  for (const el of main.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || r.right <= vw + 1) continue;
    if (getComputedStyle(el).position === 'fixed' || scrolls(el)) continue;
    // report the outermost element only
    if (out.some((o) => o.el.contains(el))) continue;
    out.push({ el, tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 60), testid: el.getAttribute('data-testid'), over: Math.round(r.right - vw), text: (el.innerText || '').trim().slice(0, 50) });
  }
  return { critical, clipped: out.slice(0, 12).map(({ el: _el, ...o }) => o), clippedCount: out.length, where: window.location.pathname };
};

test('PACK-44 every page on a phone: no sideways scroll, nothing past the edge', async ({ browser, request }, info) => {
  test.setTimeout(14_400_000);
  mkdirSync(OUT, { recursive: true });
  const c = (await (await request.post('/api/v1/iam/org/companies', { headers: H(1, 'sw-setup'), data: { code: 'SWEEP44', legalName: 'Sweep Infra Pvt Ltd', shortName: 'SWEEP' } })).json()).data.id;
  const pages = registeredPages().filter((p) => !p.onboardingOnly && (!ONLY || ONLY.has(p.route)));
  const results = [];
  for (const run of RUNS) {
    const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: { width: run.width, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    await context.addInitScript((v) => { localStorage.setItem('erp.dev.identity', JSON.stringify(v.id)); localStorage.setItem('erp.appearance', JSON.stringify({ theme: 'light', density: 'comfortable', language: v.lang })); }, { id: { user: 'sw-super', roles: 'SUPADM', company: String(c) }, lang: run.lang });
    const page = await context.newPage();
    for (const p of pages) {
      let m;
      try {
        await page.goto(p.route);
        await expect(page.locator('main')).toBeVisible({ timeout: 30_000 });
        await expect(page.getByTestId('page-loading')).toHaveCount(0, { timeout: 30_000 });
        await page.waitForTimeout(250);
        m = await page.evaluate(measure);
      } catch (e) { m = { error: String(e).slice(0, 160) }; }
      const row = { route: p.route, module: p.module, lang: run.lang, width: run.width, ...m };
      if (m.critical > 0) await page.screenshot({ path: `${OUT}/${p.route.replace(/\W+/g, '_')}-${run.lang}-${run.width}.png` }).catch(() => {});
      results.push(row);
    }
    await context.close();
    writeFileSync('pack-reports/overflow-sweep.json', JSON.stringify(results, null, 1));
  }
  const crit = results.filter((r) => r.critical > 0);
  console.log(`SWEEP visits ${results.length}, critical ${crit.length}, with clipped elements ${results.filter((r) => r.clippedCount > 0).length}, errors ${results.filter((r) => r.error).length}`);
});
