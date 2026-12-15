import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { statusOptions } from './HrTables.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { ext } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import FormSummary from './FormSummary.jsx';
import HistoryList, { eventWords } from './HistoryList.jsx';
import ReasonPanel from './ReasonPanel.jsx';
import { whenIST } from './hrAddress.js';
import './hr-pages.css';

// Separation (HR, part 07.13): one resignation or termination with its clearance tracker: the notice, the last working day, the clearance of each department (HR waives one that cannot be done, with the reason), the exit interview, the
// full-and-final inputs (leave encashment, notice recovery or pay, gratuity, claims to pay, recoveries) and what still blocks their release (BR-01), the relieving and experience letters, and the history.
// P256: withdrawing, cancelling and waiving a department ask their reason on the page (not a browser prompt), checked before anything is sent and kept when the server refuses; releasing the
// full-and-final and issuing a letter ask first; the exit interview is checked with a summary; one action at a time; the history and the release in India time; "Read on …" with Refresh.
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'ACTIVE', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED', SETTLED: 'COMPLETED' };
const CTONE = { PENDING: 'IN_REVIEW', CLEARED: 'COMPLETED', WAIVED: 'AT_RISK', CANCELLED: 'CANCELLED' };
const IV_IDS = { rating: 'sp-f-rating', reasonCode: 'sp-f-reason', wouldRejoin: 'sp-f-rejoin', comments: 'sp-f-comments' };
/** An exit interview needs a rating from 1 to 5 (the same check as the resignation page's). */
/** The events of the history the page has words for; any other is turned into words as it is. */
const HIST = new Set(['create', 'update', 'submit', 'approved', 'rejected', 'cancel', 'withdraw', 'waive', 'exit_interview', 'fnf_release', 'SUBMITTED', 'APPROVED', 'REJECTED', 'RETURNED', 'WITHDRAWN', 'TASK_CREATED', 'STEP_STARTED', 'STEP_SKIPPED', 'COMPLETED']);
const checkInterview = (iv) => (/^[1-5]$/.test(String(iv.rating ?? '')) ? {} : { rating: 'rating' });
const inr = (n) => (n == null ? '—' : `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export default function SeparationPage() {
  const t = useT('sep');
  const columns = useMemo(() => [
    { key: 'name', label: t('clr.department') },
    { key: 'items', label: t('clr.items'), value: row => row.items.map(item => item.label).join(', ') },
    { key: 'status', label: t('sep.status'), ...statusOptions(CTONE, code => t(`cst.${code}`)) },
  ], [t]);
  const qc = useQueryClient();
  const id = Number(new URLSearchParams(window.location.search).get('id')) || null;
  const q = useQuery({ queryKey: ['ext', 'sep', id], queryFn: () => ext.separation(id), enabled: Boolean(id), retry: false });
  const f = useQuery({ queryKey: ['ext', 'fnf', id], queryFn: () => ext.fnf(id), enabled: Boolean(id) && Boolean(q.data && ['APPROVED', 'SETTLED'].includes(q.data.status)), retry: false });
  const h = useQuery({ queryKey: ['ext', 'history', id], queryFn: () => ext.sepHistory(id), enabled: Boolean(id) && q.isSuccess, retry: false });
  const [iv, setIv] = useState({ rating: '', reasonCode: '', wouldRejoin: '', comments: '' });
  const [ivError, setIvError] = useState(null); const [rowError, setRowError] = useState(null); const [note, setNote] = useState(null);
  const [mode, setMode] = useState(null); // { kind: 'withdraw' | 'cancel' } | { waive: clearance }
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  const s = q.data;
  usePageTitle(s ? `${s.docNo} ${s.employee}` : t('sep.title'));
  if (!id) return <ErrorState error={new Error(t('sep.noId'))} />;
  if (q.error?.status === 403) return <NoPermission what={t('sep.title')} permission="hr.separation.view" />;
  if (q.isPending) return <Skeleton label={t('sep.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  /** One action at a time; its result said above. Resolves true when the server took it. */
  const run = async (key, fn, done, onError = setRowError) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(key); setNote(null); setRowError(null);
    try { await fn(); if (done) setNote(done); qc.invalidateQueries({ queryKey: ['ext'] }); return true; } catch (e) { onError(errorInfo(e)); return false; } finally { busyRef.current = false; setBusy(null); }
  };
  const ask = (text, key, fn, done) => { if (window.confirm(text)) run(key, fn, done); };
  const x = f.data;
  const ivLabels = { rating: t('iv.rating'), reasonCode: t('iv.realReason'), wouldRejoin: t('iv.rejoin'), comments: t('iv.comments') };
  const saveInterview = (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    if (Object.keys(checkInterview(iv)).length) { setIvError({ form: t('iv.fixFirst'), fields: { rating: t('iv.check.rating') } }); return; }
    setIvError(null);
    run('interview', () => ext.interview(id, { rating: Number(iv.rating), reasonCode: iv.reasonCode || undefined, wouldRejoin: iv.wouldRejoin === '' ? undefined : iv.wouldRejoin === 'yes', responses: { comments: iv.comments || null } }), t('iv.saved'), setIvError);
  };
  const panel = mode && (mode.waive
    ? { title: `${t('clr.waive')}: ${mode.waive.name}`, go: t('clr.waive'), send: (r) => run(`waive-${mode.waive.id}`, () => ext.waive(mode.waive.id, r), t('clr.waived')) }
    : { title: `${t(`act.${mode.kind}`)}: ${s.docNo}`, go: t(`act.${mode.kind}`), send: (r) => run(mode.kind, () => ext.sepAct(id, mode.kind, { reason: r }), t(mode.kind === 'cancel' ? 'sep.cancelled' : 'resign.withdrawn')) });
  const open = (m) => { setRowError(null); setMode(m); };
  return (
    <section aria-labelledby="sp-title" data-testid="separation" data-status={s.status} className="hr-cls hr-workspace">
      <PageHeader id="sp-title" title={<>{s.employee} <StatusBadge status={TONE[s.status]} label={t(`st.${s.status}`)} /></>} subtitle={<>{s.docNo} · {t(`type.${s.type}`)} · {s.employeeCode}{s.designation ? ` · ${s.designation}` : ''} · {t(`reason.${s.reasonCode}`)}</>} />
      <AsOf query={q} t={t} testid="sp-asof" />
      {rowError?.form && !mode && <p className="field-error" role="alert" data-testid="sp-error">{rowError.form}{rowError.fields ? ` ${Object.values(rowError.fields).join('; ')}` : ''}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="sp-note">{note}</p>}
      <dl className="op-figures" data-testid="sp-facts">
        <div><dt><Truncate text={t('resign.submittedOn')} lines={2} /></dt><dd>{s.submittedOn}</dd></div><div><dt><Truncate text={t('sep.notice')} lines={2} /></dt><dd>{t('resign.days', { n: s.noticeDays })} ({s.standardLwd})</dd></div><div><dt><Truncate text={t('sep.lwd')} lines={2} /></dt><dd data-testid="sp-lwd">{s.lastWorkingDay}</dd></div>
        {s.waiverDays > 0 && <div><dt><Truncate text={t('sep.waiver')} lines={2} /></dt><dd>{t('resign.days', { n: s.waiverDays })}</dd></div>}{s.buyoutDays > 0 && <div><dt><Truncate text={t('sep.buyout')} lines={2} /></dt><dd>{t('resign.days', { n: s.buyoutDays })}</dd></div>}{s.noticePayDays > 0 && <div><dt><Truncate text={t('sep.noticePay')} lines={2} /></dt><dd>{t('resign.days', { n: s.noticePayDays })}</dd></div>}
      </dl>
      {s.reason && <p>{s.reason}</p>}
      {panel && <ReasonPanel title={panel.title} label={t('act.reason')} short={t('act.why')} go={panel.go} working={t('act.working')} close={t('act.close')} busy={Boolean(busy)} error={rowError?.form} onSend={panel.send} onClose={() => { setMode(null); setRowError(null); }} testid="sp-reason" />}
      <div className="actions-row no-print" data-testid="sp-actions">
        {s.can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => run('submit', () => ext.sepAct(id, 'submit'), t('resign.sent'))} data-testid="sp-submit"><Truncate text={busy === 'submit' ? t('act.working') : t('act.send')} /></button>}
        {s.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => open({ kind: 'withdraw' })} data-testid="sp-withdraw"><Truncate text={t('act.withdraw')} /></button>}
        {s.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => open({ kind: 'cancel' })} data-testid="sp-cancel"><Truncate text={t('act.cancel')} /></button>}
        {s.can.print && <a className="btn" href={`/api/v1/hr/separations/${id}/print`} target="_blank" rel="noreferrer"><Truncate text={t('act.print')} /></a>}
      </div>
      {s.clearances.length > 0 && (
        <>
          <h2><Truncate text={t('sep.clearances')} lines={2} /></h2>
          <p className="muted small" data-testid="sp-clr-said">{t('clr.said', { done: s.clearances.filter((c) => c.status !== 'PENDING').length, of: s.clearances.length })}</p>
          <PlainTable title={t('sep.clearances')} rows={s.clearances} testId="sp-clearances" actions={t('act.actions')} columns={columns}>
            {(c) => (
                <tr key={c.id} data-testid="sp-clr-row" data-dept={c.department} data-status={c.status}>
                  <th scope="row" data-label={t('clr.department')}><Truncate text={c.name} /></th>
                  <td data-label={t('clr.items')}>{c.items.map((i) => <span key={i.code} className="small">{i.label}: {t(`item.${i.status}`)}{i.recovery ? ` (${inr(i.recovery)})` : ''}<br /></span>)}</td>
                  <td data-label={t('sep.status')}><StatusBadge status={CTONE[c.status]} label={t(`cst.${c.status}`)} />{c.waiveReason ? <span className="muted small"> · {c.waiveReason}</span> : null}</td>
                  <td data-label={t('act.actions')}>{c.can.waive && <button type="button" className="btn btn-small" disabled={Boolean(busy)} aria-busy={busy === `waive-${c.id}`} onClick={() => open({ waive: c })} aria-label={`${t('clr.waive')}: ${c.name}`} data-testid="sp-waive"><Truncate text={t('clr.waive')} /></button>}</td>
                </tr>)}
          </PlainTable>
        </>
      )}
      {s.can.interview && (
        <>
          <h2><Truncate text={t('iv.title')} lines={2} /></h2>
          {s.interview?.rating ? <p data-testid="sp-interview">{t('iv.rating')}: {s.interview.rating} · {s.interview.wouldRejoin == null ? '' : s.interview.wouldRejoin ? t('iv.wouldRejoin') : t('iv.wouldNot')} · {s.interview.by}</p> : (
            <form className="mdm-panel mdm-fields" noValidate onSubmit={saveInterview} data-testid="sp-interview-form" aria-label={t('iv.title')}>
              <div className="hr-full" data-testid="sp-iv-error-summary"><FormSummary title={ivError?.form ?? ''} items={Object.entries(ivError?.fields ?? {}).map(([k, m]) => [IV_IDS[k] ?? IV_IDS.rating, ivLabels[k] ?? k, m])} correlationId={ivError?.correlationId} correlationLabel={t('cls.correlationId')} testid="sp-iv-summary" /></div>
              <Field label={ivLabels.rating} name="rating" error={ivError}><select id={IV_IDS.rating} value={iv.rating} onChange={(e) => setIv({ ...iv, rating: e.target.value })} required data-testid="sp-iv-rating"><option value="">–</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
              <Field label={ivLabels.reasonCode} name="reasonCode" error={ivError}><select id={IV_IDS.reasonCode} value={iv.reasonCode} onChange={(e) => setIv({ ...iv, reasonCode: e.target.value })} data-testid="sp-iv-reason"><option value="">–</option>{['BETTER_OPPORTUNITY', 'PERSONAL', 'RELOCATION', 'HIGHER_STUDIES', 'HEALTH', 'OTHER'].map((r) => <option key={r} value={r}>{t(`reason.${r}`)}</option>)}</select></Field>
              <Field label={ivLabels.wouldRejoin} name="wouldRejoin" error={ivError}><select id={IV_IDS.wouldRejoin} value={iv.wouldRejoin} onChange={(e) => setIv({ ...iv, wouldRejoin: e.target.value })} data-testid="sp-iv-rejoin"><option value="">–</option><option value="yes">{t('iv.yes')}</option><option value="no">{t('iv.no')}</option></select></Field>
              <Field label={ivLabels.comments} name="comments" error={ivError}><textarea id={IV_IDS.comments} rows="2" value={iv.comments} maxLength={2000} onChange={(e) => setIv({ ...iv, comments: e.target.value })} data-testid="sp-iv-comments" /></Field>
              <ActionBar><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'interview'} data-testid="sp-iv-save"><Truncate text={busy === 'interview' ? t('act.working') : t('act.save')} /></button></ActionBar>
            </form>
          )}
        </>
      )}
      {x && (
        <div className="mdm-panel" data-testid="sp-fnf">
          <h2><Truncate text={t('fnf.title')} lines={2} /></h2>
          <dl className="op-figures">
            <div><dt><Truncate text={t('fnf.served')} lines={2} /></dt><dd>{t('resign.days', { n: x.servedDays })}</dd></div><div><dt><Truncate text={t('fnf.recoveryDays')} lines={2} /></dt><dd data-testid="fnf-recovery-days">{x.notice.recoveryDays}</dd></div><div><dt><Truncate text={t('fnf.payDays')} lines={2} /></dt><dd>{x.notice.payInLieuDays}</dd></div>
            <div><dt><Truncate text={t('fnf.leave')} lines={2} /></dt><dd data-testid="fnf-leave">{x.leaveEncashmentDays}</dd></div><div><dt><Truncate text={t('fnf.gratuity')} lines={2} /></dt><dd data-testid="fnf-gratuity">{x.gratuity.eligible ? t('fnf.eligible', { n: x.gratuity.countedYears }) : t('fnf.notEligible', { n: x.gratuity.years })}</dd></div>
            <div><dt><Truncate text={t('fnf.claims')} lines={2} /></dt><dd data-testid="fnf-claims">{inr(x.reimbursements.amount)}</dd></div><div><dt><Truncate text={t('fnf.recoveries')} lines={2} /></dt><dd>{inr(x.recoveries.total)}</dd></div>
          </dl>
          {x.released ? <p data-testid="fnf-released"><StatusBadge status="COMPLETED" label={t('fnf.released', { date: whenIST(x.releasedAt) })} /></p> : x.blockers.length ? <ul className="mdm-list" data-testid="fnf-blockers">{x.blockers.map((b, i) => <li key={i} className="field-error">{b}</li>)}</ul> : <p className="muted">{t('fnf.ready')}</p>}
          {s.can.fnf && !x.released && <ActionBar><button type="button" className="btn btn-primary" disabled={!x.canRelease || Boolean(busy)} aria-busy={busy === 'release'} onClick={() => ask(t('fnf.releaseAsk', { name: s.employee }), 'release', () => ext.release(id), t('fnf.releasedNote'))} data-testid="fnf-release"><Truncate text={busy === 'release' ? t('act.working') : t('fnf.release')} /></button></ActionBar>}
        </div>
      )}
      {s.can.letter && (
        <div className="actions-row no-print" data-testid="sp-letters">
          {!s.relievingIssued ? <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'RELIEVING'} onClick={() => ask(t('letter.issueAsk', { what: t('letter.relieving'), name: s.employee }), 'RELIEVING', () => ext.letter(id, 'RELIEVING'), t('letter.issued'))} data-testid="sp-relieving"><Truncate text={busy === 'RELIEVING' ? t('act.working') : t('letter.issueRelieving')} /></button> : <a className="btn" href={`/api/v1/hr/separations/${id}/letters/relieving`} target="_blank" rel="noreferrer"><Truncate text={t('letter.relieving')} /></a>}
          {!s.experienceIssued ? <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'EXPERIENCE'} onClick={() => ask(t('letter.issueAsk', { what: t('letter.experience'), name: s.employee }), 'EXPERIENCE', () => ext.letter(id, 'EXPERIENCE'), t('letter.issued'))} data-testid="sp-experience"><Truncate text={busy === 'EXPERIENCE' ? t('act.working') : t('letter.issueExperience')} /></button> : <a className="btn" href={`/api/v1/hr/separations/${id}/letters/experience`} target="_blank" rel="noreferrer"><Truncate text={t('letter.experience')} /></a>}
        </div>
      )}
      {h.isPending && <Skeleton rows={2} />}
      {h.isError && h.error?.status !== 403 && <ErrorState error={h.error} onRetry={h.refetch} />}
      <HistoryList data={h.data} title={t('act.history')} testid="sp-history" label={(c) => (HIST.has(c) ? t(`hist.${c}`) : eventWords(c))} />
      <p className="small hr-links"><Link to="/exit/separations"><Truncate text={t('list.title')} /></Link></p>
    </section>
  );
}
