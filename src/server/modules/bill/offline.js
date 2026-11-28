import { registerOfflineForm } from '../eng/offline.js';
import { isEnabled } from '../core/feature-flags/service.js';
import { parseMbCreate, parseMbUpdate } from './validators.js';
import { billOf } from './index.js';

// ---- PACK-29 (D-871, ff.fixes.pack29): a measurement typed offline is a command of the offline engine (04.15): queued with its photos, sent in order when the
// connection comes back, created through the same service as POST /mb-entries (the same checks: the BOQ line, the monthly lock, the quantity), and its photos
// become the entry's attachments. A change to a queued entry made after it reached the server is checked for a conflict by the engine.
const mbIssues = (values, op) => { try { if (op === 'update') parseMbUpdate(values); else parseMbCreate(values); return []; } catch (e) { return (e?.details ?? [{ field: 'form', message: e?.message ?? 'The measurement is not valid.' }]).map((d) => ({ field: d.field, message: `${d.field}: ${d.message}` })); } };
const MB_KEYS = ['boqLineId', 'locationId', 'description', 'template', 'nos', 'length', 'breadth', 'depth', 'qty', 'deduction', 'measuredOn', 'drawingRef', 'remarks'];
registerOfflineForm({
  code: 'bill_mb_entry', label: 'Measurement', labelHi: 'माप', module: '22.01', route: '/bill/mb-record', permission: 'bill.mb_entry.create', attachmentEntity: 'bill_mb_entries',
  fields: [{ key: 'projectId', label: 'Project', labelHi: 'परियोजना', type: 'project', required: true }, { key: 'boqLineId', label: 'BOQ item', labelHi: 'BOQ मद', type: 'text', required: true }, { key: 'description', label: 'Description', labelHi: 'विवरण', type: 'text', required: true, max: 1000 }],
  rules: (db, actor) => ({ enabled: isEnabled(db, 'ff.fixes.pack29', { companyId: actor.companyId }) }),
  validate: (values, rules, op) => (rules.enabled === false ? [{ field: 'form', message: 'Measurements are not taken offline for your company yet.' }] : mbIssues(values, op)),
  create(db, actor, values, ctx) {
    const mb = billOf(db).svc.mb; const e = mb.create(actor, parseMbCreate(values));
    db.prepare("UPDATE bill_mb_entries SET source_type = 'off_command', source_id = ? WHERE id = ?").run(ctx.commandId, e.id);
    return { entityId: e.id, version: e.version ?? e.rowVersion, projectId: e.projectId };
  },
  load(db, actor, id) {
    try { const e = billOf(db).svc.mb.get(actor, Number(id)); return { version: e.version ?? e.rowVersion, projectId: e.projectId ?? null, status: e.status, values: Object.fromEntries(MB_KEYS.filter((k) => e[k] !== undefined).map((k) => [k, e[k]])) }; } catch { return null; }
  },
  update(db, actor, id, changes, ctx) { const e = billOf(db).svc.mb.update(actor, Number(id), { ...parseMbUpdate(changes), rowVersion: ctx.version }); return { entityId: e.id, version: e.version ?? e.rowVersion }; },
});
