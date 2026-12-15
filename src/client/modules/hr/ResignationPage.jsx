import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { dayIST, ext } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import FormSummary from './FormSummary.jsx';
import ReasonPanel from './ReasonPanel.jsx';
import './hr-pages.css';

// Resignation (HR, part 07.13, FR-01, self-service): the employee states the reason and the day they would like to leave; the page shows the notice of the policy (shorter on probation) and the last working day it gives, and asks for a waiver or
// a buyout when the day asked for is earlier. The manager and the HR manager accept it. Afterwards the page tracks the resignation: the last working day, the clearance of each department, the exit interview the employee can fill, and the letters.
// P254: what is wrong with the resignation is said in a summary before anything is sent (each line moves to its field), with the server's refusals, and what was typed stays; sending asks first (it
// starts the notice) and cannot be pressed twice; a day earlier than the notice needs a waiver or a buyout chosen; a last day the server cannot work out is said; withdrawing asks its reason on the
// page; the exit interview is checked the same way; "Read on …" (India time) with Refresh.
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'ACTIVE', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED', SETTLED: 'COMPLETED' };
const CTONE = { PENDING: 'IN_REVIEW', CLEARED: 'COMPLETED', WAIVED: 'AT_RISK', CANCELLED: 'CANCELLED' };
const REASONS = ['BETTER_OPPORTUNITY', 'PERSONAL', 'RELOCATION', 'HIGHER_STUDIES', 'HEALTH', 'RETIREMENT', 'OTHER'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const IDS = { reasonCode: 'rs-f-code', reason: 'rs-f-reason', submittedOn: 'rs-f-on', requestedLwd: 'rs-f-lwd', earlyMode: 'rs-f-early' };
const IV_IDS = { rating: 'iv-f-rating', likedMost: 'iv-f-liked', improve: 'iv-f-improve', wouldRejoin: 'iv-f-rejoin' };
/** What is wrong with a resignation before it is sent (the server's rules): a reason of at least 5 characters, the day it is given (not ahead of today), a last day not before it, and for a day
 * earlier than the notice gives a waiver or a buyout. `shortDays` comes from the server's preview. Returns { field: code }. */
export function checkResignation(v, shortDays = 0, today = dayIST(0)) {
  const out = {};
  if ((v.reason ?? '').trim().length < 5) out.reason = 'reason';
  if (!DAY.test(v.submittedOn ?? '')) out.submittedOn = 'date';
  else if (v.submittedOn > today) out.submittedOn = 'future';
  if (v.requestedLwd && (!DAY.test(v.requestedLwd) || (!out.submittedOn && v.requestedLwd < v.submittedOn))) out.requestedLwd = 'order';
  if (shortDays > 0 && !['WAIVER', 'BUYOUT'].includes(v.earlyMode)) out.earlyMode = 'early';
  return out;
}
/** What is wrong with an exit interview before it is saved: a rating from 1 to 5. */
export const checkInterview = (iv) => (/^[1-5]$/.test(String(iv.rating ?? '')) ? {} : { rating: 'rating' });
export default function ResignationPage() {
  const t = useT('sep');
  usePageTitle(t('resign.title'));
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const q = useQuery({ queryKey: ['ext', 'mine'], queryFn: ext.mine, retry: false });
  const [v, setV] = useState({ reasonCode: 'BETTER_OPPORTUNITY', reason: '', submittedOn: dayIST(0), requestedLwd: '', earlyMode: 'NONE' });
  const [pv, setPv] = useState(null); const [pvError, setPvError] = useState(null);
  const [error, setError] = useState(null); const [ivError, setIvError] = useState(null); const [rowError, setRowError] = useState(null); const [note, setNote] = useState(null);
  const [iv, setIv] = useState({ rating: '', likedMost: '', improve: '', wouldRejoin: '' });
  const [busy, setBusy] = useState(null); const busyRef = useRef(false); const [withdrawing, setWithdrawing] = useState(false);
  useEffect(() => {
    if (!DAY.test(v.submittedOn) || (v.requestedLwd && !DAY.test(v.requestedLwd))) return undefined;
    const timer = setTimeout(async () => { try { setPv(await ext.preview({ type: 'RESIGNATION', submittedOn: v.submittedOn, requestedLwd: v.requestedLwd || null, earlyMode: v.earlyMode })); setPvError(null); } catch (e) { setPv(null); setPvError(errorInfo(e).form ?? null); } }, 300);
    return () => clearTimeout(timer);
  }, [v.submittedOn, v.requestedLwd, v.earlyMode]);
  if (q.error?.status === 403) return <NoPermission what={t('resign.title')} permission="hr.separation.create" />;
  if (q.isPending) return <Skeleton label={t('resign.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const s = d.separation;
  /** One action at a time; its result said above. Resolves true when the server took it. */
  const run = async (key, fn, done, onError = setRowError) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(key); setNote(null); setRowError(null);
    try { await fn(); setNote(done); qc.invalidateQueries({ queryKey: ['ext'] }); return true; } catch (e) { onError(errorInfo(e)); return false; } finally { busyRef.current = false; setBusy(null); }
  };
  const labels = { reasonCode: t('resign.reasonCode'), reason: t('resign.reason'), submittedOn: t('resign.submittedOn'), requestedLwd: t('resign.lwd'), earlyMode: t('resign.earlyLabel') };
  const ivLabels = { rating: t('iv.rating'), likedMost: t('iv.liked'), improve: t('iv.improve'), wouldRejoin: t('iv.rejoin') };
  const send = (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    setNote(null);
    const local = checkResignation(v, pv?.shortDays ?? 0);
    if (Object.keys(local).length) { setError({ form: t('resign.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`resign.check.${m}`)])) }); return; }
    if (!window.confirm(t('resign.sendAsk', { date: pv?.lastWorkingDay ?? v.requestedLwd ?? '—' }))) return;
    setError(null);
    run('send', () => ext.createSeparation({ type: 'RESIGNATION', reasonCode: v.reasonCode, reason: v.reason.trim(), submittedOn: v.submittedOn, requestedLwd: v.requestedLwd || null, earlyMode: v.earlyMode, submit: true }), t('resign.sent'), setError);
  };
  const saveInterview = (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    const local = checkInterview(iv);
    if (Object.keys(local).length) { setIvError({ form: t('iv.fixFirst'), fields: { rating: t('iv.check.rating') } }); return; }
    setIvError(null);
    run('interview', () => ext.interview(s.id, { rating: Number(iv.rating), wouldRejoin: iv.wouldRejoin === '' ? undefined : iv.wouldRejoin === 'yes', reasonCode: s.reasonCode, responses: { likedMost: iv.likedMost || null, improve: iv.improve || null } }), t('iv.saved'), setIvError);
  };
  const summary = (err, ids, lbls, testid) => <div className="hr-full" data-testid={`${testid}-wrap`}><FormSummary title={err?.form ?? ''} items={Object.entries(err?.fields ?? {}).map(([k, m]) => [ids[k] ?? Object.values(ids)[0], lbls[k] ?? k, m])} correlationId={err?.correlationId} correlationLabel={t('cls.correlationId')} testid={testid} /></div>;
  return (
    <section aria-labelledby="rs-title" data-testid="resignation" data-status={s?.status ?? 'NONE'} className="hr-cls hr-workspace">
      <PageHeader id="rs-title" title={t('resign.title')} />
      <p className="muted" data-testid="rs-policy">{d.employee.name} · {t('resign.joined', { date: d.employee.doj })} · {d.employee.confirmed ? t('resign.confirmed') : t('resign.probation')} · {t('resign.notice', { n: d.employee.noticeDays })}</p>
      <AsOf query={q} t={t} testid="rs-asof" />
      {rowError?.form && !withdrawing && <p className="field-error" role="alert" data-testid="rs-error">{rowError.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="rs-note">{note}</p>}
      {!s ? (
        <form className="mdm-panel mdm-fields" noValidate onSubmit={send} data-testid="rs-form" aria-label={t('resign.title')}>
          {summary(error, IDS, labels, 'rs-summary')}
          <Field label={labels.reasonCode} name="reasonCode" error={error}><select id={IDS.reasonCode} value={v.reasonCode} onChange={(e) => setV({ ...v, reasonCode: e.target.value })} data-testid="rs-reason-code">{REASONS.map((r) => <option key={r} value={r}>{t(`reason.${r}`)}</option>)}</select></Field>
          <Field label={labels.reason} name="reason" error={error}><textarea id={IDS.reason} rows="3" value={v.reason} maxLength={1000} onChange={(e) => setV({ ...v, reason: e.target.value })} required data-testid="rs-reason" /></Field>
          <Field label={labels.submittedOn} name="submittedOn" error={error}><input id={IDS.submittedOn} type="date" value={v.submittedOn} max={dayIST(0)} onChange={(e) => setV({ ...v, submittedOn: e.target.value })} data-testid="rs-submitted" /></Field>
          <Field label={labels.requestedLwd} name="requestedLwd" error={error} hint={pv ? t('resign.standard', { date: pv.standardLwd }) : null}><input id={IDS.requestedLwd} type="date" value={v.requestedLwd} min={v.submittedOn} onChange={(e) => setV({ ...v, requestedLwd: e.target.value })} data-testid="rs-lwd" /></Field>
          {pv?.shortDays > 0 && <Field label={t('resign.early', { n: pv.shortDays })} name="earlyMode" error={error}><select id={IDS.earlyMode} value={v.earlyMode} onChange={(e) => setV({ ...v, earlyMode: e.target.value })} data-testid="rs-early"><option value="NONE">{t('resign.choose')}</option><option value="WAIVER">{t('resign.waiver')}</option><option value="BUYOUT">{t('resign.buyout')}</option></select></Field>}
          <p className="hr-full" role="status" data-testid="rs-preview">{pv ? t('resign.leaveOn', { date: pv.lastWorkingDay }) : pvError ? <span className="field-error">{pvError}</span> : '—'}</p>
          <ActionBar><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} data-testid="rs-send"><Truncate text={busy === 'send' ? t('act.working') : t('resign.send')} /></button></ActionBar>
        </form>
      ) : (
        <>
          <dl className="op-figures" data-testid="rs-status">
            <div><dt><Truncate text={t('sep.status')} lines={2} /></dt><dd><StatusBadge status={TONE[s.status]} label={t(`st.${s.status}`)} /></dd></div><div><dt><Truncate text={t('sep.lwd')} lines={2} /></dt><dd data-testid="rs-lwd-shown">{s.lastWorkingDay}</dd></div>
            <div><dt><Truncate text={t('sep.notice')} lines={2} /></dt><dd>{t('resign.days', { n: s.noticeDays })}</dd></div>{s.waiverDays > 0 && <div><dt><Truncate text={t('sep.waiver')} lines={2} /></dt><dd>{t('resign.days', { n: s.waiverDays })}</dd></div>}{s.buyoutDays > 0 && <div><dt><Truncate text={t('sep.buyout')} lines={2} /></dt><dd>{t('resign.days', { n: s.buyoutDays })}</dd></div>}
          </dl>
          {s.clearances.length > 0 && <><h2><Truncate text={t('sep.clearances')} lines={2} /></h2><ul className="mdm-list" data-testid="rs-clearances">{s.clearances.map((c) => <li key={c.id}>{c.name} <StatusBadge status={CTONE[c.status]} label={t(`cst.${c.status}`)} /></li>)}</ul></>}
          {s.can.interview && !s.interview && (
            <form className="mdm-panel mdm-fields" noValidate onSubmit={saveInterview} data-testid="rs-interview" aria-label={t('iv.title')}>
              <h3><Truncate text={t('iv.title')} lines={2} /></h3>
              {summary(ivError, IV_IDS, ivLabels, 'iv-summary')}
              <Field label={ivLabels.rating} name="rating" error={ivError}><select id={IV_IDS.rating} value={iv.rating} onChange={(e) => setIv({ ...iv, rating: e.target.value })} required data-testid="iv-rating"><option value="">–</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
              <Field label={ivLabels.likedMost} name="likedMost" error={ivError}><textarea id={IV_IDS.likedMost} rows="2" value={iv.likedMost} maxLength={1000} onChange={(e) => setIv({ ...iv, likedMost: e.target.value })} data-testid="iv-liked" /></Field>
              <Field label={ivLabels.improve} name="improve" error={ivError}><textarea id={IV_IDS.improve} rows="2" value={iv.improve} maxLength={1000} onChange={(e) => setIv({ ...iv, improve: e.target.value })} data-testid="iv-improve" /></Field>
              <Field label={ivLabels.wouldRejoin} name="wouldRejoin" error={ivError}><select id={IV_IDS.wouldRejoin} value={iv.wouldRejoin} onChange={(e) => setIv({ ...iv, wouldRejoin: e.target.value })} data-testid="iv-rejoin"><option value="">–</option><option value="yes">{t('iv.yes')}</option><option value="no">{t('iv.no')}</option></select></Field>
              <ActionBar><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'interview'} data-testid="iv-save"><Truncate text={busy === 'interview' ? t('act.working') : t('act.save')} /></button></ActionBar>
            </form>
          )}
          {s.interview && <p className="muted" data-testid="rs-interview-done">{t('iv.done')}</p>}
          {withdrawing && (
            <ReasonPanel title={`${t('act.withdraw')}: ${s.docNo ?? t('resign.title')}`} label={t('act.reason')} short={t('act.why')} go={t('act.withdraw')} working={t('act.working')} close={t('act.close')} busy={Boolean(busy)} error={rowError?.form}
              onSend={(why) => run('withdraw', () => ext.sepAct(s.id, 'withdraw', { reason: why }), t('resign.withdrawn'))} onClose={() => { setWithdrawing(false); setRowError(null); }} testid="rs-reason" />
          )}
          <div className="actions-row no-print" data-testid="rs-actions">
            {s.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setRowError(null); setWithdrawing(true); }} data-testid="rs-withdraw"><Truncate text={t('act.withdraw')} /></button>}
            {s.relievingIssued && <a className="btn" href={`/api/v1/hr/separations/${s.id}/letters/relieving`} target="_blank" rel="noreferrer" data-testid="rs-relieving"><Truncate text={t('letter.relieving')} /></a>}
            {s.experienceIssued && <a className="btn" href={`/api/v1/hr/separations/${s.id}/letters/experience`} target="_blank" rel="noreferrer" data-testid="rs-experience"><Truncate text={t('letter.experience')} /></a>}
            <Link to={`/exit/separation?id=${s.id}`}><Truncate text={t('sep.open')} /></Link>
          </div>
        </>
      )}
      {perms.includes('hr.grievance.create') && <p className="small hr-links"><Link to="/grievances/new"><Truncate text={t('grv.raise')} /></Link></p>}
    </section>
  );
}
