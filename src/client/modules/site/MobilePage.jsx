import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { CHECK_TONE, WA_TONE, fmtDate, fmtQty, st, today } from './api.js';
import { checkDecision } from './checks.js';
import { CloseForm } from './WasPage.jsx';
import { AsOf, FormSummary, useAct, writeParam } from '../bd/cls.js';
import { useSearch } from './parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Approve WA / Close WA (part 14.01, FR-04) on a phone: large buttons, few words to type. What waits for my approval (with its checks), and the approved WAs of the day I can close
// with the quantity done (the DPR quantity filled in) and what was used. Approval goes through the workflow engine's own task, so the chain cannot be bypassed.
// P388: the day in the address; read in India time with Refresh (and every minute); approving asked first and returning or rejecting checked for a reason of 5 or more in a summary linked to the
// comment, each with a working label on the button pressed; the close form checked and asked first (see CloseForm); each card a labelled region with its buttons named by the WA; the large buttons
// and the column width through classes; the offline state said. The approval chain, the checks and who may approve or close stay the server's.
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function Approve({ t, w, onDone }) {
  const [comment, setComment] = useState(''); const act = useAct('site'); const { error, busy } = act;
  const cid = `mb-comment-${w.taskId}`;
  const decide = async (action) => {
    const b = checkDecision(action, comment); if (Object.keys(b).length) { act.setError({ form: t('cls.fixFirst'), fields: { comment: t('mb.sayWhy') } }); return; }
    if (action === 'approve' && !act.ask(t('mb.approveAsk', { w: w.waNo }))) return;
    if (await act.run(action, () => st.decide(w.taskId, action, comment.trim() || null), null)) onDone(t(`mb.done.${action}`, { w: w.waNo }));
  };
  const label = (key, text) => (busy === key ? t('cls.working') : text);
  return (
    <li className="mdm-panel st-mobile-card" data-testid="mb-approve" data-wa={w.waNo} aria-labelledby={`mb-a-${w.taskId}`}>
      <h3 id={`mb-a-${w.taskId}`}><Link to={`/site/work-authorisations?id=${w.id}`}>{w.waNo}</Link> <StatusBadge status={WA_TONE[w.status]} label={t(`wst.${w.status}`)} /></h3>
      <p><strong>{w.activity}</strong> · {fmtQty(w.plannedQty)} {w.uom ?? ''}</p>
      <p className="muted">{w.siteCode} · {w.workFront ?? '—'} · {fmtDate(w.planDate)} {w.startTime}–{w.endTime} · {w.supervisor}{w.emergency ? ` · ${t('wa.emergency')}: ${w.emergencyReason}` : ''}</p>
      <ul className="st-plain" aria-label={t('wa.checks')}>{w.checks.filter((c) => c.result !== 'NA').map((c) => <li key={c.code}><StatusBadge status={CHECK_TONE[c.result]} label={t(`ck.${c.code}`)} /> <span className="muted">{c.message}</span></li>)}</ul>
      <p className="muted">{w.resources.map((r) => `${r.label} ${fmtQty(r.plannedQty)} ${r.uom}`).join(' · ')}</p>
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([, m]) => [cid, t('mb.comment'), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="mb-error" />
      <Field label={t('mb.comment')} name="comment" error={error}><input id={cid} value={comment} aria-invalid={Boolean(error?.fields?.comment)} onChange={(e) => setComment(e.target.value)} maxLength={500} data-testid="mb-comment" /></Field>
      <div className="actions-row st-big">
        <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'approve'} onClick={() => decide('approve')} aria-label={t('mb.approveOf', { w: w.waNo })} data-testid="mb-approve-btn">{label('approve', t('mb.approve'))}</button>
        <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'return'} onClick={() => decide('return')} aria-label={t('mb.returnOf', { w: w.waNo })} data-testid="mb-return-btn">{label('return', t('mb.return'))}</button>
        <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'reject'} onClick={() => decide('reject')} aria-label={t('mb.rejectOf', { w: w.waNo })} data-testid="mb-reject-btn">{label('reject', t('mb.reject'))}</button>
      </div>
    </li>
  );
}

export default function MobilePage() {
  const t = useT('site'); usePageTitle(t('mb.title'));
  const sp = useSearch(); const qc = useQueryClient(); const [date, setDate] = useState(DAY.test(sp.get('date') ?? '') ? sp.get('date') : today()); const [open, setOpen] = useState(null); const [note, setNote] = useState(null);
  const online = typeof navigator === 'undefined' || navigator.onLine !== false;
  const q = useQuery({ queryKey: ['site', 'mobile', date], queryFn: () => st.mobile(date), retry: false, refetchInterval: 60_000 });
  const done = (msg) => { setNote(msg); setOpen(null); qc.invalidateQueries({ queryKey: ['site'] }); qc.invalidateQueries({ queryKey: ['workflow'] }); };
  const onDate = (v) => { if (!DAY.test(v)) return; setDate(v); writeParam('date', v, today()); };
  if (q.error?.status === 403) return <NoPermission what={t('mb.title')} permission="site.work_authorisation.view" />;
  return (
    <section className="hr-cls bd-pages st-mobile" aria-labelledby="mb-h" data-testid="site-mobile">
      <PageHeader id="mb-h" title={t('mb.title')} />
      {!online && <p className="mdm-banner" role="status" data-testid="mb-offline">{t('mb.offline')}</p>}
      <div className="st-params"><Field label={t('f.date')} name="date"><input id="mb-date" type="date" value={date} onChange={(e) => onDate(e.target.value)} data-testid="mb-date" /></Field></div>
      <AsOf query={q} t={t} testid="mb-asof" />
      {note && <p className="mdm-banner" role="status" data-testid="mb-note">{note}</p>}
      {q.isPending && <Skeleton label={t('mb.title')} rows={4} />}
      {q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      {q.data && (
        <>
          <section aria-labelledby="mb-approve-h"><h2 id="mb-approve-h">{t('mb.toApprove', { n: q.data.toApprove.length })}</h2>
            {q.data.toApprove.length === 0 ? <p className="muted" data-testid="mb-none-approve">{t('mb.noneApprove')}</p> : <ul className="st-plain">{q.data.toApprove.map((w) => <Approve key={w.taskId} t={t} w={w} onDone={done} />)}</ul>}
          </section>
          <section aria-labelledby="mb-close-h"><h2 id="mb-close-h">{t('mb.toClose', { n: q.data.toClose.length })}</h2>
            {q.data.toClose.length === 0 ? <p className="muted" data-testid="mb-none-close">{t('mb.noneClose')}</p> : (
              <ul className="st-plain">{q.data.toClose.map((w) => (
                <li key={w.id} className="mdm-panel st-mobile-card" data-testid="mb-close" data-wa={w.waNo} aria-labelledby={`mb-c-${w.id}`}>
                  <h3 id={`mb-c-${w.id}`}><Link to={`/site/work-authorisations?id=${w.id}`}>{w.waNo}</Link> · {fmtDate(w.planDate)}</h3>
                  <p><strong>{w.activity}</strong> · {t('wa.authorised')} {fmtQty(w.plannedQty)} {w.uom ?? ''}{w.dprQty ? ` · ${t('wa.fromDpr', { q: fmtQty(w.dprQty) })}` : ''}</p>
                  {open === w.id ? <><CloseForm compact t={t} w={w} onDone={() => done(t('mb.done.close', { w: w.waNo }))} /><div className="actions-row st-big"><button type="button" className="btn" onClick={() => setOpen(null)} data-testid="mb-close-cancel">{t('act.close')}</button></div></> : <div className="actions-row st-big"><button type="button" className="btn btn-primary" onClick={() => setOpen(w.id)} aria-expanded={false} aria-label={t('mb.closeOf', { w: w.waNo })} data-testid="mb-close-btn">{t('wa.close')}</button></div>}
                </li>
              ))}</ul>
            )}
          </section>
        </>
      )}
    </section>
  );
}
