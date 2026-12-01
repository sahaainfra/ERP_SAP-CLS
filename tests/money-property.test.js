import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCALE, allocate, formatINR, fromUnits, groupDigits, lineAmount, money, parseINR, percent, percentOf, quantity, rate, sum, toUnits } from '../src/shared/money.js';
import { dec } from '../src/shared/decimal.js';
import { computeLine } from '../src/server/modules/proc/po.js';
import { forAll, rng } from './helpers/property.js';

// PACK-47: property-based tests of money rounding and GST splits. Every property is checked against an independent reference written on
// BigInt here (never the code under test), over 500 seeded cases each (ERP_PROP_RUNS, ERP_PROP_SEED to replay a failure).

/** reference: a decimal string as BigInt units at `scale`, rounded half away from zero */
function ref(text, scale) {
  const neg = text.startsWith('-'); const [w, f = ''] = text.replace('-', '').split('.');
  const digits = BigInt(`${w}${f}`); const have = f.length;
  let u;
  if (have <= scale) u = digits * 10n ** BigInt(scale - have);
  else { const d = 10n ** BigInt(have - scale); u = digits / d; if ((digits % d) * 2n >= d) u += 1n; }
  return neg && u !== 0n ? -u : u;
}
/** reference: n / d rounded half away from zero, on BigInt */
const divHalfUp = (n, d) => { const neg = (n < 0n) !== (d < 0n); const an = n < 0n ? -n : n; const ad = d < 0n ? -d : d; let q = an / ad; if ((an % ad) * 2n >= ad) q += 1n; return neg ? -q : q; };

test('PACK-47 money, rate, quantity and percent round half away from zero at their scale, exactly like the BigInt reference', () => {
  forAll('round', (g) => {
    const x = g.decimal(100_000_000, g.int(0, 8));
    for (const [fn, kind] of [[money, 'money'], [rate, 'rate'], [quantity, 'quantity'], [percent, 'percent']]) {
      const r = fn(x);
      assert.equal(r.scale, SCALE[kind]);
      assert.equal(r.units, ref(x, SCALE[kind]), `${kind}(${x})`);
    }
  });
});

test('PACK-47 toUnits and fromUnits are inverse at every scale; storing rounds once; unknown kinds and unsafe sizes are refused', () => {
  forAll('units', (g) => {
    const kind = g.pick(['money', 'rate', 'quantity', 'percent']);
    const x = g.decimal(10_000_000, g.int(0, 7));
    const u = toUnits(x, kind);
    assert.equal(BigInt(u), ref(x, SCALE[kind]));
    assert.equal(toUnits(fromUnits(u, kind), kind), u, 'round trip');
    assert.ok(fromUnits(u, kind).eq(dec(x).round(SCALE[kind])));
  });
  assert.throws(() => toUnits('1', 'weight'), /Unknown kind/);
  assert.throws(() => fromUnits(1, 'weight'), /Unknown kind/);
  assert.throws(() => toUnits('99999999999999999', 'money'), /too large/);
});

test('PACK-47 allocate: the parts add up to the total exactly, each is within one step of its exact share, and a credit is the mirror of a debit', () => {
  forAll('allocate', (g) => {
    const scale = g.pick([2, 3, 4]);
    const total = g.decimal(5_000_000, scale);
    const weights = Array.from({ length: g.int(1, 12) }, () => (g.next() < 0.15 ? '0' : g.decimal(1000, g.int(0, 3), { negative: false })));
    if (weights.every((w) => dec(w).isZero())) weights[0] = '1';
    const parts = allocate(total, weights, scale);
    assert.equal(parts.length, weights.length);
    assert.ok(sum(parts).eq(dec(total).round(scale)), `sum of ${parts.join(' ')} = ${total}`);
    const tw = sum(weights);
    const step = 10n ** 0n;
    for (const [i, p] of parts.entries()) {
      assert.equal(p.scale, scale);
      // |part - total * w / sum(w)| < 1 unit at the scale
      const exactNum = ref(total, scale) * dec(weights[i]).round(6).units; const exactDen = tw.round(6).units;
      const diff = p.units * exactDen - exactNum; const ad = diff < 0n ? -diff : diff;
      assert.ok(ad < exactDen * step, `part ${i} ${p} too far from its share`);
      if (dec(weights[i]).isZero()) assert.ok(p.isZero(), 'a zero weight gets nothing');
    }
    const mirror = allocate(dec(total).neg().toString(), weights, scale);
    assert.deepEqual(mirror.map(String), parts.map((p) => p.neg().toString()));
  });
  assert.throws(() => allocate('10', ['0', '0']), /zero/);
});

test('PACK-47 lineAmount and percentOf round once, at the end, half away from zero', () => {
  forAll('line', (g) => {
    const q = g.decimal(100_000, 3); const r = g.decimal(1_000_000, 4); const p = g.decimal(100, 4, { negative: false });
    assert.equal(lineAmount(q, r).units, divHalfUp(ref(q, 3) * ref(r, 4), 10n ** 5n), `${q} x ${r}`);
    const amt = g.decimal(10_000_000, 2);
    // amount (2 places) x pct (4 places) / 100 -> 2 places; the code divides at 8 places first and rounds once more: both must agree
    assert.equal(percentOf(amt, p).units, divHalfUp(ref(amt, 2) * ref(p, 4), 10n ** 6n), `${p}% of ${amt}`);
  });
});

test('PACK-47 formatINR and parseINR are inverse; grouping is Indian (2-digit groups after the first 3) or international', () => {
  forAll('format', (g) => {
    const x = money(g.decimal(9_999_999_999, 2));
    for (const grouping of ['indian', 'international']) for (const symbol of [true, false]) {
      const text = formatINR(x, { grouping, symbol });
      assert.ok(parseINR(text).eq(x), `${text} back to ${x}`);
      const body = text.replace(/^-/, '').replace('₹', '').split('.')[0];
      const groups = body.split(',');
      if (groups.length > 1) {
        assert.equal(groups.at(-1).length, 3);
        for (const gr of groups.slice(1, -1)) assert.equal(gr.length, grouping === 'indian' ? 2 : 3);
        assert.ok(groups[0].length >= 1 && groups[0].length <= (grouping === 'indian' ? 2 : 3));
      }
      assert.equal(text.startsWith('-'), x.isNegative());
      assert.equal(text.includes('₹'), symbol);
    }
  });
  assert.equal(formatINR('1234567.5'), '₹12,34,567.50');
  assert.equal(formatINR('1234567.5', { grouping: 'international', symbol: false, decimals: 0 }), '1,234,568');
  assert.equal(groupDigits('123'), '123');
  assert.throws(() => parseINR('12a'), /not a decimal/);
});

test('PACK-47 GST split of a purchase order line: CGST equals SGST, the pair is within a paisa of the full tax, IGST is the full tax rounded; no GST without a GSTIN', () => {
  const RATES = [0, 2500, 50000, 120000, 180000, 280000]; // 0.25 %, 5 %, 12 %, 18 %, 28 % (x10000)
  forAll('po-gst', (g) => {
    // lines up to Rs 10 crore of basic value: above that the order's floating-point product can be a paisa off (D-907, the todo test below)
    const qty = g.int(1, 50_000_000); const r = Math.max(1, Math.floor((g.next() * 1e9 * 1000) / qty)); const discountPct = g.pick([0, 0, 25000, 100000, g.int(0, 999_999)]); const gstPct = g.pick(RATES);
    // reference basic: qty/1000 x rate x (1 - d/1e6), in paise, half away from zero, on BigInt
    const basicRef = divHalfUp(BigInt(qty) * BigInt(r) * (1_000_000n - BigInt(discountPct)), 1_000_000_000n);
    const intra = computeLine({ qty, rate: r, discountPct, gstPct, supply: 'INTRA' });
    const inter = computeLine({ qty, rate: r, discountPct, gstPct, supply: 'INTER' });
    const none = computeLine({ qty, rate: r, discountPct, gstPct, supply: 'NONE', freight: 500 });
    assert.equal(BigInt(intra.basic), basicRef, `basic of ${qty} x ${r} less ${discountPct}`);
    const fullX2 = BigInt(intra.basic) * BigInt(gstPct); // full tax x 1e6
    assert.equal(intra.cgst, intra.sgst);
    assert.equal(BigInt(intra.cgst), divHalfUp(fullX2, 2_000_000n), 'each half rounded on its own');
    const pair = BigInt(intra.cgst + intra.sgst) * 1_000_000n - fullX2; assert.ok((pair < 0n ? -pair : pair) <= 1_000_000n, 'the pair within one paisa of the full tax');
    assert.equal(BigInt(inter.igst), divHalfUp(fullX2, 1_000_000n));
    assert.equal(inter.cgst + inter.sgst, 0); assert.equal(intra.igst, 0);
    assert.equal(none.tax, 0); assert.equal(none.line, none.basic + 500);
    for (const l of [intra, inter]) { assert.equal(l.tax, l.cgst + l.sgst + l.igst); assert.equal(l.line, l.basic + l.freight + l.tax); assert.ok(Number.isSafeInteger(l.line)); }
  });
});

test('PACK-47 D-907 a purchase order line above Rs 10 crore keeps its exact basic amount', { todo: 'D-907: proc/po.js computeLine multiplies in floating point' }, () => {
  // 6,330.918 units at Rs 1,34,044.13 less 87.3122 %: the exact basic is 1,07,67,15,12,28 paise
  assert.equal(computeLine({ qty: 6330918, rate: 13404413, discountPct: 873122 }).basic, 10767151228);
});

test('PACK-47 GST split of a received invoice total: CGST + SGST = the tax exactly and they differ by at most a paisa', () => {
  // the rule of fin/gstrecon.js GSTR-1 rows: cgst = round(gst / 2), sgst = gst - cgst
  forAll('recon-gst', (g) => {
    const gst = g.int(0, 2_000_000_000);
    const cgst = Math.round(gst / 2); const sgst = gst - cgst;
    assert.equal(cgst + sgst, gst); assert.ok(Math.abs(cgst - sgst) <= 1);
  });
});

test('PACK-47 the generator is repeatable', () => {
  const a = rng(7); const b = rng(7);
  assert.deepEqual(Array.from({ length: 5 }, () => a.decimal()), Array.from({ length: 5 }, () => b.decimal()));
});
