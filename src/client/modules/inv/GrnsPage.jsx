import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { GRN_TONE, download, fmtDate, fmtQty, fmtRs, gr } from './api.js';
import { History } from './InvParts.jsx';
import { Act, Decide, Related, Said, Why, useInvAct } from './inv-cls.jsx';
import { checkGrnAmend, checkInspection } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import DocumentFlow from '../../platform/object/DocumentFlow.jsx';

// Goods Receipts (part 16.03): the list with the inspection status, and the receipt with its lines, the inspection by quality control, the documents and the postings it made (the trace to the stock ledger).
// P457: the list keeps its search, sort and page in the address, so Back from a receipt returns to the same rows; the figures say when they were read and each opens the list it counts. A receipt says
// when it was read; its lines are named by their row header and, when they share a unit, added up (received = accepted + rejected on every line and in the total). Quality control's results are checked
// first (a passed or failed quantity, together not above what waits), each problem linked to the line. Amending the documents asks the new invoice number and the reason on the page; withdrawing and
// cancelling ask the reason on the page; a return or a rejection says why; every action goes once with a working label. The posting, the value and the approval stay the server's.
function Grn({ t, id }) {
  const q = useQuery({ queryKey: ['inv', 'grn', id], queryFn: () => gr.grn(id), retry: false }); const hq = useQuery({ queryKey: ['inv', 'grn-history', id, q.data?.status], queryFn: () => gr.history(id), enabled: q.isSuccess, retry: false });
  const act = useInvAct(); const [res, setRes] = useState({}); const [amend, setAmend] = useState(null); usePageTitle(t('r.grnTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('r.grnTitle')} permission="inv.grn.view" />;
  if (q.isPending) return <Skeleton label={t('r.grnTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const g = q.data; const can = g.can;
  const done = { withdraw: t('withdrawn'), cancel: t('cancelled') };
  const inspect = () => {
    const found = checkInspection(g.lines, res); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    act.run('inspect', async () => { const r = await gr.act(g.id, 'inspection', { results: Object.entries(res).map(([lineId, v]) => ({ lineId: Number(lineId), passedQty: Number(v.p || 0), failedQty: Number(v.f || 0) })).filter((x) => x.passedQty > 0 || x.failedQty > 0) }); setRes({}); return r; }, t('r.inspected'));
  };
  const sendAmend = () => {
    const found = checkGrnAmend(amend); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    act.run('amend', async () => { const r = await gr.act(g.id, 'amend', { reason: amend.reason.trim(), invoiceNo: amend.invoiceNo.trim() }); setAmend(null); return r; }, t('g.amended'));
  };
  const units = new Set(g.lines.map((l) => l.uom)); const one = units.size === 1 && g.lines.length > 1; const sum = (k) => g.lines.reduce((s, l) => s + Number(l[k] || 0), 0);
  const fieldOf = { comment: ['grn-comment-i', t('comment')], invoiceNo: ['grn-amend-invoice-i', t('r.newInvoiceNo')], reason: ['grn-amend-reason-i', t('reason')], results: [g.lines[0] ? `grn-pass-${g.lines[0].lineNo}-i` : 'gr-h', t('r.inspection')],
    ...Object.fromEntries(g.lines.map((l) => [`results.${l.id}`, [`grn-pass-${l.lineNo}-i`, l.item]])) };
  return (
    <div data-testid="grn-object" data-status={g.status}>
      <PageHeader id="gr-h" title={<>{g.docNo} <StatusBadge status={GRN_TONE[g.status]} label={t(`rs.${g.status}`)} /></>} meta={<>{g.store} · {g.vendor}{g.poNo ? ` · ${g.poNo}` : ` · ${t('r.emergency')}`}</>} />
      <Related t={t} links={[{ to: '/inv/grns', text: t('r.grnTitle'), testid: 'grn-list' }, { to: `/inv/gate-entry?id=${g.gateInwardId}`, text: `${t('r.gateEntry')} ${g.gateNo ?? ''}`, testid: 'grn-gate', show: Boolean(g.gateNo) }, { to: '/inv/ledger', text: t('ledgerTitle'), testid: 'grn-ledger', show: g.postings.length > 0 }, { to: `/workflow/instance?id=${g.workflowInstanceId}`, text: t('approval'), testid: 'grn-approval', show: Boolean(g.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="grn-asof" />
      <DocumentFlow type="GRN" id={g.id} />
      {g.excess && <p className="mdm-banner" role="status" data-testid="grn-excess">{t('r.excessNote')}</p>}{g.emergency && <p className="mdm-banner" role="status">{t('r.emergencyWhy')}: {g.emergencyWhy}</p>}
      <Said t={t} act={act} fieldOf={fieldOf} fallback="gr-h" testid="grn" />
      <dl className="kv"><div><dt>{t('r.receivedOn')}</dt><dd>{fmtDate(g.date)}</dd></div><div><dt>{t('g.challanNo')}</dt><dd>{g.challanNo ?? '—'} {g.challanDate ? fmtDate(g.challanDate) : ''}</dd></div><div><dt>{t('r.invoiceNo')}</dt><dd data-testid="grn-invoice">{g.invoiceNo ?? '—'}</dd></div>{g.totalValue != null && <div><dt>{t('r.valueRs')}</dt><dd data-testid="grn-value">{fmtRs(g.totalValue)}</dd></div>}<div><dt>{t('g.requestedBy')}</dt><dd>{g.requestedBy}</dd></div>{g.approvedBy && <div><dt>{t('approvedBy')}</dt><dd>{g.approvedBy}</dd></div>}</dl>
      <Region label={t('r.lines')} testid="grn-lines-region"><table className="data-table" data-testid="grn-lines"><caption>{t('r.lines')} <span className="muted">({g.lines.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('r.ordered')}</th><th scope="col" className="num">{t('r.challanQty')}</th><th scope="col" className="num">{t('r.receivedQty')}</th><th scope="col" className="num">{t('r.acceptedQty')}</th><th scope="col" className="num">{t('r.rejectedQty')}</th><th scope="col">{t('uom')}</th><th scope="col">{t('r.batchNo')}</th><th scope="col">{t('r.inspection')}</th>{can.inspect && <th scope="col">{t('r.passed')} / {t('r.failed')}</th>}</tr></thead>
        <tbody>{g.lines.map((l) => <tr key={l.id} data-testid={`grn-line-${l.lineNo}`}><th scope="row" data-label={t('item')}>{l.item}{l.directCharge ? ` (${t('r.direct')})` : ''}</th><td className="num" data-label={t('r.ordered')}>{fmtQty(l.orderedQty)}</td><td className="num" data-label={t('r.challanQty')}>{fmtQty(l.challanQty)}</td><td className="num" data-label={t('r.receivedQty')}>{fmtQty(l.receivedQty)}</td><td className="num" data-label={t('r.acceptedQty')}>{fmtQty(l.acceptedQty)}</td><td className="num" data-label={t('r.rejectedQty')}>{fmtQty(l.rejectedQty)}</td><td data-label={t('uom')}>{l.uom}</td><td data-label={t('r.batchNo')}>{l.batchNo ?? '—'}{l.heatNo ? ` / ${l.heatNo}` : ''}{l.certName ? ` · ${l.certName}` : ''}</td>
          <td data-label={t('r.inspection')} data-testid={`grn-insp-${l.lineNo}`}>{t(`ri.${l.inspectionStatus}`)}{l.inspectionRequired ? ` (${t('r.released')} ${fmtQty(l.releasedQty)}, ${t('r.failed')} ${fmtQty(l.qcRejectedQty)}, ${t('r.waiting')} ${fmtQty(l.awaitingQc)})` : ''}</td>
          {can.inspect && <td>{l.awaitingQc > 0 ? <span className="pr-actions"><Field label={`${t('r.passed')} (${l.uom})`} name={`results.${l.id}`} error={act.error}><input id={`grn-pass-${l.lineNo}-i`} type="number" min="0" step="0.001" max={l.awaitingQc} value={res[l.id]?.p ?? ''} onChange={(ev) => setRes({ ...res, [l.id]: { ...res[l.id], p: ev.target.value } })} className="pr-cell" data-testid={`grn-pass-${l.lineNo}`} /></Field><Field label={`${t('r.failed')} (${l.uom})`} name={`failed.${l.id}`} error={null}><input type="number" min="0" step="0.001" max={l.awaitingQc} value={res[l.id]?.f ?? ''} onChange={(ev) => setRes({ ...res, [l.id]: { ...res[l.id], f: ev.target.value } })} className="pr-cell" data-testid={`grn-fail-${l.lineNo}`} /></Field></span> : '—'}</td>}</tr>)}</tbody>
        {one && <tfoot><tr data-testid="grn-lines-total"><th scope="row" colSpan={3}>{t('total')}</th><td className="num">{fmtQty(sum('receivedQty'))}</td><td className="num">{fmtQty(sum('acceptedQty'))}</td><td className="num">{fmtQty(sum('rejectedQty'))}</td><td>{[...units][0]}</td><td colSpan={can.inspect ? 3 : 2} /></tr></tfoot>}</table></Region>
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel') }} send={(action, reason) => gr.act(g.id, action, { reason }).then((r) => { act.setNote(done[action]); return r; })} testid="grn-why" />
      {amend && <section className="mdm-panel pr-form" aria-labelledby="grn-amend-h" data-testid="grn-amend-panel"><h2 id="grn-amend-h">{t('r.amendDocs')}</h2>
        <div className="form-grid"><Field label={t('r.newInvoiceNo')} name="invoiceNo" error={act.error}><input id="grn-amend-invoice-i" value={amend.invoiceNo} onChange={(ev) => setAmend({ ...amend, invoiceNo: ev.target.value })} maxLength={40} data-testid="grn-amend-invoice" /></Field>
          <Field label={t('reason')} name="reason" error={act.error}><input id="grn-amend-reason-i" value={amend.reason} onChange={(ev) => setAmend({ ...amend, reason: ev.target.value })} maxLength={1000} data-testid="grn-amend-reason" /></Field></div>
        <div className="pr-actions pr-big"><button type="button" className="btn" onClick={() => { setAmend(null); act.setError(null); }} data-testid="grn-amend-close">{t('cls.close')}</button><Act t={t} act={act} k="amend" primary label={t('cls.send')} onClick={sendAmend} testid="grn-amend-go" /></div></section>}
      <div className="pr-actions pr-big pr-form no-print" data-testid="grn-actions">
        {can.inspect && g.lines.some((l) => l.awaitingQc > 0) && <Act t={t} act={act} k="inspect" primary label={t('r.saveInspection')} onClick={inspect} testid="grn-inspect" />}
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={() => act.run('submit', () => gr.act(g.id, 'submit'), t('submitted'))} testid="grn-submit" />}
        {can.returnToVendor && <Link to={`/inv/rtvs?new=1&grn=${g.id}`} className="btn" data-testid="grn-rtv">{t('r.returnToVendor')}</Link>}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="grn-withdraw">{t('withdraw')}</button>}
        {can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="grn-cancel">{t('cancel')}</button>}
        {can.amend && !amend && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => setAmend({ invoiceNo: g.invoiceNo ?? '', reason: '' })} data-testid="grn-amend">{t('r.amendDocs')}</button>}
        {can.print && <Act t={t} act={act} k="print" label={t('g.print')} onClick={() => act.run('print', () => download(`/grns/${g.id}/print`, `${g.docNo.replaceAll('/', '-')}.pdf`), t('cls.fileReady'))} testid="grn-print" />}</div>
      {g.taskId && <Decide t={t} act={act} taskId={g.taskId} testid="grn" approveLabel={t('r.approvePost')} />}
      {g.photos.length > 0 && <section className="mdm-panel" aria-labelledby="grn-photos-h"><h2 id="grn-photos-h">{t('g.photos')} <span className="muted">({g.photos.length})</span></h2><ul>{g.photos.map((p) => <li key={p.fileId}><a href={`/api/v1/core/files/${p.fileId}/download`} target="_blank" rel="noreferrer" className="st-tab">{p.name}</a></li>)}</ul></section>}
      {g.postings.length > 0 && <Region label={t('r.postings')} testid="grn-postings-region"><table className="data-table" data-testid="grn-postings"><caption>{t('r.postings')} <span className="muted">({g.postings.length})</span></caption><thead><tr><th scope="col">{t('r.entry')}</th><th scope="col">{t('r.type')}</th><th scope="col" className="num">{t('qty')}</th><th scope="col">{t('r.date')}</th></tr></thead><tbody>{g.postings.map((p) => <tr key={p.docNo}><th scope="row"><Link to="/inv/ledger">{p.docNo}</Link></th><td>{p.type}</td><td className="num">{fmtQty(p.qty)}</td><td>{fmtDate(p.date)}</td></tr>)}</tbody></table></Region>}
      {g.returns.length > 0 && <section className="mdm-panel" aria-labelledby="grn-returns-h" data-testid="grn-returns"><h2 id="grn-returns-h">{t('r.rtvTitle')} <span className="muted">({g.returns.length})</span></h2><ul>{g.returns.map((r) => <li key={r.id}><Link to={`/inv/rtvs?id=${r.id}`} className="st-tab">{r.docNo}</Link> · {t(`rs.${r.status}`)}</li>)}</ul></section>}
      <History t={t} data={hq.data} testId="grn-history" />
    </div>
  );
}

export default function GrnsPage() {
  const t = useT('inv'); usePageTitle(t('r.grnTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  const sm = useQuery({ queryKey: ['inv', 'grn-summary'], queryFn: gr.summary, retry: false, enabled: !id });
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="gr-h" data-testid="grns"><Grn key={id} t={t} id={id} /></section>;
  const k = sm.data;
  const tiles = k ? [['awaitingGrn', k.awaitingGrn, '/inv/grn-new'], ['awaitingApproval', k.awaitingApproval, null], ['inspectionPending', k.inspectionPending, null], ['openReturns', k.openReturns, '/inv/rtvs']] : [];
  return (
    <section className="hr-cls bd-pages" aria-labelledby="grs-h" data-testid="grns"><PageHeader id="grs-h" title={t('r.grnTitle')} subtitle={t('r.grnIntro')} />
      <Related t={t} links={[{ to: '/inv/grn-new', text: t('r.newTitle'), testid: 'grn-new-link', show: perms.includes('inv.grn.create') }, { to: '/inv/rtvs', text: t('r.rtvTitle'), testid: 'grn-rtvs-link', show: perms.includes('inv.rtv.view') }, { to: '/inv/gate-register', text: t('g.registerTitle'), testid: 'grn-register-link', show: perms.includes('inv.inward.view') }]} />
      <AsOf query={sm} t={t} testid="grn-kpis-asof" />
      {sm.isError && sm.error?.status !== 403 && <ErrorState error={sm.error} onRetry={sm.refetch} />}
      {k && <ul className="kpi-row iv-rows-reset" aria-label={t('g.figures')} data-testid="grn-kpis">{tiles.map(([key, v, to]) => <li key={key} className="kpi-tile iv-kpi" data-testid={`grn-kpi-${key}`}>{to && (key !== 'awaitingGrn' || perms.includes('inv.grn.create')) && (key !== 'openReturns' || perms.includes('inv.rtv.view')) ? <a href={to} onClick={(ev) => { ev.preventDefault(); navigateTo(to); }} className="st-tab" aria-label={`${t(`r.kpi.${key}`)}: ${v}`}><span className="kpi-value">{v}</span></a> : <span className="kpi-value">{v}</span>}<span className="kpi-label">{t(`r.kpi.${key}`)}</span></li>)}</ul>}
      <ListReport listCode="inv.grns" endpoint="/inv/grns" exportEndpoint="/ui/lists/inv.grns/export" title={t('r.grnTitle')} session={session.data} rowHref={(r) => `/inv/grns?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/grns?id=${r.id}`)} cardFields={['docNo', 'vendor', 'store', 'status']} statusKey="status" dateKey="date" empty={{ title: t('r.grnEmptyTitle'), text: t('r.grnEmptyBody') }} address /></section>
  );
}
