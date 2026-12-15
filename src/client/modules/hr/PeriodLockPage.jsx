import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { formatDateTime } from '../../platform/format.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { dayIST, regs } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Period Lock (HR, part 07.06, FR-07): what is still open in an attendance period (requests waiting, days with a missing punch), and the lock itself. HR locks a period after its last day, for a site or for all sites; once locked the register never
// changes: a correction becomes arrears for payroll. Reopening a locked period is asked for here and decided by another HR manager and the finance head.
// P213: the period and the site are in the address (`period=`, `site=`), so a reload, a shared link or Back opens the same period; the lock asks first, says it is working and cannot be pressed twice; the
// reason to reopen is checked on the page (at least 5 characters) and said in a summary that moves to the field, with the server's refusals in the same summary, and what was typed stays; the time the period
// was read is shown; the checklist and the notes in en, hi and te; 44 px targets.
/** The period and site of the page, from the address: a day of last month and every site when absent. */
export function lockParamsOf(search) {
  const p = new URLSearchParams(search);
  const period = /^\d{4}-\d{2}-\d{2}$/.test(p.get('period') ?? '') ? p.get('period') : dayIST(-31);
  return { period, siteId: /^\d+$/.test(p.get('site') ?? '') ? p.get('site') : '' };
}
export default function PeriodLockPage() {
  const t = useT('hr');
  usePageTitle(t('periodLock.periodLock'));
  const qc = useQueryClient();
  const [f, setF] = useState(() => lockParamsOf(window.location.search));
  useEffect(() => { const back = () => setF(lockParamsOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const { period, siteId } = f;
  const setPeriod = (v) => { if (!v) return; setF((x) => ({ ...x, period: v })); writeParam('period', v); setNote(null); setError(null); };
  const setSiteId = (v) => { setF((x) => ({ ...x, siteId: v ? String(v) : '' })); writeParam('site', v ? String(v) : ''); setNote(null); setError(null); };
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ['att', 'lock', period, siteId], queryFn: () => regs.lockStatus({ period, siteId: siteId || undefined }), retry: false });
  const arrears = useQuery({ queryKey: ['att', 'arrears', q.data?.period.start], queryFn: () => regs.arrears({ periodStart: q.data.period.start, status: 'OPEN' }), enabled: Boolean(q.data), retry: false });
  if (q.error?.status === 403) return <NoPermission what={translate('hr', 'people.periodLocks')} permission="att.register.view" />;
  const d = q.data;
  const refresh = () => qc.invalidateQueries({ queryKey: ['att'] });
  const run = async (fn, done) => {
    if (busy) return;
    setError(null); setNote(null); setBusy(true);
    try { await fn(); setNote(done); setReason(''); refresh(); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  const lock = () => { if (window.confirm(t('periodLock.lockConfirm', { label: d.period.label, site: siteId ? t('periodLock.thisSite') : t('periodLock.allSites') }))) run(() => regs.lock({ period: d.period.start, siteId: siteId ? Number(siteId) : undefined }), t('periodLock.lockedNote')); };
  const reopen = (e) => {
    e.preventDefault();
    if (reason.trim().length < 5) { setNote(null); setError({ form: t('newRequisition.fixBeforeSending'), fields: { reason: t('requisition.reasonTooShort') } }); return; }
    run(() => regs.reopen(d.lock.id, { reason: reason.trim() }), t('periodLock.reopenSent'));
  };
  const r = d?.readiness;
  const list = (xs, key) => xs.slice(0, 5).map((x) => x[key]).join(', ');
  return (
    <section aria-labelledby="pl-title" data-testid="lock" className="hr-cls hr-workspace">
      <PageHeader id="pl-title" title={t('periodLock.periodLock')} />
      <form className="srch-form" aria-label={t('periodLock.parameters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('periodLock.anyDayOfThe')} name="period" error={null}><input type="date" value={period} onChange={(e) => setPeriod(e.target.value)} data-testid="pl-period" /></Field>
        <LookupField id="pl-site" label={t('periodLock.siteEmptyForAll')} lookup="iam/sites" value={siteId} onChange={setSiteId} />
      </form>
      <div data-testid="pl-error"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [k === 'reason' ? 'pl-f-reason' : 'pl-period', k === 'reason' ? t('periodLock.whyMustItBe') : k, m])} correlationId={error?.correlationId} correlationLabel={t('newRequisition.correlationId')} testid="pl-summary" /></div>
      {note && <p className="mdm-banner" role="status" data-testid="pl-note">{note}</p>}
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={t('periodLock.loadingThePeriod')} rows={4} /> : (
        <>
          <p data-testid="pl-head"><strong>{d.period.label}</strong> ({d.period.start}{' '}{t('periodLock.to', { end: d.period.end ?? '' })}){!d.period.ended && <>{' '}{t('periodLock.thePeriodHasNot')}</>}</p>
          <p className="muted small hr-asof" data-testid="pl-asof">{t('requisition.readAt', readAt(q.dataUpdatedAt))}</p>
          {d.lock ? (
            <div data-testid="pl-locked">
              <p><strong>{d.lock.status === 'REOPEN_PENDING' ? t('periodLock.lockedReopeningWaitsFor') : t('periodLock.locked')}</strong>{' '}{t('periodLock.byOn', { lockedBy: d.lock.lockedBy ?? '', lockedAt: formatDateTime(d.lock.lockedAt) })} ({d.lock.site}): {d.lock.summary.employees}{' '}{t('periodLock.peoplePaidDaysDays', { paidDays: d.lock.summary.paidDays ?? '', lopDays: d.lock.summary.lopDays ?? '' })}{' '}{Math.round((d.lock.summary.otMinutes ?? 0) / 60)}{' '}{t('periodLock.overtimeHours')}</p>
              {d.can.lock && d.lock.status === 'LOCKED' && (
                <form className="mdm-panel hr-reason" noValidate onSubmit={reopen} aria-label={t('periodLock.askToReopen')}>
                  <Field label={t('periodLock.whyMustItBe')} name="reason" error={error}><textarea id="pl-f-reason" rows="2" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="pl-reason" /></Field>
                  <ActionBar><button type="submit" className="btn" disabled={busy} aria-busy={busy} data-testid="pl-reopen"><Truncate text={busy ? t('requisition.working') : t('periodLock.askToReopen')} /></button></ActionBar>
                </form>
              )}
              <h2>{t('periodLock.correctionsKeptAsArrears')}</h2>
              {arrears.data?.length ? <ul className="mdm-list" data-testid="pl-arrears">{arrears.data.map((a) => <li key={a.id}>{t('periodLock.onPaidDays', { employee: a.employee ?? '', workDate: a.workDate ?? '' })}{' '}{a.deltaPaidDays > 0 ? '+' : ''}{t('periodLock.lossOfPay', { deltaPaidDays: a.deltaPaidDays ?? '' })}{' '}{a.deltaLopDays > 0 ? '+' : ''}{t('periodLock.overtimeMin', { deltaLopDays: a.deltaLopDays ?? '', deltaOtMinutes: a.deltaOtMinutes ?? '' })}</li>)}</ul> : <p className="muted">{t('periodLock.noneAChangeAfter')}</p>}
            </div>
          ) : (
            <div data-testid="pl-open">
              <h2>{t('periodLock.beforeTheLock')}</h2>
              <ul className="mdm-list" data-testid="pl-checklist">
                <li data-ok={r.regularisations.length === 0}>{r.regularisations.length === 0 ? t('periodLock.noRegularisationWaits') : t('periodLock.regsWait', { n: r.regularisations.length, list: list(r.regularisations, 'docNo') })}</li>
                <li data-ok={r.overtime.length === 0}>{r.overtime.length === 0 ? t('periodLock.noOvertimeRequestWaits') : t('periodLock.otWait', { n: r.overtime.length, list: list(r.overtime, 'docNo') })}</li>
                <li data-ok={r.manual.length === 0}>{r.manual.length === 0 ? t('periodLock.noManualEntryWaits') : t('periodLock.manualWait', { n: r.manual.length, list: list(r.manual, 'docNo') })}</li>
                <li data-ok={r.missingPunch.length === 0}>{r.missingPunch.length === 0 ? t('periodLock.noDayHasA') : t('periodLock.missingWait', { n: r.missingPunch.length, list: list(r.missingPunch, 'workDate') })}</li>
              </ul>
              {d.can.lock
                ? <ActionBar><button type="button" className="btn btn-primary" disabled={!d.period.ended || busy} aria-busy={busy} onClick={lock} data-testid="pl-lock"><Truncate text={busy ? t('requisition.working') : t('periodLock.lockThePeriod')} /></button>{!d.period.ended && <span className="muted small" data-testid="pl-why">{' '}{t('periodLock.notEnded')}</span>}</ActionBar>
                : <p className="muted">{t('periodLock.onlyTheHrManager')}</p>}
            </div>
          )}
        </>
      )}
      <p className="small hr-links"><Link to="/att/register"><Truncate text={t('periodLock.monthlyAttendanceRegister')} /></Link> · <Link to="/att/approvals"><Truncate text={t('periodLock.attendanceApprovals')} /></Link></p>
    </section>
  );
}
