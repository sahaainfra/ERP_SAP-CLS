import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { formatDateTime } from '../../platform/format.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { dayIST, regs } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Period Lock (HR, part 07.06, FR-07): what is still open in an attendance period (requests waiting, days with a missing punch), and the lock itself. HR locks a period after its last day, for a site or for all sites; once locked the register never
// changes: a correction becomes arrears for payroll. Reopening a locked period is asked for here and decided by another HR manager and the finance head.
export default function PeriodLockPage() {
  const t = useT('hr');
  usePageTitle(t('periodLock.periodLock'));
  const qc = useQueryClient();
  const [period, setPeriod] = useState(dayIST(-31));
  const [siteId, setSiteId] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const q = useQuery({ queryKey: ['att', 'lock', period, siteId], queryFn: () => regs.lockStatus({ period, siteId: siteId || undefined }), retry: false });
  const arrears = useQuery({ queryKey: ['att', 'arrears', q.data?.period.start], queryFn: () => regs.arrears({ periodStart: q.data.period.start, status: 'OPEN' }), enabled: Boolean(q.data), retry: false });
  if (q.error?.status === 403) return <NoPermission what="period locks" permission="att.register.view" />;
  const d = q.data;
  const refresh = () => qc.invalidateQueries({ queryKey: ['att'] });
  const run = async (fn, done) => { setError(null); setNote(null); try { await fn(); setNote(done); setReason(''); refresh(); } catch (e) { setError(errorInfo(e)); } };
  const r = d?.readiness;
  return (
    <section aria-labelledby="pl-title" data-testid="lock">
      <PageHeader id="pl-title" title={t('periodLock.periodLock')} />
      <form className="srch-form" aria-label={t('periodLock.parameters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('periodLock.anyDayOfThe')} name="period" error={null}><input type="date" value={period} onChange={(e) => setPeriod(e.target.value)} data-testid="pl-period" /></Field>
        <LookupField id="pl-site" label={t('periodLock.siteEmptyForAll')} lookup="iam/sites" value={siteId} onChange={setSiteId} />
      </form>
      {error?.form && <p className="field-error" role="alert" data-testid="pl-error">{error.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="pl-note">{note}</p>}
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={t('periodLock.loadingThePeriod')} rows={4} /> : (
        <>
          <p data-testid="pl-head"><strong>{d.period.label}</strong> ({d.period.start}{' '}{t('periodLock.to', { end: d.period.end ?? '' })}){!d.period.ended && <>{' '}{t('periodLock.thePeriodHasNot')}</>}</p>
          {d.lock ? (
            <div data-testid="pl-locked">
              <p><strong>{d.lock.status === 'REOPEN_PENDING' ? t('periodLock.lockedReopeningWaitsFor') : t('periodLock.locked')}</strong>{' '}{t('periodLock.byOn', { lockedBy: d.lock.lockedBy ?? '', lockedAt: formatDateTime(d.lock.lockedAt) })} ({d.lock.site}): {d.lock.summary.employees}{' '}{t('periodLock.peoplePaidDaysDays', { paidDays: d.lock.summary.paidDays ?? '', lopDays: d.lock.summary.lopDays ?? '' })}{' '}{Math.round((d.lock.summary.otMinutes ?? 0) / 60)}{' '}{t('periodLock.overtimeHours')}</p>
              {d.can.lock && d.lock.status === 'LOCKED' && (
                <form className="mdm-panel" onSubmit={(e) => { e.preventDefault(); run(() => regs.reopen(d.lock.id, { reason: reason.trim() }), 'The request to reopen was sent: another HR manager and the finance head approve it.'); }}>
                  <Field label={t('periodLock.whyMustItBe')} name="reason" error={error}><textarea rows="2" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="pl-reason" /></Field>
                  <div className="actions"><button type="submit" className="btn" data-testid="pl-reopen">{t('periodLock.askToReopen')}</button></div>
                </form>
              )}
              <h2>{t('periodLock.correctionsKeptAsArrears')}</h2>
              {arrears.data?.length ? <ul className="mdm-list" data-testid="pl-arrears">{arrears.data.map((a) => <li key={a.id}>{t('periodLock.onPaidDays', { employee: a.employee ?? '', workDate: a.workDate ?? '' })}{' '}{a.deltaPaidDays > 0 ? '+' : ''}{t('periodLock.lossOfPay', { deltaPaidDays: a.deltaPaidDays ?? '' })}{' '}{a.deltaLopDays > 0 ? '+' : ''}{t('periodLock.overtimeMin', { deltaLopDays: a.deltaLopDays ?? '', deltaOtMinutes: a.deltaOtMinutes ?? '' })}</li>)}</ul> : <p className="muted">{t('periodLock.noneAChangeAfter')}</p>}
            </div>
          ) : (
            <div data-testid="pl-open">
              <h2>{t('periodLock.beforeTheLock')}</h2>
              <ul className="mdm-list" data-testid="pl-checklist">
                <li data-ok={r.regularisations.length === 0}>{r.regularisations.length === 0 ? t('periodLock.noRegularisationWaits') : `${r.regularisations.length} regularisation(s) wait: ${r.regularisations.slice(0, 5).map((x) => x.docNo).join(', ')}`}</li>
                <li data-ok={r.overtime.length === 0}>{r.overtime.length === 0 ? t('periodLock.noOvertimeRequestWaits') : `${r.overtime.length} overtime request(s) wait: ${r.overtime.slice(0, 5).map((x) => x.docNo).join(', ')}`}</li>
                <li data-ok={r.manual.length === 0}>{r.manual.length === 0 ? t('periodLock.noManualEntryWaits') : `${r.manual.length} manual entr${r.manual.length === 1 ? 'y' : 'ies'} wait: ${r.manual.slice(0, 5).map((x) => x.docNo).join(', ')}`}</li>
                <li data-ok={r.missingPunch.length === 0}>{r.missingPunch.length === 0 ? t('periodLock.noDayHasA') : `${r.missingPunch.length} day(s) have a missing punch: ${r.missingPunch.slice(0, 5).map((x) => x.workDate).join(', ')}`}</li>
              </ul>
              {d.can.lock ? <div className="actions"><button type="button" className="btn btn-primary" disabled={!d.period.ended} onClick={() => run(() => regs.lock({ period: d.period.start, siteId: siteId ? Number(siteId) : undefined }), 'The period is locked and payroll was told.')} data-testid="pl-lock">{t('periodLock.lockThePeriod')}</button></div> : <p className="muted">{t('periodLock.onlyTheHrManager')}</p>}
            </div>
          )}
        </>
      )}
      <p className="small"><Link to="/att/register">{t('periodLock.monthlyAttendanceRegister')}</Link> · <Link to="/att/approvals">{t('periodLock.attendanceApprovals')}</Link></p>
    </section>
  );
}
