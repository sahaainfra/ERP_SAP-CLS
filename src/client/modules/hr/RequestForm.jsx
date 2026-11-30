import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { Field, errorInfo } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { BAND_TEXT, MANUAL_ENTRIES, REQ_STATUS, dayIST, employees, regs } from './api.js';
import { useT } from '../../platform/i18n/index.js';

// The form of a request about a day of attendance (part 07.06): a regularisation of the punches, an overtime request or a manual entry. The person asks for themself; a supervisor or HR names the employee. A day in a locked period is raised as
// arrears and says so. Below the form are the requests made, with what can be done with each (send, withdraw, cancel, amend, delete, print).
const LABELS = { regularisation: 'Regularisation', overtime: 'Overtime request', manual: 'Manual attendance entry' };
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
  const mine = useQuery({ queryKey: ['hr', 'regs', kind], queryFn: () => regs[kind].list({ pageSize: 25 }), retry: false });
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
    setBusy(true); setError(null); setNote(null);
    try {
      const out = await regs[kind].create({ ...body(), submit });
      setNote(`${out.docNo} ${submit ? 'was sent for approval' : 'was saved as a draft'}${out.band && out.band !== 'STANDARD' ? `: ${BAND_TEXT[out.band]}` : ''}.`);
      setV(null); qc.invalidateQueries({ queryKey: ['hr', 'regs'] });
    } catch (e) {
      const info = errorInfo(e);
      if (e?.code === 'PERIOD_LOCKED' || /locked/i.test(info.form ?? '')) { set({ arrears: false }); }
      setError(info);
    } finally { setBusy(false); }
  };
  const act = async (fn, done) => { setError(null); setNote(null); try { await fn(); setNote(done); qc.invalidateQueries({ queryKey: ['hr', 'regs'] }); } catch (e) { setError(errorInfo(e)); } };
  const rows = mine.data?.data ?? [];
  return (
    <div data-testid={testid}>
      {error?.form && <p className="field-error" role="alert" data-testid="rq-error">{error.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="rq-note">{note}</p>}
      {!others && me.isError && <p className="field-error" role="alert" data-testid="rq-no-employee">{errorInfo(me.error).form ?? t('requestForm.yourUserAccountIs')}</p>}
      <form className="mdm-fields" onSubmit={(e) => { e.preventDefault(); save(false); }}>
        {others
          ? <LookupField id="rq-employee" label={t('requestForm.employee')} lookup="hr/employees" value={form.employeeId} onChange={(x) => set({ employeeId: x })} error={fe('employeeId')} required />
          : <Field label={t('requestForm.employee')} name="employeeId" error={error}><input value={me.data ? `${me.data.fullName ?? me.data.name ?? ''} (${me.data.code ?? me.data.empCode ?? ''})` : '…'} readOnly data-testid="rq-me" /></Field>}
        <Field label={t('requestForm.day')} name="workDate" error={error}><input type="date" value={form.workDate} onChange={(e) => set({ workDate: e.target.value })} data-testid="rq-date" /></Field>
        {kind === 'regularisation' && <>
          <Field label={t('requestForm.inTime')} name="requestedIn" error={error}><input type="datetime-local" value={form.requestedIn} onChange={(e) => set({ requestedIn: e.target.value })} data-testid="rq-in" /></Field>
          <Field label={t('requestForm.outTime')} name="requestedOut" error={error}><input type="datetime-local" value={form.requestedOut} onChange={(e) => set({ requestedOut: e.target.value })} data-testid="rq-out" /></Field>
        </>}
        {kind === 'overtime' && <>
          <Field label={t('requestForm.when')} name="otType" error={error}><select value={form.otType} onChange={(e) => set({ otType: e.target.value })} data-testid="rq-ottype"><option value="POST">{t('requestForm.afterTheWorkClaim')}</option><option value="PRE">{t('requestForm.beforeTheWorkApproval')}</option></select></Field>
          <Field label={t('requestForm.hours')} name="minutes" error={error}><input type="number" min="0.25" max="12" step="0.25" value={form.hours} onChange={(e) => set({ hours: e.target.value })} data-testid="rq-hours" /></Field>
        </>}
        {kind === 'manual' && <>
          <Field label={t('requestForm.entry')} name="entryStatus" error={error}><select value={form.entryStatus} onChange={(e) => set({ entryStatus: e.target.value })} data-testid="rq-entry">{MANUAL_ENTRIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label={t('requestForm.inTimeOptional')} name="inTime" error={error}><input type="datetime-local" value={form.inTime} onChange={(e) => set({ inTime: e.target.value })} data-testid="rq-in" /></Field>
          <Field label={t('requestForm.outTimeOptional')} name="outTime" error={error}><input type="datetime-local" value={form.outTime} onChange={(e) => set({ outTime: e.target.value })} data-testid="rq-out" /></Field>
        </>}
        <Field label={t('requestForm.reason')} name="reason" error={error}><textarea rows="3" value={form.reason} onChange={(e) => set({ reason: e.target.value })} data-testid="rq-reason" /></Field>
        <label className="check"><input type="checkbox" checked={form.arrears} onChange={(e) => set({ arrears: e.target.checked })} data-testid="rq-arrears" />{' '}{t('requestForm.theDayIsIn')}</label>
      </form>
      <div className="actions">
        <button type="button" className="btn" disabled={busy || (!others && !me.data)} onClick={() => save(false)} data-testid="rq-save">{t('requestForm.saveDraft')}</button>
        <button type="button" className="btn btn-primary" disabled={busy || (!others && !me.data)} onClick={() => save(true)} data-testid="rq-send">{busy ? t('requestForm.saving') : t('requestForm.sendForApproval')}</button>
      </div>
      <h2>{t('requestForm.sMade', { v: LABELS[kind] ?? '' })}</h2>
      {mine.isError ? <ErrorState error={mine.error} onRetry={mine.refetch} /> : mine.isPending ? <Skeleton label={t('requestForm.loading')} rows={3} /> : rows.length === 0 ? <p className="muted" data-testid="rq-empty">{t('requestForm.nothingYet')}</p> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('requestForm.requestsMade')}>
          <table className="grid" data-testid="rq-table"><thead><tr><th>{t('requestForm.request')}</th><th>{t('requestForm.employee')}</th><th>{t('requestForm.day')}</th><th>{t('requestForm.status')}</th><th><span className="sr-only">{t('requestForm.actions')}</span></th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} data-testid="rq-row">
                <td data-label="Request">{r.docNo}{r.arrears ? " " + t('requestForm.arrears') : ''}</td><td data-label="Employee">{r.employee}</td><td data-label="Day">{r.workDate}</td>
                <td data-label="Status"><StatusBadge status={(REQ_STATUS[r.status] ?? [r.status])[0]} label={r.statusLabel} /></td>
                <td data-label="Actions">
                  {['DRAFT', 'RETURNED'].includes(r.status) && <button type="button" className="btn btn-small" onClick={() => act(() => regs[kind].submit(r.id), `${r.docNo} was sent for approval.`)} data-testid="rq-submit">{t('requestForm.send')}</button>}{' '}
                  {r.status === 'SUBMITTED' && <button type="button" className="btn btn-small" onClick={() => { const why = window.prompt('Why do you withdraw it? (at least 5 characters)'); if (why) act(() => regs[kind].withdraw(r.id, why), `${r.docNo} was withdrawn.`); }} data-testid="rq-withdraw">{t('requestForm.withdraw')}</button>}{' '}
                  {r.status === 'DRAFT' && <button type="button" className="btn btn-small" onClick={() => act(() => regs[kind].remove(r.id), `${r.docNo} was deleted.`)} data-testid="rq-delete">{t('requestForm.delete')}</button>}{' '}
                  <a className="btn btn-small" href={`/api/v1/hr/${kind === 'overtime' ? 'overtime-requests' : kind === 'manual' ? 'manual-entries' : 'regularisations'}/${r.id}/print`} target="_blank" rel="noreferrer">{t('requestForm.print')}</a>
                </td>
              </tr>))}</tbody></table>
        </div>
      )}
    </div>
  );
}
