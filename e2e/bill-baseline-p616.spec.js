import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { open } from './hse-helpers.js';
import { billQtyWorld } from './ctr-fixture.js';

// One-off capture of P616–P620 as they stood before the page work, kept for the audit report (not in a config's testMatch).
const dir = 'audit-reports/p616-p620/baseline';
const small = (page) => page.evaluate(() => [...document.querySelectorAll('main a, main button, main input, main select, main summary')].filter((e) => e.getClientRects().length).map((e) => { const b = e.getBoundingClientRect(); return [b.width, b.height]; }).filter(([wd, h]) => wd < 44 || h < 44).length);
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const log = (info, s) => console.log(`${info.project.name} ${s}`);
async function snap(page, info, name, path, id) { if (path) await page.goto(path); await expect(page.getByTestId(id)).toBeVisible(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(400); await page.screenshot({ path: `${dir}/${info.project.name}-${name}.png`, fullPage: true }); log(info, `${name} wide=${await wide(page)} small=${await small(page)}`); }
test('P616–P620 baseline', async ({ browser, request }, info) => {
  test.setTimeout(300_000); mkdirSync(dir, { recursive: true }); const tag = `q${info.project.name[0]}${Date.now().toString(36).slice(-5)}`;
  const w = await billQtyWorld(request, tag); const A = String(w.s.A);
  const qs = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/qty-recon'); const p = qs.page; p.on('dialog', (d) => { log(info, `DIALOG ${d.type()}: ${d.message()}`); d.dismiss(); });
  // P616
  await snap(p, info, 'qty-recon', `/bill/qty-recon?projectId=${A}`, 'bill-recon-table');
  log(info, `recon levels: ${(await p.getByTestId('bill-recon-row').evaluateAll((rs) => rs.map((r) => `${r.dataset.code}=${r.dataset.level}`))).join(' ')}`);
  await p.getByTestId('bill-recon-level').selectOption('OVER'); await p.waitForTimeout(500); log(info, `recon address after the level filter: ${new URL(p.url()).search}`);
  await p.reload(); await p.waitForLoadState('networkidle'); log(info, `level after reload: ${await p.getByTestId('bill-recon-level').inputValue()}`);
  await p.getByTestId('bill-recon-level').selectOption(''); await p.getByTestId('bill-recon-open').first().click(); await snap(p, info, 'qty-recon-detail', null, 'bill-recon-detail');
  log(info, `forecast save disabled when empty: ${await p.getByTestId('bill-forecast-save').isDisabled()}`);
  await p.getByTestId('bill-forecast-qty').fill('-5'); await p.getByTestId('bill-forecast-basis').fill('Revised drawing R2'); log(info, `forecast save disabled with -5: ${await p.getByTestId('bill-forecast-save').isDisabled()}`);
  if (!(await p.getByTestId('bill-forecast-save').isDisabled())) { await p.getByTestId('bill-forecast-save').click(); await p.waitForTimeout(800); log(info, `after -5: error="${await p.getByTestId('bill-error').innerText().catch(() => '')}" field-errors=${await p.locator('[data-testid=bill-recon-detail] .field-error').count()}`); await snap(p, info, 'qty-recon-forecast-error', null, 'bill-recon-detail'); }
  await snap(p, info, 'qty-recon-empty-project', `/bill/qty-recon?projectId=${w.B}`, 'bill-recon');
  // P617
  await snap(p, info, 'qty-limits', '/bill/qty-limits', 'bill-limits'); await p.getByTestId('bill-limits-project').selectOption(A); await p.waitForTimeout(600); log(info, `limits address: ${new URL(p.url()).search}`); await snap(p, info, 'qty-limits-project', null, 'bill-limits-table');
  await p.reload(); await p.waitForLoadState('networkidle'); log(info, `limits project after reload: ${await p.getByTestId('bill-limits-project').inputValue()}`);
  // P618
  await snap(p, info, 'deviations', '/bill/deviations', 'bill-deviations'); log(info, `deviations export menu (QS): ${await p.getByTestId('export-menu').count()}`);
  await snap(p, info, 'deviation-statement', `/bill/deviations?id=${w.ds.id}`, 'bill-ds-object'); await snap(p, info, 'deviation-new', '/bill/deviations?new=1', 'bill-ds-form');
  log(info, `statement save disabled when empty: ${await p.getByTestId('bill-ds-save').isDisabled()}`);
  await snap(p, info, 'extras', '/bill/deviations?tab=extras', 'bill-deviations'); await snap(p, info, 'extra-item', `/bill/deviations?extra=${w.xi.id}`, 'bill-xi-object'); await snap(p, info, 'extra-new', '/bill/deviations?xnew=1', 'bill-xi-form');
  log(info, `extra save disabled when empty: ${await p.getByTestId('bill-xi-save').isDisabled()}`);
  // P619, P620
  await snap(p, info, 'client-bills', '/bill/client-bills', 'bill-client-bills'); log(info, `client bills export menu (QS): ${await p.getByTestId('export-menu').count()}`);
  await snap(p, info, 'client-bill', `/bill/client-bills?id=${w.cb.id}`, 'bill-cb-object');
  await snap(p, info, 'client-bill-new', '/bill/client-bill-new', 'bill-cb-form'); log(info, `prepare save disabled when empty: ${await p.getByTestId('bill-cb-save').isDisabled()}`);
  await p.getByTestId('bill-cb-project').selectOption(A); await p.getByTestId('bill-cb-contract').selectOption(String(w.k)); await p.getByTestId('bill-cb-add-manual').click(); await p.getByTestId('bill-cb-manual-amount').fill('500'); await p.waitForTimeout(800);
  log(info, `prepare save disabled with a manual deduction without its reason: ${await p.getByTestId('bill-cb-save').isDisabled()}`); await snap(p, info, 'client-bill-new-manual', null, 'bill-cb-form');
  // readers
  for (const [who, role] of [['dr', 'DIR'], ['pm', 'PM'], ['se', 'SE'], ['qce', 'QCE']]) {
    const r = await open(browser, info, w.c, role, w.s.u(who), '/bill/deviations'); const rp = r.page; await rp.waitForLoadState('networkidle');
    log(info, `${role} deviations: ${(await rp.locator('main').innerText()).slice(0, 90).replace(/\s+/g, ' ')} | new=${await rp.getByTestId('bill-ds-new').count()} export=${await rp.getByTestId('export-menu').count()}`);
    await rp.goto('/bill/client-bills'); await rp.waitForLoadState('networkidle'); log(info, `${role} client bills: ${(await rp.locator('main').innerText()).slice(0, 90).replace(/\s+/g, ' ')} | prepare=${await rp.getByTestId('bill-cb-new').count()} export=${await rp.getByTestId('export-menu').count()}`);
    await rp.goto(`/bill/qty-recon?projectId=${A}`); await rp.waitForLoadState('networkidle'); log(info, `${role} recon: ${(await rp.locator('main').innerText()).slice(0, 70).replace(/\s+/g, ' ')} | export=${await rp.getByTestId('bill-recon-export').count()}`);
    if (role === 'DIR' || role === 'PM') { await snap(rp, info, `client-bills-${role.toLowerCase()}`, '/bill/client-bills', 'bill-client-bills'); await rp.goto('/bill/client-bill-new'); await rp.waitForLoadState('networkidle'); log(info, `${role} prepare: ${(await rp.locator('main').innerText()).slice(0, 90).replace(/\s+/g, ' ')}`); }
    await r.context.close();
  }
});
