import { test, expect } from '@playwright/test';
import { company, db, fill, noOverflow, open, watch, world } from './hse-helpers.js';

// PACK-28 (D-884) in the browser: with ff.rmc.pack26 a batching plant shows the downtime log of its machine (breakdowns, hours down, how it was
// put right), on a phone and a desktop, without a page-wide horizontal scroll. Screenshots go to pack-reports (git-ignored).
const OUT = 'pack-reports/screens/pack28';
test('Batching plant: the downtime of its machine is listed with the hours down (ff.rmc.pack26)', async ({ browser, request }, info) => {
  test.setTimeout(90_000);
  const t = `q${info.project.name === 'mobile' ? 'm' : 'd'}${Date.now().toString(36).slice(-4)}`; const c = await company(request, t.toUpperCase()); const s = world(c, t, [['pl', 'PLANTMGR']]);
  const d = db(); const T = t.toUpperCase();
  d.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.rmc.pack26', ?, 'PACK-28 browser fixture', 0, 1)").run(c);
  const cat = Number(d.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'EQUIP', 'Equipment', 'EQ', '[]', '[]', 'PLANTMGR', 'ACTIVE')").run(c).lastInsertRowid);
  const cls = Number(d.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, stock_tracked) VALUES (?, ?, 'Batching plant 60', 'EQUIPMENT', ?, 'nos', '2026-01-01', 'ACTIVE', 0)").run(c, `${T}-BPC`, cat).lastInsertRowid);
  const eq = fill(d, 'plt_equipment', { company_id: c, asset_code: `${T}-BP1`, class_item_id: cls, ownership: 'OWNED', purchase_value: 100000, meter_type: 'HOURS', fuel_type: 'ELECTRIC', status: 'APPROVED', approved_at: '2026-01-01T00:00:00Z', approved_by: 'x', requested_by: 'x', equip_state: 'DEPLOYED', org_project_id: s.A, org_site_id: s.site });
  const plant = fill(d, 'bp_plants', { company_id: c, org_project_id: s.A, org_site_id: s.site, code: `BP-${T}`, name: 'Plant one', capacity_m3h: 60000, equipment_id: eq, status: 'APPROVED', requested_by: 'x' });
  fill(d, 'plt_breakdowns', { company_id: c, equipment_id: eq, org_project_id: s.A, org_site_id: s.site, category: 'MECHANICAL', description: 'Mixer gearbox seized', reported_on: '2026-11-02', reported_at: '2026-11-02T04:30:00.000Z', breakdown_status: 'RESOLVED', resolved_on: '2026-11-03', resolution: 'Gearbox bearing replaced', requested_by: 'x' });
  const pl = await open(browser, info, c, 'PLANTMGR', s.u('pl'), `/rmc/plants?id=${plant}`); const p = pl.page; const errors = watch(p);
  await expect(p.getByTestId('rmc-plant-object')).toBeVisible();
  await expect(p.getByTestId('rmc-plant-downtime')).toBeVisible(); await expect(p.getByTestId('rmc-plant-downtime-row')).toHaveCount(1);
  await expect(p.getByTestId('rmc-plant-downtime-row')).toContainText('Mechanical · Mixer gearbox seized'); await expect(p.getByTestId('rmc-plant-downtime-row')).toContainText('Gearbox bearing replaced');
  await noOverflow(p); await p.getByTestId('rmc-plant-downtime').screenshot({ path: `${OUT}/${info.project.name}-plant-downtime.png` });
  expect(errors, errors.join('\n')).toEqual([]);
});
