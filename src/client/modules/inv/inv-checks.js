// P444-P450: what the stock API refuses (inv/validators.js and service.js, part 16.01), said on the page before anything is sent. Each check returns { field: key }; the page words the key as
// inv check.<key> and links it to the control. The server decides the rest (who may post where, free stock, negative stock, the valuation, the approval); these only save a round trip and keep
// what was typed.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const len = (x) => String(x ?? '').trim().length;
const blank = (x) => len(x) === 0;
const dp = (n, k) => Math.abs(n * 10 ** k - Math.round(n * 10 ** k)) < 1e-6;
const realDay = (v) => DAY.test(String(v)) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
/** A quantity above zero up to 1e9 with at most 3 decimals. */
const qty = (x) => { if (blank(x)) return false; const n = Number(x); return Number.isFinite(n) && n > 0 && n <= 1e9 && dp(n, 3); };
/** A rate of zero or more up to 1e9 with at most 2 decimals. */
const money = (x) => { if (blank(x)) return false; const n = Number(x); return Number.isFinite(n) && n >= 0 && n <= 1e9 && dp(n, 2); };
const BIN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$/;
const STORE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,19}$/;

/** A period of the ledger: real days, the end not before the start. */
export function checkPeriod({ from, to } = {}) {
  const out = {};
  if (!blank(from) && !realDay(from)) out.from = 'date';
  if (!blank(to) && !realDay(to)) out.to = 'date';
  if (!out.from && !out.to && !blank(from) && !blank(to) && to < from) out.to = 'toBeforeFrom';
  return out;
}

/** A reason of 5 to 1000 characters (the server's `reason`). */
export const checkReason = (text) => (len(text) < 5 ? { reason: 'reason5' } : len(text) > 1000 ? { reason: 'text1000' } : {});

/** A movement posted by hand: the store (and a different receiving store for a transfer), the item, a quantity above zero with 3 decimals, a rate of zero or more with 2 decimals for a
 *  receipt or return, a batch up to 40, a date that is a day and not after today, a reason of 5 to 1000. */
export function checkMovement(f, { today = null } = {}) {
  const out = {};
  const transfer = f.kind === 'TRANSFER';
  if (!f.storeId) out[transfer ? 'fromStoreId' : 'storeId'] = 'store';
  if (transfer) { if (!f.toStoreId) out.toStoreId = 'toStore'; else if (String(f.toStoreId) === String(f.storeId)) out.toStoreId = 'otherStore'; }
  if (!f.itemId) out.itemId = 'item';
  if (!qty(f.qty)) out.qty = 'qtyAbove';
  if (['RECEIPT', 'RETURN'].includes(f.kind) && !money(f.rate)) out.rate = 'rate';
  if (len(f.batchNo) > 40) out.batchNo = 'text40';
  if (!realDay(f.date)) out.date = 'date'; else if (today && f.date > today) out.date = 'notFuture';
  Object.assign(out, checkReason(f.reason));
  return out;
}

/** Opening stock pasted as lines "store, item, qty, rate[, batch, bin, project]": 1 to 2000 lines, each with a store code of 2 to 20, an item code, a quantity above zero, a rate of zero or more,
 *  a batch up to 40, a bin up to 20 and a project code up to 30. Returns the rows to send, or the first line that is wrong (counted from 1). */
export function parseOpeningLines(text) {
  const lines = String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { rows: [], found: { paste: 'pasteNone' }, line: null };
  if (lines.length > 2000) return { rows: [], found: { paste: 'paste2000' }, line: null };
  const rows = [];
  for (let i = 0; i < lines.length; i += 1) {
    const [storeCode = '', itemCode = '', q = '', rate = '', batchNo = '', binCode = '', projectCode = ''] = lines[i].split(',').map((x) => x.trim());
    const ok = len(storeCode) >= 2 && len(storeCode) <= 20 && len(itemCode) >= 1 && len(itemCode) <= 40 && qty(q) && money(rate) && len(batchNo) <= 40 && len(binCode) <= 20 && len(projectCode) <= 30;
    if (!ok) return { rows: [], found: { paste: 'pasteLine' }, line: i + 1 };
    rows.push({ storeCode, itemCode, qty: Number(q), rate: Number(rate), ...(batchNo ? { batchNo } : {}), ...(binCode ? { binCode } : {}), ...(projectCode ? { projectCode } : {}) });
  }
  return { rows, found: {}, line: null };
}

/** A reservation: store, item, a quantity above zero, the source number of 1 to 60. */
export function checkReservation(r) {
  const out = {};
  if (!r.storeId) out.storeId = 'store';
  if (!r.itemId) out.itemId = 'item';
  if (!qty(r.qty)) out.qty = 'qtyAbove';
  if (blank(r.sourceId)) out.sourceId = 'sourceNo'; else if (len(r.sourceId) > 60) out.sourceId = 'text60';
  return out;
}

/** An adjustment: store and item; a count correction a change that is not zero with 3 decimals (a rate, when given, of zero or more); a revaluation the new rate; a reason of 5 to 1000. */
export function checkAdjustment(f) {
  const out = {};
  if (!f.storeId) out.storeId = 'store';
  if (!f.itemId) out['lines.0.itemId'] = 'item';
  if (f.type === 'REVALUATION') { if (!money(f.newRate)) out['lines.0.newRate'] = 'rate'; }
  else {
    const n = Number(f.qtyDelta);
    if (blank(f.qtyDelta) || !Number.isFinite(n) || n === 0 || Math.abs(n) > 1e9 || !dp(n, 3)) out['lines.0.qtyDelta'] = 'qtyChange';
    if (!blank(f.rate) && !money(f.rate)) out['lines.0.rate'] = 'rate';
  }
  Object.assign(out, checkReason(f.reason));
  return out;
}

/** A bin: a code of letters, digits, - or _ up to 20; zone, rack and shelf up to 30. */
export function checkBin(b) {
  const out = {};
  if (!BIN.test(String(b.code ?? '').trim())) out.code = 'binCode';
  for (const k of ['zone', 'rack', 'shelf']) if (len(b[k]) > 30) out[k] = 'text30';
  return out;
}

/** A store: a code of 2 to 20 letters, digits, - or _ (new only), a name of 2 to 120, at most 10 keepers of up to 60 each, an address up to 300. */
export function checkStore(f, { editing = false } = {}) {
  const out = {};
  if (!editing && !STORE.test(String(f.code ?? '').trim())) out.code = 'storeCode';
  if (len(f.name) < 2 || len(f.name) > 120) out.name = 'name120';
  const keepers = String(f.keepers ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (keepers.length > 10) out.keepers = 'keepers10'; else if (keepers.some((k) => k.length > 60)) out.keepers = 'text60';
  if (len(f.address) > 300) out.address = 'text300';
  return out;
}

/** A change request of a store: something to change and a reason of 5 to 1000. */
export function checkStoreChange(c) {
  const out = {};
  if (!c.valuationMethod && !c.allowNegative) out.valuationMethod = 'changeSomething';
  Object.assign(out, checkReason(c.reason));
  return out;
}

/** An approver's decision: a return or a rejection says why in 5 or more characters. */
export const checkDecision = (action, comment) => (action !== 'approve' && len(comment) < 5 ? { comment: 'reason5' } : {});
