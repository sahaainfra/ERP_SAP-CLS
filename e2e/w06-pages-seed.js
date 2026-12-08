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
