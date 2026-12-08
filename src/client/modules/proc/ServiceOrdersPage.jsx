import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { RC_TONE, addDays, fmtDate, fmtQty, fmtRs, pc, procFile } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { HistoryTable, Region, Summary, mineOf } from '../site/records-parts.jsx';
import { checkSo } from './proc-checks.js';
import { Act, Decide, Related, Said, Why } from './proc-parts.jsx';

// Service orders (part 15.06, FR-05): the list; the order with its scope, deliverables, lines priced as a lump sum, per unit or per month, what is certified so far and its service entry sheets; a form to make one. Approval is by value as for a purchase order;
// the commitment is posted on approval and released when the order is closed. Certification is by service entry sheets.
// P427: the list keeps its search, sort and page in the address; the order says when it was read; sending and deleting are asked first, withdrawing, amending, closing and cancelling ask the reason on
// the page; the form checks what the server refuses (the project, vendor, a title of 3 to 200, a scope of 10 to 3000, the end not before the start, every line described with a quantity and a rate)
// with each problem linked to its field and the save always pressable; lines and entry sheets have row headers and the lines a total that matches the order; the print says why it failed; history is
// India time. The value, what is certified and what may be done stay the server's.

function So({ t, id }) {
  const q = useQuery({ queryKey: ['proc', 'so', id], queryFn: () => pc.so(id), retry: false });
  const hq = useQuery({ queryKey: ['proc', 'so-history', id, q.data?.status], queryFn: () => pc.soHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('proc');
  usePageTitle(t('s.title'));
  if (q.error?.status === 403) return <NoPermission what={t('s.title')} permission="proc.service_order.view" />;
  if (q.isPending) return <Skeleton label={t('s.title')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can; const m = (n) => (r.canSeeRates ? fmtRs(n) : '—');
  const done = { withdraw: 's.withdrawn', close: 's.closed', cancel: 's.cancelled', amend: 'c.saved' };
  const send = async (action, reason) => { const d = await pc.soAct(r.id, action, { reason }); act.setNote(t(done[action])); if (d && action === 'amend') navigateTo(`/proc/service-orders?id=${d.id}`); return d ?? true; };
  const submit = () => { if (act.ask(t('cls.sendAsk', { no: r.docNo }))) act.run('submit', () => pc.soAct(r.id, 'submit'), t('s.submitted')); };
  const remove = async () => { if (act.ask(t('s.deleteAsk')) && await act.run('delete', () => pc.soDelete(r.id))) navigateTo('/proc/service-orders'); };
  const linesTotal = r.lines.reduce((a, l) => a + Number(l.amount ?? 0), 0);
  return (
    <div data-testid="so-object" data-status={r.status}>
      <PageHeader id="so-h" title={<>{r.docNo} <StatusBadge status={RC_TONE[r.status]} label={t(`s.s.${r.status}`)} /></>} meta={r.title} />
      <Related t={t} links={[{ to: '/proc/service-orders', text: t('s.back'), testid: 'so-back' }, { to: `/proc/service-orders?new=1&edit=${r.id}`, text: t('s.edit'), testid: 'so-edit', show: Boolean(can.edit) }, { to: `/proc/service-entries?new=1&so=${r.id}`, text: t('s.newEntry'), testid: 'so-new-entry', show: Boolean(can.enter) }, { to: `/workflow/instance?id=${r.workflowInstanceId}`, text: t('s.approval'), testid: 'so-approval', show: Boolean(r.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="so-asof" />
      <dl className="kv" data-testid="so-figures"><div><dt>{t('s.project')}</dt><dd>{r.projectCode}</dd></div><div><dt>{t('s.vendor')}</dt><dd>{r.vendor}</dd></div><div><dt>{t('s.period')}</dt><dd>{fmtDate(r.startDate)} – {fmtDate(r.endDate)}</dd></div><div><dt>{t('s.value')}</dt><dd data-testid="so-value">{m(r.totalValue)}</dd></div><div><dt>{t('s.certified')}</dt><dd data-testid="so-certified">{m(r.certifiedValue)} · {r.certifiedPct}%</dd></div>{r.paymentTerms && <div><dt>{t('s.payment')}</dt><dd>{r.paymentTerms}</dd></div>}</dl>
      <p className="pr-text"><strong>{t('s.scope')}:</strong> {r.scope}</p>{r.deliverables && <p className="pr-text"><strong>{t('s.deliverables')}:</strong> {r.deliverables}</p>}
      <Said t={t} act={act} fieldOf={{ comment: ['so-decide-comment-i', t('p.comment')] }} fallback="so-h" testid="so" />
      <Region label={t('s.lines')} testid="so-lines-region"><table className="data-table" data-testid="so-lines"><caption>{t('s.lines')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('s.service')}</th><th scope="col">{t('s.pricing')}</th><th scope="col" className="num">{t('s.qty')}</th>{r.canSeeRates && <><th scope="col" className="num">{t('s.rate')}</th><th scope="col" className="num">{t('s.amount')}</th></>}<th scope="col" className="num">{t('s.certifiedQty')}</th><th scope="col" className="num">{t('s.balance')}</th></tr></thead>
        <tbody>{r.lines.map((l) => <tr key={l.id} data-testid="so-line"><td>{l.lineNo}</td><th scope="row">{l.description}</th><td>{l.pricingLabel}</td><td className="num">{fmtQty(l.qty)} {l.uom}</td>{r.canSeeRates && <><td className="num">{fmtRs(l.rate)}</td><td className="num">{fmtRs(l.amount)}</td></>}<td className="num">{fmtQty(l.certifiedQty)}</td><td className="num" data-testid="so-line-balance">{fmtQty(l.balanceQty)}</td></tr>)}</tbody>
        {r.canSeeRates && <tfoot><tr><th scope="row" colSpan={5}>{t('cls.total')}</th><td className="num" data-testid="so-lines-total">{fmtRs(linesTotal)}</td><td colSpan={2} /></tr></tfoot>}</table></Region>
      <div className="pr-actions pr-big pr-form no-print">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('s.submit')} onClick={submit} testid="so-submit" />}
        {can.withdraw && <Act t={t} act={act} k="withdraw" label={t('s.withdraw')} onClick={() => act.reason('withdraw')} testid="so-withdraw" />}
        {can.amend && <Act t={t} act={act} k="amend" label={t('s.amend')} onClick={() => act.reason('amend')} testid="so-amend" />}
        {can.close && <Act t={t} act={act} k="close" label={t('s.close')} onClick={() => act.reason('close')} testid="so-close" />}
        {can.cancel && <Act t={t} act={act} k="cancel" label={t('s.cancel')} onClick={() => act.reason('cancel')} testid="so-cancel" />}
        {can.delete && <Act t={t} act={act} k="delete" label={t('s.delete')} onClick={remove} testid="so-delete" />}
        {can.print && <Act t={t} act={act} k="print" label={t('s.print')} onClick={() => act.run('print', () => procFile(`/service-orders/${r.id}/print`, { name: `${r.docNo.replaceAll('/', '-')}.pdf`, t }), t('cls.fileReady'))} testid="so-print" />}
      </div>
      <Why t={t} act={act} send={send} testid="so-reason-panel" titles={{ withdraw: t('s.withdraw'), amend: t('s.amend'), close: t('s.close'), cancel: t('s.cancel') }} />
      {r.taskId && <Decide t={t} act={act} taskId={r.taskId} testid="so-decide" />}
      {r.entries.length > 0 && <Region label={t('s.entries')} testid="so-entries-region"><table className="data-table" data-testid="so-entries"><caption>{t('s.entries')}</caption><thead><tr><th scope="col">{t('s.sheet')}</th><th scope="col">{t('s.period')}</th>{r.canSeeRates && <th scope="col" className="num">{t('s.amount')}</th>}<th scope="col">{t('s.status')}</th></tr></thead><tbody>{r.entries.map((e) => <tr key={e.id} data-testid="so-entry"><th scope="row"><Link to={`/proc/service-entries?id=${e.id}`}>{e.docNo}</Link></th><td>{fmtDate(e.periodFrom)} – {fmtDate(e.periodTo)}</td>{r.canSeeRates && <td className="num">{fmtRs(e.amount)}</td>}<td>{t(`s.es.${e.status}`)}</td></tr>)}</tbody></table></Region>}
      <HistoryTable t={t} data={hq.data} testid="so-history" />
    </div>
  );
}

function SoForm({ t, editId }) {
  const pq = useQuery({ queryKey: ['proc', 'projects'], queryFn: pc.projects, retry: false }); const eq = useQuery({ queryKey: ['proc', 'so', editId], queryFn: () => pc.so(editId), enabled: Boolean(editId), retry: false });
  const [f, setF] = useState(null); const [rows, setRows] = useState(null); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  const e = eq.data; const projectId = f?.projectId || (e ? String(e.projectId) : pq.data?.[0] ? String(pq.data[0].id) : '');
  const oq = useQuery({ queryKey: ['proc', 'so-options', projectId], queryFn: () => pc.soOptions(projectId), enabled: Boolean(projectId), retry: false }); const o = oq.data;
  const form = f ?? { vendorId: e ? String(e.vendorId) : '', title: e?.title ?? '', scope: e?.scope ?? '', deliverables: e?.deliverables ?? '', startDate: e?.startDate ?? addDays(0), endDate: e?.endDate ?? addDays(180), paymentTerms: e?.paymentTerms ?? '', siteId: e?.siteId ? String(e.siteId) : '' };
  const lines = rows ?? (e ? e.lines.map((l) => ({ description: l.description, pricingKind: l.pricingKind, uom: l.uom, qty: String(l.qty), rate: l.rate == null ? '' : String(l.rate) })) : [{ description: '', pricingKind: 'PER_UNIT', uom: 'unit', qty: '1', rate: '' }]);
  usePageTitle(editId ? t('s.edit') : t('s.new'));
  if (pq.error?.status === 403 || oq.error?.status === 403 || eq.error?.status === 403) return <NoPermission what={t('s.new')} permission="proc.service_order.create" />;
  if (pq.isPending || (editId && eq.isPending)) return <Skeleton label={t('s.new')} rows={4} />;
  if (pq.isError) return <ErrorState error={pq.error} onRetry={pq.refetch} />;
  if (eq.isError) return <ErrorState error={eq.error} onRetry={eq.refetch} />;
  const set = (k, v) => setF({ ...form, [k]: v }); const setRow = (i, k, v) => setRows(lines.map((l, j) => (j === i ? { ...l, [k]: v, ...(k === 'pricingKind' ? { uom: v === 'PER_MONTH' ? 'month' : v === 'LUMP_SUM' ? 'LS' : 'unit', qty: v === 'LUMP_SUM' ? '1' : l.qty } : {}) } : l)));
  const body = () => ({ siteId: form.siteId ? Number(form.siteId) : null, title: form.title.trim(), scope: form.scope.trim(), deliverables: form.deliverables.trim() || null, startDate: form.startDate, endDate: form.endDate, paymentTerms: form.paymentTerms.trim() || null, lines: lines.map((l) => ({ description: l.description.trim(), pricingKind: l.pricingKind, uom: l.uom || undefined, qty: Number(l.qty), rate: Number(l.rate) })) });
  const save = async () => {
    if (busy) return;
    const found = checkSo({ ...form, projectId }, lines, { editing: Boolean(editId) }); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    setError(null); setBusy(true);
    try { const d = editId ? await pc.soUpdate(editId, { ...body(), rowVersion: e.rowVersion }) : await pc.soCreate({ projectId: Number(projectId), vendorId: Number(form.vendorId), ...body() }); navigateTo(`/proc/service-orders?id=${d.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(false); }
  };
  const fieldOf = { projectId: ['son-project-i', t('s.project')], vendorId: ['son-vendor-i', t('s.vendor')], title: ['son-title-i', t('s.titleField')], siteId: ['son-site-i', t('s.site')], startDate: ['son-start-i', t('s.startDate')], endDate: ['son-end-i', t('s.endDate')], paymentTerms: ['son-payment-i', t('s.payment')], deliverables: ['son-deliverables-i', t('s.deliverables')], scope: ['son-scope-i', t('s.scope')], lines: ['son-add', t('s.lines')],
    ...Object.fromEntries(lines.flatMap((l, i) => [['description', 'desc', t('s.service')], ['pricingKind', 'kind', t('s.pricing')], ['uom', 'uom', t('s.uom')], ['qty', 'qty', t('s.qty')], ['rate', 'rate', t('s.rate')]].map(([k, id, label]) => [`lines.${i}.${k}`, [`son-${id}-${i}`, `${t('s.line')} ${i + 1} · ${label}`]]))) };
  const total = lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.rate) || 0), 0);
  return (
    <section className="hr-cls bd-pages" aria-labelledby="son-h" data-testid="proc-so-form"><PageHeader id="son-h" title={editId ? t('s.edit') : t('s.new')} subtitle={t('s.newHelp')} />
      <Related t={t} links={[{ to: '/proc/service-orders', text: t('s.back'), testid: 'son-back' }, { to: `/proc/service-orders?id=${editId}`, text: e?.docNo ?? '', testid: 'son-to-so', show: Boolean(editId) }]} />
      {editId && <AsOf query={eq} t={t} testid="son-asof" />}
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(); }} noValidate aria-labelledby="son-h">
        <div className="form-grid">
          <Field label={t('s.project')} name="projectId" error={error}><select id="son-project-i" value={projectId} disabled={Boolean(editId)} onChange={(ev) => setF({ ...form, projectId: ev.target.value })} data-testid="son-project">{(pq.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
          <Field label={t('s.vendor')} name="vendorId" error={error}><select id="son-vendor-i" value={form.vendorId} disabled={Boolean(editId)} onChange={(ev) => set('vendorId', ev.target.value)} data-testid="son-vendor"><option value="">{t('s.choose')}</option>{(o?.vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
          <Field label={t('s.titleField')} name="title" error={error}><input id="son-title-i" value={form.title} maxLength={200} onChange={(ev) => set('title', ev.target.value)} data-testid="son-title" /></Field>
          <Field label={t('s.site')} name="siteId" error={error}><select id="son-site-i" value={form.siteId} onChange={(ev) => set('siteId', ev.target.value)}><option value="">{t('s.none')}</option>{(o?.sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}</select></Field>
          <Field label={t('s.startDate')} name="startDate" error={error}><input id="son-start-i" type="date" value={form.startDate} onChange={(ev) => set('startDate', ev.target.value)} data-testid="son-start" /></Field>
          <Field label={t('s.endDate')} name="endDate" error={error}><input id="son-end-i" type="date" value={form.endDate} onChange={(ev) => set('endDate', ev.target.value)} data-testid="son-end" /></Field>
          <Field label={t('s.payment')} name="paymentTerms" error={error}><input id="son-payment-i" value={form.paymentTerms} maxLength={500} onChange={(ev) => set('paymentTerms', ev.target.value)} /></Field>
          <Field label={t('s.deliverables')} name="deliverables" error={error}><input id="son-deliverables-i" value={form.deliverables} maxLength={2000} onChange={(ev) => set('deliverables', ev.target.value)} /></Field></div>
        <Field label={t('s.scope')} name="scope" error={error}><textarea id="son-scope-i" className="pr-wide-input" rows={3} value={form.scope} maxLength={3000} onChange={(ev) => set('scope', ev.target.value)} data-testid="son-scope" /></Field>
        <h2>{t('s.lines')}</h2>
        {lines.map((l, i) => <fieldset key={i} className="mdm-panel pr-line" data-testid="son-line"><legend>{t('s.line')} {i + 1}</legend><div className="form-grid">
          <Field label={t('s.service')} name={`lines.${i}.description`} error={error}><input id={`son-desc-${i}`} value={l.description} maxLength={300} onChange={(ev) => setRow(i, 'description', ev.target.value)} data-testid="son-desc" /></Field>
          <Field label={t('s.pricing')} name={`lines.${i}.pricingKind`} error={error}><select id={`son-kind-${i}`} value={l.pricingKind} onChange={(ev) => setRow(i, 'pricingKind', ev.target.value)} data-testid="son-kind">{Object.entries(o?.kinds ?? { PER_UNIT: 'Per unit', PER_MONTH: 'Per month', LUMP_SUM: 'Lump sum' }).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label={t('s.uom')} name={`lines.${i}.uom`} error={error}><input id={`son-uom-${i}`} value={l.uom} maxLength={20} onChange={(ev) => setRow(i, 'uom', ev.target.value)} /></Field>
          <Field label={t('s.qty')} name={`lines.${i}.qty`} error={error}><input id={`son-qty-${i}`} type="number" inputMode="decimal" min="0" step="0.001" value={l.qty} disabled={l.pricingKind === 'LUMP_SUM'} onChange={(ev) => setRow(i, 'qty', ev.target.value)} data-testid="son-qty" /></Field>
          <Field label={t('s.rate')} name={`lines.${i}.rate`} error={error}><input id={`son-rate-${i}`} type="number" inputMode="decimal" min="0" step="0.01" value={l.rate} onChange={(ev) => setRow(i, 'rate', ev.target.value)} data-testid="son-rate" /></Field></div>
          {lines.length > 1 && <button type="button" className="btn" onClick={() => setRows(lines.filter((_, j) => j !== i))} aria-label={`${t('s.removeLine')}: ${t('s.line')} ${i + 1}`}>{t('s.removeLine')}</button>}</fieldset>)}
        <p data-testid="son-total"><strong>{t('cls.total')}:</strong> {fmtRs(total)}</p>
        <div className="pr-actions pr-big"><button id="son-add" type="button" className="btn" onClick={() => setRows([...lines, { description: '', pricingKind: 'PER_UNIT', uom: 'unit', qty: '1', rate: '' }])} data-testid="son-add">{t('s.addLine')}</button></div>
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="son-h" testid="son-error" />
        <div className="pr-actions pr-big"><button id="son-save" type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="son-save">{busy ? t('cls.working') : t('s.saveDraft')}</button></div></form></section>
  );
}

export default function ServiceOrdersPage() {
  const t = useT('proc'); usePageTitle(t('s.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (sp.get('new') === '1') return <SoForm key={sp.get('edit') ?? 'new'} t={t} editId={Number(sp.get('edit')) || null} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="so-h" data-testid="proc-sos"><So key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="sos-h" data-testid="proc-sos"><PageHeader id="sos-h" title={t('s.title')} subtitle={t('s.intro')} />
      <Related t={t} links={[{ to: '/proc/service-orders?new=1', text: t('s.new'), testid: 'sos-new', show: perms.includes('proc.service_order.create') }, { to: '/proc/service-entries', text: t('s.entriesTitle'), testid: 'sos-entries' }]} />
      <ListReport listCode="proc.service_orders" endpoint="/proc/service-orders" exportEndpoint="/ui/lists/proc.service_orders/export" title={t('s.title')} session={session.data} rowHref={(r) => `/proc/service-orders?id=${r.id}`} onOpen={(r) => navigateTo(`/proc/service-orders?id=${r.id}`)}
        cardFields={['docNo', 'vendor', 'project', 'value', 'certified']} statusKey="status" empty={{ title: t('s.emptyTitle'), text: t('s.emptyBody') }} address /></section>
  );
}
