import { transaction } from '../../platform/db/index.js';
import { isEnabled } from '../core/feature-flags/service.js';
import { toPdf } from '../../platform/export/index.js';
import { conflict, forbidden, notFound, unprocessable } from '../../platform/http/errors.js';
import { countList, defineList, parseListRequest, runList } from '../../platform/list/index.js';
import { parameterRegistry } from '../../platform/parameters/index.js';
import { toCsv } from '../../platform/security/csv.js';
import { todayIST } from '../../../shared/dates.js';
import { nowIso, rid } from '../proc/base.js';
import { qaHelpers } from '../qa/common.js';
import { STATUS, createFlow } from '../qa/flow.js';

// Batching plant master (part 20.01): the plant with its capacity, silos and bins (each holding one material), weighing scales with calibration dates, crew and the project, site and cost centre it is charged to. A plant is an approval-controlled record: once approved it is
// locked, and moving it to another project, site or cost centre is an amendment (a new version) that is approved again (FR-02). The silos and scales belong to the plant for good (they point at the first version, the root) and are kept up by the plant in-charge.
for (const [key, type, def, description, min, max] of [
  ['rmc.scale.warn_days', 'integer', 15, 'Days before the calibration of a weighing scale falls due that the plant team is told (part 20.01).', 1, 180],
  ['rmc.scale.block_overdue', 'boolean', true, 'Whether a batch cannot be recorded on a scale whose calibration is overdue (part 20.02 reads it).', null, null]]) {
  if (!parameterRegistry.get(key)) parameterRegistry.define({ key, dataType: type, default: def, scopes: ['system', 'company'], description, ...(min == null ? {} : { min, max }) });
}
export const OWNERSHIP = { OWN: 'Own plant', HIRED: 'Hired plant' }; export const PLANT_STATE = { ACTIVE: 'Active', MAINTENANCE: 'Under maintenance', INACTIVE: 'Not in use' };
export const SCALE_TYPES = { CEMENT: 'Cement scale', AGGREGATE: 'Aggregate scale', WATER: 'Water meter', ADMIXTURE: 'Admixture scale', OTHER: 'Other' };
const json = (s, d) => { try { return JSON.parse(s); } catch { return d; } }; const e3 = (n) => Math.round(Number(n) * 1000); const f3 = (n) => (n ?? 0) / 1000;

export const plantList = defineList({ code: 'rmc.plants', label: 'Batching plants', permission: 'rmc.plant.view', from: 'bp_plants x JOIN org_projects p ON p.id = x.org_project_id JOIN org_sites s ON s.id = x.org_site_id', where: "x.deleted_at IS NULL AND x.status <> 'SUPERSEDED'", searchable: ['x.doc_no', 'x.code', 'x.name', 'p.code'], defaultSort: 'code',
  columns: { docNo: { sql: 'x.doc_no', type: 'text', label: 'Plant record' }, code: { sql: 'x.code', type: 'text', label: 'Plant' }, name: { sql: 'x.name', type: 'text', label: 'Name' }, project: { sql: 'p.code', type: 'text', label: 'Project' }, site: { sql: 's.code', type: 'text', label: 'Site' }, capacity: { sql: '(x.capacity_m3h_milli / 1000.0)', type: 'number', plain: true, label: 'Capacity m3/hr' }, state: { sql: 'x.plant_status', type: 'enum', label: 'State', options: Object.entries(PLANT_STATE) }, status: { sql: 'x.status', type: 'enum', label: 'Status', options: Object.entries(STATUS) } } });

export function createPlantService({ db, base, flags }) {
  const { audit, fail, may, param, notify } = base; const { evt, gate, scopeOf, pcode, projectOk } = qaHelpers({ db, base }); const today = () => todayIST();
  const flow = createFlow({ db, base, docType: 'RMC_PLANT', table: 'bp_plants', perm: 'rmc.plant', label: 'batching plant', route: '/rmc/plants?id=', ctx: () => ({}), title: (r) => `${r.code} ${r.name}`, notifyCode: 'rmc.plant.decided', numberKey: 'RMC_PLANT', prefix: 'BPL',
    onApproved: (actor, r) => {
      let moved = false;
      if (r.source_type === 'amend' && r.source_id) { const old = db.prepare('SELECT * FROM bp_plants WHERE id = ?').get(Number(r.source_id)); moved = Boolean(old) && (old.org_project_id !== r.org_project_id || old.org_site_id !== r.org_site_id || old.cc_code !== r.cc_code || old.head_code !== r.head_code); db.prepare("UPDATE bp_plants SET status = 'SUPERSEDED', updated_at = ?, version = version + 1 WHERE id = ? AND status = 'APPROVED'").run(nowIso(), Number(r.source_id)); }
      const data = { plantId: r.id, rootId: r.root_id ?? r.id, code: r.code, name: r.name, projectId: r.org_project_id, siteId: r.org_site_id, projectIds: json(r.project_ids_json, []), capacityM3h: f3(r.capacity_m3h_milli), costCentre: r.cc_code, budgetHead: r.head_code, versionNo: r.version_no };
      evt('rmc.plant.approved', actor, r.company_id, 'bp_plants', r.id, data, r.org_project_id); if (moved) evt('rmc.plant.reassigned', actor, r.company_id, 'bp_plants', r.id, data, r.org_project_id);
    } });
  const rootOf = (r) => r.root_id ?? r.id;
  /** The version that counts for a plant family: the approved one, else the newest that is not closed. */
  const currentRow = (rootId) => db.prepare("SELECT * FROM bp_plants WHERE COALESCE(root_id, id) = ? AND deleted_at IS NULL AND status = 'APPROVED' ORDER BY version_no DESC LIMIT 1").get(rid(rootId)) ?? db.prepare("SELECT * FROM bp_plants WHERE COALESCE(root_id, id) = ? AND deleted_at IS NULL AND status NOT IN ('SUPERSEDED', 'CANCELLED') ORDER BY version_no DESC LIMIT 1").get(rid(rootId));
  /** A plant by its root id for the services that hang on it (silos, scales, mix designs, production): checked against the permission and the data scope. */
  const plantAt = (actor, rootId, key = 'rmc.plant.view') => { const r = currentRow(rootId); if (!r || r.company_id !== actor.companyId || !may(actor, 'rmc.plant.view', r.org_project_id, r.org_site_id)) throw notFound('That batching plant does not exist.'); if (key !== 'rmc.plant.view' && !may(actor, key, r.org_project_id, r.org_site_id)) throw forbidden(`You may not do this (permission ${key}).`); return r; };
  const scaleState = (companyId, s) => { if (!s.calibration_due) return 'NO_DATE'; const t = today(); if (s.calibration_due < t) return 'OVERDUE'; const warn = Number(param(companyId, 'rmc.scale.warn_days') ?? 15); const limit = new Date(Date.parse(`${t}T00:00:00Z`) + warn * 86_400_000).toISOString().slice(0, 10); return s.calibration_due <= limit ? 'DUE_SOON' : 'OK'; };
  const siloView = (s) => ({ id: s.id, code: s.code, itemId: s.item_id, item: db.prepare('SELECT code, name FROM mdm_items WHERE id = ?').get(s.item_id), kind: s.kind, capacity: f3(s.capacity_milli), level: f3(s.current_level_milli), levelPct: s.capacity_milli ? Math.round((s.current_level_milli * 1000) / s.capacity_milli) / 10 : null, uom: s.uom, status: s.silo_status });
  const scaleView = (companyId, s) => ({ id: s.id, code: s.code, type: s.scale_type, typeLabel: SCALE_TYPES[s.scale_type], capacity: f3(s.capacity_milli), calibratedOn: s.calibrated_on, calibrationDue: s.calibration_due, certificateRef: s.certificate_ref, state: scaleState(companyId, s), status: s.scale_status });
  const siloItems = (actor) => db.prepare("SELECT id, code, name, base_uom AS uom FROM mdm_items WHERE company_id = ? AND deleted_at IS NULL AND item_status = 'ACTIVE' ORDER BY code LIMIT 1500").all(actor.companyId);
  const view = (actor, r, detail = false) => {
    const can = flow.can(actor, r); const root = rootOf(r); const o = { id: r.id, rootId: root, docNo: r.doc_no, code: r.code, name: r.name, projectId: r.org_project_id, project: pcode(r.org_project_id), siteId: r.org_site_id, site: db.prepare('SELECT code FROM org_sites WHERE id = ?').get(r.org_site_id)?.code, locationId: r.location_id, equipmentId: r.equipment_id, makeModel: r.make_model, capacityM3h: f3(r.capacity_m3h_milli), ownership: r.ownership, ownershipLabel: OWNERSHIP[r.ownership], costCentre: r.cc_code, budgetHead: r.head_code, projectIds: json(r.project_ids_json, []), crew: json(r.crew_json, []), plantStatus: r.plant_status, plantStatusLabel: PLANT_STATE[r.plant_status], versionNo: r.version_no, status: r.status, statusLabel: STATUS[r.status], version: r.version, requestedBy: r.requested_by, approvedBy: r.approved_by, approvedAt: r.approved_at, usable: r.status === 'APPROVED' && r.plant_status === 'ACTIVE',
      can: { ...can, maintainScale: may(actor, 'rmc.scale.edit', r.org_project_id, r.org_site_id), maintain: may(actor, 'rmc.silo.edit', r.org_project_id, r.org_site_id) } };
    if (detail && o.can.maintain) o.siloItems = siloItems(actor);
    if (detail) Object.assign(o, flow.approveInfo(actor, r), { cancelReason: r.cancel_reason, amendedFrom: r.source_type === 'amend' ? Number(r.source_id) : null, silos: db.prepare("SELECT * FROM bp_silos WHERE plant_id = ? AND deleted_at IS NULL ORDER BY code").all(root).map(siloView), scales: db.prepare('SELECT * FROM bp_scales WHERE plant_id = ? AND deleted_at IS NULL ORDER BY code').all(root).map((s) => scaleView(r.company_id, s)),
      equipment: r.equipment_id ? db.prepare('SELECT asset_code AS assetCode, make, model FROM plt_equipment WHERE id = ?').get(r.equipment_id) : null, servedProjects: json(r.project_ids_json, []).map((id) => ({ id, code: pcode(id) })) });
    // PACK-26 (ff.rmc.pack26): the downtime log of the plant: the breakdowns of its machine (17.03), when, what, how long it was down and how it was put right
    if (detail && r.equipment_id && isEnabled(db, 'ff.rmc.pack26', { companyId: r.company_id })) {
      const hrs = (a, b) => (a && b ? Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 36_000)) / 100 : null);
      o.downtime = db.prepare('SELECT b.*, j.downtime_hrs AS jh FROM plt_breakdowns b LEFT JOIN plt_job_cards j ON j.breakdown_id = b.id AND j.deleted_at IS NULL WHERE b.company_id = ? AND b.equipment_id = ? AND b.deleted_at IS NULL ORDER BY b.reported_at DESC LIMIT 50').all(r.company_id, r.equipment_id)
        .map((b) => ({ id: b.id, docNo: b.doc_no, category: b.category, description: b.description, reportedAt: b.reported_at ?? b.reported_on, status: b.breakdown_status, resolvedOn: b.resolved_on, resolution: b.resolution, jobCard: b.job_card_ref, hoursDown: b.jh != null ? b.jh / 1000 : (b.breakdown_status === 'OPEN' ? hrs(b.reported_at, new Date().toISOString()) : null) }));
      o.downtimeHours = Math.round(o.downtime.reduce((n, x) => n + (x.hoursDown ?? 0), 0) * 100) / 100;
    }
    return o;
  };
  const check = (actor, b, current = null) => {
    const pj = projectOk(actor, b.projectId ?? current?.org_project_id, current ? 'rmc.plant.edit' : 'rmc.plant.create'); const siteId = b.siteId ?? current?.org_site_id; if (!siteId || !db.prepare('SELECT 1 FROM org_sites WHERE id = ? AND org_project_id = ? AND company_id = ? AND deleted_at IS NULL').get(rid(siteId), pj.id, actor.companyId)) fail([{ field: 'siteId', message: 'Choose a site of this project' }]);
    const loc = 'locationId' in b ? b.locationId : current?.location_id; if (loc && !db.prepare('SELECT 1 FROM proj_locations WHERE id = ? AND project_id = ? AND company_id = ?').get(rid(loc), pj.id, actor.companyId)) fail([{ field: 'locationId', message: 'Not a location of this project' }]);
    const eq = 'equipmentId' in b ? b.equipmentId : current?.equipment_id; if (eq && !db.prepare("SELECT 1 FROM plt_equipment WHERE id = ? AND company_id = ? AND deleted_at IS NULL AND status = 'APPROVED'").get(rid(eq), actor.companyId)) fail([{ field: 'equipmentId', message: 'Not an approved machine in the equipment register' }]);
    for (const id of b.projectIds ?? []) if (!db.prepare('SELECT 1 FROM org_projects WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(rid(id), actor.companyId)) fail([{ field: 'projectIds', message: `Project ${id} is not a project of this company` }]);
    return { pj, siteId: rid(siteId) };
  };
  const optionsOf = (actor) => ({ projects: db.prepare("SELECT id, code, name FROM org_projects WHERE company_id = ? AND deleted_at IS NULL AND status = 'ACTIVE' ORDER BY code").all(actor.companyId).filter((p) => may(actor, 'rmc.plant.create', p.id)), allProjects: db.prepare("SELECT id, code, name FROM org_projects WHERE company_id = ? AND deleted_at IS NULL ORDER BY code").all(actor.companyId), sites: db.prepare('SELECT id, code, name, org_project_id AS projectId FROM org_sites WHERE company_id = ? AND deleted_at IS NULL ORDER BY code').all(actor.companyId), locations: db.prepare('SELECT id, code, name, project_id AS projectId FROM proj_locations WHERE company_id = ? AND deleted_at IS NULL ORDER BY code LIMIT 800').all(actor.companyId), equipment: db.prepare("SELECT id, asset_code AS assetCode, make, model FROM plt_equipment WHERE company_id = ? AND deleted_at IS NULL AND status = 'APPROVED' ORDER BY asset_code LIMIT 400").all(actor.companyId),
    items: siloItems(actor) });
  const plants = {
    ...flow, rootOf, currentRow, plantAt, scaleState,
    list(actor, query) { return runList(db, plantList, parseListRequest(plantList, query), { select: 'x.*', scopeSql: scopeOf(actor, 'rmc.plant.view'), params: { c: actor.companyId }, tieBreaker: 'x.id', map: (r) => ({ ...view(actor, r), capacity: f3(r.capacity_m3h_milli), state: r.plant_status }) }); },
    get: (actor, id) => view(actor, flow.row(actor, id), true),
    options: (actor) => { gate(actor, 'rmc.plant.create', 'make batching plants'); return optionsOf(actor); },
    create(actor, b) {
      const { pj, siteId } = check(actor, b); if (db.prepare("SELECT 1 FROM bp_plants WHERE company_id = ? AND code = ? COLLATE NOCASE AND deleted_at IS NULL AND status NOT IN ('CANCELLED', 'SUPERSEDED')").get(actor.companyId, b.code)) throw conflict('A plant with this code exists.');
      return transaction(db, () => { const no = flow.next(actor); const id = Number(db.prepare('INSERT INTO bp_plants (company_id, doc_no, code, name, org_project_id, org_site_id, location_id, equipment_id, make_model, capacity_m3h_milli, ownership, cc_code, head_code, project_ids_json, crew_json, plant_status, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(actor.companyId, no, b.code, b.name, pj.id, siteId, b.locationId ?? null, b.equipmentId ?? null, b.makeModel, e3(b.capacityM3h), b.ownership, b.costCentre, b.budgetHead, JSON.stringify(b.projectIds), JSON.stringify(b.crew), b.plantStatus, actor.user, 'manual').lastInsertRowid);
        db.prepare('UPDATE bp_plants SET root_id = id WHERE id = ?').run(id); audit(actor, 'bp_plants', id, 'create', actor.companyId); return plants.get(actor, id); });
    },
    update(actor, id, b) {
      const r = flow.row(actor, id, 'rmc.plant.edit'); if (!flow.EDITABLE.includes(r.status)) throw conflict('Only a draft or a returned plant is changed; an approved plant is amended.'); if (b.rowVersion && b.rowVersion !== r.version) throw conflict('Someone changed this; reload it.'); const { pj, siteId } = check(actor, b, r);
      db.prepare('UPDATE bp_plants SET name = ?, org_project_id = ?, org_site_id = ?, location_id = ?, equipment_id = ?, make_model = ?, capacity_m3h_milli = ?, ownership = ?, cc_code = ?, head_code = ?, project_ids_json = ?, crew_json = ?, plant_status = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?').run(b.name ?? r.name, pj.id, siteId, 'locationId' in b ? b.locationId : r.location_id, 'equipmentId' in b ? b.equipmentId : r.equipment_id, 'makeModel' in b ? b.makeModel : r.make_model, 'capacityM3h' in b ? e3(b.capacityM3h) : r.capacity_m3h_milli, b.ownership ?? r.ownership, 'costCentre' in b ? b.costCentre : r.cc_code, 'budgetHead' in b ? b.budgetHead : r.head_code, b.projectIds ? JSON.stringify(b.projectIds) : r.project_ids_json, b.crew ? JSON.stringify(b.crew) : r.crew_json, b.plantStatus ?? r.plant_status, actor.user, nowIso(), r.id);
      audit(actor, 'bp_plants', r.id, 'update', r.company_id); return plants.get(actor, r.id);
    },
    remove: (actor, id) => flow.remove(actor, id),
    submit(actor, id) { const r = flow.row(actor, id, 'rmc.plant.submit'); if (!r.capacity_m3h_milli) fail([{ field: 'capacityM3h', message: 'Enter the capacity of the plant' }]); if (!r.cc_code) fail([{ field: 'costCentre', message: 'Name the cost centre the plant is charged to' }]); flow.submit(actor, id); return plants.get(actor, id); },
    withdraw: (actor, id, b) => { flow.withdraw(actor, id, b); return plants.get(actor, id); }, cancel: (actor, id, b) => { flow.cancel(actor, id, b); return plants.get(actor, id); },
    /** FR-02: a change of project, site, cost centre or any master data of an approved plant is a new version, approved again; the old one stays in force until then. */
    amend(actor, id, { reason }) {
      const r = flow.row(actor, id, 'rmc.plant.amend'); if (r.status !== 'APPROVED') throw unprocessable('Only an approved plant is amended.'); if (db.prepare("SELECT 1 FROM bp_plants WHERE COALESCE(root_id, id) = ? AND status IN ('DRAFT', 'SUBMITTED', 'RETURNED') AND deleted_at IS NULL").get(rootOf(r))) throw conflict('A newer version of this plant is already being prepared.');
      return transaction(db, () => { const no = flow.next(actor); const nid = Number(db.prepare('INSERT INTO bp_plants (company_id, doc_no, code, name, org_project_id, org_site_id, location_id, equipment_id, make_model, capacity_m3h_milli, ownership, cc_code, head_code, project_ids_json, crew_json, plant_status, version_no, root_id, created_by, source_type, source_id, remarks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(r.company_id, no, r.code, r.name, r.org_project_id, r.org_site_id, r.location_id, r.equipment_id, r.make_model, r.capacity_m3h_milli, r.ownership, r.cc_code, r.head_code, r.project_ids_json, r.crew_json, r.plant_status, r.version_no + 1, rootOf(r), actor.user, 'amend', String(r.id), reason).lastInsertRowid);
        audit(actor, 'bp_plants', nid, 'amend', r.company_id, { reason }); return plants.get(actor, nid); });
    },
    // ---- silos and bins (FR-01) -------------------------------------------------------------------------------------------------------------------------------------------------
    addSilo(actor, plantRootId, b) {
      const p = plantAt(actor, plantRootId, 'rmc.silo.edit'); const root = rootOf(p); if (!db.prepare("SELECT 1 FROM mdm_items WHERE id = ? AND company_id = ? AND deleted_at IS NULL AND item_status = 'ACTIVE'").get(rid(b.itemId), actor.companyId)) fail([{ field: 'itemId', message: 'Not an active item of the item master' }]);
      if (db.prepare('SELECT 1 FROM bp_silos WHERE plant_id = ? AND code = ? COLLATE NOCASE AND deleted_at IS NULL').get(root, b.code)) throw conflict('This silo code is used.'); if (b.level > b.capacity) fail([{ field: 'level', message: 'The level is above the capacity' }]);
      const sid = Number(db.prepare('INSERT INTO bp_silos (company_id, plant_id, code, item_id, kind, capacity_milli, current_level_milli, uom, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(actor.companyId, root, b.code, b.itemId, b.kind, e3(b.capacity), e3(b.level), b.uom.toUpperCase(), actor.user, 'manual').lastInsertRowid); audit(actor, 'bp_silos', sid, 'create', actor.companyId); return plants.get(actor, p.id);
    },
    updateSilo(actor, id, b) {
      const s = db.prepare('SELECT * FROM bp_silos WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(rid(id), actor.companyId); if (!s) throw notFound('That silo does not exist.'); const p = plantAt(actor, s.plant_id, 'rmc.silo.edit'); const cap = 'capacity' in b ? e3(b.capacity) : s.capacity_milli; if (cap < s.current_level_milli) fail([{ field: 'capacity', message: 'The capacity is below the level in the silo' }]);
      if (b.itemId && b.itemId !== s.item_id) { if (s.current_level_milli > 0) fail([{ field: 'itemId', message: 'Empty the silo before it holds another material' }]); if (!db.prepare("SELECT 1 FROM mdm_items WHERE id = ? AND company_id = ? AND deleted_at IS NULL AND item_status = 'ACTIVE'").get(rid(b.itemId), actor.companyId)) fail([{ field: 'itemId', message: 'Not an active item of the item master' }]); }
      db.prepare('UPDATE bp_silos SET item_id = ?, capacity_milli = ?, silo_status = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?').run(b.itemId ?? s.item_id, cap, b.siloStatus ?? s.silo_status, actor.user, nowIso(), s.id); audit(actor, 'bp_silos', s.id, 'update', s.company_id); return plants.get(actor, p.id);
    },
    /** A dip reading or a delivery: the level is set with a reason; the change is audited and published. */
    setLevel(actor, id, { level, reason }) {
      const s = db.prepare('SELECT * FROM bp_silos WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(rid(id), actor.companyId); if (!s) throw notFound('That silo does not exist.'); const p = plantAt(actor, s.plant_id, 'rmc.silo.edit'); const l = e3(level); if (l > s.capacity_milli) fail([{ field: 'level', message: 'The level is above the capacity' }]);
      return transaction(db, () => { db.prepare('UPDATE bp_silos SET current_level_milli = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?').run(l, actor.user, nowIso(), s.id); audit(actor, 'bp_silos', s.id, 'level', s.company_id, { reason, old: f3(s.current_level_milli), new: level });
        evt('rmc.silo.adjusted', actor, s.company_id, 'bp_silos', s.id, { siloId: s.id, plantId: s.plant_id, itemId: s.item_id, from: f3(s.current_level_milli), to: level, reason, projectId: p.org_project_id, siteId: p.org_site_id }, p.org_project_id); return plants.get(actor, p.id); });
    },
    // ---- weighing scales and their calibration (FR-01) ---------------------------------------------------------------------------------------------------------------
    addScale(actor, plantRootId, b) {
      const p = plantAt(actor, plantRootId, 'rmc.scale.edit'); const root = rootOf(p); if (b.calibratedOn && b.calibrationDue && b.calibrationDue < b.calibratedOn) fail([{ field: 'calibrationDue', message: 'The due date is before the calibration date' }]);
      if (db.prepare('SELECT 1 FROM bp_scales WHERE plant_id = ? AND code = ? COLLATE NOCASE AND deleted_at IS NULL').get(root, b.code)) throw conflict('This scale code is used.');
      const sid = Number(db.prepare('INSERT INTO bp_scales (company_id, plant_id, code, scale_type, capacity_milli, calibrated_on, calibration_due, certificate_ref, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(actor.companyId, root, b.code, b.scaleType, e3(b.capacity), b.calibratedOn, b.calibrationDue, b.certificateRef, actor.user, 'manual').lastInsertRowid); audit(actor, 'bp_scales', sid, 'create', actor.companyId); return plants.get(actor, p.id);
    },
    updateScale(actor, id, b) {
      const s = db.prepare('SELECT * FROM bp_scales WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(rid(id), actor.companyId); if (!s) throw notFound('That scale does not exist.'); const p = plantAt(actor, s.plant_id, 'rmc.scale.edit');
      const on = 'calibratedOn' in b ? b.calibratedOn : s.calibrated_on; const due = 'calibrationDue' in b ? b.calibrationDue : s.calibration_due; if (on && due && due < on) fail([{ field: 'calibrationDue', message: 'The due date is before the calibration date' }]);
      db.prepare('UPDATE bp_scales SET capacity_milli = ?, calibrated_on = ?, calibration_due = ?, certificate_ref = ?, scale_status = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?').run('capacity' in b ? e3(b.capacity) : s.capacity_milli, on, due, 'certificateRef' in b ? b.certificateRef : s.certificate_ref, b.scaleStatus ?? s.scale_status, actor.user, nowIso(), s.id); audit(actor, 'bp_scales', s.id, 'update', s.company_id);
      if ('calibrationDue' in b || 'calibratedOn' in b) evt('rmc.scale.calibrated', actor, s.company_id, 'bp_scales', s.id, { scaleId: s.id, plantId: s.plant_id, type: s.scale_type, calibratedOn: on, calibrationDue: due, projectId: p.org_project_id, siteId: p.org_site_id }, p.org_project_id); return plants.get(actor, p.id);
    },
    /** The scale state for production: a scale past its calibration cannot be used when the company says so. */
    scaleCheck(companyId, plantRootId, types) { const rows = db.prepare("SELECT * FROM bp_scales WHERE plant_id = ? AND deleted_at IS NULL AND scale_status = 'ACTIVE'").all(rid(plantRootId)); return types.map((t) => { const sc = rows.filter((x) => x.scale_type === t); return { type: t, scales: sc.length, overdue: sc.length > 0 && sc.every((x) => scaleState(companyId, x) === 'OVERDUE') }; }); },
    sweep(companyId) {
      let told = 0; for (const s of db.prepare("SELECT s.*, p.org_project_id AS pid FROM bp_scales s JOIN bp_plants p ON p.id = s.plant_id WHERE s.company_id = ? AND s.deleted_at IS NULL AND s.scale_status = 'ACTIVE'").all(companyId)) { const st = scaleState(companyId, s); if (st !== 'OVERDUE' && st !== 'DUE_SOON') continue; const pl = currentRow(s.plant_id);
        notify(companyId, 'rmc.plant.alert', ['role:PLANTMGR', 'role:PMSUP'], `${pl?.code ?? ''} ${s.code}`, st === 'OVERDUE' ? 'calibration overdue' : 'calibration due', `Scale ${s.code} of plant ${pl?.code ?? ''}: calibration ${st === 'OVERDUE' ? 'was due on' : 'falls due on'} ${s.calibration_due}.`, `/rmc/plants?id=${pl?.id ?? s.plant_id}`, `${s.id}.${st}.${today()}`, { projectId: s.pid }); told += 1; }
      return { told };
    },
    history: (actor, id) => flow.history(actor, id),
    print(actor, id) {
      const r = flow.row(actor, id, 'rmc.plant.print'); const v = view(actor, r, true); audit(actor, 'bp_plants', r.id, 'print', r.company_id);
      const rows = [['Plant', `${v.code} ${v.name}`], ['Project / site', `${v.project} / ${v.site}`], ['Capacity', `${v.capacityM3h} m3/hr`], ['Make / model', v.makeModel ?? '-'], ['Ownership', v.ownershipLabel], ['Cost centre / budget head', `${v.costCentre ?? '-'} / ${v.budgetHead ?? '-'}`], ['Serves projects', v.servedProjects.map((x) => x.code).join(', ') || '-'], ['Crew', v.crew.map((c) => `${c.name} (${c.role})`).join('; ') || '-'], ...v.silos.map((s) => [`Silo ${s.code}`, `${s.item?.code ?? ''} ${s.item?.name ?? ''}, ${s.level} of ${s.capacity} ${s.uom}`]), ...v.scales.map((s) => [`Scale ${s.code}`, `${s.typeLabel}, calibration due ${s.calibrationDue ?? '-'} (${s.state})`]), ['Status', `${v.statusLabel}, version ${v.versionNo}`]].map(([k, val]) => ({ k, v: String(val) }));
      return { buffer: toPdf({ columns: [{ key: 'k', label: 'Particular', type: 'text' }, { key: 'v', label: 'Value', type: 'text' }], rows, footer: [v.docNo], title: `Batching plant ${v.code}` }), contentType: 'application/pdf', fileName: `${v.docNo.replaceAll('/', '-')}.pdf`, rows: rows.length };
    },
    exportSource(actor, req) {
      if (!flags.isOn(actor, 'ff.rmc.p2001')) throw notFound('Batching plants are not enabled for your company.');
      gate(actor, 'rmc.plant.export', 'export plants');
      const fields = Object.entries(plantList.columns);
      const opts = {
        select: [...fields.map(([key, col]) => `${col.sql} AS "${key}"`), 'x.cc_code AS costCentre'].join(', '),
        scopeSql: `(${scopeOf(actor, 'rmc.plant.view')}) AND (${scopeOf(actor, 'rmc.plant.export')})`,
        params: { c: actor.companyId }, tieBreaker: 'x.id',
      };
      return {
        title: plantList.label, permission: 'rmc.plant.export',
        columns: fields.map(([key, col]) => ({ key, label: col.label, type: col.type })),
        count: () => countList(db, plantList, req, opts),
        rows: () => runList(db, plantList, req, { ...opts, limit: null }).data,
        describe: () => [req.q, ...req.filters.map(f => [f.key, f.op, f.raw].join(' '))].filter(Boolean).join(', '),
      };
    },
    exportCsv(actor, query = {}) {
      const records = plants.exportSource(actor, parseListRequest(plantList, query, { extra: ['format'] })).rows();
      const headers = ['Plant', 'Name', 'Project', 'Site', 'Capacity m3/hr', 'Cost centre', 'State', 'Status'];
      const rows = records.map(x => [x.code, x.name, x.project, x.site, x.capacity, x.costCentre ?? '', PLANT_STATE[x.state], STATUS[x.status]]);
      audit(actor, 'bp_plants', 0, 'export', actor.companyId, { reason: `${rows.length} row(s)` });
      return { contentType: 'text/csv; charset=utf-8', fileName: `plants-${today()}.csv`, rows: rows.length, buffer: Buffer.from('﻿' + toCsv(headers, rows), 'utf8') };
    },
    /** Import: each row becomes a draft plant; a row with a problem is reported and the others are made. */
    importRows(actor, { rows }) {
      gate(actor, 'rmc.plant.create', 'import plants'); const out = []; for (const [i, x] of rows.entries()) { try { const pj = db.prepare('SELECT id FROM org_projects WHERE company_id = ? AND code = ? COLLATE NOCASE AND deleted_at IS NULL').get(actor.companyId, x.projectCode ?? ''); const st = pj ? db.prepare('SELECT id FROM org_sites WHERE org_project_id = ? AND code = ? COLLATE NOCASE AND deleted_at IS NULL').get(pj.id, x.siteCode ?? '') : null; if (!pj || !st) throw new Error('Project or site code not found'); const r = plants.create(actor, { code: String(x.code ?? ''), name: String(x.name ?? ''), projectId: pj.id, siteId: st.id, locationId: null, equipmentId: null, makeModel: x.makeModel ?? null, capacityM3h: Number(x.capacityM3h ?? 0), ownership: x.ownership === 'HIRED' ? 'HIRED' : 'OWN', costCentre: x.costCentre ?? null, budgetHead: x.budgetHead ?? null, projectIds: [], crew: [], plantStatus: 'ACTIVE' }); out.push({ row: i + 1, ok: true, id: r.id, docNo: r.docNo }); } catch (e) { out.push({ row: i + 1, ok: false, error: e.message }); } }
      audit(actor, 'bp_plants', 0, 'import', actor.companyId, { reason: `${out.filter((x) => x.ok).length} of ${rows.length} row(s)` }); return { created: out.filter((x) => x.ok).length, failed: out.filter((x) => !x.ok).length, rows: out };
    },
  };
  return plants;
}
