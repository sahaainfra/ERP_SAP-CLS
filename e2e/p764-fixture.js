// Synthetic data for briefs P764–P766, the pages a vendor or partner opens from outside the application, on the development-header server (port 3100):
// - P764 `/vendor-quote?token=…` (VendorQuotePage, part 15.03): the vendor's own link to an issued RFQ;
// - P765 `/vendor-po?token=…` (VendorPoPage, parts 15.05 and 15.07): the vendor's own link to an approved purchase order;
// - P766 `/portal` (Portal, part 25.01): the partner portal, signed in with a password and an authenticator code.
// One company per size. Everything goes through the real API: the buyer (PROCIC) makes and issues the RFQ and the order, the procurement manager (PROCMGR)
// and the other approvers approve, the procurement manager invites the portal user and the system administrator revokes or sends a notice. Only what the API
// cannot do is set in the run's throw-away database: the master data (as e2e/w06-pages-seed.js does), the portal's flags and gates (as e2e/portal-p2501.spec.js
// does), and the expiry of a link, a session or an invitation.
import { DatabaseSync } from 'node:sqlite';
import { api, company, H } from './cls-page-helpers.js';
import { counterAt, totpAt } from '../src/server/platform/identity/totp.js';

export const day = (n) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const open = () => { const db = new DatabaseSync('data/e2e.sqlite'); db.exec('PRAGMA busy_timeout = 8000;'); return db; };
export const run = (statement, ...args) => { const db = open(); try { return db.prepare(statement).run(...args); } finally { db.close(); } };
const one = (statement, ...args) => { const db = open(); try { return db.prepare(statement).get(...args); } finally { db.close(); } };
const letter = (info) => ({ desktop: 'D', tablet: 'T', mobile: 'M' })[info.project.name] ?? 'X';
export const PASSWORD = 'Culvert pour forty-seven slab 2049!';

/** The company: a project with a site, cement and steel, three vendors (Ambuja Traders is also the portal partner), an approved requisition, the people who buy and approve. */
export async function vendorCompany(request, info, code = `VQ${letter(info)}`) {
  const T = `${code}${Date.now().toString(36).slice(-3).toUpperCase()}`;
  const c = await company(request, T);
  const t = T.toLowerCase(); const U = (k) => `${t}-${k}`;
  const db = open();
  for (const [k, roles, name] of [['ic', ['PROCIC'], 'Iqbal Buyer'], ['mgr', ['PROCMGR'], 'Meena Procurement'], ['pm', ['PM'], 'Manoj Manager'], ['com', ['COMMGR'], 'Kavita Commercial'], ['pd', ['PD'], 'Prem Director'], ['se', ['SE'], 'Suresh Engineer']]) {
    db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, U(k), name, JSON.stringify(roles), `${U(k)}@example.com`);
  }
  const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower Q', 'BUILDING', 'ACTIVE')").run(c, `${T}-Q`).lastInsertRowid);
  db.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, created_by) VALUES (?, ?, ?, 'e2e')").run(c, pid, U('pm'));
  const s1 = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Tower site', 'ACTIVE')").run(c, pid, `${T}-S1`).lastInsertRowid);
  const cat = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'CEMENT', 'Cement', 'CMT', '[]', '[]', 'PROCMGR', 'ACTIVE')").run(c).lastInsertRowid);
  const mk = (ic, name, uom, last) => Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, last_purchase_amount) VALUES (?, ?, ?, 'MATERIAL', ?, ?, '2026-01-01', 'ACTIVE', ?)").run(c, ic, name, cat, uom, last).lastInsertRowid);
  const cement = mk(`OPC${letter(info)}`, 'Cement OPC 53 grade', 'bag', 38000); const steel = mk(`TMT${letter(info)}`, 'TMT bars Fe 500', 'kg', 6500);
  const partner = (pc, name, state) => {
    const id = Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, ?, ?, 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'e2e')").run(c, `${T}-${pc}`, name, name).lastInsertRowid);
    db.prepare("INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role, categories_json, created_by) VALUES (?, ?, 'VENDOR', '[\"CEMENT\"]', 'e2e')").run(c, id);
    db.prepare("INSERT INTO mdm_partner_gstins (company_id, partner_id, state_code, gstin, created_by) VALUES (?, ?, ?, ?, 'e2e')").run(c, id, state, `${state}AAAAA${String(id % 10000).padStart(4, '0')}A1Z5`);
    db.prepare('INSERT INTO mdm_partner_contacts (company_id, partner_id, name, email, mobile, is_primary, created_by) VALUES (?, ?, ?, ?, ?, 1, ?)').run(c, id, `${name} sales`, `sales${id}@vendor.example`, '9812345678', 'e2e');
    return id;
  };
  const v1 = partner('V1', 'Ambuja Traders', '27'); const v2 = partner('V2', 'Birla Dealers', '27'); const v3 = partner('V3', 'Core Suppliers', '29');
  const pr = Number(db.prepare("INSERT INTO proc_requisitions (company_id, doc_no, doc_date, org_project_id, pr_site_id, pr_source, requested_by, required_by, status, total_amount, created_by) VALUES (?, ?, ?, ?, ?, 'DIRECT', ?, ?, 'APPROVED', 3800000000, 'e2e')").run(c, `PR/${T}/1`, day(0), pid, s1, U('se'), day(30)).lastInsertRowid);
  const prLine = Number(db.prepare("INSERT INTO proc_pr_lines (company_id, pr_id, line_no, item_id, qty, uom, est_rate, est_amount, valued_from, required_by, delivery_site_id, balance_qty, created_by) VALUES (?, ?, 1, ?, 100000000, 'bag', 38000, 3800000000, 'MANUAL', ?, ?, 100000000, 'e2e')").run(c, pr, cement, day(30), s1).lastInsertRowid);
  db.close();
  const as = (role, user) => (m, p, d) => api(request, c, role, U(user), m, p, d);
  return { c, T, U, pid, s1, cement, steel, v1, v2, v3, prLine, n: 0, IC: as('PROCIC', 'ic'), MGR: as('PROCMGR', 'mgr'), SYS: (m, p, d) => api(request, c, 'SYSADM', 'e2e-setup', m, p, d) };
}

/** Every approver with a task on the instance decides, until nobody has one left. */
async function approveAll(request, h, instanceId) {
  if (!instanceId) return;
  const approvers = [['PROCMGR', 'mgr'], ['PM', 'pm'], ['COMMGR', 'com'], ['PD', 'pd']];
  for (let pass = 0; pass < 5; pass += 1) {
    let any = false;
    for (const [role, user] of approvers) {
      const task = (await api(request, h.c, role, h.U(user), 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
      if (task) { await api(request, h.c, role, h.U(user), 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'checked' }); any = true; }
    }
    if (!any) return;
  }
}

const pathOf = (url) => { const u = new URL(url, 'http://x'); return u.pathname + u.search; };
const tokenOf = (url) => new URL(url, 'http://x').searchParams.get('token');

/** P764: an RFQ for `qty` bags issued to the three vendors; each vendor's link. `answered`: a question of the vendor answered for everybody. */
export async function rfq(request, h, { qty = 600, title, technicalSpecs } = {}) {
  h.n += 1;
  const r = await h.IC('post', '/proc/rfqs', { projectId: h.pid, title: title ?? `Cement for slab ${h.n}`, dueDate: day(10), terms: { delivery: 'Within 10 days at the Tower site', payment: '30 days from receipt', validityDays: 30, ...(technicalSpecs ? { technicalSpecs } : {}) }, lines: [{ prLineId: h.prLine, qty }], vendors: [h.v1, h.v2, h.v3].map((vendorId) => ({ vendorId, channel: 'LINK' })) });
  const issued = await h.IC('post', `/proc/rfqs/${r.id}/issue`, {});
  const links = Object.fromEntries(issued.links.map((l) => [l.vendorId, { path: pathOf(l.url), token: tokenOf(l.url), vendorId: l.vendorId }]));
  const line = (await h.IC('get', `/proc/rfqs/${r.id}`)).lines[0].id;
  return { id: r.id, docNo: r.docNo, line, a: links[h.v1], b: links[h.v2], c: links[h.v3] };
}
const pub = async (request, method, path, data) => {
  const res = await request[method](`/api/v1/proc${path}`, { headers: { 'content-type': 'application/json' }, data });
  if (res.status() >= 300) throw new Error(`${method} ${path}: ${res.status()} ${await res.text()}`);
  return (await res.json()).data;
};
/** The vendor sends a quotation through its link (the link then stops working). */
export const quote = (request, link, line, rate = 380) => pub(request, 'post', `/vendor-quote/${link.token}/submit`, { validUntil: day(30), deliveryDays: 7, lines: [{ rfqLineId: line, offeredQty: 600, rate, gstRate: 18 }] });
/** The vendor asks a question; the buyer answers it for every vendor. */
export async function answered(request, h, q, link) {
  await pub(request, 'post', `/vendor-quote/${link.token}/clarify`, { question: 'Is 43 grade acceptable in place of 53?' });
  const asked = (await h.IC('get', `/proc/rfqs/${q.id}`)).clarifications ?? [];
  const cid = asked.find((x) => !x.answer)?.id;
  if (cid) await h.IC('post', `/proc/rfqs/${q.id}/clarifications/${cid}/answer`, { answer: 'Only 53 grade, as the specification says.', shareAll: true });
}
/** The buyer sends the vendor a new link after it quoted: the page says it revises its quotation. */
export async function reissue(request, h, q, vendorId) {
  const out = await h.IC('post', `/proc/rfqs/${q.id}/reissue`, { vendorId });
  const url = out.link?.url ?? out.url ?? out.links?.[0]?.url;
  return { path: pathOf(url), token: tokenOf(url), vendorId };
}
export const closeRfq = (h, q) => h.IC('post', `/proc/rfqs/${q.id}/close`, { reason: 'Enough quotations received' });
export const lapseRfqLink = (q, link) => run("UPDATE proc_rfq_vendors SET token_expires = '2020-01-01T00:00:00.000Z' WHERE rfq_id = ? AND vendor_id = ?", q.id, link.vendorId);

/** P765: an approved direct order to Ambuja Traders, 100 bags of cement and 200 kg of steel, and the link the buyer sends. `plan`: an approved expediting plan with its milestones. */
export async function order(request, h, { plan = false } = {}) {
  h.n += 1;
  const po = await h.IC('post', '/proc/purchase-orders', { projectId: h.pid, source: 'DIRECT', vendorId: h.v1, directReason: `Urgent material for pour ${h.n}`, deliveryDate: day(14),
    terms: { deliveryStateCode: '27', deliveryAddress: 'Tower site, Pune', paymentTerms: '30 days from receipt', advancePct: 10, creditDays: 30 },
    lines: [{ itemId: h.cement, qty: 100, uom: 'bag', rate: 380, schedule: [{ dueDate: day(10), qty: 100 }] }, { itemId: h.steel, qty: 200, uom: 'kg', rate: 65, schedule: [{ dueDate: day(12), qty: 200 }] }] });
  const sent = await h.IC('post', `/proc/purchase-orders/${po.id}/submit`, {});
  await approveAll(request, h, sent.workflowInstanceId ?? (await h.IC('get', `/proc/purchase-orders/${po.id}`)).workflowInstanceId);
  const got = await h.IC('get', `/proc/purchase-orders/${po.id}`);
  if (got.status !== 'APPROVED') throw new Error(`${po.docNo} is ${got.status}`);
  const link = await h.IC('post', `/proc/purchase-orders/${po.id}/resend`, {});
  let planId = null;
  if (plan) {
    const p = await h.IC('post', '/proc/expediting-plans', { poId: po.id, requiredOnSite: day(12), transitDays: 2, longLead: false, inspectionRequired: false, expediter: 'Iqbal' });
    planId = p.id;
    const ps = await h.IC('post', `/proc/expediting-plans/${p.id}/submit`, {}).catch(() => null);
    if (ps?.workflowInstanceId) await approveAll(request, h, ps.workflowInstanceId);
    if (one('SELECT status FROM xpd_expediting_plans WHERE id = ?', p.id)?.status !== 'APPROVED') run("UPDATE xpd_expediting_plans SET status = 'APPROVED' WHERE id = ?", p.id);
  }
  return { id: po.id, docNo: po.docNo, path: pathOf(link.url), token: tokenOf(link.url), lines: got.lines.map((l) => l.id), plan: planId };
}
/** Part of the order is received at the site (the stores record the receipt). */
export const receive = (h, o, qty = 40) => h.SYS('post', '/proc/purchase-orders/receipts/ingest', { receipts: [{ poLineId: o.lines[0], grnRef: `GRN/${h.T}/${o.id}`, receivedOn: day(0), qty, acceptedQty: qty }] });
/** The vendor acknowledges the order through its link. */
export const acknowledge = (request, o) => pub(request, 'post', `/vendor-po/${o.token}/acknowledge`, { note: null });
export const lapseOrderLink = (o) => run("UPDATE proc_purchase_orders SET ack_expires = '2020-01-01T00:00:00.000Z' WHERE id = ?", o.id);
/** The order is cancelled (a gone link) or closed (still readable, nothing more to send). */
export const orderStatus = (o, status) => run('UPDATE proc_purchase_orders SET status = ? WHERE id = ?', status, o.id);

/** P766: the portal is switched on for the company (its flags and the two HR gates the portal checks), with the supplier workspace. */
export function portalOn(h) {
  const db = open();
  try {
    for (const flag of ['ff.portal.p2501', 'ff.portal.p2502', 'ff.proc.p1503', 'ff.proc.p1505']) db.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P766 fixture', 0, 1)").run(flag, h.c);
    for (const [code, name] of [['G1', 'Platform Gate'], ['G2', 'Workforce-First Gate']]) db.prepare("INSERT OR IGNORE INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (?, ?, ?, 'PASSED', 'p766', '2026-11-20T00:00:00Z')").run(h.c, code, name);
  } finally { db.close(); }
}
/** A new contact of Ambuja Traders invited to the portal by the procurement manager. Returns the account reference and the invitation token. */
export async function invite(request, h, name) {
  const contact = Number(run('INSERT INTO mdm_partner_contacts (company_id, partner_id, name, email, is_primary, created_by) VALUES (?, ?, ?, ?, 0, ?)', h.c, h.v1, name, `${name.toLowerCase().replace(/\W+/g, '.')}@ambuja.example`, 'e2e').lastInsertRowid);
  const res = await request.post('/api/v1/portal/admin/invitations', { headers: H('PROCMGR', h.c, h.U('mgr')), data: { partnerId: h.v1, contactId: contact, portalType: 'X-SUP' } });
  if (res.status() !== 201) throw new Error(`invite: ${res.status()} ${await res.text()}`);
  const { data } = await res.json();
  return { account: data.account, token: data.token, contact };
}
/** Waits until at least 12 s are left in the authenticator's 30 s step, so a code is still good when the server checks it. */
export async function roomInStep() { const into = Date.now() % 30_000; if (into > 18_000) await new Promise((r) => { setTimeout(r, 30_500 - into); }); }
/** The invited person sets up the account (password and authenticator) through the API. Returns the secret, for the codes of later sign-ins. */
export async function activate(request, inv) {
  const prep = await request.post('/api/v1/portal/invitation', { data: { token: inv.token } });
  if (prep.status() !== 200) throw new Error(`prepare: ${prep.status()} ${await prep.text()}`);
  const { data } = await prep.json();
  await roomInStep();
  const res = await request.post('/api/v1/portal/activation', { data: { token: inv.token, password: PASSWORD, code: totpAt(data.secret, counterAt(Date.now()) - 1), termsVersion: data.termsVersion } });
  if (res.status() !== 200) throw new Error(`activate: ${res.status()} ${await res.text()}`);
  return { ...inv, secret: data.secret };
}
/** The authenticator's code now (a later step than the activation's). */
export const code = (acc) => totpAt(acc.secret, counterAt(Date.now()));
/** The system administrator revokes the account. */
export async function revoke(request, h, acc) {
  const headers = H('SYSADM', h.c, 'e2e-setup');
  const list = await (await request.get('/api/v1/portal/admin/accounts', { headers })).json();
  const row = (list.data ?? list.rows ?? []).find((x) => x.account === acc.account);
  const res = await request.post(`/api/v1/portal/admin/accounts/${row.id}/revoke`, { headers, data: { version: row.version } });
  if (res.status() !== 200) throw new Error(`revoke: ${res.status()} ${await res.text()}`);
}
/** The system administrator sends a notice to the account's inbox. */
export async function notice(request, h, acc, subject = 'Site access from Monday') {
  const headers = H('SYSADM', h.c, 'e2e-setup');
  const list = await (await request.get('/api/v1/portal/admin/accounts', { headers })).json();
  const row = (list.data ?? list.rows ?? []).find((x) => x.account === acc.account);
  const res = await request.post(`/api/v1/portal/admin/accounts/${row.id}/notices`, { headers, data: { subject, body: 'Deliveries reach the Tower site gate 2 from Monday, 8 am to 6 pm.' } });
  if (res.status() !== 201) throw new Error(`notice: ${res.status()} ${await res.text()}`);
}
/** The session is over on the server (as after its lifetime). */
export const endSessions = (acc) => run('DELETE FROM ptl_sessions WHERE account_id = (SELECT id FROM ptl_accounts WHERE doc_no = ?)', acc.account);
export const lapseInvitation = (inv) => run('UPDATE ptl_accounts SET invite_expires_at = 0 WHERE doc_no = ?', inv.account);
