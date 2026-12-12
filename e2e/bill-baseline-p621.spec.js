import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { open } from './hse-helpers.js';
import { certWorld } from './ctr-fixture.js';

// Parts 22.04 and 22.03: the baseline of P621–P625.

// One-off capture of P621–P625 as they stood before the page work, kept for the audit report (not in a config's testMatch).
const dir = 'audit-reports/p621-p625/baseline';
const small = (page) => page.evaluate(() => [...document.querySelectorAll('main a, main button, main input, main select, main summary')].filter((e) => e.getClientRects().length).map((e) => { const b = e.getBoundingClientRect(); return [b.width, b.height]; }).filter(([wd, h]) => wd < 44 || h < 44).length);
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const log = (info, s) => console.log(`${info.project.name} ${s}`);
const text = async (p) => (await p.locator('main').innerText()).slice(0, 100).replace(/\s+/g, ' ');
async function snap(page, info, name, path, id) { if (path) await page.goto(path); await expect(id === 'main-content' ? page.locator('main').first() : page.getByTestId(id).first()).toBeVisible(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(400); await page.screenshot({ path: `${dir}/${info.project.name}-${name}.png`, fullPage: true }); log(info, `${name} wide=${await wide(page)} small=${await small(page)}`); }
test('P621–P625 baseline', async ({ browser, request }, info) => {
  test.setTimeout(300_000); mkdirSync(dir, { recursive: true }); const tag = `x${info.project.name[0]}${Date.now().toString(36).slice(-5)}`;
  const w = await certWorld(request, tag); log(info, `world ce=${w.ce.id} ${w.ce.status} ti=${w.ti.id} ${w.ti.status}`);
  const qs = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/client-bill-abstract'); const p = qs.page; p.on('dialog', (dlg) => { log(info, `DIALOG ${dlg.type()}: ${dlg.message()}`); dlg.dismiss(); });
  // P621
  await snap(p, info, 'abstract-none', null, 'main-content'); log(info, `abstract without id: ${await text(p)}`);
  await snap(p, info, 'abstract', `/bill/client-bill-abstract?id=${w.b1}`, 'bill-cb-abstract'); log(info, `abstract pdf=${await p.getByTestId('bill-cb-pdf').count()} print=${await p.getByTestId('bill-cb-print').count()} sum=${(await p.getByTestId('bill-cba-summary').innerText()).replace(/\s+/g, ' ').slice(0, 200)}`);
  await snap(p, info, 'abstract-missing', '/bill/client-bill-abstract?id=999999', 'main-content'); log(info, `abstract missing: ${await text(p)}`);
  // P622
  await snap(p, info, 'cert-new', '/bill/certification-new', 'bill-ce-form'); log(info, `cert bills: ${(await p.getByTestId('bill-ce-bill').locator('option').allInnerTexts()).join(' | ')}`); log(info, `cert save disabled when empty: ${await p.getByTestId('bill-ce-save').isDisabled()}`);
  await p.goto(`/bill/certification-new?billId=${w.b2}`); await expect(p.getByTestId('bill-ce-line').first()).toBeVisible(); log(info, `cert ?billId keeps bill: ${await p.getByTestId('bill-ce-bill').inputValue()}`); log(info, `cert save disabled with no number: ${await p.getByTestId('bill-ce-save').isDisabled()}`);
  await p.getByTestId('bill-ce-certno').fill('C2'); await p.getByTestId('bill-ce-qty').first().fill('-3'); await p.waitForTimeout(800); log(info, `cert -3: disabled=${await p.getByTestId('bill-ce-save').isDisabled()} preview-error=${await p.getByTestId('bill-ce-preview-error').count()}`); await snap(p, info, 'cert-new-negative', null, 'bill-ce-form');
  if (!(await p.getByTestId('bill-ce-save').isDisabled())) { await p.getByTestId('bill-ce-save').click(); await p.waitForTimeout(800); log(info, `after save: ${await p.getByTestId('bill-error').innerText().catch(() => 'no error line')} field-errors=${await p.locator('[data-testid=bill-ce-form] .field-error').count()}`); }
  // P623
  await snap(p, info, 'certifications', '/bill/certifications', 'bill-certifications'); log(info, `QS certifications: new=${await p.getByTestId('bill-ce-new').count()} export=${await p.getByTestId('export-menu').count()}`);
  await snap(p, info, 'certification', `/bill/certifications?id=${w.ce.id}`, 'bill-ce-object'); log(info, `certification invoice=${await p.getByTestId('bill-ce-invoice').count()} link=${await p.getByTestId('bill-ce-invoice-link').count()}`);
  // P624
  await snap(p, info, 'tax-invoices', '/bill/tax-invoices', 'bill-tax-invoices'); log(info, `QS invoices: new=${await p.getByTestId('bill-ti-new').count()} export=${await p.getByTestId('export-menu').count()}`);
  await snap(p, info, 'tax-invoice', `/bill/tax-invoices?id=${w.ti.id}`, 'bill-ti-object');
  await snap(p, info, 'tax-invoice-new', '/bill/tax-invoices?new=1', 'bill-ti-form'); log(info, `invoice sources: ${(await p.getByTestId('bill-ti-source').locator('option').allInnerTexts()).join(' | ')} save disabled=${await p.getByTestId('bill-ti-save').isDisabled()}`);
  // P625
  await snap(p, info, 'cert-analysis', '/bill/cert-analysis', 'bill-cert-analysis'); await p.getByTestId('bill-ca-project').selectOption(String(w.s.A)); await expect(p.getByTestId('bill-ca-row').first()).toBeVisible(); log(info, `analysis rows: ${(await p.getByTestId('bill-ca-row').evaluateAll((rs) => rs.map((r) => r.dataset.state))).join(',')} address=${new URL(p.url()).search}`);
  await snap(p, info, 'cert-analysis-project', null, 'bill-ca-table'); await p.getByTestId('bill-ca-only').check(); await p.waitForTimeout(500); log(info, `differences only: ${await p.getByTestId('bill-ca-row').count()}`); await p.reload(); await p.waitForLoadState('networkidle'); log(info, `analysis after reload: project=${await p.getByTestId('bill-ca-project').inputValue()} only=${await p.getByTestId('bill-ca-only').isChecked()}`);
  await p.getByTestId('bill-ca-project').selectOption(String(w.B)); await p.waitForTimeout(600); await snap(p, info, 'cert-analysis-empty', null, 'bill-cert-analysis'); log(info, `analysis B: ${await text(p)}`);
  for (const [who, role] of [['acc', 'ACCMGR'], ['cfo', 'CFO'], ['pm', 'PM'], ['dr', 'DIR'], ['cm', 'COMMGR'], ['pd', 'PD'], ['qce', 'QCE']]) {
    const r = await open(browser, info, w.c, role, w.s.u(who), '/bill/certifications'); const rp = r.page; await rp.waitForLoadState('networkidle');
    log(info, `${role} certifications: ${await text(rp)} | new=${await rp.getByTestId('bill-ce-new').count()} export=${await rp.getByTestId('export-menu').count()}`);
    await rp.goto('/bill/tax-invoices'); await rp.waitForLoadState('networkidle'); log(info, `${role} invoices: ${await text(rp)} | new=${await rp.getByTestId('bill-ti-new').count()} export=${await rp.getByTestId('export-menu').count()}`);
    await rp.goto('/bill/cert-analysis'); await rp.waitForLoadState('networkidle'); log(info, `${role} analysis: ${await text(rp)}`);
    await rp.goto(`/bill/client-bill-abstract?id=${w.b1}`); await rp.waitForLoadState('networkidle'); log(info, `${role} abstract: ${await text(rp)} | pdf=${await rp.getByTestId('bill-cb-pdf').count()}`);
    await rp.goto('/bill/certification-new'); await rp.waitForLoadState('networkidle'); log(info, `${role} record: ${await text(rp)}`);
    if (role === 'ACCMGR' || role === 'CFO') await snap(rp, info, `cert-analysis-${role.toLowerCase()}`, '/bill/cert-analysis', 'main-content');
    await r.context.close();
  }
});
