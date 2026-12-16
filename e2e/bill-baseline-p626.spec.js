import { auditEvidence } from './output.js';
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { open } from './hse-helpers.js';
import { subWorld } from './ctr-fixture.js';

// Parts 22.05 and 22.06: the baseline of P626–P630.

// Keep the original audit captures unchanged when this spec runs in CI.
const dir = auditEvidence('p626-p630/baseline');
const small = (page) => page.evaluate(() => [...document.querySelectorAll('main a, main button, main input, main select, main summary')].filter((e) => e.getClientRects().length && e.type !== 'checkbox').map((e) => { const b = e.getBoundingClientRect(); return [b.width, b.height]; }).filter(([wd, h]) => wd < 44 || h < 44).length);
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const log = (info, s) => console.log(`${info.project.name} ${s}`);
const text = async (p) => (await p.locator('main').innerText()).slice(0, 100).replace(/\s+/g, ' ');
async function snap(page, info, name, path, id) { if (path) await page.goto(path); await expect(id === 'main' ? page.locator('main').first() : page.getByTestId(id).first()).toBeVisible(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(400); await page.screenshot({ path: `${dir}/${info.project.name}-${name}.png`, fullPage: true }); log(info, `${name} wide=${await wide(page)} small=${await small(page)}`); }
const counts = async (p, ids) => (await Promise.all(ids.map(async (k) => `${k}=${await p.getByTestId(k).count()}`))).join(' ');
test('P626–P630 baseline', async ({ browser, request }, info) => {
  test.setTimeout(300_000); mkdirSync(dir, { recursive: true }); const tag = `y${info.project.name[0]}${Date.now().toString(36).slice(-5)}`;
  const w = await subWorld(request, tag); log(info, `world sb1=${w.sb1.status} m2=${w.m2.state} m3=${w.m3.state} vi1=${w.vi1.status} vi2=${w.vi2.matchStatus}`);
  const qs = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/sub-measure'); const p = qs.page; p.on('dialog', (dlg) => { log(info, `DIALOG ${dlg.type()}: ${dlg.message()}`); dlg.dismiss(); });
  // P626
  await snap(p, info, 'sub-measure', null, 'bill-sub-measure'); log(info, `QS measure list: ${await counts(p, ['bill-sm-new', 'export-menu'])}`);
  await p.getByRole('searchbox').first().fill('240').catch(() => {}); await p.waitForTimeout(800); log(info, `measure search address: ${new URL(p.url()).search}`); await p.reload(); await p.waitForLoadState('networkidle'); log(info, `measure after reload: ${new URL(p.url()).search}`);
  await snap(p, info, 'sub-measure-new', '/bill/sub-measure?new=1', 'bill-sm-form'); log(info, `measure save disabled empty: ${await p.getByTestId('bill-sm-save').isDisabled()}`);
  await snap(p, info, 'sub-measure-record', `/bill/sub-measure?id=${w.m2.id}`, 'bill-sm-object'); log(info, `measure record: ${await counts(p, ['bill-sm-cancel', 'bill-sm-verify', 'bill-sm-sign'])}`);
  await snap(p, info, 'sub-measure-missing', '/bill/sub-measure?id=999999', 'main'); log(info, `measure missing: ${await text(p)}`);
  // P627
  await snap(p, info, 'sub-bills', '/bill/sub-bills', 'bill-sub-bills'); log(info, `QS bill list: ${await counts(p, ['bill-sb-new', 'export-menu'])}`);
  await snap(p, info, 'sub-bill', `/bill/sub-bills?id=${w.sb1.id}`, 'bill-sb-object'); await snap(p, info, 'sub-bill-missing', '/bill/sub-bills?id=999999', 'main'); log(info, `bill missing: ${await text(p)}`);
  // P628
  await snap(p, info, 'sub-bill-new', '/bill/sub-bill-new', 'bill-sb-form'); log(info, `prepare WOs: ${(await p.getByTestId('bill-sb-wo').locator('option').allInnerTexts()).join(' | ')} save disabled=${await p.getByTestId('bill-sb-save').isDisabled()}`);
  await p.getByTestId('bill-sb-wo').selectOption(String(w.w1.id)); await p.waitForTimeout(1000); log(info, `prepare WO-1 (open bill none, approved SB-1): preview=${await p.getByTestId('bill-sb-preview').count()} err=${await p.getByTestId('bill-sb-preview-error').count()} disabled=${await p.getByTestId('bill-sb-save').isDisabled()}`);
  await p.getByTestId('bill-sb-to').fill('2020-01-01'); await p.waitForTimeout(600); log(info, `prepare period backwards: disabled=${await p.getByTestId('bill-sb-save').isDisabled()} text=${await text(p)}`); await snap(p, info, 'sub-bill-new-negative', null, 'bill-sb-form');
  // P629
  const fin = await open(browser, info, w.c, 'FINEX', w.s.u('fin'), '/bill/vendor-invoices'); const f = fin.page; f.on('dialog', (dlg) => { log(info, `DIALOG ${dlg.type()}: ${dlg.message()}`); dlg.dismiss(); });
  const invoices = f.getByTestId('bill-vendor-invoices');
  const invoiceRows = invoices.locator('tbody tr[data-testid^="row-"]');
  const search = invoices.getByRole('searchbox').first();
  await snap(f, info, 'vendor-invoices', null, 'bill-vendor-invoices');
  log(info, `FINEX queue: rows=${await invoiceRows.count()} ${await counts(f, ['bill-vi-new', 'export-menu'])}`);
  await f.getByTestId('bill-vi-f-blocked').click();
  await expect(f).toHaveURL(/filter%5Bhold%5D=BLOCKED/);
  await search.fill('Ultra');
  await expect(f).toHaveURL(/q=Ultra/);
  await expect(invoices.locator(`a[href="/bill/vendor-invoices?id=${w.vi2.id}"]`).first()).toBeVisible();
  log(info, `queue blocked+search rows=${await invoiceRows.count()} address=${new URL(f.url()).search}`);
  await f.reload();
  await expect(search).toHaveValue('Ultra');
  await expect(f.getByTestId('bill-vi-f-blocked')).toHaveAttribute('aria-pressed', 'true');
  log(info, `queue after reload: rows=${await invoiceRows.count()} search=${await search.inputValue()}`);
  await snap(f, info, 'vendor-invoice', `/bill/vendor-invoices?id=${w.vi2.id}`, 'bill-vi-object'); await snap(f, info, 'vendor-invoice-missing', '/bill/vendor-invoices?id=999999', 'main'); log(info, `invoice missing: ${await text(f)}`);
  // P630
  await snap(f, info, 'vendor-invoice-new', '/bill/vendor-invoice-new', 'bill-vi-form'); log(info, `register save disabled empty: ${await f.getByTestId('bill-vi-save').isDisabled()}`);
  await f.getByTestId('bill-vi-vendor').selectOption(String(w.vendor)); await f.getByTestId('bill-vi-source').selectOption(String(w.po)); await f.getByTestId('bill-vi-no').fill(`inv/${tag}/1`); await f.getByTestId('bill-vi-pick').first().check(); await f.getByTestId('bill-vi-qty').first().fill('5'); await f.waitForTimeout(1000);
  log(info, `register duplicate: dup=${await f.getByTestId('bill-vi-duplicate').count()} disabled=${await f.getByTestId('bill-vi-save').isDisabled()}`); await snap(f, info, 'vendor-invoice-new-duplicate', null, 'bill-vi-form');
  await f.getByTestId('bill-vi-gstin').fill('BAD'); await f.getByTestId('bill-vi-no').fill(`INV/${tag}/9`); await f.waitForTimeout(800); log(info, `register bad GSTIN: preview-error=${await f.getByTestId('bill-vi-preview-error').count()} disabled=${await f.getByTestId('bill-vi-save').isDisabled()}`);
  for (const [who, role] of [['se', 'SE'], ['sub', 'SUBCO'], ['pm', 'PM'], ['dr', 'DIR'], ['pd', 'PD'], ['acc', 'ACCMGR'], ['cfo', 'CFO'], ['cm', 'COMMGR'], ['qce', 'QCE']]) {
    const r = await open(browser, info, w.c, role, w.s.u(who), '/bill/sub-measure'); const rp = r.page; await rp.waitForLoadState('networkidle');
    log(info, `${role} measure: ${await text(rp)} | ${await counts(rp, ['bill-sm-new', 'export-menu'])}`);
    await rp.goto('/bill/sub-bills'); await rp.waitForLoadState('networkidle'); log(info, `${role} bills: ${await text(rp)} | ${await counts(rp, ['bill-sb-new', 'export-menu'])}`);
    await rp.goto('/bill/sub-bill-new'); await rp.waitForLoadState('networkidle'); log(info, `${role} prepare: ${await text(rp)}`);
    await rp.goto('/bill/vendor-invoices'); await rp.waitForLoadState('networkidle'); log(info, `${role} queue: ${await text(rp)} | ${await counts(rp, ['bill-vi-new', 'export-menu'])}`);
    await rp.goto('/bill/vendor-invoice-new'); await rp.waitForLoadState('networkidle'); log(info, `${role} register: ${await text(rp)}`);
    await r.context.close();
  }
});
