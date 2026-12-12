import { billOf } from '../src/server/modules/bill/index.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U, fill, ready } from './ctr-helpers.js';

const opened = [];
after(async () => { for (const app of opened) await app.close(); });

// An actor whose export grant covers only the given projects (the view grant stays company-wide).
const narrowed = (actor, permission, projects) => {
  const grants = structuredClone(actor.grants); const scope = grants.grants.get(permission).allow;
  scope.company = false; scope.projects = new Set(projects); return { ...actor, grants };
};

test('P636 P637 advance and release exports are the filtered list, every row past 100, within both grants and behind ff.bill.p2207', async () => {
  const r = await ready(opened, { baseline: false });
  const party = fill(r.d, 'mdm_partners', { company_id: 1, code: 'SUB-P636', legal_name: 'Shree Earthworks', partner_status: 'ACTIVE' });
  const wo = fill(r.d, 'ctr_work_orders', { company_id: 1, wo_no: 'WO-P636', org_project_id: r.A, subcontractor_id: party, status: 'APPROVED' });
  const adv = []; const rel = [];
  for (let i = 0; i < 105; ++i) {
    const n = String(i).padStart(3, '0');
    adv.push(fill(r.d, 'bill_advances', { company_id: 1, org_project_id: r.A, doc_no: `ADV-${n}`, ref_no: `REF-${n}`, party_type: 'SUBCONTRACTOR', party_id: party, wo_id: wo, direction: 'GIVEN', adv_type: 'MOBILISATION', amount_paise: 100_000 + i, advance_date: '2026-04-01', status: i === 104 ? 'CANCELLED' : 'DRAFT' }));
    rel.push(fill(r.d, 'bill_releases', { company_id: 1, org_project_id: r.A, doc_no: `REL-${n}`, release_type: 'RETENTION', party_type: 'SUBCONTRACTOR', party_id: party, wo_id: wo, release_basis: 'PARTIAL', amount_paise: 1000, status: i === 104 ? 'CANCELLED' : 'DRAFT' }));
  }
  const get = (path, who = U.qs, query = '') => r.api.raw('GET', `/api/v1${path}?format=csv${query}`, { ...who });
  for (const [kind, prefix, ids] of [['advances', 'ADV-', adv], ['releases', 'REL-', rel]]) {
    for (const path of [`/bill/${kind}/export`, `/ui/lists/bill.${kind}/export`]) {
      const all = await get(path, U.qs, '&page=2&pageSize=25');
      assert.equal(all.status, 200, all.buffer.toString().slice(0, 300));
      const csv = all.buffer.toString();
      assert.equal(csv.match(new RegExp(`${prefix}\\d{3}`, 'g'))?.length, 104, `${path} has every row but the cancelled one`);
      assert.ok(!csv.includes(`${prefix}104`));
      if (path.startsWith('/bill/')) { assert.ok(csv.startsWith('﻿')); assert.equal(all.headers.get('x-export-rows'), '104'); }
      const one = await get(path, U.qs, `&q=${prefix}00&ids=${[ids[0], ids[100]].join(',')}`);
      assert.equal(one.status, 200, one.buffer.toString());
      assert.deepEqual(one.buffer.toString().match(new RegExp(`${prefix}\\d{3}`, 'g')), [`${prefix}000`], `${path} keeps the search and the selection`);
      if (path.startsWith('/bill/')) assert.equal((await get(path, U.pm)).status, 403, `${path}: the PM holds no ${kind} export`);
    }
  }
  // the QS export grant narrowed to project B: no row of project A leaves
  const { advances, releases } = billOf(r.d).svc; const qs = { user: 'qs1', companyId: 1, roles: ['QS'] };
  assert.equal(advances.list(qs, {}).meta.total, 104); releases.list(qs, {});
  assert.equal(advances.exportCsv(narrowed(qs, 'bill.advance.export', [r.B])).rows, 0);
  assert.equal(releases.exportCsv(narrowed(qs, 'bill.release.export', [r.B])).rows, 0);
  r.d.prepare('UPDATE bill_advances SET org_project_id = ? WHERE id = ?').run(r.B, adv[0]);
  assert.equal(advances.exportCsv(narrowed(qs, 'bill.advance.export', [r.B])).rows, 1);
  r.d.prepare('UPDATE core_feature_flags SET enabled = 0 WHERE key = ?').run('ff.bill.p2207');
  // (the exports are rate-limited per person: one of each kind is enough here)
  for (const path of ['/bill/advances/export', '/ui/lists/bill.releases/export']) assert.equal((await get(path)).status, 404, `${path} with the flag off`);
});

test('P633 P634 P635 tower, QS dashboard and retention exports keep to the projects of the export grant; the QS export is not cut at 100 projects', async () => {
  const r = await ready(opened, { baseline: false });
  const client = fill(r.d, 'mdm_partners', { company_id: 1, code: 'CL-P633', legal_name: 'State Highways Authority', partner_status: 'ACTIVE' });
  const k = fill(r.d, 'ctr_contracts', { company_id: 1, contract_no: 'SHA/P633', org_project_id: r.A, client_partner_id: client, title: 'Four-laning', contract_type: 'ITEM_RATE', original_paise: 100_000_000, revised_paise: 100_000_000, status: 'APPROVED', contract_state: 'ACTIVE' });
  fill(r.d, 'bill_retention_ledger', { company_id: 1, org_project_id: r.A, party_type: 'CLIENT', kind: 'RETENTION', contract_id: k, party_id: client, txn_type: 'DEDUCTED', txn_source: 'MANUAL', txn_source_id: 1, bill_ref: 'RA-1', amount_paise: 5_000_000, txn_date: '2026-05-01', balance_paise: 5_000_000 });
  const { tower, qs, retention } = billOf(r.d).svc; const cm = { user: 'com1', companyId: 1, roles: ['COMMGR'] };
  // the page's figures and the export agree for the full grant
  const view = tower.view(cm, {});
  assert.equal(view.totals.contracts, 1); assert.equal(view.totals.retentionHeld, 50_000);
  assert.equal(tower.exportCsv(cm, {}).rows, 1);
  assert.equal(tower.exportCsv(narrowed(cm, 'bill.control_tower.export', [r.B]), {}).rows, 0);
  const sum = retention.summary(cm, { partyType: 'CLIENT' });
  assert.deepEqual([sum.totals.deducted, sum.totals.balance, sum.rows.length], [50_000, 50_000, 1]);
  assert.equal(retention.exportCsv(cm, { partyType: 'CLIENT' }).rows, 1);
  assert.equal(retention.exportCsv(narrowed(cm, 'bill.retention.export', [r.B]), { partyType: 'CLIENT' }).rows, 0);
  const board = qs.dashboard(cm, {}); const projects = board.portfolio.length;
  assert.ok(projects >= 2);
  assert.equal(qs.exportCsv(cm, {}).rows, projects);
  assert.equal(qs.exportCsv(narrowed(cm, 'bill.qs_dashboard.export', [r.B]), {}).rows, 1);
  // 110 more active projects: the page lists the first 100, the export all of them
  for (let i = 0; i < 110; ++i) fill(r.d, 'org_projects', { company_id: 1, code: `P633-${i}`, name: `Project ${i}`, type: 'BUILDING', status: 'ACTIVE' });
  assert.equal(qs.dashboard(cm, {}).portfolio.length, 100);
  assert.equal(qs.exportCsv(cm, {}).rows, projects + 110);
  // the HTTP exports say how many rows they carry; the QS (no tower export) is refused
  const csv = (path, who) => r.api.raw('GET', `/api/v1/bill${path}`, { ...who });
  assert.equal((await csv('/control-tower/export', U.com)).headers.get('x-export-rows'), '1');
  assert.equal((await csv('/retention/export?partyType=CLIENT', U.com)).headers.get('x-export-rows'), '1');
  assert.equal((await csv('/control-tower/export', U.qs)).status, 403);
});
