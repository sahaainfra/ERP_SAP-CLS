import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { RC_TONE, fmtDate, fmtQty, fmtRs, pc, procFile, today } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { HistoryTable, Region, Summary, mineOf } from '../site/records-parts.jsx';
import { checkSe } from './proc-checks.js';
import { Act, Decide, Related, Said, Why } from './proc-parts.jsx';

// Service entry sheet (part 15.06, FR-05): the site certification of the services performed in a period against the lines of a service order. A site engineer certifies it and the project manager approves it; only then does it count as certified
// (and become what invoice matching pays against). A certified sheet is amended by a copy that replaces it; a cancelled one is reversed.
// P428: the list keeps its search, sort and page in the address; the sheet says when it was read; sending for certification and deleting are asked first, withdrawing, amending and cancelling ask
// the reason on the page; the form checks what the server refuses (the order, the period inside the order and the end not before the start, at least one line with a quantity above zero, notes up to
// 300) with each problem linked to its field and the buttons always pressable; the lines have row headers and a total; the print says why it failed; history is India time. Who may certify, the
// amounts and what may be done stay the server's.

function Se({ t, id }) {
  const q = useQuery({ queryKey: ['proc', 'se', id], queryFn: () => pc.se(id), retry: false }); const hq = useQuery({ queryKey: ['proc', 'se-history', id, q.data?.status], queryFn: () => pc.seHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('proc');
  usePageTitle(t('e.title'));
  if (q.error?.status === 403) return <NoPermission what={t('e.title')} permission="proc.service_entry.view" />;
  if (q.isPending) return <Skeleton label={t('e.title')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can;
  const done = { withdraw: 'e.withdrawn', cancel: 'e.cancelled', amend: 'c.saved' };
  const send = async (action, reason) => { const d = await pc.seAct(r.id, action, { reason }); act.setNote(t(done[action])); if (d && action === 'amend') navigateTo(`/proc/service-entries?new=1&edit=${d.id}`); return d ?? true; };
  const submit = () => { if (act.ask(t('cls.certifyAsk', { no: r.docNo }))) act.run('submit', () => pc.seAct(r.id, 'submit'), t('e.submitted')); };
  const remove = async () => { if (act.ask(t('e.deleteAsk')) && await act.run('delete', () => pc.seDelete(r.id))) navigateTo('/proc/service-entries'); };
  const total = r.lines.reduce((a, l) => a + Number(l.amount ?? 0), 0);
  return (
    <div data-testid="se-object" data-status={r.status}>
      <PageHeader id="se-h" title={<>{r.docNo} <StatusBadge status={RC_TONE[r.status]} label={t(`e.s.${r.status}`)} /></>} meta={r.soTitle} />
      <Related t={t} links={[{ to: '/proc/service-entries', text: t('e.back'), testid: 'se-back' }, { to: `/proc/service-orders?id=${r.soId}`, text: r.soNo, testid: 'se-so' }, { to: `/proc/service-entries?new=1&edit=${r.id}`, text: t('e.edit'), testid: 'se-edit', show: Boolean(can.edit) }, { to: `/workflow/instance?id=${r.workflowInstanceId}`, text: t('e.approval'), testid: 'se-approval', show: Boolean(r.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="se-asof" />
      <dl className="kv" data-testid="se-figures"><div><dt>{t('e.vendor')}</dt><dd>{r.vendor}</dd></div><div><dt>{t('e.period')}</dt><dd>{fmtDate(r.periodFrom)} – {fmtDate(r.periodTo)}</dd></div>{r.canSeeRates && <div><dt>{t('e.amount')}</dt><dd data-testid="se-amount">{fmtRs(r.amount)}</dd></div>}<div><dt>{t('e.preparedBy')}</dt><dd>{r.requestedBy}</dd></div>{r.certifiedBy && <div><dt>{t('e.certifiedBy')}</dt><dd>{r.certifiedBy}</dd></div>}</dl>
      <Said t={t} act={act} fieldOf={{ comment: ['se-decide-comment-i', t('p.comment')] }} fallback="se-h" testid="se" />
      <Region label={t('e.lines')} testid="se-lines-region"><table className="data-table" data-testid="se-lines"><caption>{t('e.lines')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('e.service')}</th><th scope="col" className="num">{t('e.thisPeriod')}</th><th scope="col" className="num">{t('e.ordered')}</th><th scope="col" className="num">{t('e.certifiedSoFar')}</th>{r.canSeeRates && <th scope="col" className="num">{t('e.amount')}</th>}<th scope="col">{t('e.note')}</th></tr></thead>
        <tbody>{r.lines.map((l) => <tr key={l.id} data-testid="se-line"><td>{l.lineNo}</td><th scope="row">{l.description}</th><td className="num">{fmtQty(l.qty)} {l.uom}</td><td className="num">{fmtQty(l.orderedQty)}</td><td className="num">{fmtQty(l.certifiedQty)}</td>{r.canSeeRates && <td className="num">{fmtRs(l.amount)}</td>}<td>{l.note ?? ''}</td></tr>)}</tbody>
        {r.canSeeRates && <tfoot><tr><th scope="row" colSpan={5}>{t('cls.total')}</th><td className="num" data-testid="se-lines-total">{fmtRs(total)}</td><td /></tr></tfoot>}</table></Region>
      <div className="pr-actions pr-big pr-form no-print">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('e.submit')} onClick={submit} testid="se-submit" />}
        {can.withdraw && <Act t={t} act={act} k="withdraw" label={t('e.withdraw')} onClick={() => act.reason('withdraw')} testid="se-withdraw" />}
        {can.amend && <Act t={t} act={act} k="amend" label={t('e.amend')} onClick={() => act.reason('amend')} testid="se-amend" />}
        {can.cancel && <Act t={t} act={act} k="cancel" label={t('e.cancel')} onClick={() => act.reason('cancel')} testid="se-cancel" />}
        {can.delete && <Act t={t} act={act} k="delete" label={t('e.delete')} onClick={remove} testid="se-delete" />}
        {can.print && <Act t={t} act={act} k="print" label={t('e.print')} onClick={() => act.run('print', () => procFile(`/service-entries/${r.id}/print`, { name: `${r.docNo.replaceAll('/', '-')}.pdf`, t }), t('cls.fileReady'))} testid="se-print" />}
      </div>
      <Why t={t} act={act} send={send} testid="se-reason-panel" titles={{ withdraw: t('e.withdraw'), amend: t('e.amend'), cancel: t('e.cancel') }} />
      {r.taskId && <Decide t={t} act={act} taskId={r.taskId} testid="se-decide" approveLabel={t('e.certify')} />}
      <HistoryTable t={t} data={hq.data} testid="se-history" />
    </div>
  );
}

function SeForm({ t, soId0, editId }) {
  const oq = useQuery({ queryKey: ['proc', 'se-orders'], queryFn: pc.seOrders, retry: false }); const eq = useQuery({ queryKey: ['proc', 'se', editId], queryFn: () => pc.se(editId), enabled: Boolean(editId), retry: false });
  const e = eq.data; const [soId, setSoId] = useState(e ? String(e.soId) : soId0 ? String(soId0) : ''); const sid = e ? e.soId : Number(soId) || null;
  const sq = useQuery({ queryKey: ['proc', 'so', sid], queryFn: () => pc.so(sid), enabled: Boolean(sid), retry: false }); const so = sq.data;
  const [f, setF] = useState(null); const [qty, setQty] = useState(null); const [error, setError] = useState(null); const [busy, setBusy] = useState(null);
  const ask = (text) => (typeof window === 'undefined' || typeof window.confirm !== 'function' ? true : window.confirm(text));
  usePageTitle(editId ? t('e.edit') : t('e.new'));
  if (oq.error?.status === 403 || eq.error?.status === 403) return <NoPermission what={t('e.new')} permission="proc.service_entry.create" />;
  if (oq.isPending || (editId && eq.isPending) || (sid && sq.isPending)) return <Skeleton label={t('e.new')} rows={4} />;
  if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  if (eq.isError) return <ErrorState error={eq.error} onRetry={eq.refetch} />;
  const form = f ?? { periodFrom: e?.periodFrom ?? so?.startDate ?? today(), periodTo: e?.periodTo ?? today() }; const q = qty ?? (e ? Object.fromEntries(e.lines.map((l) => [l.soLineId, { qty: String(l.qty), note: l.note ?? '' }])) : {});
  const set = (k, v) => setF({ ...form, [k]: v }); const setQ = (id, k, v) => setQty({ ...q, [id]: { qty: '', note: '', ...(q[id] ?? {}), [k]: v } });
  const body = () => ({ periodFrom: form.periodFrom, periodTo: form.periodTo, lines: Object.entries(q).filter(([, v]) => Number(v.qty) > 0).map(([k, v]) => ({ soLineId: Number(k), qty: Number(v.qty), note: v.note || null })) });
  const soLines = so ? (e ? e.soLines : so.lines) : [];
  const save = async (send) => {
    if (busy) return;
    const found = checkSe(form, q, { soId: sid, start: so?.startDate ?? null, end: so?.endDate ?? null }); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    if (send && !ask(t('cls.certifyAsk', { no: e?.docNo ?? so?.docNo ?? '' }))) return;
    setError(null); setBusy(send ? 'send' : 'save');
    try { let d = editId ? await pc.seUpdate(editId, { ...body(), rowVersion: e.rowVersion }) : await pc.seCreate({ soId: sid, ...body() }); if (send) d = await pc.seAct(d.id, 'submit'); navigateTo(`/proc/service-entries?id=${d.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(null); }
  };
  const fieldOf = { soId: ['sen-order-i', t('e.order')], periodFrom: ['sen-from-i', t('e.periodFrom')], periodTo: ['sen-to-i', t('e.periodTo')], lines: [soLines[0] ? `sen-qty-${soLines[0].id}` : 'sen-order-i', t('e.lines')],
    ...Object.fromEntries(soLines.flatMap((l) => [[`lines.${l.id}.qty`, [`sen-qty-${l.id}`, `${l.description} · ${t('e.thisPeriod')}`]], [`lines.${l.id}.note`, [`sen-note-${l.id}`, `${l.description} · ${t('e.note')}`]]])) };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="sen-h" data-testid="proc-se-form"><PageHeader id="sen-h" title={editId ? t('e.edit') : t('e.new')} subtitle={t('e.newHelp')} />
      <Related t={t} links={[{ to: '/proc/service-entries', text: t('e.back'), testid: 'sen-back' }, { to: `/proc/service-orders?id=${sid}`, text: so?.docNo ?? '', testid: 'sen-to-so', show: Boolean(sid && so) }]} />
      {so && <AsOf query={sq} t={t} testid="sen-asof" />}
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate aria-labelledby="sen-h">
        <div className="form-grid">
          <Field label={t('e.order')} name="soId" error={error}><select id="sen-order-i" value={soId} disabled={Boolean(editId)} onChange={(ev) => { setSoId(ev.target.value); setQty({}); }} data-testid="sen-order"><option value="">{t('e.choose')}</option>{(oq.data ?? []).map((o) => <option key={o.id} value={o.id}>{o.docNo} · {o.title} ({o.project})</option>)}</select></Field>
          <Field label={t('e.periodFrom')} name="periodFrom" error={error}><input id="sen-from-i" type="date" value={form.periodFrom} min={so?.startDate} max={so?.endDate} onChange={(ev) => set('periodFrom', ev.target.value)} data-testid="sen-from" /></Field>
          <Field label={t('e.periodTo')} name="periodTo" error={error}><input id="sen-to-i" type="date" value={form.periodTo} min={so?.startDate} max={so?.endDate} onChange={(ev) => set('periodTo', ev.target.value)} data-testid="sen-to" /></Field></div>
        {so && <p className="muted" data-testid="sen-window">{t('e.period')}: {fmtDate(so.startDate)} – {fmtDate(so.endDate)}</p>}
        {oq.data.length === 0 && <p className="muted" data-testid="sen-none">{t('e.noOrders')}</p>}
        {so && <Region label={t('e.lines')} testid="sen-lines-region"><table className="data-table" data-testid="sen-lines"><caption>{t('e.lines')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('e.service')}</th><th scope="col" className="num">{t('e.ordered')}</th><th scope="col" className="num">{t('e.certifiedSoFar')}</th><th scope="col">{t('e.thisPeriod')}</th><th scope="col">{t('e.note')}</th></tr></thead>
          <tbody>{soLines.map((l) => <tr key={l.id} data-testid="sen-line"><td>{l.lineNo}</td><th scope="row">{l.description}</th><td className="num">{fmtQty(l.qty)} {l.uom}</td><td className="num">{fmtQty(l.certifiedQty)}</td>
            <td><input id={`sen-qty-${l.id}`} className="pr-cell" type="number" inputMode="decimal" min="0" step="0.001" value={q[l.id]?.qty ?? ''} onChange={(ev) => setQ(l.id, 'qty', ev.target.value)} aria-label={`${l.description} · ${t('e.thisPeriod')}`} aria-invalid={Boolean(error?.fields?.[`lines.${l.id}.qty`])} data-testid="sen-qty" /></td><td><input id={`sen-note-${l.id}`} className="pr-cell is-wide" value={q[l.id]?.note ?? ''} maxLength={300} onChange={(ev) => setQ(l.id, 'note', ev.target.value)} aria-label={`${l.description} · ${t('e.note')}`} /></td></tr>)}</tbody></table></Region>}
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="sen-h" testid="sen-error" />
        <div className="pr-actions pr-big"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="sen-save">{busy === 'save' ? t('cls.working') : t('e.saveDraft')}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="sen-send">{busy === 'send' ? t('cls.working') : t('e.sendForCertification')}</button></div></form></section>
  );
}

export default function ServiceEntriesPage() {
  const t = useT('proc'); usePageTitle(t('e.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (sp.get('new') === '1') return <SeForm key={sp.get('edit') ?? sp.get('so') ?? 'new'} t={t} soId0={Number(sp.get('so')) || null} editId={Number(sp.get('edit')) || null} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="se-h" data-testid="proc-ses"><Se key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ses-h" data-testid="proc-ses"><PageHeader id="ses-h" title={t('e.title')} subtitle={t('e.intro')} />
      <Related t={t} links={[{ to: '/proc/service-entries?new=1', text: t('e.new'), testid: 'ses-new', show: perms.includes('proc.service_entry.create') }, { to: '/proc/service-orders', text: t('e.orders'), testid: 'ses-orders' }]} />
      <ListReport listCode="proc.service_entries" endpoint="/proc/service-entries" exportEndpoint="/ui/lists/proc.service_entries/export" title={t('e.title')} session={session.data} rowHref={(r) => `/proc/service-entries?id=${r.id}`} onOpen={(r) => navigateTo(`/proc/service-entries?id=${r.id}`)}
        cardFields={['docNo', 'order', 'vendor', 'periodTo', 'amount']} statusKey="status" empty={{ title: t('e.emptyTitle'), text: t('e.emptyBody') }} address /></section>
  );
}
