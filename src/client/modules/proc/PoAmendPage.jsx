import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { fmtDate, fmtQty, fmtRs, pc } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { Region, Summary, mineOf } from '../site/records-parts.jsx';
import { checkPoAmend } from './proc-checks.js';
import { Act, Decide, Related, Said, Why } from './proc-parts.jsx';

// Purchase order amendment (part 15.05, FR-07): change quantity, rate, discount, delivery dates or terms; the server works the new version out and keeps the before and after; the comparison is shown; the amendment is sent for approval by the size
// of the change (a rate increase always with the project manager) and applied only when approved. The commitment follows.
// P424: what changes is checked before it is compared (the reason, each quantity above zero and not below what is received, rates, discounts and dates, something changed) in a summary whose lines
// move to the field, and what was typed stays when the server refuses; sending the amendment is asked first with the change in value; discarding and withdrawing ask the reason on the page; the
// comparison has row headers and a totals row summed from its lines; the approver's return or rejection says why first. The new version, its approval and the commitment stay the server's.

function Compare({ t, a, query }) {
  const act = useAct('proc');
  const send = async (action, reason) => { const d = await pc.amendAct(a.poId, a.id, action, { reason }); act.setNote(t(action === 'discard' ? 'o.discarded' : 'o.withdrawn')); return d ?? true; };
  const submit = () => { if (act.ask(t('cls.amendSendAsk', { n: a.amendmentNo, no: a.poNo, delta: fmtRs(a.deltaAmount) }))) act.run('submit', () => pc.amendAct(a.poId, a.id, 'submit'), t('o.submitted')); };
  const before = a.before?.lines ?? []; const after = a.after?.lines ?? [];
  const sum = (ls) => ls.reduce((n, l) => n + Number(l.amount ?? 0), 0);
  return (
    <div data-testid="amend-compare" data-status={a.status}>
      <PageHeader id="am-h" title={<>{a.poNo} · {t('o.amendment')} {a.amendmentNo} <StatusBadge status={a.status === 'APPROVED' ? 'APPROVED' : a.status === 'SUBMITTED' ? 'IN_REVIEW' : 'DRAFT'} label={t(`o.as.${a.status}`)} /></>} subtitle={a.reason} />
      <Related t={t} links={[{ to: `/proc/purchase-orders?id=${a.poId}`, text: a.poNo, testid: 'amend-to-po' }]} />
      <AsOf query={query} t={t} testid="amend-asof" />
      <dl className="kv"><div><dt>{t('o.delta')}</dt><dd data-testid="amend-delta">{fmtRs(a.deltaAmount)}</dd></div><div><dt>{t('o.newTotal')}</dt><dd data-testid="amend-new-total">{fmtRs(a.newTotal)}</dd></div><div><dt>{t('o.rateIncrease')}</dt><dd>{a.rateIncrease ? t('o.yes') : t('o.no')}</dd></div></dl>
      <Said t={t} act={act} fieldOf={{ comment: ['amend-decide-comment-i', t('p.comment')] }} fallback="am-h" testid="amend" />
      {act.error?.code === 'EXCEPTION_REQUIRED' && <p className="no-print"><Link to="/controls/exceptions" className="st-tab">{t('o.raiseException')}</Link></p>}
      <Region label={t('o.changes')} testid="amend-changes-region"><table className="data-table" data-testid="amend-changes"><caption>{t('o.changes')}</caption><thead><tr><th scope="col">{t('o.line')}</th><th scope="col">{t('o.field')}</th><th scope="col">{t('o.before')}</th><th scope="col">{t('o.after')}</th></tr></thead><tbody>{a.changes.map((c, i) => <tr key={i} data-testid="amend-change"><th scope="row">{c.lineNo ?? t('o.header')}</th><td>{c.field}</td><td>{String(c.before ?? '—')}</td><td><strong>{String(c.after ?? '—')}</strong></td></tr>)}</tbody></table></Region>
      {a.before && a.after && <Region label={t('o.linesCompared')} testid="amend-lines-region"><table className="data-table" data-testid="amend-lines"><caption>{t('o.linesCompared')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('o.item')}</th><th scope="col" className="num">{t('o.qtyBefore')}</th><th scope="col" className="num">{t('o.qtyAfter')}</th><th scope="col" className="num">{t('o.rateBefore')}</th><th scope="col" className="num">{t('o.rateAfter')}</th><th scope="col" className="num">{t('o.amountBefore')}</th><th scope="col" className="num">{t('o.amountAfter')}</th></tr></thead>
        <tbody>{after.map((l, i) => { const b = before[i]; return <tr key={l.id} data-testid="amend-line-row"><td>{l.lineNo}</td><th scope="row">{l.description}</th><td className="num">{fmtQty(b.qty)}</td><td className="num">{fmtQty(l.qty)}</td><td className="num">{fmtRs(b.rate)}</td><td className="num">{fmtRs(l.rate)}</td><td className="num">{fmtRs(b.amount)}</td><td className="num">{fmtRs(l.amount)}</td></tr>; })}</tbody>
        <tfoot><tr><th scope="row" colSpan={6}>{t('cls.total')}</th><td className="num" data-testid="amend-sum-before">{fmtRs(sum(before))}</td><td className="num" data-testid="amend-sum-after">{fmtRs(sum(after))}</td></tr></tfoot></table></Region>}
      <div className="pr-actions pr-big no-print">
        {a.can.submit && <Act t={t} act={act} k="submit" primary label={t('o.submitAmend')} onClick={submit} testid="amend-submit" />}
        {a.can.discard && <Act t={t} act={act} k="discard" label={t('o.discard')} onClick={() => act.reason('discard')} testid="amend-discard" />}
        {a.can.withdraw && <Act t={t} act={act} k="withdraw" label={t('o.withdraw')} onClick={() => act.reason('withdraw')} testid="amend-withdraw" />}
      </div>
      <Why t={t} act={act} send={send} testid="amend-reason-panel" titles={{ discard: t('o.discard'), withdraw: t('o.withdraw') }} />
      {a.taskId && <Decide t={t} act={act} taskId={a.taskId} testid="amend-decide" />}
    </div>
  );
}

function Form({ t, po }) {
  const [reason, setReason] = useState(''); const [ch, setCh] = useState({}); const [terms, setTerms] = useState({});
  const act = useAct('proc'); const { error } = act;
  const set = (id, k, v) => setCh({ ...ch, [id]: { ...(ch[id] ?? {}), [k]: v } });
  const go = async (ev) => {
    ev.preventDefault();
    const changed = Object.fromEntries(po.lines.map((l) => { const c = ch[l.id] ?? {}; return [l.id, { qty: c.qty, rate: c.rate, discountPct: c.discountPct, dueDate: c.dueDate && c.dueDate !== l.schedule[0]?.dueDate ? c.dueDate : '' }]; }));
    const found = checkPoAmend(reason, changed, po.lines, { termsChanged: Object.keys(terms).length > 0 });
    if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const lines = po.lines.map((l) => { const c = ch[l.id] ?? {}; const o = { lineId: l.id }; if (c.qty !== undefined && c.qty !== '' && Number(c.qty) !== l.qty) o.qty = Number(c.qty); if (c.rate !== undefined && c.rate !== '' && Number(c.rate) !== l.rate) o.rate = Number(c.rate); if (c.discountPct !== undefined && c.discountPct !== '' && Number(c.discountPct) !== l.discountPct) o.discountPct = Number(c.discountPct); if (c.dueDate && c.dueDate !== l.schedule[0]?.dueDate) o.schedule = [{ dueDate: c.dueDate, qty: o.qty ?? l.qty }]; return o; }).filter((o) => Object.keys(o).length > 1);
    const d = await act.run('compare', () => pc.poAct(po.id, 'amend', { reason: reason.trim(), lines, ...(Object.keys(terms).length ? { terms } : {}) }), null);
    if (d) navigateTo(`/proc/po-amend?id=${po.id}&aid=${d.id}`);
  };
  const fieldOf = { reason: ['amend-reason-i', t('o.reason')], 'terms.paymentTerms': ['amend-payment-i', t('o.payment')], lines: [`amend-qty-${po.lines[0]?.id}`, t('o.whatChanges')] };
  po.lines.forEach((l, i) => { for (const [k, id, lab] of [['qty', 'qty', 'o.qty'], ['rate', 'rate', 'o.rate'], ['discountPct', 'disc', 'o.discount'], ['schedule', 'date', 'o.dueDate']]) { fieldOf[`lines.${l.id}.${k}`] = [`amend-${id}-${l.id}`, `${l.lineNo}. ${l.description}: ${t(lab)}`]; fieldOf[`lines.${i}.${k}`] = fieldOf[`lines.${l.id}.${k}`]; } });
  return (
    <form className="mdm-panel pr-form" onSubmit={go} noValidate data-testid="amend-form" aria-labelledby="amend-form-h"><h2 id="amend-form-h">{t('o.whatChanges')}</h2><p className="muted">{t('o.amendHelp')}</p>
      <Summary t={t} error={error} fieldOf={fieldOf} fallback="amend-compare-go" testid="amend-error" />
      {po.lines.map((l) => <fieldset key={l.id} className="mdm-panel pr-line" data-testid="amend-line"><legend>{l.lineNo}. {l.description}</legend><p className="muted small">{fmtQty(l.qty)} {l.uom}{po.canSeeRates ? ` · ${fmtRs(l.rate)}` : ''} · {t('o.received')} {fmtQty(l.receivedQty)}</p>
        <div className="form-grid">
          <Field label={`${t('o.qty')} (${l.uom})`} name={`lines.${l.id}.qty`} error={error}><input id={`amend-qty-${l.id}`} type="number" inputMode="decimal" min={l.receivedQty} step="0.001" placeholder={String(l.qty)} value={ch[l.id]?.qty ?? ''} onChange={(ev) => set(l.id, 'qty', ev.target.value)} data-testid="amend-qty" /></Field>
          {po.canSeeRates && <Field label={`${t('o.rate')} (₹)`} name={`lines.${l.id}.rate`} error={error}><input id={`amend-rate-${l.id}`} type="number" inputMode="decimal" min="0" step="0.01" placeholder={String(l.rate)} value={ch[l.id]?.rate ?? ''} onChange={(ev) => set(l.id, 'rate', ev.target.value)} data-testid="amend-rate" /></Field>}
          <Field label={`${t('o.discount')} (%)`} name={`lines.${l.id}.discountPct`} error={error}><input id={`amend-disc-${l.id}`} type="number" inputMode="decimal" min="0" max="100" step="0.01" placeholder={String(l.discountPct)} value={ch[l.id]?.discountPct ?? ''} onChange={(ev) => set(l.id, 'discountPct', ev.target.value)} data-testid="amend-discount" /></Field>
          <Field label={t('o.dueDate')} name={`lines.${l.id}.schedule`} error={error}><input id={`amend-date-${l.id}`} type="date" value={ch[l.id]?.dueDate ?? l.schedule[0]?.dueDate ?? ''} onChange={(ev) => set(l.id, 'dueDate', ev.target.value)} data-testid="amend-date" /></Field></div></fieldset>)}
      <div className="form-grid"><Field label={t('o.payment')} name="terms.paymentTerms" error={error}><input id="amend-payment-i" defaultValue={po.terms.paymentTerms ?? ''} maxLength={500} onChange={(ev) => setTerms({ ...terms, paymentTerms: ev.target.value })} data-testid="amend-payment" /></Field>
        <Field label={t('o.reason')} name="reason" error={error} hint={t('check.reason5')}><input id="amend-reason-i" value={reason} maxLength={1000} onChange={(ev) => setReason(ev.target.value)} data-testid="amend-reason" /></Field></div>
      <div className="pr-actions pr-big"><button type="submit" id="amend-compare-go" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'compare'} data-testid="amend-compare-go">{act.busy === 'compare' ? t('cls.working') : t('o.compare')}</button></div></form>
  );
}

export default function PoAmendPage() {
  const t = useT('proc'); usePageTitle(t('o.amendTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const aid = Number(sp.get('aid')) || null;
  const pq = useQuery({ queryKey: ['proc', 'po', id], queryFn: () => pc.po(id), enabled: Boolean(id), retry: false });
  const aq = useQuery({ queryKey: ['proc', 'po-amend', id, aid], queryFn: () => pc.amend(id, aid), enabled: Boolean(id && aid), retry: false });
  if (!id) return <section className="hr-cls bd-pages" aria-labelledby="am-h" data-testid="proc-po-amend"><PageHeader id="am-h" title={t('o.amendTitle')} subtitle={t('o.pickOrder')} /><Related t={t} links={[{ to: '/proc/purchase-orders', text: t('o.title'), testid: 'amend-to-pos' }]} /></section>;
  if (pq.error?.status === 403 || aq.error?.status === 403) return <NoPermission what={t('o.amendTitle')} permission="proc.purchase_order.amend" />;
  if (pq.isPending || (aid && aq.isPending)) return <Skeleton label={t('o.amendTitle')} rows={4} />;
  if (pq.isError) return <ErrorState error={pq.error} onRetry={pq.refetch} />; if (aq.isError) return <ErrorState error={aq.error} onRetry={aq.refetch} />;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="am-h" data-testid="proc-po-amend">
      {aid ? <Compare key={aid} t={t} a={aq.data} query={aq} /> : <>
        <PageHeader id="am-h" title={<>{t('o.amendTitle')}: {pq.data.docNo}</>} subtitle={`${pq.data.vendor} · ${fmtDate(pq.data.date)}`} />
        <Related t={t} links={[{ to: `/proc/purchase-orders?id=${id}`, text: t('o.back'), testid: 'amend-back' }]} />
        <AsOf query={pq} t={t} testid="amend-po-asof" />
        {pq.data.can.amend ? <Form t={t} po={pq.data} /> : <p className="mdm-banner" role="status" data-testid="amend-none">{t('o.noAmend')}</p>}</>}
    </section>
  );
}
