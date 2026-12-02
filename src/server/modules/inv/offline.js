import { unprocessable } from '../../platform/http/errors.js';
import { isEnabled } from '../core/feature-flags/service.js';
import { registerOfflineForm, registerOfflineMaster } from '../eng/offline.js';
import { invOf } from './index.js';

// PACK-66 (ff.field.pack66, D-674): the GRN at the gate, offline. The storekeeper counts a delivery against its gate entry on the phone; the
// count is a command of the offline engine (04.15) that becomes a DRAFT goods receipt through the GRN service of 16.03 when it reaches the server
// (every rule of 16.03 applies then: the order balance, the tolerance, one receipt per gate entry). The gate entries waiting for a receipt and
// their order lines are kept on the phone (master grn_ready). Conflict rule FIELD_MERGE (docs/erp/offline/CONFLICT_RULES.md): a change made
// offline to a draft receipt that someone changed meanwhile is a field-level conflict a person resolves; a second receipt for the same gate
// entry is refused (the server wins).
const flagOn = (db, actor) => isEnabled(db, 'ff.field.pack66', { companyId: actor.companyId });
const grns = (db) => { const g = invOf(db)?.grn?.grns; if (!g) throw unprocessable('Goods receipts (16.03) are not installed.'); return g; };
const QTY = /^\d{1,9}(\.\d{1,3})?$/;

export function linesIssues(lines) {
  const e = [];
  if (!Array.isArray(lines) || !lines.length) return [{ field: 'lines', message: 'Count at least one line.' }];
  lines.forEach((l, i) => {
    if (!Number.isInteger(Number(l.poLineId)) || Number(l.poLineId) < 1) e.push({ field: `lines.${i}.poLineId`, message: `Line ${i + 1}: the order line is missing.` });
    if (!QTY.test(String(l.receivedQty ?? '')) || Number(l.receivedQty) <= 0) e.push({ field: `lines.${i}.receivedQty`, message: `Line ${i + 1}: write the quantity counted (above zero, at most three decimals).` });
    if (l.acceptedQty !== undefined && l.acceptedQty !== '' && (!QTY.test(String(l.acceptedQty)) || Number(l.acceptedQty) > Number(l.receivedQty))) e.push({ field: `lines.${i}.acceptedQty`, message: `Line ${i + 1}: the accepted quantity is at most the quantity counted.` });
  });
  return e;
}
const toLines = (lines) => lines.map((l) => ({ poLineId: Number(l.poLineId), receivedQty: Number(l.receivedQty), ...(l.acceptedQty !== undefined && l.acceptedQty !== '' ? { acceptedQty: Number(l.acceptedQty) } : {}), ...(l.challanQty !== undefined && l.challanQty !== '' ? { challanQty: Number(l.challanQty) } : {}) }));

registerOfflineForm({
  code: 'grn_count', label: 'GRN count at the gate', labelHi: 'गेट पर GRN गिनती', module: '16.03', route: '/inv/grn-new', permission: 'inv.grn.create', attachmentEntity: 'inv_grn',
  fields: [{ key: 'gateInwardId', label: 'Gate entry', labelHi: 'गेट एंट्री', type: 'text', required: true }, { key: 'challanNo', label: 'Challan number', labelHi: 'चालान संख्या', type: 'text', required: false, max: 40 }],
  rules: () => ({}),
  validate(values, _rules, op) {
    const e = [];
    if (op !== 'update' && (!Number.isInteger(Number(values.gateInwardId)) || Number(values.gateInwardId) < 1)) e.push({ field: 'gateInwardId', message: 'Gate entry: choose the vehicle.' });
    if (op !== 'update' || values.lines !== undefined) e.push(...linesIssues(values.lines));
    return e;
  },
  create(db, actor, v, ctx) {
    if (!flagOn(db, actor)) throw unprocessable('The offline GRN count is not switched on for this company.');
    const g = grns(db).create(actor, { gateInwardId: Number(v.gateInwardId), ...(v.challanNo ? { challanNo: String(v.challanNo) } : {}), ...(v.receivedDate ? { receivedDate: v.receivedDate } : {}), lines: toLines(v.lines) });
    db.prepare("UPDATE inv_grns SET source_type = 'off_command', source_id = ? WHERE id = ?").run(ctx.commandId, g.id);
    return { entityId: g.id, version: g.rowVersion ?? g.version ?? 1, projectId: g.projectId ?? null };
  },
  load(db, actor, id) {
    try {
      const g = grns(db).get(actor, Number(id));
      return { version: g.rowVersion ?? g.version, projectId: g.projectId ?? null, status: g.status, values: { challanNo: g.challanNo ?? null, lines: (g.lines ?? []).map((l) => ({ poLineId: l.poLineId, receivedQty: l.receivedQty, acceptedQty: l.acceptedQty })) } };
    } catch { return null; }
  },
  update(db, actor, id, changes) {
    if (!flagOn(db, actor)) throw unprocessable('The offline GRN count is not switched on for this company.');
    const cur = grns(db).get(actor, Number(id));
    const g = grns(db).update(actor, Number(id), { ...(changes.challanNo !== undefined ? { challanNo: changes.challanNo } : {}), ...(changes.lines ? { lines: toLines(changes.lines) } : {}), rowVersion: cur.rowVersion ?? cur.version });
    return { entityId: g.id, version: g.rowVersion ?? g.version };
  },
});

registerOfflineMaster({
  code: 'grn_ready', label: 'Vehicles unloaded and waiting for a goods receipt', permission: 'inv.grn.create',
  rows(db, actor) {
    if (!flagOn(db, actor)) return { rows: [], removed: [] };
    const g = invOf(db)?.grn?.grns; if (!g) return { rows: [], removed: [] };
    return { rows: g.ready(actor).slice(0, 100).map((e) => { const p = g.prefill(actor, { gateInwardId: e.id }); return { id: e.id, docNo: e.docNo, vehicleNo: e.vehicleNo, material: e.material, poNo: p.poNo, store: e.store, challanNo: p.challanNo ?? null, lines: (p.lines ?? []).map((l) => ({ poLineId: l.poLineId, item: l.item, uom: l.uom, balanceQty: l.balanceQty })) }; }), removed: [] };
  },
});
