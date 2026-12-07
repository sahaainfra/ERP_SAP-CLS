// P356-P367: what the budget API refuses (src/server/modules/bud/validators.js, parts 12.01 to 12.04), said on the page before anything is sent. Each check returns { field: key }; the page words the key
// (bud.check.*) and links it to the control. The server decides the rest (the budget in force, approved budgets locked, the margin, the thresholds and bands, who may act, the pool adding up); these only save
// a round trip and keep what was typed.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const len = (x) => String(x ?? '').trim().length;
const blank = (x) => len(x) === 0;
const numOf = (x) => (blank(x) ? null : Number(x));
const nonNeg = (x) => { const n = numOf(x); return n !== null && Number.isFinite(n) && n >= 0; };
/** Rupees: not negative, at most two decimals, at most 10,000 crore. */
export const isMoney = (x) => { const n = numOf(x); return n !== null && Number.isFinite(n) && n >= 0 && n <= 100_000_000_000 && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6; };

/** A line added to a draft budget: a resource of 2 to 200, the quantity and amount not negative when given, and why (at least 5). */
export function checkAddLine(f) {
  const out = {};
  if (len(f.resourceName) < 2 || len(f.resourceName) > 200) out.resourceName = 'resourceName';
  if (!blank(f.qty) && !nonNeg(f.qty)) out.qty = 'qty';
  if (!blank(f.amount) && !nonNeg(f.amount)) out.amount = 'amount';
  if (len(f.reason) < 5) out.reason = 'reason5';
  return out;
}
/** A line adjusted: the quantity and the rate given and not negative, and why (at least 5). */
export function checkAdjust(f) {
  const out = {};
  if (!nonNeg(f.qty)) out.qty = 'qty';
  if (!nonNeg(f.rate)) out.rate = 'rate';
  if (len(f.reason) < 5) out.reason = 'reason5';
  return out;
}
/** The phasing months: each a month when given, the first not after the last. */
export function checkPhasing(f) {
  const out = {};
  if (!blank(f.from) && !MONTH.test(f.from)) out.from = 'month';
  if (!blank(f.to) && !MONTH.test(f.to)) out.to = 'month';
  if (!out.from && !out.to && !blank(f.from) && !blank(f.to) && f.from > f.to) out.to = 'monthOrder';
  return out;
}
/** Generating a budget: the project, a name of at most 200, and each rate typed not negative. */
export function checkGenerate(projectId, name, rates = {}) {
  const out = {};
  if (blank(projectId)) out.projectId = 'project';
  if (len(name) > 200) out.name = 'name200';
  if (Object.values(rates).some((v) => !blank(v) && !nonNeg(v))) out.rates = 'rate';
  return out;
}
/** A change request: the project, a title of 3 to 200, a justification of 10 to 4000, the risk of a drawdown, at least one line, a new line named (2 to 200), each change a number. */
export function checkChange(f, isNew = true) {
  const out = {};
  if (isNew && blank(f.projectId)) out.projectId = 'project';
  if (len(f.title) < 3 || len(f.title) > 200) out.title = 'title200';
  if (len(f.justification) < 10 || len(f.justification) > 4000) out.justification = 'justification';
  if (f.changeType === 'DRAWDOWN' && blank(f.riskId)) out.riskId = 'risk';
  const used = (f.lines ?? []).filter((l) => l.isNew || !blank(l.lineId));
  if (used.length === 0) out.lines = 'lines';
  else if (used.some((l) => l.isNew && (len(l.resourceName) < 2 || len(l.resourceName) > 200))) out.lines = 'resourceName';
  else if (used.some((l) => [l.qtyDelta, l.amountDelta].some((v) => !blank(v) && !Number.isFinite(Number(v))))) out.lines = 'delta';
  return out;
}
/** A check setting proposed: the tolerance 0 to 100, the start date, and why (at least 5). */
export function checkConfig(f) {
  const out = {};
  const n = numOf(f.tolerancePct);
  if (n !== null && (!Number.isFinite(n) || n < 0 || n > 100)) out.tolerancePct = 'tolerance';
  if (!DAY.test(String(f.effectiveFrom ?? ''))) out.effectiveFrom = 'date';
  if (len(f.reason) < 5) out.reason = 'reason5';
  return out;
}
/** A department budget: the year and the cost centre when new, a name of 3 to 200 when given, at least one account, every month in rupees (two decimals, not negative). */
export function checkDept(f, rows, isNew = true) {
  const out = {};
  if (isNew && blank(f.fyId)) out.fyId = 'fy';
  if (isNew && blank(f.costCentreId)) out.costCentreId = 'costCentre';
  if (!blank(f.name) && (len(f.name) < 3 || len(f.name) > 200)) out.name = 'name200';
  const used = (rows ?? []).filter((r) => !blank(r.accountId));
  if (used.length === 0) out.lines = 'accounts';
  else if (used.some((r) => r.months.some((m) => !blank(m) && !isMoney(m)))) out.lines = 'money';
  return out;
}
/** A yearly amount spread over the months: rupees. */
export function checkSpread(total) {
  return isMoney(total) ? {} : { total: 'money' };
}
/** An allocation rule: a name of 3 to 120, at least one cost centre in the pool, why (at least 5); fixed shares each a project and above 0 to 100 with at most four decimals; the projects a list of numbers. */
export function checkRule(f) {
  const out = {};
  if (blank(f.fyId)) out.fyId = 'fy';
  if (len(f.name) < 3 || len(f.name) > 120) out.name = 'ruleName';
  if ((f.costCentreIds ?? []).length === 0) out.costCentreIds = 'pool';
  if (len(f.reason) < 5) out.reason = 'reason5';
  if (f.basis === 'FIXED_PCT') {
    const rows = (f.fixed ?? []).filter((x) => !blank(x.projectId) || !blank(x.pct));
    if (rows.length === 0 || rows.some((x) => blank(x.projectId))) out.fixed = 'fixedProject';
    else if (rows.some((x) => { const n = numOf(x.pct); return n === null || !Number.isFinite(n) || n <= 0 || n > 100 || Math.abs(n * 10000 - Math.round(n * 10000)) > 1e-6; })) out.fixed = 'pct';
  } else if (!blank(f.projectIds) && String(f.projectIds).split(',').some((x) => !/^\s*\d+\s*$/.test(x))) out.projectIds = 'projectIds';
  return out;
}
/** A run: the rule, and the first month not after the last. */
export function checkRun(f) {
  const out = {};
  if (blank(f.ruleId)) out.ruleId = 'rule';
  if (Number(f.fromPeriodNo) > Number(f.toPeriodNo)) out.toPeriodNo = 'periodOrder';
  return out;
}
