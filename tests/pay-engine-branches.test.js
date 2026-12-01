import { test } from 'node:test';
import assert from 'node:assert/strict';
import { annualTax, computeBreakup, evalFormula, formulaProblems, monthFactor, ptFor, r2 } from '../src/server/modules/pay/engine.js';
import { forAll } from './helpers/property.js';

// PACK-47: the branches of the pay engine (24.01) that the module tests did not reach, with the statutory arithmetic worked by hand.
const C = (code, t, m, x = {}) => ({ code, name: code, comp_type: t, calc_method: m, sequence: x.seq ?? 100, wage_class: x.wc ?? 'WAGES', pf_applicable: x.pf ?? 0, esi_applicable: x.esi ?? 0, pt_applicable: x.pt ?? 1, taxable: x.tax ?? 1, prorate: x.pr ?? 1, formula: x.f, percent_bp: x.p, base_codes: x.b, statutory_code: x.s });
const PF = { employeeRate: 12, epsRate: 8.33, edliRate: 0.5, adminRate: 0.5, wageCeiling: 15000 };
const ESI = { employeeRate: 0.75, employerRate: 3.25, wageCeiling: 21000 };
const PT = { slabs: [{ upTo: 15000, amount: 0 }, { upTo: 20000, amount: 150 }, { upTo: null, amount: 200, februaryAmount: 300 }], womenExemptUpTo: 25000 };

test('PACK-47 formula checks: a bad code, a syntax error and an unknown name are explained; a sound formula has no problems', () => {
  assert.match(formulaProblems('basic', 'CTC_MONTHLY * 0.4', ['CTC_MONTHLY'])[0], /not a component code/);
  assert.deepEqual(formulaProblems('BASIC', 'CTC_MONTHLY * 0.4', ['CTC_MONTHLY']), []);
  assert.ok(formulaProblems('HRA', 'BASIC *', ['BASIC']).length > 0, 'a syntax error');
  assert.ok(formulaProblems('HRA', 'NOPE * 2', ['BASIC']).some((m) => /NOPE/.test(m)), 'the unknown name in capitals');
  const r = evalFormula('HRA', 'BASIC * 0.5', { BASIC: 20000, lower: 1 });
  assert.equal(r.amount, 10000); assert.equal(r.trace[0].name, 'HRA');
  assert.throws(() => evalFormula('HRA', 'BASIC / 0', { BASIC: 1 }), /HRA:/);
});

test('PACK-47 professional tax: no slabs, the women\'s exemption, February\'s amount, and a gross above every bounded slab', () => {
  assert.equal(ptFor(null, 50000), 0);
  assert.equal(ptFor({ slabs: [] }, 50000), 0);
  assert.equal(ptFor(PT, 24000, { gender: 'FEMALE' }), 0, 'exempt up to the limit');
  assert.equal(ptFor(PT, 26000, { gender: 'FEMALE', month: '2026-10' }), 200);
  assert.equal(ptFor(PT, 18000, { month: '2026-02' }), 150, 'February differs only where the slab says so');
  assert.equal(ptFor(PT, 50000, { month: '2027-02' }), 300);
  assert.equal(ptFor(PT, 50000), 200, 'no month given');
  assert.equal(ptFor({ slabs: [{ upTo: 10000, amount: 0 }] }, 50000), 0, 'no slab covers the gross');
});

test('PACK-47 income tax: no regime, the old regime\'s deductions, the rebate and the cess; tax never falls as income rises', () => {
  assert.deepEqual(annualTax(null, 1_000_000), { taxable: 0, tax: 0, rebate: 0, cess: 0, total: 0 });
  const NEW = { regime: 'NEW', standardDeduction: 75000, slabs: [{ upTo: 400000, rate: 0 }, { upTo: 800000, rate: 5 }, { upTo: 1200000, rate: 10 }, { upTo: null, rate: 20 }], rebateIncomeUpTo: 1200000, rebateMax: 60000, cess: 4 };
  const OLD = { regime: 'OLD', standardDeduction: 50000, slabs: [{ upTo: 250000, rate: 0 }, { upTo: 500000, rate: 5 }, { upTo: null, rate: 20 }], cess: 4 };
  assert.deepEqual(annualTax(NEW, 1_275_000), { taxable: 1_200_000, tax: 60000, rebate: 60000, cess: 0, total: 0 }, 'fully rebated at the limit');
  // 16,75,000 - 75,000 = 16,00,000: 20,000 + 40,000 + 80,000 = 1,40,000; cess 4 % = 5,600
  assert.deepEqual(annualTax(NEW, 1_675_000), { taxable: 1_600_000, tax: 140000, rebate: 0, cess: 5600, total: 145600 });
  // old regime: deductions count; 10,00,000 - 50,000 - 1,50,000 = 8,00,000: 12,500 + 60,000 = 72,500 + 2,900
  assert.deepEqual(annualTax(OLD, 1_000_000, 150_000), { taxable: 800000, tax: 72500, rebate: 0, cess: 2900, total: 75400 });
  assert.equal(annualTax(NEW, 1_000_000, 150_000).taxable, 925000, 'the new regime ignores deductions');
  assert.equal(annualTax({ slabs: [{ upTo: null, rate: 10 }] }, 1000).total, 100, 'no standard deduction, no cess');
  assert.equal(annualTax(NEW, 10_000).taxable, 0, 'never below zero');
  forAll('tax-monotone', (g) => { const a = g.int(0, 5_000_000); const b = a + g.int(0, 500_000); assert.ok(annualTax(OLD, b).total >= annualTax(OLD, a).total, `${a} -> ${b}`); }, { runs: 300 });
});

test('PACK-47 breakup: every calculation method, overrides, inputs, proration, defaults and the BALANCE of the CTC', () => {
  const comps = [
    C('BASIC', 'EARNING', 'FORMULA', { seq: 1, f: 'CTC_MONTHLY * 0.4', pf: 1, esi: 1 }),
    C('HRA', 'EARNING', 'PERCENT', { seq: 2, p: 5000, b: ['BASIC', 'NOPE'], wc: 'EXCLUDED' }),
    C('CONV', 'EARNING', 'FIXED', { seq: 3, wc: 'EXCLUDED', pr: 0 }),
    C('OT', 'EARNING', 'INPUT', { seq: 4 }),
    C('BONUS', 'EARNING', 'INPUT', { seq: 4 }),
    C('ODD', 'EARNING', 'SOMETHING', { seq: 5 }),
    C('SPECIAL', 'EARNING', 'BALANCE', { seq: 9, wc: 'EXCLUDED' }),
    C('FUEL', 'REIMBURSEMENT', 'FIXED', { seq: 10, tax: 0 }),
    C('PF_EE', 'DEDUCTION', 'STATUTORY', { s: 'PF_EE' }), C('PF_ER', 'EMPLOYER', 'STATUTORY', { s: 'PF_ER' }), C('EPS_ER', 'EMPLOYER', 'STATUTORY', { s: 'EPS_ER' }),
    C('LOAN', 'DEDUCTION', 'FIXED'), C('CANTEEN', 'DEDUCTION', 'INPUT'),
  ];
  const b = computeBreakup({ components: comps, ctcAnnual: 600000, values: { CONV: 1600, FUEL: 2000 }, overrides: { ODD: 100, LOAN: 1500 }, inputs: { OT: 1200, CANTEEN: 300 }, params: { PF }, employee: { pf: true }, month: '2026-10', factor: 0.5, wageRule: false });
  const L = Object.fromEntries(b.lines.map((l) => [l.code, l]));
  assert.equal(L.BASIC.full, 20000); assert.equal(L.BASIC.amount, 10000, 'prorated by the factor');
  assert.ok(L.BASIC.trace?.length, 'a formula keeps its steps');
  assert.equal(L.HRA.full, 10000, 'a percent of a missing base counts it as 0');
  assert.equal(L.CONV.amount, 1600, 'not prorated');
  assert.equal(L.OT.amount, 1200); assert.equal(L.BONUS.amount, 0, 'an input with no value');
  assert.equal(L.ODD.full, 100, 'an unknown method takes its override');
  assert.equal(L.LOAN.amount, 1500); assert.equal(L.CANTEEN.amount, 300); assert.equal(L.FUEL.amount, 1000, 'a reimbursement prorates like an earning');
  // the balance: CTC 50,000 a month less the other earnings (20,000 + 10,000 + 1,600 + 100) and the employer PF on min(20,000, 15,000)
  assert.ok(Math.abs(L.SPECIAL.full - (50000 - 31700 - 1800)) < 0.01, `balance ${L.SPECIAL.full}`);
  const whole = computeBreakup({ components: comps, ctcAnnual: 600000, values: { CONV: 1600 }, overrides: { ODD: 100 }, params: { PF }, employee: { pf: true }, month: '2026-10' });
  assert.equal(whole.ctcMonthly, 50000, 'in a whole month the balance closes the CTC');
  assert.ok(b.ctcMonthly < 50000, 'in a half month the employer PF is on the half-month wages');
  assert.equal(b.net, r2(b.gross + b.reimbursements - b.deductions));
  assert.equal(b.taxableGross, r2(b.lines.filter((l) => l.type === 'EARNING' && l.taxable).reduce((a, l) => a + l.amount, 0)));
  // with no CTC, params or employee given, nothing is withheld and no balance is negative
  const bare = computeBreakup({ components: [C('SPECIAL', 'EARNING', 'BALANCE'), C('PF_EE', 'DEDUCTION', 'STATUTORY', { s: 'PF_EE' })] });
  assert.deepEqual([bare.gross, bare.deductions, bare.lines[1].amount], [0, 0, 0]);
});

test('PACK-47 statutory: PF on the full wage when chosen, EDLI and admin; ESI within and above its ceiling; PT and LWF; gratuity with and without the wage rule', () => {
  const comps = [
    C('BASIC', 'EARNING', 'FIXED', { seq: 1, pf: 1, esi: 1 }), C('DA', 'EARNING', 'FIXED', { seq: 2, pf: 1, esi: 1 }), C('HRA', 'EARNING', 'FIXED', { seq: 3, wc: 'EXCLUDED', esi: 1 }),
    ...['PF_EE', 'ESI_EE', 'PT', 'LWF_EE'].map((s) => C(s, 'DEDUCTION', 'STATUTORY', { s })),
    ...['PF_ER', 'EPS_ER', 'EDLI_ER', 'PF_ADMIN', 'ESI_ER', 'LWF_ER', 'GRATUITY'].map((s) => C(s, 'EMPLOYER', 'STATUTORY', { s })),
  ];
  const run = (values, x = {}) => Object.fromEntries(computeBreakup({ components: comps, values, params: { PF: { ...PF, ...(x.pf ?? {}) }, ESI, PT, LWF: { months: [6, 12], employee: 25, employer: 75 }, GRATUITY: { rate: 4.81 } }, employee: { pf: true, esi: true, gender: 'MALE' }, month: x.month ?? '2026-12', wageRule: x.wageRule ?? false, esiGross: x.esiGross }).lines.map((l) => [l.code, l.amount]));
  const a = run({ BASIC: 12000, DA: 3000, HRA: 4000 });
  // PF base 15,000 (at the ceiling): EE 1,800; EPS 8.33 % = 1,250 (rounded); ER = 1,800 - 1,250 = 550; EDLI 75; admin 75
  assert.deepEqual([a.PF_EE, a.EPS_ER, a.PF_ER, a.EDLI_ER, a.PF_ADMIN], [1800, 1250, 550, 75, 75]);
  // ESI on 19,000 (within 21,000): EE ceil(142.5) = 143, ER ceil(617.5) = 618
  assert.deepEqual([a.ESI_EE, a.ESI_ER], [143, 618]);
  assert.equal(a.PT, 150); assert.deepEqual([a.LWF_EE, a.LWF_ER], [25, 75], 'December is an LWF month');
  assert.equal(a.GRATUITY, Math.round(15000 * 4.81 / 100), 'basic and DA without the wage rule');
  const full = run({ BASIC: 30000, DA: 5000, HRA: 4000 }, { pf: { restrictToCeiling: false }, month: '2026-10' });
  assert.equal(full.PF_EE, 4200, 'on the full 35,000 when the ceiling is lifted'); assert.equal(full.LWF_EE, 0, 'October is not an LWF month');
  assert.equal(full.ESI_EE, 0, 'above the ESI ceiling nothing is deducted');
  assert.equal(run({ BASIC: 10000, DA: 0, HRA: 2000 }, { esiGross: 25000 }).ESI_EE, 0, 'the ESI gross of the period decides');
  // the wage rule: excluded 30,000 of remuneration 40,000 is more than half, so 10,000 is added back: wages 20,000
  const rule = run({ BASIC: 8000, DA: 2000, HRA: 30000 }, { wageRule: true });
  assert.equal(rule.PF_EE, 1800, 'PF on min(20,000, 15,000)'); assert.equal(rule.GRATUITY, Math.round(20000 * 4.81 / 100));
});

test('PACK-47 monthFactor: a whole month is 1; a revision from a later day counts the days left', () => {
  assert.equal(monthFactor('2026-10', '2026-09-15'), 1);
  assert.equal(monthFactor('2026-10', '2026-10-01'), 1);
  assert.equal(monthFactor('2026-10', '2026-10-17'), Math.round((15 / 31) * 10000) / 10000);
  assert.equal(monthFactor('2028-02', '2028-02-29'), Math.round((1 / 29) * 10000) / 10000, 'a leap February');
});
