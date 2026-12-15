import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { perf } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import FormSummary from './FormSummary.jsx';
import HistoryList from './HistoryList.jsx';
import ReasonPanel from './ReasonPanel.jsx';
import './hr-pages.css';

// Appraisal Review (HR, part 07.11, FR-05): one review of one person in one cycle, in its stages: the person writes their self-review (a rating of 1 to 5 and what they did), the manager reviews, HR calibrates (a rating that differs from the
// manager's carries its reason) and writes the development plan, then the final rating is approved by the manager, the skip-level reviewer and the HR manager (the director too for senior grades). The KPI and goal scores are shown beside the rating,
// never instead of it. Before approval the person does not see what the manager and HR wrote. After approval HR issues the appraisal letter and the person downloads it.
// P243: what is wrong with a rating is said in a summary before anything is sent (each line moves to its field), with the server's refusals, and what was typed stays; sending for approval and
// issuing the letter ask first; sending back, withdrawing and cancelling ask their reason on the page; one action at a time; the history in India time; "Read on …" with Refresh.
const TONE = { DRAFT: 'IN_REVIEW', SUBMITTED: 'IN_REVIEW', APPROVED: 'COMPLETED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED' };
const STAGES = ['SELF', 'MANAGER', 'CALIBRATION', 'FINAL', 'DONE'];
const IDS = { rating: 'rv-f-rating', comments: 'rv-f-comments', reason: 'rv-f-reason', developmentPlan: 'rv-f-plan' };
const REASON_ACTS = { 'send-back': ['rv.sendBack', 'rv.backed'], withdraw: ['act.withdraw', 'rv.withdrawn'], cancel: ['act.cancel', 'rv.cancelled'] };
/**
 * What is wrong with a review form before it is sent. `kind` is self, manager or calibrate; `managerRating` is the manager's rating (a calibrated rating that differs needs its reason).
 * Returns { field: code }.
 */
export function checkReview(kind, f, managerRating = null) {
  const out = {};
  const r = Number(f.rating);
  if (!Number.isInteger(r) || r < 1 || r > 5) out.rating = 'rating';
  if (kind === 'calibrate') {
    if ((f.plan ?? '').trim().length < 5) out.developmentPlan = 'plan';
    if (!out.rating && managerRating != null && r !== managerRating && (f.reason ?? '').trim().length < 5) out.reason = 'reason';
  } else if ((f.comments ?? '').trim().length < 5) out.comments = 'comments';
  return out;
}
export default function ReviewPage() {
  const t = useT('prf');
  const qc = useQueryClient();
  const id = Number(new URLSearchParams(window.location.search).get('id')) || null;
  const q = useQuery({ queryKey: ['perf', 'review', id], queryFn: () => perf.review(id), enabled: Boolean(id), retry: false });
  const h = useQuery({ queryKey: ['perf', 'history', id], queryFn: () => perf.history(id), enabled: Boolean(id) && q.isSuccess, retry: false });
  const [f, setF] = useState({ rating: '', comments: '', reason: '', plan: '' }); const [error, setError] = useState(null); const [rowError, setRowError] = useState(null); const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(null); const busyRef = useRef(false); const [mode, setMode] = useState(null);
  const r = q.data;
  usePageTitle(r ? `${r.docNo} ${r.employee}` : t('rv.title'));
  if (!id) return <ErrorState error={new Error(t('rv.noId'))} />;
  if (q.error?.status === 403) return <NoPermission what={t('rv.title')} permission="hr.review.view" />;
  if (q.isPending) return <Skeleton label={t('rv.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const refresh = () => qc.invalidateQueries({ queryKey: ['perf'] });
  const labels = { rating: t('rv.rating'), comments: t('rv.comments'), reason: t('rv.calibrationReason'), developmentPlan: t('rv.plan') };
  /** One action at a time; resolves true when the server took it. */
  const act = async (key, fn, done, onError = setRowError) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(key); setRowError(null); setNote(null);
    try { await fn(); if (done) setNote(done); refresh(); return true; } catch (e) { onError(errorInfo(e)); return false; } finally { busyRef.current = false; setBusy(null); }
  };
  const sendForm = async (kind, e) => {
    e.preventDefault();
    if (busyRef.current) return;
    const local = checkReview(kind, f, r.managerRating ?? null);
    if (Object.keys(local).length) { setNote(null); setError({ form: t('rv.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`rv.check.${m}`)])) }); return; }
    setError(null);
    const body = kind === 'calibrate' ? { rating: Number(f.rating), reason: f.reason.trim() || null, developmentPlan: f.plan.trim() } : { rating: Number(f.rating), comments: f.comments.trim() };
    if (await act(kind, () => perf.reviewAct(id, kind, body), t(kind === 'calibrate' ? 'rv.calibrated' : 'rv.sent'), setError)) setF({ rating: '', comments: '', reason: '', plan: '' });
  };
  const ratings = [1, 2, 3, 4, 5];
  const select = (testid) => <select id={IDS.rating} value={f.rating} onChange={(e) => setF({ ...f, rating: e.target.value })} required data-testid={testid}><option value="">{t('s.pick')}</option>{ratings.map((n) => <option key={n} value={n}>{n} · {t(`rating.${n}`)}</option>)}</select>;
  const summary = <div className="hr-full" data-testid="rv-error-summary"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.rating, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="rv-summary" /></div>;
  const sendLabel = (key, label) => (busy === key ? t('goal.working') : label);
  const commentsForm = (kind, title, testid, sendId) => (
    <form className="mdm-panel mdm-fields" noValidate aria-label={title} data-testid={testid} onSubmit={(e) => sendForm(kind, e)}>
      <h3>{title}</h3>
      {summary}
      <Field label={labels.rating} name="rating" error={error}>{select('rv-rating')}</Field>
      <Field label={labels.comments} name="comments" error={error}><textarea id={IDS.comments} rows="4" value={f.comments} onChange={(e) => setF({ ...f, comments: e.target.value })} required data-testid="rv-comments" /></Field>
      <ActionBar><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === kind} data-testid={sendId}><Truncate text={sendLabel(kind, t('act.send'))} /></button></ActionBar>
    </form>
  );
  return (
    <section aria-labelledby="rv-title" data-testid="review" data-status={r.status} data-stage={r.stage} className="hr-cls hr-workspace">
      <PageHeader id="rv-title" title={<>{r.employee} <StatusBadge status={TONE[r.status]} label={t(`rv.st.${r.status}`)} /></>} subtitle={<>{r.docNo} · {r.code}{r.designation ? ` · ${r.designation}` : ''} · {r.cycle}{r.band === 'SENIOR' ? ` · ${t('rv.senior')}` : ''}</>} />
      <AsOf query={q} t={t} testid="rv-asof" />
      <ol className="prf-stages" aria-label={t('rv.stages')}>{STAGES.map((s) => <li key={s} aria-current={s === r.stage ? 'step' : undefined} className={STAGES.indexOf(s) < STAGES.indexOf(r.stage) ? 'prf-done' : ''}>{t(`stage.${s}`)}</li>)}</ol>
      {rowError?.form && !mode && <p className="field-error" role="alert" data-testid="rv-error">{rowError.form}{rowError.fields ? ` ${Object.values(rowError.fields).join('; ')}` : ''}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="rv-note">{note}</p>}
      <dl className="op-figures" data-testid="rv-scores">
        <div><dt><Truncate text={t('my.kpiScore')} lines={2} /></dt><dd data-testid="rv-kpi">{r.kpiScore ?? '—'}</dd></div><div><dt><Truncate text={t('my.goalScore')} lines={2} /></dt><dd data-testid="rv-goal-score">{r.goalScore == null ? '—' : `${r.goalScore}%`}</dd></div>
        <div><dt><Truncate text={t('rv.self')} lines={2} /></dt><dd data-testid="rv-self-rating">{r.selfRating ?? '—'}</dd></div><div><dt><Truncate text={t('rv.manager')} lines={2} /></dt><dd data-testid="rv-manager-rating">{r.hidden ? t('rv.hidden') : r.managerRating ?? '—'}</dd></div>
        <div><dt><Truncate text={t('rv.final')} lines={2} /></dt><dd data-testid="rv-final">{r.finalRating ? `${r.finalRating} · ${t(`rating.${r.finalRating}`)}` : r.hidden ? t('rv.hidden') : '—'}</dd></div>
      </dl>
      <h2><Truncate text={t('my.kpis')} lines={2} /></h2>
      {r.kpis.length === 0 ? <p className="muted">{t('my.noKpis')}</p> : <ul className="mdm-list" data-testid="rv-kpis">{r.kpis.map((k) => <li key={k.code}>{k.name}: {k.avgScore ?? '—'} <span className="muted small">({t('my.target')} {k.target}, {t('my.weight')} {k.weight}%)</span></li>)}</ul>}
      {r.openDisputes > 0 && <p className="field-error" data-testid="rv-disputes">{t('rv.openDisputes', { n: r.openDisputes })}</p>}
      <h2><Truncate text={t('goal.title')} lines={2} /></h2>
      {r.goals.length === 0 ? <p className="muted">{t('rv.noAgreedGoals')}</p> : <ul className="mdm-list" data-testid="rv-goals">{r.goals.map((g) => <li key={g.id}>{g.title} · {g.weight}% · {g.progress}%</li>)}</ul>}
      {r.feedback.length > 0 && <><h2><Truncate text={t('fb.title')} lines={2} /></h2><ul className="mdm-list">{r.feedback.map((x, i) => <li key={i}><span className="muted small">{t(`fb.kind.${x.kind}`)}</span> {x.body}</li>)}</ul></>}
      {r.selfComments && <><h2><Truncate text={t('rv.self')} lines={2} /></h2><p data-testid="rv-self-comments">{r.selfComments}</p></>}
      {r.managerComments && <><h2><Truncate text={t('rv.manager')} lines={2} /></h2><p data-testid="rv-manager-comments">{r.managerComments}</p></>}
      {r.calibrationReason && <p className="muted">{t('rv.calibrationReason')}: {r.calibrationReason}</p>}
      {r.developmentPlan && <><h2><Truncate text={t('rv.plan')} lines={2} /></h2><p data-testid="rv-plan">{r.developmentPlan}</p></>}
      {r.can.self && commentsForm('self', t('rv.selfForm'), 'rv-self-form', 'rv-self-send')}
      {r.can.manager && commentsForm('manager', t('rv.managerForm'), 'rv-manager-form', 'rv-manager-send')}
      {r.can.calibrate && (
        <form className="mdm-panel mdm-fields" noValidate aria-label={t('rv.calibrateForm')} data-testid="rv-calibrate-form" onSubmit={(e) => sendForm('calibrate', e)}>
          <h3><Truncate text={t('rv.calibrateForm')} lines={2} /></h3>
          {summary}
          <Field label={t('rv.finalRating')} name="rating" error={error} hint={r.managerRating ? t('rv.managerGave', { n: r.managerRating }) : undefined}>{select('rv-cal-rating')}</Field>
          <Field label={labels.reason} name="reason" error={error} hint={t('rv.reasonHint')}><textarea id={IDS.reason} rows="2" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} data-testid="rv-reason" /></Field>
          <Field label={labels.developmentPlan} name="developmentPlan" error={error}><textarea id={IDS.developmentPlan} rows="3" value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })} required data-testid="rv-plan-input" /></Field>
          <ActionBar><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'calibrate'} data-testid="rv-calibrate-save"><Truncate text={sendLabel('calibrate', t('act.save'))} /></button></ActionBar>
        </form>
      )}
      {mode && (
        <ReasonPanel title={t(REASON_ACTS[mode][0])} label={t('rv.why')} short={t('rv.reasonShort')} go={t(REASON_ACTS[mode][0])} working={t('goal.working')} close={t('act.close')} busy={Boolean(busy)} error={rowError?.form}
          onSend={(why) => act(mode, () => perf.reviewAct(id, mode, { reason: why }), t(REASON_ACTS[mode][1]))} onClose={() => { setMode(null); setRowError(null); }} testid="rv-reason-panel" />
      )}
      <div className="actions-row no-print" data-testid="rv-actions">
        {r.can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (window.confirm(t('rv.submitAsk', { rating: r.finalRating ?? '—' }))) act('submit', () => perf.reviewAct(id, 'submit'), t('rv.submitted')); }} data-testid="rv-submit"><Truncate text={sendLabel('submit', t('rv.submit'))} /></button>}
        {r.can.sendBack && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setRowError(null); setMode('send-back'); }} data-testid="rv-send-back"><Truncate text={t('rv.sendBack')} /></button>}
        {r.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setRowError(null); setMode('withdraw'); }} data-testid="rv-withdraw"><Truncate text={t('act.withdraw')} /></button>}
        {r.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setRowError(null); setMode('cancel'); }} data-testid="rv-cancel"><Truncate text={t('act.cancel')} /></button>}
        {r.can.letter && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'letter'} onClick={() => { if (window.confirm(t('rv.letterAsk'))) act('letter', () => perf.reviewAct(id, 'letter'), t('rv.letterIssued')); }} data-testid="rv-letter"><Truncate text={sendLabel('letter', t('rv.letter'))} /></button>}
        {r.can.download && <a className="btn" href={`/api/v1/hr/reviews/${id}/letter`} target="_blank" rel="noreferrer" data-testid="rv-download"><Truncate text={t('rv.download')} /></a>}
        {r.can.print && <a className="btn" href={`/api/v1/hr/reviews/${id}/print`} target="_blank" rel="noreferrer" data-testid="rv-print"><Truncate text={t('cal.print')} /></a>}
      </div>
      {h.isPending && <Skeleton rows={2} />}
      {h.isError && h.error?.status !== 403 && <ErrorState error={h.error} onRetry={h.refetch} />}
      <HistoryList data={h.data} title={t('ses.history')} testid="rv-history" />
      <p className="small hr-links"><Link to="/performance"><Truncate text={t('my.title')} /></Link> · <Link to="/performance/reviews"><Truncate text={t('rvl.title')} /></Link></p>
    </section>
  );
}
