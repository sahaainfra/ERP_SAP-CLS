import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { dayIST, employees, lv } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import { writeParam } from './hrAddress.js';
import './hr-pages.css';

// Apply Leave (HR, part 07.07, FR-03): the type, the dates, half a day, the reason, a certificate where the type asks for one, and who covers the approvals when an approver is away. Before it is saved the page shows what the server works out:
// the days (holidays and weekly offs left out unless the type counts them between leave days), the balance after, the people of the team away on the same days, and what is wrong. It goes to the reporting manager; beyond 10 days or for
// a special type the HR manager also decides. Works on a phone: one column, large fields.
// P214: the type and the dates are in the address (`type=`, `from=`, `to=`), so a link from the calendar or a reload opens the same leave; what is wrong is said in a summary at the top before anything is
// sent (the type, the dates, half a day only for one day, the reason of at least 5 characters, the certificate when asked, and what the server found), each line a link to its field, with the server's refusals in
// the same summary; what was typed stays; saving says it is working and cannot be pressed twice; the half-day choices and the preview in en, hi and te; 44 px targets.
const HALF = ['NONE', 'FIRST', 'SECOND'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const IDS = { employeeId: 'al-employee', leaveTypeId: 'al-f-type', fromDate: 'al-f-from', toDate: 'al-f-to', halfDay: 'al-f-half', reason: 'al-f-reason', attachmentFileId: 'al-f-file', delegateUser: 'al-f-delegate', problems: 'al-f-from' };
/** What is wrong with a leave application before it is saved or sent: a type, the dates (the last not before the first), half a day only for one day, a reason of at least 5 characters, the certificate
 * number when the type asks for one, and (to send) nothing the server's check found. */
export function checkLeave(v, { typeId, documentNeeded = false, problems = [], submit = false } = {}) {
  const out = {};
  if (!typeId) out.leaveTypeId = 'type';
  if (!DAY.test(v.fromDate ?? '')) out.fromDate = 'day';
  if (!DAY.test(v.toDate ?? '')) out.toDate = 'day';
  else if (DAY.test(v.fromDate ?? '') && v.toDate < v.fromDate) out.toDate = 'order';
  if (v.halfDay !== 'NONE' && v.fromDate !== v.toDate) out.halfDay = 'half';
  if ((v.reason ?? '').trim().length < 5) out.reason = 'reason';
  if (documentNeeded && !/^\d+$/.test(String(v.attachmentFileId ?? '').trim())) out.attachmentFileId = 'file';
  if (submit && problems.length) out.problems = 'problems';
  return out;
}
export default function ApplyLeavePage() {
  const tt = useT('hr');
  usePageTitle(tt('applyLeave.applyLeave'));
  const session = useSession();
  const others = (session.data?.permissions ?? []).includes('lv.team.view');
  const me = useQuery({ queryKey: ['hr', 'me'], queryFn: employees.me, retry: false });
  const [v, setV] = useState(() => {
    const p = new URLSearchParams(window.location.search);
    const from = DAY.test(p.get('from') ?? '') ? p.get('from') : dayIST(1);
    const to = DAY.test(p.get('to') ?? '') && p.get('to') >= from ? p.get('to') : from;
    return { employeeId: '', leaveTypeId: /^\d+$/.test(p.get('type') ?? '') ? p.get('type') : '', fromDate: from, toDate: to, halfDay: 'NONE', reason: '', attachmentFileId: '', delegateUser: '' };
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (p) => { setV((x) => ({ ...x, ...p })); if ('leaveTypeId' in p) writeParam('type', p.leaveTypeId); if ('fromDate' in p) writeParam('from', p.fromDate); if ('toDate' in p) writeParam('to', p.toDate); };
  const employeeId = Number(v.employeeId) || me.data?.id || null;
  const types = useQuery({ queryKey: ['lv', 'types', employeeId], queryFn: () => lv.options(employeeId), enabled: Boolean(employeeId), retry: false });
  const typeId = (v.leaveTypeId && types.data?.some((x) => x.id === Number(v.leaveTypeId)) ? v.leaveTypeId : '') || types.data?.[0]?.id || '';
  const ready = Boolean(employeeId && typeId && DAY.test(v.fromDate) && DAY.test(v.toDate) && v.toDate >= v.fromDate);
  const pv = useQuery({ queryKey: ['lv', 'check', employeeId, typeId, v.fromDate, v.toDate, v.halfDay, v.attachmentFileId], queryFn: () => lv.check({ employeeId, leaveTypeId: typeId, fromDate: v.fromDate, toDate: v.toDate, halfDay: v.halfDay, attachmentFileId: v.attachmentFileId || undefined }), enabled: ready, retry: false });
  const bal = useQuery({ queryKey: ['lv', 'balance', employeeId], queryFn: () => lv.balance(employeeId), enabled: Boolean(employeeId), retry: false });
  const type = types.data?.find((t) => t.id === Number(typeId));
  const d = pv.data;
  const body = () => ({ employeeId, leaveTypeId: Number(typeId), fromDate: v.fromDate, toDate: v.toDate, halfDay: v.halfDay, reason: v.reason.trim(), attachmentFileId: v.attachmentFileId ? Number(v.attachmentFileId) : null, delegateUser: v.delegateUser.trim() || null });
  const save = async (submit) => {
    if (busy) return;
    const local = checkLeave(v, { typeId, documentNeeded: Boolean(d?.documentNeeded), problems: d?.problems ?? [], submit });
    if (Object.keys(local).length) { setError({ form: tt('newRequisition.fixBeforeSending'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, m === 'problems' ? (d?.problems ?? []).map((p) => p.message).join(' ') : tt(`applyLeave.check.${m}`)])) }); return; }
    setBusy(true); setError(null);
    try { const out = await lv.applications.create({ ...body(), submit }); navigateTo(`/leave/my?done=${out.docNo}${submit ? '&sent=1' : ''}`, { force: true }); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  const fe = (k) => error?.fields?.[k];
  if (me.isPending && !others) return <Skeleton label={tt('applyLeave.loading')} rows={3} />;
  if (me.isError && !others) return <ErrorState error={me.error} onRetry={me.refetch} />;
  const labels = { employeeId: tt('applyLeave.employeeLeaveEmptyFor'), leaveTypeId: tt('applyLeave.leaveType'), fromDate: tt('applyLeave.from'), toDate: tt('applyLeave.to'), halfDay: tt('applyLeave.halfDay'), reason: tt('applyLeave.reason'), attachmentFileId: tt('applyLeave.certificateNumberOfThe'), delegateUser: tt('applyLeave.whoCoversYourApprovals'), problems: tt('applyLeave.whatThisLeaveTakes') };
  return (
    <section aria-labelledby="al-title" data-testid="apply-leave" className="hr-cls hr-workspace">
      <PageHeader id="al-title" title={tt('applyLeave.applyLeave')} />
      <div data-testid="al-error"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? 'al-f-from', labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={tt('newRequisition.correlationId')} testid="al-summary" /></div>
      <form className="mdm-fields" noValidate aria-label={tt('applyLeave.applyLeave')} onSubmit={(e) => { e.preventDefault(); save(false); }}>
        {others && <LookupField id="al-employee" label={tt('applyLeave.employeeLeaveEmptyFor')} lookup="hr/employees" value={v.employeeId} onChange={(x) => set({ employeeId: x, leaveTypeId: '' })} error={fe('employeeId')} />}
        <Field label={tt('applyLeave.leaveType')} name="leaveTypeId" error={error}><select id="al-f-type" value={typeId} onChange={(e) => set({ leaveTypeId: e.target.value })} data-testid="al-type">{(types.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}{t.paid ? '' : ` ${tt('applyLeave.unpaid')}`}</option>)}</select></Field>
        <Field label={tt('applyLeave.from')} name="fromDate" error={error}><input id="al-f-from" type="date" value={v.fromDate} onChange={(e) => set({ fromDate: e.target.value, ...(v.toDate < e.target.value ? { toDate: e.target.value } : {}) })} data-testid="al-from" /></Field>
        <Field label={tt('applyLeave.to')} name="toDate" error={error}><input id="al-f-to" type="date" value={v.toDate} min={v.fromDate} onChange={(e) => set({ toDate: e.target.value })} data-testid="al-to" /></Field>
        {(type?.rules.allowHalfDay ?? true) && <Field label={tt('applyLeave.halfDay')} name="halfDay" error={error}><select id="al-f-half" value={v.halfDay} onChange={(e) => set({ halfDay: e.target.value, ...(e.target.value === 'NONE' ? {} : { toDate: v.fromDate }) })} data-testid="al-half">{HALF.map((k) => <option key={k} value={k}>{tt(`applyLeave.half.${k}`)}</option>)}</select></Field>}
        <Field label={tt('applyLeave.reason')} name="reason" error={error}><textarea id="al-f-reason" rows="3" maxLength={500} value={v.reason} onChange={(e) => set({ reason: e.target.value })} data-testid="al-reason" /></Field>
        {d?.documentNeeded && <Field label={tt('applyLeave.certificateNumberOfThe')} name="attachmentFileId" error={error}><input id="al-f-file" inputMode="numeric" value={v.attachmentFileId} onChange={(e) => set({ attachmentFileId: e.target.value })} data-testid="al-file" /></Field>}
        <Field label={tt('applyLeave.whoCoversYourApprovals')} name="delegateUser" error={error}><input id="al-f-delegate" value={v.delegateUser} maxLength={60} onChange={(e) => set({ delegateUser: e.target.value })} data-testid="al-delegate" /></Field>
      </form>
      <div className="mdm-panel" aria-live="polite" data-testid="al-preview">
        <h2>{tt('applyLeave.whatThisLeaveTakes')}</h2>
        {pv.isPending && ready ? <Skeleton label={tt('applyLeave.workingItOut')} rows={2} /> : pv.isError ? <ErrorState error={pv.error} onRetry={pv.refetch} /> : !d ? <p className="muted">{tt('applyLeave.chooseTheTypeAnd')}</p> : (
          <>
            <p data-testid="al-days"><strong>{tt(d.days === 1 ? 'applyLeave.oneDay' : 'applyLeave.nDays', { days: d.days ?? '' })}</strong>{d.sandwiched ? ` ${tt('applyLeave.sandwiched', { n: d.sandwiched })}` : ''}{d.offDays ? ` · ${tt('applyLeave.offDays', { n: d.offDays })}` : ''}</p>
            {d.balance && <p data-testid="al-balance">{tt('applyLeave.balanceNow', { remaining: d.balance.remaining ?? '' })}{d.balance.reserved ? `, ${tt('applyLeave.reservedWaiting', { n: d.balance.reserved })}` : ''}{' '}{tt('applyLeave.afterThisLeave', { after: d.balance.after ?? '' })}</p>}
            {d.band === 'EXTENDED' && <p className="muted">{tt('applyLeave.theHrManagerAlso')}</p>}
            {d.clashes.length > 0 && <p className="mdm-banner" data-testid="al-clash">{tt('applyLeave.awayOnTheSame', { v: d.clashes.map((c) => `${c.name} (${c.from} – ${c.to}${c.status === 'SUBMITTED' ? `, ${tt('applyLeave.waiting')}` : ''})`).join('; ') })}</p>}
            {d.problems.length > 0 && <ul className="field-error" role="alert" data-testid="al-problems">{d.problems.map((p) => <li key={p.message}>{p.message}</li>)}</ul>}
          </>
        )}
      </div>
      {bal.data && <p className="muted small" data-testid="al-balances">{tt('applyLeave.balancesDays')}{' '}{bal.data.map((b) => `${b.code} ${b.remaining}`).join(' · ')}</p>}
      <ActionBar>
        <button type="button" className="btn" onClick={() => navigateTo('/leave/my')} data-testid="al-cancel"><Truncate text={tt('applyLeave.cancel')} /></button>
        <button type="button" className="btn" disabled={busy || !employeeId} aria-busy={busy} onClick={() => save(false)} data-testid="al-save"><Truncate text={tt('applyLeave.saveDraft')} /></button>
        <button type="button" className="btn btn-primary" disabled={busy || !employeeId} aria-busy={busy} onClick={() => save(true)} data-testid="al-send"><Truncate text={busy ? tt('applyLeave.saving') : tt('applyLeave.sendForApproval')} /></button>
      </ActionBar>
      <p className="small hr-links"><Link to="/leave/my"><Truncate text={tt('applyLeave.myLeave')} /></Link></p>
    </section>
  );
}
