// PACK-62 (parts 27.01-27.03, ADR-816): governed datasets. A dataset is declared here, in code, with its source register, the permission
// whose project and site scope limits its rows (row-level scope, the same engine as the source module's own lists), its dimensions and its
// additive measures (paise or counts, never floats). A dataset version is used by the report builder only once it is certified through the
// metric catalogue's maker-checker chain; certified versions are captured monthly into snapshots that keep the project and site of each
// row, so a reading of history is scoped exactly like a live one. Saved reports run as the person who opens them; scheduled reports run as
// each recipient and leave through the outbound gateway of PACK-60 (commOf(db).send), which applies channel, consent and template rules.
import { z } from 'zod';
import { createApprovalEngine } from '../../platform/approvals/index.js';
import { writeAudit } from '../../platform/audit/index.js';
import { assertPermission, hasPermission, hasPermissionAnywhere } from '../../platform/auth/index.js';
import { authzOf } from '../../platform/authz/index.js';
import { commOf } from '../../platform/comm/index.js';
import { transaction } from '../../platform/db/index.js';
import { updateVersioned } from '../../platform/db/repository.js';
import { eventTypes, publishEvent } from '../../platform/events/index.js';
import { badRequest, conflict, forbidden, notFound } from '../../platform/http/errors.js';
import { nextRun } from '../../../shared/cron.js';
import { todayIST } from '../../../shared/dates.js';
import { createFlagService } from '../core/feature-flags/service.js';

export const PACK62_FLAG = 'ff.bi.pack62';
const CERT_TYPE = 'bi_dataset_certification';
const SNAPSHOT_JOB = 'bi.dataset_snapshot';
const SCHEDULE_JOB = 'bi.governed_schedules';
const CRON = { DAILY: '0 7 * * *', WEEKLY: '0 7 * * 1', MONTHLY: '0 7 1 * *' };
const PAGE_MAX = 200;
const MAIL_ROWS = 25;

const month = () => todayIST().slice(0, 7);
const sum = (sql) => `COALESCE(SUM(${sql}), 0)`;

/**
 * The governed datasets. `dimensions` and `measures` hold SQL fragments written here, never taken from a request; a request names keys.
 * Every measure is additive (a count or a sum of integers), so a snapshot row can be summed again by any subset of the dimensions.
 */
export const DATASETS = Object.freeze({
  'client-billing': {
    version: 1, label: 'Client billing', owner: '22.03', flag: 'ff.bill.p2203', permission: 'bill.client_bill.view',
    from: 'bill_client_bills x JOIN org_projects p ON p.id = x.org_project_id',
    where: "x.deleted_at IS NULL AND x.status <> 'CANCELLED'", project: 'x.org_project_id', site: 'x.org_site_id',
    dimensions: {
      project: { sql: 'p.code', label: 'Project' }, month: { sql: 'substr(x.period_to, 1, 7)', label: 'Bill month' },
      status: { sql: 'x.status', label: 'Status' }, clientState: { sql: 'x.client_state', label: 'Client state' }, billType: { sql: 'x.bill_type', label: 'Bill type' },
    },
    measures: {
      bills: { sql: 'COUNT(*)', label: 'Bills', unit: 'count' }, gross: { sql: sum('x.gross_paise'), label: 'Gross', unit: 'paise' },
      gst: { sql: sum('x.gst_paise'), label: 'GST', unit: 'paise' }, deductions: { sql: sum('x.deductions_paise'), label: 'Deductions', unit: 'paise' },
      net: { sql: sum('x.net_paise'), label: 'Net', unit: 'paise' },
    },
  },
  'subcontract-billing': {
    version: 1, label: 'Subcontract billing', owner: '22.05', flag: 'ff.bill.p2205', permission: 'bill.sub_bill.view',
    from: 'bill_sub_bills x JOIN org_projects p ON p.id = x.org_project_id JOIN mdm_partners sp ON sp.id = x.subcontractor_id',
    where: "x.deleted_at IS NULL AND x.status <> 'CANCELLED'", project: 'x.org_project_id', site: 'x.org_site_id',
    dimensions: {
      project: { sql: 'p.code', label: 'Project' }, subcontractor: { sql: 'sp.legal_name', label: 'Subcontractor' },
      month: { sql: 'substr(x.period_to, 1, 7)', label: 'Bill month' }, status: { sql: 'x.status', label: 'Status' },
      payableState: { sql: "COALESCE(x.payable_state, 'NONE')", label: 'Payable' },
    },
    measures: {
      bills: { sql: 'COUNT(*)', label: 'Bills', unit: 'count' }, gross: { sql: sum('x.gross_paise'), label: 'Gross', unit: 'paise' },
      deductions: { sql: sum('x.deductions_paise'), label: 'Deductions', unit: 'paise' }, tds: { sql: sum('x.tds_paise'), label: 'TDS', unit: 'paise' },
      net: { sql: sum('x.net_paise'), label: 'Net', unit: 'paise' },
    },
  },
  snags: {
    version: 1, label: 'Snags', owner: '18.06', flag: 'ff.qa.p1806', permission: 'qa.snag.view',
    from: 'qa_snags x JOIN org_projects p ON p.id = x.org_project_id',
    where: "x.deleted_at IS NULL AND x.status <> 'CANCELLED'", project: 'x.org_project_id', site: 'x.org_site_id',
    dimensions: {
      project: { sql: 'p.code', label: 'Project' }, category: { sql: 'x.category', label: 'Category' }, punchClass: { sql: 'x.punch_class', label: 'Punch class' },
      priority: { sql: 'x.priority', label: 'Priority' }, status: { sql: 'x.status', label: 'Status' }, responsible: { sql: "COALESCE(x.responsible_type, 'NONE')", label: 'Responsible' },
    },
    measures: {
      snags: { sql: 'COUNT(*)', label: 'Snags', unit: 'count' },
      overdue: { sql: sum("CASE WHEN x.status = 'OPEN' AND x.due_date IS NOT NULL AND x.due_date < :_today THEN 1 ELSE 0 END"), label: 'Overdue', unit: 'count' },
      reopened: { sql: sum('x.reopen_count'), label: 'Reopenings', unit: 'count' },
    },
  },
});
const CODES = Object.keys(DATASETS);

eventTypes.define({ type: 'bi.dataset.certification_changed', version: 1, owner: 'bi', description: 'PACK-62: a governed dataset version was certified or revoked.',
  schema: /** @type {any} */ ({ type: 'object', required: ['dataset', 'datasetVersion', 'status'], properties: { dataset: { type: 'string' }, datasetVersion: { type: 'integer' }, status: { type: 'string' } } }) });
eventTypes.define({ type: 'bi.dataset.snapshot_captured', version: 1, owner: 'bi', description: 'PACK-62: a monthly snapshot of a certified dataset was captured.',
  schema: /** @type {any} */ ({ type: 'object', required: ['dataset', 'period', 'rows'], properties: { dataset: { type: 'string' }, period: { type: 'string' }, rows: { type: 'integer' } } }) });
eventTypes.define({ type: 'bi.report.delivered', version: 1, owner: 'bi', description: 'PACK-62: a scheduled governed report run was handed to the outbound gateway.',
  schema: /** @type {any} */ ({ type: 'object', required: ['scheduleId', 'queued', 'blocked'], properties: { scheduleId: { type: 'integer' }, queued: { type: 'integer' }, blocked: { type: 'integer' } } }) });

const datasetCode = z.enum(/** @type {[string, ...string[]]} */ (CODES));
const key = z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/);
const filterValue = z.union([z.string().max(120), z.array(z.string().max(120)).min(1).max(50)]);
export const definitionSchema = z.object({
  dimensions: z.array(key).max(4).default([]),
  measures: z.array(key).min(1).max(6),
  filters: z.record(key, filterValue).default({}),
  sort: z.object({ key, dir: z.enum(['asc', 'desc']).default('desc') }).strict().optional(),
}).strict();
export const querySchema = definitionSchema.extend({
  dataset: datasetCode,
  asOf: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  page: z.number().int().min(1).max(10000).default(1),
  pageSize: z.number().int().min(1).max(PAGE_MAX).default(50),
}).strict();
const roleCode = z.string().regex(/^[A-Z][A-Z0-9-]{1,19}$/);
export const reportCreate = z.object({ name: z.string().trim().min(1).max(80), dataset: datasetCode, definition: definitionSchema, roles: z.array(roleCode).max(20).default([]) }).strict();
export const reportUpdate = reportCreate.omit({ dataset: true }).extend({ version: z.number().int().positive() }).strict();
export const versionOnly = z.object({ version: z.number().int().positive() }).strict();
export const certificationInput = z.object({ certify: z.boolean(), reason: z.string().trim().min(5).max(500) }).strict();
export const decisionInput = z.object({ action: z.enum(['approve', 'reject', 'return']), comment: z.string().trim().max(500).optional(), version: z.number().int().positive().optional() }).strict();
export const scheduleCreate = z.object({
  reportId: z.number().int().positive(), frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']), channel: z.enum(['EMAIL', 'WHATSAPP']),
  target: z.enum(['SELF', 'ROLE']).default('SELF'), role: roleCode.optional(),
}).strict().refine((b) => (b.target === 'ROLE') === Boolean(b.role), { message: 'Name a role for a role schedule, and only then', path: ['role'] });
export const scheduleUpdate = z.object({ frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']).optional(), status: z.enum(['ACTIVE', 'PAUSED']).optional(), version: z.number().int().positive() }).strict();

/** The latest certification decision of a dataset version (null when never decided). */
export const certificationOf = (db, companyId, code, version) => db.prepare(`SELECT status, cert_no, request_id, created_at FROM bi_dataset_certs
  WHERE company_id = ? AND dataset_code = ? AND dataset_version = ? AND deleted_at IS NULL ORDER BY cert_no DESC LIMIT 1`).get(companyId, code, version) ?? null;

export const datasetApprovalHandlers = () => ({
  [CERT_TYPE]: {
    authorize(_db, actor) { assertPermission(actor, 'bi.metric.certify'); },
    apply(db, request, actor) {
      const { dataset, datasetVersion, baseCertNo, certify } = request.payload;
      const def = DATASETS[dataset];
      const prior = certificationOf(db, request.companyId, dataset, datasetVersion);
      if (!def || def.version !== datasetVersion || (prior?.cert_no ?? 0) !== baseCertNo) throw conflict('The dataset definition or its certification changed. Submit a new request.');
      const status = certify ? 'CERTIFIED' : 'REVOKED';
      const certNo = baseCertNo + 1;
      db.prepare(`INSERT INTO bi_dataset_certs (company_id, dataset_code, dataset_version, status, request_id, cert_no, created_by, source_type, source_id, remarks)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'change_request', ?, ?)`).run(request.companyId, dataset, datasetVersion, status, request.id, certNo, actor.user, String(request.id), request.reason);
      writeAudit(db, { companyId: request.companyId, entity: 'bi_dataset', entityId: dataset, action: 'certification', oldValues: prior,
        newValues: { status, datasetVersion, certNo, requestId: request.id }, actor: actor.user });
      publishEvent(db, { type: 'bi.dataset.certification_changed', entity: 'bi_dataset', entityId: dataset, actorId: actor.user, companyId: request.companyId,
        data: { dataset, datasetVersion, status } });
    },
  },
});

const instances = new WeakMap();
/** The governed datasets service of a database, once the reporting module is mounted (tests and other modules). */
export const governedOf = (db) => instances.get(db) ?? null;

export function createGoverned({ db, environment, jobs, scheduler }) {
  const flags = createFlagService({ db, environment });
  const authz = authzOf(db);
  const approvals = createApprovalEngine({ db, handlers: datasetApprovalHandlers() });

  const requireFlag = (actor) => { if (!flags.isOn(actor, PACK62_FLAG)) throw notFound('Governed datasets are unavailable.'); };
  /** A dataset the actor may use: the pack flag and the source module's flag on, and the source permission held somewhere. */
  // `rows: false` is for the certifier, who approves the definition and does not read rows: bi.metric.certify is enough there
  function datasetFor(actor, code, { rows = true } = {}) {
    requireFlag(actor);
    const def = DATASETS[code];
    if (!def || !flags.isOn(actor, def.flag)) throw notFound('That dataset is unavailable.');
    if (rows ? !hasPermissionAnywhere(actor, def.permission) : !hasPermission(actor, 'bi.metric.certify') && !hasPermissionAnywhere(actor, def.permission)) {
      throw forbidden(`The ${def.label} dataset needs the permission ${def.permission}.`);
    }
    return def;
  }
  const certified = (actor, code, def) => certificationOf(db, actor.companyId, code, def.version)?.status === 'CERTIFIED';
  const describe = (actor, code, def) => {
    const cert = certificationOf(db, actor.companyId, code, def.version);
    const last = db.prepare('SELECT period, captured_at, row_count FROM bi_dataset_refreshes WHERE company_id = ? AND dataset_code = ? AND dataset_version = ? AND deleted_at IS NULL ORDER BY period DESC LIMIT 1')
      .get(actor.companyId, code, def.version);
    return {
      code, label: def.label, version: def.version, ownerPart: def.owner, sourcePermission: def.permission,
      dimensions: Object.entries(def.dimensions).map(([k, d]) => ({ key: k, label: d.label })),
      measures: Object.entries(def.measures).map(([k, m]) => ({ key: k, label: m.label, unit: m.unit })),
      certification: cert ? { status: cert.status, certNo: cert.cert_no, at: cert.created_at } : null, certified: cert?.status === 'CERTIFIED',
      canCertify: hasPermission(actor, 'bi.metric.certify'), canCapture: hasPermission(actor, 'bi.snapshot.run'),
      snapshot: last ? { period: last.period, capturedAt: last.captured_at, rows: last.row_count, fresh: last.period === month() } : null,
    };
  };
  const check = (def, q) => {
    const bad = [];
    for (const d of q.dimensions) if (!def.dimensions[d]) bad.push({ field: 'dimensions', message: `${d} is not a dimension of this dataset` });
    for (const m of q.measures) if (!def.measures[m]) bad.push({ field: 'measures', message: `${m} is not a measure of this dataset` });
    for (const f of Object.keys(q.filters)) if (!def.dimensions[f]) bad.push({ field: `filters.${f}`, message: `${f} is not a dimension of this dataset` });
    if (new Set(q.dimensions).size !== q.dimensions.length || new Set(q.measures).size !== q.measures.length) bad.push({ field: 'dimensions', message: 'Name each field once' });
    if (q.sort && !q.dimensions.includes(q.sort.key) && !q.measures.includes(q.sort.key)) bad.push({ field: 'sort.key', message: 'Sort by a selected field' });
    if (bad.length) throw badRequest('The report definition does not match the dataset.', bad);
  };

  /** The live rows: the source register, its company, the actor's scope of the source permission, bound filter values. */
  function runLive(actor, def, q) {
    const scope = authz.scopeFilter(actor, def.permission, { project: def.project, site: def.site });
    const params = { _company: actor.companyId, _today: todayIST() };
    const where = [def.where, 'x.company_id = :_company', `(${scope.sql})`];
    Object.entries(q.filters).forEach(([k, v], i) => {
      const values = Array.isArray(v) ? v : [v];
      where.push(`${def.dimensions[k].sql} IN (${values.map((_, j) => `:_f${i}_${j}`).join(', ')})`);
      values.forEach((value, j) => { params[`_f${i}_${j}`] = value; });
    });
    const dims = q.dimensions.map((d) => `${def.dimensions[d].sql} AS "${d}"`);
    const meas = q.measures.map((m) => `${def.measures[m].sql} AS "${m}"`);
    const group = q.dimensions.length ? `GROUP BY ${q.dimensions.map((_, i) => i + 1).join(', ')}` : '';
    const usesToday = q.measures.some((m) => def.measures[m].sql.includes(':_today'));
    if (!usesToday) delete params._today;
    const base = `SELECT ${[...dims, ...meas].join(', ')} FROM ${def.from} WHERE ${where.join(' AND ')} ${group}`;
    const order = q.sort ? `ORDER BY "${q.sort.key}" ${q.sort.dir === 'asc' ? 'ASC' : 'DESC'}` : q.dimensions.length ? `ORDER BY ${q.dimensions.map((_, i) => i + 1).join(', ')}` : '';
    const total = q.dimensions.length ? db.prepare(`SELECT COUNT(*) AS n FROM (${base})`).get(params).n : 1;
    const rows = db.prepare(`${base} ${order} LIMIT :_limit OFFSET :_offset`).all({ ...params, _limit: q.pageSize, _offset: (q.page - 1) * q.pageSize });
    return { rows: rows.map((r) => ({ ...r })), total };
  }

  /** History: the snapshot rows of the month, kept to the actor's scope by their project and site, summed again by the asked dimensions. */
  function runSnapshot(actor, code, def, q) {
    const refresh = db.prepare('SELECT id, captured_at FROM bi_dataset_refreshes WHERE company_id = ? AND dataset_code = ? AND dataset_version = ? AND period = ? AND deleted_at IS NULL')
      .get(actor.companyId, code, def.version, q.asOf);
    if (!refresh) throw notFound(`No snapshot of ${def.label} was captured for ${q.asOf}.`);
    const scope = authz.scopeFilter(actor, def.permission, { project: 's.project_id', site: 's.site_id' });
    const groups = new Map();
    for (const s of db.prepare(`SELECT s.dims_json, s.measures_json FROM bi_dataset_snapshots s WHERE s.refresh_id = ? AND s.company_id = ? AND (${scope.sql})`).all(refresh.id, actor.companyId)) {
      const dims = JSON.parse(s.dims_json); const measures = JSON.parse(s.measures_json);
      if (!Object.entries(q.filters).every(([k, v]) => (Array.isArray(v) ? v : [v]).includes(String(dims[k])))) continue;
      const gk = JSON.stringify(q.dimensions.map((d) => dims[d]));
      const row = groups.get(gk) ?? Object.fromEntries([...q.dimensions.map((d) => [d, dims[d]]), ...q.measures.map((m) => [m, 0])]);
      for (const m of q.measures) row[m] += Number(measures[m] ?? 0);
      groups.set(gk, row);
    }
    let rows = [...groups.values()];
    if (!q.dimensions.length && !rows.length) rows = [Object.fromEntries(q.measures.map((m) => [m, 0]))];
    const sortKey = q.sort?.key; const dir = q.sort?.dir === 'asc' ? 1 : -1;
    rows.sort((a, b) => (sortKey ? (a[sortKey] > b[sortKey] ? dir : a[sortKey] < b[sortKey] ? -dir : 0) : JSON.stringify(q.dimensions.map((d) => a[d])).localeCompare(JSON.stringify(q.dimensions.map((d) => b[d])))));
    return { rows: rows.slice((q.page - 1) * q.pageSize, q.page * q.pageSize), total: rows.length, capturedAt: refresh.captured_at };
  }

  /** The builder's query: only on a certified dataset version (409 otherwise). */
  function query(actor, input) {
    const q = input;
    const def = datasetFor(actor, q.dataset);
    check(def, q);
    if (!certified(actor, q.dataset, def)) throw conflict(`The ${def.label} dataset (version ${def.version}) is not certified, so it cannot be used in reports yet.`);
    const result = q.asOf ? runSnapshot(actor, q.dataset, def, q) : runLive(actor, def, q);
    return {
      dataset: q.dataset, datasetVersion: def.version, asOf: q.asOf ?? null, capturedAt: result.capturedAt ?? null,
      columns: [...q.dimensions.map((d) => ({ key: d, label: def.dimensions[d].label, kind: 'dimension' })), ...q.measures.map((m) => ({ key: m, label: def.measures[m].label, kind: 'measure', unit: def.measures[m].unit }))],
      rows: result.rows, page: q.page, pageSize: q.pageSize, total: result.total,
    };
  }

  // ---- certification (maker-checker: the requester cannot approve; the chain is the metric catalogue's) ----
  const certification = {
    requests(actor, code) {
      datasetFor(actor, code, { rows: false }); assertPermission(actor, 'bi.metric.certify');
      return approvals.list(actor, { type: CERT_TYPE, targetType: `bi_dataset_${code}`, status: undefined, limit: 25, offset: 0 }).rows;
    },
    submit(actor, code, { certify, reason }) {
      const def = datasetFor(actor, code, { rows: false }); assertPermission(actor, 'bi.metric.certify');
      return transaction(db, () => {
        const current = certificationOf(db, actor.companyId, code, def.version);
        if ((current?.status === 'CERTIFIED') === certify) throw conflict('That certification status is already in effect.');
        if (db.prepare("SELECT 1 FROM core_change_requests WHERE company_id = ? AND type = ? AND target_type = ? AND status = 'SUBMITTED' AND is_active = 1").get(actor.companyId, CERT_TYPE, `bi_dataset_${code}`)) {
          throw conflict('A certification request for this dataset is already awaiting review.');
        }
        return approvals.submit(actor, { type: CERT_TYPE, title: `${certify ? 'Certify' : 'Revoke'} dataset ${def.label} v${def.version}`, targetType: `bi_dataset_${code}`, targetId: 0, reason,
          chain: ['PCMGR|CFO'], payload: { dataset: code, datasetVersion: def.version, baseCertNo: current?.cert_no ?? 0, certify } });
      });
    },
    decide(actor, id, input) {
      requireFlag(actor); assertPermission(actor, 'bi.metric.certify');
      const r = approvals.get(actor, id);
      if (r.type !== CERT_TYPE) throw notFound('That dataset certification request does not exist.');
      return approvals.act(actor, id, input);
    },
  };

  // ---- snapshots ----
  function capture(companyId, code) {
    const def = DATASETS[code];
    const system = { companyId, user: 'scheduler' };
    if (!flags.isOn(system, PACK62_FLAG) || !flags.isOn(system, def.flag)) return null;
    if (certificationOf(db, companyId, code, def.version)?.status !== 'CERTIFIED') return null;
    return transaction(db, () => {
      const period = month();
      const ins = db.prepare(`INSERT INTO bi_dataset_refreshes (company_id, dataset_code, dataset_version, period, captured_at, created_by, source_type, source_id)
        VALUES (?, ?, ?, ?, ?, 'scheduler', 'bi_dataset', ?) ON CONFLICT (company_id, dataset_code, dataset_version, period) DO NOTHING`).run(companyId, code, def.version, period, new Date().toISOString(), code);
      if (!ins.changes) return { captured: false, period };
      const refreshId = Number(ins.lastInsertRowid);
      const dimKeys = Object.keys(def.dimensions); const measKeys = Object.keys(def.measures);
      const sql = `SELECT ${def.project} AS _project, ${def.site} AS _site, ${dimKeys.map((d) => `${def.dimensions[d].sql} AS "${d}"`).join(', ')}, ${measKeys.map((m) => `${def.measures[m].sql} AS "${m}"`).join(', ')}
        FROM ${def.from} WHERE ${def.where} AND x.company_id = :_company GROUP BY ${Array.from({ length: dimKeys.length + 2 }, (_, i) => i + 1).join(', ')}`;
      const params = { _company: companyId, ...(measKeys.some((m) => def.measures[m].sql.includes(':_today')) ? { _today: todayIST() } : {}) };
      const add = db.prepare(`INSERT INTO bi_dataset_snapshots (company_id, refresh_id, project_id, site_id, dims_json, measures_json, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, 'scheduler', 'bi_dataset')`);
      let rows = 0;
      for (const r of db.prepare(sql).all(params)) {
        add.run(companyId, refreshId, r._project ?? null, r._site ?? null, JSON.stringify(Object.fromEntries(dimKeys.map((d) => [d, r[d]]))), JSON.stringify(Object.fromEntries(measKeys.map((m) => [m, r[m]]))));
        rows += 1;
      }
      db.prepare('UPDATE bi_dataset_refreshes SET row_count = ? WHERE id = ?').run(rows, refreshId);
      writeAudit(db, { companyId, entity: 'bi_dataset_refreshes', entityId: refreshId, action: 'capture', newValues: { dataset: code, period, rows, datasetVersion: def.version }, actor: 'scheduler' });
      publishEvent(db, { type: 'bi.dataset.snapshot_captured', entity: 'bi_dataset', entityId: code, actorId: 'scheduler', companyId, data: { dataset: code, period, rows } });
      return { captured: true, period, refreshId, rows };
    });
  }
  jobs.register(SNAPSHOT_JOB, ({ params }) => {
    const companies = params?.companyId ? [{ id: params.companyId }] : db.prepare('SELECT id FROM org_companies WHERE is_active = 1 ORDER BY id').all();
    let captured = 0;
    for (const { id } of companies) for (const code of params?.dataset ? [params.dataset] : CODES) if (capture(id, code)?.captured) captured += 1;
    return { captured };
  }, { description: 'PACK-62: captures the monthly snapshots of the certified governed datasets.' });
  scheduler.define({ code: SNAPSHOT_JOB, cron: '15 0 1 * *', jobType: SNAPSHOT_JOB, description: 'Capture the certified governed datasets monthly at 00:15 IST.' });

  const snapshots = {
    list(actor, code) {
      const def = datasetFor(actor, code);
      return db.prepare('SELECT id, period, captured_at AS capturedAt, row_count AS rows FROM bi_dataset_refreshes WHERE company_id = ? AND dataset_code = ? AND dataset_version = ? AND deleted_at IS NULL ORDER BY period DESC LIMIT 24')
        .all(actor.companyId, code, def.version).map((r) => ({ ...r }));
    },
    captureNow(actor, code) {
      const def = datasetFor(actor, code); assertPermission(actor, 'bi.snapshot.run');
      if (!certified(actor, code, def)) throw conflict(`Only a certified dataset is captured; ${def.label} v${def.version} is not certified.`);
      return capture(actor.companyId, code);
    },
  };

  // ---- saved reports ----
  const roles = (actor) => actor.roles ?? [];
  const reportView = (actor, r) => {
    const def = DATASETS[r.dataset_code];
    return { id: r.id, name: r.name, dataset: r.dataset_code, datasetVersion: r.dataset_version, current: def?.version === r.dataset_version, definition: JSON.parse(r.definition_json),
      roles: JSON.parse(r.shared_roles_json), mine: r.owner_user === actor.user, owner: r.owner_user, version: r.version, updatedAt: r.updated_at ?? r.created_at };
  };
  /** A report the actor owns, or one shared with one of the actor's roles; anything else (another company, not shared) is 404. */
  const reportRow = (actor, id, { own = false } = {}) => {
    const r = db.prepare("SELECT * FROM bi_governed_reports WHERE id = ? AND company_id = ? AND status = 'ACTIVE' AND deleted_at IS NULL").get(id, actor.companyId);
    if (!r) throw notFound('That report does not exist.');
    const shared = JSON.parse(r.shared_roles_json).some((role) => roles(actor).includes(role));
    if (r.owner_user !== actor.user && (own || !shared)) throw notFound('That report does not exist.');
    return r;
  };
  const shareCheck = (actor, list) => { if (list.length && !hasPermission(actor, 'ui.view.share')) throw forbidden('Sharing a report with roles needs the permission ui.view.share.'); };
  const reports = {
    list(actor) {
      requireFlag(actor);
      return db.prepare("SELECT * FROM bi_governed_reports WHERE company_id = ? AND status = 'ACTIVE' AND deleted_at IS NULL ORDER BY name, id LIMIT 200").all(actor.companyId)
        .filter((r) => r.owner_user === actor.user || JSON.parse(r.shared_roles_json).some((role) => roles(actor).includes(role)))
        .filter((r) => DATASETS[r.dataset_code] && flags.isOn(actor, DATASETS[r.dataset_code].flag) && hasPermissionAnywhere(actor, DATASETS[r.dataset_code].permission))
        .map((r) => reportView(actor, r));
    },
    get(actor, id) { requireFlag(actor); return reportView(actor, reportRow(actor, id)); },
    create(actor, b) {
      const def = datasetFor(actor, b.dataset); check(def, { ...b.definition, filters: b.definition.filters ?? {} });
      if (!certified(actor, b.dataset, def)) throw conflict(`The ${def.label} dataset is not certified, so a report cannot be saved on it yet.`);
      shareCheck(actor, b.roles);
      return transaction(db, () => {
        const id = Number(db.prepare(`INSERT INTO bi_governed_reports (company_id, owner_user, name, dataset_code, dataset_version, definition_json, shared_roles_json, created_by, source_type)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'bi_builder')`).run(actor.companyId, actor.user, b.name, b.dataset, def.version, JSON.stringify(b.definition), JSON.stringify(b.roles), actor.user).lastInsertRowid);
        writeAudit(db, { companyId: actor.companyId, entity: 'bi_governed_reports', entityId: id, action: 'create', newValues: { name: b.name, dataset: b.dataset, roles: b.roles }, actor: actor.user });
        return reportView(actor, db.prepare('SELECT * FROM bi_governed_reports WHERE id = ?').get(id));
      });
    },
    update(actor, id, b) {
      requireFlag(actor);
      const r = reportRow(actor, id, { own: true });
      const def = datasetFor(actor, r.dataset_code); check(def, b.definition);
      if (!certified(actor, r.dataset_code, def)) throw conflict(`The ${def.label} dataset is not certified.`);
      shareCheck(actor, b.roles);
      return transaction(db, () => {
        if (!updateVersioned(db, 'bi_governed_reports', id, b.version, { name: b.name, dataset_version: def.version, definition_json: JSON.stringify(b.definition), shared_roles_json: JSON.stringify(b.roles) }, { actor: actor.user })) {
          throw conflict('This report was changed by someone else. Reopen it and save again.');
        }
        writeAudit(db, { companyId: actor.companyId, entity: 'bi_governed_reports', entityId: id, action: 'update', oldValues: { name: r.name, definition: JSON.parse(r.definition_json) }, newValues: { name: b.name, definition: b.definition, roles: b.roles }, actor: actor.user });
        return reportView(actor, db.prepare('SELECT * FROM bi_governed_reports WHERE id = ?').get(id));
      });
    },
    remove(actor, id, { version }) {
      requireFlag(actor);
      const r = reportRow(actor, id, { own: true });
      return transaction(db, () => {
        if (r.version !== version) throw conflict('This report was changed by someone else. Reopen it first.');
        db.prepare("UPDATE bi_governed_reports SET deleted_at = ?, deleted_by = ?, is_active = 0, version = version + 1 WHERE id = ?").run(new Date().toISOString(), actor.user, id);
        db.prepare("UPDATE bi_report_schedules SET status = 'PAUSED', version = version + 1, updated_by = ?, updated_at = ? WHERE report_id = ? AND status = 'ACTIVE'").run(actor.user, new Date().toISOString(), id);
        writeAudit(db, { companyId: actor.companyId, entity: 'bi_governed_reports', entityId: id, action: 'delete', oldValues: { name: r.name }, actor: actor.user });
        return { id, deleted: true };
      });
    },
    /** Run a saved report as the person who runs it: their scope, the current certified version (409 when the dataset version moved on). */
    run(actor, id, /** @type {{ page?: number, pageSize?: number, asOf?: string }} */ { page = 1, pageSize = 50, asOf } = {}) {
      requireFlag(actor);
      const r = reportRow(actor, id);
      const def = DATASETS[r.dataset_code];
      if (!def || def.version !== r.dataset_version) throw conflict('The dataset of this report has a new version. The owner needs to open and save the report again.');
      return { report: reportView(actor, r), ...query(actor, { ...JSON.parse(r.definition_json), filters: JSON.parse(r.definition_json).filters ?? {}, dataset: r.dataset_code, page, pageSize, ...(asOf ? { asOf } : {}) }) };
    },
  };

  // ---- schedules: each run as each recipient, out through the PACK-60 gateway ----
  const scheduleView = (s) => ({ id: s.id, reportId: s.report_id, target: s.target_kind, role: s.target_role, frequency: s.frequency, channel: s.channel, status: s.status,
    nextRunAt: s.status === 'ACTIVE' ? s.next_run_at : null, lastRunAt: s.last_run_at, owner: s.owner_user, version: s.version });
  const scheduleRow = (actor, id) => {
    const s = db.prepare('SELECT * FROM bi_report_schedules WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(id, actor.companyId);
    if (!s || s.owner_user !== actor.user) throw notFound('That schedule does not exist.');
    return s;
  };
  const schedules = {
    list(actor) {
      requireFlag(actor);
      return db.prepare('SELECT * FROM bi_report_schedules WHERE company_id = ? AND owner_user = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 200').all(actor.companyId, actor.user).map(scheduleView);
    },
    create(actor, b) {
      requireFlag(actor);
      const r = reportRow(actor, b.reportId, { own: true });
      datasetFor(actor, r.dataset_code);
      if (b.target === 'ROLE') {
        // a role schedule sends the report to every active person with the role, each with their own scope: it is the report's sharing, governed
        if (!hasPermission(actor, 'ui.view.share')) throw forbidden('A role schedule needs the permission ui.view.share.');
        if (!JSON.parse(r.shared_roles_json).includes(b.role)) throw badRequest('Share the report with that role before scheduling it for the role.', [{ field: 'role', message: 'not shared with this role' }]);
      }
      return transaction(db, () => {
        const id = Number(db.prepare(`INSERT INTO bi_report_schedules (company_id, report_id, owner_user, target_kind, target_role, frequency, channel, next_run_at, created_by, source_type)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'bi_builder')`).run(actor.companyId, r.id, actor.user, b.target, b.role ?? null, b.frequency, b.channel, nextRun(CRON[b.frequency], new Date()), actor.user).lastInsertRowid);
        writeAudit(db, { companyId: actor.companyId, entity: 'bi_report_schedules', entityId: id, action: 'create', newValues: { reportId: r.id, target: b.target, role: b.role ?? null, frequency: b.frequency, channel: b.channel }, actor: actor.user });
        return scheduleView(db.prepare('SELECT * FROM bi_report_schedules WHERE id = ?').get(id));
      });
    },
    update(actor, id, b) {
      requireFlag(actor);
      const s = scheduleRow(actor, id);
      const frequency = b.frequency ?? s.frequency;
      const fields = { frequency, status: b.status ?? s.status, next_run_at: frequency !== s.frequency || (b.status === 'ACTIVE' && s.status !== 'ACTIVE') ? nextRun(CRON[frequency], new Date()) : s.next_run_at };
      return transaction(db, () => {
        if (!updateVersioned(db, 'bi_report_schedules', id, b.version, fields, { actor: actor.user })) throw conflict('This schedule was changed by someone else. Refresh it and try again.');
        writeAudit(db, { companyId: actor.companyId, entity: 'bi_report_schedules', entityId: id, action: 'update', oldValues: { frequency: s.frequency, status: s.status }, newValues: fields, actor: actor.user });
        return scheduleView(db.prepare('SELECT * FROM bi_report_schedules WHERE id = ?').get(id));
      });
    },
    deliveries(actor, id) {
      requireFlag(actor);
      scheduleRow(actor, id);
      return db.prepare(`SELECT d.id, d.recipient_user AS recipient, d.channel, d.status, d.detail, d.row_count AS rows, d.scheduled_for AS scheduledFor, d.created_at AS at, m.status AS messageStatus
        FROM bi_report_deliveries d LEFT JOIN comm_messages m ON m.id = d.comm_message_id WHERE d.schedule_id = ? AND d.company_id = ? ORDER BY d.id DESC LIMIT 100`).all(id, actor.companyId).map((r) => ({ ...r }));
    },
  };

  const recipientsOf = (s) => {
    const rows = s.target_kind === 'SELF'
      ? db.prepare("SELECT id, username, email, mobile, roles_json FROM iam_users WHERE company_id = ? AND username = ? AND status = 'ACTIVE' AND is_active = 1 AND deleted_at IS NULL").all(s.company_id, s.owner_user)
      : db.prepare("SELECT id, username, email, mobile, roles_json FROM iam_users WHERE company_id = ? AND status = 'ACTIVE' AND is_active = 1 AND deleted_at IS NULL ORDER BY username LIMIT 500").all(s.company_id)
        .filter((u) => JSON.parse(u.roles_json ?? '[]').includes(s.target_role));
    return rows;
  };
  const textTable = (result) => {
    const head = result.columns.map((c) => c.label).join(' | ');
    const fmt = (c, v) => (c.unit === 'paise' ? (Number(v) / 100).toFixed(2) : String(v ?? ''));
    return [head, ...result.rows.slice(0, MAIL_ROWS).map((r) => result.columns.map((c) => fmt(c, r[c.key])).join(' | '))].join('\n');
  };
  /** One run of one schedule: for each recipient, the report as that recipient, then commOf(db).send; each outcome is recorded. */
  function deliver(s, at = new Date()) {
    const report = db.prepare("SELECT * FROM bi_governed_reports WHERE id = ? AND status = 'ACTIVE' AND deleted_at IS NULL").get(s.report_id);
    let queued = 0; let blocked = 0; let skipped = 0;
    const record = (user, status, detail, rows = 0, messageId = null) => {
      db.prepare(`INSERT INTO bi_report_deliveries (company_id, schedule_id, report_id, recipient_user, channel, comm_message_id, row_count, scheduled_for, status, detail, created_by, source_type)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduler', 'bi_schedule')`).run(s.company_id, s.id, s.report_id, user, s.channel, messageId, rows, s.next_run_at, status, detail);
      if (status === 'QUEUED') queued += 1; else if (status === 'BLOCKED') blocked += 1; else skipped += 1;
    };
    for (const u of report ? recipientsOf(s) : []) {
      const actor = authz.enrich({ companyId: s.company_id, userId: u.id, user: u.username, roles: JSON.parse(u.roles_json ?? '[]') });
      let result;
      try { result = reports.run(actor, report.id, { page: 1, pageSize: MAIL_ROWS }); } catch (error) {
        if (![403, 404, 409].includes(error.status)) throw error;
        record(u.username, 'SKIPPED', `Not sent: ${error.message}`); continue;
      }
      const to = s.channel === 'EMAIL' ? u.email : u.mobile;
      const sent = commOf(db).send({ companyId: s.company_id, channel: s.channel, to, purpose: 'TRANSACTIONAL', subject: `Scheduled report: ${report.name}`,
        body: `${report.name} (${DATASETS[report.dataset_code].label}, ${todayIST()})\n\n${textTable(result)}${result.total > MAIL_ROWS ? `\n\n${result.total - MAIL_ROWS} more rows in the ERP.` : ''}\n\nOpen: /bi/governed?report=${report.id}`,
        related: { entity: 'bi_governed_reports', id: report.id }, actor: 'scheduler' });
      record(u.username, sent.status === 'QUEUED' ? 'QUEUED' : 'BLOCKED', sent.status === 'QUEUED' ? null : `${sent.blockReason}: ${sent.message}`, result.rows.length, sent.id);
    }
    if (!report) record(s.owner_user, 'SKIPPED', 'The report was deleted.');
    db.prepare('UPDATE bi_report_schedules SET last_run_at = ?, next_run_at = ?, version = version + 1, updated_by = ?, updated_at = ? WHERE id = ?')
      .run(at.toISOString(), nextRun(CRON[s.frequency], at), 'scheduler', at.toISOString(), s.id);
    publishEvent(db, { type: 'bi.report.delivered', entity: 'bi_report_schedule', entityId: s.id, actorId: 'scheduler', companyId: s.company_id, data: { scheduleId: s.id, queued, blocked } });
    return { queued, blocked, skipped };
  }
  function tick(at = new Date()) {
    const due = db.prepare("SELECT * FROM bi_report_schedules WHERE status = 'ACTIVE' AND deleted_at IS NULL AND next_run_at <= ? ORDER BY next_run_at, id LIMIT 100").all(at.toISOString());
    let runs = 0;
    for (const s of due) {
      if (!flags.isOn({ companyId: s.company_id }, PACK62_FLAG)) continue;
      transaction(db, () => deliver(s, at)); runs += 1;
    }
    return { runs };
  }
  jobs.register(SCHEDULE_JOB, () => tick(), { description: 'PACK-62: runs the due governed report schedules and hands each recipient\'s copy to the outbound gateway.' });
  scheduler.define({ code: SCHEDULE_JOB, cron: '*/15 * * * *', jobType: SCHEDULE_JOB, description: 'Run due governed report schedules every 15 minutes.' });

  const service = {
    catalogue(actor) {
      requireFlag(actor);
      const certifier = hasPermission(actor, 'bi.metric.certify');
      return CODES.filter((code) => flags.isOn(actor, DATASETS[code].flag) && (certifier || hasPermissionAnywhere(actor, DATASETS[code].permission))).map((code) => describe(actor, code, DATASETS[code]));
    },
    dataset(actor, code) { return describe(actor, code, datasetFor(actor, code, { rows: false })); },
    query, certification, snapshots, reports, schedules, tick, capture,
  };
  instances.set(db, service);
  return service;
}
