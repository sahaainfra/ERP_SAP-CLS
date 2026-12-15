import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { SEVERITY, attp } from './api.js';
import { useSession } from '../core/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import { focusField, readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Attendance Anomalies (HR, part 07.05, FR-08): the worklist of punches that look wrong, the most serious and the oldest first, each with a colour for its age against the service time (green, amber, red). A reviewer accepts or
// rejects with a note, one at a time or for the rows ticked. Accepting an outside-fence punch makes it count; for a person for whom that was accepted several times lately it also goes to the HR manager (it then shows as waiting).
// Nobody reviews their own punch. The selfie, where there is one, opens for those who review.
// P206: what is shown (`status=`, `type=`) is in the address, so a reload or a shared link opens the same worklist; a decision without a note of at least 5 characters says so at the note and moves there;
// a reader who may not review (an auditor, a director) sees the worklist without the note, the ticks or the buttons; a decision for the rows ticked asks first; a decision shows it is working and cannot be pressed twice; the time the list was read is shown; 44 px targets; the texts in en, hi and te.
const TYPES = [['', 'All kinds'], ['OUTSIDE_FENCE', 'Outside the fence'], ['IMPOSSIBLE_TRAVEL', 'Impossible travel'], ['MOCK_LOCATION', 'Mock location'], ['SHARED_DEVICE', 'Phone used by several people'], ['LOW_ACCURACY', 'Low accuracy'], ['REPEATED_LOW_ACCURACY', 'Repeated low accuracy'], ['NEW_DEVICE', 'New phone'], ['CLOCK_SKEW', 'Clock difference'], ['LATE_SYNC', 'Late sync'], ['NO_PRIOR_IN', 'Out without an in'], ['SELFIE_MISMATCH', 'Selfie does not match']];
const STATUS = [['OPEN', 'Waiting for review'], ['PENDING_APPROVAL', 'Waiting for the HR manager'], ['ACCEPTED', 'Accepted'], ['REJECTED', 'Rejected'], ['ALL', 'All']];
const KINDS = new Set(TYPES.map(([k]) => k));
const STATES = new Set(STATUS.map(([k]) => k));
/** The worklist's filters in the address: waiting for review and every kind when absent. */
export function anomalyFiltersOf(search) {
  const p = new URLSearchParams(search);
  return { status: STATES.has(p.get('status')) ? p.get('status') : 'OPEN', type: KINDS.has(p.get('type')) ? p.get('type') : '' };
}
export default function AnomaliesPage() {
  const t = useT('hr');
  usePageTitle(t('anomalies.attendanceAnomalies'));
  const qc = useQueryClient();
  const session = useSession();
  const canReview = (session.data?.permissions ?? []).includes('att.anomaly.review');
  const [f, setF] = useState(() => anomalyFiltersOf(window.location.search));
  useEffect(() => { const back = () => setF(anomalyFiltersOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const { status, type } = f;
  const setStatus = (s) => { setF((x) => ({ ...x, status: s })); writeParam('status', s, 'OPEN'); setPicked([]); };
  const setType = (k) => { setF((x) => ({ ...x, type: k })); writeParam('type', k); setPicked([]); };
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const q = useQuery({ queryKey: ['att', 'anomalies', status, type], queryFn: () => attp.anomalies({ status, type: type || undefined, limit: 200 }), retry: false });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['att'] }); setPicked([]); };
  if (q.error?.status === 403) return <NoPermission what={translate('hr', 'people.attendanceAnomalies')} permission="att.anomaly.view" />;
  const rows = q.data?.data ?? [];
  const open = canReview ? rows.filter((r) => r.status === 'OPEN') : [];
  const decide = async (ids, decision, bulk = false) => {
    if (busy) return;
    setError(null); setDone(null);
    if (note.trim().length < 5) { setError({ form: t('anomalies.noteFirst'), fields: { note: t('requisition.reasonTooShort') } }); focusField('an-f-note'); return; }
    if (bulk && !window.confirm(t(decision === 'ACCEPT' ? 'anomalies.bulkAcceptConfirm' : 'anomalies.bulkRejectConfirm', { n: ids.length }))) return;
    setBusy(true);
    try {
      if (ids.length === 1) { const r = await attp.review(ids[0], { decision, note: note.trim() }); setDone(r.status === 'PENDING_APPROVAL' ? t('anomalies.doneOnward') : decision === 'ACCEPT' ? t('anomalies.doneAccepted') : t('anomalies.doneRejected')); }
      else { const r = await attp.bulk({ ids, decision, note: note.trim() }); setDone(r.failed ? t('anomalies.doneSomeFailed', { done: r.done, failed: r.failed, why: r.results.filter((x) => !x.ok).map((x) => x.error).join('; ') }) : t('anomalies.doneAll', { done: r.done })); }
      refresh();
    } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <section aria-labelledby="an-title" data-testid="anomalies" className="hr-cls hr-workspace">
      <PageHeader id="an-title" title={t('anomalies.attendanceAnomalies')} />
      <form className="srch-form" aria-label={t('anomalies.filters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('anomalies.show')} name="status" error={null}><select value={status} onChange={(e) => setStatus(e.target.value)} data-testid="an-status">{STATUS.map(([k]) => <option key={k} value={k}>{t(`anomalies.st.${k}`)}</option>)}</select></Field>
        <Field label={t('anomalies.kind')} name="type" error={null}><select value={type} onChange={(e) => setType(e.target.value)} data-testid="an-type">{TYPES.map(([k]) => <option key={k} value={k}>{t(`anomalies.type.${k || 'ALL'}`)}</option>)}</select></Field>
        {canReview && <Field label={t('anomalies.noteForTheDecision')} name="note" error={error}><input id="an-f-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} data-testid="an-note" /></Field>}
      </form>
      <p className="muted small" data-testid="an-legend"><span className="att-dot att-green" />{' '}{t('anomalies.withinHalfTheService')}{' '}<span className="att-dot att-amber" />{' '}{t('anomalies.pastHalf')}{' '}<span className="att-dot att-red" />{' '}{t('anomalies.pastTheServiceTime')}</p>
      {q.data && <p className="muted small hr-asof" data-testid="an-asof">{t('anomalies.shownRead', { n: rows.length, ...readAt(q.dataUpdatedAt) })}</p>}
      {error?.form && <p className="field-error" role="alert" data-testid="an-error">{error.form}</p>}
      {done && <p className="mdm-banner" role="status" data-testid="an-done">{done}</p>}
      {status === 'OPEN' && open.length > 0 && (
        <div className="actions-row" data-testid="an-bulk"><button type="button" className="btn" disabled={!picked.length || busy} onClick={() => decide(picked, 'ACCEPT', true)} data-testid="an-bulk-accept">{t('anomalies.accept')}{' '}{picked.length || ''}{' '}{t('anomalies.ticked')}</button><button type="button" className="btn" disabled={!picked.length || busy} onClick={() => decide(picked, 'REJECT', true)} data-testid="an-bulk-reject">{t('anomalies.reject')}{' '}{picked.length || ''}{' '}{t('anomalies.ticked')}</button></div>
      )}
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={t('anomalies.loadingTheAnomalies')} rows={4} /> : rows.length === 0 ? <EmptyState title={t('anomalies.nothingToReview')} message={t('anomalies.emptyHelp')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('anomalies.anomalies')}>
          <table className="grid" data-testid="an-table"><thead><tr><th><span className="sr-only">{t('anomalies.pick')}</span></th><th>{t('anomalies.priority')}</th><th>{t('anomalies.age')}</th><th>{t('anomalies.person')}</th><th>{t('anomalies.what')}</th><th>{t('anomalies.site')}</th><th>{t('anomalies.punch')}</th><th>{t('anomalies.status')}</th><th><span className="sr-only">{t('anomalies.actions')}</span></th></tr></thead>
            <tbody>{rows.map((a) => (
              <tr key={a.id} data-testid="an-row" data-type={a.type}>
                <td data-label={t('anomalies.pick')}>{canReview && a.status === 'OPEN' && <input type="checkbox" checked={picked.includes(a.id)} onChange={() => toggle(a.id)} aria-label={t('anomalies.pickRow', { person: a.person, what: a.typeLabel })} data-testid="an-pick" />}</td>
                <td data-label={t('anomalies.priority')}><StatusBadge status={SEVERITY[a.severity][0]} label={optionLabel(SEVERITY[a.severity][1])} /></td>
                <td data-label={t('anomalies.age')}><span className={`att-dot att-${a.colour}`} aria-hidden="true" /> {t('people.hours', { value: a.ageHours })}<span className="sr-only"> ({a.colour})</span></td>
                <td data-label={t('anomalies.person')}>{a.person} <span className="muted small">{a.code}</span></td>
                <td data-label={t('anomalies.what')}>{a.typeLabel}<span className="muted small"> {a.detail ?? ''}</span></td>
                <td data-label={t('anomalies.site')}>{a.site}</td>
                <td data-label={t('anomalies.punch')}>{a.punchType === 'IN' ? t('anomalies.in') : t('anomalies.out')} {formatDateTime(a.effectiveTime)} · {a.result.toLowerCase()}{a.hasSelfie && <> · <a href={`/api/v1/att/punches/${a.punchId}/selfie`} target="_blank" rel="noreferrer"><Truncate text={t('anomalies.selfie')} /></a></>}</td>
                <td data-label={t('anomalies.status')}>{STATES.has(a.status) ? t(`anomalies.st.${a.status}`) : a.status}{a.reviewNote ? ` · ${a.reviewNote}` : ''}</td>
                <td data-label={t('anomalies.actions')}>{canReview && a.status === 'OPEN' && <><button type="button" className="btn btn-small" disabled={busy} onClick={() => decide([a.id], 'ACCEPT')} aria-label={t('anomalies.acceptRow', { person: a.person })} data-testid="an-accept"><Truncate text={t('anomalies.accept')} /></button> <button type="button" className="btn btn-small" disabled={busy} onClick={() => decide([a.id], 'REJECT')} aria-label={t('anomalies.rejectRow', { person: a.person })} data-testid="an-reject"><Truncate text={t('anomalies.reject')} /></button></>}</td>
              </tr>))}</tbody></table>
        </div>
      )}
      <p className="small hr-links"><Link to="/att/today"><Truncate text={t('anomalies.todaySAttendance')} /></Link></p>
    </section>
  );
}
