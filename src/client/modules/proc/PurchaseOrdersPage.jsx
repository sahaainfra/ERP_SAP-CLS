import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { DELIVERY_TONE, PO_TONE, fmtDate, fmtQty, fmtRs, pc, procFile } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AttachmentList } from '../core/components/Attachments.jsx';
import DocumentFlow from '../../platform/object/DocumentFlow.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { HistoryTable, Region, mineOf } from '../site/records-parts.jsx';
import { checkAdvance } from './proc-checks.js';
import { Act, Decide, Related, Said, Why } from './proc-parts.jsx';

// Purchase orders (part 15.05): the list with the delivery status; the order with its header, terms, lines with the delivery schedule and the GST split, approvals, amendments (compared), dispatches, goods received and advances.
// Approval is by value; on approval the commitment is posted and the order sent to the vendor with a link to acknowledge it; an approved order changes only by amendment; cancel is refused once goods are received.
// P422: the list keeps its search, sort and page in the address; the order says when it was read; sending, sending again and deleting are asked first, withdrawing, short-closing and cancelling ask the
// reason on the page; an advance is checked first (an amount above zero, the reason) and asked first; the print says why it failed; lines, amendments, dispatches, receipts and history have row
// headers and the times are India time; every action has a working label and is never sent twice. Approval, the commitment, the link and what may be done stay the server's.

function Po({ t, id }) {
  const tt = useT('proc');
  const q = useQuery({ queryKey: ['proc', 'po', id], queryFn: () => pc.po(id), retry: false });
  const hq = useQuery({ queryKey: ['proc', 'po-history', id, q.data?.status, q.data?.amendmentNo], queryFn: () => pc.poHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('proc'); const [link, setLink] = useState(null); const [adv, setAdv] = useState({ amount: '', reason: '' });
  usePageTitle(t('o.title'));
  if (q.error?.status === 403) return <NoPermission what={t('o.title')} permission="proc.purchase_order.view" />;
  if (q.isPending) return <Skeleton label={t('o.title')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can; const tm = r.terms;
  const m = (n) => (r.canSeeRates ? fmtRs(n) : '—');
  const done = { withdraw: 'o.withdrawn', 'short-close': 'o.requested', cancel: 'o.requested' };
  const send = async (action, reason) => { const d = await pc.poAct(r.id, action, { reason }); act.setNote(t(done[action])); return d ?? true; };
  const submit = () => { if (act.ask(t('cls.sendAsk', { no: r.docNo }))) act.run('submit', () => pc.poAct(r.id, 'submit'), t('o.submitted')); };
  const resend = async () => { if (!act.ask(t('cls.resendAsk', { no: r.docNo, v: r.vendor }))) return; const d = await act.run('resend', () => pc.poAct(r.id, 'resend'), t('o.resent')); if (d) setLink(d); };
  const remove = async () => { if (act.ask(t('o.deleteAsk')) && await act.run('delete', () => pc.poDelete(r.id))) navigateTo('/proc/purchase-orders'); };
  const advance = async () => {
    const found = checkAdvance(adv); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (!act.ask(t('cls.advanceAsk', { amount: fmtRs(Number(adv.amount)), no: r.docNo }))) return;
    if (await act.run('advance', () => pc.poAct(r.id, 'advances', { amount: Number(adv.amount), reason: adv.reason.trim() }), t('o.advAsked'))) setAdv({ amount: '', reason: '' });
  };
  const fieldOf = { amount: ['po-adv-amount-i', t('o.advAmount')], reason: ['po-adv-reason-i', t('o.reason')], comment: ['po-decide-comment-i', t('p.comment')] };
  return (
    <div data-testid="po-object" data-status={r.status}>
      <PageHeader id="po-h" title={<>{r.docNo}{r.amendmentNo > 0 ? ` · ${t('o.amendment')} ${r.amendmentNo}` : ''} <StatusBadge status={PO_TONE[r.status]} label={t(`o.s.${r.status}`)} />{r.deliveryStatus && <> <StatusBadge status={DELIVERY_TONE[r.deliveryStatus]} label={t(`o.d.${r.deliveryStatus}`)} /></>}{r.overdue && <> <StatusBadge status="AT_RISK" label={t('o.overdue')} /></>}</>} />
      <Related t={t} links={[{ to: '/proc/purchase-orders', text: t('o.back'), testid: 'po-back' }, { to: `/proc/comparative-statements?id=${r.csId}`, text: r.csNo ?? '', testid: 'po-cs', show: Boolean(r.csId) }, { to: `/proc/po-new?edit=${r.id}`, text: t('o.edit'), testid: 'po-edit', show: Boolean(can.edit) }, { to: `/proc/po-amend?id=${r.id}`, text: t('o.amend'), testid: 'po-amend', show: Boolean(can.amend) }, { to: '/proc/po-tracker', text: t('o.tracker'), testid: 'po-tracker' }, { to: `/workflow/instance?id=${r.workflowInstanceId}`, text: t('o.approval'), testid: 'po-approval', show: Boolean(r.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="po-asof" />
      <DocumentFlow type="PO" id={r.id} />
      <dl className="kv" data-testid="po-figures"><div><dt>{t('o.project')}</dt><dd>{r.projectCode}</dd></div><div><dt>{t('o.vendor')}</dt><dd>{r.vendor}</dd></div><div><dt>{t('o.source')}</dt><dd>{r.source === 'CS' ? t('o.srcCs') : `${t('o.srcDirect')}: ${r.directReason ?? ''}`}</dd></div>
        <div><dt>{t('o.basic')}</dt><dd>{m(r.totalBasic)}</dd></div><div><dt>{tm.supplyType === 'INTRA' ? t('o.cgstSgst') : tm.supplyType === 'INTER' ? t('o.igst') : t('o.gst')}</dt><dd data-testid="po-tax">{m(r.totalTax)}</dd></div>{r.totalFreight > 0 && <div><dt>{t('o.freight')}</dt><dd>{m(r.totalFreight)}</dd></div>}
        <div><dt>{t('o.total')}</dt><dd data-testid="po-total">{m(r.totalAmount)}</dd></div><div><dt>{t('o.sent')}</dt><dd data-testid="po-sent">{r.sentAt ? fmtDate(r.sentAt.slice(0, 10)) : r.sentStatus ? t(`o.send.${r.sentStatus}`) : '—'}</dd></div><div><dt>{t('o.acknowledged')}</dt><dd data-testid="po-ack">{r.acknowledgedAt ? fmtDate(r.acknowledgedAt.slice(0, 10)) : '—'}</dd></div></dl>
      <dl className="kv" data-testid="po-terms"><div><dt>{t('o.deliverTo')}</dt><dd>{tm.deliveryAddress ?? '—'} ({tm.deliveryStateCode})</dd></div><div><dt>{t('o.priceBasis')}</dt><dd>{tm.priceBasisLabel}</dd></div><div><dt>{t('o.payment')}</dt><dd>{tm.paymentTerms ?? '—'}{tm.advancePct ? `, ${t('o.advance')} ${tm.advancePct}%` : ''}{tm.creditDays ? `, ${tm.creditDays} ${t('o.days')}` : ''}</dd></div>
        {tm.warrantyTerms && <div><dt>{t('o.warranty')}</dt><dd>{tm.warrantyTerms}</dd></div>}{tm.ldTerms && <div><dt>{t('o.ld')}</dt><dd>{tm.ldTerms}</dd></div>}{tm.documentsRequired && <div><dt>{t('o.docsRequired')}</dt><dd>{tm.documentsRequired}</dd></div>}</dl>
      {r.warnings.map((w, i) => <p key={i} className="mdm-banner" role="status">{w.message}</p>)}
      <Said t={t} act={act} fieldOf={fieldOf} fallback="po-h" testid="po" />
      {act.error?.code === 'EXCEPTION_REQUIRED' && <p className="no-print"><Link to="/controls/exceptions" className="st-tab" data-testid="po-raise-exception">{t('o.raiseException')}</Link></p>}
      {link && <div className="mdm-panel" data-testid="po-link"><h2>{t('o.linkTitle')}</h2><p className="muted">{t('o.linkHelp')} {link.sendStatus !== 'QUEUED' && link.note}</p><input readOnly className="pr-wide-input" value={link.url} onFocus={(e) => e.target.select()} aria-label={t('o.linkTitle')} /></div>}
      <Region label={t('o.lines')} testid="po-lines-region"><table className="data-table" data-testid="po-lines"><caption>{t('o.lines')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('o.item')}</th><th scope="col" className="num">{t('o.qty')}</th>{r.canSeeRates && <><th scope="col" className="num">{t('o.rate')}</th><th scope="col" className="num">{t('o.gstPct')}</th><th scope="col" className="num">{t('o.amount')}</th></>}<th scope="col">{t('o.schedule')}</th><th scope="col" className="num">{t('o.received')}</th><th scope="col" className="num">{t('o.balance')}</th><th scope="col">{t('o.requisition')}</th></tr></thead>
        <tbody>{r.lines.map((l) => <tr key={l.id} data-testid="po-line"><td>{l.lineNo}</td><th scope="row">{l.itemCode ? `${l.itemCode} · ` : ''}{l.description}</th><td className="num">{fmtQty(l.qty)} {l.uom}</td>{r.canSeeRates && <><td className="num">{fmtRs(l.rate)}{l.rateAboveCs && <div><StatusBadge status="REJECTED" label={t('o.aboveCs')} /></div>}</td><td className="num">{l.gstPct}%</td><td className="num">{fmtRs(l.amount)}</td></>}
          <td>{l.schedule.map((s) => <div key={s.id} className={s.overdue ? 'field-error' : ''}>{fmtDate(s.dueDate)}: {fmtQty(s.qty)} ({fmtQty(s.receivedQty)}){s.overdue ? ` · ${t('o.overdue')}` : ''}</div>)}</td><td className="num" data-testid="po-line-received">{fmtQty(l.receivedQty)}</td><td className="num" data-testid="po-line-balance">{fmtQty(l.balanceQty)}{l.shortClosedQty > 0 && <div className="muted small">{t('o.shortClosed')} {fmtQty(l.shortClosedQty)}</div>}</td><td>{l.prNo ? <Link to={`/proc/requisitions?id=${l.prId}`}>{l.prNo} #{l.prLineNo}</Link> : '—'}</td></tr>)}</tbody></table></Region>
      <div className="pr-actions pr-big no-print">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('o.submit')} onClick={submit} testid="po-submit" />}
        {can.withdraw && <Act t={t} act={act} k="withdraw" label={t('o.withdraw')} onClick={() => act.reason('withdraw')} testid="po-withdraw" />}
        {can.shortClose && <Act t={t} act={act} k="short-close" label={t('o.shortClose')} onClick={() => act.reason('short-close')} testid="po-short-close" />}
        {can.cancel && <Act t={t} act={act} k="cancel" label={t('o.cancel')} onClick={() => act.reason('cancel')} testid="po-cancel" />}
        {can.resend && <Act t={t} act={act} k="resend" label={t('o.resend')} onClick={resend} testid="po-resend" />}
        {can.delete && <Act t={t} act={act} k="delete" label={t('o.delete')} onClick={remove} testid="po-delete" />}
        {can.print && <Act t={t} act={act} k="print" label={t('o.print')} onClick={() => act.run('print', () => procFile(`/purchase-orders/${r.id}/print`, { name: `${r.docNo.replaceAll('/', '-')}.pdf`, t }), t('cls.fileReady'))} testid="po-print" />}
      </div>
      <Why t={t} act={act} send={send} testid="po-reason-panel" titles={{ withdraw: t('o.withdraw'), 'short-close': t('o.shortClose'), cancel: t('o.cancel') }} />
      {r.openAmendment && <p className="mdm-banner" role="status" data-testid="po-open-amend">{t('o.openAmend', { kind: t(`o.kind.${r.openAmendment.kind}`), s: t(`o.as.${r.openAmendment.status}`) })} {r.openAmendment.kind === 'AMEND' && <Link to={`/proc/po-amend?id=${r.id}&aid=${r.openAmendment.id}`} className="st-tab">{t('o.open')}</Link>}</p>}
      {r.taskId && <Decide t={t} act={act} taskId={r.taskId} testid="po-decide" />}
      {r.amendments.length > 0 && <Region label={t('o.amendments')} testid="po-amendments-region"><table className="data-table" data-testid="po-amendments"><caption>{t('o.amendments')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('o.kindH')}</th><th scope="col">{t('o.reason')}</th>{r.canSeeRates && <th scope="col" className="num">{t('o.delta')}</th>}<th scope="col">{t('o.status')}</th></tr></thead><tbody>{r.amendments.map((a) => <tr key={a.id}><th scope="row">{a.amendmentNo}</th><td>{a.kind === 'AMEND' ? <Link to={`/proc/po-amend?id=${r.id}&aid=${a.id}`}>{t('o.kind.AMEND')}</Link> : t(`o.kind.${a.kind}`)}</td><td>{a.reason}</td>{r.canSeeRates && <td className="num">{a.kind === 'AMEND' ? fmtRs(a.deltaAmount) : '—'}</td>}<td>{t(`o.as.${a.status}`)}</td></tr>)}</tbody></table></Region>}
      {r.dispatches.length > 0 && <Region label={t('o.dispatches')} testid="po-dispatches-region"><table className="data-table" data-testid="po-dispatches"><caption>{t('o.dispatches')}</caption><thead><tr><th scope="col">{tt('purchaseOrders.asn')}</th><th scope="col">{t('o.dispatchDate')}</th><th scope="col">{t('o.expected')}</th><th scope="col">{t('o.vehicle')}</th><th scope="col">{t('o.eway')}</th><th scope="col">{t('o.by')}</th></tr></thead><tbody>{r.dispatches.map((d) => <tr key={d.id}><th scope="row">{d.asnNo}</th><td>{fmtDate(d.dispatchDate)}</td><td>{fmtDate(d.expectedArrival)}</td><td>{d.vehicleNo ?? ''}</td><td>{d.ewayBillNo ?? ''}</td><td>{d.enteredVia === 'VENDOR' ? t('o.byVendor') : t('o.byBuyer')}</td></tr>)}</tbody></table></Region>}
      {r.dispatches.some((dispatch) => dispatch.invoiceFileId) && <details className="mdm-panel no-print">
        <summary>{tt('purchaseOrders.supplierDispatchAttachments')}</summary>
        <AttachmentList entity="proc_purchase_order" entityId={r.id} />
      </details>}
      {r.receipts.length > 0 && <Region label={t('o.grns')} testid="po-receipts-region"><table className="data-table" data-testid="po-receipts"><caption>{t('o.grns')}</caption><thead><tr><th scope="col">{tt('purchaseOrders.grn')}</th><th scope="col">{t('o.line')}</th><th scope="col">{t('o.receivedOn')}</th><th scope="col" className="num">{t('o.received')}</th><th scope="col" className="num">{t('o.accepted')}</th><th scope="col">{t('o.onTime')}</th></tr></thead><tbody>{r.receipts.map((x) => <tr key={x.id} data-testid="po-receipt"><th scope="row">{x.grnRef}</th><td>{x.lineNo}</td><td>{fmtDate(x.receivedOn)}</td><td className="num">{fmtQty(x.qty)}</td><td className="num">{fmtQty(x.acceptedQty)}</td><td>{x.onTime ? t('o.yes') : t('o.no')}</td></tr>)}</tbody></table></Region>}
      {(r.advances.length > 0 || can.advance) && (
        <section className="mdm-panel pr-form" aria-labelledby="po-adv-h" data-testid="po-advances"><h2 id="po-adv-h">{t('o.advances')}</h2>
          <ul>{r.advances.map((a) => <li key={a.id} data-testid="po-advance">{a.docNo}: {fmtRs(a.amount)} · {t(`o.as.${a.status}`)} · {a.reason}</li>)}</ul>
          {can.advance && <div className="form-grid no-print">
            <Field label={t('o.advAmount')} name="amount" error={act.error}><input id="po-adv-amount-i" type="number" inputMode="decimal" min="0" step="0.01" value={adv.amount} onChange={(e) => setAdv({ ...adv, amount: e.target.value })} data-testid="po-adv-amount" /></Field>
            <Field label={t('o.reason')} name="reason" error={act.error}><input id="po-adv-reason-i" value={adv.reason} maxLength={500} onChange={(e) => setAdv({ ...adv, reason: e.target.value })} data-testid="po-adv-reason" /></Field>
            <div className="pr-actions"><Act t={t} act={act} k="advance" label={t('o.askAdvance')} onClick={advance} testid="po-adv-go" /></div></div>}</section>)}
      <HistoryTable t={t} data={hq.data} testid="po-history" />
    </div>
  );
}

export default function PurchaseOrdersPage() {
  const t = useT('proc'); usePageTitle(t('o.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="po-h" data-testid="proc-pos"><Po key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="pos-h" data-testid="proc-pos">
      <PageHeader id="pos-h" title={t('o.title')} subtitle={t('o.intro')} />
      <Related t={t} links={[{ to: '/proc/po-new', text: t('o.new'), testid: 'pos-new', show: perms.includes('proc.purchase_order.create') }, { to: '/proc/po-tracker', text: t('o.tracker'), testid: 'pos-tracker' }, { to: '/proc/comparative-statements', text: t('c.title'), testid: 'pos-cs' }]} />
      <ListReport listCode="proc.purchase_orders" endpoint="/proc/purchase-orders" exportEndpoint="/ui/lists/proc.purchase_orders/export" title={t('o.title')} session={session.data} rowHref={(r) => `/proc/purchase-orders?id=${r.id}`} onOpen={(r) => navigateTo(`/proc/purchase-orders?id=${r.id}`)}
        cardFields={['docNo', 'vendor', 'project', 'amount', 'delivery']} statusKey="status" empty={{ title: t('o.emptyTitle'), text: t('o.emptyBody') }} address />
    </section>
  );
}
