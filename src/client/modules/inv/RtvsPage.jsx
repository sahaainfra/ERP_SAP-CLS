import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Region, Summary, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { GRN_TONE, download, fmtDate, fmtQty, fmtRs, gr } from './api.js';
import { History } from './InvParts.jsx';
import { Act, Decide, Related, Said, Why, useInvAct } from './inv-cls.jsx';
import { checkRtv } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Returns to Vendor (part 16.03, FR-05): material rejected at the store or failed by quality control goes back. The procurement manager approves; the approval takes the failed stock out, prepares the vendor-return gate pass and triggers the debit note.
// P458: the list keeps its search, sort and page in the address, so Back from a return shows the same rows. A new return is checked before it is sent (a reason of 5 or more, at least one line, no line
// above what can be returned), each problem linked to its line, and what was typed stays; the lines chosen are counted. A return says when it was read and adds up its lines when they share a unit.
// Withdrawing and cancelling ask the reason on the page; a return or a rejection says why; every action goes once with a working label. The stock taken out, the gate pass and the debit note stay the server's.
function RtvForm({ t, grnId }) {
  const qc = useQueryClient(); const q = useQuery({ queryKey: ['inv', 'grn', grnId], queryFn: () => gr.grn(grnId), retry: false }); const [reason, setReason] = useState(''); const [qty, setQty] = useState({}); const [error, setError] = useState(null); const [busy, setBusy] = useState(null); usePageTitle(t('r.newRtv'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('r.newRtv')} permission="inv.rtv.create" />;
  if (q.isPending) return <Skeleton label={t('r.newRtv')} rows={3} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const g = q.data; const rows = g.lines.filter((l) => l.returnableQty > 0); const chosen = rows.filter((l) => Number(qty[l.id]) > 0);
  const save = async (send) => {
    if (busy) return;
    const found = checkRtv(rows, qty, reason); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    setError(null); setBusy(send ? 'send' : 'save');
    try { let d = await gr.rtvCreate({ grnId: g.id, reason: reason.trim(), lines: chosen.map((l) => ({ grnLineId: l.id, qty: Number(qty[l.id]) })) }); if (send) d = await gr.rtvAct(d.id, 'submit'); qc.invalidateQueries({ queryKey: ['inv'] }); qc.invalidateQueries({ queryKey: ['list'] }); navigateTo(`/inv/rtvs?id=${d.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(null); }
  };
  const fieldOf = { reason: ['rn-reason-i', t('reason')], lines: [rows[0] ? `rn-qty-${rows[0].lineNo}-i` : 'rn-h', t('r.lines')], ...Object.fromEntries(rows.map((l) => [`lines.${l.id}`, [`rn-qty-${l.lineNo}-i`, l.item]])) };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rn-h" data-testid="rtv-form"><PageHeader id="rn-h" title={t('r.newRtv')} subtitle={t('r.rtvHelp')} meta={<>{g.vendor}</>} />
      <Related t={t} links={[{ to: `/inv/grns?id=${g.id}`, text: g.docNo, testid: 'rn-grn' }, { to: '/inv/rtvs', text: t('r.rtvTitle'), testid: 'rn-list' }]} />
      {rows.length === 0 ? <p className="muted" data-testid="rn-none">{t('r.nothingToReturn')}</p> : (
        <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate>
          <Summary t={t} error={error} fieldOf={fieldOf} fallback="rn-h" testid="rn-error" />
          <Region label={t('r.lines')} testid="rn-lines-region"><table className="data-table" data-testid="rn-lines"><caption>{t('r.lines')} <span className="muted" data-testid="rn-chosen">{t('r.chosenOf', { n: chosen.length, of: rows.length })}</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('r.returnable')}</th><th scope="col">{t('uom')}</th><th scope="col" className="num">{t('r.returnQty')}</th></tr></thead>
            <tbody>{rows.map((l) => <tr key={l.id}><th scope="row" data-label={t('item')}>{l.item}</th><td className="num" data-label={t('r.returnable')}>{fmtQty(l.returnableQty)}</td><td data-label={t('uom')}>{l.uom}</td><td data-label={t('r.returnQty')}><input id={`rn-qty-${l.lineNo}-i`} aria-label={`${l.item} · ${t('r.returnQty')}`} aria-invalid={Boolean(error?.fields?.[`lines.${l.id}`])} type="number" inputMode="decimal" min="0" step="0.001" max={l.returnableQty} value={qty[l.id] ?? ''} onChange={(ev) => setQty({ ...qty, [l.id]: ev.target.value })} className="pr-cell" data-testid={`rn-qty-${l.lineNo}`} /></td></tr>)}</tbody></table></Region>
          <Field label={t('reason')} name="reason" error={error}><input id="rn-reason-i" required value={reason} onChange={(ev) => setReason(ev.target.value)} maxLength={1000} data-testid="rn-reason" /></Field>
          <div className="pr-actions pr-big"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="rn-save">{busy === 'save' ? t('cls.working') : t('saveDraft')}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="rn-send">{busy === 'send' ? t('cls.working') : t('sendForApproval')}</button></div></form>)}</section>
  );
}

function Rtv({ t, id }) {
  const q = useQuery({ queryKey: ['inv', 'rtv', id], queryFn: () => gr.rtv(id), retry: false }); const hq = useQuery({ queryKey: ['inv', 'rtv-history', id, q.data?.status], queryFn: () => gr.rtvHistory(id), enabled: q.isSuccess, retry: false });
  const act = useInvAct(); usePageTitle(t('r.rtvTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('r.rtvTitle')} permission="inv.rtv.view" />;
  if (q.isPending) return <Skeleton label={t('r.rtvTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can; const done = { withdraw: t('withdrawn'), cancel: t('cancelled') };
  const units = new Set(r.lines.map((l) => l.uom)); const one = units.size === 1 && r.lines.length > 1;
  return (
    <div data-testid="rtv-object" data-status={r.status}>
      <PageHeader id="rv-h" title={<>{r.docNo} <StatusBadge status={GRN_TONE[r.status]} label={t(`rs.${r.status}`)} /></>} meta={<>{r.vendor}</>} />
      <Related t={t} links={[{ to: '/inv/rtvs', text: t('r.rtvTitle'), testid: 'rtv-list' }, { to: `/inv/grns?id=${r.grnId}`, text: r.grnNo, testid: 'rtv-grn' }, { to: `/workflow/instance?id=${r.workflowInstanceId}`, text: t('approval'), testid: 'rtv-approval', show: Boolean(r.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="rtv-asof" />
      <Said t={t} act={act} fieldOf={{ comment: ['rtv-comment-i', t('comment')] }} fallback="rv-h" testid="rtv" />
      <dl className="kv"><div><dt>{t('reason')}</dt><dd>{r.reason}</dd></div>{r.totalValue != null && <div><dt>{t('r.valueRs')}</dt><dd data-testid="rtv-value">{fmtRs(r.totalValue)}</dd></div>}<div><dt>{t('g.requestedBy')}</dt><dd>{r.requestedBy}</dd></div>{r.approvedBy && <div><dt>{t('approvedBy')}</dt><dd>{r.approvedBy}</dd></div>}{r.gatePassNo && <div><dt>{t('r.gatePass')}</dt><dd data-testid="rtv-pass"><a href={`/inv/gate-pass?id=${r.gatePassId}`} onClick={(ev) => { ev.preventDefault(); navigateTo(`/inv/gate-pass?id=${r.gatePassId}`); }} className="st-tab">{r.gatePassNo}</a> ({t(`gps.${r.gatePassStatus}`)})</dd></div>}{r.debitNote && <div><dt>{t('r.debitNote')}</dt><dd data-testid="rtv-debit">{t('r.debitTriggered')}</dd></div>}<div><dt>{t('r.date')}</dt><dd>{fmtDate(r.date)}</dd></div></dl>
      <Region label={t('r.lines')} testid="rtv-lines-region"><table className="data-table" data-testid="rtv-lines"><caption>{t('r.lines')} <span className="muted">({r.lines.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('qty')}</th><th scope="col">{t('uom')}</th><th scope="col" className="num">{t('r.fromStock')}</th></tr></thead><tbody>{r.lines.map((l) => <tr key={l.grnLineId}><th scope="row" data-label={t('item')}>{l.item}</th><td className="num" data-label={t('qty')}>{fmtQty(l.qty)}</td><td data-label={t('uom')}>{l.uom}</td><td className="num" data-label={t('r.fromStock')}>{fmtQty(l.fromStock)}</td></tr>)}</tbody>
        {one && <tfoot><tr data-testid="rtv-lines-total"><th scope="row">{t('total')}</th><td className="num">{fmtQty(r.lines.reduce((s, l) => s + Number(l.qty || 0), 0))}</td><td>{[...units][0]}</td><td className="num">{fmtQty(r.lines.reduce((s, l) => s + Number(l.fromStock || 0), 0))}</td></tr></tfoot>}</table></Region>
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel') }} send={(action, reason) => gr.rtvAct(r.id, action, { reason }).then((x) => { act.setNote(done[action]); return x; })} testid="rtv-why" />
      <div className="pr-actions pr-big pr-form no-print" data-testid="rtv-actions">{can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={() => act.run('submit', () => gr.rtvAct(r.id, 'submit'), t('submitted'))} testid="rtv-submit" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="rtv-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="rtv-cancel">{t('cancel')}</button>}
        {can.print && <Act t={t} act={act} k="print" label={t('g.print')} onClick={() => act.run('print', () => download(`/rtvs/${r.id}/print`, `${r.docNo.replaceAll('/', '-')}.pdf`), t('cls.fileReady'))} testid="rtv-print" />}</div>
      {r.taskId && <Decide t={t} act={act} taskId={r.taskId} testid="rtv" />}
      <History t={t} data={hq.data} testId="rtv-history" />
    </div>
  );
}

export default function RtvsPage() {
  const t = useT('inv'); usePageTitle(t('r.rtvTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const grn = Number(sp.get('grn')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (sp.get('new') === '1' && grn) return <RtvForm key={grn} t={t} grnId={grn} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="rv-h" data-testid="rtvs"><Rtv key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rvs-h" data-testid="rtvs"><PageHeader id="rvs-h" title={t('r.rtvTitle')} subtitle={t('r.rtvIntro')} />
      <Related t={t} links={[{ to: '/inv/grns', text: t('r.grnTitle'), testid: 'rtv-grns', show: perms.includes('inv.grn.view') }]} />
      <ListReport listCode="inv.rtvs" endpoint="/inv/rtvs" exportEndpoint="/ui/lists/inv.rtvs/export" title={t('r.rtvTitle')} session={session.data} rowHref={(r) => `/inv/rtvs?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/rtvs?id=${r.id}`)} cardFields={['docNo', 'grn', 'vendor', 'status']} statusKey="status" dateKey="date" empty={{ title: t('r.rtvEmptyTitle'), text: t('r.rtvEmptyBody') }} address /></section>
  );
}
