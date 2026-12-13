// Part 28 (briefs P734–P736): the synthetic world of forecasts and anomalies, extraction review and vision suggestions.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { expect } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { company, db, fill, H } from './hse-helpers.js';

// One company with ff.ai.p2803, ff.ai.p2804, ff.ai.p2805 and ff.proc.p1509, the G1/G2 gates, and:
//  - forecasts: OPC cement (CEM-OPC) with 23 monthly landed rates in TS and a category price index; river sand (SND-R) with 3 rates only (not
//    enough history); the model RATE_REG v1 (regression, 12 periods), back-tested by the procurement manager and approved by the project
//    controls manager, so the cement forecast is official; 12 purchase orders of cement at about ₹380 a bag and one at ₹610 three days ago; the invoice's order
//    PO/AD/<tag> at ₹500; the detection flags both (two open purchase-rate anomalies, seen only by who may see purchase orders: PROCMGR);
//  - documents: a vendor invoice (shree-invoice.pdf: GSTIN of the vendor, INV-2026/0458, ₹1,18,000.00 with IGST 18 %) against the approved order
//    PO/AD/<tag> with a received GRN; an inward letter (rb-notice.pdf, RB/EE/2026/442); both read on upload and waiting for review;
//  - vision: a DPR of the depot site with one photograph (pier-p12-morning.png) analysed by a local model: a person, a face (blurred), no helmet
//    (→ safety observation), slab cast (→ progress cue) and a crack (→ NCR).
export const AD_ROLES = ['CFO', 'PCMGR', 'PROCMGR', 'DIR', 'AUD', 'SYSADM', 'PM', 'FINEX', 'DOC', 'COMMGR', 'HSEE', 'QCE', 'SE', 'X-CLI'];
const sharp = createRequire(import.meta.url)('sharp');
const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const gstin = (first14) => { let s = 0; for (let i = 0; i < 14; i += 1) { const p = B36.indexOf(first14[i]) * (i % 2 ? 2 : 1); s += Math.floor(p / 36) + (p % 36); } return first14 + B36[(36 - (s % 36)) % 36]; };
const pdf = async (lines) => { const p = await PDFDocument.create(); const font = await p.embedFont(StandardFonts.Helvetica); const page = p.addPage([595, 842]); lines.forEach((l, i) => page.drawText(l, { x: 40, y: 800 - i * 18, size: 11, font })); return Buffer.from(await p.save()); };
const monthsAgo = (k) => { const d = new Date(); d.setUTCDate(15); d.setUTCMonth(d.getUTCMonth() - k); return d.toISOString().slice(0, 10); };
const daysAgo = (n) => new Date(Date.now() + 5.5 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10);
const photo = () => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420"><rect width="640" height="420" fill="#8a8d91"/><rect y="250" width="640" height="170" fill="#b8b2a7"/>
  <rect x="80" y="70" width="90" height="230" fill="#3d4a5c"/><circle cx="125" cy="80" r="30" fill="#c79b7b"/><rect x="380" y="140" width="200" height="16" fill="#555"/></svg>`)).png().toBuffer();

// the connected vision model: a local endpoint that always finds the same five things (deterministic)
let model;
export async function visionModel() {
  if (model) return model;
  model = createServer((req, res) => { req.resume(); req.on('end', () => { res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ model: 'ppe-defect-v3', detections: [
      { label: 'PERSON', confidence: 0.93, box: [0.12, 0.1, 0.15, 0.62] }, { label: 'FACE', confidence: 0.88, box: [0.15, 0.12, 0.09, 0.14] },
      { label: 'NO_HELMET', confidence: 0.79, box: [0.14, 0.1, 0.11, 0.17] }, { label: 'SLAB_CAST', confidence: 0.61, box: [0, 0.6, 1, 0.4] }, { label: 'CRACK', confidence: 0.58, box: [0.63, 0.7, 0.16, 0.1] }] })); }); });
  await new Promise((r) => model.listen(0, '127.0.0.1', r));
  model.unref();
  return model;
}

/** @returns {Promise<any>} */
export async function adWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase(); const c = await company(request, T); const u = (r) => `${low}-${r.toLowerCase()}`;
  const ids = {};
  const G = gstin(`36AABCT${String(c).padStart(4, '0').slice(-4)}C1Z`); // PAN-shaped (5 letters, 4 digits, 1 letter): one per company
  const port = (await visionModel()).address().port;
  let d = db();
  try {
    for (const r of AD_ROLES) fill(d, 'iam_users', { company_id: c, username: u(r), display_name: u(r), roles_json: JSON.stringify([r]), email: `${u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    for (const key of ['ff.ai.p2803', 'ff.ai.p2804', 'ff.ai.p2805', 'ff.proc.p1509']) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P734 fixture', 0, 1)").run(key, c);
    for (const [code, name] of [['G1', 'Platform Gate'], ['G2', 'Workforce Gate']]) d.prepare("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (?, ?, ?, 'PASSED', 'e2e', CURRENT_TIMESTAMP)").run(c, code, name);
    ids.project = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Metro depot', 'BUILDING', 'ACTIVE')").run(c, `${T}-MD`).lastInsertRowid);
    d.prepare("INSERT INTO proj_projects (company_id, project_id, status, lifecycle_state, pm_user, contract_value, start_date, scheduled_completion, created_by) VALUES (?, ?, 'APPROVED', 'EXECUTION', ?, 100000000, '2026-01-01', '2027-12-31', 'e2e')").run(c, ids.project, u('PM'));
    ids.site = Number(d.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name) VALUES (?, ?, ?, 'Depot site')").run(c, ids.project, `${T}-S1`).lastInsertRowid);
    // the rate history (15.09) of cement, and three rates of sand
    const cat = d.prepare("SELECT id FROM mdm_item_categories WHERE code = 'CEMENT'").get()?.id ?? d.prepare('SELECT id FROM mdm_item_categories ORDER BY id LIMIT 1').get().id;
    ids.item = Number(d.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from) VALUES (?, 'CEM-OPC', 'OPC cement 53 grade', 'MATERIAL', ?, 'bag', '2024-01-01')").run(c, cat).lastInsertRowid);
    ids.sand = Number(d.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from) VALUES (?, 'SND-R', 'River sand', 'MATERIAL', ?, 'cum', '2024-01-01')").run(c, cat).lastInsertRowid);
    const obs = d.prepare("INSERT INTO rti_observations (company_id, item_id, region_code, obs_date, rate, uom, landed_rate, base_uom, base_landed_rate, source_type, source_id) VALUES (?, ?, 'TS', ?, ?, ?, ?, ?, ?, 'SURVEY', ?)");
    const ix = d.prepare("INSERT INTO rti_indices (company_id, index_group, region_code, period, index_value) VALUES (?, 'CEMENT', 'TS', ?, ?)");
    for (let k = 23; k >= 1; k -= 1) { const m = 23 - k; const r = 34_000 + 450 * m + (m % 4) * 60 + ((m % 3) - 1) * 40; obs.run(c, ids.item, monthsAgo(k), r, 'bag', r, 'bag', r, `ad-${k}`); ix.run(c, monthsAgo(k).slice(0, 7), Math.round((100 + m * 1.5 + (m % 4) * 0.7) * 10000)); }
    for (let k = 3; k >= 1; k -= 1) obs.run(c, ids.sand, monthsAgo(k), 420_000 + k * 1000, 'cum', 420_000 + k * 1000, 'cum', 420_000 + k * 1000, `ad-s${k}`);
    // the vendor, its orders (12 near ₹380 a bag, one at ₹610: the outlier) and the received GRN the invoice is against
    ids.vendor = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, 'Shree Cement Traders Pvt Ltd', 'Shree', 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'e2e')").run(c, `${T}-V1`).lastInsertRowid);
    d.prepare("INSERT INTO mdm_partner_gstins (company_id, partner_id, state_code, gstin, gstin_status) VALUES (?, ?, '36', ?, 'ACTIVE')").run(c, ids.vendor, G);
    const po = d.prepare(`INSERT INTO proc_purchase_orders (company_id, doc_no, doc_date, org_project_id, vendor_id, status, requested_by, vendor_gstin) VALUES (?, ?, ?, ?, ?, 'APPROVED', 'buyer', ?)`);
    const line = d.prepare("INSERT INTO proc_po_lines (company_id, po_id, line_no, item_id, description, qty, uom, rate, gst_pct) VALUES (?, ?, 1, ?, 'OPC cement', ?, 'bag', ?, 180000)");
    for (let k = 0; k < 12; k += 1) line.run(c, Number(po.run(c, `PO/AD/${T}/${k}`, daysAgo(100 - k * 5), ids.project, ids.vendor, G).lastInsertRowid), ids.item, 500, 38_000 + ((k % 5) - 2) * 300);
    line.run(c, Number(po.run(c, `PO/AD/${T}/OUT`, daysAgo(3), ids.project, ids.vendor, G).lastInsertRowid), ids.item, 500, 61_000);
    ids.po = Number(po.run(c, `PO/AD/${T}`, '2026-11-01', ids.project, ids.vendor, G).lastInsertRowid);
    const pl = Number(line.run(c, ids.po, ids.item, 300_000, 50_000).lastInsertRowid);
    const store = Number(d.prepare("INSERT INTO inv_stores (company_id, org_project_id, code, name, store_type, requested_by) VALUES (?, ?, ?, 'Main store', 'SITE_STORE', 'stores')").run(c, ids.project, `${T}-ST`).lastInsertRowid);
    const grn = Number(d.prepare("INSERT INTO inv_grns (company_id, doc_no, po_id, vendor_id, store_id, org_project_id, received_date, status, requested_by) VALUES (?, ?, ?, ?, ?, ?, '2026-11-12', 'APPROVED', 'stores')").run(c, `GRN/AD/${T}`, ids.po, ids.vendor, store, ids.project).lastInsertRowid);
    d.prepare("INSERT INTO inv_grn_lines (company_id, grn_id, line_no, po_line_id, item_id, uom, received_qty, accepted_qty) VALUES (?, ?, 1, ?, ?, 'bag', 200000, 200000)").run(c, grn, pl, ids.item);
    // the DPR the photograph is attached to, and the connected detector
    ids.dpr = Number(d.prepare("INSERT INTO site_dprs (company_id, doc_no, org_project_id, dpr_site_id, dpr_date, supervisor, status) VALUES (?, ?, ?, ?, '2026-11-20', ?, 'DRAFT')").run(c, `DPR/AD/${T}`, ids.project, ids.site, u('SE')).lastInsertRowid);
    d.prepare("INSERT INTO core_connectors (company_id, code, name, type, provider, environment, config_json, status) VALUES (?, ?, 'PPE and defect model', 'ai', 'vision_http', 'development', ?, 'ENABLED')").run(c, `ai.vision-${low}`, JSON.stringify({ baseUrl: `http://127.0.0.1:${port}`, model: 'ppe-defect-v3' }));
    d.prepare("INSERT INTO core_parameters (company_id, key, value, data_type, scope_type, scope_id, effective_from, created_by, source_type) VALUES (?, 'ai.cv.detector', ?, 'string', 'company', ?, '2020-01-01', 'e2e', 'test')").run(c, `ai.vision-${low}`, c);
  } finally { d.close(); }
  let req = request;
  const bare = (r) => { const h = H(r, c, u(r)); delete h['content-type']; return h; };
  const raw = (roles, user, method, path, body) => req[method](`/api/v1${path}`, { headers: H(roles, c, user), data: body });
  const call = async (roles, user, method, path, body) => {
    const res = await raw(roles, user, method, path, body);
    expect(res.status(), `${method} ${path}: ${await res.text()}`).toBeLessThan(300);
    const text = await res.text();
    return text.startsWith('{') ? JSON.parse(text).data : text;
  };
  // FR-04: the procurement manager prepares and back-tests the model; the project controls manager approves it; detection runs once
  const m = await call('PROCMGR', u('PROCMGR'), 'post', '/ai/models', { code: 'RATE_REG', name: 'Cement rate regression', useCase: 'RATE', method: 'REGRESSION', params: { lookback: 12 }, horizon: 6 });
  await call('PROCMGR', u('PROCMGR'), 'post', `/ai/models/${m.id}/backtest`, { itemId: ids.item, region: 'TS' });
  await call('PROCMGR', u('PROCMGR'), 'post', `/ai/models/${m.id}/submit`, {});
  const tasks = await call('PCMGR', u('PCMGR'), 'get', '/workflow/tasks?mine=assigned');
  const task = tasks.rows.find((x) => x.instance?.docId === String(m.id));
  await call('PCMGR', u('PCMGR'), 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'Back-test is good' });
  ids.model = m.id;
  ids.detection = await call('PCMGR', u('PCMGR'), 'post', '/ai/anomalies/run', {});
  // FR-01 (28.04): the invoice and the letter go through the document register; each is read when the scan clears it
  const upload = async (name, buffer, mimeType) => {
    const doc = await call('DOC', u('DOC'), 'post', '/doc/documents', { title: name, docType: 'DRAWING', projectId: ids.project });
    const g = await call('DOC', u('DOC'), 'get', `/doc/documents/${doc.id}`);
    const f = await req.post('/api/v1/core/files', { headers: bare('DOC'), multipart: { entity: 'doc_version', entityId: String(g.draftVersionId), file: { name, mimeType, buffer } } });
    expect(f.status(), await f.text()).toBe(201);
  };
  await upload('shree-invoice.pdf', await pdf(['Shree Cement Traders Pvt Ltd', 'Plot 12, Industrial Area, Hyderabad', `GSTIN: ${G}`, 'TAX INVOICE', 'Invoice No: INV-2026/0458', 'Invoice Date: 14-11-2026',
    'HSN 2523 OPC cement 53 grade 200 bags', 'Taxable Value: 1,00,000.00', 'IGST 18%: 18,000.00', 'Grand Total: Rs 1,18,000.00']), 'application/pdf');
  await upload('rb-notice.pdf', await pdf(['From: Roads and Buildings Department, Hyderabad', 'Ref No: RB/EE/2026/442', 'Date: 18-11-2026', 'To: The Project Manager', 'Subject: Notice of delay in pier cap casting at P12', 'Dear Sir,', 'You are hereby given notice of the delay.', 'Yours faithfully,']), 'application/pdf');
  // FR-01 (28.05): the site engineer attaches the photograph to the DPR
  const f = await req.post('/api/v1/core/files', { headers: bare('SE'), multipart: { entity: 'site_dpr', entityId: String(ids.dpr), file: { name: 'pier-p12-morning.png', mimeType: 'image/png', buffer: await photo() } } });
  expect(f.status(), await f.text()).toBe(201);
  // the photograph is read too (an image), so the two PDFs are awaited by name
  const names = async () => (await call('DOC', u('DOC'), 'get', '/ai/documents?status=ALL')).rows.map((x) => x.fileName).filter((n) => n.endsWith('.pdf')).sort();
  await expect.poll(names, { timeout: 30_000 }).toEqual(['rb-notice.pdf', 'shree-invoice.pdf']);
  await expect.poll(async () => (await call('HSEE', u('HSEE'), 'get', '/ai/vision')).total, { timeout: 30_000 }).toBe(1);
  const docs = (await call('DOC', u('DOC'), 'get', '/ai/documents?status=ALL')).rows;
  ids.invoice = docs.find((x) => x.fileName === 'shree-invoice.pdf').id; ids.letter = docs.find((x) => x.fileName === 'rb-notice.pdf').id;
  ids.photo = (await call('HSEE', u('HSEE'), 'get', '/ai/vision')).rows[0].id;
  ids.anomaly = (await call('PCMGR', u('PCMGR'), 'get', '/ai/anomalies')).rows.find((x) => x.kind === 'RATE')?.id;
  return { tag, T, c, u, call, raw, gstin: G, bind: (r) => { req = r; }, ...ids };
}
