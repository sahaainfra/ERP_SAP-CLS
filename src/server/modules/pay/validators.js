import { z } from 'zod';
import { parse } from '../../platform/validation/index.js';

// Inputs of the payroll API (module pay). The services check the rules again; these reject malformed input at the door.
const id = z.coerce.number().int().min(1);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date such as 2026-12-01');
const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'A month such as 2026-10');
const money = z.coerce.number().nonnegative().max(1e10);
const code = z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{1,19}$/, 'A code of capital letters, digits and _ (2 to 20)');
const why = z.string().trim().min(5, 'Say why (at least 5 characters)').max(500);
export const parseId = (v) => parse(id, v);
export const parseReason = (b) => parse(z.object({ reason: why }).strict(), b);

// ---- 24.01 ----
export const parseComponent = (b) => parse(z.object({ id: id.optional(), code: code.optional(), name: z.string().trim().min(2).max(120).optional(), type: z.enum(['EARNING', 'DEDUCTION', 'EMPLOYER', 'REIMBURSEMENT']).optional(), method: z.enum(['FIXED', 'PERCENT', 'FORMULA', 'BALANCE', 'STATUTORY', 'INPUT']).optional(),
  formula: z.string().trim().max(500).nullable().optional(), percent: z.number().min(0).max(1000).nullable().optional(), baseCodes: z.array(code).max(20).optional(), statutoryCode: z.enum(['PF_EE', 'ESI_EE', 'PT', 'LWF_EE', 'TDS', 'PF_ER', 'EPS_ER', 'EDLI_ER', 'PF_ADMIN', 'ESI_ER', 'LWF_ER', 'GRATUITY']).nullable().optional(),
  taxable: z.boolean().optional(), pf: z.boolean().optional(), esi: z.boolean().optional(), pt: z.boolean().optional(), wageClass: z.enum(['WAGES', 'EXCLUDED', 'NOT_REMUNERATION']).optional(), prorate: z.boolean().optional(), sequence: z.number().int().min(1).max(999).optional(), glAccountCode: z.string().trim().max(20).nullable().optional(), status: z.enum(['ACTIVE', 'INACTIVE']).optional(), version: z.number().int().optional() }).strict()
  .refine((x) => x.id || (x.code && x.name && x.type && x.method), { message: 'A new component needs its code, name, type and method' }), b);
export const parseFormulaTest = (b) => parse(z.object({ code, formula: z.string().trim().min(1).max(500), values: z.record(z.string(), z.number()).optional() }).strict(), b);
export const parseStructure = (b) => parse(z.object({ id: id.optional(), code: code.optional(), name: z.string().trim().min(2).max(120).optional(), grade: z.string().trim().max(40).nullable().optional(), senior: z.boolean().optional(), components: z.array(z.object({ code, value: money.nullable().optional() }).strict()).min(1).max(60), version: z.number().int().optional() }).strict()
  .refine((x) => x.id || (x.code && x.name), { message: 'A new structure needs its code and name' }), b);
export const parsePreview = (b) => parse(z.object({ structureId: id, ctcAnnual: money, employeeId: id.optional(), date: date.optional(), pf: z.boolean().optional(), esi: z.boolean().optional(), ptState: z.string().trim().max(5).nullable().optional(), gender: z.enum(['MALE', 'FEMALE', 'OTHER']).nullable().optional(), overrides: z.record(z.string(), z.number()).optional() }).strict(), b);
export const parseAssignment = (b) => parse(z.object({ employeeId: id, structureId: id, ctcAnnual: money.refine((v) => v > 0, 'Give the CTC'), effectiveFrom: date, kind: z.enum(['NEW', 'REVISION', 'PROMOTION', 'CORRECTION']).optional(), reason: z.string().trim().min(3, 'Give the reason').max(500), overrides: z.record(z.string(), z.number().nonnegative()).optional(), rating: z.string().trim().max(10).nullable().optional() }).strict(), b);
export const parseAssignmentUpdate = (b) => parse(z.object({ structureId: id.optional(), ctcAnnual: money.optional(), effectiveFrom: date.optional(), reason: z.string().trim().min(3).max(500).optional(), overrides: z.record(z.string(), z.number().nonnegative()).optional(), version: z.number().int().optional() }).strict(), b);
export const parseArrears = (q) => parse(z.object({ employeeId: id.optional(), status: z.enum(['PENDING', 'PAID', 'CANCELLED']).optional() }).strict(), q ?? {});
export const parseStatParam = (b) => parse(z.object({ code: z.enum(['PF', 'ESI', 'PT', 'LWF', 'GRATUITY', 'BONUS', 'TDS_NEW', 'TDS_OLD', 'OT', 'MIN_WAGE']), state: z.string().trim().toUpperCase().max(5).optional(), params: z.record(z.string(), z.any()), effectiveFrom: date, legalRef: z.string().trim().min(5, 'Cite the notification').max(500) }).strict(), b);
export const parseStatParamUpdate = (b) => parse(z.object({ params: z.record(z.string(), z.any()).optional(), effectiveFrom: date.optional(), legalRef: z.string().trim().min(5).max(500).optional() }).strict(), b);
export const parseStatQuery = (q) => parse(z.object({ code: z.string().trim().max(10).optional(), state: z.string().trim().max(5).optional() }).strict(), q ?? {});
export const parseCalendarGen = (b) => parse(z.object({ fyStart: date, payDay: z.number().int().min(1).max(28).optional(), attendanceCutoffDay: z.number().int().min(1).max(31).optional(), inputsCutoffDay: z.number().int().min(1).max(31).optional() }).strict(), b);
export const parseCalendarUpdate = (b) => parse(z.object({ attendanceCutoff: date.optional(), inputsCutoff: date.optional(), payDate: date.optional(), version: z.number().int().optional() }).strict(), b);
export const parseCalendarQuery = (q) => parse(z.object({ fy: z.string().regex(/^\d{4}/).optional() }).strict(), q ?? {});
export const parseEmpQuery = (q) => parse(z.object({ q: z.string().trim().max(60).optional() }).strict(), q ?? {});
export const parsePeriod = period;

// ---- 24.02 ----
export const parseRunCreate = (b) => parse(z.object({ period, type: z.enum(['REGULAR', 'SUPPLEMENTARY']).optional(), branchId: id.nullable().optional(), employeeIds: z.array(id).max(5000).optional() }).strict(), b);
export const parseReadiness = (q) => parse(z.object({ period, branchId: id.optional() }).strict(), q);
export const parseHold = (b) => parse(z.object({ hold: z.boolean(), reason: z.string().trim().max(500).optional() }).strict(), b);
export const parseInput = (b) => parse(z.object({ employeeId: id, period, code, amount: money.refine((v) => v > 0, 'Give the amount'), note: z.string().trim().min(3, 'Say what it is').max(300) }).strict(), b);
export const parseInputQuery = (q) => parse(z.object({ period: period.optional(), status: z.enum(['PENDING', 'APPLIED', 'CANCELLED']).optional() }).strict(), q ?? {});
const fy = z.string().regex(/^\d{4}-\d{2}$/, 'A financial year such as 2026-27');
const amounts = z.object({ sec80C: money.optional(), sec80CCD1B: money.optional(), sec80D: money.optional(), sec24b: money.optional(), hraRent: money.optional(), other: money.optional() }).strict();
export const parseDeclaration = (b) => parse(z.object({ fy, regime: z.enum(['NEW', 'OLD']), declarations: amounts.optional(), proofs: z.array(z.object({ section: z.string().trim().max(20), amount: money, fileId: id.nullable().optional(), note: z.string().trim().max(200).optional() }).strict()).max(50).optional(), submit: z.boolean().optional() }).strict(), b);
export const parseDeclQuery = (q) => parse(z.object({ fy: fy.optional(), status: z.enum(['DRAFT', 'SUBMITTED', 'VERIFIED', 'RETURNED']).optional() }).strict(), q ?? {});
export const parseVerify = (b) => parse(z.object({ action: z.enum(['verify', 'return']), verified: amounts.optional(), note: z.string().trim().max(300).optional() }).strict(), b);
export const parseFy = (q) => parse(z.object({ fy }).strict(), q);

// ---- 24.03 ----
const qty = z.coerce.number().min(-31).max(10000);
export const parseWageRunCreate = (b) => parse(z.object({ siteId: id, contractorId: id, cycle: z.enum(['WEEKLY', 'FORTNIGHTLY', 'MONTHLY']), periodFrom: date }).strict(), b);
export const parseWageLine = (b) => parse(z.object({
  basis: z.enum(['DAILY', 'PIECE']).optional(), rateOverride: money.nullable().optional(), pieceRate: money.nullable().optional(), pieceQty: z.coerce.number().nonnegative().max(1e7).optional(), pieceUom: z.string().trim().max(20).nullable().optional(),
  pieceSources: z.array(z.object({ mbId: id, qty: z.coerce.number().positive().max(1e7) }).strict()).max(50).optional(),
  allowances: money.optional(), advance: money.optional(), canteen: money.optional(), otherDeductions: money.optional(),
  adjust: z.object({ days: qty.optional(), otHours: qty.optional(), reason: z.string().trim().max(300) }).strict().optional(), version: z.number().int().optional(),
}).strict(), b);
export const parseWagePay = (b) => parse(z.object({ lineIds: z.array(id).min(1).max(1000), mode: z.enum(['BANK', 'CASH']), paidOn: date, reference: z.string().trim().max(80).optional() }).strict(), b);
export const parseWageAck = (b) => parse(z.object({ method: z.enum(['CARD', 'PHOTO']), badge: z.string().trim().max(120).optional(), fileId: id.optional(), disputed: z.boolean().optional(), note: z.string().trim().max(300).optional() }).strict()
  .refine((x) => (x.method === 'CARD' ? Boolean(x.badge) : Boolean(x.fileId)), { message: 'Scan the worker card or attach the photograph' }), b);
export const parseSlipQuery = (q) => parse(z.object({ lang: z.enum(['en', 'hi']).default('en'), lineId: id.optional() }), q);
export const parseFileFormat = (q) => parse(z.object({ format: z.enum(['csv', 'pdf']).default('csv') }), q);
export const parseWageRegister = (q) => parse(z.object({ from: date, to: date, projectId: id.optional(), siteId: id.optional(), contractorId: id.optional(), format: z.enum(['csv', 'pdf']).optional() }).refine((x) => x.to >= x.from, { message: 'The end is before the start' }), q);
export const parseWageCheckCreate = (b) => parse(z.object({ contractorId: id, projectId: id, siteId: id.optional(), period }).strict(), b);
const sheetLine = z.object({ workerCode: z.string().trim().min(1).max(40), days: z.coerce.number().min(0).max(31), otHours: z.coerce.number().min(0).max(400).default(0), gross: money, deductions: money.default(0), net: money, paidOn: date.nullable().optional() }).strict();
export const parseWageSheet = (b) => parse(z.object({ lines: z.array(sheetLine).max(5000).optional(), csv: z.string().max(2_000_000).optional(), version: z.number().int().optional() }).strict().refine((x) => x.lines || x.csv != null, { message: 'Give the rows or the CSV of the sheet' }), b);
export const parseWageAttach = (b) => parse(z.object({ kind: z.enum(['SHEET', 'PROOF']), fileId: id }).strict(), b);
export const parseWageDecision = (b) => parse(z.object({ decision: z.enum(['VERIFY', 'RETURN', 'HOLD']), note: z.string().trim().max(500).optional() }).strict(), b);

// ---- 24.04 ----
const fyCode = z.string().regex(/^\d{4}-\d{2}$/, 'A financial year such as 2026-27');
const stateCode = z.string().regex(/^[A-Z]{2}$/, 'A state code such as TS');
export const parseFilingCreate = (b) => parse(z.object({ type: z.enum(['ECR', 'ESI', 'PT', 'LWF', 'TDS_MONTHLY', 'BOCW']), period, state: stateCode.optional() }).strict(), b);
export const parseChallan = (b) => parse(z.object({ challanRef: z.string().trim().min(3).max(60), challanDate: date, paidOn: date, paymentRef: z.string().trim().max(80).optional() }).strict(), b);
export const parseRegisterCreate = (b) => parse(z.object({ registerType: z.enum(['ECR_FILE', 'ESI_FILE', 'PT_REPORT', 'LWF_REPORT', 'TDS_24Q_FILE', 'FORM16_BATCH', 'WORKMEN_REGISTER', 'OVERTIME_REGISTER', 'DEDUCTION_REGISTER', 'ADVANCE_REGISTER']), period: z.string().regex(/^\d{4}-\d{2}$/, 'A month such as 2026-10').optional(), quarter: z.string().regex(/^Q[1-4] \d{4}-\d{2}$/, 'A quarter such as Q1 2026-27').optional(), fy: fyCode.optional(), state: stateCode.optional(), siteId: id.optional() }).strict()
  .superRefine((x, ctx) => { if (['ECR_FILE', 'ESI_FILE', 'PT_REPORT', 'LWF_REPORT', 'WORKMEN_REGISTER', 'OVERTIME_REGISTER', 'DEDUCTION_REGISTER', 'ADVANCE_REGISTER'].includes(x.registerType) && !x.period) ctx.addIssue({ code: 'custom', path: ['period'], message: 'Choose the month' }); if (x.registerType === 'TDS_24Q_FILE' && !x.quarter) ctx.addIssue({ code: 'custom', path: ['quarter'], message: 'Choose the quarter' }); if (x.registerType === 'FORM16_BATCH' && !x.fy) ctx.addIssue({ code: 'custom', path: ['fy'], message: 'Choose the financial year' }); }), b);
export const parseRuleSave = (b) => parse(z.object({ type: z.enum(['ECR', 'ESI', 'PT', 'LWF', 'TDS_MONTHLY', 'TDS_MONTHLY_MAR', 'TDS_24Q_Q1', 'TDS_24Q_Q2', 'TDS_24Q_Q3', 'TDS_24Q_Q4', 'FORM16', 'BOCW', 'GRATUITY_CAP', 'BOCW_RATE']), state: z.union([z.literal('ALL'), stateCode]).optional(), params: z.record(z.string(), z.union([z.number(), z.string(), z.array(z.number())])), effectiveFrom: date, legalRef: z.string().trim().min(10).max(600), status: z.enum(['APPROVED', 'TO_CONFIRM']).optional() }).strict(), b);
export const parseBocwSave = (b) => parse(z.object({ projectId: id, period, constructionCost: money, source: z.string().trim().max(300) }).strict(), b);
export const parseBonusQuery = (q) => parse(z.object({ fy: fyCode, pct: z.coerce.number().min(0).max(100).optional() }), q);
export const parseGratuityQuery = (q) => parse(z.object({ employeeId: id, leavingDate: date }), q);
export const parseFyQuery = (q) => parse(z.object({ fy: fyCode }), q);
export const parseBocwQuery = (q) => parse(z.object({ period: period.optional() }), q);
export const parseFilingCreateQuery = (q) => parse(z.object({}).passthrough(), q);

// ---- 24.05 ----
const utr = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{12,22}$/, 'A UTR is 12 to 22 letters and digits');
const adjustment = z.object({ label: z.string().trim().min(2).max(80), type: z.enum(['EARNING', 'DEDUCTION']), amount: z.coerce.number().positive().max(1e9), taxable: z.boolean().optional(), reason: why }).strict();
export const parseTransferCreate = (b) => parse(z.object({ runId: id.optional(), fnfId: id.optional(), bankAccountId: id, payDate: date, mode: z.enum(['NEFT', 'RTGS', 'IMPS']).default('NEFT') }).strict()
  .refine((x) => Boolean(x.runId) !== Boolean(x.fnfId), { message: 'Name the payroll run or the settlement to pay', path: ['runId'] }), b);
export const parseTransferConfirm = (b) => parse(z.object({ rows: z.array(z.object({ lineId: id, status: z.enum(['PAID', 'FAILED']), utr: utr.optional(), paidOn: date, reason: z.string().trim().max(200).optional() }).strict()
  .refine((x) => x.status === 'FAILED' || Boolean(x.utr), { message: 'A paid line needs the UTR', path: ['utr'] }).refine((x) => x.status === 'PAID' || (x.reason ?? '').length >= 3, { message: 'Say why the bank returned it', path: ['reason'] })).min(1).max(1000) }).strict(), b);
export const parseHoldAfterLock = (b) => parse(z.object({ hold: z.boolean(), reason: why }).strict(), b);
export const parsePayslipGenerate = (b) => parse(z.object({ runId: id, employeeIds: z.array(id).max(5000).optional(), lang: z.enum(['en', 'hi', 'te', 'auto']).default('auto') }).strict(), b);
export const parsePayslipEmail = (b) => parse(z.object({ runId: id, employeeIds: z.array(id).max(5000).optional() }).strict(), b);
export const parsePayslipQuery = (q) => parse(z.object({ runId: id }), q);
export const parsePostingQuery = (q) => parse(z.object({ period: period.optional() }), q);
export const parseFnfCreate = (b) => parse(z.object({ separationId: id }).strict(), b);
export const parseFnfUpdate = (b) => parse(z.object({ version: z.number().int().min(1), adjustments: z.array(adjustment).max(30).optional(), bonusRate: z.number().min(0).max(100).nullable().optional(), remarks: z.string().trim().max(500).nullable().optional() }).strict(), b);
export const parseFnfImport = (b) => parse(z.object({ csv: z.string().min(5).max(200000) }).strict(), b);
