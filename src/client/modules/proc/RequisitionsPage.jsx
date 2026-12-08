import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import ItemSelector from '../../platform/items/ItemSelector.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { CHECK_TONE, STATUS_TONE, addDays, fmtDate, fmtQty, fmtRs, pc, procFile } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import DocumentFlow from '../../platform/object/DocumentFlow.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { HistoryTable, Region, Summary, mineOf } from '../site/records-parts.jsx';
import { checkPr } from './proc-checks.js';
import { Act, Decide, Related, Said, Why } from './proc-parts.jsx';

// Purchase Requisitions (part 15.01, FR-03 to FR-06): the list; the requisition with its budget panel, stock panel, possible duplicates, lines with the request lines they came from, approvals and the orders to come; a form for a direct
// requisition (with an emergency path). Approval is by value; nobody approves what they raised; a blocked budget or free stock needs an approved exception of the control engine.
// P412: the list keeps its search, sort and page in the address; the requisition says when it was read; sending and deleting are asked first, withdrawing, amending, short-closing and cancelling ask
// the reason on the page; the form is checked first (a required-by date not before today, the reason of a direct or emergency requisition, each line's quantity, unit, service and rate) in a summary
// linked to the fields and keeps what was typed when the server refuses (a duplicate, a changed version); every action has a working label and is never sent twice. Budget, stock, duplicates and the
// approval stay the server's.

function Panels({ t, c }) {
  return (
    <div data-testid="pr-panels">
      <div className="mdm-panel" data-testid="pr-budget"><h2>{t('p.budgetPanel')}</h2>
        <p><StatusBadge status={CHECK_TONE[c.summary.budget]} label={t(`p.bs.${c.summary.budget}`)} /> {c.summary.exception?.required && <span data-testid="pr-exception-needed">{t('p.exceptionNeeded')} <Link to="/controls/exceptions" className="st-tab">{t('p.raiseException')}</Link></span>}</p>
        <ul>{c.lines.filter((l) => l.budget.result !== 'NOT_CHECKED').map((l) => <li key={l.lineId} data-testid="pr-budget-line">#{l.lineNo} {l.budget.wbs ?? ''} {l.budget.costCode ?? ''}: {t('p.available')} {fmtRs(Number(l.budget.available))}, {t('p.after')} {fmtRs(Number(l.budget.after))}{l.budget.message ? ` · ${l.budget.message}` : ''}{l.budget.beyondQty ? ` · ${t('p.beyondQty', { n: fmtQty(l.budget.beyondBy) })}` : ''}</li>)}</ul></div>
      <div className="mdm-panel" data-testid="pr-stock"><h2>{t('p.stockPanel')}</h2>
        <ul>{c.lines.filter((l) => l.stock.result !== 'NA').map((l) => <li key={l.lineId} data-testid="pr-stock-line">#{l.lineNo}: <StatusBadge status={CHECK_TONE[l.stock.result]} label={t(`p.ss.${l.stock.result}`)} /> {t('p.freeNeed', { f: fmtQty(l.stock.freeQty), n: fmtQty(l.stock.needQty) })}{l.stock.stores.length > 0 && <span className="muted small"> ({l.stock.stores.map((s) => `${s.storeName} ${fmtQty(s.freeQty)}`).join(', ')})</span>}</li>)}</ul>
        {c.summary.stock === 'COVERED' && <p className="field-error" role="status">{t('p.stockCovers')} <Link to="/controls/exceptions" className="st-tab">{t('p.raiseException')}</Link></p>}</div>
      {c.summary.duplicates > 0 && <div className="mdm-panel" data-testid="pr-dups"><h2>{t('p.dupPanel')}</h2><ul>{c.lines.flatMap((l) => l.duplicates.map((d) => <li key={`${l.lineId}-${d.prId}`}>#{l.lineNo}: <Link to={`/proc/requisitions?id=${d.prId}`} className="st-tab">{d.docNo}</Link> ({t(`p.s.${d.status}`)}) {t('p.balance', { n: fmtQty(d.balance) })}</li>))}</ul></div>}
    </div>
  );
}

function Pr({ t, id }) {
  const q = useQuery({ queryKey: ['proc', 'pr', id], queryFn: () => pc.pr(id), retry: false });
  const cq = useQuery({ queryKey: ['proc', 'pr-checks', id, q.data?.rowVersion, q.data?.status], queryFn: () => pc.prChecks(id), enabled: q.isSuccess, retry: false });
  const hq = useQuery({ queryKey: ['proc', 'pr-history', id, q.data?.status], queryFn: () => pc.prHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('proc');
  usePageTitle(t('p.prTitle'));
  if (q.error?.status === 403) return <NoPermission what={t('p.prTitle')} permission="proc.requisition.view" />;
  if (q.isPending) return <Skeleton label={t('p.prTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can;
  const done = { withdraw: 'p.withdrawn', close: 'p.closed', cancel: 'p.cancelled' };
  const send = async (action, reason) => { const d = await pc.prAct(r.id, action, { reason }); if (action === 'amend' && d?.id) navigateTo(`/proc/requisitions?id=${d.id}`); else act.setNote(t(done[action])); return d ?? true; };
  const submit = () => { if (act.ask(t('pr.sendAsk', { no: r.docNo }))) act.run('submit', () => pc.prAct(r.id, 'submit'), t('p.sent')); };
  const remove = async () => { if (act.ask(t('p.deleteAsk')) && await act.run('delete', () => pc.prDelete(r.id))) navigateTo('/proc/requisitions'); };
  return (
    <div data-testid="pr-object" data-status={r.status}>
      <PageHeader id="pr-h" title={<>{r.docNo} <StatusBadge status={STATUS_TONE[r.status]} label={t(`p.s.${r.status}`)} />{r.isEmergency && <> <StatusBadge status="AT_RISK" label={t('p.emergency')} /></>}</>} />
      <Related t={t} links={[{ to: '/proc/requisitions', text: t('p.back'), testid: 'pr-back' }, { to: `/proc/requisitions?new=1&edit=${r.id}`, text: t('p.edit'), testid: 'pr-edit', show: Boolean(can.edit && r.source !== 'MR') }, { to: `/workflow/instance?id=${r.workflowInstanceId}`, text: t('p.approval'), testid: 'pr-approval', show: Boolean(r.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="pr-asof" />
      <DocumentFlow type="PR" id={r.id} />
      {r.isEmergency && r.regulariseBy && !r.regularisedAt && <p className="mdm-banner" role="status" data-testid="pr-emergency">{t('p.emergencyBy', { d: String(r.regulariseBy).slice(0, 16).replace('T', ' ') })} {r.emergencyReason}</p>}
      <dl className="kv" data-testid="pr-figures"><div><dt>{t('p.project')}</dt><dd>{r.projectCode}{r.siteCode ? ` · ${r.siteCode}` : ''}</dd></div><div><dt>{t('p.source')}</dt><dd>{t(`p.src.${r.source}`)}{r.directReason ? `: ${r.directReason}` : ''}</dd></div><div><dt>{t('p.requiredBy')}</dt><dd>{fmtDate(r.requiredBy)}</dd></div><div><dt>{t('p.priority')}</dt><dd>{t(`p.pri.${r.priority}`)}</dd></div><div><dt>{t('p.total')}</dt><dd data-testid="pr-total">{r.canSeeCost ? fmtRs(r.totalAmount) : t('p.masked')}</dd></div><div><dt>{t('p.requestedBy')}</dt><dd>{r.requestedBy}</dd></div>{r.approvedBy && <div><dt>{t('p.approvedBy')}</dt><dd>{r.approvedBy}</dd></div>}</dl>
      <Said t={t} act={act} fieldOf={{ comment: ['pr-decide-comment-i', t('p.comment')] }} fallback="pr-h" testid="pr" />
      {act.error?.code === 'EXCEPTION_REQUIRED' && <p className="no-print"><Link to="/controls/exceptions" className="st-tab" data-testid="pr-raise-exception">{t('p.raiseException')}</Link></p>}
      <Region label={t('p.lines')} testid="pr-lines-region"><table className="data-table" data-testid="pr-lines"><caption>{t('p.lines')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('p.item')}</th><th scope="col" className="num">{t('p.qty')}</th>{r.canSeeCost && <th scope="col" className="num">{t('p.estRate')}</th>}{r.canSeeCost && <th scope="col" className="num">{t('p.estAmount')}</th>}<th scope="col">{t('p.requiredBy')}</th><th scope="col">{t('p.deliverTo')}</th><th scope="col">{t('p.fromRequests')}</th><th scope="col" className="num">{t('p.balanceToOrder')}</th></tr></thead>
        <tbody>{r.lines.map((l) => <tr key={l.id} data-testid="pr-line"><td>{l.lineNo}</td><th scope="row">{l.itemCode ? `${l.itemCode} · ` : ''}{l.itemName}{l.spec ? <div className="muted small">{l.spec}</div> : null}</th><td className="num">{fmtQty(l.qty)} {l.uom}</td>{r.canSeeCost && <td className="num">{fmtRs(l.estRate)}<div className="muted small">{t(`p.rs.${l.rateSource}`)}</div></td>}{r.canSeeCost && <td className="num">{fmtRs(l.estAmount)}</td>}<td>{fmtDate(l.requiredBy)}</td><td>{l.deliverySite ?? '—'}</td>
          <td data-testid="pr-sources">{l.sources.map((x) => <div key={`${x.mrId}-${x.qty}`}><Link to={`/proc/material-requests?id=${x.mrId}`}>{x.mrNo}</Link> ({fmtQty(x.qty)})</div>)}</td><td className="num">{fmtQty(l.balanceQty)}{l.orderedQty > 0 ? <div className="muted small">{t('p.ordered', { n: fmtQty(l.orderedQty) })}</div> : null}</td></tr>)}</tbody></table></Region>
      {cq.data && ['DRAFT', 'RETURNED', 'SUBMITTED', 'EMERGENCY', 'APPROVED'].includes(r.status) && <Panels t={t} c={cq.data} />}
      <div className="pr-actions pr-big no-print">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('p.send')} onClick={submit} testid="pr-submit" />}
        {can.withdraw && <Act t={t} act={act} k="withdraw" label={t('p.withdraw')} onClick={() => act.reason('withdraw')} testid="pr-withdraw" />}
        {can.amend && <Act t={t} act={act} k="amend" label={t('p.amend')} onClick={() => act.reason('amend')} testid="pr-amend" />}
        {can.close && <Act t={t} act={act} k="close" label={t('p.shortClose')} onClick={() => act.reason('close')} testid="pr-close" />}
        {can.cancel && <Act t={t} act={act} k="cancel" label={t('p.cancel')} onClick={() => act.reason('cancel')} testid="pr-cancel" />}
        {can.delete && <Act t={t} act={act} k="delete" label={t('p.delete')} onClick={remove} testid="pr-delete" />}
        {can.print && <Act t={t} act={act} k="print" label={t('p.print')} onClick={() => act.run('print', () => procFile(`/requisitions/${r.id}/print`, { name: `${r.docNo.replaceAll('/', '-')}.pdf`, t }), t('cls.fileReady'))} testid="pr-print" />}
      </div>
      <Why t={t} act={act} send={send} testid="pr-reason-panel" titles={{ withdraw: t('p.withdraw'), amend: t('p.amend'), close: t('p.shortClose'), cancel: t('p.cancel') }} />
      {r.taskId && <Decide t={t} act={act} taskId={r.taskId} testid="pr-decide" />}
      <HistoryTable t={t} data={hq.data} testid="pr-history" />
    </div>
  );
}

/** A requisition raised directly, or an edit of one: items from the selector or a service described in words, with the rate asked of the server and the total it works out. */
function PrForm({ t, editId }) {
  const pq = useQuery({ queryKey: ['proc', 'projects'], queryFn: pc.projects, retry: false });
  const eq = useQuery({ queryKey: ['proc', 'pr', editId], queryFn: () => pc.pr(editId), enabled: Boolean(editId), retry: false });
  const [f, setF] = useState(null); const [lines, setLines] = useState(null); const [picking, setPicking] = useState(false);
  const act = useAct('proc'); const { error } = act;
  const projects = (pq.data ?? []).filter((p) => p.canRaisePr); const e = eq.data;
  const form = f ?? { projectId: e ? String(e.projectId) : '', siteId: e?.siteId ? String(e.siteId) : '', requiredBy: e?.requiredBy ?? addDays(7), priority: e?.priority ?? 'NORMAL', purpose: e?.purpose ?? '', directReason: e?.directReason ?? '', isEmergency: e?.isEmergency ?? false, emergencyReason: e?.emergencyReason ?? '' };
  const projectId = form.projectId || (projects[0] ? String(projects[0].id) : '');
  const rows = lines ?? (e ? e.lines.map((l) => ({ itemId: l.itemId, label: l.itemCode ? `${l.itemCode} · ${l.itemName}` : l.itemName, serviceDesc: l.serviceDesc ?? '', uoms: [l.uom], uom: l.uom, qty: String(l.qty), estRate: l.estRate == null ? '' : String(l.estRate), wbsId: l.wbsId ? String(l.wbsId) : '', costCodeId: l.costCodeId ? String(l.costCodeId) : '' })) : []);
  const oq = useQuery({ queryKey: ['proc', 'pr-options', projectId], queryFn: () => pc.prOptions(projectId), enabled: Boolean(projectId), retry: false }); const o = oq.data;
  usePageTitle(editId ? t('p.prEdit') : t('p.prNew'));
  if (pq.error?.status === 403) return <NoPermission what={t('p.prNew')} permission="proc.requisition.create" />;
  if (pq.isPending || (editId && eq.isPending)) return <Skeleton label={t('p.prNew')} rows={4} />;
  if (pq.isError) return <ErrorState error={pq.error} onRetry={pq.refetch} />;
  const set = (k, v) => setF({ ...form, [k]: v }); const setRow = (i, k, v) => setLines(rows.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const pick = (items) => setLines([...rows, ...items.map((it) => ({ itemId: it.id, label: `${it.code} · ${it.name}`, serviceDesc: '', uoms: it.uoms ?? [it.uom], uom: it.uom, qty: '', estRate: '', wbsId: '', costCodeId: '' }))]);
  const body = () => ({ siteId: form.siteId ? Number(form.siteId) : null, requiredBy: form.requiredBy, priority: form.priority, purpose: form.purpose.trim() || null, directReason: form.directReason.trim() || null, isEmergency: form.isEmergency, emergencyReason: form.isEmergency ? form.emergencyReason.trim() || null : null,
    lines: rows.map((l) => ({ itemId: l.itemId ?? null, serviceDesc: l.itemId ? null : l.serviceDesc.trim() || null, qty: Number(l.qty), uom: l.uom, estRate: l.estRate === '' ? undefined : Number(l.estRate), wbsId: l.wbsId ? Number(l.wbsId) : null, costCodeId: l.costCodeId ? Number(l.costCodeId) : null })) });
  const save = async (send) => {
    const found = checkPr({ ...form, projectId }, rows, { today: o?.today ?? null, direct: !e || e.source === 'DIRECT' });
    if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (send && !act.ask(t('pr.sendNewAsk', { n: rows.length }))) return;
    const d = await act.run(send ? 'send' : 'save', async () => { const x = editId ? await pc.prUpdate(editId, { ...body(), rowVersion: e.rowVersion }) : await pc.prCreate({ projectId: Number(projectId), ...body() }); if (send) await pc.prAct(x.id, 'submit'); return x; }, null);
    if (d?.id) navigateTo(`/proc/requisitions?id=${d.id}`);
  };
  const fieldOf = { projectId: ['prn-project-i', t('p.project')], siteId: ['prn-site-i', t('p.deliverTo')], requiredBy: ['prn-required-i', t('p.requiredBy')], priority: ['prn-priority-i', t('p.priority')], directReason: ['prn-reason-i', t('p.directReason')], purpose: ['prn-purpose-i', t('p.purpose')], isEmergency: ['prn-emergency-i', t('p.emergency')], emergencyReason: ['prn-emergency-reason-i', t('p.emergencyReason')], lines: ['prn-add', t('p.lines')], total: ['prn-save', t('p.total')] };
  rows.forEach((l, i) => { const n = l.itemId ? l.label : t('p.service'); for (const [k, id, lab] of [['serviceDesc', 'service', 'p.serviceDesc'], ['qty', 'qty', 'p.qty'], ['uom', 'uom', 'p.uom'], ['estRate', 'rate', 'p.estRate'], ['wbsId', 'wbs', 'p.wbs'], ['costCodeId', 'code', 'p.costCode'], ['itemId', 'qty', 'p.item']]) fieldOf[`lines.${i}.${k}`] = [`prn-${id}-${i}`, `${t(lab)} · ${n}`]; });
  return (
    <section className="hr-cls bd-pages" aria-labelledby="prn-h" data-testid="proc-pr-form">
      <PageHeader id="prn-h" title={editId ? t('p.prEdit') : t('p.prNew')} subtitle={t('p.prNewHelp')} />
      <Related t={t} links={[{ to: editId ? `/proc/requisitions?id=${editId}` : '/proc/requisitions', text: t('p.back'), testid: 'prn-back' }]} />
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate aria-labelledby="prn-h">
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="prn-save" testid="prn-error" />
        <div className="form-grid">
          <Field label={t('p.project')} name="projectId" error={error}><select id="prn-project-i" value={projectId} disabled={Boolean(editId)} onChange={(ev) => setF({ ...form, projectId: ev.target.value, siteId: '' })} data-testid="prn-project">{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}{editId && e && !projects.length && <option value={e.projectId}>{e.projectCode}</option>}</select></Field>
          <Field label={t('p.deliverTo')} name="siteId" error={error}><select id="prn-site-i" value={form.siteId} onChange={(ev) => set('siteId', ev.target.value)} data-testid="prn-site"><option value="">{t('p.none')}</option>{(o?.sites ?? []).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></Field>
          <Field label={t('p.requiredBy')} name="requiredBy" error={error}><input id="prn-required-i" type="date" value={form.requiredBy} min={o?.today} onChange={(ev) => set('requiredBy', ev.target.value)} data-testid="prn-required" /></Field>
          <Field label={t('p.priority')} name="priority" error={error}><select id="prn-priority-i" value={form.priority} onChange={(ev) => set('priority', ev.target.value)} data-testid="prn-priority">{['LOW', 'NORMAL', 'HIGH', 'URGENT'].map((x) => <option key={x} value={x}>{t(`p.pri.${x}`)}</option>)}</select></Field>
          <Field label={t('p.directReason')} name="directReason" error={error} hint={t('pr.reasonHint')}><input id="prn-reason-i" value={form.directReason} maxLength={500} onChange={(ev) => set('directReason', ev.target.value)} data-testid="prn-reason" /></Field>
          <Field label={t('p.purpose')} name="purpose" error={error}><input id="prn-purpose-i" value={form.purpose} maxLength={500} onChange={(ev) => set('purpose', ev.target.value)} data-testid="prn-purpose" /></Field>
        </div>
        {o?.canEmergency && <div className="form-grid"><label className="pr-check"><input id="prn-emergency-i" type="checkbox" checked={form.isEmergency} onChange={(ev) => set('isEmergency', ev.target.checked)} data-testid="prn-emergency" /> {t('p.emergency')}</label>{form.isEmergency && <Field label={t('p.emergencyReason')} name="emergencyReason" error={error} hint={t('pr.reasonHint')}><input id="prn-emergency-reason-i" value={form.emergencyReason} maxLength={500} onChange={(ev) => set('emergencyReason', ev.target.value)} data-testid="prn-emergency-reason" /></Field>}</div>}
        <h2>{t('p.lines')}</h2>
        {rows.length === 0 && <p className="muted" data-testid="prn-no-lines">{t('p.noLines')}</p>}
        {rows.map((l, i) => (
          <fieldset key={i} className="mdm-panel pr-line" data-testid="prn-line"><legend>{l.itemId ? l.label : t('p.service')}</legend>
            <div className="form-grid">
              {!l.itemId && <Field label={t('p.serviceDesc')} name={`lines.${i}.serviceDesc`} error={error}><input id={`prn-service-${i}`} value={l.serviceDesc} maxLength={300} onChange={(ev) => setRow(i, 'serviceDesc', ev.target.value)} data-testid="prn-service" /></Field>}
              <Field label={t('p.qty')} name={`lines.${i}.qty`} error={error}><input id={`prn-qty-${i}`} type="number" inputMode="decimal" min="0" step="0.001" value={l.qty} onChange={(ev) => setRow(i, 'qty', ev.target.value)} data-testid="prn-qty" /></Field>
              <Field label={t('p.uom')} name={`lines.${i}.uom`} error={error}>{l.itemId ? <select id={`prn-uom-${i}`} value={l.uom} onChange={(ev) => setRow(i, 'uom', ev.target.value)} data-testid="prn-uom">{l.uoms.map((u) => <option key={u} value={u}>{u}</option>)}</select> : <input id={`prn-uom-${i}`} value={l.uom} maxLength={20} onChange={(ev) => setRow(i, 'uom', ev.target.value)} data-testid="prn-uom" />}</Field>
              {o?.canCost && <Field label={t('p.estRate')} name={`lines.${i}.estRate`} error={error}><input id={`prn-rate-${i}`} type="number" inputMode="decimal" min="0" step="0.01" value={l.estRate} placeholder={t('p.rateDefault')} onChange={(ev) => setRow(i, 'estRate', ev.target.value)} data-testid="prn-rate" /></Field>}
              <Field label={t('p.wbs')} name={`lines.${i}.wbsId`} error={error}><select id={`prn-wbs-${i}`} value={l.wbsId} onChange={(ev) => setRow(i, 'wbsId', ev.target.value)}><option value="">{t('p.none')}</option>{(o?.wbs ?? []).map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}</select></Field>
              <Field label={t('p.costCode')} name={`lines.${i}.costCodeId`} error={error}><select id={`prn-code-${i}`} value={l.costCodeId} onChange={(ev) => setRow(i, 'costCodeId', ev.target.value)}><option value="">{t('p.none')}</option>{(o?.costCodes ?? []).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>
            </div>
            <button type="button" className="btn" onClick={() => setLines(rows.filter((_, j) => j !== i))} data-testid="prn-remove">{t('pr.removeOf', { c: l.itemId ? l.label : t('p.service') })}</button>
          </fieldset>
        ))}
        <div className="pr-actions pr-big"><button type="button" className="btn" onClick={() => setPicking(true)} data-testid="prn-add" id="prn-add">{t('p.addItems')}</button><button type="button" className="btn" onClick={() => setLines([...rows, { itemId: null, label: '', serviceDesc: '', uoms: [], uom: 'LS', qty: '1', estRate: '', wbsId: '', costCodeId: '' }])} data-testid="prn-add-service">{t('p.addService')}</button></div>
        <ItemSelector open={picking} onClose={() => setPicking(false)} onPick={pick} title={t('p.addItems')} />
        <div className="pr-actions pr-big">
          <button type="submit" id="prn-save" className="btn" disabled={Boolean(act.busy)} aria-busy={act.busy === 'save'} data-testid="prn-save">{act.busy === 'save' ? t('cls.working') : t('p.saveDraft')}</button>
          <button type="button" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'send'} onClick={() => save(true)} data-testid="prn-send">{act.busy === 'send' ? t('cls.working') : t('p.send')}</button>
        </div>
      </form>
    </section>
  );
}

export default function RequisitionsPage() {
  const t = useT('proc'); usePageTitle(t('p.prTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (sp.get('new') === '1') return <PrForm key={sp.get('edit') ?? 'new'} t={t} editId={Number(sp.get('edit')) || null} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="pr-h" data-testid="proc-prs"><Pr key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="prs-h" data-testid="proc-prs">
      <PageHeader id="prs-h" title={t('p.prTitle')} subtitle={t('p.prIntro')} />
      <Related t={t} links={[{ to: '/proc/requisitions?new=1', text: t('p.prNew'), testid: 'prs-new', show: perms.includes('proc.requisition.create') }, { to: '/proc/consolidate', text: t('p.consolidate'), testid: 'prs-consolidate', show: perms.includes('proc.requisition.create') }, { to: '/proc/material-requests', text: t('p.mrTitle'), testid: 'prs-mrs' }]} />
      <ListReport listCode="proc.requisitions" endpoint="/proc/requisitions" exportEndpoint="/ui/lists/proc.requisitions/export" title={t('p.prTitle')} session={session.data} rowHref={(r) => `/proc/requisitions?id=${r.id}`} onOpen={(r) => navigateTo(`/proc/requisitions?id=${r.id}`)}
        cardFields={['docNo', 'project', 'requiredBy', 'amount', 'budget']} statusKey="status" empty={{ title: t('p.prEmptyTitle'), text: t('p.prEmptyBody') }} address />
    </section>
  );
}
