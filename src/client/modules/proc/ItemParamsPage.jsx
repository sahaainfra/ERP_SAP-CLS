import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import ItemSelector from '../../platform/items/ItemSelector.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { PARAM_TONE, fmtDate, fmtQty, today, pc } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { HistoryTable, Summary, mineOf } from '../site/records-parts.jsx';
import { checkParam } from './proc-checks.js';
import { Act, Decide, Related, Said, Why } from './proc-parts.jsx';

// Item Planning Parameters (part 15.02, FR-03, FR-06, section 9): the lead time, minimum order, pack size and safety stock of an item, whether it is long-lead and what the supplier can supply. A change is made by planning or procurement and approved by
// the procurement manager; the parameters in force are never edited, a new set is entered from a later date.
// P417: the list keeps its search, sort and page in the address (Back from a set shows the same page); a set says when it was read; the form is checked first (the item, a lead time of 0 to 730 days,
// quantities of zero or more with 3 decimals, the date) in a summary linked to the fields, and a set already starting on that date or changed meanwhile is said by the server with what was typed kept;
// sending and deleting are asked first, withdrawing and cancelling ask the reason on the page; every action has a working label and is never sent twice. The approval stays the server's.
const refresh = (qc) => { qc.invalidateQueries({ queryKey: ['proc'] }); qc.invalidateQueries({ queryKey: ['list'] }); };

function ParamForm({ t, editing, onSaved, onCancel }) {
  const [f, setF] = useState(editing ? { itemId: editing.itemId, label: `${editing.itemCode} · ${editing.itemName}`, leadTimeDays: String(editing.leadTimeDays), moq: String(editing.moq), packSize: String(editing.packSize), safetyStock: String(editing.safetyStock), longLead: editing.longLead, capacityNote: editing.capacityNote ?? '', effectiveFrom: editing.effectiveFrom } : { itemId: null, label: '', leadTimeDays: '14', moq: '0', packSize: '0', safetyStock: '0', longLead: false, capacityNote: '', effectiveFrom: today() });
  const [picking, setPicking] = useState(false); const act = useAct('proc'); const { error } = act;
  const set = (k, v) => setF({ ...f, [k]: v });
  const save = async (e) => {
    e.preventDefault();
    const found = checkParam(f, { editing: Boolean(editing) });
    if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const body = { leadTimeDays: Number(f.leadTimeDays), moq: Number(f.moq || 0), packSize: Number(f.packSize || 0), safetyStock: Number(f.safetyStock || 0), longLead: f.longLead, capacityNote: f.capacityNote.trim() || null, effectiveFrom: f.effectiveFrom };
    const d = await act.run('save', () => (editing ? pc.paramUpdate(editing.id, { ...body, rowVersion: editing.rowVersion }) : pc.paramCreate({ itemId: f.itemId, ...body })), null);
    if (d) onSaved(d);
  };
  const fieldOf = { itemId: ['param-pick', t('p.item')], leadTimeDays: ['param-lead-i', t('p.leadDays')], moq: ['param-moq-i', t('p.moq')], packSize: ['param-pack-i', t('p.pack')], safetyStock: ['param-safety-i', t('p.safety')], effectiveFrom: ['param-from-i', t('p.effectiveFrom')], capacityNote: ['param-capacity-i', t('p.capacity')], longLead: ['param-longlead-i', t('p.longLead')] };
  return (
    <form className="mdm-panel pr-form" onSubmit={save} data-testid="param-form" aria-labelledby="param-form-h" noValidate><PageHeader id="param-form-h" title={editing ? t('p.paramEdit') : t('p.paramNew')} />
      <Summary t={t} error={error} fieldOf={fieldOf} fallback="param-save" testid="param-error" />
      <div className="form-grid">
        <Field label={t('p.item')} name="itemId" error={error}>{editing ? <strong>{f.label}</strong> : <span className="pr-actions"><strong data-testid="param-item">{f.label || t('p.none')}</strong><button type="button" id="param-pick" className="btn" onClick={() => setPicking(true)} data-testid="param-pick">{t('p.chooseItem')}</button></span>}</Field>
        <Field label={t('p.leadDays')} name="leadTimeDays" error={error}><input id="param-lead-i" type="number" inputMode="numeric" min="0" max="730" value={f.leadTimeDays} onChange={(e) => set('leadTimeDays', e.target.value)} data-testid="param-lead" /></Field>
        <Field label={t('p.moq')} name="moq" error={error}><input id="param-moq-i" type="number" inputMode="decimal" min="0" step="0.001" value={f.moq} onChange={(e) => set('moq', e.target.value)} data-testid="param-moq" /></Field>
        <Field label={t('p.pack')} name="packSize" error={error}><input id="param-pack-i" type="number" inputMode="decimal" min="0" step="0.001" value={f.packSize} onChange={(e) => set('packSize', e.target.value)} data-testid="param-pack" /></Field>
        <Field label={t('p.safety')} name="safetyStock" error={error}><input id="param-safety-i" type="number" inputMode="decimal" min="0" step="0.001" value={f.safetyStock} onChange={(e) => set('safetyStock', e.target.value)} data-testid="param-safety" /></Field>
        <Field label={t('p.effectiveFrom')} name="effectiveFrom" error={error}><input id="param-from-i" type="date" value={f.effectiveFrom} onChange={(e) => set('effectiveFrom', e.target.value)} data-testid="param-from" /></Field>
        <Field label={t('p.capacity')} name="capacityNote" error={error}><input id="param-capacity-i" value={f.capacityNote} maxLength={500} onChange={(e) => set('capacityNote', e.target.value)} data-testid="param-capacity" /></Field>
        <label className="pr-check"><input id="param-longlead-i" type="checkbox" checked={f.longLead} onChange={(e) => set('longLead', e.target.checked)} data-testid="param-longlead" /> {t('p.longLead')}</label>
      </div>
      <ItemSelector open={picking} onClose={() => setPicking(false)} multiple={false} onPick={(items) => items[0] && setF({ ...f, itemId: items[0].id, label: `${items[0].code} · ${items[0].name}` })} title={t('p.chooseItem')} />
      <div className="pr-actions pr-big"><button type="submit" id="param-save" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'save'} data-testid="param-save">{act.busy === 'save' ? t('cls.working') : t('p.saveDraft')}</button><button type="button" className="btn" onClick={onCancel} data-testid="param-form-cancel">{t('p.cancel')}</button></div>
    </form>
  );
}

function Param({ t, id, onGone }) {
  const qc = useQueryClient(); const q = useQuery({ queryKey: ['proc', 'param', id], queryFn: () => pc.param(id), retry: false }); const hq = useQuery({ queryKey: ['proc', 'param-history', id, q.data?.status], queryFn: () => pc.paramHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('proc'); const [editing, setEditing] = useState(false);
  usePageTitle(t('p.paramsTitle'));
  if (q.error?.status === 403) return <NoPermission what={t('p.paramsTitle')} permission="proc.item_param.view" />; if (q.isPending) return <Skeleton label={t('p.paramsTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can;
  const send = async (action, reason) => { const d = await pc.paramAct(x.id, action, { reason }); act.setNote(t(action === 'withdraw' ? 'p.withdrawn' : 'p.cancelled')); return d ?? true; };
  const submit = () => { if (act.ask(t('param.sendAsk', { i: x.itemCode }))) act.run('submit', () => pc.paramAct(x.id, 'submit'), t('p.sent')); };
  const remove = async () => { if (act.ask(t('p.deleteAsk')) && await act.run('delete', () => pc.paramDelete(x.id))) onGone(); };
  if (editing) return <ParamForm t={t} editing={x} onSaved={() => { setEditing(false); refresh(qc); }} onCancel={() => setEditing(false)} />;
  return (
    <div data-testid="param-object" data-status={x.status}>
      <PageHeader id="param-h" title={<>{x.itemCode} · {x.itemName} <StatusBadge status={PARAM_TONE[x.status]} label={t(`p.ps.${x.status}`)} /></>} />
      <Related t={t} links={[{ to: '/proc/item-params', text: t('p.back'), testid: 'param-back' }, { to: `/workflow/instance?id=${x.workflowInstanceId}`, text: t('p.approval'), testid: 'param-approval', show: Boolean(x.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="param-asof" />
      <dl className="kv" data-testid="param-figures"><div><dt>{t('p.leadDays')}</dt><dd>{x.leadTimeDays}</dd></div><div><dt>{t('p.moq')}</dt><dd>{fmtQty(x.moq)} {x.uom}</dd></div><div><dt>{t('p.pack')}</dt><dd>{fmtQty(x.packSize)}</dd></div><div><dt>{t('p.safety')}</dt><dd>{fmtQty(x.safetyStock)}</dd></div><div><dt>{t('p.longLead')}</dt><dd>{x.longLead ? t('p.yes') : t('p.no')}</dd></div><div><dt>{t('p.effectiveFrom')}</dt><dd>{fmtDate(x.effectiveFrom)}</dd></div>{x.vendor && <div><dt>{t('p.supplier')}</dt><dd>{x.vendor}</dd></div>}{x.capacityNote && <div><dt>{t('p.capacity')}</dt><dd>{x.capacityNote}</dd></div>}{x.approvedBy && <div><dt>{t('p.approvedBy')}</dt><dd>{x.approvedBy}</dd></div>}</dl>
      {x.status === 'APPROVED' && <p className="muted" data-testid="param-locked">{t('p.paramLocked')}</p>}
      <Said t={t} act={act} fieldOf={{ comment: ['param-decide-comment-i', t('p.comment')] }} fallback="param-h" testid="param-obj" />
      <div className="pr-actions pr-big no-print">
        {can.edit && <Act t={t} act={act} k="edit" label={t('p.edit')} onClick={() => setEditing(true)} testid="param-edit" />}
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('p.send')} onClick={submit} testid="param-submit" />}
        {can.withdraw && <Act t={t} act={act} k="withdraw" label={t('p.withdraw')} onClick={() => act.reason('withdraw')} testid="param-withdraw" />}
        {can.cancel && <Act t={t} act={act} k="cancel" label={t('p.cancel')} onClick={() => act.reason('cancel')} testid="param-cancel" />}
        {can.delete && <Act t={t} act={act} k="delete" label={t('p.delete')} onClick={remove} testid="param-delete" />}
      </div>
      <Why t={t} act={act} send={send} testid="param-reason-panel" titles={{ withdraw: t('p.withdraw'), cancel: t('p.cancel') }} />
      {x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="param-decide" />}
      <HistoryTable t={t} data={hq.data} testid="param-history" />
    </div>
  );
}

export default function ItemParamsPage() {
  const t = useT('proc'); usePageTitle(t('p.paramsTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? []; const qc = useQueryClient();
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="param-h" data-testid="proc-params"><Param key={id} t={t} id={id} onGone={() => navigateTo('/proc/item-params')} /></section>;
  if (sp.get('new') === '1') return <section className="hr-cls bd-pages" aria-labelledby="param-form-h" data-testid="proc-params"><ParamForm t={t} editing={null} onSaved={(d) => { refresh(qc); navigateTo(`/proc/item-params?id=${d.id}`); }} onCancel={() => navigateTo('/proc/item-params')} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="params-h" data-testid="proc-params">
      <PageHeader id="params-h" title={t('p.paramsTitle')} subtitle={t('p.paramsIntro')} />
      <Related t={t} links={[{ to: '/proc/item-params?new=1', text: t('p.paramNew'), testid: 'params-new', show: perms.includes('proc.item_param.edit') }, { to: '/proc/mrp', text: t('p.mrpTitle'), testid: 'params-to-mrp' }, { to: '/proc/mrp-heatmap', text: t('p.heatmap'), testid: 'params-to-heatmap' }]} />
      <ListReport listCode="proc.item_params" endpoint="/proc/item-params" exportEndpoint="/ui/lists/proc.item_params/export" title={t('p.paramsTitle')} session={session.data} rowHref={(r) => `/proc/item-params?id=${r.id}`} onOpen={(r) => navigateTo(`/proc/item-params?id=${r.id}`)}
        cardFields={['item', 'leadDays', 'moq', 'safety', 'longLead']} statusKey="status" empty={{ title: t('p.paramsEmptyTitle'), text: t('p.paramsEmptyBody') }} address />
    </section>
  );
}
