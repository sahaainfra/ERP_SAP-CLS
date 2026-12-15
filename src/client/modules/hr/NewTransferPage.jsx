import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { KINDS, dayIST, deploy } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import './hr-pages.css';

// Transfer Request (HR, part 07.03): the employee, transfer or secondment, the receiving project, site and crew, the role there, the last day at the old place (relieving) and the first day at the new one (joining),
// the return date of a secondment, the reason, and whether travel and accommodation are needed. It goes to the current project manager, the receiving project manager (another project) and the HR manager; when it is
// approved the old posting ends on the relieving date and the new one starts on the joining date. A draft or returned transfer opened with ?id= is corrected here.
// P196: before anything is sent the form checks what the server checks (the employee, the receiving project, a relieving date today or later, a joining date after it, the return date of a secondment
// after the joining, a reason of at least 5 characters) and says every problem in a summary at the top, each a link to its field, with the server's refusals in the same summary; what was typed stays;
// the buttons say they are working and cannot be pressed twice; Cancel asks first when something was typed; 44 px targets; the texts in en, hi and te.
const IDS = { employeeId: 'nt-employee', kind: 'nt-f-kind', toProjectId: 'nt-project', toSiteId: 'nt-site', toCrewId: 'nt-crew', siteRole: 'nt-f-role', relieveDate: 'nt-f-relieve', joinDate: 'nt-f-join', returnDate: 'nt-f-return', reason: 'nt-f-reason' };
/** What is wrong with a transfer request before it is sent (the same rules as the server). */
export function checkTransfer(v, today) {
  const out = {};
  if (!v.employeeId) out.employeeId = 'employee';
  if (!v.toProjectId) out.toProjectId = 'project';
  if (!v.relieveDate) out.relieveDate = 'relieve';
  else if (v.relieveDate < today) out.relieveDate = 'relievePast';
  if (!v.joinDate) out.joinDate = 'join';
  else if (v.relieveDate && v.joinDate <= v.relieveDate) out.joinDate = 'joinBeforeRelieve';
  if (v.kind === 'SECONDMENT') { if (!v.returnDate) out.returnDate = 'return'; else if (v.joinDate && v.returnDate <= v.joinDate) out.returnDate = 'returnBeforeJoin'; }
  if (v.reason.trim().length < 5) out.reason = 'reason';
  return out;
}
const blank = () => ({ employeeId: '', kind: 'TRANSFER', toProjectId: '', toSiteId: '', toCrewId: '', siteRole: '', relieveDate: dayIST(7), joinDate: dayIST(8), returnDate: '', reason: '', travelRequired: false, accommodationRequired: false });
const num = (v) => (v === '' || v == null ? null : Number(v));
export default function NewTransferPage() {
  const tt = useT('hr');
  const editId = Number(new URLSearchParams(window.location.search).get('id')) || null;
  usePageTitle(editId ? tt('newTransfer.transferCorrect') : tt('newTransfer.transferRequest'));
  const existing = useQuery({ queryKey: ['hr', 'trf', editId], queryFn: () => deploy.transfers.get(editId), enabled: Boolean(editId), retry: false });
  const [v, setV] = useState(blank);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (p) => setV((x) => ({ ...x, ...p }));
  useEffect(() => {
    const t = existing.data; if (!t) return;
    setV({ employeeId: t.employeeId, kind: t.kind, toProjectId: t.toProjectId, toSiteId: t.toSiteId ?? '', toCrewId: t.toCrewId ?? '', siteRole: t.siteRole ?? '', relieveDate: t.relieveDate, joinDate: t.joinDate, returnDate: t.returnDate ?? '', reason: t.reason, travelRequired: t.travelRequired, accommodationRequired: t.accommodationRequired });
  }, [existing.data]);
  if (editId && existing.isPending) return <Skeleton label={tt('newTransfer.loadingTheTransfer')} rows={4} />;
  if (editId && existing.isError) return <ErrorState error={existing.error} onRetry={existing.refetch} />;
  const body = () => ({ employeeId: num(v.employeeId), kind: v.kind, toProjectId: num(v.toProjectId), toSiteId: num(v.toSiteId), toCrewId: num(v.toCrewId), siteRole: v.siteRole.trim() || null, relieveDate: v.relieveDate, joinDate: v.joinDate, returnDate: v.kind === 'SECONDMENT' ? v.returnDate || null : null, reason: v.reason.trim(), travelRequired: v.travelRequired, accommodationRequired: v.accommodationRequired });
  const save = async (submit) => {
    if (busy) return;
    const local = checkTransfer(v, dayIST(0));
    if (Object.keys(local).length) { setError({ form: tt('newRequisition.fixBeforeSending'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, tt(`newTransfer.check.${m}`)])) }); return; }
    setBusy(true); setError(null);
    try {
      const out = editId ? await deploy.transfers.update(editId, { ...body(), version: existing.data.rowVersion }) : await deploy.transfers.create({ ...body(), submit });
      if (editId && submit) await deploy.transfers.submit(editId);
      navigateTo(`/hr/transfers/transfer?id=${out.id}${submit ? '&sent=1' : ''}`, { force: true });
    } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  const fe = (k) => error?.fields?.[k];
  const labels = { employeeId: tt('newTransfer.employee'), kind: tt('newTransfer.kind'), toProjectId: tt('newTransfer.toProject'), toSiteId: tt('newTransfer.toSite'), toCrewId: tt('newTransfer.crewOrGangThere'), siteRole: tt('newTransfer.roleThere'), relieveDate: tt('newTransfer.lastDayAtThe'), joinDate: tt('newTransfer.firstDayAtThe'), returnDate: tt('newTransfer.returnsOn'), reason: tt('newTransfer.reason') };
  const items = Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? 'nt-employee', labels[k] ?? k, m]);
  const typed = editId ? false : JSON.stringify({ ...v, relieveDate: '', joinDate: '' }) !== JSON.stringify({ ...blank(), relieveDate: '', joinDate: '' });
  const cancel = () => { if (!typed || window.confirm(tt('newRequisition.leaveTyped'))) navigateTo(editId ? `/hr/transfers/transfer?id=${editId}` : '/hr/transfers'); };
  return (
    <section aria-labelledby="nt-title" data-testid="new-transfer" className="hr-cls hr-workspace">
      <p className="hr-back"><Link to="/hr/transfers"><Truncate text={tt('newTransfer.transfers')} /></Link></p>
      <PageHeader id="nt-title" title={editId ? tt('newTransfer.existing', { no: existing.data?.docNo }) : tt('newTransfer.transferRequest')} />
      <div data-testid="nt-error"><FormSummary title={error?.form ?? ''} items={items} correlationId={error?.correlationId} correlationLabel={tt('newRequisition.correlationId')} testid="nt-summary" /></div>
      <form className="mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); save(false); }}>
        <LookupField id="nt-employee" label={tt('newTransfer.employee')} lookup="hr/employees" value={v.employeeId} onChange={(x) => set({ employeeId: x })} error={fe('employeeId')} required disabled={Boolean(editId)} />
        <Field label={tt('newTransfer.kind')} name="kind" error={error}><select id="nt-f-kind" value={v.kind} onChange={(e) => set({ kind: e.target.value })} data-testid="nt-kind">{KINDS.map(([k, l]) => <option key={k} value={k}>{optionLabel(l)}</option>)}</select></Field>
        <LookupField id="nt-project" label={tt('newTransfer.toProject')} lookup="iam/projects" value={v.toProjectId} onChange={(x) => set({ toProjectId: x, toSiteId: '', toCrewId: '' })} error={fe('toProjectId')} required />
        <LookupField id="nt-site" label={tt('newTransfer.toSite')} lookup="iam/sites" parent={v.toProjectId || undefined} parentLabel="project" value={v.toSiteId} onChange={(x) => set({ toSiteId: x, toCrewId: '' })} error={fe('toSiteId')} />
        <LookupField id="nt-crew" label={tt('newTransfer.crewOrGangThere')} lookup="hr/crews" parent={v.toSiteId || undefined} parentLabel="site" value={v.toCrewId} onChange={(x) => set({ toCrewId: x })} error={fe('toCrewId')} />
        <Field label={tt('newTransfer.roleThere')} name="siteRole" error={error}><input id="nt-f-role" value={v.siteRole} maxLength={80} onChange={(e) => set({ siteRole: e.target.value })} data-testid="nt-role" /></Field>
        <Field label={tt('newTransfer.lastDayAtThe')} name="relieveDate" error={error}><input id="nt-f-relieve" type="date" value={v.relieveDate} onChange={(e) => set({ relieveDate: e.target.value })} data-testid="nt-relieve" /></Field>
        <Field label={tt('newTransfer.firstDayAtThe')} name="joinDate" error={error}><input id="nt-f-join" type="date" value={v.joinDate} onChange={(e) => set({ joinDate: e.target.value })} data-testid="nt-join" /></Field>
        {v.kind === 'SECONDMENT' && <Field label={tt('newTransfer.returnsOn')} name="returnDate" error={error}><input id="nt-f-return" type="date" value={v.returnDate} onChange={(e) => set({ returnDate: e.target.value })} data-testid="nt-return" /></Field>}
        <Field label={tt('newTransfer.reason')} name="reason" error={error}><textarea id="nt-f-reason" rows="3" value={v.reason} onChange={(e) => set({ reason: e.target.value })} data-testid="nt-reason" /></Field>
        <label className="check"><input type="checkbox" checked={v.travelRequired} onChange={(e) => set({ travelRequired: e.target.checked })} data-testid="nt-travel" />{' '}{tt('newTransfer.travelIsNeeded')}</label>
        <label className="check"><input type="checkbox" checked={v.accommodationRequired} onChange={(e) => set({ accommodationRequired: e.target.checked })} data-testid="nt-accommodation" />{' '}{tt('newTransfer.accommodationIsNeeded')}</label>
      </form>
      <ActionBar>
        <button type="button" className="btn" onClick={cancel} data-testid="nt-cancel"><Truncate text={tt('newTransfer.cancel')} /></button>
        <button type="button" className="btn" disabled={busy} aria-busy={busy} onClick={() => save(false)} data-testid="nt-save"><Truncate text={tt('newTransfer.saveDraft')} /></button>
        <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy} onClick={() => save(true)} data-testid="nt-send"><Truncate text={busy ? tt('newTransfer.saving') : tt('newTransfer.sendForApproval')} /></button>
      </ActionBar>
    </section>
  );
}
