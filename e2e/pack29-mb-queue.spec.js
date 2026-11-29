import { test, expect } from '@playwright/test';
import { H, company, db, fill, noOverflow, open, watch, world } from './hse-helpers.js';

// PACK-29 (D-871, ff.fixes.pack29) in the browser: a measurement saved on a phone with no signal goes into the offline engine's queue with its photo,
// nothing reaches the server while offline, and when the signal returns the entry is made by the server and the photo is on it. Screenshots: pack-reports/.
const OUT = 'pack-reports/screens/pack29';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
test('PACK-29 a measurement saved offline is queued with its photo and reaches the server when the signal returns', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const t = `q29${info.project.name === 'mobile' ? 'm' : 'd'}${Date.now().toString(36).slice(-4)}`; const c = await company(request, t.toUpperCase()); const s = world(c, t, [['se', 'SE']]);
  for (const key of ['ff.bill.pack18', 'ff.fixes.pack29']) { const f = await request.patch(`/api/v1/core/feature-flags/${key}`, { headers: H('SYSADM', c, 'e2e-setup'), data: { scope: { level: 'company', companyId: c }, enabled: true, reason: 'e2e: PACK-29' } }); expect(f.status(), await f.text()).toBeLessThan(300); }
  const d = db(); const ver = fill(d, 'proj_boq_versions', { company_id: c, org_project_id: s.A, vtype: 'CONTRACT', version_no: 1, name: 'Contract BOQ', status: 'APPROVED', frozen_at: '2026-03-30' });
  fill(d, 'proj_boq_lines', { company_id: c, version_id: ver, line_kind: 'ITEM', item_code: '2.1', description: 'RCC M25 in footings', uom: 'cum', qty: 100_000, rate: 60_000_000, amount: 0 }); fill(d, 'proj_locations', { company_id: c, project_id: s.A, loc_type: 'BLOCK', code: 'B1', name: 'Block 1' });
  const entries = () => d.prepare("SELECT id FROM bill_mb_entries WHERE company_id = ? AND source_type = 'off_command' AND deleted_at IS NULL").all(c);
  const se = await open(browser, info, c, 'SE', s.u('se'), '/bill/mb-record'); const p = se.page; const errors = watch(p);
  await expect(p.getByTestId('bill-mb-form')).toBeVisible(); await p.waitForTimeout(1500); // the offline engine fetches the forms and the masters
  await p.getByTestId('bill-mb-project').selectOption(String(s.A)); await p.getByTestId('bill-mb-item').selectOption({ index: 1 }); await p.getByTestId('bill-mb-location').selectOption({ index: 1 });
  await p.getByTestId('bill-mb-description').fill('Footing F7 to F9'); await p.getByTestId('bill-mb-nos').fill('3'); await p.getByTestId('bill-mb-length').fill('2'); await p.getByTestId('bill-mb-breadth').fill('2'); await p.getByTestId('bill-mb-depth').fill('0.5');
  await se.context.setOffline(true); await expect(p.getByTestId('bill-mb-offline')).toContainText('queue'); await expect(p.getByTestId('bill-mb-save')).toHaveText('Save to the queue');
  await p.getByTestId('bill-mb-photos').setInputFiles([{ name: 'footing.png', mimeType: 'image/png', buffer: PNG }]);
  await p.getByTestId('bill-mb-save').click(); await expect(p.getByTestId('bill-mb-queued')).toContainText('Footing F7 to F9'); await expect(p.getByTestId('bill-mb-queued')).toContainText('1 photo');
  await noOverflow(p); await p.screenshot({ path: `${OUT}/${info.project.name}-mb-queued.png`, fullPage: true });
  expect(entries().length, 'nothing reaches the server while offline').toBe(0);
  await se.context.setOffline(false);
  await expect.poll(() => entries().length, { timeout: 40_000 }).toBe(1);
  const id = entries()[0].id; await expect.poll(() => d.prepare("SELECT COUNT(*) AS n FROM core_files WHERE linked_entity = 'bill_mb_entries' AND linked_id = ? AND deleted_at IS NULL").get(id).n, { timeout: 40_000 }).toBe(1);
  expect(d.prepare('SELECT qty_th FROM bill_mb_entries WHERE id = ?').get(id).qty_th, '3 x 2 x 2 x 0.5 = 6 cum, worked out by the server').toBe(6000); d.close();
  expect(errors, errors.join('\n')).toEqual([]);
});
