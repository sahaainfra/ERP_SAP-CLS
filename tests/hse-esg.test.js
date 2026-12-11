import './helpers/mid_month.mjs'; // D-900: never at a month boundary
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U, ready, fill, attachFile } from './hse-helpers.js';
import { hseOf } from '../src/server/modules/hse/index.js';

// Part 19.05: monthly data entry, monitoring against limits, fuel and materials pulled from their own records, waste with manifests, versioned emission factors activated by a second person,
// the emissions as the sum of activity x factor (T-01), the dashboard, and consents with expiry.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10); const thisMonth = today.slice(0, 7);
const plusDay = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const prevMonth = (() => { const d = new Date(`${thisMonth}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();
const firstOf = (p) => `${p}-10`;
const partner = (r) => Number(r.d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (1, ?, 'Green Recyclers', 'Green', 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'test')").run(`G${Math.random().toString(36).slice(2, 7)}`).lastInsertRowid);
const factor = async (r, metric, scope, f, unit, from = '2020-01-01') => { const c = await r.call(U.hsee, 'POST', '/esg/factors', { metric, scope, factor: f, unit, source: 'CEA CO2 baseline database', effectiveFrom: from }); assert.equal(c.status, 201, JSON.stringify(c.json)); assert.equal((await r.call(U.hseo, 'POST', `/esg/factors/${c.json.data.id}/activate`)).status, 200); return c.json.data; };

test('FR-01 FR-02 monthly data entry: readings are stored with their unit; monitoring readings are judged against the limit and a breach is told; a future date or unknown metric is refused', async () => {
  const r = await ready(opened); const body = (o = {}) => ({ projectId: r.A, siteId: r.site, readingDate: firstOf(prevMonth), readings: [{ metric: 'ELECTRICITY', value: 12500.5 }, { metric: 'WATER', value: 340 }, { metric: 'DUST_PM10', value: 85 }], ...o });
  const ok = await r.call(U.hsee, 'POST', '/esg/readings/bulk', body()); assert.equal(ok.status, 201, JSON.stringify(ok.json)); assert.deepEqual(ok.json.data.created.map((x) => [x.metric, x.uom, x.breach]), [['ELECTRICITY', 'kWh', false], ['WATER', 'kL', false], ['DUST_PM10', 'ug/m3', false]]);
  const bad = await r.call(U.hsee, 'POST', '/esg/readings', { projectId: r.A, siteId: r.site, metric: 'NOISE_DAY', readingDate: firstOf(prevMonth), value: 82 }); assert.equal(bad.status, 201); assert.deepEqual([bad.json.data.breach, bad.json.data.limit], [true, 75]); await r.drain(); assert.equal(r.events('hse.esg.limit_breached').length, 1); assert.equal(r.events('hse.esg.reading_recorded').length, 4);
  assert.equal((await r.call(U.hsee, 'POST', '/esg/readings', { projectId: r.A, siteId: r.site, metric: 'NOPE', readingDate: today, value: 1 })).status, 400); assert.equal((await r.call(U.hsee, 'POST', '/esg/readings', { projectId: r.A, siteId: r.site, metric: 'WATER', readingDate: plusDay(2), value: 1 })).status, 400);
  r.setParam('hse.esg.limit_noise_day', '90', 'integer'); assert.equal((await r.call(U.hsee, 'POST', '/esg/readings', { projectId: r.A, siteId: r.site, metric: 'NOISE_DAY', readingDate: firstOf(prevMonth), value: 82 })).json.data.breach, false, 'the limit is a parameter');
  assert.equal((await r.call(U.se, 'POST', '/esg/readings', { projectId: r.A, siteId: r.site, metric: 'WATER', readingDate: today, value: 1 })).status, 403); assert.equal((await r.call(U.hseoX, 'GET', '/esg/readings')).json.data.length, 0); assert.equal((await r.call(U.pm, 'GET', '/esg/readings?filter[breached]=1')).json.data.length, 1);
  const id = ok.json.data.created[0].id; assert.equal((await r.call(U.hsee, 'DELETE', `/esg/readings/${id}`)).status, 200);
});

test('FR-01 fuel (17.04) and the materials issued (16.04) are pulled from their own records for a month, once, and again without duplicates', async () => {
  const r = await ready(opened); const month = prevMonth; const d = r.d;
  const tank = fill(d, 'plt_fuel_tanks', { company_id: 1, code: 'T1', name: 'Diesel tank', capacity: 10000 }); const eq = fill(d, 'plt_equipment', { company_id: 1, asset_code: 'EQ1' });
  fill(d, 'plt_fuel_issues', { company_id: 1, tank_id: tank, equipment_id: eq, org_project_id: r.A, org_site_id: r.site, issue_at: `${month}-12T09:00`, issue_date: `${month}-12`, litres: 400, status: 'APPROVED' }); fill(d, 'plt_fuel_issues', { company_id: 1, tank_id: tank, equipment_id: eq, org_project_id: r.A, org_site_id: r.site, issue_at: `${month}-20T09:00`, issue_date: `${month}-20`, litres: 250, status: 'APPROVED' }); fill(d, 'plt_fuel_issues', { company_id: 1, tank_id: tank, equipment_id: eq, org_project_id: r.A, org_site_id: r.site, issue_at: `${month}-21T09:00`, issue_date: `${month}-21`, litres: 999, status: 'DRAFT' });
  const item = fill(d, 'mdm_items', { company_id: 1, code: 'CEM-1', name: 'Cement OPC 53', item_type: 'MATERIAL', base_uom: 'bag', effective_from: '2026-01-01' }); const steel = fill(d, 'mdm_items', { company_id: 1, code: 'STL-1', name: 'TMT rebar 12 mm', item_type: 'MATERIAL', base_uom: 'kg', effective_from: '2026-01-01' });
  const iss = fill(d, 'inv_issues', { company_id: 1, org_project_id: r.A, org_site_id: r.site, issue_date: `${month}-15`, status: 'POSTED' }); fill(d, 'inv_issue_lines', { company_id: 1, issue_id: iss, line_no: 1, item_id: item, uom: 'bag', qty: 200_000, org_project_id: r.A, org_site_id: r.site }); fill(d, 'inv_issue_lines', { company_id: 1, issue_id: iss, line_no: 2, item_id: steel, uom: 'kg', qty: 5_000_000, org_project_id: r.A, org_site_id: r.site });
  const p = await r.call(U.hsee, 'POST', '/esg/readings/pull', { projectId: r.A, period: month }); assert.equal(p.status, 200, JSON.stringify(p.json)); const by = Object.fromEntries(p.json.data.readings.map((x) => [x.metric, x.value])); assert.deepEqual([by.FUEL_DIESEL, by.CEMENT, by.STEEL], [650, 10000, 5000], '650 litres approved; 200 bags of 50 kg; 5 tonnes of steel');
  const again = await r.call(U.hsee, 'POST', '/esg/readings/pull', { projectId: r.A, period: month }); assert.equal(again.json.data.readings.every((x) => x.updated), true); assert.equal(d.prepare("SELECT COUNT(*) AS n FROM esg_readings WHERE origin <> 'MANUAL' AND deleted_at IS NULL").get().n, 3, 'no duplicates');
  assert.equal((await r.call(U.hsee, 'DELETE', `/esg/readings/${d.prepare("SELECT id FROM esg_readings WHERE metric = 'FUEL_DIESEL'").get().id}`)).status, 409, 'corrected at the source');
});

test('FR-04 BR-01 T-01 emissions = sum of activity x factor; the factor in force at the month is used; versions; a new factor is activated by someone other than its maker', async () => {
  const r = await ready(opened); const body = (month, metric, value) => ({ projectId: r.A, siteId: r.site, metric, readingDate: firstOf(month), value }); const rd = (m, k, v) => r.call(U.hsee, 'POST', '/esg/readings', body(m, k, v));
  await rd(prevMonth, 'ELECTRICITY', 10000); await rd(prevMonth, 'FUEL_DIESEL', 500); await rd(thisMonth, 'ELECTRICITY', 4000);
  const miss = (await r.call(U.pm, 'GET', `/esg/carbon?from=${prevMonth}&to=${thisMonth}`)).json.data; assert.deepEqual([miss.totalKg, miss.missingFactors.sort()], [0, ['ELECTRICITY', 'FUEL_DIESEL']], 'no factor, no figure: it is reported missing');
  assert.equal((await r.call(U.hseo, 'POST', '/esg/factors', { metric: 'DUST_PM10', scope: 1, factor: 1, unit: 'x', source: 'test source', effectiveFrom: '2020-01-01' })).status, 400, 'a factor is for an activity metric'); assert.equal((await r.call(U.se, 'POST', '/esg/factors', { metric: 'ELECTRICITY', scope: 2, factor: 0.82, unit: 'kgCO2e/kWh', source: 'CEA', effectiveFrom: '2020-01-01' })).status, 403);
  const f1 = await r.call(U.hsee, 'POST', '/esg/factors', { metric: 'ELECTRICITY', scope: 2, factor: 0.82, unit: 'kgCO2e/kWh', source: 'CEA CO2 baseline database v18', effectiveFrom: '2020-01-01' }); assert.deepEqual([f1.json.data.versionNo, f1.json.data.status], [1, 'DRAFT']); assert.equal((await r.call(U.hsee, 'POST', `/esg/factors/${f1.json.data.id}/activate`)).status, 403, 'the maker cannot activate (no right)');
  r.d.prepare("UPDATE esg_emission_factors SET entered_by = 'hseo1' WHERE id = ?").run(f1.json.data.id); const self = await r.call(U.hseo, 'POST', `/esg/factors/${f1.json.data.id}/activate`); assert.equal(self.status, 403); assert.match(JSON.stringify(self.json), /made a factor/); r.d.prepare("UPDATE esg_emission_factors SET entered_by = 'hsee1' WHERE id = ?").run(f1.json.data.id); assert.equal((await r.call(U.hseo, 'POST', `/esg/factors/${f1.json.data.id}/activate`)).status, 200);
  await factor(r, 'FUEL_DIESEL', 1, 2.68, 'kgCO2e/litre'); const e = (await r.call(U.pm, 'GET', `/esg/carbon?from=${prevMonth}&to=${prevMonth}`)).json.data;
  const elec = e.lines.find((l) => l.metric === 'ELECTRICITY'); const diesel = e.lines.find((l) => l.metric === 'FUEL_DIESEL'); assert.deepEqual([elec.kgCo2e, diesel.kgCo2e], [8200, 1340], '10,000 kWh x 0.82; 500 litres x 2.68'); assert.equal(e.totalKg, 9540); assert.deepEqual(e.byScope.map((s) => s.kgCo2e), [1340, 8200, 0]); assert.equal(e.totalTonnes, 9.54); assert.deepEqual(e.missingFactors, []);
  const v2 = await factor(r, 'ELECTRICITY', 2, 0.7, 'kgCO2e/kWh', `${thisMonth}-01`); assert.equal(v2.versionNo, 2); const both = (await r.call(U.pm, 'GET', `/esg/carbon?from=${prevMonth}&to=${thisMonth}`)).json.data; const cur = both.lines.find((l) => l.metric === 'ELECTRICITY' && l.period === thisMonth); const old = both.lines.find((l) => l.metric === 'ELECTRICITY' && l.period === prevMonth);
  assert.deepEqual([old.factor, old.factorVersion, old.kgCo2e, cur.factor, cur.factorVersion, cur.kgCo2e], [0.82, 1, 8200, 0.7, 2, 2800], 'each month uses the version in force then'); assert.equal(both.totalKg, 8200 + 1340 + 2800);
  const sum = both.lines.reduce((t, l) => t + (l.activity * l.factor), 0); assert.ok(Math.abs(sum - both.totalKg) < 0.01, 'T-01: total = sum of activity x factor'); assert.equal((await r.call(U.hseo, 'POST', `/esg/factors/${v2.id}/retire`)).json.data.status, 'RETIRED');
  const csv = await r.api.raw('GET', `/api/v1/hse/esg/carbon/export?from=${prevMonth}&to=${thisMonth}`, { ...U.pm }); assert.equal(csv.status, 200); assert.match(csv.buffer.toString('utf8'), /ELECTRICITY|Electricity/); const pdf = await r.api.raw('GET', `/api/v1/hse/esg/carbon/pdf?from=${prevMonth}`, { ...U.pm }); assert.equal(pdf.buffer.subarray(0, 4).toString(), '%PDF'); assert.equal((await r.call(U.pd, 'GET', '/esg/carbon/export')).status, 403);
});

test('FR-01 waste: the vendor and the manifest are needed where the waste leaves the site or is hazardous; the share reused or recycled is worked out', async () => {
  const r = await ready(opened); const v = partner(r); const w = (o) => r.call(U.hsee, 'POST', '/esg/waste', { projectId: r.A, siteId: r.site, wasteDate: firstOf(prevMonth), category: 'CONCRETE', qtyKg: 1000, disposalMethod: 'RECYCLED', ...o });
  assert.equal((await w({ disposalMethod: 'AUTHORISED_VENDOR' })).status, 400); assert.match(JSON.stringify((await w({ disposalMethod: 'AUTHORISED_VENDOR', vendorId: v })).json), /manifest number/); assert.equal((await w({ category: 'HAZARDOUS', disposalMethod: 'LANDFILL', vendorId: v, manifestNo: 'M-1' })).status, 400, 'hazardous never goes to landfill');
  const ok = await w({ category: 'HAZARDOUS', disposalMethod: 'AUTHORISED_VENDOR', vendorId: v, manifestNo: 'HW/2026/9', qtyKg: 250 }); assert.equal(ok.status, 201, JSON.stringify(ok.json)); const mf = attachFile(r, 'esg_waste', ok.json.data.id, 'manifest.pdf'); assert.equal((await r.call(U.hsee, 'POST', `/esg/waste/${ok.json.data.id}/manifest`, { fileId: mf })).json.data.manifestFileId, mf);
  await w({ qtyKg: 3000 }); await w({ category: 'EXCAVATED_SOIL', disposalMethod: 'REUSED', qtyKg: 6000 }); await w({ category: 'WOOD', disposalMethod: 'LANDFILL', vendorId: v, qtyKg: 750 });
  const d = (await r.call(U.pm, 'GET', `/esg/dashboard?from=${prevMonth}&to=${prevMonth}`)).json.data; assert.deepEqual([d.waste.totalKg, d.waste.divertedKg, d.waste.divertedPct], [10000, 9000, 90]); assert.equal(d.waste.byCategory.find((c) => c.category === 'HAZARDOUS').kg, 250); assert.equal((await r.call(U.hsee, 'GET', '/esg/waste?filter[category]=HAZARDOUS')).json.data.length, 1); await r.drain(); assert.equal(r.events('hse.esg.waste_recorded').length, 4);
  assert.equal((await r.call(U.se, 'POST', '/esg/waste', { projectId: r.A, siteId: r.site, wasteDate: today, category: 'WOOD', qtyKg: 1, disposalMethod: 'REUSED' })).status, 403);
});

test('FR-03 FR-05 consents have an expiry that is watched; the dashboard and the BRSR indicators show the month; the roles and the flag', async () => {
  const r = await ready(opened); const c = await r.call(U.hsee, 'POST', '/esg/consents', { projectId: r.A, siteId: r.site, permitType: 'CTE', permitNo: 'CTE/2026/118', authority: 'State Pollution Control Board', validFrom: plusDay(-300), validUntil: plusDay(30) }); assert.equal(c.status, 201, JSON.stringify(c.json)); assert.deepEqual([c.json.data.state, c.json.data.daysLeft], ['DUE', 30]);
  assert.equal((await r.call(U.hsee, 'POST', '/esg/consents', { projectId: r.A, permitType: 'CTE', permitNo: 'cte/2026/118', authority: 'Board', validFrom: plusDay(-1), validUntil: plusDay(5) })).status, 409); assert.equal((await r.call(U.hsee, 'POST', '/esg/consents', { projectId: r.A, permitType: 'CTO', permitNo: 'X', authority: 'Board', validFrom: plusDay(5), validUntil: plusDay(1) })).status, 400);
  const svc = hseOf(r.d).svc; assert.equal(svc.consents.sweep(1).told, 1); assert.equal(svc.consents.sweep(1).told, 0, 'once per state'); r.d.prepare('UPDATE esg_permits SET valid_until = ? WHERE id = ?').run(plusDay(-2), c.json.data.id); assert.equal(svc.consents.sweep(1).told, 1, 'expired is a new state');
  await r.call(U.hsee, 'POST', '/esg/readings/bulk', { projectId: r.A, siteId: r.site, readingDate: firstOf(thisMonth) > today ? today : firstOf(thisMonth), readings: [{ metric: 'ELECTRICITY', value: 900 }, { metric: 'WATER', value: 50 }, { metric: 'NOISE_NIGHT', value: 80 }] });
  const d = (await r.call(U.pm, 'GET', `/esg/dashboard?from=${thisMonth}&to=${thisMonth}`)).json.data; assert.deepEqual([d.electricityKwh, d.waterKl, d.breaches.length, d.consents.expired, d.monitoring.find((m) => m.metric === 'NOISE_NIGHT').breaches], [900, 50, 1, 1, 1]);
  const b = (await r.call(U.dir, 'GET', `/esg/brsr?from=${thisMonth}&to=${thisMonth}`)).json.data; assert.equal(b.indicators.find((i) => i.code === 'P6-E1').value, 900);
  for (const [who, path, want] of [[U.hsee, '/esg/dashboard', 200], [U.pm, '/esg/consents', 200], [U.dir, '/esg/factors', 200], [U.aud, '/esg/carbon', 200], [U.se, '/esg/waste', 200], [U.prm, '/esg/dashboard', 403], [U.xcli, '/esg/waste', 403], [U.sk, '/esg/readings', 403]]) assert.equal((await r.call(who, 'GET', path)).status, want, `${who.roles} ${path}`);
  r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.hse.p1905'").run(); assert.equal((await r.call(U.hsee, 'GET', '/esg/dashboard')).status, 404);
});

test('P565–P567 reconcile displayed units, matching rows and atomic monthly entry', async () => {
  const r = await ready(opened);
  const base = { projectId: r.A, siteId: r.site };
  const readings = { ...base, readingDate: today, readings: [{ metric: 'WATER', value: 12.345 }, { metric: 'NOPE', value: 7 }] };
  assert.equal((await r.call(U.hsee, 'POST', '/esg/readings/bulk', readings)).status, 400);
  assert.equal((await r.call(U.hsee, 'GET', '/esg/readings')).json.meta.total, 0);
  await r.call(U.hsee, 'POST', '/esg/readings/bulk', { ...readings, readings: readings.readings.slice(0, 1) });
  await r.call(U.hsee, 'POST', '/esg/waste', { ...base, wasteDate: today, category: 'CONCRETE', disposalMethod: 'REUSED', qtyKg: 4.567 });
  const reading = await r.call(U.hsee, 'GET', '/esg/readings?filter[value]=12.345');
  assert.equal(reading.json.meta.total, 1);
  const waste = await r.call(U.hsee, 'GET', '/esg/waste?filter[qty]=4.567');
  assert.equal(waste.json.meta.total, 1);
  assert.equal(waste.json.data[0].site, reading.json.data[0].site);
  const dashboard = (await r.call(U.hsee, 'GET', '/esg/dashboard?projectId=' + r.A)).json.data;
  assert.equal(dashboard.waterKl, Number(reading.json.data[0].value));
  assert.equal(dashboard.waste.totalKg, Number(waste.json.data[0].qty));
});
