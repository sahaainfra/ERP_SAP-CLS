// PACK-37: the alert datasets the library rules waited for (D-224): expiries (bank guarantees, insurance, equipment certificates, labour licences),
// stock below its reorder level, payments due and overdue, receivables overdue, claim notices near their time bar, the budget overrun, NCRs with
// late actions, attendance anomalies and the daily progress report not yet sent. Each reads the module's own tables as they are (read only) and
// returns rows with the fields the library rules test (part 04.09). They give rows only for a company with ff.eng.pack37 on, so a rule taken
// from the library before the switch raises nothing, and the library still shows it as waiting for its module (`available`). Amounts are rupees, dates DD-MMM-YYYY as text, days as whole numbers.
import { alertDatasets } from '../../platform/alerts/index.js';
import { formatBusinessDate } from '../../../shared/dates.js';
import { isEnabled } from '../core/feature-flags/service.js';

const has = (db, t) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t));
const ord = (iso) => Math.floor(Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`) / 86_400_000);
/** Whole days from b to a (a - b), on business dates. */
const days = (a, b) => ord(a) - ord(b);
const rs = (p) => (p == null ? null : Math.round(Number(p)) / 100);
const dmy = (iso) => (iso ? formatBusinessDate(String(iso).slice(0, 10)) : '');
const on = (db, companyId) => isEnabled(db, 'ff.eng.pack37', { companyId });
const projectOfSite = (db, siteId) => (siteId ? db.prepare('SELECT org_project_id FROM org_sites WHERE id = ?').get(siteId)?.org_project_id ?? null : null);
const partner = (db, id) => (id ? db.prepare('SELECT COALESCE(trade_name, legal_name) AS n FROM mdm_partners WHERE id = ?').get(id)?.n ?? `#${id}` : '');
/** Register a dataset once, reading only when its tables exist and the company has the flag on. */
function define(def, tables) {
  if (alertDatasets.get(def.code)) return;
  const available = (db, companyId) => tables.every((t) => has(db, t)) && on(db, companyId);
  alertDatasets.register({ ...def, available, query(db, ctx) { if (!available(db, ctx.companyId)) return []; return def.read(db, ctx); } });
}
const expiryFields = (extra = []) => [...extra, { key: 'expiryDate', label: 'Expiry date', type: 'date' }, { key: 'daysToExpiry', label: 'Days to expiry', type: 'number' }];

define({
  code: 'fin.bank_guarantee', label: 'Bank guarantees (live)', ownerModule: 'contracts', entity: 'bank_guarantee',
  fields: expiryFields([{ key: 'bgNo', label: 'BG number', type: 'text' }, { key: 'direction', label: 'Given or received', type: 'enum' }, { key: 'bank', label: 'Bank', type: 'text' }, { key: 'amount', label: 'Amount (₹)', type: 'number' }, { key: 'partner', label: 'Party', type: 'text' }]),
  read: (db, { companyId, today }) => db.prepare("SELECT * FROM ctr_bank_guarantees WHERE company_id = ? AND deleted_at IS NULL AND released_on IS NULL AND expiry_date IS NOT NULL AND status NOT IN ('DRAFT', 'CANCELLED', 'REJECTED') AND COALESCE(bg_state, '') NOT IN ('REQUESTED', 'RELEASED', 'INVOKED', 'EXPIRED')").all(companyId).map((b) => ({
    id: String(b.id), label: `BG ${b.bg_no ?? b.doc_no}`, route: `/contracts/bank-guarantees?id=${b.id}`, projectId: b.org_project_id, siteId: b.org_site_id, owners: [b.requested_by].filter(Boolean),
    fields: { bgNo: b.bg_no ?? b.doc_no, direction: b.direction, bank: b.bank_name ?? '', amount: rs(b.current_paise ?? b.original_paise), partner: partner(db, b.partner_id), expiryDate: dmy(b.expiry_date), daysToExpiry: days(b.expiry_date, today) },
  })),
}, ['ctr_bank_guarantees']);

define({
  code: 'fin.insurance', label: 'Insurance policies (live)', ownerModule: 'contracts', entity: 'insurance',
  fields: expiryFields([{ key: 'policyNo', label: 'Policy number', type: 'text' }, { key: 'policyType', label: 'Type', type: 'enum' }, { key: 'insurer', label: 'Insurer', type: 'text' }, { key: 'sumInsured', label: 'Sum insured (₹)', type: 'number' }]),
  read: (db, { companyId, today }) => db.prepare("SELECT * FROM ctr_insurances WHERE company_id = ? AND deleted_at IS NULL AND valid_to IS NOT NULL AND status NOT IN ('DRAFT', 'CANCELLED', 'REJECTED') AND COALESCE(ins_state, '') NOT IN ('RENEWED', 'EXPIRED', 'CANCELLED')").all(companyId).map((p) => ({
    id: String(p.id), label: `${p.policy_type} ${p.policy_no}`, route: `/contracts/insurance?id=${p.id}`, projectId: p.org_project_id, siteId: p.org_site_id, owners: [p.requested_by].filter(Boolean),
    fields: { policyNo: p.policy_no, policyType: p.policy_type, insurer: p.insurer ?? '', sumInsured: rs(p.sum_insured_paise), expiryDate: dmy(p.valid_to), daysToExpiry: days(p.valid_to, today) },
  })),
}, ['ctr_insurances']);

define({
  code: 'plant.certificate', label: 'Equipment documents with a validity date (fitness, insurance, PUC, load test, inspection)', ownerModule: 'plant', entity: 'plant_document',
  fields: expiryFields([{ key: 'equipment', label: 'Equipment', type: 'text' }, { key: 'regNo', label: 'Registration', type: 'text' }, { key: 'docType', label: 'Document', type: 'enum' }, { key: 'docNumber', label: 'Number', type: 'text' }, { key: 'mandatory', label: 'Mandatory', type: 'boolean' }]),
  read: (db, { companyId, today }) => db.prepare(`SELECT d.*, e.asset_code, e.make, e.model, e.reg_no, e.org_project_id, e.org_site_id FROM plt_documents d JOIN plt_equipment e ON e.id = d.equipment_id
    WHERE d.company_id = ? AND d.deleted_at IS NULL AND d.is_active = 1 AND d.doc_status = 'CURRENT' AND d.valid_until IS NOT NULL AND e.deleted_at IS NULL AND e.equip_state != 'DISPOSED' AND e.status = 'APPROVED'`).all(companyId).map((x) => ({
    id: String(x.id), label: `${x.asset_code} ${x.doc_type} ${x.doc_number ?? ''}`.trim(), route: `/plant/equipment?id=${x.equipment_id}`, projectId: x.org_project_id, siteId: x.org_site_id, owners: [],
    fields: { equipment: `${x.asset_code} ${[x.make, x.model].filter(Boolean).join(' ')}`.trim(), regNo: x.reg_no ?? '', docType: x.doc_type, docNumber: x.doc_number ?? '', mandatory: x.mandatory === 1, expiryDate: dmy(x.valid_until), daysToExpiry: days(x.valid_until, today) },
  })),
}, ['plt_documents', 'plt_equipment']);

define({
  code: 'hse.licence', label: 'Contract labour licences', ownerModule: 'hse', entity: 'labour_licence',
  fields: expiryFields([{ key: 'contractor', label: 'Contractor', type: 'text' }, { key: 'licenceNo', label: 'Licence number', type: 'text' }, { key: 'maxWorkers', label: 'Workers allowed', type: 'number' }]),
  read: (db, { companyId, today }) => db.prepare('SELECT * FROM lab_contractor_compliance WHERE company_id = ? AND deleted_at IS NULL AND licence_valid_until IS NOT NULL').all(companyId).map((c) => ({
    id: String(c.id), label: `${partner(db, c.contractor_id)} licence ${c.clra_licence_no ?? ''}`.trim(), route: '/labour/contractors', projectId: c.project_id ?? null, siteId: c.site_id ?? null, owners: [],
    fields: { contractor: partner(db, c.contractor_id), licenceNo: c.clra_licence_no ?? '', maxWorkers: c.max_workers ?? null, expiryDate: dmy(c.licence_valid_until), daysToExpiry: days(c.licence_valid_until, today) },
  })),
}, ['lab_contractor_compliance']);

define({
  code: 'stores.stock', label: 'Stock against its reorder level', ownerModule: 'stores', entity: 'stock_item',
  fields: [{ key: 'item', label: 'Item', type: 'text' }, { key: 'store', label: 'Store', type: 'text' }, { key: 'balance', label: 'In stock', type: 'number' }, { key: 'reorderLevel', label: 'Reorder level', type: 'number' }, { key: 'reorderQty', label: 'Reorder quantity', type: 'number' }, { key: 'belowReorder', label: 'At or below the reorder level', type: 'boolean' }],
  read: (db, { companyId, today }) => db.prepare(`SELECT p.*, i.code AS icode, i.name AS iname, s.name AS sname, s.org_project_id AS sproject,
      (SELECT l.balance_qty FROM inv_stock_ledger l WHERE l.company_id = p.company_id AND l.store_id = p.store_id AND l.item_id = p.item_id ORDER BY l.id DESC LIMIT 1) AS bal
    FROM inv_reorder_params p JOIN mdm_items i ON i.id = p.item_id LEFT JOIN inv_stores s ON s.id = p.store_id
    WHERE p.company_id = ? AND p.deleted_at IS NULL AND p.is_active = 1 AND p.reorder_level IS NOT NULL AND (p.effective_from IS NULL OR p.effective_from <= ?)`).all(companyId, today).map((p) => {
    const bal = (p.bal ?? 0) / 1000; const lvl = p.reorder_level / 1000;
    return { id: `${p.store_id}-${p.item_id}`, label: `${p.icode} ${p.iname} at ${p.sname ?? `store ${p.store_id}`}`, route: '/stores/reorder', projectId: p.org_project_id ?? p.sproject ?? null, siteId: null, owners: [],
      fields: { item: `${p.icode} ${p.iname}`, store: p.sname ?? '', balance: bal, reorderLevel: lvl, reorderQty: p.reorder_qty == null ? null : p.reorder_qty / 1000, belowReorder: bal <= lvl } };
  }),
}, ['inv_reorder_params', 'inv_stock_ledger', 'mdm_items', 'inv_stores']);

define({
  code: 'fin.payable', label: 'Vendor bills to pay', ownerModule: 'finance', entity: 'ap_bill',
  fields: [{ key: 'billNo', label: 'Bill', type: 'text' }, { key: 'payee', label: 'Payee', type: 'text' }, { key: 'dueDate', label: 'Due date', type: 'date' }, { key: 'daysToDue', label: 'Days to the due date', type: 'number' }, { key: 'daysLate', label: 'Days past the due date', type: 'number' }, { key: 'balance', label: 'To pay (₹)', type: 'number' }, { key: 'msme', label: 'MSME vendor', type: 'boolean' }],
  read: (db, { companyId, today }) => db.prepare("SELECT * FROM ap_bills WHERE company_id = ? AND deleted_at IS NULL AND status = 'APPROVED' AND COALESCE(msme_due_date, due_date) IS NOT NULL AND net_payable_paise - COALESCE(paid_paise, 0) - COALESCE(adjusted_paise, 0) > 0").all(companyId).map((b) => {
    const due = b.msme && b.msme_due_date && b.msme_due_date < (b.due_date ?? '9999') ? b.msme_due_date : b.due_date ?? b.msme_due_date;
    return { id: String(b.id), label: `${b.doc_no} ${b.payee_name ?? partner(db, b.partner_id)}`, route: `/finance/payables?id=${b.id}`, projectId: b.org_project_id, siteId: b.org_site_id, owners: [b.requested_by].filter(Boolean),
      fields: { billNo: b.bill_no ?? b.doc_no, payee: b.payee_name ?? partner(db, b.partner_id), dueDate: dmy(due), daysToDue: days(due, today), daysLate: Math.max(0, days(today, due)), balance: rs(b.net_payable_paise - (b.paid_paise ?? 0) - (b.adjusted_paise ?? 0)), msme: Boolean(b.msme) } };
  }),
}, ['ap_bills']);

define({
  code: 'fin.receivable', label: 'Invoices to collect', ownerModule: 'finance', entity: 'ar_invoice',
  fields: [{ key: 'invoiceNo', label: 'Invoice', type: 'text' }, { key: 'customer', label: 'Customer', type: 'text' }, { key: 'dueDate', label: 'Due date', type: 'date' }, { key: 'daysLate', label: 'Days past the due date', type: 'number' }, { key: 'balance', label: 'To collect (₹)', type: 'number' }, { key: 'promisedDate', label: 'Promised date', type: 'date' }],
  read: (db, { companyId, today }) => db.prepare("SELECT * FROM ar_invoices WHERE company_id = ? AND deleted_at IS NULL AND status = 'APPROVED' AND due_date IS NOT NULL AND amount_paise - COALESCE(received_paise, 0) - COALESCE(credited_paise, 0) - COALESCE(written_off_paise, 0) > 0").all(companyId).map((v) => ({
    id: String(v.id), label: `${v.invoice_no ?? v.doc_no} ${partner(db, v.partner_id)}`, route: `/finance/receivables?id=${v.id}`, projectId: v.org_project_id, siteId: null, owners: [v.requested_by].filter(Boolean),
    fields: { invoiceNo: v.invoice_no ?? v.doc_no, customer: partner(db, v.partner_id), dueDate: dmy(v.due_date), daysLate: Math.max(0, days(today, v.due_date)), balance: rs(v.amount_paise - (v.received_paise ?? 0) - (v.credited_paise ?? 0) - (v.written_off_paise ?? 0)), promisedDate: dmy(v.promised_date) },
  })),
}, ['ar_invoices']);

define({
  code: 'contracts.notice', label: 'Claims whose notice is not yet given', ownerModule: 'contracts', entity: 'claim',
  fields: [{ key: 'claimNo', label: 'Claim', type: 'text' }, { key: 'title', label: 'Title', type: 'text' }, { key: 'eventDate', label: 'Event date', type: 'date' }, { key: 'timeBarDate', label: 'Notice due by', type: 'date' }, { key: 'daysToDeadline', label: 'Days to the time bar', type: 'number' }, { key: 'clauses', label: 'Clauses', type: 'text' }],
  read: (db, { companyId, today }) => db.prepare("SELECT * FROM ctr_claims WHERE company_id = ? AND deleted_at IS NULL AND notice_date IS NULL AND time_bar_date IS NOT NULL AND status NOT IN ('CANCELLED', 'REJECTED') AND COALESCE(claim_state, '') NOT IN ('WITHDRAWN', 'CLOSED')").all(companyId).map((c) => ({
    id: String(c.id), label: `${c.claim_no ?? c.doc_no} ${c.title}`, route: `/contracts/claims?id=${c.id}`, projectId: c.org_project_id, siteId: c.org_site_id, owners: [c.requested_by].filter(Boolean),
    fields: { claimNo: c.claim_no ?? c.doc_no, title: c.title, eventDate: dmy(c.event_date), timeBarDate: dmy(c.time_bar_date), daysToDeadline: days(c.time_bar_date, today), clauses: c.clause_refs ?? '' },
  })),
}, ['ctr_claims']);

define({
  code: 'fin.budget', label: 'Project cost against the approved budget', ownerModule: 'finance', entity: 'project_budget',
  fields: [{ key: 'project', label: 'Project', type: 'text' }, { key: 'budget', label: 'Budget (₹)', type: 'number' }, { key: 'actual', label: 'Actual cost (₹)', type: 'number' }, { key: 'variance', label: 'Over the budget (₹)', type: 'number' }, { key: 'variancePct', label: 'Over the budget (%)', type: 'number' }, { key: 'budgetNo', label: 'Budget', type: 'text' }],
  read: (db, { companyId }) => db.prepare(`SELECT b.*, p.code AS pcode, p.name AS pname,
      (SELECT COALESCE(SUM(l.amount), 0) FROM bud_lines l WHERE l.budget_id = b.id AND l.deleted_at IS NULL) AS planned,
      (SELECT COALESCE(SUM(a.amount), 0) FROM bud_actuals a WHERE a.company_id = b.company_id AND a.org_project_id = b.org_project_id AND a.deleted_at IS NULL AND a.status = 'POSTED') AS spent
    FROM bud_budgets b JOIN org_projects p ON p.id = b.org_project_id
    WHERE b.company_id = ? AND b.deleted_at IS NULL AND b.status = 'APPROVED'
      AND b.id = (SELECT b2.id FROM bud_budgets b2 WHERE b2.company_id = b.company_id AND b2.org_project_id = b.org_project_id AND b2.deleted_at IS NULL AND b2.status = 'APPROVED' ORDER BY b2.version_no DESC, b2.id DESC LIMIT 1)`).all(companyId)
    .filter((b) => b.planned > 0).map((b) => ({
      id: String(b.org_project_id), label: `${b.pcode} ${b.pname}`, route: `/budget?project=${b.org_project_id}`, projectId: b.org_project_id, siteId: null, owners: [b.requested_by].filter(Boolean),
      fields: { project: `${b.pcode} ${b.pname}`, budget: rs(b.planned), actual: rs(b.spent), variance: rs(b.spent - b.planned), variancePct: Math.round(((b.spent - b.planned) / b.planned) * 1000) / 10, budgetNo: b.doc_no },
    })),
}, ['bud_budgets', 'bud_lines', 'bud_actuals']);

define({
  code: 'quality.ncr', label: 'NCRs with actions past their due date', ownerModule: 'quality', entity: 'ncr',
  fields: [{ key: 'ncrNo', label: 'NCR', type: 'text' }, { key: 'severity', label: 'Severity', type: 'enum' }, { key: 'status', label: 'Status', type: 'enum' }, { key: 'lateActions', label: 'Actions past due', type: 'number' }, { key: 'oldestDue', label: 'Oldest due date', type: 'date' }, { key: 'daysLate', label: 'Days late', type: 'number' }, { key: 'ageDays', label: 'Days open', type: 'number' }],
  read: (db, { companyId, today }) => db.prepare(`SELECT n.*, (SELECT MIN(c.due_date) FROM qa_capa_actions c WHERE c.ncr_id = n.id AND c.deleted_at IS NULL AND c.completed_on IS NULL AND c.due_date IS NOT NULL AND c.due_date < ?) AS oldest,
      (SELECT COUNT(*) FROM qa_capa_actions c WHERE c.ncr_id = n.id AND c.deleted_at IS NULL AND c.completed_on IS NULL AND c.due_date IS NOT NULL AND c.due_date < ?) AS late_n
    FROM qa_ncrs n WHERE n.company_id = ? AND n.deleted_at IS NULL AND n.status NOT IN ('CLOSED', 'CANCELLED', 'DRAFT')`).all(today, today, companyId).map((n) => ({
    id: String(n.id), label: `${n.doc_no} ${String(n.description ?? '').slice(0, 60)}`, route: `/quality/ncrs?id=${n.id}`, projectId: n.org_project_id, siteId: n.org_site_id, owners: [n.requested_by].filter(Boolean),
    fields: { ncrNo: n.doc_no, severity: n.severity, status: n.status, lateActions: n.late_n, oldestDue: dmy(n.oldest), daysLate: n.oldest ? days(today, n.oldest) : 0, ageDays: Math.max(0, days(today, n.created_at)) },
  })),
}, ['qa_ncrs', 'qa_capa_actions']);

define({
  code: 'hr.attendance', label: 'Attendance of yesterday and today', ownerModule: 'hr', entity: 'attendance_day',
  fields: [{ key: 'date', label: 'Date', type: 'date' }, { key: 'personType', label: 'Employee or worker', type: 'enum' }, { key: 'person', label: 'Person', type: 'text' }, { key: 'status', label: 'Status', type: 'enum' }, { key: 'anomaly', label: 'Needs a look', type: 'boolean' }, { key: 'reason', label: 'Why', type: 'text' }, { key: 'lateMinutes', label: 'Minutes late', type: 'number' }],
  read: (db, { companyId, today }) => {
    const y = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    return db.prepare('SELECT * FROM att_daily WHERE company_id = ? AND work_date BETWEEN ? AND ?').all(companyId, y, today).map((a) => {
      const flags = (() => { try { return JSON.parse(a.flags_json ?? '[]'); } catch { return []; } })();
      const why = [a.status === 'ABSENT' ? 'absent' : '', a.in_time && !a.out_time && a.work_date < today ? 'no punch out' : '', a.late ? `late ${a.late_minutes ?? ''} min`.trim() : '', ...(Array.isArray(flags) ? flags.map((f) => String(f?.code ?? f).toLowerCase().replace(/_/g, ' ')) : [])].filter(Boolean);
      const who = a.person_type === 'EMPLOYEE' ? db.prepare('SELECT emp_code, full_name FROM hr_employees WHERE id = ?').get(a.person_id) : db.prepare('SELECT worker_code AS emp_code, name AS full_name FROM lab_workers WHERE id = ?').get(a.person_id);
      return { id: String(a.id), label: `${who?.emp_code ?? a.person_id} ${who?.full_name ?? ''} ${dmy(a.work_date)}`.trim(), route: `/attendance/register?date=${a.work_date}`, projectId: projectOfSite(db, a.daily_site_id), siteId: a.daily_site_id, owners: [],
        fields: { date: dmy(a.work_date), personType: a.person_type, person: `${who?.emp_code ?? ''} ${who?.full_name ?? ''}`.trim(), status: a.status, anomaly: why.length > 0, reason: why.join(', '), lateMinutes: a.late_minutes ?? 0 } };
    });
  },
}, ['att_daily', 'hr_employees', 'lab_workers', 'org_sites']);

define({
  code: 'site.dpr', label: "Today's daily progress report of each live site", ownerModule: 'site', entity: 'site_day',
  fields: [{ key: 'site', label: 'Site', type: 'text' }, { key: 'project', label: 'Project', type: 'text' }, { key: 'date', label: 'Date', type: 'date' }, { key: 'submitted', label: 'Sent', type: 'boolean' }, { key: 'status', label: 'Report status', type: 'enum' }],
  read: (db, { companyId, today }) => db.prepare(`SELECT s.id, s.code, s.name, s.org_project_id, s.in_charge_user_id, p.code AS pcode,
      (SELECT d.status FROM site_dprs d WHERE d.company_id = s.company_id AND d.dpr_site_id = s.id AND d.dpr_date = ? AND d.deleted_at IS NULL ORDER BY d.id DESC LIMIT 1) AS dstatus,
      (SELECT d.submitted_at FROM site_dprs d WHERE d.company_id = s.company_id AND d.dpr_site_id = s.id AND d.dpr_date = ? AND d.deleted_at IS NULL ORDER BY d.id DESC LIMIT 1) AS sent
    FROM org_sites s JOIN org_projects p ON p.id = s.org_project_id WHERE s.company_id = ? AND s.status = 'ACTIVE' AND p.status = 'ACTIVE' AND s.deleted_at IS NULL`).all(today, today, companyId).map((s) => {
    const inCharge = s.in_charge_user_id ? db.prepare('SELECT username FROM iam_users WHERE id = ?').get(s.in_charge_user_id)?.username : null;
    return { id: `${s.id}-${today}`, label: `${s.code} ${s.name} ${dmy(today)}`, route: `/site/dprs?site=${s.id}&date=${today}`, projectId: s.org_project_id, siteId: s.id, owners: [inCharge].filter(Boolean),
      fields: { site: `${s.code} ${s.name}`, project: s.pcode, date: dmy(today), submitted: Boolean(s.sent) || ['SUBMITTED', 'APPROVED', 'RETURNED'].includes(s.dstatus ?? ''), status: s.dstatus ?? 'NONE' } };
  }),
}, ['org_sites', 'org_projects', 'site_dprs', 'iam_users']);

define({
  code: 'core.job_health', label: 'Background work that needs a person (dead letters and stuck jobs)', ownerModule: 'core', entity: 'job',
  fields: [{ key: 'kind', label: 'What', type: 'enum' }, { key: 'type', label: 'Job type or event', type: 'text' }, { key: 'consumer', label: 'Event consumer', type: 'text' }, { key: 'attempts', label: 'Attempts', type: 'number' }, { key: 'error', label: 'Last error', type: 'text' }, { key: 'ageMinutes', label: 'Minutes since', type: 'number' }],
  read: (db, { companyId, now }) => {
    const nowMs = now.getTime(); const week = new Date(nowMs - 7 * 86_400_000).toISOString(); const stale = new Date(nowMs - 10 * 60_000).toISOString(); const mins = (t) => (t ? Math.max(0, Math.floor((nowMs - Date.parse(t)) / 60_000)) : 0);
    const jobs = db.prepare("SELECT * FROM core_jobs WHERE (company_id = ? OR company_id IS NULL) AND ((status = 'FAILED' AND finished_at >= ?) OR (status = 'RUNNING' AND COALESCE(heartbeat_at, started_at) < ?))").all(companyId, week, stale).map((j) => ({
      id: `job-${j.job_id}`, label: `${j.status === 'FAILED' ? 'Dead job' : 'Stuck job'} ${j.type}`, route: `/admin/operations/jobs?id=${j.id}`, projectId: null, siteId: null, owners: [],
      fields: { kind: j.status === 'FAILED' ? 'JOB_DEAD' : 'JOB_STUCK', type: j.type, consumer: '', attempts: j.attempts, error: String(j.error ?? '').slice(0, 200), ageMinutes: mins(j.status === 'FAILED' ? j.finished_at : j.heartbeat_at ?? j.started_at) },
    }));
    const events = db.prepare("SELECT * FROM core_inbox WHERE (company_id = ? OR company_id IS NULL) AND status = 'DEAD'").all(companyId).map((e) => ({
      id: `event-${e.id}`, label: `Dead event ${e.event_type} for ${e.consumer}`, route: '/admin/operations/dead-letters', projectId: null, siteId: null, owners: [],
      fields: { kind: 'EVENT_DEAD', type: e.event_type, consumer: e.consumer, attempts: e.attempts, error: String(e.last_error ?? '').slice(0, 200), ageMinutes: mins(e.updated_at) },
    }));
    return [...jobs, ...events];
  },
}, ['core_jobs', 'core_inbox']);
