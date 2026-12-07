import { DatabaseSync } from 'node:sqlite';
import { api } from './cls-page-helpers.js';
import { projEnggSeed } from './proj-engg-seed.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

/** Synthetic RFI, submittal, deliverable and vendor document data for the CLS checks of P341-P350 (parts 11.02, 11.03, 11.04), on top of projEnggSeed (the ring road, its drawings and the sent
 * critical RFI "Sleeve clashes with beam B12 bars"). The recipes are those of e2e/rfi.spec.js, e2e/submittal.spec.js and e2e/epc.spec.js.
 * Users added: the quality control manager (approves submittals inside and records the consultant's response) and a planner (deliverables and vendor documents).
 * RFIs: a draft by the site engineer, "Chamfer at column C3" (low, required in 10 days).
 * Submittals: "OPC 53 grade cement" (material approval, UltraTech OPC 53) with the consultant after the internal approval; "Formwork method statement" a draft.
 * Deliverables: STR-001 "Pier cap calculation" (weight 100, IFR recorded, a client comment on revision A, an open hold that waits for the bearing vendor data); PIP-001 "Drainage layout" (weight 300,
 * IFR planned 30 days ago and not recorded: overdue).
 * Vendor documents: PO-2001 Kirloskar Pumps "GA drawing of the cooling water pump", due 3 days ago and not received (overdue).
 * Returns projEnggSeed's ids and these. */
export async function enggDocsSeed(request, code) {
  const g = await projEnggSeed(request, code);
  const { c, U, id, day } = g;
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  for (const [k, role, name] of [['qcm', 'QCMGR', 'Kavya Quality Manager'], ['plan', 'PLAN', 'Prakash Planner']]) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, U(k), name, JSON.stringify([role]), `${U(k)}@example.com`);
  db.close();
  const as = (role, user) => (m, p, d) => api(request, c, role, U(user), m, p, d);
  const SE = as('SE', 'se'); const QCE = as('QCE', 'qce'); const PLAN = as('PLAN', 'plan');
  const draftRfi = await SE('post', '/engg/rfis', { projectId: id, subject: 'Chamfer at column C3', question: 'The architectural drawing shows a 25 mm chamfer at column C3 but the structural one does not. Which applies?', discipline: 'STRUCTURAL', priority: 'LOW', requiredBy: day(10) });
  // a material approval sent, approved inside and now with the consultant; a method statement still a draft
  const sub = await QCE('post', '/engg/submittals', { projectId: id, type: 'MAR', title: 'OPC 53 grade cement', specSection: '03 30 00', materialRef: 'OPC 53 cement', make: 'UltraTech', model: 'OPC 53', supplier: 'Shree Traders', needDate: day(60), leadTimeDays: 21, reviewDays: 14 });
  const up = await request.post('/api/v1/core/files', { headers: { 'x-erp-user': U('qce'), 'x-erp-roles': 'QCE', 'x-erp-company': String(c) }, multipart: { entity: 'engg_submittal', entityId: String(sub.id), file: { name: 'datasheet.png', mimeType: 'image/png', buffer: PNG } } });
  if (up.status() !== 201) throw new Error(`file upload ${up.status()}: ${await up.text()}`);
  await QCE('post', `/engg/submittals/${sub.id}/submit`, {});
  await g.decide('QCMGR', 'qcm', (await QCE('get', `/engg/submittals/${sub.id}`)).workflowInstanceId);
  const ms = await QCE('post', '/engg/submittals', { projectId: id, type: 'METHOD_STATEMENT', title: 'Formwork method statement', hseRef: 'HSE-MS-04', needDate: day(40), leadTimeDays: 0, reviewDays: 14 });
  // deliverables: one under way with a comment and an open hold, one overdue
  const del = await PLAN('post', '/engg/deliverables', { projectId: id, deliverableNo: `${code}-STR-001`, title: 'Pier cap calculation', discipline: 'STRUCTURAL', type: 'CALCULATION', packageName: 'PK1', weight: 100, planIfr: day(-10), planIfa: day(20), planIfc: day(45) });
  await PLAN('post', `/engg/deliverables/${del.id}/milestones`, { milestone: 'IFR' });
  await PLAN('post', `/engg/deliverables/${del.id}/comments`, { revision: 'A', comment: 'Show the load path to the bearings' });
  await PLAN('post', '/engg/holds', { deliverableId: del.id, description: 'Waiting for the bearing vendor data', impactProcurement: true, impactConstruction: false, poRef: 'PO-2002' });
  const pip = await PLAN('post', '/engg/deliverables', { projectId: id, deliverableNo: `${code}-PIP-001`, title: 'Drainage layout', discipline: 'PIPING', type: 'DRAWING', packageName: 'PK2', weight: 300, planIfr: day(-30), planIfa: day(10), planIfc: day(30) });
  // a vendor document overdue
  const vdr = await PLAN('post', '/engg/vdr-items', { projectId: id, poRef: 'PO-2001', vendor: 'Kirloskar Pumps', docType: 'GA_DRAWING', title: 'GA drawing of the cooling water pump', dueDate: day(-3) });
  return { ...g, draftRfi: draftRfi.id, sub: sub.id, subNo: sub.submittalNo, ms: ms.id, msNo: ms.submittalNo, del: del.id, delNo: `${code}-STR-001`, pip: pip.id, pipNo: `${code}-PIP-001`, vdr: vdr.id, vdrNo: vdr.vdrNo };
}
