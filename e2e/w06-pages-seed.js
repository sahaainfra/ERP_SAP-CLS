import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { api, company } from './cls-page-helpers.js';
import { enggDocsSeed } from './engg-docs-seed.js';

// Synthetic data for the CLS checks of P351-P370 (parts 11.04, 11.05, 12.01-12.04, 13.01). The recipes are those of e2e/epc.spec.js, letters.spec.js, budget.spec.js, budget-changes.spec.js,
// budget-check.spec.js, dept-budget.spec.js and plan.spec.js; every figure on the pages is worked out by the server from these.
const day = (n) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const open = () => { const db = new DatabaseSync('data/e2e.sqlite'); db.exec('PRAGMA busy_timeout = 8000;'); return db; };
const person = (db, c, user, roles, name) => db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, user, name, JSON.stringify(roles), `${user}@example.com`);
async function decide(request, c, roles, user, instanceId, action = 'approve') {
  const task = (await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
  if (!task) throw new Error(`${user} has no task of instance ${instanceId}`);
  await api(request, c, roles, user, 'post', `/workflow/tasks/${task.id}/act`, { action, comment: 'checked' });
}

/** Correspondence and vendor documents, on top of enggDocsSeed (the ring road; the vendor document "GA drawing of the cooling water pump" from Kirloskar Pumps on PO-2001, overdue).
 * Letters of the ring road: an inward instruction "Accelerate the deck slab of span 3" from Mehta Associates, its reply due 2 days ago (overdue), assigned to the site engineer; an outward draft
 * "Reply on the deck slab programme" answering it, drafted by document control. A time bar "Notice of delay for the late pier drawings" (clause 20.1, event 20 days ago, 28 days: 8 days left).
 * The vendor document received by design and waiting for its review code. */
export async function lettersSeed(request, code) {
  const g = await enggDocsSeed(request, code);
  const { c, U, id } = g;
  const as = (role, user) => (m, p, d) => api(request, c, role, U(user), m, p, d);
  const DOC = as('DOC', 'doc1'); const PM = as('PM', 'pm'); const DES = as('DESIGN', 'des');
  const inward = await DOC('post', '/engg/letters', { projectId: id, direction: 'IN', theirRef: 'ME/RR2/2026/118', letterDate: day(-9), party: 'Mehta Associates (engineer)', subject: 'Accelerate the deck slab of span 3', category: 'INSTRUCTION', clauseRef: '8.6', responseDue: day(-2), assignedTo: U('se'), tags: 'deck, programme' });
  const outward = await DOC('post', '/engg/letters', { projectId: id, direction: 'OUT', letterDate: day(0), party: 'Mehta Associates (engineer)', subject: 'Reply on the deck slab programme', category: 'OTHER', bodyText: 'We refer to your instruction and confirm that the deck slab of span 3 will be cast in two pours.', parentLetterId: inward.id });
  const bar = await PM('post', '/engg/time-bars', { projectId: id, description: 'Notice of delay for the late pier drawings', clauseRef: '20.1', eventDate: day(-20), limitDays: 28, ownerUser: U('pm') });
  await DES('post', `/engg/vdr-items/${g.vdr}/receive`, {});
  return { ...g, inward: inward.id, inwardNo: inward.letterNo ?? null, outward: outward.id, bar: bar.id, barNo: bar.barNo };
}

/** A project's budget and its control, and head office's department budgets (parts 12.01-12.04).
 * Project "Alpha towers" (contract 1,00,00,00,000) with the signed-off baseline pack and the contract BOQ of budget.spec.js: budget v1 generated, phased on an S-curve and approved by the project control
 * manager, the project manager and the project director (6,64,200.00); a revision "Cement price rise" (+20,000 on the cement line) a draft of the project manager. Project "Beta bridge" with its own
 * baseline and no budget yet, to generate one. A purchase order of 1,00,000 and a goods receipt of 40,000 on W2 material (the ledger). A budget check setting (warn at the PO stage) in force and another
 * (block at the WO stage) waiting for the project director.
 * Head office: the HR cost centre's department budget for the open year (2 accounts, 1,80,000.00) approved by the head, the CFO and the director; 18,500.00 posted against it; the overhead rule
 * "Head office by contract value" in force. */
export async function budPagesSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase(); const U = (k) => `${t}-${k}`;
  const db = open();
  for (const [k, roles, name] of [['qs', ['QS'], 'Qadir Surveyor'], ['pcm', ['PCMGR'], 'Priya Controls'], ['pm', ['PM'], 'Manoj Manager'], ['pd', ['PD'], 'Dinesh Director'], ['se', ['SE'], 'Suresh Engineer'],
    ['bd', ['BD'], 'Bala Business'], ['prep', ['HRMGR'], 'Hema Preparer'], ['head', ['HRMGR'], 'Harish Head'], ['cfo', ['CFO'], 'Chitra Finance'], ['dir', ['DIR'], 'Deva Director'], ['acc', ['ACCMGR'], 'Anil Accounts'], ['sys', ['SYSADM'], 'System']]) person(db, c, U(k), roles, name);
  const projectOf = (pcode, name, cv) => {
    const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, ?, 'BUILDING', 'ACTIVE')").run(c, pcode, name).lastInsertRowid);
    db.prepare("INSERT INTO proj_projects (company_id, project_id, lifecycle_state, pm_user, contract_value, start_date, scheduled_completion, created_by) VALUES (?, ?, 'EXECUTION', ?, ?, '2026-01-01', '2026-12-31', 'e2e')").run(c, pid, U('pm'), cv);
    const wbs = (wc, wn, parent, ca) => Number(db.prepare('INSERT INTO proj_wbs (company_id, project_id, parent_id, code, name, level, is_control_account, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(c, pid, parent, wc, wn, parent ? 2 : 1, ca, 'e2e').lastInsertRowid);
    const w1 = wbs('W1', 'Superstructure', null, 1); const w11 = wbs('W1.1', 'Columns', w1, 0); const w2 = wbs('W2', 'Foundations', null, 1);
    db.prepare("INSERT INTO proj_work_packages (company_id, project_id, code, name, wbs_ids_json, created_by) VALUES (?, ?, 'WP1', 'Concrete works', ?, 'e2e')").run(c, pid, JSON.stringify([w11, w2]));
    const snapshot = { boq: [{ itemNo: '1.1', description: 'M25 concrete', uom: 'cum', qty: '100', costRate: '4842', norms: { lines: [{ type: 'MATERIAL', description: 'Cement', uom: 'bag', rate: '380' }, { type: 'LABOUR', description: 'Mason', uom: 'day', rate: '900' }] } }, { itemNo: '1.2', description: 'Excavation in soil', uom: 'cum', qty: '200', costRate: '150', norms: { lines: [] } }], boqCost: '484200.00', indirects: [{ category: 'Site overhead', description: 'Site office and staff', basis: 'LS', amount: '100000.00' }], commercials: { contingency: '50000.00', risk: '30000.00' } };
    db.prepare("INSERT INTO proj_baseline_packs (company_id, doc_no, doc_date, pack_no, project_id, contract_value, snapshot_json, status, created_by) VALUES (?, ?, '2026-01-02', 1, ?, ?, ?, 'APPROVED', 'e2e')").run(c, `BP/${pcode}`, pid, cv, JSON.stringify(snapshot));
    const ver = Number(db.prepare("INSERT INTO proj_boq_versions (company_id, doc_no, org_project_id, vtype, version_no, name, status, created_by) VALUES (?, ?, ?, 'CONTRACT', 1, 'Contract BOQ', 'APPROVED', 'e2e')").run(c, `BQ/${pcode}`, pid).lastInsertRowid);
    const item = (ic, desc, uom, qty) => Number(db.prepare("INSERT INTO proj_boq_lines (company_id, version_id, line_kind, item_code, description, uom, qty, rate, amount, created_by) VALUES (?, ?, 'ITEM', ?, ?, ?, ?, 0, 0, 'e2e')").run(c, ver, ic, desc, uom, qty).lastInsertRowid);
    const i1 = item('1.1', 'M25 concrete', 'cum', 100_000); const i2 = item('1.2', 'Excavation in soil', 'cum', 200_000);
    const split = (line, w, qty) => db.prepare('INSERT INTO proj_boq_line_wbs (company_id, line_id, wbs_id, qty, created_by) VALUES (?, ?, ?, ?, ?)').run(c, line, w, qty, 'e2e');
    split(i1, w11, 60_000); split(i1, w2, 40_000); split(i2, w11, 200_000);
    const norm = (type, desc, uom, q, wst) => db.prepare('INSERT INTO proj_boq_line_norms (company_id, line_id, norm_type, description, uom, qty_per_unit, wastage_pct, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(c, i1, type, desc, uom, q, wst, 'e2e');
    norm('MATERIAL', 'Cement', 'bag', 8000, 50_000); norm('LABOUR', 'Mason', 'day', 1500, 0);
    return pid;
  };
  const project = projectOf(`${code}-A`, 'Alpha towers', 1_000_000_000);
  const other = projectOf(`${code}-B`, 'Beta bridge', 300_000_000);
  // head office: the HR department, its cost centre and its head
  const uid = Number(db.prepare('SELECT id FROM iam_users WHERE username = ?').get(U('head')).id);
  const dept = Number(db.prepare("INSERT INTO org_departments (company_id, kind, code, name, created_by, source_type) VALUES (?, 'DEPARTMENT', ?, 'Human resources', 'e2e', 'e2e')").run(c, `HR-${code}`).lastInsertRowid);
  db.prepare("INSERT INTO org_assignments (company_id, entity_type, entity_id, role, user_id, effective_from, created_by, source_type) VALUES (?, 'DEPARTMENT', ?, 'HEAD', ?, '2026-01-01', 'e2e', 'e2e')").run(c, dept, uid);
  const cc = Number(db.prepare("INSERT INTO org_cost_centres (company_id, code, name, type, linked_type, linked_id, created_by, source_type) VALUES (?, ?, 'HR cost centre', 'COST', 'DEPARTMENT', ?, 'e2e', 'e2e')").run(c, `CC-${code}`, dept).lastInsertRowid);
  db.close();
  const as = (role, user) => (m, p, d) => api(request, c, role, U(user), m, p, d);
  const QS = as('QS', 'qs'); const PM = as('PM', 'pm'); const SYS = as('SYSADM', 'sys'); const PREP = as('HRMGR', 'prep'); const ACC = as('ACCMGR', 'acc'); const CFO = as('CFO', 'cfo');
  // the approved budget v1
  const gen = await QS('post', '/bud/generate', { projectId: project });
  await QS('post', `/bud/budgets/${gen.id}/phasing/generate`, { method: 'SCURVE', profile: 'SCURVE' });
  const sub = await QS('post', `/bud/budgets/${gen.id}/submit`, {});
  for (const [r, u] of [['PCMGR', 'pcm'], ['PM', 'pm'], ['PD', 'pd']]) await decide(request, c, r, U(u), sub.workflowInstanceId);
  // a draft revision of the project manager on the cement line
  const opts = await PM('get', `/bud/change-options?projectId=${project}`);
  const cement = opts.lines.find((l) => l.resourceName === 'Cement' && l.wbsCode === 'W2') ?? opts.lines.find((l) => l.resourceName === 'Cement');
  const change = await PM('post', '/bud/changes', { projectId: project, changeType: 'REVISION', reasonCode: 'RATE_ESCALATION', title: 'Cement price rise', justification: 'Cement rose 15 % since the estimate (supplier letters attached).', lines: [{ lineId: cement.id, qtyDelta: 0, amountDelta: 20000 }] });
  // the ledger: a purchase order and a goods receipt on W2 material
  const st = await PM('get', `/bud/structure-options?projectId=${project}`); const w2 = st.wbs.find((w) => w.code === 'W2').id; const mat = st.costCodes.find((x) => x.code === 'MAT-OTH').id;
  const line = (amount, qty) => [{ lineId: '1', wbsId: w2, costCodeId: mat, resourceType: 'MATERIAL', qty, amount, description: 'Cement 53 grade' }];
  await SYS('post', '/bud/ingest/commitment', { action: 'UPSERT', projectId: project, stage: 'PO', sourceType: 'proc_po', sourceId: `PO-${code}`, docRef: 'PO/2026/001', vendorRef: 'V-77', vendorName: 'Shree Cement Traders', lines: line(100000, 300) });
  await SYS('post', '/bud/ingest/actual', { action: 'POST', projectId: project, sourceType: 'inv_grn', sourceId: `GRN-${code}`, docRef: 'GRN/2026/001', vendorRef: 'V-77', vendorName: 'Shree Cement Traders', date: '2026-03-10', lines: [{ ...line(40000, 100)[0], commitment: { sourceType: 'proc_po', sourceId: `PO-${code}`, lineId: '1' } }] });
  // the check settings: one in force, one waiting
  await PM('post', '/bud/check-config', { stage: 'PO', mode: 'WARN', tolerancePct: 5, effectiveFrom: '2026-01-01', reason: 'Warn when a purchase order passes its budget.' });
  const cfg = (await PM('get', '/bud/check-config')).rows[0];
  await decide(request, c, 'PD', U('pd'), cfg.workflowInstanceId);
  await PM('post', '/bud/check-config', { stage: 'WO', mode: 'BLOCK', tolerancePct: 0, effectiveFrom: day(1), reason: 'Work orders must not overrun their budget.' });
  // head office: the department budget approved, actuals posted, the overhead rule in force
  const o = await PREP('get', '/bud/dept-options'); const fy = o.fys.find((x) => x.status === 'Open') ?? o.fys[0]; const accounts = o.accounts.slice(0, 2);
  const months = (n) => Array(12).fill(n);
  const dbud = await PREP('post', '/bud/dept-budgets', { fyId: fy.id, costCentreId: cc, name: 'HR cost centre budget', lines: [{ accountId: accounts[0].id, note: 'Salaries', months: months(10000) }, { accountId: accounts[1].id, note: 'Rent', months: months(5000) }] });
  const dsub = await PREP('post', `/bud/dept-budgets/${dbud.id}/submit`, {});
  for (const [r, u] of [['HRMGR', 'head'], ['CFO', 'cfo'], ['DIR', 'dir']]) await decide(request, c, r, U(u), dsub.workflowInstanceId);
  await SYS('post', '/bud/dept-actuals', { action: 'POST', sourceType: 'fin_journal', sourceId: `JV-${code}`, docRef: 'JV/2026/001', date: '2026-04-30', lines: [{ lineId: '1', costCentreId: cc, accountId: accounts[0].id, amount: 12000, narration: 'April salaries' }, { lineId: '2', costCentreId: cc, accountId: accounts[1].id, amount: 6500 }] });
  const rule = await ACC('post', '/bud/alloc-rules', { fyId: fy.id, name: 'Head office by contract value', basis: 'REVENUE', pool: { costCentreIds: [cc], accountIds: [] }, projectIds: [], fixed: [], reason: 'Share head-office cost by contract value' });
  await CFO('post', `/bud/alloc-rules/${rule.id}/activate`, {});
  return { c, U, code, project, other, budget: gen.id, budgetNo: gen.docNo, change: change.id, changeNo: change.docNo, cc, fy: fy.id, fyCode: fy.code, dept: dbud.id, deptNo: dbud.docNo, rule: rule.id, accounts: accounts.map((a) => a.id) };
}

/** A schedule of "Tower A" (part 13.01): the six-day calendar drafted by the planner and put in force by the project controls manager; the schedule "Tower A working schedule" from 06-Apr-2026 with
 * the RCC floor cycle generated for floors 1 to 3 under WBS 2 (15 activities) and calculated by the server (its critical path). */
export async function planPagesSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase(); const U = (k) => `${t}-${k}`;
  const db = open();
  for (const [k, roles, name] of [['plan', ['PLAN'], 'Prakash Planner'], ['pcm', ['PCMGR'], 'Priya Controls'], ['pm', ['PM'], 'Manoj Manager'], ['se', ['SE'], 'Suresh Engineer'], ['bd', ['BD'], 'Bala Business']]) person(db, c, U(k), roles, name);
  const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower A', 'BUILDING', 'ACTIVE')").run(c, `${code}-T`).lastInsertRowid);
  const w = Number(db.prepare("INSERT INTO proj_wbs (company_id, project_id, code, name, level, created_by) VALUES (?, ?, '2', 'Superstructure', 1, 'e2e')").run(c, pid).lastInsertRowid);
  const floors = ['F1', 'F2', 'F3'].map((fc, i) => Number(db.prepare("INSERT INTO proj_locations (company_id, project_id, loc_type, code, name, sort_order, created_by) VALUES (?, ?, 'FLOOR', ?, ?, ?, 'e2e')").run(c, pid, fc, `Floor ${i + 1}`, i + 1).lastInsertRowid));
  db.close();
  const PLAN = (m, p, d) => api(request, c, 'PLAN', U('plan'), m, p, d);
  const cal = await PLAN('post', '/plan/calendars', { code: 'SIX', name: 'Six-day week', workWeek: '1111110', reason: 'The site works Monday to Saturday' });
  await api(request, c, 'PCMGR', U('pcm'), 'post', `/plan/calendars/${cal.id}/activate`, {});
  const s = await PLAN('post', '/plan/schedules', { projectId: pid, name: 'Tower A working schedule', calendarId: cal.id, startDate: '2026-04-06' });
  const o = await PLAN('get', `/plan/options?projectId=${pid}`); const tpl = o.templates.find((x) => x.code === 'STD-RCC-FLOOR');
  await PLAN('post', `/plan/schedules/${s.id}/generate`, { mode: 'TEMPLATE', templateId: tpl.id, wbsIds: [], locationIds: floors, wbsId: w, chain: true, duration: 5, prefix: '' });
  await PLAN('post', `/plan/schedules/${s.id}/calculate`, {});
  return { c, U, code, pid, w, floors, calendar: cal.id, schedule: s.id, scheduleNo: s.docNo, template: tpl.id };
}

const mondayIst = () => { const d = new Date(Date.now() + 19_800_000); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
/** The planning tools of Tower L (parts 13.01-13.04), the recipes of e2e/plan-baselines.spec.js and plan-lookahead.spec.js: the six-day calendar in force; the working schedule from this week's Monday
 * with Excavation (5 days, under 1.1 Footings), the PCC bed after it (3 days) and the ground floor columns (4 days, under 2 Superstructure), calculated; its original baseline "Contract programme"
 * approved by the project manager and the project director (current); a hot work permit constraint on the columns; a draft weekly plan of this week committing 50 cum of excavation to the masons gang.
 * A second project, Tower M, has a draft schedule with no activities (to import into). */
export async function planToolsSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase(); const U = (k) => `${t}-${k}`; const T = code.toUpperCase(); const monday = mondayIst();
  const db = open();
  for (const [k, roles, name] of [['plan', ['PLAN'], 'Prakash Planner'], ['pcm', ['PCMGR'], 'Priya Controls'], ['pm', ['PM'], 'Manoj Manager'], ['pd', ['PD'], 'Dinesh Director'], ['se', ['SE'], 'Suresh Engineer'], ['cm', ['CM'], 'Chandra Construction'], ['bd', ['BD'], 'Bala Business']]) person(db, c, U(k), roles, name);
  const project = (pc, name) => Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, ?, 'BUILDING', 'ACTIVE')").run(c, `${T}-${pc}`, name).lastInsertRowid);
  const pid = project('L', 'Tower L'); const pid2 = project('M', 'Tower M');
  const wbs = (p, parent, wc, wn, level) => Number(db.prepare('INSERT INTO proj_wbs (company_id, project_id, parent_id, code, name, level, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)').run(c, p, parent, wc, wn, level, 'e2e').lastInsertRowid);
  const w1 = wbs(pid, null, '1', 'Substructure', 1); wbs(pid, w1, '1.1', 'Footings', 2); wbs(pid, null, '2', 'Superstructure', 1); wbs(pid2, null, '1', 'Substructure', 1);
  const site = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name) VALUES (?, ?, ?, 'Site 1')").run(c, pid, `${T}-S1`).lastInsertRowid);
  const crew = Number(db.prepare("INSERT INTO hr_crews (company_id, crew_site_id, code, name, trade) VALUES (?, ?, ?, 'Masons gang', 'Mason')").run(c, site, `${T}-M1`).lastInsertRowid);
  db.close();
  const PLAN = (m, p, d) => api(request, c, 'PLAN', U('plan'), m, p, d);
  const cal = await PLAN('post', '/plan/calendars', { code: 'SIX', name: 'Six-day week', workWeek: '1111110', reason: 'The site works Monday to Saturday' });
  await api(request, c, 'PCMGR', U('pcm'), 'post', `/plan/calendars/${cal.id}/activate`, {});
  const s = await PLAN('post', '/plan/schedules', { projectId: pid, name: 'Tower L working schedule', calendarId: cal.id, startDate: monday });
  await PLAN('post', `/plan/schedules/${s.id}/import`, { rows: [{ code: 'A10', name: 'Excavation', wbsCode: '1.1', duration: 5 }, { code: 'A20', name: 'PCC under footings', wbsCode: '1.1', duration: 3, predecessors: 'A10' }, { code: 'A30', name: 'Ground floor columns', wbsCode: '2', duration: 4 }] });
  await PLAN('post', `/plan/schedules/${s.id}/calculate`, {});
  const acts = (await PLAN('get', `/plan/schedules/${s.id}/activities?pageSize=1000`)).rows; const id = (k) => acts.find((a) => a.code === k).id;
  const b = await PLAN('post', '/plan/baselines', { scheduleId: s.id, name: 'Contract programme', revisionType: 'ORIGINAL', reason: 'The programme agreed with the client at award' });
  const sub = await PLAN('post', `/plan/baselines/${b.id}/submit`, {});
  for (const [r, u] of [['PM', 'pm'], ['PD', 'pd']]) await decide(request, c, r, U(u), sub.workflowInstanceId ?? (await PLAN('get', `/plan/baselines/${b.id}`)).workflowInstanceId);
  const con = await PLAN('post', '/plan/constraints', { activityId: id('A30'), type: 'PERMIT', description: 'Hot work permit for the column cutting', owner: U('se'), dueDate: day(5) });
  const wk = await PLAN('post', '/plan/weekly-plans', { scheduleId: s.id, siteId: site, weekStart: monday, note: 'Excavation of the footings', items: [{ activityId: id('A10'), crewId: crew, committedQty: 50, uom: 'cum' }] });
  const s2 = await PLAN('post', '/plan/schedules', { projectId: pid2, name: 'Tower M from the file', calendarId: cal.id, startDate: monday });
  return { c, U, code, pid, pid2, site, crew, monday, calendar: cal.id, schedule: s.id, scheduleNo: s.docNo, schedule2: s2.id, baseline: b.id, baselineNo: b.docNo, constraint: con.id, weekly: wk.id, weeklyNo: wk.docNo, acts: Object.fromEntries(acts.map((a) => [a.code, a.id])) };
}

/** Delays, calendars and the site's day (parts 13.01, 13.05, 14.01, 14.02), the recipes of e2e/plan-delays.spec.js, site-wa.spec.js and site-dpr.spec.js. Tower N with one site, zone A, the masons gang,
 * cement and the work front "Zone A pit"; the six-day calendar in force and a draft five-day calendar waiting to be put in force; the schedule from this week's Monday with Excavation (100000 m3 at zone A,
 * cement 40000 bags a day), the PCC bed after it and the footing concrete after that, calculated. Delays: "Footing levels changed by the consultant" (late drawings, the employer's, on the PCC bed, with a
 * time-impact analysis of a four-day redesign between excavation and the bed) approved by the project manager and the commercial manager, and "Pump breakdown at the pit" (the contractor's) in draft.
 * The site's day: a draft WA of 10 m3 of excavation on the front, a second WA of 5 m3 sent and waiting for the construction manager, tomorrow's daily plan in draft with one line, and today's DPR in draft. */
export async function delaySiteSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase(); const U = (k) => `${t}-${k}`; const T = code.toUpperCase(); const monday = mondayIst(); const today = day(0); const tomorrow = day(1);
  const db = open();
  for (const [k, roles, name] of [['plan', ['PLAN'], 'Prakash Planner'], ['pcm', ['PCMGR'], 'Priya Controls'], ['pm', ['PM'], 'Manoj Manager'], ['com', ['COMMGR'], 'Kavita Commercial'], ['se', ['SE'], 'Suresh Engineer'], ['cm', ['CM'], 'Chandra Construction'], ['bd', ['BD'], 'Bala Business']]) person(db, c, U(k), roles, name);
  const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower N', 'BUILDING', 'ACTIVE')").run(c, `${T}-N`).lastInsertRowid);
  const site = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Tower N site', 'ACTIVE')").run(c, pid, `${T}-S1`).lastInsertRowid);
  const zone = Number(db.prepare("INSERT INTO proj_locations (company_id, project_id, loc_type, code, name, created_by) VALUES (?, ?, 'ZONE', 'ZA', 'Zone A', 'e2e')").run(c, pid).lastInsertRowid);
  const crew = Number(db.prepare("INSERT INTO hr_crews (company_id, crew_site_id, code, name, trade) VALUES (?, ?, ?, 'Masons gang', 'Mason')").run(c, site, `${T}-M1`).lastInsertRowid);
  for (const p of [1, 2, 3]) db.prepare("INSERT INTO hr_crew_members (company_id, crew_id, person_type, person_id, from_date) VALUES (?, ?, 'WORKER', ?, '2026-01-01')").run(c, crew, p);
  const cat = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, ?, 'Site e2e', ?, '[]', '[]', 'EST', 'ACTIVE')").run(c, `${T}C`, `N${T.slice(-4)}`).lastInsertRowid);
  const cement = Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status) VALUES (?, ?, 'Cement', 'MATERIAL', ?, 'BAG', '2026-01-01', 'ACTIVE')").run(c, `${T}-CEM`, cat).lastInsertRowid);
  const front = Number(db.prepare("INSERT INTO site_work_fronts (company_id, org_project_id, wf_site_id, location_id, code, name, project_id, site_id, created_by) VALUES (?, ?, ?, ?, 'FA', 'Zone A pit', ?, ?, 'e2e')").run(c, pid, site, zone, pid, site).lastInsertRowid);
  const rfi = Number(db.prepare("INSERT INTO engg_rfis (company_id, rfi_no, org_project_id, subject, question, discipline, activity_ref, required_by, status) VALUES (?, ?, ?, 'Footing level', 'What is the footing level?', 'STRUCTURAL', 'A20', ?, 'RESPONDED')").run(c, `${T}-RFI/1`, pid, day(-7)).lastInsertRowid);
  db.close();
  const PLAN = (m, p, d) => api(request, c, 'PLAN', U('plan'), m, p, d);
  const SE = (m, p, d) => api(request, c, 'SE', U('se'), m, p, d);
  const cal = await PLAN('post', '/plan/calendars', { code: 'SIX', name: 'Six-day week', workWeek: '1111110', reason: 'The site works Monday to Saturday' });
  await api(request, c, 'PCMGR', U('pcm'), 'post', `/plan/calendars/${cal.id}/activate`, {});
  const cal5 = await PLAN('post', '/plan/calendars', { code: 'FIVE', name: 'Five-day week for the office', workWeek: '1111100', reason: 'The design office works Monday to Friday' });
  const s = await PLAN('post', '/plan/schedules', { projectId: pid, name: 'Tower N working schedule', calendarId: cal.id, startDate: monday });
  await PLAN('post', `/plan/schedules/${s.id}/import`, { rows: [{ code: 'A10', name: 'Excavation', duration: 5 }, { code: 'A20', name: 'PCC bed', duration: 3, predecessors: 'A10' }, { code: 'A30', name: 'Footing concrete', duration: 2, predecessors: 'A20' }] });
  await PLAN('post', `/plan/schedules/${s.id}/calculate`, {});
  const acts = (await PLAN('get', `/plan/schedules/${s.id}/activities?pageSize=1000`)).rows; const id = (k) => acts.find((a) => a.code === k).id;
  const db2 = open();
  db2.prepare("UPDATE plan_activities SET qty = 100000, uom = 'm3', location_id = ? WHERE id = ?").run(zone, id('A10'));
  db2.prepare("INSERT INTO plan_activity_resources (company_id, schedule_id, activity_id, resource_type, item_id, res_key, label, uom, basis, qty_total, qty_per_day) VALUES (?, ?, ?, 'MATERIAL', ?, ?, 'Cement', 'BAG', 'TOTAL', 200000, 40000)").run(c, s.id, id('A10'), cement, `item:${cement}`);
  db2.close();
  // the delays
  const d1 = await PLAN('post', '/plan/delays', { projectId: pid, title: 'Footing levels changed by the consultant', cause: 'LATE_DRAWINGS', responsibility: 'EMPLOYER', startDate: day(-6), endDate: day(-2), activityIds: [id('A20')], mitigation: 'Crew moved to the boundary wall' });
  await PLAN('post', `/plan/delays/${d1.id}/tia`, { dataDate: monday, fragnet: { activities: [{ code: 'F10', name: 'Redesign of the footings', duration: 4 }], links: [{ pred: 'A10', succ: 'F10', type: 'FS', lag: 0 }, { pred: 'F10', succ: 'A20', type: 'FS', lag: 0 }] }, note: 'Four days of redesign' });
  await PLAN('post', `/plan/delays/${d1.id}/evidence`, { entity: 'engg_rfi', entityId: rfi, note: 'The consultant answered after six days' });
  const sub = await PLAN('post', `/plan/delays/${d1.id}/submit`, {});
  const inst = sub.workflowInstanceId ?? (await PLAN('get', `/plan/delays/${d1.id}`)).workflowInstanceId;
  await decide(request, c, 'PM', U('pm'), inst); await decide(request, c, 'COMMGR', U('com'), inst);
  const d2 = await PLAN('post', '/plan/delays', { projectId: pid, title: 'Pump breakdown at the pit', cause: 'CONTRACTOR_RESOURCES', responsibility: 'CONTRACTOR', startDate: day(-1), endDate: day(-1), activityIds: [id('A10')] });
  // the site's day
  const wa1 = await SE('post', '/site/work-authorisations', { siteId: site, planDate: today, activityId: id('A10'), workFrontId: front, plannedQty: 10, startTime: '08:00', endTime: '17:00', crews: [{ crewId: crew }] });
  const wa2 = await SE('post', '/site/work-authorisations', { siteId: site, planDate: today, activityId: id('A10'), workFrontId: front, plannedQty: 5, startTime: '08:00', endTime: '12:00', crews: [{ crewId: crew }] });
  await SE('post', `/site/work-authorisations/${wa2.id}/submit`, {});
  const dp = await SE('post', '/site/daily-plans', { siteId: site, planDate: tomorrow, from: 'EMPTY', lines: [{ activityId: id('A10'), workFrontId: front, crewId: crew, plannedQty: 12 }] });
  const dpr = await SE('post', '/site/dprs', { siteId: site, dprDate: today, scope: 'SITE', summary: 'Excavation of zone A started', weatherCode: 'CLEAR' });
  return { c, U, code, pid, site, zone, crew, front, cement, monday, today, tomorrow, calendar: cal.id, calendar2: cal5.id, schedule: s.id, delay: d1.id, delayNo: d1.docNo, delay2: d2.id, delay2No: d2.docNo, wa: wa1.id, waNo: wa1.waNo, wa2: wa2.id, wa2No: wa2.waNo, daily: dp.id, dailyNo: dp.docNo, dpr: dpr.id, dprNo: dpr.docNo, acts: Object.fromEntries(acts.map((a) => [a.code, a.id])) };
}

/** Daily reports, site conditions, instructions and progress (parts 14.02 to 14.05), the recipes of e2e/site-dpr.spec.js, site-conditions.spec.js, site-instructions.spec.js and site-progress.spec.js.
 * Tower R with one site, the masons gang and two WBS nodes (Substructure, Superstructure); the approved schedule of Excavation (100000 m3), Raft concrete (50000 m3) and the milestone "Raft complete",
 * its baseline and budget, and the quantities of two approved reports (50000 and 5000 m3). The daily reports: yesterday's report of the site sent and approved by the construction manager (the
 * project manager after, when the chain asks), today's in draft. Yesterday's weather (12 mm, two hours lost); a hindrance "East plot not handed over" in draft and "Drawings of the raft pending"
 * sent and waiting; a diary note written by the site engineer; the visit of R. Deshmukh of Mehta Associates; an instruction to the masons gang "Shift the shuttering to grid C" issued and open, and a
 * memo "Hold the east footing" in draft. */
export async function siteRecordsSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase(); const U = (k) => `${t}-${k}`; const T = code.toUpperCase(); const today = day(0); const yesterday = day(-1);
  const db = open();
  for (const [k, roles, name] of [['plan', ['PLAN']], ['pcm', ['PCMGR']], ['pm', ['PM']], ['se', ['SE']], ['cm', ['CM']], ['bd', ['BD']]].map(([k, r]) => [k, r, { plan: 'Prakash Planner', pcm: 'Priya Controls', pm: 'Manoj Manager', se: 'Suresh Engineer', cm: 'Chandra Construction', bd: 'Bala Business' }[k]])) person(db, c, U(k), roles, name);
  const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower R', 'BUILDING', 'ACTIVE')").run(c, `${T}-R`).lastInsertRowid);
  const site = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Tower R site', 'ACTIVE')").run(c, pid, `${T}-S1`).lastInsertRowid);
  const crew = Number(db.prepare("INSERT INTO hr_crews (company_id, crew_site_id, code, name, trade) VALUES (?, ?, ?, 'Masons gang', 'Mason')").run(c, site, `${T}-M1`).lastInsertRowid);
  const w1 = Number(db.prepare("INSERT INTO proj_wbs (company_id, project_id, code, name, level, created_by) VALUES (?, ?, '1', 'Substructure', 1, 'e2e')").run(c, pid).lastInsertRowid);
  const w2 = Number(db.prepare("INSERT INTO proj_wbs (company_id, project_id, code, name, level, created_by) VALUES (?, ?, '2', 'Superstructure', 1, 'e2e')").run(c, pid).lastInsertRowid);
  db.close();
  const as = (role, user) => (m, p, d) => api(request, c, role, U(user), m, p, d);
  const PLAN = as('PLAN', 'plan'); const SE = as('SE', 'se');
  const cal = await PLAN('post', '/plan/calendars', { code: 'SIX', name: 'Six-day week', workWeek: '1111110', reason: 'The site works Monday to Saturday' });
  await api(request, c, 'PCMGR', U('pcm'), 'post', `/plan/calendars/${cal.id}/activate`, {});
  const sch = await PLAN('post', '/plan/schedules', { projectId: pid, name: 'Tower R schedule', calendarId: cal.id, startDate: '2026-04-06' });
  await PLAN('post', `/plan/schedules/${sch.id}/import`, { rows: [{ code: 'A10', name: 'Excavation', duration: 20 }, { code: 'A20', name: 'Raft concrete', duration: 10, predecessors: 'A10' }, { code: 'M1', name: 'Raft complete', duration: 1, predecessors: 'A20' }] });
  await PLAN('post', `/plan/schedules/${sch.id}/calculate`, {});
  const d = open(); const a = Object.fromEntries(d.prepare('SELECT id, code FROM plan_activities WHERE schedule_id = ?').all(sch.id).map((x) => [x.code, x.id]));
  d.prepare("UPDATE plan_activities SET qty = 100000, uom = 'm3', wbs_id = ? WHERE id = ?").run(w1, a.A10); d.prepare("UPDATE plan_activities SET qty = 50000, uom = 'm3', wbs_id = ? WHERE id = ?").run(w2, a.A20); d.prepare("UPDATE plan_activities SET act_type = 'MILESTONE', duration_days = 0, wbs_id = ? WHERE id = ?").run(w2, a.M1);
  d.prepare("UPDATE plan_schedules SET status = 'APPROVED', start_date = ? WHERE id = ?").run(day(-9), sch.id);
  d.prepare('UPDATE plan_activities SET ef = ? WHERE id = ?').run(day(12), a.A10); d.prepare('UPDATE plan_activities SET ef = ? WHERE id = ?').run(day(9), a.A20); d.prepare('UPDATE plan_activities SET ef = ? WHERE id = ?').run(day(4), a.M1);
  const bud = Number(d.prepare("INSERT INTO bud_budgets (company_id, doc_no, doc_date, org_project_id, name, status, created_by, source_type) VALUES (?, ?, ?, ?, 'Budget', 'APPROVED', 'e2e', 'e2e')").run(c, `BUD/${T}`, day(-30), pid).lastInsertRowid);
  for (const [w, amt] of [[w1, 60_000_000], [w2, 40_000_000]]) d.prepare("INSERT INTO bud_lines (company_id, budget_id, line_kind, wbs_id, resource_type, resource_name, amount, created_by, source_type) VALUES (?, ?, 'DIRECT', ?, 'OTHER', 'Work', ?, 'e2e', 'e2e')").run(c, bud, w, amt);
  const snap = { v: 1, activities: [{ code: 'A10', start: day(-9), finish: day(10) }, { code: 'A20', start: day(-4), finish: day(5) }, { code: 'M1', start: day(-3), finish: day(-3) }] };
  d.prepare("INSERT INTO plan_baselines (company_id, doc_no, doc_date, org_project_id, schedule_id, baseline_no, name, reason, snapshot_json, snapshot_hash, status, is_current, created_by, source_type) VALUES (?, ?, ?, ?, ?, 0, 'Baseline', 'Original', ?, 'h', 'APPROVED', 1, 'e2e', 'e2e')").run(c, `BL/${T}`, day(-20), pid, sch.id, JSON.stringify(snap));
  for (const [ac, qty] of [['A10', 50000], ['A20', 5000]]) { const did = Number(d.prepare("INSERT INTO site_dprs (company_id, doc_no, org_project_id, dpr_site_id, dpr_date, supervisor, scope, status, requested_by, project_id, site_id, created_by) VALUES (?, ?, ?, ?, ?, 'x', 'SITE', 'SUPERSEDED', 'x', ?, ?, 'e2e')").run(c, `DPR/${T}/${ac}`, pid, site, day(-30), pid, site).lastInsertRowid); d.prepare("INSERT INTO prs_activity_progress (company_id, org_project_id, activity_id, activity_code, work_date, qty, cum_qty, pct_complete, source, dpr_id, dpr_scope, prog_site_id, project_id, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DPR', ?, 'SITE', ?, ?, 'e2e', 'site_dpr')").run(c, pid, a[ac], ac, day(0), qty, qty, ac === 'A10' ? 5000 : 1000, did, site, pid); }
  d.close();
  // the daily reports: yesterday's approved, today's in draft
  const dpr = await SE('post', '/site/dprs', { siteId: site, dprDate: yesterday, scope: 'SITE', summary: 'Excavation of the raft pit', weatherCode: 'RAIN', rainMm: 12, labour: [{ category: 'STAFF', trade: 'Mason', headcount: 6, manDays: 6, reason: 'Gang hired for the day' }], notes: [{ type: 'HINDRANCE', text: 'Rain stopped the excavation after lunch' }] });
  const sent = await SE('post', `/site/dprs/${dpr.id}/submit`, {});
  const inst = sent.workflowInstanceId ?? (await SE('get', `/site/dprs/${dpr.id}`)).workflowInstanceId;
  for (const [role, k] of [['CM', 'cm'], ['PM', 'pm']]) {
    const task = (await api(request, c, role, U(k), 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === inst);
    if (task) await api(request, c, role, U(k), 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'checked' });
  }
  const dpr2 = await SE('post', '/site/dprs', { siteId: site, dprDate: today, scope: 'SITE', summary: 'Raft shuttering', weatherCode: 'CLEAR' });
  // the site's conditions
  const wx = await SE('post', '/site/weather', { siteId: site, date: yesterday, rainfallMm: 12, tempMin: 22, tempMax: 29, humidityPct: 80, windKmh: 10, hoursLost: 2, shutdown: false, notes: 'Showers in the afternoon' });
  const hin = await SE('post', '/site/hindrances', { siteId: site, title: 'East plot not handed over', description: 'The east plot is occupied by the client\'s other contractor', type: 'SITE_NOT_HANDED_OVER', startDate: day(-3), responsibleParty: 'CLIENT' });
  const hin2 = await SE('post', '/site/hindrances', { siteId: site, title: 'Drawings of the raft pending', description: 'The reinforcement drawings of the raft are not issued', type: 'DRAWINGS_PENDING', startDate: day(-2), responsibleParty: 'CONSULTANT' });
  await SE('post', `/site/hindrances/${hin2.id}/submit`, {});
  const diary = await SE('post', '/site/diary', { siteId: site, date: yesterday, category: 'INSTRUCTION', text: 'The consultant told us to hold the east footing until the drawing is reissued' });
  const vis = await SE('post', '/site/visitors', { siteId: site, date: yesterday, visitorName: 'R. Deshmukh', organisation: 'Mehta Associates', visitorType: 'CONSULTANT', purpose: 'Inspection of the east footing', timeIn: '10:00', timeOut: '11:30' });
  const PM = as('PM', 'pm');
  // the instructions
  const ins = await PM('post', '/site/instructions', { siteId: site, type: 'ISI', date: yesterday, fromParty: 'Manoj Manager', subject: 'Shift the shuttering to grid C', description: 'Move the raft shuttering to grid C before the pour', dueDate: day(2), parties: [{ type: 'CREW', id: crew }] });
  await PM('post', `/site/instructions/${ins.id}/submit`, {});
  const memo = await PM('post', '/site/instructions', { siteId: site, type: 'MEMO', date: today, fromParty: 'Manoj Manager', subject: 'Hold the east footing', parties: [{ type: 'PERSON', name: 'Foreman Ravi' }] });
  return { c, U, code, pid, site, crew, w1, w2, today, yesterday, schedule: sch.id, dpr: dpr.id, dprNo: dpr.docNo, dpr2: dpr2.id, weather: wx.id, hin: hin.id, hinNo: hin.docNo, hin2: hin2.id, hin2No: hin2.docNo, diary: diary.id, visitor: vis.id, ins: ins.id, insNo: ins.docNo, memo: memo.id, memoNo: memo.docNo };
}

/** Progress periods, productivity, cost control and a material request (parts 14.05-14.07, 15.01) for the CLS checks of P401-P410. The recipes are those of e2e/site-progress.spec.js,
 * site-productivity.spec.js, site-control.spec.js and proc-requests.spec.js; every figure on the pages is worked out by the server from these.
 * Project "Tower K" with site S1, the crew "Masons gang", WBS 1 Substructure and 2 Superstructure, the approved schedule A10 Excavation (1,00,000 m3, 50,000 done), A20 Raft concrete
 * (50,000 m3, 5,000 done) and milestone M1 with its baseline; the approved budget of 10,00,00,000 (W1 material 6,00,00,000, W2 labour 4,00,00,000).
 * Periods: the month to two days ago closed by the project manager (actual cost 4,20,000.00 and an adjustment of +5 m3 on A20); this week's period in draft.
 * Productivity: three days of A10 at 5 m3 over 5 man-days (1 m3 a man-day); the norm of 1.5 m3 a man-day approved; a draft norm of A20; the site engineer's loss of 4 hours (material shortage).
 * Cost control: a PO of 2,00,000 on W1 material; a direct receipt of 1,30,000 and a receipt into the store of 50,000 on W1; a subcontract bill of 70,000 without a WBS (unallocated).
 * Procurement: the item "Cement OPC e2e" (OPCX, bag) with 10 bags free in the Tower store and 100 in the Yard store of site S2. */
export async function siteControlSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase(); const U = (k) => `${t}-${k}`; const T = code.toUpperCase(); const today = day(0);
  const db = open();
  for (const [k, roles, name] of [['plan', ['PLAN'], 'Prakash Planner'], ['pcm', ['PCMGR'], 'Priya Controls'], ['pm', ['PM'], 'Manoj Manager'], ['se', ['SE'], 'Suresh Engineer'], ['cm', ['CM'], 'Chandra Construction'], ['qs', ['QS'], 'Qadir Surveyor'], ['bd', ['BD'], 'Bala Business']]) person(db, c, U(k), roles, name);
  const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower K', 'BUILDING', 'ACTIVE')").run(c, `${T}-K`).lastInsertRowid);
  db.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, contract_value, start_date, scheduled_completion, created_by) VALUES (?, ?, ?, 100000000, '2026-01-01', '2027-12-31', 'e2e')").run(c, pid, U('pm'));
  const site = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Tower K site', 'ACTIVE')").run(c, pid, `${T}-S1`).lastInsertRowid);
  const site2 = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Yard site', 'ACTIVE')").run(c, pid, `${T}-S2`).lastInsertRowid);
  const crew = Number(db.prepare("INSERT INTO hr_crews (company_id, crew_site_id, code, name, trade) VALUES (?, ?, ?, 'Masons gang', 'Mason')").run(c, site, `${T}-M1`).lastInsertRowid);
  const w1 = Number(db.prepare("INSERT INTO proj_wbs (company_id, project_id, code, name, level, created_by) VALUES (?, ?, '1', 'Substructure', 1, 'e2e')").run(c, pid).lastInsertRowid);
  const w2 = Number(db.prepare("INSERT INTO proj_wbs (company_id, project_id, code, name, level, created_by) VALUES (?, ?, '2', 'Superstructure', 1, 'e2e')").run(c, pid).lastInsertRowid);
  const [c1, c2] = db.prepare('SELECT id FROM fin_cost_codes ORDER BY id LIMIT 2').all().map((x) => x.id);
  const cat = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'PR', 'Procurement e2e', 'PRT', '[]', '[]', 'PROCMGR', 'ACTIVE')").run(c).lastInsertRowid);
  const item = Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, last_purchase_amount) VALUES (?, 'OPCX', 'Cement OPC e2e', 'MATERIAL', ?, 'bag', '2026-01-01', 'ACTIVE', 38000)").run(c, cat).lastInsertRowid);
  db.close();
  const as = (role, user) => (m, p, d) => api(request, c, role, U(user), m, p, d);
  const PLAN = as('PLAN', 'plan'); const SE = as('SE', 'se');
  const cal = await PLAN('post', '/plan/calendars', { code: 'SIX', name: 'Six-day week', workWeek: '1111110', reason: 'The site works Monday to Saturday' });
  await api(request, c, 'PCMGR', U('pcm'), 'post', `/plan/calendars/${cal.id}/activate`, {});
  const sch = await PLAN('post', '/plan/schedules', { projectId: pid, name: 'Tower K schedule', calendarId: cal.id, startDate: '2026-04-06' });
  await PLAN('post', `/plan/schedules/${sch.id}/import`, { rows: [{ code: 'A10', name: 'Excavation', duration: 20 }, { code: 'A20', name: 'Raft concrete', duration: 10, predecessors: 'A10' }, { code: 'M1', name: 'Raft complete', duration: 1, predecessors: 'A20' }] });
  await PLAN('post', `/plan/schedules/${sch.id}/calculate`, {});
  const d = open(); const a = Object.fromEntries(d.prepare('SELECT id, code FROM plan_activities WHERE schedule_id = ?').all(sch.id).map((x) => [x.code, x.id]));
  d.prepare("UPDATE plan_activities SET qty = 100000, uom = 'm3', wbs_id = ? WHERE id = ?").run(w1, a.A10); d.prepare("UPDATE plan_activities SET qty = 50000, uom = 'm3', wbs_id = ? WHERE id = ?").run(w2, a.A20); d.prepare("UPDATE plan_activities SET act_type = 'MILESTONE', duration_days = 0, wbs_id = ? WHERE id = ?").run(w2, a.M1);
  d.prepare("UPDATE plan_schedules SET status = 'APPROVED', start_date = ? WHERE id = ?").run(day(-9), sch.id);
  d.prepare('UPDATE plan_activities SET ef = ? WHERE id = ?').run(day(12), a.A10); d.prepare('UPDATE plan_activities SET ef = ? WHERE id = ?').run(day(9), a.A20); d.prepare('UPDATE plan_activities SET ef = ? WHERE id = ?').run(day(4), a.M1);
  const bud = Number(d.prepare("INSERT INTO bud_budgets (company_id, doc_no, doc_date, org_project_id, name, status, created_by, source_type) VALUES (?, ?, ?, ?, 'Budget', 'APPROVED', 'e2e', 'e2e')").run(c, `BUD/${T}`, day(-30), pid).lastInsertRowid);
  for (const [w, cc, rt, qty, amt] of [[w1, c1, 'MATERIAL', 600000, 60_000_000], [w2, c2, 'LABOUR', 400000, 40_000_000]]) d.prepare("INSERT INTO bud_lines (company_id, budget_id, line_kind, wbs_id, cost_code_id, resource_type, resource_name, qty, amount, created_by, source_type) VALUES (?, ?, 'DIRECT', ?, ?, ?, 'Work', ?, ?, 'e2e', 'e2e')").run(c, bud, w, cc, rt, qty, amt);
  const snap = { v: 1, activities: [{ code: 'A10', start: day(-9), finish: day(10) }, { code: 'A20', start: day(-4), finish: day(5) }, { code: 'M1', start: day(-3), finish: day(-3) }] };
  d.prepare("INSERT INTO plan_baselines (company_id, doc_no, doc_date, org_project_id, schedule_id, baseline_no, name, reason, snapshot_json, snapshot_hash, status, is_current, created_by, source_type) VALUES (?, ?, ?, ?, ?, 0, 'Baseline', 'Original', ?, 'h', 'APPROVED', 1, 'e2e', 'e2e')").run(c, `BL/${T}`, day(-20), pid, sch.id, JSON.stringify(snap));
  for (const [ac, qty] of [['A10', 50000], ['A20', 5000]]) { const did = Number(d.prepare("INSERT INTO site_dprs (company_id, doc_no, org_project_id, dpr_site_id, dpr_date, supervisor, scope, status, requested_by, project_id, site_id, created_by) VALUES (?, ?, ?, ?, ?, 'x', 'SITE', 'SUPERSEDED', 'x', ?, ?, 'e2e')").run(c, `DPR/${T}/${ac}`, pid, site, day(-30), pid, site).lastInsertRowid); d.prepare("INSERT INTO prs_activity_progress (company_id, org_project_id, activity_id, activity_code, work_date, qty, cum_qty, pct_complete, source, dpr_id, dpr_scope, prog_site_id, project_id, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DPR', ?, 'SITE', ?, ?, 'e2e', 'site_dpr')").run(c, pid, a[ac], ac, day(-3), qty, qty, ac === 'A10' ? 5000 : 1000, did, site, pid); }
  // the productivity records of three approved reports: 5 m3 over 5 man-days each day
  for (const n of [3, 2, 1]) { const did = Number(d.prepare("INSERT INTO site_dprs (company_id, doc_no, org_project_id, dpr_site_id, dpr_date, supervisor, scope, status, requested_by, project_id, site_id, created_by) VALUES (?, ?, ?, ?, ?, 'x', 'SITE', 'SUPERSEDED', 'x', ?, ?, 'e2e')").run(c, `DPR/${T}/P${n}`, pid, site, day(-n), pid, site).lastInsertRowid);
    d.prepare("INSERT INTO prod_actuals (company_id, org_project_id, prod_site_id, work_date, activity_id, activity_code, work_type, crew_id, dpr_id, dpr_scope, qty, uom, man_days, alloc_basis, productivity, project_id, created_by, source_type) VALUES (?, ?, ?, ?, ?, 'A10', 'UOM:m3', ?, ?, 'SITE', 5000, 'm3', 5000, 'WA', 1000, ?, 'e2e', 'site_dpr')").run(c, pid, site, day(-n), a.A10, crew, did, pid); }
  d.close();
  // the periods: the month to two days ago closed, this week's in draft
  const per = await PLAN('post', '/site/periods', { projectId: pid, periodType: 'MONTH', periodEnd: day(-2), actualCost: 420000, adjustments: [{ activityCode: 'A20', qty: 5, reason: 'The measured sheet shows five cubic metres more' }] });
  const perSent = await PLAN('post', `/site/periods/${per.id}/submit`, {});
  await decide(request, c, 'PM', U('pm'), perSent.workflowInstanceId ?? (await PLAN('get', `/site/periods/${per.id}`)).workflowInstanceId);
  const per2 = await PLAN('post', '/site/periods', { projectId: pid, periodType: 'WEEK', periodEnd: today, actualCost: 50000 });
  // the norms: A10 approved, A20 in draft; the site engineer's loss
  const norm = await PLAN('post', '/site/productivity/norms', { projectId: pid, activityCode: 'A10', resourceType: 'LABOUR', outputPerUnit: 1.5, effectiveFrom: day(-30), note: 'From the BOQ resource sheet' });
  const normSent = await PLAN('post', `/site/productivity/norms/${norm.id}/submit`, {});
  await decide(request, c, 'PM', U('pm'), normSent.workflowInstanceId ?? (await PLAN('get', `/site/productivity/norms/${norm.id}`)).workflowInstanceId);
  const norm2 = await PLAN('post', '/site/productivity/norms', { projectId: pid, activityCode: 'A20', resourceType: 'LABOUR', outputPerUnit: 2, effectiveFrom: day(-30) });
  const loss = await SE('post', '/site/productivity/losses', { siteId: site, date: day(-2), activityCode: 'A10', reasonCode: 'MATERIAL_SHORTAGE', hoursLost: 4, note: 'Cement arrived late' });
  // cost control: the ledgers
  const ledger = (kind, body) => api(request, c, 'SYSADM', 'e2e-setup', 'post', `/bud/ingest/${kind}`, body);
  const line = (id, extra) => ({ lineId: id, qty: 100, ...extra });
  await ledger('commitment', { action: 'UPSERT', projectId: pid, stage: 'PO', sourceType: 'proc_po', sourceId: `PO-${T}`, docRef: `PO/${T}/1`, vendorRef: 'V-1', vendorName: 'Shree Traders', lines: [line('1', { wbsId: w1, costCodeId: c1, resourceType: 'MATERIAL', amount: 200000 })] });
  const post = (id, sourceType, lines) => ledger('actual', { action: 'POST', projectId: pid, sourceType, sourceId: id, docRef: id, vendorRef: 'V-1', vendorName: 'Shree Traders', date: today, lines });
  await post(`GD-${T}`, 'GRN_DIRECT', [line('1', { wbsId: w1, costCodeId: c1, resourceType: 'MATERIAL', amount: 130000 })]);
  await post(`GS-${T}`, 'GRN_STOCK', [line('1', { wbsId: w1, costCodeId: c1, resourceType: 'MATERIAL', amount: 50000 })]);
  await post(`BILL-${T}`, 'SUBCONTRACT_BILL', [line('1', { resourceType: 'SUBCONTRACT', qty: 1, amount: 70000 })]);
  await api(request, c, 'PCMGR', U('pcm'), 'post', '/site/control/refresh', { projectId: pid });
  const allocList = await api(request, c, 'PCMGR', U('pcm'), 'get', '/site/control/unallocated?pageSize=10'); const alloc = (Array.isArray(allocList) ? allocList : allocList?.rows ?? [])[0]?.id ?? null;
  // procurement: the free stock of the cement
  await api(request, c, 'SYSADM', 'e2e-setup', 'post', '/proc/stock/ingest', { levels: [{ itemId: item, storeCode: `${T}-S1ST`, storeName: 'Tower store', kind: 'SITE', siteId: site, freeQty: 10 }, { itemId: item, storeCode: `${T}-S2ST`, storeName: 'Yard store', kind: 'SITE', siteId: site2, freeQty: 100 }] });
  return { c, U, code, T, pid, site, site2, crew, w1, w2, today, schedule: sch.id, period: per.id, periodNo: per.docNo, period2: per2.id, period2No: per2.docNo, norm: norm.id, norm2: norm2.id, loss: loss.id, alloc, item };
}

/** The procurement pages of P411-P420 (parts 15.01 to 15.03), from the recipes of e2e/proc-requests.spec.js, proc-mrp.spec.js and proc-rfq.spec.js. Tower P with its site and yard; cement and steel
 * with a contract BOQ, an approved schedule (slab concrete five days from today) and free stock of 10 bags at the site and 100 at the yard. A material request for 40 bags approved by the construction
 * manager (still to be met) and one in draft; an approved requisition of 1,000 bags; an RFQ asking 600 of them (a partial quantity) issued to three vendors (a fourth on hold), Ambuja's
 * quotation recorded at ₹ 380 and Birla's keyed in as a draft at ₹ 360; an MRP run of 8 weeks with its open proposals; the cement's planning parameters in draft. */
export async function procPagesSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase(); const U = (k) => `${t}-${k}`; const T = code.toUpperCase();
  const db = open();
  for (const [k, roles, name] of [['se', ['SE'], 'Suresh Engineer'], ['cm', ['CM'], 'Chandra Construction'], ['ic', ['PROCIC'], 'Iqbal Buyer'], ['mgr', ['PROCMGR'], 'Meena Procurement'], ['pm', ['PM'], 'Manoj Manager'], ['plan', ['PLAN'], 'Prakash Planner'], ['pcm', ['PCMGR'], 'Priya Controls'], ['qs', ['QS'], 'Qadir Surveyor']]) person(db, c, U(k), roles, name);
  const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower P', 'BUILDING', 'ACTIVE')").run(c, `${T}-P`).lastInsertRowid);
  db.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, created_by) VALUES (?, ?, ?, 'e2e')").run(c, pid, U('pcm'));
  const s1 = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Tower site', 'ACTIVE')").run(c, pid, `${T}-S1`).lastInsertRowid);
  const s2 = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Yard site', 'ACTIVE')").run(c, pid, `${T}-S2`).lastInsertRowid);
  const cat = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'CEMENT', 'Cement', 'CMT', '[]', '[]', 'PROCMGR', 'ACTIVE')").run(c).lastInsertRowid);
  const mk = (ic, name, uom, last) => Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, last_purchase_amount) VALUES (?, ?, ?, 'MATERIAL', ?, ?, '2026-01-01', 'ACTIVE', ?)").run(c, ic, name, cat, uom, last).lastInsertRowid);
  const cement = mk('OPCX', 'Cement OPC e2e', 'bag', 38000); const steel = mk('STLX', 'TMT bars e2e', 'kg', 6500);
  const ver = Number(db.prepare("INSERT INTO proj_boq_versions (company_id, doc_no, org_project_id, vtype, version_no, name, status, created_by) VALUES (?, ?, ?, 'CONTRACT', 1, 'Contract BOQ', 'APPROVED', 'e2e')").run(c, `BQ/${T}`, pid).lastInsertRowid);
  const bl = Number(db.prepare("INSERT INTO proj_boq_lines (company_id, version_id, line_kind, item_code, description, uom, qty, rate, amount, created_by) VALUES (?, ?, 'ITEM', '1.1', 'Concrete', 'cum', 100000, 0, 0, 'e2e')").run(c, ver).lastInsertRowid);
  db.prepare("INSERT INTO proj_boq_line_norms (company_id, line_id, resource_item_id, norm_type, description, uom, qty_per_unit, wastage_pct, created_by) VALUES (?, ?, ?, 'MATERIAL', 'Cement', 'bag', 8000, 50000, 'e2e')").run(c, bl, cement);
  db.prepare("INSERT INTO proj_boq_line_norms (company_id, line_id, resource_item_id, norm_type, description, uom, qty_per_unit, wastage_pct, created_by) VALUES (?, ?, ?, 'MATERIAL', 'Steel', 'kg', 40000, 0, 'e2e')").run(c, bl, steel);
  const partner = (pc, name, status = 'ACTIVE') => { const id = Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, ?, ?, 'PRIVATE_LIMITED', ?, 'PROCMGR', 'e2e')").run(c, `${T}-${pc}`, name, name, status).lastInsertRowid);
    db.prepare("INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role, categories_json, created_by) VALUES (?, ?, 'VENDOR', '[\"CEMENT\"]', 'e2e')").run(c, id); db.prepare('INSERT INTO mdm_partner_contacts (company_id, partner_id, name, email, mobile, is_primary, created_by) VALUES (?, ?, ?, ?, ?, 1, ?)').run(c, id, name, `${pc.toLowerCase()}@vendor.example`, '9812345678', 'e2e'); return id; };
  const v1 = partner('V1', 'Ambuja Traders'); const v2 = partner('V2', 'Birla Dealers'); const v3 = partner('V3', 'Core Suppliers'); partner('VH', 'On Hold Ltd', 'ON_HOLD');
  const pr = Number(db.prepare("INSERT INTO proc_requisitions (company_id, doc_no, doc_date, org_project_id, pr_site_id, pr_source, requested_by, required_by, status, total_amount, created_by) VALUES (?, ?, ?, ?, ?, 'DIRECT', ?, ?, 'APPROVED', 38000000, 'e2e')").run(c, `PR/${T}/1`, day(0), pid, s1, U('se'), day(30)).lastInsertRowid);
  const prLine = Number(db.prepare("INSERT INTO proc_pr_lines (company_id, pr_id, line_no, item_id, qty, uom, est_rate, est_amount, valued_from, required_by, delivery_site_id, balance_qty, created_by) VALUES (?, ?, 1, ?, 1000000, 'bag', 38000, 38000000, 'MANUAL', ?, ?, 1000000, 'e2e')").run(c, pr, cement, day(30), s1).lastInsertRowid);
  db.close();
  const as = (role, user) => (m, p, d) => api(request, c, role, U(user), m, p, d);
  const SE = as('SE', 'se'); const IC = as('PROCIC', 'ic'); const PLAN = as('PLAN', 'plan');
  await api(request, c, 'SYSADM', 'e2e-setup', 'post', '/proc/stock/ingest', { levels: [{ itemId: cement, storeCode: `${T}-S1ST`, storeName: 'Tower store', kind: 'SITE', siteId: s1, freeQty: 10 }, { itemId: cement, storeCode: `${T}-S2ST`, storeName: 'Yard store', kind: 'SITE', siteId: s2, freeQty: 100 }] });
  // the schedule the run plans from: slab concrete five days from today, its BOQ line
  const cal = await PLAN('post', '/plan/calendars', { code: 'SIX', name: 'Six-day week', workWeek: '1111110', reason: 'The site works Monday to Saturday' }); await api(request, c, 'PCMGR', U('pcm'), 'post', `/plan/calendars/${cal.id}/activate`, {});
  const sch = await PLAN('post', '/plan/schedules', { projectId: pid, name: 'Schedule', calendarId: cal.id, startDate: '2026-04-06' }); await PLAN('post', `/plan/schedules/${sch.id}/import`, { rows: [{ code: 'A10', name: 'Slab concrete', duration: 14 }] });
  const d = open(); const act = d.prepare('SELECT id FROM plan_activities WHERE schedule_id = ?').get(sch.id).id;
  d.prepare("UPDATE plan_activities SET es = ?, ef = ?, qty = 100000, uom = 'cum' WHERE id = ?").run(day(5), day(18), act); d.prepare("UPDATE plan_schedules SET status = 'APPROVED' WHERE id = ?").run(sch.id); d.prepare("INSERT INTO plan_activity_boq (company_id, activity_id, boq_line_id, qty, created_by) VALUES (?, ?, ?, 100000, 'e2e')").run(c, act, bl); d.close();
  await api(request, c, 'SYSADM', 'e2e-setup', 'post', '/proc/supply/ingest', { supplies: [{ projectId: pid, itemId: cement, kind: 'PO', docRef: 'PO/E2E/1', balanceQty: 100, expectedOn: day(12) }] });
  // the material requests: one approved by the construction manager, one in draft
  const mr = await SE('post', '/proc/material-requests', { projectId: pid, siteId: s1, requiredBy: day(3), purpose: 'Slab pour on level 3', lines: [{ itemId: cement, qty: 40, uom: 'bag' }] });
  const mrSent = await SE('post', `/proc/material-requests/${mr.id}/submit`, {});
  await decide(request, c, 'CM', U('cm'), mrSent.workflowInstanceId ?? (await SE('get', `/proc/material-requests/${mr.id}`)).workflowInstanceId);
  const mr2 = await SE('post', '/proc/material-requests', { projectId: pid, siteId: s1, requiredBy: day(4), purpose: 'Plaster on level 2', lines: [{ itemId: cement, qty: 15, uom: 'bag' }] });
  // the RFQ: 600 of the 1,000 bags, three vendors, issued; Ambuja's quotation recorded, Birla's in draft
  const rfq = await IC('post', '/proc/rfqs', { projectId: pid, title: 'Cement for the slab', dueDate: day(10), terms: { delivery: 'Within 10 days at site', validityDays: 30 }, lines: [{ prLineId: prLine, qty: 600 }], vendors: [v1, v2, v3].map((vendorId) => ({ vendorId, channel: 'LINK' })) });
  await IC('post', `/proc/rfqs/${rfq.id}/issue`, {});
  const rl = (await IC('get', `/proc/rfqs/${rfq.id}`)).lines[0].id;
  const q1 = await IC('post', '/proc/quotations', { rfqId: rfq.id, vendorId: v1, validUntil: day(30), deliveryDays: 7, lines: [{ rfqLineId: rl, offeredQty: 600, rate: 380, gstRate: 18 }] });
  await IC('post', `/proc/quotations/${q1.id}/submit`, {});
  const q2 = await IC('post', '/proc/quotations', { rfqId: rfq.id, vendorId: v2, validUntil: day(30), deliveryDays: 5, lines: [{ rfqLineId: rl, offeredQty: 500, rate: 360, gstRate: 18 }] });
  // the MRP run and the cement's planning parameters in draft
  const run = await PLAN('post', '/proc/runs', { projectId: pid, horizonWeeks: 8, bufferDays: 3, includeMto: true }); await PLAN('post', `/proc/runs/${run.id}/submit`, {});
  const param = await PLAN('post', '/proc/item-params', { itemId: steel, effectiveFrom: day(0), leadTimeDays: 45, moq: 1000, packSize: 0, safetyStock: 500, longLead: true, capacityNote: 'The mill rolls 50 t a week' });
  return { c, U, code, T, pid, s1, s2, cement, steel, mr: mr.id, mrNo: mr.docNo, mr2: mr2.id, pr, prLine, rfq: rfq.id, rfqNo: rfq.docNo, q1: q1.id, q2: q2.id, run: run.id, runNo: run.docNo, param: param.id, v1, v2, v3 };
}

/** Comparative statements, purchase orders, rate contracts, service orders, service entry sheets and expediting (P421-P430), company `code`: project Tower O with one site; cement (bag) and steel (kg);
 * vendors Ambuja Traders (V1, GSTIN state 27), Birla Dealers (V2, 27), Core Suppliers (V3, 29) and one on hold; an approved requisition of 600 bags of cement and 5,000 kg of steel.
 * The cement RFQ quoted by Ambuja at 380 and Birla at 395 (600 bags each), its statement (overall L1, Ambuja) approved, the order made from it approved and sent, 200 bags of it received;
 * the steel RFQ quoted by both, its statement in draft; a direct order to Core Suppliers in draft (100 kg at 65); a steel rate contract with Birla approved (60 a kg, ceiling 10,000 kg and 6,00,000) and a
 * second in draft; a security service order approved (12 months at 40,000) with a sheet of one month sent for certification; an expediting plan of the cement order in draft. */
export async function procOrdersSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase(); const U = (k) => `${t}-${k}`; const T = code.toUpperCase();
  const db = open();
  for (const [k, roles, name] of [['ic', ['PROCIC'], 'Iqbal Buyer'], ['mgr', ['PROCMGR'], 'Meena Procurement'], ['com', ['COMMGR'], 'Kavita Commercial'], ['pm', ['PM'], 'Manoj Manager'], ['se1', ['SE'], 'Suresh Engineer'], ['se2', ['SE'], 'Sunil Engineer'], ['sk', ['SK'], 'Sanjay Stores'], ['bd', ['BD'], 'Bharat Business'], ['qs', ['QS'], 'Qadir Surveyor']]) person(db, c, U(k), roles, name);
  const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower O', 'BUILDING', 'ACTIVE')").run(c, `${T}-O`).lastInsertRowid);
  db.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, created_by) VALUES (?, ?, ?, 'e2e')").run(c, pid, U('pm'));
  const s1 = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Tower site', 'ACTIVE')").run(c, pid, `${T}-S1`).lastInsertRowid);
  const cat = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'CEMENT', 'Cement', 'CMT', '[]', '[]', 'PROCMGR', 'ACTIVE')").run(c).lastInsertRowid);
  const mk = (ic, name, uom, last) => Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, last_purchase_amount) VALUES (?, ?, ?, 'MATERIAL', ?, ?, '2026-01-01', 'ACTIVE', ?)").run(c, ic, name, cat, uom, last).lastInsertRowid);
  const cement = mk('OPCO', 'Cement OPC e2e', 'bag', 38000); const steel = mk('STLO', 'TMT bars e2e', 'kg', 6500);
  const partner = (pc, name, state, status = 'ACTIVE') => {
    const id = Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, ?, ?, 'PRIVATE_LIMITED', ?, 'PROCMGR', 'e2e')").run(c, `${T}-${pc}`, name, name, status).lastInsertRowid);
    db.prepare("INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role, categories_json, created_by) VALUES (?, ?, 'VENDOR', '[\"CEMENT\"]', 'e2e')").run(c, id);
    db.prepare("INSERT INTO mdm_partner_gstins (company_id, partner_id, state_code, gstin, created_by) VALUES (?, ?, ?, ?, 'e2e')").run(c, id, state, `${state}AAAAA${String(id % 10000).padStart(4, '0')}A1Z5`);
    db.prepare('INSERT INTO mdm_partner_contacts (company_id, partner_id, name, email, mobile, is_primary, created_by) VALUES (?, ?, ?, ?, ?, 1, ?)').run(c, id, name, `sales${id}@vendor.example`, '9812345678', 'e2e');
    return id;
  };
  const v1 = partner('V1', 'Ambuja Traders', '27'); const v2 = partner('V2', 'Birla Dealers', '27'); const v3 = partner('V3', 'Core Suppliers', '29'); partner('VH', 'On Hold Ltd', '27', 'ON_HOLD');
  const pr = Number(db.prepare("INSERT INTO proc_requisitions (company_id, doc_no, doc_date, org_project_id, pr_site_id, pr_source, requested_by, required_by, status, total_amount, created_by) VALUES (?, ?, ?, ?, ?, 'DIRECT', ?, ?, 'APPROVED', 55300000, 'e2e')").run(c, `PR/${T}/1`, day(0), pid, s1, U('se1'), day(30)).lastInsertRowid);
  const prLine = (n, item, qty, uom, rate) => Number(db.prepare("INSERT INTO proc_pr_lines (company_id, pr_id, line_no, item_id, qty, uom, est_rate, est_amount, valued_from, required_by, delivery_site_id, balance_qty, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'MANUAL', ?, ?, ?, 'e2e')").run(c, pr, n, item, qty * 1000, uom, rate, qty * rate, day(30), s1, qty * 1000).lastInsertRowid);
  const plCement = prLine(1, cement, 600, 'bag', 38000); const plSteel = prLine(2, steel, 5000, 'kg', 6500);
  db.close();
  const as = (role, user) => (m, p, d) => api(request, c, role, U(user), m, p, d);
  const IC = as('PROCIC', 'ic');
  const approvers = [['PROCMGR', 'mgr'], ['PM', 'pm'], ['COMMGR', 'com']];
  /** Every approver with a task on the instance decides, until nobody has one left. */
  const approveAll = async (instanceId) => {
    for (let pass = 0; pass < 4; pass += 1) {
      let any = false;
      for (const [role, user] of approvers) {
        const task = (await api(request, c, role, U(user), 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
        if (task) { await api(request, c, role, U(user), 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'checked' }); any = true; }
      }
      if (!any) return;
    }
  };
  const quoteRfq = async (title, line, qty, rates) => {
    const rfq = await IC('post', '/proc/rfqs', { projectId: pid, title, dueDate: day(7), lines: [{ prLineId: line, qty }], vendors: [v1, v2, v3].map((vendorId) => ({ vendorId, channel: 'LINK' })) });
    await IC('post', `/proc/rfqs/${rfq.id}/issue`, {});
    const rl = (await IC('get', `/proc/rfqs/${rfq.id}`)).lines[0].id;
    for (const [vendorId, rate] of [[v1, rates[0]], [v2, rates[1]]]) { const q = await IC('post', '/proc/quotations', { rfqId: rfq.id, vendorId, validUntil: day(30), deliveryDays: 7, lines: [{ rfqLineId: rl, offeredQty: qty, rate, gstRate: 18 }] }); await IC('post', `/proc/quotations/${q.id}/submit`, {}); }
    return rfq;
  };
  // the cement: quoted, compared, approved, ordered, approved, 200 bags received
  const rfq = await quoteRfq('Cement for the raft', plCement, 600, [380, 395]);
  const cs = await IC('post', '/proc/comparative-statements', { rfqId: rfq.id, recommendationType: 'OVERALL_L1' });
  const csSent = await IC('post', `/proc/comparative-statements/${cs.id}/submit`, {}); await approveAll(csSent.workflowInstanceId);
  const po = await IC('post', '/proc/purchase-orders', { projectId: pid, source: 'CS', csId: cs.id, vendorId: v1, deliveryDate: day(14), terms: { deliveryStateCode: '27', deliveryAddress: 'Tower site, Pune', paymentTerms: '30 days from receipt', advancePct: 10, creditDays: 30 } });
  const poSent = await IC('post', `/proc/purchase-orders/${po.id}/submit`, {}); await approveAll(poSent.workflowInstanceId);
  const poLine = (await IC('get', `/proc/purchase-orders/${po.id}`)).lines[0].id;
  await api(request, c, 'SYSADM', 'e2e-setup', 'post', '/proc/purchase-orders/receipts/ingest', { receipts: [{ poLineId: poLine, grnRef: `GRN/${T}/1`, receivedOn: day(0), qty: 200, acceptedQty: 200 }] });
  // the steel: quoted, its statement in draft
  const rfq2 = await quoteRfq('Steel for the raft', plSteel, 5000, [64, 62]);
  const cs2 = await IC('post', '/proc/comparative-statements', { rfqId: rfq2.id, recommendationType: 'OVERALL_L1' });
  // a direct order in draft
  const direct = await IC('post', '/proc/purchase-orders', { projectId: pid, source: 'DIRECT', vendorId: v3, directReason: 'Urgent binding wire for the raft cage', terms: { deliveryStateCode: '27' }, lines: [{ itemId: steel, qty: 100, uom: 'kg', rate: 65, schedule: [{ dueDate: day(20), qty: 100 }] }] });
  // the rate contracts: one approved, one in draft
  const rc = await IC('post', '/proc/rate-contracts', { title: 'Annual steel 2026-27', vendorId: v2, validFrom: day(0), validTo: day(300), ceilingValue: 600000, projectIds: [pid], lines: [{ itemId: steel, uom: 'kg', rate: 60, ceilingQty: 10000 }] });
  const rcSent = await IC('post', `/proc/rate-contracts/${rc.id}/submit`, {}); await approveAll(rcSent.workflowInstanceId);
  const rc2 = await IC('post', '/proc/rate-contracts', { title: 'Cement call-off 2027', vendorId: v1, validFrom: day(0), validTo: day(200), projectIds: [pid], lines: [{ itemId: cement, uom: 'bag', rate: 370, ceilingQty: 2000 }] });
  // the service order approved and a month's sheet sent for certification
  const so = await IC('post', '/proc/service-orders', { projectId: pid, vendorId: v3, title: 'Site security', scope: 'Round-the-clock security of the site for twelve months', startDate: day(-60), endDate: day(300), lines: [{ description: 'Security guards', pricingKind: 'PER_MONTH', uom: 'month', qty: 12, rate: 40000 }] });
  const soSent = await IC('post', `/proc/service-orders/${so.id}/submit`, {}); await approveAll(soSent.workflowInstanceId);
  const soLine = (await IC('get', `/proc/service-orders/${so.id}`)).lines[0].id;
  const se = await api(request, c, 'SE', U('se1'), 'post', '/proc/service-entries', { soId: so.id, periodFrom: day(-30), periodTo: day(-1), lines: [{ soLineId: soLine, qty: 1 }] });
  await api(request, c, 'SE', U('se1'), 'post', `/proc/service-entries/${se.id}/submit`, {});
  // the expediting plan of the cement order
  const plan = await IC('post', '/proc/expediting-plans', { poId: po.id, requiredOnSite: day(10), transitDays: 3, longLead: false, inspectionRequired: false, expediter: 'Iqbal' });
  return { c, U, code, T, pid, s1, cement, steel, v1, v2, v3, pr, plCement, plSteel, rfq: rfq.id, rfqNo: rfq.docNo, cs: cs.id, csNo: cs.docNo, cs2: cs2.id, cs2No: cs2.docNo, po: po.id, poNo: po.docNo, poLine, direct: direct.id, directNo: direct.docNo, rc: rc.id, rcNo: rc.docNo, rc2: rc2.id, so: so.id, soNo: so.docNo, soLine, se: se.id, seNo: se.docNo, plan: plan.id, planNo: plan.docNo };
}

/** Inspections, shipments, prequalifications, the approved vendor list, scorecards, ranking, rate intelligence and the procurement dashboard (P431-P440), company `code`: project Tower V with one site
 * and project Tower W with nothing bought; categories Cement and Steel; cement (bag) with five market rates over 40 days (390 to 410) and the latest MRP run of Tower V needing 100 bags; vendors Ambuja
 * Traders (V1) and Birla Dealers (V2). An approved order to Ambuja of 2,000 bags (4,00,000), due in 60 days, with no plan; a final inspection of it in draft and a stage inspection that passed and waits
 * for the quality engineer's review; a shipment of 100 bags planned (LR given) and one of 50 bags on its way (dispatched yesterday, its clearance not required). Ambuja prequalified (80 %, Cement, WEST) and approved, so on the list; Birla's
 * prequalification in draft. A safety input of 90 % for Ambuja and its scorecard of the last quarter worked out. */
export async function procVendorsSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase(); const U = (k) => `${t}-${k}`; const T = code.toUpperCase();
  const db = open();
  for (const [k, roles, name] of [['ic', ['PROCIC'], 'Iqbal Buyer'], ['mgr', ['PROCMGR'], 'Meena Procurement'], ['qce', ['QCE'], 'Kiran Quality'], ['qce2', ['QCE'], 'Lata Quality'], ['qcm', ['QCMGR'], 'Mohan Quality'], ['dir', ['DIR'], 'Devika Director'], ['hse', ['HSEO'], 'Harish Safety'], ['pm', ['PM'], 'Manoj Manager'], ['sk', ['SK'], 'Sanjay Stores'], ['bd', ['BD'], 'Bharat Business']]) person(db, c, U(k), roles, name);
  const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower V', 'BUILDING', 'ACTIVE')").run(c, `${T}-V`).lastInsertRowid);
  db.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, created_by) VALUES (?, ?, ?, 'e2e')").run(c, pid, U('pm'));
  const pid2 = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower W', 'BUILDING', 'ACTIVE')").run(c, `${T}-W`).lastInsertRowid);
  db.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, created_by) VALUES (?, ?, ?, 'e2e')").run(c, pid2, U('pm'));
  db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Tower site', 'ACTIVE')").run(c, pid, `${T}-S1`);
  const cat = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'CEMENT', 'Cement', 'CMT', '[]', '[]', 'PROCMGR', 'ACTIVE')").run(c).lastInsertRowid);
  const cat2 = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'STEEL', 'Steel', 'STL', '[]', '[]', 'PROCMGR', 'ACTIVE')").run(c).lastInsertRowid);
  const cement = Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, standard_amount) VALUES (?, ?, 'Cement OPC 53', 'MATERIAL', ?, 'bag', '2026-01-01', 'ACTIVE', 38000)").run(c, `${T}-CEM`, cat).lastInsertRowid);
  const vendor = (pc, name) => { const id = Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, ?, ?, 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'e2e')").run(c, `${T}-${pc}`, name, name).lastInsertRowid);
    db.prepare("INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role, categories_json, regions_json, created_by) VALUES (?, ?, 'VENDOR', '[]', '[]', 'e2e')").run(c, id); return id; };
  const v1 = vendor('V1', 'Ambuja Traders'); const v2 = vendor('V2', 'Birla Dealers');
  const po = Number(db.prepare("INSERT INTO proc_purchase_orders (company_id, doc_no, doc_date, org_project_id, vendor_id, po_source, status, requested_by, total_amount, approved_at, created_by) VALUES (?, ?, ?, ?, ?, 'DIRECT', 'APPROVED', ?, 40000000, ?, 'e2e')").run(c, `${T}/PO/1`, day(-10), pid, v1, U('ic'), `${day(-10)}T05:00:00.000Z`).lastInsertRowid);
  const poLine = Number(db.prepare("INSERT INTO proc_po_lines (company_id, po_id, line_no, item_id, description, qty, uom, rate, line_amount, balance_qty, created_by) VALUES (?, ?, 1, ?, 'Cement OPC 53', 2000000, 'bag', 20000, 40000000, 2000000, 'e2e')").run(c, po, cement).lastInsertRowid);
  db.prepare("INSERT INTO proc_po_schedules (company_id, po_id, po_line_id, due_date, qty, created_by) VALUES (?, ?, ?, ?, 2000000, 'e2e')").run(c, po, poLine, day(60));
  [[390, 40], [395, 30], [400, 20], [405, 12], [410, 6]].forEach(([rate, n], i) => db.prepare("INSERT INTO rti_observations (company_id, item_id, region_code, obs_date, rate, uom, landed_rate, base_uom, base_landed_rate, basis, created_by, source_type, source_id) VALUES (?, ?, 'ALL', ?, ?, 'bag', ?, 'bag', ?, 'LANDED', 'e2e', 'SURVEY', ?)").run(c, cement, day(-n), rate * 100, rate * 100, rate * 100, `E2E-${i}`));
  const run = Number(db.prepare("INSERT INTO proc_mrp_runs (company_id, doc_no, doc_date, org_project_id, status, run_at) VALUES (?, ?, ?, ?, 'COMPLETED', ?)").run(c, `${T}/MRP/1`, day(0), pid, `${day(0)}T01:00:00.000Z`).lastInsertRowid);
  db.prepare("INSERT INTO proc_mrp_lines (company_id, run_id, item_id, week_start, net_req, created_by) VALUES (?, ?, ?, ?, 100000, 'e2e')").run(c, run, cement, day(7));
  db.close();
  const as = (role, user) => (m, p, d) => api(request, c, role, U(user), m, p, d);
  const IC = as('PROCIC', 'ic'); const QCE = as('QCE', 'qce');
  const approvers = [['PROCMGR', 'mgr'], ['QCMGR', 'qcm'], ['DIR', 'dir']];
  const approveAll = async (instanceId) => {
    for (let pass = 0; pass < 4; pass += 1) {
      let any = false;
      for (const [role, user] of approvers) {
        const task = (await api(request, c, role, U(user), 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
        if (task) { await api(request, c, role, U(user), 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'checked' }); any = true; }
      }
      if (!any) return;
    }
  };
  // inspections: a final one in draft; a stage one passed and sent for the release note
  const insp = await QCE('post', '/proc/inspections', { poId: po, itype: 'FINAL', callDate: day(20), inspector: 'R. Kulkarni', location: 'Works, Pune', scope: 'Final inspection of the cement lots' });
  const insp2 = await QCE('post', '/proc/inspections', { poId: po, itype: 'STAGE', callDate: day(-2), inspector: 'S. Patil', location: 'Works, Pune' });
  await QCE('post', `/proc/inspections/${insp2.id}/result`, { inspectionDate: day(-1), result: 'PASSED' });
  await QCE('post', `/proc/inspections/${insp2.id}/submit`, {});
  // shipments: one planned, one on its way
  const sh = await IC('post', '/proc/shipments', { poId: po, transporter: 'VRL Logistics', vehicleNo: 'MH12AB1234', lrNo: 'LR-1001', eta: day(15), lines: [{ poLineId: poLine, qty: 100 }] });
  const sh2 = await IC('post', '/proc/shipments', { poId: po, transporter: 'TCI Freight', lrNo: 'LR-1002', eta: day(5), lines: [{ poLineId: poLine, qty: 50 }] });
  { const d = open(); d.prepare("UPDATE xpd_shipments SET status = 'IN_TRANSIT', dispatched_on = ?, clearance = 'NOT_REQUIRED' WHERE id = ?").run(day(-1), sh2.id); d.prepare("INSERT INTO xpd_shipment_events (company_id, shipment_id, event_at, location, note, eta_after, project_id, created_by, source_type) VALUES (?, ?, ?, 'Pune', 'Dispatched', ?, ?, 'e2e', 'api')").run(c, sh2.id, `${day(-1)}T06:00:00.000Z`, day(5), pid); d.close(); }
  // prequalifications: Ambuja approved (on the list), Birla in draft
  const answers = ['FINANCIALS', 'EXPERIENCE', 'CAPACITY', 'CERTIFICATIONS', 'REFERENCES'].map((section) => ({ section, score: 80 }));
  const pq = await IC('post', '/proc/prequalifications', { partnerId: v1, categoryIds: [cat], regions: ['WEST'], validUntil: day(365), answers });
  const pqSent = await IC('post', `/proc/prequalifications/${pq.id}/submit`, {}); await approveAll(pqSent.workflowInstanceId);
  const pq2 = await IC('post', '/proc/prequalifications', { partnerId: v2, categoryIds: [cat2], regions: ['NORTH'], answers: answers.slice(0, 3) });
  // the safety input and the scorecard of the last quarter
  const y = Number(day(0).slice(0, 4)); const q = Math.floor((Number(day(0).slice(5, 7)) - 1) / 3); const period = q === 0 ? `${y - 1}-Q4` : `${y}-Q${q}`;
  await api(request, c, 'HSEO', U('hse'), 'post', '/proc/vendor-scorecards/inputs', { partnerId: v1, period, kind: 'SAFETY', value: 90 });
  await api(request, c, 'PROCMGR', U('mgr'), 'post', '/proc/vendor-scorecards/compute', { partnerId: v1, period });
  return { c, U, code, T, pid, pid2, cat, cat2, cement, v1, v2, po, poNo: `${T}/PO/1`, poLine, insp: insp.id, inspNo: insp.docNo, insp2: insp2.id, insp2No: insp2.docNo, sh: sh.id, shNo: sh.docNo, sh2: sh2.id, sh2No: sh2.docNo, pq: pq.id, pqNo: pq.docNo, pq2: pq2.id, pq2No: pq2.docNo, period };
}

/** P441-P450: the procurement reports (spend, cycle time, compliance) and the stores pages (dashboard, stores and bins, balances, ledger, valuation, adjustments, posting).
 * Projects Tower X (one site) and Tower Y (nothing bought, no store); categories Cement and Steel; vendors Ambuja Traders and Birla Dealers.
 * Procurement: a requisition approved 20 days ago and an emergency one approved 5 days ago (Tower X); a direct order of 1,000 bags of cement (₹4,00,000) to Ambuja approved 10 days ago against the
 * first requisition (a cycle of 10 days); an order of 2 MT of steel (₹1,50,000) to Birla from a comparative statement approved 3 days ago; two statements approved, one not the lowest quote.
 * Stores: the site store X-SS of Tower X (approved by a second store manager, a bin A-01 added) and the central warehouse CW-1 (common pool); cement received 100 bags at ₹400 and 100 at ₹420 and
 * 50 issued (150 bags, ₹61,500 at the weighted average, below its reorder level of 500); steel 10 MT at ₹60,000 in CW-1 (₹6,00,000); 20 bags of cement reserved; an adjustment of −3 bags in draft
 * and one of −2 bags sent for approval. */
export async function storesReportsSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase(); const U = (k) => `${t}-${k}`; const T = code.toUpperCase();
  const db = open();
  for (const [k, roles, name] of [['mgr', ['PROCMGR'], 'Meena Procurement'], ['ic', ['PROCIC'], 'Iqbal Buyer'], ['sm1', ['STOREMGR'], 'Sunil Stores'], ['sm2', ['STOREMGR'], 'Shobha Stores'], ['sk', ['SK'], 'Sanjay Keeper'], ['bd', ['BD'], 'Bharat Business'], ['pm', ['PM'], 'Manoj Manager']]) person(db, c, U(k), roles, name);
  const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower X', 'BUILDING', 'ACTIVE')").run(c, `${T}-X`).lastInsertRowid);
  db.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, created_by) VALUES (?, ?, ?, 'e2e')").run(c, pid, U('pm'));
  const pid2 = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower Y', 'BUILDING', 'ACTIVE')").run(c, `${T}-Y`).lastInsertRowid);
  db.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, created_by) VALUES (?, ?, ?, 'e2e')").run(c, pid2, U('pm'));
  const s1 = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Tower X site', 'ACTIVE')").run(c, pid, `${T}-S1`).lastInsertRowid);
  const cat = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'CEMENT', 'Cement', 'CMT', '[]', '[]', 'PROCMGR', 'ACTIVE')").run(c).lastInsertRowid);
  const cat2 = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'STEEL', 'Steel', 'STL', '[]', '[]', 'PROCMGR', 'ACTIVE')").run(c).lastInsertRowid);
  const cement = Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, stock_tracked, reorder_level, standard_amount) VALUES (?, ?, 'Cement OPC 53', 'MATERIAL', ?, 'bag', '2026-01-01', 'ACTIVE', 1, 500000, 40000)").run(c, `${T}-CEM`, cat).lastInsertRowid);
  const steel = Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, stock_tracked, reorder_level, standard_amount) VALUES (?, ?, 'TMT bar 12 mm', 'MATERIAL', ?, 'MT', '2026-01-01', 'ACTIVE', 1, 0, 7500000)").run(c, `${T}-STL`, cat2).lastInsertRowid);
  const vendor = (pc, name) => { const id = Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, ?, ?, 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'e2e')").run(c, `${T}-${pc}`, name, name).lastInsertRowid);
    db.prepare("INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role, categories_json, regions_json, created_by) VALUES (?, ?, 'VENDOR', '[]', '[]', 'e2e')").run(c, id); return id; };
  const v1 = vendor('V1', 'Ambuja Traders'); const v2 = vendor('V2', 'Birla Dealers');
  const at = (n) => `${day(n)}T05:00:00.000Z`;
  const pr = Number(db.prepare("INSERT INTO proc_requisitions (company_id, doc_no, doc_date, org_project_id, pr_site_id, pr_source, requested_by, required_by, status, total_amount, approved_at, created_by) VALUES (?, ?, ?, ?, ?, 'DIRECT', ?, ?, 'APPROVED', 40000000, ?, 'e2e')").run(c, `${T}/PR/1`, day(-21), pid, s1, U('ic'), day(30), at(-20)).lastInsertRowid);
  const prLine = Number(db.prepare("INSERT INTO proc_pr_lines (company_id, pr_id, line_no, item_id, qty, uom, est_rate, est_amount, valued_from, required_by, delivery_site_id, balance_qty, created_by) VALUES (?, ?, 1, ?, 1000000, 'bag', 40000, 40000000, 'MANUAL', ?, ?, 0, 'e2e')").run(c, pr, cement, day(30), s1).lastInsertRowid);
  const em = Number(db.prepare("INSERT INTO proc_requisitions (company_id, doc_no, doc_date, org_project_id, pr_site_id, pr_source, requested_by, required_by, status, total_amount, approved_at, is_emergency, emergency_reason, created_by) VALUES (?, ?, ?, ?, ?, 'DIRECT', ?, ?, 'APPROVED', 15000000, ?, 1, 'Slab pour held for want of steel', 'e2e')").run(c, `${T}/PR/2`, day(-5), pid, s1, U('ic'), day(2), at(-5)).lastInsertRowid);
  db.prepare("INSERT INTO proc_pr_lines (company_id, pr_id, line_no, item_id, qty, uom, est_rate, est_amount, valued_from, required_by, delivery_site_id, balance_qty, created_by) VALUES (?, ?, 1, ?, 2000, 'MT', 7500000, 15000000, 'MANUAL', ?, ?, 0, 'e2e')").run(c, em, steel, day(2), s1);
  const po = Number(db.prepare("INSERT INTO proc_purchase_orders (company_id, doc_no, doc_date, org_project_id, vendor_id, po_source, direct_reason, status, requested_by, total_amount, approved_at, created_by) VALUES (?, ?, ?, ?, ?, 'DIRECT', 'Rate contract vendor, urgent pour', 'APPROVED', ?, 40000000, ?, 'e2e')").run(c, `${T}/PO/1`, day(-10), pid, v1, U('ic'), at(-10)).lastInsertRowid);
  db.prepare("INSERT INTO proc_po_lines (company_id, po_id, line_no, item_id, pr_line_id, description, qty, uom, rate, line_amount, balance_qty, created_by) VALUES (?, ?, 1, ?, ?, 'Cement OPC 53', 1000000, 'bag', 40000, 40000000, 1000000, 'e2e')").run(c, po, cement, prLine);
  const rfq = (n) => Number(db.prepare("INSERT INTO proc_rfqs (company_id, doc_no, doc_date, org_project_id, title, due_date, requested_by, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, 'e2e')").run(c, `${T}/RFQ/${n}`, day(-9), pid, `Steel lot ${n}`, day(-6), U('ic')).lastInsertRowid);
  const cs = (n, nonL1) => Number(db.prepare("INSERT INTO proc_comparative_statements (company_id, doc_no, doc_date, rfq_id, org_project_id, requested_by, status, non_l1, reason_code, total_value, approved_at, created_by) VALUES (?, ?, ?, ?, ?, ?, 'APPROVED', ?, ?, 15000000, ?, 'e2e')").run(c, `${T}/CS/${n}`, day(-4), rfq(n), pid, U('ic'), nonL1, nonL1 ? 'DELIVERY' : null, at(-4)).lastInsertRowid);
  const csId = cs(1, 1); cs(2, 0);
  const po2 = Number(db.prepare("INSERT INTO proc_purchase_orders (company_id, doc_no, doc_date, org_project_id, vendor_id, po_source, cs_id, status, requested_by, total_amount, approved_at, created_by) VALUES (?, ?, ?, ?, ?, 'CS', ?, 'APPROVED', ?, 15000000, ?, 'e2e')").run(c, `${T}/PO/2`, day(-3), pid, v2, csId, U('ic'), at(-3)).lastInsertRowid);
  db.prepare("INSERT INTO proc_po_lines (company_id, po_id, line_no, item_id, description, qty, uom, rate, line_amount, balance_qty, created_by) VALUES (?, ?, 1, ?, 'TMT bar 12 mm', 2000, 'MT', 7500000, 15000000, 2000, 'e2e')").run(c, po2, steel);
  db.close();
  // stores: made by one store manager, approved by the other
  const SM = (m, p, d) => api(request, c, 'STOREMGR', U('sm1'), m, p, d);
  const approve = async (instanceId) => {
    const task = (await api(request, c, 'STOREMGR', U('sm2'), 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
    if (!task) throw new Error(`no task for instance ${instanceId}`);
    await api(request, c, 'STOREMGR', U('sm2'), 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'checked' });
  };
  const store = async (scode, name, type, projectId, siteId) => {
    const s = await SM('post', '/inv/stores', { code: scode, name, type, projectId, siteId, keepers: [U('sk')], valuation: 'WAVG' });
    const sent = await SM('post', `/inv/stores/${s.id}/submit`, {}); await approve(sent.workflowInstanceId); return s.id;
  };
  const ss = await store(`${T.slice(-4)}-SS`, 'Tower X site store', 'SITE_STORE', pid, s1);
  const cw = await store(`${T.slice(-4)}-CW`, 'Central warehouse', 'CENTRAL_WAREHOUSE', null, null);
  await SM('post', `/inv/stores/${ss}/bins`, { code: 'A-01', zone: 'A', rack: '1', shelf: '1' });
  const move = (b) => SM('post', '/inv/movements', { reason: 'Stock taken on from the site register', ...b });
  await move({ storeId: ss, itemId: cement, type: 'RECEIPT', qty: 100, rate: 400, date: day(-8) });
  await move({ storeId: ss, itemId: cement, type: 'RECEIPT', qty: 100, rate: 420, date: day(-6) });
  await move({ storeId: ss, itemId: cement, type: 'ISSUE', qty: 50, date: day(-2) });
  await move({ storeId: cw, itemId: steel, type: 'RECEIPT', qty: 10, rate: 60000, date: day(-7) });
  await SM('post', '/inv/reservations', { storeId: ss, itemId: cement, qty: 20, sourceType: 'WORK_AUTHORISATION', sourceId: 'WA-17', neededBy: day(5) });
  const adj = await SM('post', '/inv/adjustments', { storeId: ss, type: 'QUANTITY', reason: 'Count found 3 bags short', lines: [{ itemId: cement, qtyDelta: -3 }] });
  const adj2 = await SM('post', '/inv/adjustments', { storeId: ss, type: 'QUANTITY', reason: 'Two bags set hard in the rain', lines: [{ itemId: cement, qtyDelta: -2 }] });
  await SM('post', `/inv/adjustments/${adj2.id}/submit`, {});
  return { c, U, code, T, pid, pid2, s1, cat, cat2, cement, steel, v1, v2, pr, em, po, po2, poNo: `${T}/PO/1`, po2No: `${T}/PO/2`, ss, cw, ssCode: `${T.slice(-4)}-SS`, cwCode: `${T.slice(-4)}-CW`, adj: adj.id, adjNo: adj.docNo, adj2: adj2.id, adj2No: adj2.docNo };
}

/** The gate, receipt and issue pages of part 16.02-16.04 (P451-P460). Project "Tower Z" with its site, an active site store (bin MAIN) kept by the storekeeper, cement (bag), the vendor Ambuja
 * Traders and its approved order PO/1 (1,000 bags at ₹400). At the gate: MH12AB1234 unloading the order (challan CH-77, for a new receipt) and KA01CD5678 handed over and waiting to leave. A returnable
 * pass (a bar bending machine to the workshop, back in 7 days) approved by the construction manager, with its QR code. A receipt of 100 bags (90 accepted, held for inspection) against the order, approved, and a return of
 * 5 bags of it waiting for the procurement manager. Stock of 300 bags at ₹40 in the store, a work authorisation for 100 bags (activity Slab, WBS Frame) and a slip of 20 bags against it ready to hand over. */
export async function inwardSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase(); const U = (k) => `${t}-${k}`; const T = code.toUpperCase();
  const db = open();
  for (const [k, roles, name] of [['guard', ['GUARD'], 'Gopal Guard'], ['sk', ['SK'], 'Sanjay Keeper'], ['sm1', ['STOREMGR'], 'Sunil Stores'], ['cm', ['CM'], 'Chetan Construction'], ['pr', ['PROCMGR'], 'Meena Procurement'], ['qc', ['QCE'], 'Qadir Quality'], ['bd', ['BD'], 'Bharat Business'], ['acc', ['ACCMGR'], 'Asha Accounts']]) person(db, c, U(k), roles, name);
  const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower Z', 'BUILDING', 'ACTIVE')").run(c, `${T}-Z`).lastInsertRowid);
  const site = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Tower Z site', 'ACTIVE')").run(c, pid, `${T}-ZS`).lastInsertRowid);
  const cat = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'CEMENT', 'Cement', 'CEM', '[]', '[]', 'PROCMGR', 'ACTIVE')").run(c).lastInsertRowid);
  const item = Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, stock_tracked) VALUES (?, ?, 'Cement OPC 53', 'MATERIAL', ?, 'bag', '2026-01-01', 'ACTIVE', 1)").run(c, `${T}-CEM`, cat).lastInsertRowid);
  const vendor = Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, 'Ambuja Traders', 'Ambuja Traders', 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'e2e')").run(c, `${T}-V`).lastInsertRowid);
  db.prepare("INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role, categories_json, regions_json, created_by) VALUES (?, ?, 'VENDOR', '[]', '[]', 'e2e')").run(c, vendor);
  const po = Number(db.prepare("INSERT INTO proc_purchase_orders (company_id, doc_no, doc_date, org_project_id, po_site_id, vendor_id, status, requested_by, created_by) VALUES (?, ?, ?, ?, ?, ?, 'APPROVED', 'e2e', 'e2e')").run(c, `PO/${T}/1`, day(-5), pid, site, vendor).lastInsertRowid);
  const pol = Number(db.prepare("INSERT INTO proc_po_lines (company_id, po_id, line_no, item_id, description, qty, uom, rate, balance_qty, created_by) VALUES (?, ?, 1, ?, 'Cement OPC 53', 1000000, 'bag', 40000, 1000000, 'e2e')").run(c, po, item).lastInsertRowid);
  const st = Number(db.prepare("INSERT INTO inv_stores (company_id, code, name, store_type, org_project_id, org_site_id, keeper_ids_json, store_status, requested_by, created_by) VALUES (?, ?, 'Tower Z store', 'SITE_STORE', ?, ?, ?, 'ACTIVE', 'e2e', 'e2e')").run(c, `${T.slice(-4)}-ST`, pid, site, JSON.stringify([U('sk')])).lastInsertRowid);
  db.prepare("INSERT INTO inv_bins (company_id, store_id, code, is_default, created_by) VALUES (?, ?, 'MAIN', 1, 'e2e')").run(c, st);
  const gate = (n, vehicle, status, extra = {}) => Number(db.prepare("INSERT INTO inv_gate_inward (company_id, doc_no, entry_date, org_project_id, org_site_id, vehicle_no, driver_name, material_desc, po_id, vendor_id, challan_no, unloading_store_id, status, requested_by, time_in, created_by) VALUES (?, ?, ?, ?, ?, ?, 'Ramesh Patil', 'OPC 53 cement', ?, ?, ?, ?, ?, 'e2e', ?, 'e2e')")
    .run(c, `GIN/${T}/${n}`, day(0), pid, site, vehicle, po, vendor, extra.challan ?? null, st, status, new Date(Date.now() - n * 3_600_000).toISOString()).lastInsertRowid);
  const unloading = gate(1, 'MH12AB1234', 'UNLOADING', { challan: 'CH-77' }); const waiting = gate(2, 'KA01CD5678', 'HANDED_OVER');
  const wbs = Number(db.prepare("INSERT INTO proj_wbs (company_id, project_id, code, name, level, weight, created_by) VALUES (?, ?, 'W1', 'Frame', 1, 0, 'e2e')").run(c, pid).lastInsertRowid);
  const cal = Number(db.prepare("INSERT INTO plan_calendars (company_id, code, name, status, created_by) VALUES (?, 'C1', 'Calendar', 'ACTIVE', 'e2e')").run(c).lastInsertRowid);
  const sch = Number(db.prepare("INSERT INTO plan_schedules (company_id, doc_no, doc_date, org_project_id, name, calendar_id, start_date, status, created_by) VALUES (?, ?, ?, ?, 'Plan', ?, ?, 'APPROVED', 'e2e')").run(c, `SCH/${T}`, day(0), pid, cal, day(0)).lastInsertRowid);
  const act = Number(db.prepare("INSERT INTO plan_activities (company_id, schedule_id, code, name, created_by) VALUES (?, ?, 'A1', 'Slab', 'e2e')").run(c, sch).lastInsertRowid);
  const wa = Number(db.prepare("INSERT INTO site_work_authorisations (company_id, wa_no, org_project_id, wa_site_id, plan_date, activity_id, wbs_id, planned_qty, start_time, end_time, supervisor, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, 1000, '08:00', '17:00', 'x', 'APPROVED', 'e2e')").run(c, `WA/${T}/1`, pid, site, day(0), act, wbs).lastInsertRowid);
  db.prepare("INSERT INTO site_wa_resources (company_id, wa_id, resource_type, item_id, res_key, label, uom, planned_qty) VALUES (?, ?, 'MATERIAL', ?, ?, 'Cement', 'bag', 100000)").run(c, wa, item, `item:${item}`);
  db.close();
  const as = (role, k) => (m, p, d) => api(request, c, role, U(k), m, p, d);
  const SK = as('SK', 'sk'); const SM = as('STOREMGR', 'sm1');
  // the returnable pass, approved by the construction manager
  const pass = await SK('post', '/inv/passes', { siteId: site, type: 'RETURNABLE', expectedReturn: day(7), destination: 'Workshop, Pune', purpose: 'Repair of the bending arm', vehicleNo: 'MH14XY9999', items: [{ description: 'Bar bending machine', qty: 1, uom: 'nos' }] });
  const sentPass = await SK('post', `/inv/passes/${pass.id}/submit`, {});
  await decide(request, c, 'CM', U('cm'), sentPass.workflowInstanceId);
  // a receipt against the order, approved, and a return of part of it waiting for the procurement manager
  const grn = await SK('post', '/inv/grns', { storeId: st, poId: po, challanNo: 'CH-70', lines: [{ poLineId: pol, receivedQty: 100, acceptedQty: 90, inspectionRequired: true }] });
  const sentGrn = await SK('post', `/inv/grns/${grn.id}/submit`, {});
  await decide(request, c, 'CM', U('cm'), sentGrn.workflowInstanceId);
  const grnLine = (await SK('get', `/inv/grns/${grn.id}`)).lines[0].id;
  const rtv = await SK('post', '/inv/rtvs', { grnId: grn.id, reason: 'Ten bags torn at unloading', lines: [{ grnLineId: grnLine, qty: 5 }] });
  await SK('post', `/inv/rtvs/${rtv.id}/submit`, {});
  // stock, and a slip against the work authorisation ready to hand over
  await SM('post', '/inv/movements', { storeId: st, itemId: item, type: 'RECEIPT', qty: 300, rate: 40, date: day(0), reason: 'Opening stock for the slab' });
  const issue = await SK('post', '/inv/issues', { storeId: st, waId: wa, type: 'OWN_CREW', issuedTo: { type: 'PERSON', name: 'Mason gang A' }, lines: [{ itemId: item, qty: 20 }] });
  await SK('post', `/inv/issues/${issue.id}/submit`, {});
  const passNo = (await SK('get', `/inv/passes/${pass.id}`));
  return { c, U, T, code, pid, site, item, vendor, po, pol, poNo: `PO/${T}/1`, st, stCode: `${T.slice(-4)}-ST`, unloading, waiting, wa, waNo: `WA/${T}/1`, pass: pass.id, passNo: passNo.docNo, qr: passNo.qrCode, grn: grn.id, grnNo: grn.docNo, rtv: rtv.id, rtvNo: rtv.docNo, issue: issue.id, issueNo: issue.docNo };
}

/** The stores movement pages (parts 16.04-16.06, P461-P470): returns from site, the subcontractor free issue, transfers between stores, counts and scrap.
 * Project Tower M with one site, cement (bag), a subcontractor "Shuttering" and the plaster norm of 8 bags a unit with 50 % wastage (inv-issue.spec.js); a work authorisation for 1,000 bags. Store A
 * (keepers sk and sk2, 300 bags at ₹40), store B (keeper sk2, nothing yet) and store C (keepers sk and sk2, 50 bags at ₹40).
 * Issues out of A, each handed over with the receiver code: 60 bags to mason gang A, and 30 bags free to the subcontractor; 2 units certified for the subcontractor this month by the surveyor.
 * A site return of 20 bags of the gang's issue sent to the store manager. A transfer A → B of 60 bags approved by the construction manager and dispatched (in transit), and a draft A → B of 10.
 * Store C counted (48 found, a recount of 48) and closed: in review with a variance of −2. Store A's cycle count approved and running (nothing counted). Scrap in A: "Steel off-cuts" (2 lot) held,
 * and "Torn cement bags" (5 lot) on a write-off sent for approval. */
export async function movementSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase(); const U = (k) => `${t}-${k}`; const T = code.toUpperCase();
  const db = open();
  for (const [k, roles, name] of [['sk', ['SK'], 'Sanjay Keeper'], ['sk2', ['SK'], 'Kiran Keeper'], ['sm1', ['STOREMGR'], 'Sunil Stores'], ['sm2', ['STOREMGR'], 'Sarita Stores'], ['cm', ['CM'], 'Chetan Construction'], ['qs', ['QS'], 'Quresh Surveyor'], ['pr', ['PROCMGR'], 'Meena Procurement'], ['bd', ['BD'], 'Bharat Business']]) person(db, c, U(k), roles, name);
  const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower M', 'BUILDING', 'ACTIVE')").run(c, `${T}-M`).lastInsertRowid);
  const site = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Tower M site', 'ACTIVE')").run(c, pid, `${T}-MS`).lastInsertRowid);
  const cat = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'CEMENT', 'Cement', 'CEM', '[]', '[]', 'PROCMGR', 'ACTIVE')").run(c).lastInsertRowid);
  const item = Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, stock_tracked) VALUES (?, ?, 'Cement OPC 53', 'MATERIAL', ?, 'bag', '2026-01-01', 'ACTIVE', 1)").run(c, `${T}-CEM`, cat).lastInsertRowid);
  const sub = Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, ?, 'Shuttering', 'PRIVATE_LIMITED', 'ACTIVE', 'COMMGR', 'e2e')").run(c, `${T}-SUB`, `${T} Shuttering Ltd`).lastInsertRowid);
  const wbs = Number(db.prepare("INSERT INTO proj_wbs (company_id, project_id, code, name, level, weight, created_by) VALUES (?, ?, 'W1', 'Frame', 1, 0, 'e2e')").run(c, pid).lastInsertRowid);
  const cal = Number(db.prepare("INSERT INTO plan_calendars (company_id, code, name, status, created_by) VALUES (?, 'C1', 'Calendar', 'ACTIVE', 'e2e')").run(c).lastInsertRowid);
  const sch = Number(db.prepare("INSERT INTO plan_schedules (company_id, doc_no, doc_date, org_project_id, name, calendar_id, start_date, status, created_by) VALUES (?, ?, ?, ?, 'Plan', ?, ?, 'APPROVED', 'e2e')").run(c, `SCH/${T}`, day(0), pid, cal, day(0)).lastInsertRowid);
  const act = Number(db.prepare("INSERT INTO plan_activities (company_id, schedule_id, code, name, created_by) VALUES (?, ?, 'A1', 'Slab', 'e2e')").run(c, sch).lastInsertRowid);
  const wa = Number(db.prepare("INSERT INTO site_work_authorisations (company_id, wa_no, org_project_id, wa_site_id, plan_date, activity_id, wbs_id, planned_qty, start_time, end_time, supervisor, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, 1000, '08:00', '17:00', 'x', 'APPROVED', 'e2e')").run(c, `WA/${T}/1`, pid, site, day(0), act, wbs).lastInsertRowid);
  db.prepare("INSERT INTO site_wa_resources (company_id, wa_id, resource_type, item_id, res_key, label, uom, planned_qty) VALUES (?, ?, 'MATERIAL', ?, ?, 'Cement', 'bag', 1000000)").run(c, wa, item, `item:${item}`);
  const ver = Number(db.prepare("INSERT INTO proj_boq_versions (company_id, doc_no, org_project_id, vtype, version_no, name, created_by) VALUES (?, ?, ?, 'CONTRACT', 1, 'Contract', 'e2e')").run(c, `BOQ/${T}`, pid).lastInsertRowid);
  const bl = Number(db.prepare("INSERT INTO proj_boq_lines (company_id, version_id, line_kind, item_code, description, uom, qty, created_by) VALUES (?, ?, 'ITEM', '1.1', 'Plaster', 'm3', 100000, 'e2e')").run(c, ver).lastInsertRowid);
  db.prepare("INSERT INTO proj_boq_line_norms (company_id, line_id, resource_item_id, norm_type, description, uom, qty_per_unit, wastage_pct, created_by) VALUES (?, ?, ?, 'MATERIAL', 'Cement', 'bag', 8000, 50000, 'e2e')").run(c, bl, item);
  const store = (k, name, keepers) => { const s = Number(db.prepare("INSERT INTO inv_stores (company_id, code, name, store_type, org_project_id, org_site_id, keeper_ids_json, store_status, requested_by, created_by) VALUES (?, ?, ?, 'SITE_STORE', ?, ?, ?, 'ACTIVE', 'e2e', 'e2e')").run(c, `${T.slice(-4)}-${k}`, name, pid, site, JSON.stringify(keepers.map(U))).lastInsertRowid); db.prepare("INSERT INTO inv_bins (company_id, store_id, code, is_default, created_by) VALUES (?, ?, 'MAIN', 1, 'e2e')").run(c, s); return s; };
  const a = store('A', 'Tower M store A', ['sk', 'sk2']); const b = store('B', 'Tower M store B', ['sk2']); const cc = store('C', 'Tower M store C', ['sk', 'sk2']);
  db.close();
  const as = (role, k) => (m, p, d) => api(request, c, role, U(k), m, p, d);
  const SK = as('SK', 'sk'); const SK2 = as('SK', 'sk2'); const SM = as('STOREMGR', 'sm1'); const QS = as('QS', 'qs');
  await SM('post', '/inv/movements', { storeId: a, itemId: item, type: 'RECEIPT', qty: 300, rate: 40, date: day(0), reason: 'Opening stock for the tower' });
  await SM('post', '/inv/movements', { storeId: cc, itemId: item, type: 'RECEIPT', qty: 50, rate: 40, date: day(0), reason: 'Opening stock for the tower' });
  // issues handed over with the receiver code
  const handOver = async (body, otp) => {
    const s = await SK('post', '/inv/issues', body); await SK('post', `/inv/issues/${s.id}/submit`, {}); await SK('post', `/inv/issues/${s.id}/ack-code`, {});
    const d = open(); d.prepare('UPDATE inv_issues SET ack_hash = ? WHERE id = ?').run(createHash('sha256').update(`${s.id}:${otp}`).digest('hex'), s.id); d.close();
    await SK('post', `/inv/issues/${s.id}/acknowledge`, { method: 'OTP', otp }); return SK('get', `/inv/issues/${s.id}`);
  };
  const issue = await handOver({ storeId: a, waId: wa, type: 'OWN_CREW', issuedTo: { type: 'PERSON', name: 'Mason gang A' }, lines: [{ itemId: item, qty: 60 }] }, '135790');
  const free = await handOver({ storeId: a, waId: wa, type: 'SUBCO_FREE', issuedTo: { type: 'SUBCONTRACTOR', id: sub }, lines: [{ itemId: item, qty: 30 }] }, '246801');
  await QS('post', '/inv/free-issue/certified', { rows: [{ projectId: pid, subcontractorId: sub, boqLineId: bl, period: day(0).slice(0, 7), certifiedQty: 2, certificateRef: 'RA-1' }] });
  // a site return waiting for the store manager
  const ret = await SK('post', '/inv/site-returns', { issueId: issue.id, condition: 'GOOD', reason: 'Not needed after the design change', lines: [{ issueLineId: issue.lines[0].id, qty: 20 }] });
  const sentRet = await SK('post', `/inv/site-returns/${ret.id}/submit`, {});
  // a transfer in transit and a draft
  const trf = await SK('post', '/inv/transfers', { fromStoreId: a, toStoreId: b, reason: 'Ground floor slab needs more cement', lines: [{ itemId: item, qty: 60 }] });
  const sentTrf = await SK('post', `/inv/transfers/${trf.id}/submit`, {});
  await decide(request, c, 'CM', U('cm'), sentTrf.workflowInstanceId);
  await SK('post', `/inv/transfers/${trf.id}/dispatch`, { vehicleNo: 'MH 12 AB 1234', driverName: 'Ramesh' });
  const draft = await SK('post', '/inv/transfers', { fromStoreId: a, toStoreId: b, reason: 'Top up for the stair core', lines: [{ itemId: item, qty: 10 }] });
  // store C counted and in review; store A's count running
  const planOf = async (storeId, freeze = true) => { const p = await SK('post', '/inv/count-plans', { storeId, type: 'FULL', scheduledDate: day(0), freeze }); const s = await SK('post', `/inv/count-plans/${p.id}/submit`, {}); await decide(request, c, 'STOREMGR', U('sm2'), s.workflowInstanceId); await SM('post', `/inv/count-plans/${p.id}/start`, {}); return p; };
  const done = await planOf(cc);
  const sheet = await SK('get', `/inv/count-plans/${done.id}/sheet`);
  await SK('post', `/inv/count-plans/${done.id}/counts`, { lines: sheet.lines.map((l) => ({ lineId: l.id, qty: 48 })) });
  const again = await SK2('get', `/inv/count-plans/${done.id}/sheet`);
  const recount = again.lines.filter((l) => l.needsRecount && !l.recounted);
  if (recount.length) await api(request, c, 'SK', U('sk2'), 'post', `/inv/count-plans/${done.id}/counts`, { recount: true, lines: recount.map((l) => ({ lineId: l.id, qty: 48 })) });
  await SM('post', `/inv/count-plans/${done.id}/close`, {});
  const running = await planOf(a, false); // not frozen: the issues, returns and transfers of store A keep moving while it is counted
  // scrap held, and a write-off sent for approval
  const held = await SK('post', '/inv/scrap-entries', { storeId: a, source: 'CUT_PIECES', description: 'Steel off-cuts', qty: 2, uom: 'lot', weightKg: 40 });
  const torn = await SK('post', '/inv/scrap-entries', { storeId: a, source: 'DAMAGED', description: 'Torn cement bags', qty: 5, uom: 'lot', weightKg: 12 });
  const disp = await SM('post', '/inv/scrap-disposals', { storeId: a, method: 'WRITE_OFF', reason: 'Bags torn beyond use', entryIds: [torn.id] });
  await SM('post', `/inv/scrap-disposals/${disp.id}/submit`, {});
  return { c, U, T, code, pid, site, item, sub, bl, wa, a, b, cc, aCode: `${T.slice(-4)}-A`, bCode: `${T.slice(-4)}-B`, issue: issue.id, issueNo: issue.docNo, issueLine: issue.lines[0].id, free: free.id, ret: ret.id, retNo: ret.docNo, retFlow: sentRet.workflowInstanceId,
    trf: trf.id, trfNo: trf.docNo, draft: draft.id, draftNo: draft.docNo, done: done.id, doneNo: done.docNo, running: running.id, runningNo: running.docNo, held: held.id, heldNo: held.docNo, disp: disp.id, dispNo: disp.docNo };
}

/** P471-P480 (parts 16.07-16.09): reorder control, returnable site assets and small assets for one company. Store A (keepers sk and sk2) holds 100 bags of cement; its reorder parameters (level 40) were
 *  approved by sm2 and 70 bags were issued, so a run of the suggestions finds it short; a second change is a draft. The shuttering plate is in the returnable catalogue: 200 received in A, 40 issued to the
 *  subcontractor and overdue since yesterday, 100 hired in from the rental vendor, and a return of 20 (15 good, 5 repairable) waiting for the store manager. The rotary hammer is registered and approved;
 *  the auto level is approved with its calibration overdue; a third tool is a draft. Every figure on the pages is the server's. */
export async function assetSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase(); const U = (k) => `${t}-${k}`; const T = code.toUpperCase();
  const db = open();
  for (const [k, roles, name] of [['sk', ['SK'], 'Sanjay Keeper'], ['sk2', ['SK'], 'Kiran Keeper'], ['sm1', ['STOREMGR'], 'Sunil Stores'], ['sm2', ['STOREMGR'], 'Sarita Stores'], ['cm', ['CM'], 'Chetan Construction'], ['qs', ['QS'], 'Quresh Surveyor'], ['pm', ['PM'], 'Pooja Project'], ['pr', ['PROCMGR'], 'Meena Procurement'], ['bd', ['BD'], 'Bharat Business'], ['emp1', ['EMP'], 'Ravi Kumar']]) person(db, c, U(k), roles, name);
  const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower R', 'BUILDING', 'ACTIVE')").run(c, `${T}-R`).lastInsertRowid);
  const site = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Tower R site', 'ACTIVE')").run(c, pid, `${T}-RS`).lastInsertRowid);
  const cat = (k, name, prefix) => Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, ?, ?, ?, '[]', '[]', 'PROCMGR', 'ACTIVE')").run(c, k, name, prefix).lastInsertRowid);
  const cem = cat('CEMENT', 'Cement', 'CEM'); const frm = cat('FORM', 'Formwork', 'FRM'); const tls = cat('TOOLS', 'Tools', 'TLS');
  const item = (k, name, type, cid, uom) => Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, stock_tracked) VALUES (?, ?, ?, ?, ?, ?, '2026-01-01', 'ACTIVE', 1)").run(c, `${T}-${k}`, name, type, cid, uom).lastInsertRowid);
  const cement = item('CEM', 'Cement OPC 53', 'MATERIAL', cem, 'bag'); const plate = item('PLT', 'Shuttering plate', 'RETURNABLE', frm, 'nos'); const pipe = item('PIP', 'Scaffold pipe', 'RETURNABLE', frm, 'nos');
  const drill = item('DRL', 'Rotary hammer', 'TOOL', tls, 'nos'); const level = item('LVL', 'Auto level', 'EQUIPMENT', tls, 'nos'); const grinder = item('GRN', 'Angle grinder', 'TOOL', tls, 'nos');
  const store = (k, name, keepers) => { const s = Number(db.prepare("INSERT INTO inv_stores (company_id, code, name, store_type, org_project_id, org_site_id, keeper_ids_json, store_status, requested_by, created_by) VALUES (?, ?, ?, 'SITE_STORE', ?, ?, ?, 'ACTIVE', 'e2e', 'e2e')").run(c, `${T.slice(-4)}-${k}`, name, pid, site, JSON.stringify(keepers.map(U))).lastInsertRowid); db.prepare("INSERT INTO inv_bins (company_id, store_id, code, is_default, created_by) VALUES (?, ?, 'MAIN', 1, 'e2e')").run(c, s); return s; };
  const a = store('A', 'Tower R store A', ['sk', 'sk2']); const b = store('B', 'Tower R store B', ['sk', 'sk2']);
  const partner = (k, name) => Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, ?, ?, 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'e2e')").run(c, `${T}-${k}`, `${T} ${name} Ltd`, name).lastInsertRowid);
  const subco = partner('SUB', 'Shuttering'); const vendor = partner('RENT', 'Rentals');
  const uid = db.prepare('SELECT id FROM iam_users WHERE company_id = ? AND username = ?').get(c, U('emp1')).id;
  const emp = Number(db.prepare("INSERT INTO hr_employees (company_id, emp_code, first_name, full_name, name_key, gender, dob, mobile, employment_type, doj, location_type, employment_status, user_id) VALUES (?, ?, 'Ravi', ?, 'ravi kumar', 'MALE', '1990-01-01', '9000000000', 'PERMANENT', '2024-01-01', 'SITE', 'ACTIVE', ?)").run(c, `${T}-E1`, `Ravi Kumar ${T}`, uid).lastInsertRowid);
  db.close();
  const as = (role, k) => (m, p, d) => api(request, c, role, U(k), m, p, d);
  const SK = as('SK', 'sk'); const SM = as('STOREMGR', 'sm1');
  // reorder: stock, approved parameters, an issue below the level, and a draft change
  await SM('post', '/inv/movements', { storeId: a, itemId: cement, type: 'RECEIPT', qty: 100, rate: 40, date: day(0), reason: 'Opening stock for the tower' });
  const ch = await SM('post', '/inv/reorder-changes', { storeId: a, effectiveFrom: day(0), reason: 'Levels for the slab cycle', lines: [{ itemId: cement, minQty: 10, reorderLevel: 40, reorderQty: 100, maxQty: 200, leadDays: 3, autoCalc: false }] });
  const sent = await SM('post', `/inv/reorder-changes/${ch.id}/submit`, {}); await decide(request, c, 'STOREMGR', U('sm2'), sent.workflowInstanceId);
  await SM('post', '/inv/movements', { storeId: a, itemId: cement, type: 'ISSUE', qty: 70, date: day(0), reason: 'Issued to the slab' });
  const draftChange = await SM('post', '/inv/reorder-changes', { storeId: a, effectiveFrom: day(1), reason: 'Monsoon cover', lines: [{ itemId: cement, minQty: 20, reorderLevel: 50, reorderQty: 120, maxQty: 250, leadDays: 5, autoCalc: false }] });
  // returnable assets
  await SM('post', '/inv/rta/catalogue', { itemId: plate, group: 'FORMWORK', unitWeight: 12.5, internalRate: 2, rateBasis: 'DAY', replacementValue: 1000, lifeMonths: 60 });
  const moved = async (body) => { const m = await SK('post', '/inv/rta/movements', body); const s = await SK('post', `/inv/rta/movements/${m.id}/submit`, {}); await decide(request, c, 'STOREMGR', U('sm1'), s.workflowInstanceId); return m; };
  await moved({ type: 'RECEIPT', itemId: plate, toStoreId: a, qty: 200, movementDate: day(-20) });
  const out = await moved({ type: 'ISSUE', itemId: plate, fromStoreId: a, partyId: subco, projectId: pid, expectedReturn: day(-1), ownership: 'OWNED', qty: 40, movementDate: day(-10) });
  const hireIn = await moved({ type: 'HIRE_IN', itemId: plate, toStoreId: b, vendorId: vendor, hireRate: 5, hireBasis: 'DAY', qty: 100, movementDate: day(-5) });
  const holding = (await SK('get', `/inv/rta/holdings?itemId=${plate}`))[0];
  const ret = await SK('post', '/inv/rta/movements', { type: 'RETURN', itemId: plate, holdingId: holding.id, toStoreId: a, qtyGood: 15, qtyRepairable: 5, qtyScrap: 0, qtyLost: 0, movementDate: day(0) });
  const retSent = await SK('post', `/inv/rta/movements/${ret.id}/submit`, {});
  // small assets
  const tool = async (body) => { const x = await SK('post', '/inv/small-assets', body); const s = await SK('post', `/inv/small-assets/${x.id}/submit`, {}); await decide(request, c, 'STOREMGR', U('sm1'), s.workflowInstanceId); return SK('get', `/inv/small-assets/${x.id}`); };
  const hammer = await tool({ itemId: drill, storeId: a, serialNo: 'RH-100', make: 'Bosch', value: 9500 });
  const auto = await tool({ itemId: level, storeId: a, serialNo: 'LV-1', value: 30000, calibrationRequired: true, calibrationDue: day(-4) });
  const draftTool = await SK('post', '/inv/small-assets', { itemId: grinder, storeId: a, serialNo: 'AG-7', value: 4500 });
  return { c, U, T, code, pid, site, a, b, aCode: `${T.slice(-4)}-A`, bCode: `${T.slice(-4)}-B`, cement, plate, pipe, drill, level, grinder, subco, vendor, emp, change: ch.id, changeNo: ch.docNo, draftChange: draftChange.id, draftChangeNo: draftChange.docNo,
    out: out.id, hireIn: hireIn.id, holding: holding.id, ret: ret.id, retNo: ret.docNo, retFlow: retSent.workflowInstanceId, hammer: hammer.id, hammerTag: hammer.tag, auto: auto.id, autoTag: auto.tag, draftTool: draftTool.id };
}

/** Insert a row giving only the columns that matter; every other NOT NULL column gets the first value its CHECK allows, 1 or a short text (the recipe of inv-mrc and inv-mmd). */
function fillRow(db, table, vals) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all(); const ddl = db.prepare('SELECT sql FROM sqlite_master WHERE name = ?').get(table).sql; const names = []; const params = [];
  const first = (name) => { const m = new RegExp(`CHECK \\(${name} IN \\(([^)]*)\\)\\)`).exec(ddl); return m ? m[1].split(',')[0].trim().replace(/^'|'$/g, '') : null; };
  for (const x of cols) { if (x.name === 'id') continue; if (x.name in vals) { names.push(x.name); params.push(vals[x.name]); } else if (x.notnull && x.dflt_value == null) { names.push(x.name); params.push(first(x.name) ?? (/INT|REAL|NUM/i.test(x.type) ? 1 : `x${Math.random().toString(36).slice(2, 8)}`)); } }
  return Number(db.prepare(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(...params).lastInsertRowid);
}

/** P481-P490: custody and calibration, the monthly reconciliation and its trend, the materials dashboard and funnel, and the plant register and requisitions (recipes of inv-asset, inv-mrc, inv-mmd,
 * plant-equip and plant-alloc). Tower K (one site) and Tower L (one site, nothing reconciled); cement received 1,000 bags at ₹40 and 300 issued (₹28,000 left), an approved material request of 800
 * bags and a receipt of 500 waiting for inspection; the cement is a key material (5% allowed) and the month's reconciliation of the Tower K site is a draft with 48 bags over the norm (252 in theory,
 * 300 used); the rotary hammer RH-100 (₹9,500) is with Ravi Kumar, signed for; the auto level's calibration was due 4 days ago. Plant: an excavator EX-1 approved and available, a tipper in draft,
 * a requisition of 2 excavators sent for approval and one in draft. */
export async function controlsSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase(); const U = (k) => `${t}-${k}`; const T = code.toUpperCase(); const month = day(0).slice(0, 7);
  const db = open(); db.exec('PRAGMA foreign_keys = OFF;');
  for (const [k, roles, name] of [['sk', ['SK'], 'Sanjay Keeper'], ['sm1', ['STOREMGR'], 'Sunil Stores'], ['sm2', ['STOREMGR'], 'Sarita Stores'], ['qs', ['QS'], 'Quresh Surveyor'], ['pm', ['PM'], 'Pooja Project'], ['pd', ['PD'], 'Pradeep Director'], ['bd', ['BD'], 'Bharat Business'], ['emp1', ['EMP'], 'Ravi Kumar'],
    ['plm', ['PLANTMGR'], 'Prakash Plant'], ['sup', ['PMSUP'], 'Suresh Supervisor'], ['acc', ['ACCMGR'], 'Anita Accounts'], ['se', ['SE'], 'Seema Engineer'], ['cm', ['CM'], 'Chetan Construction']]) person(db, c, U(k), roles, name);
  const project = (k, name) => Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, ?, 'BUILDING', 'ACTIVE')").run(c, `${T}-${k}`, name).lastInsertRowid);
  const siteOf = (p, k, name) => Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, ?, 'ACTIVE')").run(c, p, `${T}-${k}`, name).lastInsertRowid);
  const pid = project('K', 'Tower K'); const site = siteOf(pid, 'KS', 'Tower K site'); const pid2 = project('L', 'Tower L'); const site2 = siteOf(pid2, 'LS', 'Tower L site');
  const cat = (k, name, prefix) => Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, ?, ?, ?, '[]', '[]', 'PROCMGR', 'ACTIVE')").run(c, k, name, prefix).lastInsertRowid);
  const cem = cat('CEMENT', 'Cement', 'CEM'); const tls = cat('TOOLS', 'Tools', 'TLS'); const eqc = cat('EQUIP', 'Equipment', 'EQ');
  const item = (k, name, type, cid, uom, tracked = 1) => Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, stock_tracked) VALUES (?, ?, ?, ?, ?, ?, '2026-01-01', 'ACTIVE', ?)").run(c, `${T}-${k}`, name, type, cid, uom, tracked).lastInsertRowid);
  const cement = item('CEM', 'Cement OPC 53', 'MATERIAL', cem, 'bag'); const drill = item('DRL', 'Rotary hammer', 'TOOL', tls, 'nos'); const level = item('LVL', 'Auto level', 'TOOL', tls, 'nos');
  const excavator = item('EXC', 'Excavator 20 t', 'EQUIPMENT', eqc, 'nos', 0); const tipper = item('TIP', 'Tipper truck 20 t', 'EQUIPMENT', eqc, 'nos', 0);
  const a = Number(db.prepare("INSERT INTO inv_stores (company_id, code, name, store_type, org_project_id, org_site_id, keeper_ids_json, store_status, requested_by, created_by) VALUES (?, ?, 'Tower K store', 'SITE_STORE', ?, ?, ?, 'ACTIVE', 'e2e', 'e2e')").run(c, `${T.slice(-4)}-KA`, pid, site, JSON.stringify([U('sk')])).lastInsertRowid);
  db.prepare("INSERT INTO inv_stores (company_id, code, name, store_type, org_project_id, org_site_id, keeper_ids_json, store_status, requested_by, created_by) VALUES (?, ?, 'Tower L store', 'SITE_STORE', ?, ?, ?, 'ACTIVE', 'e2e', 'e2e')").run(c, `${T.slice(-4)}-LA`, pid2, site2, JSON.stringify([U('sk')]));
  db.prepare("INSERT INTO inv_bins (company_id, store_id, code, is_default, created_by) VALUES (?, ?, 'MAIN', 1, 'e2e')").run(c, a);
  const vendor = Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, ?, 'Vendor Co', 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'e2e')").run(c, `${T}-V`, `${T} Vendor Ltd`).lastInsertRowid);
  const uid = db.prepare('SELECT id FROM iam_users WHERE company_id = ? AND username = ?').get(c, U('emp1')).id;
  const emp = Number(db.prepare("INSERT INTO hr_employees (company_id, emp_code, first_name, full_name, name_key, gender, dob, mobile, employment_type, doj, location_type, employment_status, user_id) VALUES (?, ?, 'Ravi', 'Ravi Kumar', 'ravi kumar', 'MALE', '1990-01-01', '9000000000', 'PERMANENT', '2024-01-01', 'SITE', 'ACTIVE', ?)").run(c, `${T}-E1`, uid).lastInsertRowid);
  // the funnel: an approved material request of 800 bags and a receipt of 500 waiting for inspection
  const mr = fillRow(db, 'proc_material_requests', { company_id: c, org_project_id: pid, mr_site_id: site, status: 'APPROVED', doc_date: day(0), doc_no: `MR/${T}/1` }); fillRow(db, 'proc_mr_lines', { mr_id: mr, item_id: cement, qty: 800_000 });
  const g = fillRow(db, 'inv_grns', { company_id: c, org_project_id: pid, store_id: a, vendor_id: vendor, status: 'APPROVED', received_date: day(0), po_id: 1, doc_no: `GRN/${T}/1` }); fillRow(db, 'inv_grn_lines', { company_id: c, grn_id: g, item_id: cement, received_qty: 500_000, accepted_qty: 500_000, rejected_qty: 0, inspection_required: 1, inspection_status: 'PENDING', line_value: 2_000_000 });
  // the reconciliation: a BOQ line with a cement norm of 8 bags a unit and 5% wastage, 30 units done this month
  const ver = fillRow(db, 'proj_boq_versions', { company_id: c, project_id: pid, org_project_id: pid }); const line = fillRow(db, 'proj_boq_lines', { company_id: c, version_id: ver, line_kind: 'ITEM', item_code: `${T}-C1`, description: 'Concrete', uom: 'm3', qty: 100_000 });
  fillRow(db, 'proj_boq_line_norms', { company_id: c, line_id: line, resource_item_id: cement, norm_type: 'MATERIAL', description: 'Cement', uom: 'bag', qty_per_unit: 8000, wastage_pct: 500 });
  const act = fillRow(db, 'plan_activities', { company_id: c, code: `${T}-A1`, name: 'Slab concrete', project_id: pid, org_project_id: pid }); fillRow(db, 'plan_activity_boq', { company_id: c, activity_id: act, boq_line_id: line, qty: 100_000 });
  const dpr = fillRow(db, 'site_dprs', { company_id: c, org_project_id: pid, dpr_site_id: site, dpr_date: day(0), status: 'APPROVED', scope: 'SITE', supervisor: 'sup', doc_no: `DPR/${T}/1` }); fillRow(db, 'site_dpr_work', { company_id: c, dpr_id: dpr, activity_id: act, qty: 30_000 });
  db.close();
  const as = (role, k) => (m, p, d) => api(request, c, role, U(k), m, p, d);
  const SK = as('SK', 'sk'); const SM = as('STOREMGR', 'sm1'); const QS = as('QS', 'qs'); const SUP = as('PMSUP', 'sup'); const SE = as('SE', 'se');
  await SM('post', '/inv/movements', { storeId: a, itemId: cement, type: 'RECEIPT', qty: 1000, rate: 40, date: day(0), reason: 'Opening for the month' });
  await SM('post', '/inv/movements', { storeId: a, itemId: cement, type: 'ISSUE', qty: 300, date: day(0), reason: 'Issued for the slab' });
  await QS('post', '/inv/reconciliation-materials', { itemId: cement, defaultWastagePct: 5 });
  const recon = await QS('post', '/inv/reconciliations', { projectId: pid, siteId: site, period: month });
  // custody: the hammer with Ravi Kumar, signed for; the auto level's calibration overdue
  const tool = async (body) => { const x = await SK('post', '/inv/small-assets', body); const s = await SK('post', `/inv/small-assets/${x.id}/submit`, {}); await decide(request, c, 'STOREMGR', U('sm1'), s.workflowInstanceId); return SK('get', `/inv/small-assets/${x.id}`); };
  const hammer = await tool({ itemId: drill, storeId: a, serialNo: 'RH-100', make: 'Bosch', value: 9500 });
  const auto = await tool({ itemId: level, storeId: a, serialNo: 'LV-1', value: 30000, calibrationRequired: true, calibrationDue: day(-4) });
  await SK('post', `/inv/small-assets/${hammer.id}/issue`, { custodianType: 'EMPLOYEE', custodianId: emp });
  await SK('post', `/inv/small-assets/${hammer.id}/acknowledge`, { method: 'SIGNATURE', signedBy: 'Ravi Kumar' });
  // plant: an approved excavator, a tipper in draft; a requisition sent and one in draft
  const ex = await SUP('post', '/plant/equipment', { assetCode: `${T.slice(-4)}-EX1`, classItemId: excavator, make: 'Tata Hitachi', model: 'EX 200', ownership: 'OWNED', purchaseValue: 4500000, meterType: 'HOURS', fuelType: 'DIESEL', tankCapacity: 400, fuelNorm: 14, fuelNormUnit: 'L_PER_HOUR', roadVehicle: false, lifting: false, operatorRequired: false, state: 'AVAILABLE' });
  await SUP('post', `/plant/equipment/${ex.id}/submit`, {}); const flowOf = (table, rowId) => { const x = open(); const v = x.prepare(`SELECT workflow_instance_id AS w FROM ${table} WHERE id = ?`).get(rowId).w; x.close(); return v; };
  const exFlow = flowOf('plt_equipment', ex.id); await decide(request, c, 'PLANTMGR', U('plm'), exFlow); await decide(request, c, 'ACCMGR', U('acc'), exFlow);
  const tp = await SUP('post', '/plant/equipment', { assetCode: `${T.slice(-4)}-TP1`, classItemId: tipper, make: 'Tata', model: 'Prima 2830', ownership: 'OWNED', purchaseValue: 2500000, meterType: 'KM', fuelType: 'DIESEL', tankCapacity: 300, fuelNorm: 3.5, fuelNormUnit: 'KM_PER_L', roadVehicle: true, lifting: false, operatorRequired: false, state: 'AVAILABLE' });
  const rq = await SE('post', '/plant/requisitions', { projectId: pid, siteId: site, classItemId: excavator, qty: 2, fromDate: day(3), toDate: day(30), purpose: 'Excavation of the basement', priority: 'HIGH' });
  await SE('post', `/plant/requisitions/${rq.id}/submit`, {});
  const rq2 = await SE('post', '/plant/requisitions', { projectId: pid, classItemId: tipper, qty: 1, fromDate: day(5), toDate: day(12), purpose: 'Carting the spoil', priority: 'NORMAL' });
  return { c, U, T, code, month, pid, site, pid2, site2, cement, drill, level, excavator, tipper, a, aCode: `${T.slice(-4)}-KA`, emp, vendor, recon: recon.id, reconNo: recon.docNo, hammer: hammer.id, hammerTag: hammer.tag, auto: auto.id, autoTag: auto.tag,
    ex: ex.id, exCode: `${T.slice(-4)}-EX1`, tp: tp.id, tpCode: `${T.slice(-4)}-TP1`, rq: rq.id, rqNo: rq.docNo, rq2: rq2.id, rq2No: rq2.docNo };
}

/** P491-P500: allocations, the availability calendar, daily logs and their verification, utilisation and fuel (recipes of plant-alloc, plant-log and plant-fuel). Tower M (one site) and Tower N
 * (one site). The excavator EX1 is on the Tower M site since 5 days ago (arrived at 1,200 h, allocation approved); its logs: 3 days ago 1,200 to 1,208 h, 8 h working, verified; 2 days ago 1,208 to
 * 1,216 h, 8 h against the day's work authorisation, waiting for verification (clean); yesterday 1,216 to 1,225 h, 8 h with no work authorisation (flagged, explained), waiting. The second excavator EX2
 * is available: a draft allocation to Tower N in 5 to 20 days (movable on the calendar) and an approved, planned one in 25 to 40 days (to be mobilised). The diesel tank of Tower M (5,000 l, 2,000 l
 * opening 10 days ago at ₹90): an issue of 100 l to EX1 at 1,210 h two days ago, verified; 150 l at 1,222 h yesterday, waiting for verification. */
export async function fleetSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase(); const U = (k) => `${t}-${k}`; const T = code.toUpperCase(); const S = T.slice(-4);
  const db = open(); db.exec('PRAGMA foreign_keys = OFF;');
  for (const [k, roles, name] of [['plm', ['PLANTMGR'], 'Prakash Plant'], ['pm', ['PM'], 'Pooja Project'], ['sup', ['PMSUP'], 'Suresh Supervisor'], ['sup2', ['PMSUP'], 'Sudha Supervisor'], ['se', ['SE'], 'Seema Engineer'],
    ['cm', ['CM'], 'Chetan Construction'], ['sk', ['SK'], 'Sanjay Keeper'], ['acc', ['ACCMGR'], 'Anita Accounts'], ['cfo', ['CFO'], 'Chitra Finance']]) person(db, c, U(k), roles, name);
  const project = (k, name) => Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, ?, 'BUILDING', 'ACTIVE')").run(c, `${T}-${k}`, name).lastInsertRowid);
  const siteOf = (p, k, name) => Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, ?, 'ACTIVE')").run(c, p, `${T}-${k}`, name).lastInsertRowid);
  const pid = project('M', 'Tower M'); const site = siteOf(pid, 'MS', 'Tower M site'); const pid2 = project('N', 'Tower N'); const site2 = siteOf(pid2, 'NS', 'Tower N site');
  const eqc = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'EQUIP', 'Equipment', 'EQ', '[]', '[]', 'PLANTMGR', 'ACTIVE')").run(c).lastInsertRowid);
  const cls = Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, stock_tracked) VALUES (?, ?, 'Excavator 20 t', 'EQUIPMENT', ?, 'nos', '2026-01-01', 'ACTIVE', 0)").run(c, `${T}-EXC`, eqc).lastInsertRowid);
  const machine = (k, vals) => fillRow(db, 'plt_equipment', { company_id: c, asset_code: `${S}-${k}`, class_item_id: cls, make: 'Tata Hitachi', model: 'EX 200', ownership: 'OWNED', purchase_value: 450000000, meter_type: 'HOURS', fuel_type: 'DIESEL', tank_capacity: 400000, fuel_norm: 14000, fuel_norm_unit: 'L_PER_HOUR', road_vehicle: 0, lifting: 0, operator_required: 0, status: 'APPROVED', approved_at: '2026-01-01T00:00:00Z', approved_by: 'x', requested_by: 'x', ...vals });
  const ex1 = machine('EX1', { equip_state: 'DEPLOYED', org_project_id: pid, org_site_id: site }); const ex2 = machine('EX2', { equip_state: 'AVAILABLE' });
  const a1 = fillRow(db, 'plt_allocations', { company_id: c, doc_no: `EA/${T}/1`, equipment_id: ex1, org_project_id: pid, org_site_id: site, from_date: day(-5), to_date: day(60), internal_rate: 1500000, charge_basis: 'DAY', status: 'APPROVED', phase: 'ON_SITE', alloc_kind: 'ALLOCATION', source: 'OWN', arrived_on: day(-5), arrival_meter: 1200000, requested_by: 'x', approved_by: 'x', approved_at: '2026-01-01T00:00:00Z' });
  const wa = (n, k) => { const act = fillRow(db, 'plan_activities', { company_id: c, code: `${T}-A${k}`, name: 'Bulk excavation', schedule_id: 1 }); const w = fillRow(db, 'site_work_authorisations', { company_id: c, org_project_id: pid, wa_site_id: site, plan_date: day(n), activity_id: act, planned_qty: 100000, uom: 'm3', status: 'APPROVED', start_time: '08:00', end_time: '17:00', supervisor: 'sup', wa_no: `WA/${T}/${k}` });
    fillRow(db, 'site_wa_resources', { company_id: c, wa_id: w, resource_type: 'PLANT', trade: `${S}-EX1`, res_key: `plant:${S.toLowerCase()}-ex1`, label: `${S}-EX1`, uom: 'h', planned_qty: 100000 }); return w; };
  const wa3 = wa(-3, 3); const wa2 = wa(-2, 2);
  db.close();
  const as = (role, k) => (m, p, d) => api(request, c, role, U(k), m, p, d);
  const PLM = as('PLANTMGR', 'plm'); const SUP = as('PMSUP', 'sup'); const SK = as('SK', 'sk');
  const flowOf = (table, rowId) => { const x = open(); const v = x.prepare(`SELECT workflow_instance_id AS w, status FROM ${table} WHERE id = ?`).get(rowId); x.close(); return v; };
  const file = (entity, id) => { const x = open(); const f = fillRow(x, 'core_files', { company_id: c, linked_entity: entity, linked_id: id, file_name: 'photo.png', mime_type: 'image/png', size_bytes: 68, sha256: `${entity}-${id}-${Date.now()}`, storage_key: `e2e/${entity}/${id}.png`, uploaded_by: U('sup'), scan_status: 'CLEAN' }); x.close(); return f; };
  /** Approves a record through its steps: each of `steps` acts while the record still waits. */
  const through = async (table, id, steps) => { for (const [role, k] of steps) { const f = flowOf(table, id); if (f.status !== 'SUBMITTED') break; await decide(request, c, role, U(k), f.w); } return flowOf(table, id).status; };
  // the logs of EX1: verified, waiting (clean), waiting (flagged and explained)
  const log = async (n, start, end, waId, note) => { const l = await SUP('post', '/plant/logs', { equipmentId: ex1, logDate: day(n), shift: 'GENERAL', startMeter: start, endMeter: end, workingHrs: 8, ...(waId ? { waId, workQty: 100, workUom: 'm3' } : {}) });
    await SUP('post', `/plant/logs/${l.id}/files`, { kind: 'METER', fileId: file('plt_logs', l.id) }); if (note) await SUP('patch', `/plant/logs/${l.id}`, { anomalyNote: note }); await SUP('post', `/plant/logs/${l.id}/submit`, {}); return l; };
  const l1 = await log(-3, 1200, 1208, wa3); const l1s = await through('plt_logs', l1.id, [['PMSUP', 'sup2'], ['SE', 'se']]);
  const l2 = await log(-2, 1208, 1216, wa2); const l3 = await log(-1, 1216, 1225, null, 'Excavation for the drain, no permit issued in time');
  // the allocations of EX2: a draft to Tower N, and an approved, planned one
  const a2 = await PLM('post', '/plant/allocations', { equipmentId: ex2, projectId: pid2, siteId: site2, fromDate: day(5), toDate: day(20), internalRate: 12000, rateBasis: 'DAY' });
  const a3 = await PLM('post', '/plant/allocations', { equipmentId: ex2, projectId: pid, siteId: site, fromDate: day(25), toDate: day(40), internalRate: 15000, rateBasis: 'DAY' });
  await PLM('post', `/plant/allocations/${a3.id}/submit`, {}); const a3s = await through('plt_allocations', a3.id, [['PM', 'pm'], ['PLANTMGR', 'plm']]);
  // fuel: the diesel tank of Tower M, an issue verified and one waiting
  const tank = await PLM('post', '/plant/fuel/tanks', { code: `${S}-DT1`, name: 'Tower M diesel tank', type: 'TANK', fuelType: 'DIESEL', projectId: pid, siteId: site, capacity: 5000, openingLitres: 2000, openingDate: day(-10), openingRate: 90 });
  const issue = async (n, meter, litres) => { const x = await SK('post', '/plant/issues', { tankId: tank.id, equipmentId: ex1, issueAt: `${day(n)}T09:30`, meterReading: meter, litres, fullTank: true, receivedBy: 'Ramesh Operator' });
    await SK('post', `/plant/issues/${x.id}/files`, { fileId: file('plt_fuel_issues', x.id) }); await SK('post', `/plant/issues/${x.id}/submit`, {}); return x; };
  const i1 = await issue(-2, 1210, 100); const i1s = await through('plt_fuel_issues', i1.id, [['PMSUP', 'sup'], ['PM', 'pm']]); const i2 = await issue(-1, 1222, 150);
  return { c, U, T, S, pid, site, pid2, site2, cls, ex1, ex2, ex1Code: `${S}-EX1`, ex2Code: `${S}-EX2`, a1, a2: a2.id, a2No: a2.docNo, a3: a3.id, a3No: a3.docNo, a3Status: a3s, wa2, wa3,
    l1: l1.id, l1Status: l1s, l2: l2.id, l2No: l2.docNo, l3: l3.id, l3No: l3.docNo, tank: tank.id, tankCode: `${S}-DT1`, i1: i1.id, i1Status: i1s, i2: i2.id, i2No: i2.docNo };
}

/** P501-P510: on top of fleetSeed, the fuel stores, reports and anomalies, maintenance, hire and the control tower (recipes of plant-fuel, plant-maint, plant-hire and plant-fleet). A pump receipt of
 * 500 l at ₹92 into DT1 4 days ago (bill HP/2211), so the book is 2,000 + 500 - 100 - 150 = 2,250 l; two open anomalies: FA/{T}/1 above the norm on the waiting issue (high, 30 l) and FA/{T}/2 a tank
 * variance (medium, 45 l). A critical plan of EX1 every 250 h (last done at 1,000 h, warned 30 h before: due at 1,250 with the meter at 1,225) and a 30-day plan of the excavator class done 40 days ago
 * (overdue on both machines); a breakdown of EX1 3 days ago closed by an approved job card (4 h down, ₹25,000) and a draft breakdown job card of EX2. A hire-out agreement of EX1 to the partner
 * SubCo for Tower M (₹1,000 an hour, 100 h a month guaranteed, 18% GST) approved, with a draft bill from 10 to 5 days ago; a draft agreement of EX2. Telematics of EX1 3 days ago (500 to 506 engine
 * hours against 8 logged). */
export async function plantOpsSeed(request, code) {
  const g = await fleetSeed(request, code);
  const { c, U, T, S, pid, ex1, ex2, cls } = g;
  let db = open(); db.exec('PRAGMA foreign_keys = OFF;');
  person(db, c, U('pr'), ['PROCMGR'], 'Priya Procurement');
  const partner = Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, 'Sub Contractor Ltd', 'SubCo', 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'test')").run(c, `${T}-SC`).lastInsertRowid);
  const anomaly = (k, vals) => fillRow(db, 'plt_fuel_anomalies', { company_id: c, doc_no: `FA/${T}/${k}`, dedupe_key: `${T}-${k}`, detected_on: day(-1), org_project_id: pid, org_site_id: g.site, anomaly_status: 'OPEN', ...vals });
  const fa1 = anomaly(1, { rule_code: 'OVER_NORM', severity: 'HIGH', equipment_id: ex1, tank_id: g.tank, issue_id: g.i2, litres_at_risk: 30000, details_json: JSON.stringify({ consumption: 16.667, norm: 14, deviationPct: 19 }) });
  const fa2 = anomaly(2, { rule_code: 'TANK_VARIANCE', severity: 'MEDIUM', tank_id: g.tank, litres_at_risk: 45000, details_json: JSON.stringify({ book: 2250, dip: 2205 }) });
  const bd = fillRow(db, 'plt_breakdowns', { company_id: c, doc_no: `BD/${T}/1`, equipment_id: ex1, org_project_id: pid, org_site_id: g.site, reported_on: day(-3), description: 'Hydraulic pump failed', breakdown_status: 'RESOLVED', category: 'HYDRAULIC' });
  const jobDone = fillRow(db, 'plt_job_cards', { company_id: c, doc_no: `JC/${T}/1`, equipment_id: ex1, org_project_id: pid, org_site_id: g.site, job_type: 'BREAKDOWN', breakdown_id: bd, complaint: 'Hydraulic pump failed', opened_at: `${day(-3)}T10:00`, closed_at: `${day(-3)}T14:00`, downtime_hrs: 4000, total_cost: 2500000, job_status: 'CLOSED', status: 'APPROVED', requested_by: 'x' });
  db.close();
  const as = (role, k) => (m, p, d) => api(request, c, role, U(k), m, p, d);
  const PLM = as('PLANTMGR', 'plm'); const SUP = as('PMSUP', 'sup');
  const flowOf = (rowId) => { const x = open(); const v = x.prepare('SELECT workflow_instance_id AS w, status FROM plt_hire_agreements WHERE id = ?').get(rowId); x.close(); return v; };
  const receipt = await PLM('post', `/plant/fuel/tanks/${g.tank}/receipts`, { source: 'PUMP', litres: 500, rate: 92, billNo: 'HP/2211', receiptDate: day(-4) });
  const plan = await PLM('post', '/plant/pm/plans', { code: `${T}-OIL`, task: 'Engine oil and filter', equipmentId: ex1, intervalType: 'HOURS', interval: 250, warnBefore: 30, critical: true, lastDoneMeter: 1000, lastDoneDate: day(-30) });
  const classPlan = await PLM('post', '/plant/pm/plans', { code: `${T}-GRS`, task: 'Greasing of the boom and bucket pins', classItemId: cls, intervalType: 'DAYS', interval: 30, lastDoneDate: day(-40) });
  const job = await SUP('post', '/plant/job-cards', { equipmentId: ex2, type: 'BREAKDOWN', complaint: 'Hydraulic hose leaking at the boom' });
  const agr = await PLM('post', '/plant/hire-agreements', { equipmentId: ex1, direction: 'OUT', partnerId: partner, projectId: pid, rateBasis: 'HOUR', rate: 1000, minGuarantee: 100, gstPct: 18, from: day(-10), to: day(30) });
  await PLM('post', `/plant/hire-agreements/${agr.id}/submit`, {});
  for (const [role, k] of [['PMSUP', 'sup'], ['PM', 'pm']]) { const f = flowOf(agr.id); if (f.status !== 'SUBMITTED') break; await decide(request, c, role, U(k), f.w); }
  const bill = await PLM('post', '/plant/hire-bills', { agreementId: agr.id, periodFrom: day(-10), periodTo: day(-5) });
  const agr2 = await PLM('post', '/plant/hire-agreements', { equipmentId: ex2, direction: 'OUT', partnerId: partner, projectId: pid, rateBasis: 'DAY', rate: 9000, from: day(5), to: day(40), gstPct: 18 });
  await PLM('post', '/plant/telematics/ingest', { source: 'GPSCO', readings: [{ assetCode: `${S}-EX1`, timestamp: `${day(-3)}T08:00:00`, lat: 19.076, lng: 72.8777, engineHours: 500, ignition: true, fuelLevel: 150 }, { assetCode: `${S}-EX1`, timestamp: `${day(-3)}T17:00:00`, lat: 19.08, lng: 72.88, engineHours: 506, ignition: true, fuelLevel: 90 }] });
  return { ...g, partner, fa1, fa1No: `FA/${T}/1`, fa2, fa2No: `FA/${T}/2`, receipt: receipt.id, receiptNo: receipt.docNo, plan: plan.id, classPlan: classPlan.id, jobDone, jobDoneNo: `JC/${T}/1`, job: job.id, jobNo: job.docNo,
    agr: agr.id, agrNo: agr.docNo, agrStatus: flowOf(agr.id).status, bill: bill.id, billNo: bill.docNo, agr2: agr2.id, agr2No: agr2.docNo };
}
