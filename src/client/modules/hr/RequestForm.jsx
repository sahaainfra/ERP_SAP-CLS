import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { Field, errorInfo } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { BAND_TEXT, MANUAL_ENTRIES, REQ_STATUS, dayIST, employees, regs } from './api.js';
import { useT } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import { readAt, writeParam } from './hrAddress.js';

// The form of a request about a day of attendance (part 07.06): a regularisation of the punches, an overtime request or a manual entry. The person asks for themself; a supervisor or HR names the employee. A day in a locked period is raised as
// arrears and says so. Below the form are the requests made, with what can be done with each (send, withdraw, cancel, amend, delete, print).
// P210: what is wrong is said in a summary at the top before anything is sent, each line a link to its field, with the server's refusals in the same summary; what was typed stays; a withdrawal asks for its
// reason on the page (no browser prompt) and a draft is deleted only after asking; an action shows it is working and cannot be pressed twice; the time the requests were read is shown; the texts in en, hi and te.
// P211: for overtime the requests below the form are a small report: the month and the status shown are in the address (`month=`, `status=`), with the count, the hours over the whole filtered set (the
// server's totals) and the time read; a month or status with nothing says so.
const OT_STATUS = ['', 'DRAFT', 'SUBMITTED', 'APPROVED', 'RETURNED', 'REJECTED', 'CANCELLED'];
/** The overtime report's filters in the address: every month and every status when absent. */
export function otReportOf(search) {
  const p = new URLSearchParams(search);
  return { month: /^\d{4}-\d{2}$/.test(p.get('month') ?? '') ? p.get('month') : '', status: OT_STATUS.includes(p.get('status') ?? '') ? (p.get('status') ?? '') : '' };
}
/** The first and last day of a month (yyyy-mm), for the list's between filter. */
export const monthSpan = (m) => { const [y, mo] = m.split('-').map(Number); return `${m}-01,${new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10)}`; };
const LABELS = { regularisation: 'attendanceApprovals.k.regularisation', overtime: 'people.overtimeRequest', manual: 'attendanceApprovals.manualAttendanceEntry' };
const IDS = { employeeId: 'rq-employee', workDate: 'rq-f-date', requestedIn: 'rq-f-in', requestedOut: 'rq-f-out', inTime: 'rq-f-in', outTime: 'rq-f-out', otType: 'rq-f-ottype', minutes: 'rq-f-hours', entryStatus: 'rq-f-entry', reason: 'rq-f-reason' };
/** What is wrong with a request before it is sent: the employee (when one is named), the day (not later than today for a correction or a manual entry), the reason (at least 5 characters), for a regularisation
 * an in or an out time with the out after the in, for overtime between a quarter of an hour and 12 hours. */
export function checkRequest(kind, form, { others = false, today } = {}) {
  const out = {};
  if (others && !form.employeeId) out.employeeId = 'employee';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.workDate)) out.workDate = 'day';
  else if (kind !== 'overtime' && today && form.workDate > today) out.workDate = 'future';
  if (form.reason.trim().length < 5) out.reason = 'reason';
  const [a, b] = kind === 'manual' ? [form.inTime, form.outTime] : [form.requestedIn, form.requestedOut];
  if (kind === 'regularisation' && !a && !b) out.requestedIn = 'times';
  if (kind !== 'overtime' && a && b && b <= a) out[kind === 'manual' ? 'outTime' : 'requestedOut'] = 'order';
  if (kind === 'overtime') { const h = Number(form.hours); if (!Number.isFinite(h) || h < 0.25 || h > 12) out.minutes = 'hours'; }
  return out;
}
const blank = (kind, me) => ({ employeeId: me ?? '', workDate: dayIST(kind === 'overtime' ? 0 : -1), requestedIn: '', requestedOut: '', reason: '', otType: 'POST', hours: '2', entryStatus: 'PRESENT', inTime: '', outTime: '', arrears: false });
export default function RequestForm({ kind, testid }) {
  const t = useT('hr');
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const others = perms.includes('att.register.view');
  const me = useQuery({ queryKey: ['hr', 'me'], queryFn: employees.me, enabled: !others || kind !== 'manual', retry: false });
  const [v, setV] = useState(null);
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [withdrawing, setWithdrawing] = useState(null);
  const report = kind === 'overtime';
  const [rf, setRf] = useState(() => (report ? otReportOf(window.location.search) : { month: '', status: '' }));
  useEffect(() => { if (!report) return undefined; const back = () => setRf(otReportOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, [report]);
  const setReport = (p) => { setRf((x) => ({ ...x, ...p })); for (const [k, val] of Object.entries(p)) writeParam(k, val); };
  const mine = useQuery({ queryKey: ['hr', 'regs', kind, rf.month, rf.status], queryFn: () => regs[kind].list({ pageSize: 25, 'filter[status]': rf.status || undefined, 'filter[workDate][between]': rf.month ? monthSpan(rf.month) : undefined }), retry: false });
  if (session.isPending) return <Skeleton label={t('requestForm.loading')} rows={3} />;
  const form = v ?? blank(kind, me.data?.id ?? '');
  const set = (p) => setV({ ...form, ...p });
  const fe = (k) => error?.fields?.[k];
  const body = () => ({
    // self-service: always the signed-in person, even when the form was typed into before their profile arrived (the id was then empty)
    employeeId: others ? Number(form.employeeId) || null : (me.data?.id ?? (Number(form.employeeId) || null)), workDate: form.workDate, arrears: form.arrears, reason: form.reason.trim(),
    ...(kind === 'regularisation' ? { requestedIn: form.requestedIn || null, requestedOut: form.requestedOut || null } : kind === 'overtime' ? { otType: form.otType, minutes: Math.round(Number(form.hours) * 60) } : { entryStatus: form.entryStatus, inTime: form.inTime || null, outTime: form.outTime || null }),
  });
  const save = async (submit) => {
    if (busy) return;
    const local = checkRequest(kind, form, { others, today: dayIST(0) });
    if (Object.keys(local).length) { setNote(null); setError({ form: t('newRequisition.fixBeforeSending'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`requestForm.check.${m}`)])) }); return; }
    setBusy(true); setError(null); setNote(null);
    try {
      const out = await regs[kind].create({ ...body(), submit });
      setNote(`${t(submit ? 'requestForm.noteSent' : 'requestForm.noteSaved', { docNo: out.docNo })}${out.band && out.band !== 'STANDARD' ? `: ${optionLabel(BAND_TEXT[out.band])}` : ''}.`);
      setV(null); qc.invalidateQueries({ queryKey: ['hr', 'regs'] });
    } catch (e) {
      const info = errorInfo(e);
      if (e?.code === 'PERIOD_LOCKED' || /locked/i.test(info.form ?? '')) { set({ arrears: false }); }
      setError(info);
    } finally { setBusy(false); }
  };
  const act = async (fn, done) => { if (busy) return false; setError(null); setNote(null); setBusy(true); try { await fn(); setNote(done); qc.invalidateQueries({ queryKey: ['hr', 'regs'] }); return true; } catch (e) { setError(errorInfo(e)); return false; } finally { setBusy(false); } };
  const labels = { employeeId: t('requestForm.employee'), workDate: t('requestForm.day'), requestedIn: t('requestForm.inTime'), requestedOut: t('requestForm.outTime'), inTime: t('requestForm.inTimeOptional'), outTime: t('requestForm.outTimeOptional'), otType: t('requestForm.when'), minutes: t('requestForm.hours'), entryStatus: t('requestForm.entry'), reason: t('requestForm.reason') };
  const rows = mine.data?.data ?? [];
  return (
    <div data-testid={testid}>
      {!withdrawing && <div data-testid="rq-error"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? 'rq-f-date', labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('newRequisition.correlationId')} testid="rq-summary" /></div>}
      {note && <p className="mdm-banner" role="status" data-testid="rq-note">{note}</p>}
      {!others && me.isError && <p className="field-error" role="alert" data-testid="rq-no-employee">{errorInfo(me.error).form ?? t('requestForm.yourUserAccountIs')}</p>}
      <form className="mdm-fields" noValidate aria-label={t(LABELS[kind])} onSubmit={(e) => { e.preventDefault(); save(false); }}>
        {others
          ? <LookupField id="rq-employee" label={t('requestForm.employee')} lookup="hr/employees" value={form.employeeId} onChange={(x) => set({ employeeId: x })} error={fe('employeeId')} required />
          : <Field label={t('requestForm.employee')} name="employeeId" error={error}><input value={me.data ? `${me.data.fullName ?? me.data.name ?? ''} (${me.data.code ?? me.data.empCode ?? ''})` : '…'} readOnly data-testid="rq-me" /></Field>}
        <Field label={t('requestForm.day')} name="workDate" error={error}><input id="rq-f-date" type="date" value={form.workDate} onChange={(e) => set({ workDate: e.target.value })} data-testid="rq-date" /></Field>
        {kind === 'regularisation' && <>
          <Field label={t('requestForm.inTime')} name="requestedIn" error={error}><input id="rq-f-in" type="datetime-local" value={form.requestedIn} onChange={(e) => set({ requestedIn: e.target.value })} data-testid="rq-in" /></Field>
          <Field label={t('requestForm.outTime')} name="requestedOut" error={error}><input id="rq-f-out" type="datetime-local" value={form.requestedOut} onChange={(e) => set({ requestedOut: e.target.value })} data-testid="rq-out" /></Field>
        </>}
        {kind === 'overtime' && <>
          <Field label={t('requestForm.when')} name="otType" error={error}><select id="rq-f-ottype" value={form.otType} onChange={(e) => set({ otType: e.target.value })} data-testid="rq-ottype"><option value="POST">{t('requestForm.afterTheWorkClaim')}</option><option value="PRE">{t('requestForm.beforeTheWorkApproval')}</option></select></Field>
          <Field label={t('requestForm.hours')} name="minutes" error={error}><input id="rq-f-hours" type="number" min="0.25" max="12" step="0.25" value={form.hours} onChange={(e) => set({ hours: e.target.value })} data-testid="rq-hours" /></Field>
        </>}
        {kind === 'manual' && <>
          <Field label={t('requestForm.entry')} name="entryStatus" error={error}><select id="rq-f-entry" value={form.entryStatus} onChange={(e) => set({ entryStatus: e.target.value })} data-testid="rq-entry">{MANUAL_ENTRIES.map(([k, l]) => <option key={k} value={k}>{optionLabel(l)}</option>)}</select></Field>
          <Field label={t('requestForm.inTimeOptional')} name="inTime" error={error}><input id="rq-f-in" type="datetime-local" value={form.inTime} onChange={(e) => set({ inTime: e.target.value })} data-testid="rq-in" /></Field>
          <Field label={t('requestForm.outTimeOptional')} name="outTime" error={error}><input id="rq-f-out" type="datetime-local" value={form.outTime} onChange={(e) => set({ outTime: e.target.value })} data-testid="rq-out" /></Field>
        </>}
        <Field label={t('requestForm.reason')} name="reason" error={error}><textarea id="rq-f-reason" rows="3" maxLength={500} value={form.reason} onChange={(e) => set({ reason: e.target.value })} data-testid="rq-reason" /></Field>
        <label className="check"><input type="checkbox" checked={form.arrears} onChange={(e) => set({ arrears: e.target.checked })} data-testid="rq-arrears" />{' '}{t('requestForm.theDayIsIn')}</label>
      </form>
      <ActionBar>
        <button type="button" className="btn" disabled={busy || (!others && !me.data)} aria-busy={busy} onClick={() => save(false)} data-testid="rq-save"><Truncate text={t('requestForm.saveDraft')} /></button>
        <button type="button" className="btn btn-primary" disabled={busy || (!others && !me.data)} aria-busy={busy} onClick={() => save(true)} data-testid="rq-send"><Truncate text={busy ? t('requestForm.saving') : t('requestForm.sendForApproval')} /></button>
      </ActionBar>
      <h2>{t('requestForm.sMade', { v: t(LABELS[kind]) ?? '' })}</h2>
      {report && (
        <form className="srch-form" aria-label={t('requestForm.reportFilters')} onSubmit={(e) => e.preventDefault()} data-testid="rq-filters">
          <Field label={t('requestForm.month')} name="month" error={null}><input type="month" value={rf.month} onChange={(e) => setReport({ month: e.target.value })} data-testid="rq-month" /></Field>
          <Field label={t('requestForm.status')} name="status" error={null}><select value={rf.status} onChange={(e) => setReport({ status: e.target.value })} data-testid="rq-status">{OT_STATUS.map((k) => <option key={k} value={k}>{t(`requestForm.st.${k || 'ALL'}`)}</option>)}</select></Field>
        </form>
      )}
      {report && mine.data && <p className="small" role="status" data-testid="rq-totals">{t('requestForm.otTotals', { n: mine.data.meta?.total ?? rows.length, hours: Math.round(((mine.data.meta?.totals?.minutes ?? 0) / 60) * 100) / 100, scope: rf.month ? t('requestForm.inMonth', { month: rf.month }) : t('requestForm.allMonths'), status: t(`requestForm.st.${rf.status || 'ALL'}`) })}</p>}
      {mine.data && <p className="muted small hr-asof" data-testid="rq-asof">{t('requisition.readAt', readAt(mine.dataUpdatedAt))}</p>}
      {withdrawing && <Withdraw key={withdrawing.id} row={withdrawing} busy={busy} failed={error?.form} close={() => { setWithdrawing(null); setError(null); }} go={async (why) => { if (await act(() => regs[kind].withdraw(withdrawing.id, why), t('requestForm.noteWithdrawn', { docNo: withdrawing.docNo }))) setWithdrawing(null); }} />}
      {mine.isError ? <ErrorState error={mine.error} onRetry={mine.refetch} /> : mine.isPending ? <Skeleton label={t('requestForm.loading')} rows={3} /> : rows.length === 0 ? <div data-testid="rq-empty"><EmptyState compact title={report && (rf.month || rf.status) ? t('requestForm.nothingMatches') : t('requestForm.nothingYet')} /></div> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('requestForm.requestsMade')}>
          <table className="grid" data-testid="rq-table"><thead><tr><th>{t('requestForm.request')}</th><th>{t('requestForm.employee')}</th><th>{t('requestForm.day')}</th>{report && <th className="num">{t('requestForm.hoursCol')}</th>}<th>{t('requestForm.status')}</th><th><span className="sr-only">{t('requestForm.actions')}</span></th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} data-testid="rq-row">
                <td data-label={t('requestForm.request')}>{r.docNo}{r.arrears ? " " + t('requestForm.arrears') : ''}</td><td data-label={t('requestForm.employee')}>{r.employee}</td><td data-label={t('requestForm.day')}>{r.workDate}</td>{report && <td className="num" data-label={t('requestForm.hoursCol')}>{Math.round(((r.minutes ?? 0) / 60) * 100) / 100}</td>}
                <td data-label={t('requestForm.status')}><StatusBadge status={(REQ_STATUS[r.status] ?? [r.status])[0]} label={r.statusLabel} /></td>
                <td data-label={t('requestForm.actions')}>
                  {['DRAFT', 'RETURNED'].includes(r.status) && <button type="button" className="btn btn-small" disabled={busy} onClick={() => act(() => regs[kind].submit(r.id), `${t('requestForm.noteSent', { docNo: r.docNo })}.`)} aria-label={t('requestForm.sendRow', { docNo: r.docNo })} data-testid="rq-submit"><Truncate text={t('requestForm.send')} /></button>}{' '}
                  {r.status === 'SUBMITTED' && <button type="button" className="btn btn-small" disabled={busy} onClick={() => { setError(null); setNote(null); setWithdrawing(r); }} aria-label={t('requestForm.withdrawRow', { docNo: r.docNo })} data-testid="rq-withdraw"><Truncate text={t('requestForm.withdraw')} /></button>}{' '}
                  {r.status === 'DRAFT' && <button type="button" className="btn btn-small" disabled={busy} onClick={() => { if (window.confirm(t('requestForm.deleteConfirm', { docNo: r.docNo }))) act(() => regs[kind].remove(r.id), t('requestForm.noteDeleted', { docNo: r.docNo })); }} aria-label={t('requestForm.deleteRow', { docNo: r.docNo })} data-testid="rq-delete"><Truncate text={t('requestForm.delete')} /></button>}{' '}
                  <a className="btn btn-small" href={`/api/v1/hr/${kind === 'overtime' ? 'overtime-requests' : kind === 'manual' ? 'manual-entries' : 'regularisations'}/${r.id}/print`} target="_blank" rel="noreferrer" aria-label={t('requestForm.printRow', { docNo: r.docNo })}><Truncate text={t('requestForm.print')} /></a>
                </td>
              </tr>))}</tbody></table>
        </div>
      )}
    </div>
  );
}

/** The panel that withdraws a request sent for approval: the reason (at least 5 characters), said on the page before anything is sent. */
function Withdraw({ row, busy, failed, close, go }) {
  const t = useT('hr');
  const [why, setWhy] = useState('');
  const [short, setShort] = useState(null);
  const submit = (e) => {
    e.preventDefault();
    if (why.trim().length < 5) { setShort({ fields: { reason: t('requisition.reasonTooShort') } }); return; }
    setShort(null);
    go(why.trim());
  };
  return (
    <form className="mdm-panel hr-reason" noValidate onSubmit={submit} aria-label={t('requestForm.withdrawTitle', { docNo: row.docNo })} data-testid="rq-withdraw-form">
      <h2 className="h3">{t('requestForm.withdrawTitle', { docNo: row.docNo })}</h2>
      <Field label={t('requestForm.whyWithdraw')} name="reason" error={short}><textarea rows="2" maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} required autoFocus data-testid="rq-withdraw-reason" /></Field>
      {failed && <p className="field-error" role="alert" data-testid="rq-withdraw-error">{failed}</p>}
      <ActionBar><button type="button" className="btn" onClick={close} data-testid="rq-withdraw-close"><Truncate text={t('offerBuilder.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="rq-withdraw-go"><Truncate text={busy ? t('requisition.working') : t('requestForm.withdraw')} /></button></ActionBar>
    </form>
  );
}
