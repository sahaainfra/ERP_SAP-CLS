import { authzOf } from '../../platform/authz/index.js';
import { eventTypes } from '../../platform/events/index.js';
import { idempotency } from '../../platform/http/idempotency.js';
import { fileEntities } from '../../platform/files/entities.js';
import { integrityRegistry } from '../../platform/integrity/index.js';
import { listExports } from '../../platform/list/index.js';
import { objectTypes } from '../../platform/objects/index.js';
import { runtimeOf } from '../../platform/runtime/index.js';
import { workflowTypes } from '../../platform/workflow/index.js';
import { createFlagService } from '../core/api.js';
import { createBase } from '../proc/base.js';
import { registerProject360Widget } from '../proj/p360.js';
import { trainingOf } from '../hr/training.js';
import { EQUIP_STATE, EQUIP_STATUS, PLANT_EQUIP_DOC, createPlantService } from './equipment.js';
import { PLANT_LOG_DOC, createLogService } from './logs.js';
import { PLANT_ALLOC_DOC, PLANT_REQ_DOC, REQ_STATUS, PHASE, createAllocService } from './alloc.js';
import { PLANT_FUEL_ANOMALY_DOC, PLANT_FUEL_ISSUE_DOC, createFuelService } from './fuel.js';
import { PLANT_JOB_DOC, createMaintService } from './maint.js';
import { PLANT_HIRE_AGR_DOC, PLANT_HIRE_BILL_DOC, createHireService } from './hire.js';
import { PLANT_DISPOSAL_DOC, createFleetService } from './fleet.js';
import { PLANT_RP_DOC, createCapacityService } from './capacity.js';
import { invOf } from '../inv/index.js';
import { plantRoutes } from './routes.js';
import { mountSql } from './repository.js';
import { records } from '../../platform/db/records.js';

const services = new WeakMap();
export const plantOf = (db) => services.get(db) ?? null;
// the plant slot of Project 360 (10.08, part 17.01): the equipment of the project, only for a person who may see the register and where the part is on
registerProject360Widget('plant', (ctx) => {
  const s = plantOf(ctx.db); const pid = ctx.project.project_id;
  if (!s || !s.flags.isOn(ctx.actor, 'ff.plant.p1701')) return { figures: [], rows: [], note: 'The equipment register is not enabled for your company yet.' };
  if (!s.base.may(ctx.actor, 'plant.equipment.view', pid)) return { figures: [], rows: [], note: 'You have no right to see the equipment of this project.' };
  // PACK-16: each figure opens the equipment register filtered to this project (the dashboard has no project filter of its own), not every machine
  const w = s.svc.projectWidget(ctx.actor, pid);
  const register = `/plant/equipment?filter[project]=${encodeURIComponent(ctx.project.code ?? '')}`;
  return { ...w, figures: (w.figures ?? []).map((f) => (f.drill === '/plant/equipment' || f.drill === '/plant/dashboard' ? { ...f, drill: register } : f)) };
});

/** @type {any} */
const schema = { type: 'object', properties: {}, required: [] };
for (const [type, description] of [
  ['plant.equipment.registered', 'A machine or vehicle was approved into the register (part 17.01): data { equipmentId, docNo, assetCode, classItemId, ownership, ownerPartnerId, purchaseValue (paise), capitalise, meterType, fuelType, fuelNorm, fuelNormUnit, tankCapacity, projectId, siteId, state }. Allocation (17.02) offers it; fixed assets (23.09) capitalise an owned one; the batching plant (20.01) reads its capacity.'],
  ['plant.equipment.amended', 'The particulars of a registered machine were changed and approved again (part 17.01): same data as plant.equipment.registered.'],
  ['plant.equipment.status_changed', 'A machine changed status or location (part 17.01): data { equipmentId, assetCode, from, to, projectId, siteId, note }.'],
  ['plant.certificate.renewed', 'A statutory certificate was renewed (part 17.01): data { equipmentId, assetCode, docType, validUntil }.'],
  ['plant.certificate.expiring', 'A statutory certificate expires soon (part 17.01): data { equipmentId, assetCode, docType, validUntil, daysLeft }.'],
  ['plant.requisition.approved', 'An equipment requisition was approved by the construction manager and the project manager (part 17.02): data { requisitionId, docNo, projectId, siteId, classItemId, capacity, qty, fromDate, toDate, priority, activityId }. The allocation desk meets it from the fleet.'],
  ['plant.requisition.hire_requested', 'The plant manager decided that machines of a requisition are hired in (part 17.02): data { requisitionId, docNo, projectId, siteId, classItemId, capacity, qty, fromDate, toDate, reason }. Hire-in (17.06) takes it from here.'],
  ['plant.allocation.approved', 'An allocation or transfer of a machine to a project and site was approved (part 17.02): data { allocationId, docNo, equipmentId, assetCode, projectId, siteId, requisitionId, fromDate, toDate, rate (rupees), rateBasis, source, transfer }.'],
  ['plant.allocation.cancelled', 'An approved allocation that had not left was cancelled (part 17.02): data { allocationId, docNo, equipmentId, reason }.'],
  ['plant.allocation.mobilised', 'A machine left for its site (part 17.02): data { allocationId, docNo, equipmentId, assetCode, toProjectId, toSiteId, fromProjectId, fromSiteId, vehicleNo, gatePassId, dispatchMeter, dispatchedOn }.'],
  ['plant.allocation.arrived', 'A machine arrived and was accepted against the checklist; it is deployed at the site (part 17.02): data { allocationId, docNo, equipmentId, assetCode, projectId, siteId, arrivedOn, arrivalMeter, meterType, fromDate, toDate, rate, rateBasis, transfer, failedItems, operators }. The log books (17.03) start from it.'],
  ['plant.allocation.demobilised', 'A machine left its site and the allocation was released (part 17.02): data { allocationId, docNo, equipmentId, projectId, siteId, arrivedOn, departedOn, usage (meter units), meterType, rate, rateBasis, source }. Internal and hire charges (17.06) read the usage.'],
  ['plant.log.approved', 'An equipment log was verified (part 17.03): data { logId, docNo, equipmentId, assetCode, classItemId, allocationId, projectId, siteId, logDate, shift, operatorType, operatorId, startMeter, endMeter, meterType, workingHrs, idleHrs, idleReason, breakdownHrs, waId, activityId, wbsId, costCodeId, workQty, workUom, fuelLitres, fuelRef, hire, vendorId, rate (rupees), rateBasis, cost (rupees), flags }. The daily progress report (14.02) reads the plant use it records; plant cost (14.07), hire billing (17.06), maintenance hours (17.05) and fuel norms (17.04) consume it.'],
  ['plant.breakdown.reported', 'A breakdown of a machine was reported and the machine is marked in breakdown (part 17.03): data { breakdownId, docNo, equipmentId, assetCode, classItemId, allocationId, projectId, siteId, category, description, reportedOn, meterType, jobCardRequested }. Maintenance (17.05) raises the job card.'],
  ['plant.breakdown.resolved', 'A breakdown was resolved (part 17.03): data { breakdownId, docNo, equipmentId, assetCode, projectId, siteId, reportedOn, resolvedOn, downtimeDays, resolution }.'],
  ['plant.operator.assigned', 'An operator with a valid certificate was assigned to a machine (part 17.02): data { assignmentId, equipmentId, assetCode, allocationId, personType, personId, shift, fromDate, toDate, certTypes }.'],
  ['plant.operator.ended', 'An operator assignment ended (part 17.02): data { assignmentId, equipmentId, personType, personId, reason }.'],
  ['plant.fuel.received', 'Fuel was received into a tank against a goods receipt or from a pump (part 17.04): data { receiptId, docNo, tankId, tankCode, fuelType, litres, rate (rupees a litre), amount (rupees), source, grnId, vendorId, projectId, siteId, receiptDate }.'],
  ['plant.fuel.issue_amended', 'A verified fuel issue was reopened for correction: data { issueId }. Project cost reverses the previous approval.'],
  ['plant.fuel.issue_approved', 'A fuel issue to a machine was verified (part 17.04): data { issueId, docNo, tankId, tankCode, fuelType, equipmentId, assetCode, classItemId, allocationId, projectId, siteId, issueAt, litres, meterReading, rate (rupees a litre), cost (rupees), consumption, norm, deviationPct, anomalies [rule codes] }. Equipment cost (17.07) and project cost (14.07) take the cost; ESG (19.05) the litres.'],
  ['plant.fuel.reconciled', 'A tank dip was recorded and reconciled with the book (part 17.04): data { dipId, tankId, tankCode, date, opening, receipts, issues, book, dip, variance, withinTolerance, projectId, siteId } in litres.'],
  ['plant.fuel.anomaly_raised', 'A fuel detection rule raised an anomaly (part 17.04): data { anomalyId, docNo, rule, severity, equipmentId, assetCode, tankId, tankCode, issueId, dipId, logId, projectId, siteId, litresAtRisk, details }. The detection tower (27.09) reads it.'],
  ['plant.fuel.anomaly_accepted', 'An explanation of a fuel anomaly was accepted by the plant supervisor and the project manager (part 17.04): data { anomalyId, docNo, rule, reasonCode, equipmentId, tankId, issueId, projectId, siteId }.'],
  ['plant.fuel.leakage_confirmed', 'A fuel anomaly was investigated and confirmed as loss (part 17.04): data { anomalyId, docNo, rule, equipmentId, tankId, issueId, projectId, siteId, litres, value (rupees), note }. The detection tower (27.09) takes it.'],
  ['plant.job.approved', 'A maintenance job card was approved (part 17.05): data { jobCardId, docNo, equipmentId, assetCode, jobType, projectId, siteId, externalCost (rupees), vendorId, externalRef }. An external repair above the limit was also approved by the plant manager.'],
  ['plant.job.spares_issued', 'A spare was issued from stores to a job card through the stock movement of 16.01 (part 17.05): data { spareId, jobCardId, docNo, equipmentId, assetCode, itemId, itemCode, storeId, qty, unitCost (rupees), cost (rupees), projectId, siteId }.'],
  ['plant.job.closed', 'A job card was closed (part 17.05): data { jobCardId, docNo, equipmentId, assetCode, classItemId, jobType, projectId, siteId, breakdownId, breakdownResolved, openedAt, closedAt, downtimeStart, downtimeEnd, downtimeHrs, labourHrs, labourCost, sparesCost, externalCost, totalCost (rupees), vendorId, warranty, plans [codes done], meterAtService }. Equipment cost (17.07) takes the cost; utilisation (17.03) the downtime.'],
  ['plant.pm.overdue', 'A planned service is overdue (part 17.05): data { statusId, planId, plan, task, critical, equipmentId, assetCode, projectId, siteId, nextDueMeter, nextDueDate }.'],
  ['plant.hire.agreement_approved', 'A hire agreement (hire-in, hire-out or internal) was approved (part 17.06): data { agreementId, docNo, direction, equipmentId, assetCode, classItemId, partnerId, projectId, rateBasis, rate (rupees), minGuaranteeHrs, fuelIncluded, operatorIncluded, from, to, monthlyValue (rupees) }.'],
  ['plant.hire.bill_certified', 'A hire-in bill computed from verified logs was certified (part 17.06): data { billId, docNo, agreementId, agreementNo, direction, equipmentId, assetCode, partnerId, projectId, periodFrom, periodTo, workingHrs, billableHrs, hireAmount, mobAmount, fuelRecovery, gstAmount, amount (rupees), disputeHrs }. Invoice matching (22.06) takes it.'],
  ['plant.hire.invoice_ready', 'A hire-out bill was certified and can be invoiced with GST (part 17.06): same data as plant.hire.bill_certified. Receivables (23.05) take it.'],
  ['plant.hire.internal_charged', 'An internal hire charge was certified (part 17.06): same data as plant.hire.bill_certified. Project cost (14.07) takes the cost; the plant cost centre the income.'],
  ['plant.cost.rate_published', 'The monthly cost of a machine was closed into a snapshot (part 17.07): data { equipmentId, assetCode, classItemId, projectId, period, owningCost, operatingCost, totalCost (rupees), hours, costPerHour (rupees), costPerKm }. Internal hire (17.06) and project cost (14.07) take the rates.'],
  ['plant.cost.posted', 'A cost of a machine reached the project cost (PACK-25, ff.plant.pack25): data { projectId, sourceType, sourceId, docRef, date, lines [{ lineId repair|downtime, resourceType, qty, amount (rupees), description }], downtimeRate, downtimeHrs }. The budget ledger (12.03) records it as an actual.'],
  ['plant.equipment.disposal_recommended', 'A disposal recommendation was approved by the plant manager, the CFO and the director (part 17.07): data { recommendationId, docNo, equipmentId, assetCode, classItemId, projectId, reason, flags, ageYears, purchaseValue, repairCost, estimatedValue (rupees) }. Fixed assets (23.09) take it.'],
  ['plant.rp.plan_approved', 'A cross-project resource plan was approved (part 17.08): data { planId, docNo, name, projects [ids], actions, requests [ids], shortageBefore, shortageAfter }.'],
  ['plant.rp.request_raised', 'An approved resource plan asks another module to act (part 17.08): data { requestId, planId, planNo, actionNo, kind (MOVE|HIRE|HIRE_IN), targetModule (DEPLOYMENT 07.03|HIRING 07.02|REQUISITION 17.02|ALLOCATION 17.02), resourceType, resource, qty, fromProjectId, toProjectId, fromWeek, toWeek, needsAccommodation }. The owning module creates its own document; nothing is changed here.'],
  ['plant.certificate.expired', 'A statutory certificate expired and the machine can no longer be allocated or logged (part 17.01): data { equipmentId, assetCode, docType, validUntil }.'],
]) eventTypes.define({ type, version: 1, schema, owner: 'plant', description });

integrityRegistry.register({
  statuses: { plt_equipment: Object.keys(EQUIP_STATUS), plt_requisitions: Object.keys(REQ_STATUS), plt_allocations: Object.keys(REQ_STATUS), plt_logs: Object.keys(REQ_STATUS), plt_fuel_issues: Object.keys(REQ_STATUS), plt_job_cards: Object.keys(REQ_STATUS), plt_hire_agreements: Object.keys(REQ_STATUS), plt_hire_bills: Object.keys(REQ_STATUS), plt_disposal_recs: Object.keys(REQ_STATUS), rp_plans: Object.keys(REQ_STATUS) }, uniqueKeys: [{ table: 'rp_plans', columns: ['company_id', 'doc_no'] }, { table: 'plt_disposal_recs', columns: ['company_id', 'doc_no'] }, { table: 'plt_hire_agreements', columns: ['company_id', 'doc_no'] }, { table: 'plt_hire_bills', columns: ['company_id', 'doc_no'] }, { table: 'plt_job_cards', columns: ['company_id', 'doc_no'] }, { table: 'plt_pm_plans', columns: ['company_id', 'code'] }, { table: 'plt_fuel_issues', columns: ['company_id', 'doc_no'] }, { table: 'plt_fuel_tanks', columns: ['company_id', 'code'] }, { table: 'plt_fuel_anomalies', columns: ['company_id', 'doc_no'] }, { table: 'plt_logs', columns: ['company_id', 'doc_no'] }, { table: 'plt_breakdowns', columns: ['company_id', 'doc_no'] }, { table: 'plt_requisitions', columns: ['company_id', 'doc_no'] }, { table: 'plt_allocations', columns: ['company_id', 'doc_no'] }, { table: 'plt_equipment', columns: ['company_id', 'doc_no'] }, { table: 'plt_equipment', columns: ['company_id', 'asset_code'] }],
});

export const plant = {
  code: 'plant',
  name: 'Plant, Machinery & Equipment',
  routePrefix: '/api/v1/plant',
  ownerPart: '17.01',
  status: 'Equipment and vehicle register (owned, hired, subcontractor) with approval, documents and statutory certificates with expiry alerts, status and location, history timeline, QR tag, fleet import and the plant dashboard. A mandatory certificate that is missing or has expired blocks allocation and logging.',
  tables: ['plt_equipment', 'plt_documents', 'plt_timeline', 'plt_requisitions', 'plt_allocations', 'plt_operator_assignments', 'plt_logs', 'plt_breakdowns', 'plt_fuel_tanks', 'plt_fuel_receipts', 'plt_fuel_issues', 'plt_fuel_dips', 'plt_fuel_anomalies', 'plt_pm_plans', 'plt_pm_status', 'plt_job_cards', 'plt_job_spares', 'plt_hire_agreements', 'plt_hire_bills', 'plt_cost_items', 'plt_cost_snapshots', 'plt_telematics', 'plt_disposal_recs', 'rp_demand', 'rp_supply', 'rp_plans', 'rp_requests'],
  resources: ['equipment', 'documents', 'dashboard', 'requisitions', 'allocations', 'operators', 'availability', 'gantt', 'logs', 'breakdowns', 'utilisation', 'issues', 'fuel', 'job-cards', 'pm', 'maintenance', 'hire-agreements', 'hire-bills', 'hire', 'fleet', 'telematics', 'disposal-recs', 'capacity', 'resource-plans'],
  mount(api, { db, config: appConfig }) {
    if (!mountSql.get(db, 'sqlite_master.select')) return;
    const flags = createFlagService({ db, environment: appConfig.environment }); const base = createBase({ db }); const svc = createPlantService({ db, base, flags }); const alloc = createAllocService({ db, base, flags, equipment: svc, training: () => trainingOf(db) });
    const logsvc = createLogService({ db, base, flags, equipment: svc, alloc }); const fuelsvc = createFuelService({ db, base, flags, equipment: svc, logsvc }); const maintsvc = createMaintService({ db, base, flags, equipment: svc, logsvc, inv: () => invOf(db) }); const hiresvc = createHireService({ db, base, flags, maint: maintsvc }); const fleetsvc = createFleetService({ db, base, flags, logsvc, maintsvc, hiresvc }); const capsvc = createCapacityService({ db, base, flags }); services.set(db, { svc, alloc, logsvc, fuelsvc, maintsvc, hiresvc, fleetsvc, capsvc, rpDecide: capsvc.plans.decide, disposalDecide: fleetsvc.disposals.decide, agrDecide: hiresvc.agreements.decide, billDecide: hiresvc.bills.decide, jobDecide: maintsvc.jobs.decide, flags, base, issueDecide: fuelsvc.issues.decide, anomalyDecide: fuelsvc.anomalies.decide, equipmentDecide: svc.equipment.decide, reqDecide: alloc.requisitions.decide, allocDecide: alloc.allocations.decide, logDecide: logsvc.logs.decide });
    listExports.register('plant.logs', { source: (actor, req) => { base.need(actor, 'plant.log.export', 'export equipment logs'); return logsvc.logs.list(actor, { ...req, page: 1, pageSize: 100 }); }, hidden: () => [] });
    listExports.register('plant.requisitions', { source: (actor, req) => { base.need(actor, 'plant.requisition.export', 'export requisitions'); return alloc.requisitions.list(actor, { ...req, page: 1, pageSize: 100 }); }, hidden: () => [] });
    listExports.register('plant.allocations', { source: (actor, req) => { base.need(actor, 'plant.allocation.export', 'export allocations'); return alloc.allocations.list(actor, { ...req, page: 1, pageSize: 100 }); }, hidden: () => [] });
    listExports.register('plant.equipment', { source: (actor, req) => { base.need(actor, 'plant.equipment.export', 'export the equipment register'); return svc.equipment.list(actor, { ...req, page: 1, pageSize: 100 }); }, hidden: () => [] });
    listExports.register('plant.fuel_issues', { source: (actor, req) => { base.need(actor, 'plant.issue.export', 'export fuel issues'); return fuelsvc.issues.list(actor, { ...req, page: 1, pageSize: 100 }); }, hidden: () => [] });
    listExports.register('plant.job_cards', { source: (actor, req) => { base.need(actor, 'plant.job_card.export', 'export job cards'); return maintsvc.jobs.list(actor, { ...req, page: 1, pageSize: 100 }); }, hidden: () => [] });
    listExports.register('plant.hire_agreements', { source: (actor, req) => { base.need(actor, 'plant.hire_agreement.export', 'export hire agreements'); return hiresvc.agreements.list(actor, { ...req, page: 1, pageSize: 100 }); }, hidden: () => [] });
    const runtime = runtimeOf(db);
    runtime?.bus?.subscribe('fin.asset.disposed', (e) => { svc.equipment.onFinanceDisposal(e); }, { consumer: 'plant.fa_disposal' }); // D-741
    runtime?.jobs?.register('plant.capacity_refresh', (ctx) => { let n = 0; for (const c of mountSql.all(db, 'org_companies.select')) n += capsvc.sweep(c.id).shortages; ctx.log(`Snapshot rebuilt; ${n} shortage(s) ahead told`); return { shortages: n }; }, { maxAttempts: 2, description: 'The demand and supply snapshot of manpower and plant, and the shortages in the next weeks' });
    runtime?.scheduler?.define({ code: 'plant.capacity_refresh_night', cron: '45 20 * * *', jobType: 'plant.capacity_refresh', description: 'Every night 02:15 India time: the capacity snapshot is rebuilt and shortages are told' });
    runtime?.jobs?.register('plant.hire_expiry', (ctx) => { let told = 0; for (const c of mountSql.all(db, 'org_companies.select')) told += hiresvc.sweep(c.id).told; ctx.log(`Told about ${told} hire agreement(s) ending soon`); return { told }; }, { maxAttempts: 2, description: 'Hire agreements that end soon, told to the plant and procurement managers' });
    runtime?.scheduler?.define({ code: 'plant.hire_expiry_morning', cron: '15 3 * * *', jobType: 'plant.hire_expiry', description: 'Every morning 08:45 India time: hire agreements that end soon are told' });
    runtime?.jobs?.register('plant.pm_sweep', (ctx) => { let told = 0; for (const c of mountSql.all(db, 'org_companies.select')) told += maintsvc.sweep(c.id).told; ctx.log(`Told about ${told} service(s) due or overdue`); return { told }; }, { maxAttempts: 2, description: 'Planned services that are due or overdue, told to the plant supervisors and managers' });
    runtime?.scheduler?.define({ code: 'plant.pm_sweep_morning', cron: '45 2 * * *', jobType: 'plant.pm_sweep', description: 'Every morning 08:15 India time: planned services due or overdue are told and announced' });
    runtime?.jobs?.register('plant.fuel_sweep', (ctx) => { let raised = 0; let missing = 0; for (const c of mountSql.all(db, 'org_companies.select')) { const r = fuelsvc.sweep(c.id); raised += r.raised; missing += r.dipsMissing; } ctx.log(`Raised ${raised} anomaly(ies); ${missing} tank(s) without a dip`); return { raised, missing }; }, { maxAttempts: 2, description: 'Fuel rules that need the day to be over: issues to machines not logged as working, fuel in the log against fuel issued, tanks without a dip' });
    runtime?.scheduler?.define({ code: 'plant.fuel_sweep_night', cron: '30 19 * * *', jobType: 'plant.fuel_sweep', description: 'Every night 01:00 India time: the fuel detection rules for the days gone by' });
    runtime?.jobs?.register('plant.cert_expiry_daily', (ctx) => { const n = svc.documents.sweep(); ctx.log(`Told about ${n} certificate(s) expired or expiring`); return { told: n }; }, { maxAttempts: 2, description: 'Statutory certificates of equipment that have expired or expire soon' });
    runtime?.scheduler?.define({ code: 'plant.cert_expiry_morning', cron: '0 2 * * *', jobType: 'plant.cert_expiry_daily', description: 'Every morning 07:30 India time: certificates that expired or expire soon are told to the plant managers' });
    api.use('/plant', plantRoutes(svc, { idempotent: idempotency(db), idempotentRequired: idempotency(db, { required: true }), flags, alloc, logsvc, fuelsvc, maintsvc, hiresvc, fleetsvc, capsvc }));
  },
};

const approver = (code, name, role, slaHours, when = null) => ({ code, name, type: 'approval', mode: 'single', approvers: [{ kind: 'role', role }], slaHours, requireAttachment: false, checklist: [], when, notify: [], action: null });
const eqLine = (db, id) => mountSql.get(db, 'plt_equipment.select', id);
workflowTypes.register({
  docType: PLANT_EQUIP_DOC, label: 'Equipment registration', processOwner: 'PLANTMGR', route: (id) => `/plant/equipment?id=${id}`,
  describe(db, companyId, id) { const e = eqLine(db, Number(id)); return e && e.company_id === companyId ? { ref: e.doc_no, title: `${e.doc_no} ${e.asset_code}: ${e.icode} ${e.iname}`, originator: e.requested_by, amount: e.purchase_value, projectId: e.org_project_id ?? undefined, siteId: e.org_site_id ?? undefined } : null; },
  summarise(db, _actor, id) { const e = eqLine(db, Number(id)); if (!e) return null; return { fields: [{ label: 'Asset code', value: e.asset_code }, { label: 'Class', value: `${e.icode} ${e.iname}` }, { label: 'Make / model', value: `${e.make ?? '-'} / ${e.model ?? '-'}` }, { label: 'Registration', value: e.reg_no ?? '-' }, { label: 'Ownership', value: e.ownership }, { label: 'Purchase value', value: String(e.purchase_value / 100) }, { label: 'Fuel norm', value: `${e.fuel_norm / 1000} ${e.fuel_norm_unit === 'L_PER_HOUR' ? 'l/h' : 'km/l'}` }] }; },
  defaultDefinition: { name: 'Equipment registration: the plant manager; an owned asset also accounts (capitalisation)', settings: { resubmit: 'first', distinctApprovers: true }, steps: [approver('PLANTMGR', 'Plant manager', 'PLANTMGR', 24), approver('ACCMGR', 'Accounts manager (capitalisation of an owned asset)', 'ACCMGR', 48, { field: 'needAcc', op: 'eq', value: 'yes' })] },
  hooks: {
    onApproved: (db, { instance, actor }) => plantOf(db)?.equipmentDecide(instance, actor, 'APPROVED'), onRejected: (db, { instance, actor, comment }) => plantOf(db)?.equipmentDecide(instance, actor, 'REJECTED', comment),
    onReturned: (db, { instance, actor, comment }) => plantOf(db)?.equipmentDecide(instance, actor, 'RETURNED', comment), onCancelled: (db, { instance, actor, comment }) => plantOf(db)?.equipmentDecide(instance, actor, 'CANCELLED', comment),
  },
});
objectTypes.register({
  type: 'plt_equipment', label: 'Equipment', permission: 'plant.equipment.view', route: (id) => `/plant/equipment?id=${id}`, attachmentEntity: 'plt_equipment', approvalTarget: 'plt_equipment',
  access(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const e = s.svc.equipment.get(actor, Number(id)); return { companyId: actor.companyId, projectId: e.projectId ?? undefined, siteId: e.siteId ?? undefined, status: e.status }; } catch { return null; } },
  auditEntities: (id) => [{ entity: 'plt_equipment', id }],
  summary(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const e = s.svc.equipment.get(actor, Number(id)); return { label: `${e.assetCode} ${e.class}`, status: e.status }; } catch { return null; } },
  related(db, actor, id) { const s = plantOf(db); if (!s) return []; try { const e = s.svc.equipment.get(actor, Number(id)); return [{ kind: 'equipment class', label: e.class, route: `/mdm/items?id=${e.classItemId}` }, ...(e.ownerPartnerId ? [{ kind: 'owner', label: e.owner, route: `/mdm/partners?id=${e.ownerPartnerId}` }] : [])]; } catch { return []; } },
  search(db, actor, q, limit) { if (!authzOf(db).check(actor, 'plant.equipment.view').allowed) return []; return mountSql.all(db, 'plt_equipment.select2', actor.companyId, `%${q}%`, `%${q}%`, `%${q}%`, limit).filter((x) => authzOf(db).check(actor, 'plant.equipment.view', { companyId: actor.companyId, projectId: x.org_project_id, siteId: x.org_site_id }).allowed).map((x) => x.id); },
  projectRecords(db, companyId, projectId, limit) { return mountSql.all(db, 'plt_equipment.select3', companyId, projectId, limit).map((x) => x.id); },
});
const fileAccess = (table, view, edit, lock) => (db, actor, id) => {
  const r = table === 'plt_equipment' ? mountSql.get(db, 'plt_equipment.select4', Number(id), actor.companyId)
    : mountSql.get(db, 'plt_documents.select', Number(id), actor.companyId);
  if (!r) return null; const a = authzOf(db); const at = (k) => a.check(actor, k, { companyId: r.company_id, projectId: r.pid, siteId: r.sid }).allowed; if (!at(view)) return null;
  return { companyId: r.company_id, projectId: r.pid ?? undefined, siteId: r.sid ?? undefined, canView: true, canEdit: edit.some(at), locked: lock };
};
fileEntities.register({ entity: 'plt_equipment', label: 'Equipment (photographs)', resolve: fileAccess('plt_equipment', 'plant.equipment.view', ['plant.equipment.edit', 'plant.document.manage'], false) });
fileEntities.register({ entity: 'plt_documents', label: 'Equipment certificate (scan)', resolve: fileAccess('plt_documents', 'plant.equipment.view', ['plant.document.manage'], false) });
void EQUIP_STATE;

// ---- requisition and allocation approvals (part 17.02) -------------------------------------------------------------------------------------------------------------------------------------------------------
const rqLine = (db, id) => mountSql.get(db, 'plt_requisitions.select', id);
const hookOf = (fn) => ({ onApproved: (db, { instance, actor }) => plantOf(db)?.[fn](instance, actor, 'APPROVED'), onRejected: (db, { instance, actor, comment }) => plantOf(db)?.[fn](instance, actor, 'REJECTED', comment), onReturned: (db, { instance, actor, comment }) => plantOf(db)?.[fn](instance, actor, 'RETURNED', comment), onCancelled: (db, { instance, actor, comment }) => plantOf(db)?.[fn](instance, actor, 'CANCELLED', comment) });
workflowTypes.register({
  docType: PLANT_REQ_DOC, label: 'Equipment requisition', processOwner: 'PLANTMGR', route: (id) => `/plant/requisitions?id=${id}`,
  describe(db, companyId, id) { const r = rqLine(db, Number(id)); return r && r.company_id === companyId ? { ref: r.doc_no, title: `${r.doc_no} ${r.pcode}: ${r.qty} x ${r.icode} ${r.iname}`, originator: r.requested_by, projectId: r.org_project_id, siteId: r.org_site_id ?? undefined } : null; },
  summarise(db, _actor, id) { const r = rqLine(db, Number(id)); if (!r) return null; return { fields: [{ label: 'Project', value: r.pcode }, { label: 'Class', value: `${r.icode} ${r.iname}` }, { label: 'Capacity', value: r.capacity ?? '-' }, { label: 'Quantity', value: String(r.qty) }, { label: 'Period', value: `${r.from_date} to ${r.to_date}` }, { label: 'Purpose', value: r.purpose }, { label: 'Priority', value: r.priority }] }; },
  defaultDefinition: { name: 'Equipment requisition: the construction manager, then the project manager', settings: { resubmit: 'first', distinctApprovers: true }, steps: [approver('CM', 'Construction manager', 'CM', 24), approver('PM', 'Project manager', 'PM', 48)] }, hooks: hookOf('reqDecide'),
});
const alLine = (db, id) => mountSql.get(db, 'plt_allocations.select', id);
workflowTypes.register({
  docType: PLANT_ALLOC_DOC, label: 'Equipment allocation or transfer', processOwner: 'PLANTMGR', route: (id) => `/plant/allocations?id=${id}`,
  describe(db, companyId, id) { const a = alLine(db, Number(id)); return a && a.company_id === companyId ? { ref: a.doc_no, title: `${a.doc_no} ${a.asset_code} to ${a.pcode}${a.alloc_kind === 'TRANSFER' ? ' (transfer)' : ''}`, originator: a.requested_by, amount: a.estimated_amount, projectId: a.org_project_id, siteId: a.org_site_id ?? undefined } : null; },
  summarise(db, _actor, id) { const a = alLine(db, Number(id)); if (!a) return null; return { fields: [{ label: 'Equipment', value: a.asset_code }, { label: 'To', value: a.pcode }, { label: 'Kind', value: a.alloc_kind === 'TRANSFER' ? 'Transfer' : 'Allocation' }, { label: 'Period', value: `${a.from_date} to ${a.to_date}` }, { label: 'Source', value: a.source === 'OWN' ? 'Own fleet' : 'Hired in' }, { label: 'Internal rate', value: `${a.internal_rate / 100} ${a.charge_basis.toLowerCase()}` }, ...(a.transfer_reason ? [{ label: 'Why moved', value: a.transfer_reason }] : [])] }; },
  defaultDefinition: { name: 'Allocation: the project manager of the project; a transfer between projects also the project manager of the source and the plant manager', settings: { resubmit: 'first', distinctApprovers: true }, steps: [approver('PM_FROM', 'Project manager of the source (transfer between projects)', 'PM', 24, { field: 'needPmFrom', op: 'eq', value: 'yes' }), approver('PM', 'Project manager', 'PM', 48), approver('PLANTMGR', 'Plant manager (transfer between projects)', 'PLANTMGR', 48, { field: 'needPlant', op: 'eq', value: 'yes' })] }, hooks: hookOf('allocDecide'),
});
objectTypes.register({
  type: 'plt_requisition', label: 'Equipment requisition', permission: 'plant.requisition.view', route: (id) => `/plant/requisitions?id=${id}`, attachmentEntity: 'plt_requisition', approvalTarget: 'plt_requisition',
  access(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const r = s.alloc.requisitions.get(actor, Number(id)); return { companyId: actor.companyId, projectId: r.projectId, siteId: r.siteId ?? undefined, status: r.status }; } catch { return null; } },
  auditEntities: (id) => [{ entity: 'plt_requisitions', id }], summary(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const r = s.alloc.requisitions.get(actor, Number(id)); return { label: `${r.docNo} ${r.class}`, status: r.status }; } catch { return null; } },
  related(db, actor, id) { const s = plantOf(db); if (!s) return []; try { const r = s.alloc.requisitions.get(actor, Number(id)); return r.allocations.map((a) => ({ kind: 'allocation', label: `${a.docNo} ${a.assetCode}`, route: `/plant/allocations?id=${a.id}` })); } catch { return []; } },
  search(db, actor, q, limit) { if (!authzOf(db).check(actor, 'plant.requisition.view').allowed) return []; return mountSql.all(db, 'plt_requisitions.select2', actor.companyId, `%${q}%`, `%${q}%`, limit).filter((x) => authzOf(db).check(actor, 'plant.requisition.view', { companyId: actor.companyId, projectId: x.org_project_id, siteId: x.org_site_id }).allowed).map((x) => x.id); },
  projectRecords(db, companyId, projectId, limit) { return mountSql.all(db, 'plt_requisitions.select3', companyId, projectId, limit).map((x) => x.id); },
});
objectTypes.register({
  type: 'plt_allocation', label: 'Equipment allocation', permission: 'plant.allocation.view', route: (id) => `/plant/allocations?id=${id}`, attachmentEntity: 'plt_allocation', approvalTarget: 'plt_allocation',
  access(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const a = s.alloc.allocations.get(actor, Number(id)); return { companyId: actor.companyId, projectId: a.projectId, siteId: a.siteId ?? undefined, status: a.status }; } catch { return null; } },
  auditEntities: (id) => [{ entity: 'plt_allocations', id }], summary(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const a = s.alloc.allocations.get(actor, Number(id)); return { label: `${a.docNo} ${a.assetCode}`, status: a.status }; } catch { return null; } },
  related(db, actor, id) { const s = plantOf(db); if (!s) return []; try { const a = s.alloc.allocations.get(actor, Number(id)); return [{ kind: 'equipment', label: a.assetCode, route: `/plant/equipment?id=${a.equipmentId}` }, ...(a.requisitionId ? [{ kind: 'requisition', label: a.requisition, route: `/plant/requisitions?id=${a.requisitionId}` }] : []), ...(a.transferFromId ? [{ kind: 'transferred from', label: a.transferFrom, route: `/plant/allocations?id=${a.transferFromId}` }] : [])]; } catch { return []; } },
  search(db, actor, q, limit) { if (!authzOf(db).check(actor, 'plant.allocation.view').allowed) return []; return mountSql.all(db, 'plt_allocations.select2', actor.companyId, `%${q}%`, limit).filter((x) => authzOf(db).check(actor, 'plant.allocation.view', { companyId: actor.companyId, projectId: x.org_project_id, siteId: x.org_site_id }).allowed).map((x) => x.id); },
  projectRecords(db, companyId, projectId, limit) { return mountSql.all(db, 'plt_allocations.select3', companyId, projectId, limit).map((x) => x.id); },
});
void PHASE;

// ---- the verification of a log (part 17.03) -------------------------------------------------------------------------------------------------------------------------------------------------------------
const lgLine = (db, id) => mountSql.get(db, 'plt_logs.select', id);
workflowTypes.register({
  docType: PLANT_LOG_DOC, label: 'Equipment log verification', processOwner: 'PMSUP', route: (id) => `/plant/logs?id=${id}`,
  describe(db, companyId, id) { const l = lgLine(db, Number(id)); return l && l.company_id === companyId ? { ref: l.doc_no, title: `${l.doc_no} ${l.asset_code} ${l.log_date} (${l.pcode})`, originator: l.requested_by, projectId: l.org_project_id, siteId: l.org_site_id ?? undefined } : null; },
  summarise(db, _actor, id) { const l = lgLine(db, Number(id)); if (!l) return null; const fl = JSON.parse(l.anomalies_json || '[]'); return { fields: [{ label: 'Equipment', value: l.asset_code }, { label: 'Date / shift', value: `${l.log_date} ${l.shift}` }, { label: 'Operator', value: l.operator_name ?? '-' }, { label: 'Meter start / end', value: `${l.start_meter / 1000} / ${l.end_meter / 1000}` }, { label: 'Working / idle / breakdown h', value: `${l.working_hrs / 1000} / ${l.idle_hrs / 1000} / ${l.breakdown_hrs / 1000}` }, { label: 'Work done', value: `${l.work_qty / 1000} ${l.work_uom ?? ''}` }, { label: 'Fuel (l)', value: String(l.fuel_litres / 1000) }, { label: 'Flags', value: fl.length ? fl.map((f) => f.message).join('; ') : 'none' }, ...(l.anomaly_note ? [{ label: 'Explanation', value: l.anomaly_note }] : []), ...(l.ownership !== 'OWNED' ? [{ label: 'Vendor representative', value: l.vendor_rep ?? 'not signed' }] : [])] }; },
  defaultDefinition: { name: 'Equipment log: the plant supervisor, then the site engineer; hired equipment also the project manager (the vendor signs the log)', settings: { resubmit: 'first', distinctApprovers: true }, steps: [approver('PMSUP', 'Plant supervisor (verification)', 'PMSUP', 24), approver('SE', 'Site engineer', 'SE', 24), approver('PM', 'Project manager (hired equipment)', 'PM', 48, { field: 'needPm', op: 'eq', value: 'yes' })] }, hooks: hookOf('logDecide'),
});
objectTypes.register({
  type: 'plt_log', label: 'Equipment log', permission: 'plant.log.view', route: (id) => `/plant/logs?id=${id}`, attachmentEntity: 'plt_logs', approvalTarget: 'plt_log',
  access(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const l = s.logsvc.logs.get(actor, Number(id)); return { companyId: actor.companyId, projectId: l.projectId, siteId: l.siteId ?? undefined, status: l.status }; } catch { return null; } },
  auditEntities: (id) => [{ entity: 'plt_logs', id }], summary(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const l = s.logsvc.logs.get(actor, Number(id)); return { label: `${l.docNo} ${l.assetCode} ${l.date}`, status: l.status }; } catch { return null; } },
  related(db, actor, id) { const s = plantOf(db); if (!s) return []; try { const l = s.logsvc.logs.get(actor, Number(id)); return [{ kind: 'equipment', label: l.assetCode, route: `/plant/equipment?id=${l.equipmentId}` }, { kind: 'allocation', label: l.allocation, route: `/plant/allocations?id=${l.allocationId}` }, ...(l.wa ? [{ kind: 'work authorisation', label: l.wa, route: `/site/work-authorisations?id=${l.waId}` }] : [])]; } catch { return []; } },
  search(db, actor, q, limit) { if (!authzOf(db).check(actor, 'plant.log.view').allowed) return []; return mountSql.all(db, 'plt_logs.select2', actor.companyId, `%${q}%`, limit).filter((x) => authzOf(db).check(actor, 'plant.log.view', { companyId: actor.companyId, projectId: x.org_project_id, siteId: x.org_site_id }).allowed).map((x) => x.id); },
  projectRecords(db, companyId, projectId, limit) { return mountSql.all(db, 'plt_logs.select3', companyId, projectId, limit).map((x) => x.id); },
});
fileEntities.register({ entity: 'plt_logs', label: 'Equipment log (meter photograph, vendor signature)', resolve: (db, actor, id) => {
  const r = mountSql.get(db, 'plt_logs.select4', Number(id), actor.companyId); if (!r) return null; const a = authzOf(db); const at = (k) => a.check(actor, k, { companyId: r.company_id, projectId: r.pid, siteId: r.sid }).allowed; if (!at('plant.log.view')) return null;
  return { companyId: r.company_id, projectId: r.pid ?? undefined, siteId: r.sid ?? undefined, canView: true, canEdit: at('plant.log.edit') && ['DRAFT', 'RETURNED'].includes(r.status), locked: !['DRAFT', 'RETURNED'].includes(r.status) }; } });

// ---- fuel issue verification and the acceptance of an anomaly (part 17.04) ----------------------------------------------------------------------------------------------------------------------
const fiLine = (db, id) => mountSql.get(db, 'plt_fuel_issues.select', id);
workflowTypes.register({
  docType: PLANT_FUEL_ISSUE_DOC, label: 'Fuel issue verification', processOwner: 'PMSUP', route: (id) => `/plant/fuel-issues?id=${id}`,
  describe(db, companyId, id) { const i = fiLine(db, Number(id)); return i && i.company_id === companyId ? { ref: i.doc_no, title: `${i.doc_no} ${i.asset_code} ${i.litres / 1000} l from ${i.tcode}`, originator: i.requested_by, projectId: i.org_project_id ?? undefined, siteId: i.org_site_id ?? undefined } : null; },
  summarise(db, _actor, id) { const i = fiLine(db, Number(id)); if (!i) return null; const fl = mountSql.all(db, 'plt_fuel_anomalies.select', i.id).map((x) => x.rule_code); return { fields: [{ label: 'Equipment', value: i.asset_code }, { label: 'Tank', value: i.tcode }, { label: 'Issued at', value: i.issue_at.replace('T', ' ') }, { label: 'Litres', value: String(i.litres / 1000) }, { label: 'Meter now / before', value: `${i.meter_reading / 1000} / ${i.prev_meter == null ? '-' : i.prev_meter / 1000}` }, { label: 'Consumption / norm', value: i.consumption == null ? '-' : `${i.consumption / 1000} / ${i.norm == null ? '-' : i.norm / 1000}` }, { label: 'Issued by / received by', value: `${i.issued_by} / ${i.received_by}` }, { label: 'Flags', value: fl.length ? fl.join(', ') : 'none' }] }; },
  defaultDefinition: { name: 'Fuel issue: verified by the plant supervisor (not the person who entered it)', settings: { resubmit: 'first', distinctApprovers: true }, steps: [approver('PMSUP', 'Plant supervisor (verification)', 'PMSUP', 24)] }, hooks: hookOf('issueDecide'),
});
const faLine = (db, id) => mountSql.get(db, 'plt_fuel_anomalies.select2', id);
workflowTypes.register({
  docType: PLANT_FUEL_ANOMALY_DOC, label: 'Fuel anomaly acceptance', processOwner: 'PM', route: (id) => `/plant/fuel-anomalies?id=${id}`,
  describe(db, companyId, id) { const a = faLine(db, Number(id)); return a && a.company_id === companyId ? { ref: a.doc_no, title: `${a.doc_no} ${a.rule_code} ${a.asset_code ?? a.tcode ?? ''}`, originator: a.explained_by, projectId: a.org_project_id ?? undefined, siteId: a.org_site_id ?? undefined } : null; },
  summarise(db, _actor, id) { const a = faLine(db, Number(id)); if (!a) return null; return { fields: [{ label: 'Rule', value: a.rule_code }, { label: 'Equipment / tank', value: a.asset_code ?? a.tcode ?? '-' }, { label: 'Detected on', value: a.detected_on }, { label: 'Litres at risk', value: String(a.litres_at_risk / 1000) }, { label: 'Reason', value: a.reason_code ?? '-' }, { label: 'Explanation', value: a.explanation ?? '-' }, { label: 'Explained by', value: a.explained_by ?? '-' }] }; },
  defaultDefinition: { name: 'Fuel anomaly acceptance: the plant supervisor, then the project manager', settings: { resubmit: 'first', distinctApprovers: true }, steps: [approver('PMSUP', 'Plant supervisor', 'PMSUP', 24), approver('PM', 'Project manager', 'PM', 48)] }, hooks: hookOf('anomalyDecide'),
});
objectTypes.register({
  type: 'plt_fuel_issue', label: 'Fuel issue', permission: 'plant.issue.view', route: (id) => `/plant/fuel-issues?id=${id}`, attachmentEntity: 'plt_fuel_issues', approvalTarget: 'plt_fuel_issue',
  access(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const i = s.fuelsvc.issues.get(actor, Number(id)); return { companyId: actor.companyId, projectId: i.projectId ?? undefined, siteId: i.siteId ?? undefined, status: i.status }; } catch { return null; } },
  auditEntities: (id) => [{ entity: 'plt_fuel_issues', id }], summary(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const i = s.fuelsvc.issues.get(actor, Number(id)); return { label: `${i.docNo} ${i.assetCode} ${i.litres} l`, status: i.status }; } catch { return null; } },
  related(db, actor, id) { const s = plantOf(db); if (!s) return []; try { const i = s.fuelsvc.issues.get(actor, Number(id)); return [{ kind: 'equipment', label: i.assetCode, route: `/plant/equipment?id=${i.equipmentId}` }, ...i.anomalies.map((a) => ({ kind: 'anomaly', label: a.docNo, route: `/plant/fuel-anomalies?id=${a.id}` }))]; } catch { return []; } },
  search(db, actor, q, limit) { if (!authzOf(db).check(actor, 'plant.issue.view').allowed) return []; return mountSql.all(db, 'plt_fuel_issues.select2', actor.companyId, `%${q}%`, limit).filter((x) => authzOf(db).check(actor, 'plant.issue.view', { companyId: actor.companyId, projectId: x.org_project_id, siteId: x.org_site_id }).allowed).map((x) => x.id); },
  projectRecords(db, companyId, projectId, limit) { return mountSql.all(db, 'plt_fuel_issues.select3', companyId, projectId, limit).map((x) => x.id); },
});
fileEntities.register({ entity: 'plt_fuel_issues', label: 'Fuel issue (meter and pump photograph)', resolve: (db, actor, id) => {
  const r = mountSql.get(db, 'plt_fuel_issues.select4', Number(id), actor.companyId); if (!r) return null; const a = authzOf(db); const at = (k) => a.check(actor, k, { companyId: r.company_id, projectId: r.pid, siteId: r.sid }).allowed; if (!at('plant.issue.view')) return null;
  return { companyId: r.company_id, projectId: r.pid ?? undefined, siteId: r.sid ?? undefined, canView: true, canEdit: at('plant.issue.edit') && ['DRAFT', 'RETURNED'].includes(r.status), locked: !['DRAFT', 'RETURNED'].includes(r.status) }; } });
fileEntities.register({ entity: 'plt_fuel_dips', label: 'Tank dip (photograph)', resolve: (db, actor, id) => {
  const r = mountSql.get(db, 'plt_fuel_dips.select', Number(id), actor.companyId); if (!r) return null; const a = authzOf(db); const at = (k) => a.check(actor, k, { companyId: r.company_id, projectId: r.pid, siteId: r.sid }).allowed; if (!at('plant.fuel.dip') && !at('plant.fuel.report')) return null;
  return { companyId: r.company_id, projectId: r.pid ?? undefined, siteId: r.sid ?? undefined, canView: true, canEdit: at('plant.fuel.dip'), locked: false }; } });

// ---- the job card (part 17.05) --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
const jcLine = (db, id) => mountSql.get(db, 'plt_job_cards.select', id);
workflowTypes.register({
  docType: PLANT_JOB_DOC, label: 'Maintenance job card', processOwner: 'PMSUP', route: (id) => `/plant/job-cards?id=${id}`,
  describe(db, companyId, id) { const j = jcLine(db, Number(id)); return j && j.company_id === companyId ? { ref: j.doc_no, title: `${j.doc_no} ${j.asset_code} ${j.job_type === 'PREVENTIVE' ? 'service' : 'breakdown'}`, originator: j.requested_by, amount: j.external_cost, projectId: j.org_project_id ?? undefined, siteId: j.org_site_id ?? undefined } : null; },
  summarise(db, _actor, id) { const j = jcLine(db, Number(id)); if (!j) return null; return { fields: [{ label: 'Equipment', value: j.asset_code }, { label: 'Type', value: j.job_type }, { label: 'Complaint', value: j.complaint }, { label: 'Diagnosis', value: j.diagnosis ?? '-' }, { label: 'Mechanic', value: j.mechanic ?? '-' }, { label: 'Labour (h)', value: String(j.labour_hrs / 1000) }, { label: 'External repair (Rs)', value: String(j.external_cost / 100) }, { label: 'Reference', value: j.external_ref ?? '-' }] }; },
  defaultDefinition: { name: 'Job card: another plant supervisor; an external repair above Rs 50,000 also the plant manager', settings: { resubmit: 'first', distinctApprovers: true }, steps: [approver('PMSUP', 'Plant supervisor', 'PMSUP', 24), approver('PLANTMGR', 'Plant manager (external repair above the limit)', 'PLANTMGR', 48, { field: 'needPlant', op: 'eq', value: 'yes' })] }, hooks: hookOf('jobDecide'),
});
objectTypes.register({
  type: 'plt_job_card', label: 'Job card', permission: 'plant.job_card.view', route: (id) => `/plant/job-cards?id=${id}`, attachmentEntity: 'plt_job_cards', approvalTarget: 'plt_job_card',
  access(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const j = s.maintsvc.jobs.get(actor, Number(id)); return { companyId: actor.companyId, projectId: j.projectId ?? undefined, siteId: j.siteId ?? undefined, status: j.status }; } catch { return null; } },
  auditEntities: (id) => [{ entity: 'plt_job_cards', id }], summary(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const j = s.maintsvc.jobs.get(actor, Number(id)); return { label: `${j.docNo} ${j.assetCode} ${j.typeLabel}`, status: j.status }; } catch { return null; } },
  related(db, actor, id) { const s = plantOf(db); if (!s) return []; try { const j = s.maintsvc.jobs.get(actor, Number(id)); return [{ kind: 'equipment', label: j.assetCode, route: `/plant/equipment?id=${j.equipmentId}` }, ...(j.breakdown ? [{ kind: 'breakdown', label: j.breakdown, route: `/plant/logs?tab=breakdowns&bd=${j.breakdownId}` }] : [])]; } catch { return []; } },
  search(db, actor, q, limit) { if (!authzOf(db).check(actor, 'plant.job_card.view').allowed) return []; return mountSql.all(db, 'plt_job_cards.select2', actor.companyId, `%${q}%`, limit).filter((x) => authzOf(db).check(actor, 'plant.job_card.view', { companyId: actor.companyId, projectId: x.org_project_id, siteId: x.org_site_id }).allowed).map((x) => x.id); },
  projectRecords(db, companyId, projectId, limit) { return mountSql.all(db, 'plt_job_cards.select3', companyId, projectId, limit).map((x) => x.id); },
});
fileEntities.register({ entity: 'plt_job_cards', label: 'Job card (photographs, vendor invoice, report)', resolve: (db, actor, id) => {
  const r = mountSql.get(db, 'plt_job_cards.select4', Number(id), actor.companyId); if (!r) return null; const a = authzOf(db); const at = (k) => a.check(actor, k, { companyId: r.company_id, projectId: r.pid, siteId: r.sid }).allowed; if (!at('plant.job_card.view')) return null;
  return { companyId: r.company_id, projectId: r.pid ?? undefined, siteId: r.sid ?? undefined, canView: true, canEdit: at('plant.job_card.edit') || at('plant.job_card.work'), locked: ['CANCELLED', 'REJECTED'].includes(r.status) }; } });

// ---- hire agreements and bills (part 17.06) ----------------------------------------------------------------------------------------------------------------------------------------------------------------
const haLine = (db, id) => mountSql.get(db, 'plt_hire_agreements.select', id);
workflowTypes.register({
  docType: PLANT_HIRE_AGR_DOC, label: 'Hire agreement', processOwner: 'PLANTMGR', route: (id) => `/plant/hire-agreements?id=${id}`,
  describe(db, companyId, id) { const a = haLine(db, Number(id)); return a && a.company_id === companyId ? { ref: a.doc_no, title: `${a.doc_no} ${a.asset_code} ${a.direction}`, originator: a.requested_by, amount: a.monthly_value, projectId: a.org_project_id ?? undefined, siteId: a.org_site_id ?? undefined } : null; },
  summarise(db, _actor, id) { const a = haLine(db, Number(id)); if (!a) return null; return { fields: [{ label: 'Equipment', value: a.asset_code }, { label: 'Direction', value: a.direction }, { label: 'Rate (Rs)', value: `${a.hire_rate / 100} per ${a.charge_basis.toLowerCase()}` }, { label: 'Minimum guarantee (h a month)', value: String(a.min_guarantee / 1000) }, { label: 'Idle / breakdown', value: `${a.idle_rule} / ${a.breakdown_rule}` }, { label: 'Period', value: `${a.from_date} to ${a.to_date}` }, { label: 'Value a month (Rs)', value: String(a.monthly_value / 100) }] }; },
  defaultDefinition: { name: 'Hire agreement: plant supervisor, project manager; above Rs 5 lakh a month also the plant manager', settings: { resubmit: 'first', distinctApprovers: true }, steps: [approver('PMSUP', 'Plant supervisor', 'PMSUP', 24), approver('PM', 'Project manager', 'PM', 48), approver('PLANTMGR', 'Plant manager (above the monthly limit)', 'PLANTMGR', 48, { field: 'needPlant', op: 'eq', value: 'yes' })] }, hooks: hookOf('agrDecide'),
});
const hbLine = (db, id) => mountSql.get(db, 'plt_hire_bills.select', id);
workflowTypes.register({
  docType: PLANT_HIRE_BILL_DOC, label: 'Hire bill certification', processOwner: 'PMSUP', route: (id) => `/plant/hire-agreements?bill=${id}`,
  describe(db, companyId, id) { const b = hbLine(db, Number(id)); return b && b.company_id === companyId ? { ref: b.doc_no, title: `${b.doc_no} ${b.asset_code} ${b.period_from} to ${b.period_to}`, originator: b.requested_by, amount: b.amount, projectId: b.pid ?? undefined, siteId: b.sid ?? undefined } : null; },
  summarise(db, _actor, id) { const b = hbLine(db, Number(id)); if (!b) return null; return { fields: [{ label: 'Equipment', value: b.asset_code }, { label: 'Agreement', value: b.agr }, { label: 'Period', value: `${b.period_from} to ${b.period_to}` }, { label: 'Working / breakdown (h)', value: `${b.working_hrs / 1000} / ${b.breakdown_hrs / 1000}` }, { label: 'Guarantee / billable (h)', value: `${b.guarantee_hrs / 1000} / ${b.billable_hrs / 1000}` }, ...(b.dispute_hrs ? [{ label: 'Dispute (h)', value: `${b.dispute_hrs / 1000}: ${b.dispute_reason}` }] : []), { label: 'Amount (Rs)', value: String(b.amount / 100) }] }; },
  defaultDefinition: { name: 'Hire bill: plant supervisor, then the project manager', settings: { resubmit: 'first', distinctApprovers: true }, steps: [approver('PMSUP', 'Plant supervisor', 'PMSUP', 24), approver('PM', 'Project manager', 'PM', 48)] }, hooks: hookOf('billDecide'),
});
for (const [type, table, label, perm, route, srch] of /** @type {any[][]} */ ([['plt_hire_agreement', 'plt_hire_agreements', 'Hire agreement', 'plant.hire_agreement.view', (id) => `/plant/hire-agreements?id=${id}`, 'agreements'], ['plt_hire_bill', 'plt_hire_bills', 'Hire bill', 'plant.hire_bill.view', (id) => `/plant/hire-agreements?bill=${id}`, 'bills']])) {
  objectTypes.register({ type, label, permission: perm, route, attachmentEntity: table, approvalTarget: type,
    access(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const x = s.hiresvc[srch].get(actor, Number(id)); return { companyId: actor.companyId, projectId: x.projectId ?? undefined, siteId: x.siteId ?? undefined, status: x.status }; } catch { return null; } },
    auditEntities: (id) => [{ entity: table, id }], summary(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const x = s.hiresvc[srch].get(actor, Number(id)); return { label: `${x.docNo} ${x.assetCode}`, status: x.status }; } catch { return null; } },
    related() { return []; },
    search(db, actor, q, limit) { if (!authzOf(db).check(actor, perm).allowed) return []; return records.idsLike(db, table, 'doc_no', actor.companyId, `%${q}%`, limit).map((x) => x.id); },
    projectRecords() { return []; },
  });
}

// ---- the disposal recommendation (part 17.07) --------------------------------------------------------------------------------------------------------------------------------------------------------------------
const drLine = (db, id) => mountSql.get(db, 'plt_disposal_recs.select', id);
workflowTypes.register({
  docType: PLANT_DISPOSAL_DOC, label: 'Equipment disposal recommendation', processOwner: 'PLANTMGR', route: (id) => `/plant/replacement?id=${id}`,
  describe(db, companyId, id) { const d = drLine(db, Number(id)); return d && d.company_id === companyId ? { ref: d.doc_no, title: `${d.doc_no} ${d.asset_code}: ${d.reason}`.slice(0, 200), originator: d.requested_by, amount: d.est_value, projectId: d.pid ?? undefined, siteId: d.sid ?? undefined } : null; },
  summarise(db, _actor, id) { const d = drLine(db, Number(id)); if (!d) return null; return { fields: [{ label: 'Equipment', value: d.asset_code }, { label: 'Reason', value: d.reason }, { label: 'Flags', value: JSON.parse(d.flags_json).join(', ') || '-' }, { label: 'Age (years)', value: String(d.age_years ?? '-') }, { label: 'Purchase value (Rs)', value: String(d.purchase_value / 100) }, { label: 'Repair cost to date (Rs)', value: String(d.repair_cost / 100) }, { label: 'Utilisation (%)', value: d.utilisation_bp == null ? '-' : String(d.utilisation_bp / 100) }, { label: 'Estimated value (Rs)', value: String(d.est_value / 100) }] }; },
  defaultDefinition: { name: 'Disposal recommendation: plant manager, CFO, director', settings: { resubmit: 'first', distinctApprovers: true }, steps: [approver('PLANTMGR', 'Plant manager', 'PLANTMGR', 48), approver('CFO', 'Chief financial officer', 'CFO', 72), approver('DIR', 'Director', 'DIR', 96)] }, hooks: hookOf('disposalDecide'),
});
objectTypes.register({
  type: 'plt_disposal_rec', label: 'Disposal recommendation', permission: 'plant.disposal_rec.view', route: (id) => `/plant/replacement?id=${id}`, attachmentEntity: 'plt_disposal_recs', approvalTarget: 'plt_disposal_rec',
  access(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const x = s.fleetsvc.disposals.get(actor, Number(id)); return { companyId: actor.companyId, projectId: x.projectId ?? undefined, status: x.status }; } catch { return null; } },
  auditEntities: (id) => [{ entity: 'plt_disposal_recs', id }], summary(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const x = s.fleetsvc.disposals.get(actor, Number(id)); return { label: `${x.docNo} ${x.assetCode}`, status: x.status }; } catch { return null; } },
  related() { return []; }, search(db, actor, q, limit) { if (!authzOf(db).check(actor, 'plant.disposal_rec.view').allowed) return []; return mountSql.all(db, 'plt_disposal_recs.select2', actor.companyId, `%${q}%`, limit).map((x) => x.id); }, projectRecords() { return []; },
});

// ---- the cross-project resource plan (part 17.08) ---------------------------------------------------------------------------------------------------------------------------------------------------------------
const rpLine = (db, id) => mountSql.get(db, 'rp_plans.select', id);
workflowTypes.register({
  docType: PLANT_RP_DOC, label: 'Cross-project resource plan', processOwner: 'PCMGR', route: (id) => `/plant/resource-plans?id=${id}`,
  describe(db, companyId, id) { const r = rpLine(db, Number(id)); return r && r.company_id === companyId ? { ref: r.doc_no, title: `${r.doc_no} ${r.name}`, originator: r.requested_by, projectId: (JSON.parse(r.scenario_json).actions[0]?.toProjectId) ?? undefined } : null; },
  summarise(db, _actor, id) { const r = rpLine(db, Number(id)); if (!r) return null; const sc = JSON.parse(r.scenario_json); return { fields: [{ label: 'Plan', value: r.name }, { label: 'Actions', value: sc.actions.map((a, i) => `${i + 1}. ${a.kind} ${a.qty} ${a.key} to ${a.toProjectId}${a.fromProjectId ? ` from ${a.fromProjectId}` : ''}, ${a.weekFrom} to ${a.weekTo}`).join('; ') }, { label: 'Shortage before / after', value: sc.evaluated ? `${sc.evaluated.before.shortage} / ${sc.evaluated.after.shortage}` : '-' }, { label: 'Warnings', value: sc.evaluated?.warnings.map((w) => w.message).join('; ') || 'none' }] }; },
  defaultDefinition: { name: 'Resource plan: project controls manager, the project directors involved, the director', settings: { resubmit: 'first', distinctApprovers: true }, steps: [approver('PCMGR', 'Project controls manager', 'PCMGR', 48), approver('PD', 'Project director (receiving project)', 'PD', 48), approver('PD_FROM', 'Project director (project the resource leaves)', 'PD', 48, { field: 'needPdFrom', op: 'eq', value: 'yes' }), approver('DIR', 'Director', 'DIR', 96)] }, hooks: hookOf('rpDecide'),
});
objectTypes.register({
  type: 'rp_plan', label: 'Resource plan', permission: 'plant.resource_plan.view', route: (id) => `/plant/resource-plans?id=${id}`, attachmentEntity: 'rp_plans', approvalTarget: 'rp_plan',
  access(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const x = s.capsvc.plans.get(actor, Number(id)); return { companyId: actor.companyId, status: x.status }; } catch { return null; } },
  auditEntities: (id) => [{ entity: 'rp_plans', id }], summary(db, actor, id) { const s = plantOf(db); if (!s) return null; try { const x = s.capsvc.plans.get(actor, Number(id)); return { label: `${x.docNo} ${x.name}`, status: x.status }; } catch { return null; } },
  related() { return []; }, search(db, actor, q, limit) { if (!authzOf(db).check(actor, 'plant.resource_plan.view').allowed) return []; return mountSql.all(db, 'rp_plans.select2', actor.companyId, `%${q}%`, `%${q}%`, limit).map((x) => x.id); }, projectRecords() { return []; },
});
