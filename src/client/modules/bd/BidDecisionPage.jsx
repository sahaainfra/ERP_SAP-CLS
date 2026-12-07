import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { errorInfo, Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { SCORE_KEYS, inr, tdr } from './api.js';
import { TimelinePanel, useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { checkDecision, scoreOf } from './checks.js';
import { AsOf, FormSummary, ReasonPanel } from './cls.js';

// Bid / No-Bid Evaluation (business development, part 08.02, FR-03): the tender is scored from 1 to 5 on strategic fit, margin, risk, capacity and competition; the weights make a score out of 100 and a recommendation; a decision against it needs reasons.
// A colleague of the estimation team and then the director approve; the approved decision puts the tender in preparation (bid) or stops it (no bid).
// P278: what is wrong (a criterion not scored, a decision against the recommendation without a reason of at least 10 characters, an amendment's reason) is said in a summary before anything is
// sent, each line moving to its field, with the server's refusals, and what was typed stays; the score and the recommendation are worked out as the scores are chosen (the server works them out
// again); sending for approval asks first, naming the score and the decision; withdrawing and cancelling ask their reason on the page; one action at a time, the button saying it is working;
// "Read on …" and the history in India time; a bid capacity not worked out shown as "—", not ₹ 0; the tender and the list links only for a person who may open them; 44 px targets.
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED' };
const blank = () => ({ scores: Object.fromEntries(SCORE_KEYS.map((k) => [k, { score: '', note: '' }])), decision: 'BID', reasons: '' });
const fromDecision = (d) => ({ scores: Object.fromEntries(SCORE_KEYS.map((k) => [k, { score: String(d.scores?.[k]?.score ?? ''), note: d.scores?.[k]?.note ?? '' }])), decision: d.decision, reasons: d.reasons ?? '' });
const payload = (v) => ({ scores: Object.fromEntries(SCORE_KEYS.filter((k) => v.scores[k].score !== '').map((k) => [k, { score: Number(v.scores[k].score), note: v.scores[k].note.trim() || null }])), decision: v.decision, reasons: v.reasons.trim() || null });
const fieldId = (k) => (k.startsWith('scores.') ? `bid-f-${k.slice(7)}` : { decision: 'bid-f-decision', reasons: 'bid-f-reasons', reason: 'bid-f-amend-reason' }[k] ?? `bid-f-${SCORE_KEYS[0]}`);

export default function BidDecisionPage() {
  const t = useT('bd');
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const params = useSearch();
  const id = Number(params.get('id')) || null; const tenderId = Number(params.get('tenderId')) || null;
  const dq = useQuery({ queryKey: ['bd', 'decision', id], queryFn: () => tdr.decision(id), enabled: Boolean(id), retry: false });
  const d = dq.data;
  const tq = useQuery({ queryKey: ['bd', 'tender', d?.tenderId ?? tenderId], queryFn: () => tdr.tender(d?.tenderId ?? tenderId), enabled: Boolean(d?.tenderId ?? tenderId), retry: false });
  const tender = tq.data;
  usePageTitle(d ? d.docNo : t('bid.title'));
  const [v, setV] = useState(blank); const [mode, setMode] = useState(id ? 'view' : 'form'); const [error, setError] = useState(null); const [note, setNote] = useState(null); const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  const [asking, setAsking] = useState(null); const [askError, setAskError] = useState(null);
  useEffect(() => { if (d && mode === 'view') setV(fromDecision(d)); }, [d, mode]);
  if (!id && !tenderId) return <ErrorState error={new Error(t('bid.noTender'))} />;
  if ((id && dq.error?.status === 403) || tq.error?.status === 403) return <NoPermission what={t('bid.title')} permission="bd.bid_decision.view" />;
  if ((id && dq.isPending) || tq.isPending) return <Skeleton label={t('bid.title')} rows={5} />;
  if (dq.isError) return <ErrorState error={dq.error} onRetry={dq.refetch} />;
  if (tq.isError) return <ErrorState error={tq.error} onRetry={tq.refetch} />;
  const weights = d?.weights ?? tender.scoring.weights; const threshold = d?.threshold ?? tender.scoring.threshold;
  const total = scoreOf(v.scores, weights, SCORE_KEYS);
  const recommendation = total == null ? null : total >= threshold ? 'BID' : 'NO_BID';
  /** One action at a time; its result said above the form. Resolves what the server returned (true when it returned nothing), or null. */
  const run = async (key, fn, done, onError = setError) => {
    if (busyRef.current) return null;
    busyRef.current = true; setBusy(key); setNote(null); if (onError === setError) setError(null);
    try { const r = await fn(); if (done) setNote(done); qc.invalidateQueries({ queryKey: ['bd'] }); return r ?? true; } catch (e) { onError(errorInfo(e)); return null; } finally { busyRef.current = false; setBusy(null); }
  };
  const ask = (question) => !busyRef.current && window.confirm(question);
  const editing = mode !== 'view'; const ro = !editing;
  const sendAsk = (score, decision) => t('bid.sendAsk', { no: tender.docNo, score, decision: t(`decision.${decision}`) });
  const save = async (submit) => {
    if (busyRef.current) return;
    const local = checkDecision(v, { keys: SCORE_KEYS, weights, threshold, amend: mode === 'amend', reason });
    if (Object.keys(local).length) { setNote(null); setError({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`check.${m}`, { score: total ?? '—', line: threshold, rec: recommendation ? t(`decision.${recommendation}`) : '' })])) }); return; }
    if (submit && !ask(sendAsk(total, v.decision))) return;
    if (!id) { const r = await run(submit ? 'send' : 'save', () => tdr.createDecision({ tenderId, ...payload(v), submit })); if (r?.id) navigateTo(`/bd/bid-decision?id=${r.id}`, { force: true }); return; }
    if (mode === 'amend') { const r = await run('save', () => tdr.decisionAct(id, 'amend', { ...payload(v), reason, version: d.rowVersion }), t('bid.amended')); if (r) { setMode('view'); setReason(''); } return; }
    const r = await run(submit ? 'send' : 'save', () => tdr.updateDecision(id, { ...payload(v), version: d.rowVersion }), t('act.saved')); if (r) { setMode('view'); if (submit) await run('send', () => tdr.decisionAct(id, 'submit', {}), t('bid.sent')); }
  };
  const ASKS = {
    withdraw: { go: t('act.withdraw'), send: (x) => tdr.decisionAct(id, 'withdraw', { reason: x }), done: t('act.withdrawn') },
    cancel: { go: t('act.cancel'), send: (x) => tdr.decisionAct(id, 'cancel', { reason: x }), done: t('act.cancelled') },
  };
  const a = asking && ASKS[asking];
  const busyLabel = (k, label) => (busy === k ? t('cls.working') : label);
  const labelOf = (k) => (k.startsWith('scores.') ? t(`score.${k.slice(7)}`) : { decision: t('bid.decision'), reasons: t('bid.reasons'), reason: t('act.amendReason') }[k] ?? k);
  const summary = <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [fieldId(k), labelOf(k), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="bid-error" />;
  const canTender = perms.includes('bd.tender.view');
  const close = () => { setError(null); if (id) { setMode('view'); setV(fromDecision(d)); setReason(''); } else navigateTo(canTender ? `/bd/tender?id=${tenderId}` : '/bd/bid-decisions'); };
  return (
    <section aria-labelledby="bid-title-h" data-testid="bid-decision" data-status={d?.status ?? 'NEW'} className="hr-cls bd-pages">
      <header>
        <PageHeader id="bid-title-h" title={<>{d ? d.docNo : t('bid.new')} {d && <StatusBadge status={TONE[d.status]} label={d.statusLabel} />}</>} subtitle={<>{canTender ? <Link to={`/bd/tender?id=${tender.id}`}>{tender.docNo}</Link> : tender.docNo} · {tender.nameOfWork} · {tender.clientName}</>} />
        <dl className="op-figures" data-testid="bid-figures"><div><dt>{t('td.estCost')}</dt><dd>{inr(tender.estCost)}</dd></div><div><dt>{t('td.bidCapacity')}</dt><dd data-testid="bid-capacity" className={tender.bidCapacity != null && tender.bidCapacity < tender.estCost ? 'field-error' : ''}>{tender.bidCapacity == null ? '—' : inr(tender.bidCapacity)}</dd></div><div><dt>{t('bid.score')}</dt><dd data-testid="bid-total">{total == null ? '—' : `${total}/100`}</dd></div><div><dt>{t('bid.recommended')}</dt><dd data-testid="bid-recommendation">{recommendation ? t(`decision.${recommendation}`) : '—'}</dd></div><div><dt>{t('bid.line')}</dt><dd>{threshold}</dd></div></dl>
        <AsOf query={id ? dq : tq} t={t} testid="bid-asof" />
        {!editing && summary}{note && <p className="mdm-banner" role="status" data-testid="bid-note">{note}</p>}
        {d && (
          <div className="actions-row no-print" data-testid="bid-actions">
            {d.can.edit && !editing && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setError(null); setMode('form'); }} data-testid="bid-edit">{t('act.edit')}</button>}
            {d.can.submit && !editing && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (ask(sendAsk(d.totalScore, d.decision))) run('submit', () => tdr.decisionAct(id, 'submit', {}), t('bid.sent')); }} data-testid="bid-submit">{busyLabel('submit', t('bid.send'))}</button>}
            {d.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAskError(null); setAsking('withdraw'); }} data-testid="bid-withdraw">{t('act.withdraw')}</button>}
            {d.can.amend && !editing && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setError(null); setMode('amend'); }} data-testid="bid-amend">{t('act.amend')}</button>}
            {d.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAskError(null); setAsking('cancel'); }} data-testid="bid-cancel">{t('act.cancel')}</button>}
            {d.can.print && <a className="btn" href={`/api/v1/bd/bid-decisions/${id}/print`} target="_blank" rel="noreferrer" data-testid="bid-print">{t('act.print')}</a>}
          </div>)}
        {a && <ReasonPanel title={`${a.go}: ${d.docNo}`} label={t('act.reason')} short={t('act.why')} go={a.go} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={askError?.form}
          onSend={async (x) => Boolean(await run(asking, () => a.send(x), a.done, setAskError))} onClose={() => { setAsking(null); setAskError(null); }} testid="bid-reason" />}
      </header>
      <form className="mdm-panel mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); save(false); }} data-testid="bid-form" aria-label={t('bid.title')}>
        {editing && <div className="hr-full">{summary}</div>}
        {SCORE_KEYS.map((k) => (
          <fieldset key={k} className="mdm-fields" data-testid="bid-criterion" data-key={k}><legend>{t(`score.${k}`)} <span className="muted small">({weights[k]}%)</span></legend>
            <Field label={t('bid.scoreLabel', { what: t(`score.${k}`) })} name={`scores.${k}`} error={error}><select id={`bid-f-${k}`} value={v.scores[k].score} disabled={ro} onChange={(e) => setV({ ...v, scores: { ...v.scores, [k]: { ...v.scores[k], score: e.target.value } } })} data-testid={`bid-${k}`}><option value="">–</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} — {t(`scale.${n}`)}</option>)}</select></Field>
            <Field label={t('bid.noteLabel', { what: t(`score.${k}`) })} name={`${k}Note`} error={error}><input value={v.scores[k].note} readOnly={ro} maxLength={300} onChange={(e) => setV({ ...v, scores: { ...v.scores, [k]: { ...v.scores[k], note: e.target.value } } })} data-testid={`bid-${k}-note`} /></Field>
          </fieldset>))}
        <Field label={t('bid.decision')} name="decision" error={error}><select id="bid-f-decision" value={v.decision} disabled={ro} onChange={(e) => setV({ ...v, decision: e.target.value })} data-testid="bid-decision-select"><option value="BID">{t('decision.BID')}</option><option value="NO_BID">{t('decision.NO_BID')}</option></select></Field>
        {recommendation && recommendation !== v.decision && <p className="muted hr-wide" role="status" data-testid="bid-against">{t('bid.against', { rec: t(`decision.${recommendation}`) })}</p>}
        <Field label={t('bid.reasons')} name="reasons" error={error}><textarea id="bid-f-reasons" rows="3" value={v.reasons} readOnly={ro} maxLength={1000} onChange={(e) => setV({ ...v, reasons: e.target.value })} data-testid="bid-reasons" /></Field>
        {mode === 'amend' && <Field label={t('act.amendReason')} name="reason" error={error}><textarea id="bid-f-amend-reason" rows="2" value={reason} onChange={(e) => setReason(e.target.value)} required data-testid="bid-amend-reason" /></Field>}
        {editing && <div className="actions"><button type="button" className="btn" disabled={Boolean(busy)} onClick={close} data-testid="bid-close">{t('act.close')}</button><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="bid-save">{busyLabel('save', mode === 'amend' ? t('act.saveAmend') : t('act.saveDraft'))}</button>{mode !== 'amend' && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="bid-save-send">{busyLabel('send', t('bid.saveSend'))}</button>}</div>}
      </form>
      {d && d.eligibility && <p className="muted" data-testid="bid-eligibility">{t('el.summary', { passed: d.eligibility.passed, waived: d.eligibility.waived, failed: d.eligibility.failed, pending: d.eligibility.pending })}</p>}
      {d && <TimelinePanel kind={`bid-${id}-${d.rowVersion}`} load={() => tdr.decisionHistory(id)} />}
      {d && d.amendments.length > 0 && <div data-testid="amendments"><h2>{t('lead.amendments')}</h2>{d.amendments.map((am) => <p key={am.no}>#{am.no} · {am.by} · {am.reason} — {t('bid.before', { decision: t(`decision.${am.before.decision}`), score: am.before.totalScore })}</p>)}</div>}
      {perms.includes('bd.bid_decision.view') && <p className="small hr-links" data-testid="bid-links"><Link to="/bd/bid-decisions">{t('bids.title')}</Link>{canTender && <> · <Link to={`/bd/tender?id=${tender.id}`}>{tender.docNo}</Link></>}</p>}
    </section>
  );
}
