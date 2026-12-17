import WorkShortcut from '../ui/WorkShortcut.jsx';
import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { RegisterTable } from './HrTables.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { DiscussionTab, TimelineTab } from '../../platform/collab/CollabTabs.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { CHANGE_STATUS, DOC_TYPES, EMPLOYMENT_STATUS, EVENT_LABELS, EVENT_TYPES, RECORD_STATUS, dayIST, employees, todayIST } from './api.js';
import { AddressFields, ContactsEditor, EmploymentFields, addressOrNull, blankAddress, blankContact, contactsOut } from './HrForms.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useFlagOn } from '../../platform/shell/api.js';
import { mdm } from '../mdm/api.js';
import { useT, translate } from '../../platform/i18n/index.js';
import { readAt, shownTab, useAddressTab } from './hrAddress.js';
import './hr-pages.css';

// Employee 360 (HR, part 07.01): one employee. Header: code, name, record status (Draft to Approved) and employment status (Active, Notice, Separated, Absconding), department, designation, grade, type, joining, manager, work
// location and user account, with the actions allowed for this person and status: send a draft for approval, correct it, withdraw, cancel, amend (personal, employment, statutory, bank, status), create or link the user account,
// print. Tabs: Personal · Employment · Statutory (restricted) · Bank (restricted, masked, shown on request and logged) · Documents (with expiry) · History (promotions, transfers, increments, with effective dates) ·
// Changes (requests and their dates) · Approvals · Timeline · Discussion · and a tab for each part that holds data for the person (attendance, leave, assets, training) once it is in use.
// `?me=1` (or no `id`) opens the signed-in person's own record, where they ask for a change of their contact details; any signed-in person may open the page, the service decides what they see.
// P178: the tab is in the address (`tab=`, kept on reload, a link and Back; a tab the person may not see opens the first); the time the record was read is said under the header; 44 px targets.
const BASE_TABS = [['personal', 'people.personal'], ['employment', 'newEmployee.employment'], ['statutory', 'people.statutory'], ['bank', 'people.bank'], ['documents', 'newEmployee.documents'], ['history', 'people.history'], ['changes', 'employee360.changes'], ['approvals', 'offerBuilder.approvals'], ['timeline', 'policyEditor.tab.timeline'], ['discussion', 'policyEditor.tab.discussion']];
const DOC_STATE = { EXPIRED: ['OVERDUE', 'people.expired'], DUE: ['AT_RISK', 'people.expiresSoon'], VALID: ['ACTIVE', 'employee360.valid'], NO_EXPIRY: ['ACTIVE', 'people.noExpiry'] };
const yn = (b) => (b ? translate('hr', 'policyAssignment.yes') : translate('hr', 'people.no'));
const addrText = (a) => (a ? [a.line, a.city, a.stateCode, a.pin].filter(Boolean).join(', ') : null);
export default function Employee360Page() {
  const t = useT('hr');
  const sp = new URLSearchParams(window.location.search);
  const id = Number(sp.get('id')) || null;
  const mine = sp.get('me') === '1' || !id; // without an employee chosen the page shows the signed-in person's own record
  const q = useQuery({ queryKey: ['hr', 'employee', mine ? 'me' : id], queryFn: () => (mine ? employees.me() : employees.get(id)), enabled: mine || Boolean(id), retry: false });
  usePageTitle(q.data ? `${q.data.code} ${q.data.name}` : t('employee360.employee360'));
  const [tab0, setTab] = useAddressTab('personal');
  const v8 = useFlagOn('ff.mdm.p16608'); // part 166.8: the salary tab with the wages under the Code on Wages
  if (q.error?.status === 403) return <NoPermission what="employees" permission="hr.employee.team.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('employee360.loadingTheEmployee')} rows={6} />;
  const e = q.data;
  const restricted = e.accessLevel === 'team';
  const tabs = [...BASE_TABS.map(([key, label]) => [key, t(label)]).filter(([k]) => !(restricted && ['documents', 'changes'].includes(k))), ...(v8 && !mine && !restricted && !e.masked ? [['salary', translate('hr', 'people.salary')]] : []), ...(e.relatedTabs ?? []).map((r) => [`rel-${r.code}`, r.label])];
  const tab = shownTab(tab0, tabs);
  const onKey = (ev) => { const i = tabs.findIndex(([k]) => k === tab); const n = ev.key === 'ArrowRight' ? tabs[(i + 1) % tabs.length] : ev.key === 'ArrowLeft' ? tabs[(i - 1 + tabs.length) % tabs.length] : null; if (n) { ev.preventDefault(); setTab(n[0]); document.getElementById(`e3-tab-${n[0]}`)?.focus(); } };
  const [recStatus, recLabel] = RECORD_STATUS[e.status];
  const [empStatus, empLabel] = EMPLOYMENT_STATUS[e.employmentStatus];
  return (
    <section aria-labelledby="e3-title" data-testid="employee-page" className="hr-cls hr-workspace">
      <p className="hr-back"><Link to="/hr/employees"><Truncate text={t('employee360.employeeDirectory')} /></Link></p>
      {sp.get('sent') === '1' && <p className="mdm-banner" role="status" data-testid="e3-sent">{t('employee360.sentForApprovalTo')}</p>}
      <header className="op-header">
        <PageHeader id="e3-title" title={<>{e.code} · {e.name}</>} status={<StatusBadge status={recStatus} label={optionLabel(recLabel)} />} actions={<>{e.status === 'APPROVED' && <StatusBadge status={empStatus} label={optionLabel(empLabel)} />}</>} />
      <WorkShortcut />
        <dl className="op-figures">
          <div><dt>{t('employee360.department')}</dt><dd data-testid="e3-department">{e.department ?? '—'}</dd></div><div><dt>{t('employee360.designation')}</dt><dd data-testid="e3-designation">{e.designation ?? '—'}{e.grade ? ` (${e.grade})` : ''}</dd></div><div><dt>{t('employee360.type')}</dt><dd>{e.employmentTypeLabel}</dd></div>
          <div><dt>{t('employee360.joined')}</dt><dd>{formatDate(e.doj)}</dd></div><div><dt>{t('employee360.reportsTo')}</dt><dd>{e.manager ? <Link to={`/hr/employees/employee?id=${e.managerId}`}>{e.manager.emp_code} {e.manager.full_name}</Link> : '—'}</dd></div>
          <div><dt>{t('employee360.worksAt')}</dt><dd>{e.locationType === 'SITE' ? translate('hr', 'employee360.siteName', { site: e.site ?? e.project ?? '' }) : t('employee360.headOffice')}</dd></div>
          {e.user !== undefined && <div><dt>{t('employee360.userAccount')}</dt><dd data-testid="e3-user">{e.user ? `${e.user.username} (${String(e.user.lifecycle).toLowerCase()})` : t('employee360.none')}</dd></div>}
          {e.lastWorkingDate && <div><dt>{t('employee360.lastWorkingDay')}</dt><dd>{formatDate(e.lastWorkingDate)}</dd></div>}
          {e.masked && !restricted && <div><dt>{t('employee360.statutoryAndBank')}</dt><dd>{t('employee360.maskedForYourRole')}</dd></div>}
        </dl>
        <p className="muted small hr-asof" data-testid="e3-asof">{t('employee360.readAt', readAt(q.dataUpdatedAt))}</p>
        <Actions e={e} mine={mine} />
      </header>
      <div role="tablist" aria-label={t('employee360.employeeSections')} className="op-tabs" onKeyDown={onKey}>{tabs.map(([k, l]) => <button key={k} type="button" role="tab" id={`e3-tab-${k}`} aria-selected={tab === k} aria-controls={`e3-panel-${k}`} tabIndex={tab === k ? 0 : -1} className={`op-tab${tab === k ? ' is-active' : ''}`} onClick={() => setTab(k)} data-testid={`e3-tab-${k}`}><Truncate text={l} /></button>)}</div>
      <div role="tabpanel" id={`e3-panel-${tab}`} aria-labelledby={`e3-tab-${tab}`} className="op-panel" tabIndex={0}>
        {tab === 'personal' && <Personal e={e} />}
        {tab === 'employment' && <Employment e={e} />}
        {tab === 'statutory' && <Statutory e={e} />}
        {tab === 'salary' && v8 && <Salary e={e} />}
        {tab === 'bank' && <Banks e={e} />}
        {tab === 'documents' && <Documents e={e} />}
        {tab === 'history' && <History e={e} />}
        {tab === 'changes' && <Changes e={e} />}
        {tab === 'approvals' && <Approvals e={e} />}
        {tab === 'timeline' && <TimelineTab entity="hr_employee" id={e.id} />}
        {tab === 'discussion' && <DiscussionTab entity="hr_employee" id={e.id} />}
        {tab.startsWith('rel-') && <ul className="mdm-list">{(e.relatedTabs.find((r) => `rel-${r.code}` === tab)?.items ?? []).map((x) => <li key={x.label}>{x.route ? <Link to={x.route}>{x.label}</Link> : x.label} {x.value}</li>)}</ul>}
      </div>
    </section>
  );
}

function useRun(e) {
  const qc = useQueryClient();
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const run = async (fn, done) => { setError(null); setNote(null); try { const out = await fn(); if (done) setNote(typeof done === 'function' ? done(out) : done); qc.invalidateQueries({ queryKey: ['hr'] }); return out; } catch (err) { setError(errorInfo(err)); return null; } };
  return { run, error, note, setNote, e };
}

function Actions({ e, mine }) {
  const t = useT('hr');
  const { run, error, note } = useRun(e);
  const [mode, setMode] = useState(null);
  const [reason, setReason] = useState('');
  const can = e.canAmend || e.isSelf;
  const confirm = async (fn, text) => { await run(fn, text); setMode(null); setReason(''); };
  return (
    <div data-testid="e3-actions">
      <div className="actions-row">
        {e.canSubmit && <button type="button" className="btn btn-primary" onClick={() => run(() => employees.submit(e.id), translate('hr', 'policyEditor.sentForApproval'))} data-testid="e3-submit"><Truncate text={t('employee360.sendForApproval')} /></button>}
        {e.canEdit && <button type="button" className="btn" onClick={() => navigateTo(`/hr/employees/new?id=${e.id}`)} data-testid="e3-edit">{e.status === 'RETURNED' ? t('employee360.correct') : t('employee360.edit')}</button>}
        {e.status === 'SUBMITTED' && <button type="button" className="btn" onClick={() => setMode('withdraw')} data-testid="e3-withdraw"><Truncate text={t('employee360.withdraw')} /></button>}
        {['SUBMITTED', 'RETURNED'].includes(e.status) && e.canCancel && <button type="button" className="btn" onClick={() => setMode('cancel')} data-testid="e3-cancel"><Truncate text={t('employee360.cancel')} /></button>}
        {e.canDelete && <button type="button" className="btn" onClick={() => { if (window.confirm(translate('hr', 'deployment.deleteConfirm'))) run(() => employees.remove(e.id)).then(() => navigateTo('/hr/employees')); }} data-testid="e3-delete"><Truncate text={t('employee360.deleteDraft')} /></button>}
        {e.status === 'APPROVED' && can && <button type="button" className="btn" onClick={() => setMode('amend')} data-testid="e3-amend">{mine ? t('employee360.askForAChange') : t('employee360.amend')}</button>}
        {e.status === 'APPROVED' && e.canLinkUser && !e.user && <button type="button" className="btn" onClick={() => setMode('user')} data-testid="e3-user-btn"><Truncate text={t('employee360.createOrLinkA')} /></button>}
        {e.canPrint && !mine && <a className="btn" href={`/api/v1/hr/employees/${e.id}/print`} target="_blank" rel="noreferrer" data-testid="e3-print"><Truncate text={t('employee360.print')} /></a>}
      </div>
      {(mode === 'withdraw' || mode === 'cancel') && <form className="mdm-panel" onSubmit={(ev) => { ev.preventDefault(); confirm(() => (mode === 'withdraw' ? employees.withdraw(e.id, reason) : employees.cancel(e.id, reason)), mode === 'withdraw' ? translate('hr', 'requisition.noteWithdrawn') : translate('hr', 'policyEditor.noteCancelled')); }}>
        <Field label={t('employee360.reasonRequired')} name="reason" error={error}><textarea rows="2" required minLength={5} value={reason} onChange={(ev) => setReason(ev.target.value)} data-testid="e3-reason" /></Field>
        <ActionBar><button type="button" className="btn" onClick={() => setMode(null)}><Truncate text={t('employee360.close')} /></button><button type="submit" className="btn btn-primary" data-testid="e3-reason-go"><Truncate text={t('employee360.confirm')} /></button></ActionBar></form>}
      {mode === 'amend' && <Amend e={e} mine={mine} onDone={(msg) => { setMode(null); return msg; }} close={() => setMode(null)} />}
      {mode === 'user' && <UserLink e={e} close={() => setMode(null)} />}
      {note && <p role="status" className="mdm-banner" data-testid="e3-note">{note}</p>}
      {error?.form && !mode && <p className="field-error" role="alert">{error.form}</p>}
    </div>
  );
}

function UserLink({ e, close }) {
  const t = useT('hr');
  const { run, error, note } = useRun(e);
  const [pick, setPick] = useState('');
  const [invite, setInvite] = useState(true);
  return (
    <div className="mdm-panel" data-testid="e3-user-panel">
      <h3>{t('employee360.userAccount')}</h3>
      <p className="muted small">{t('employee360.theAccountGetsThe')}</p>
      <div className="actions-row"><label className="check"><input type="checkbox" checked={invite} onChange={(ev) => setInvite(ev.target.checked)} />{' '}{t('employee360.sendAnInvitation')}</label>
        <button type="button" className="btn btn-primary" onClick={() => run(() => employees.createUser(e.id, { invite }), translate('hr', 'people.theAccountWasCreatedAndLinked'))} data-testid="e3-user-create"><Truncate text={t('employee360.createFromThisEmployee')} /></button></div>
      <LookupField id="e3-link-user" label={t('employee360.orLinkAnExisting')} lookup="iam/users" value={pick} onChange={setPick} error={error?.fields?.userId} />
      <ActionBar><button type="button" className="btn" onClick={close}><Truncate text={t('employee360.close')} /></button><button type="button" className="btn" disabled={!pick} onClick={() => run(() => employees.linkUser(e.id, Number(pick)), translate('hr', 'people.theAccountWasLinked'))} data-testid="e3-user-link"><Truncate text={t('employee360.linkTheAccount')} /></button></ActionBar>
      {note && <p role="status" className="mdm-banner">{note}</p>}{error?.form && <p className="field-error" role="alert">{error.form}</p>}
    </div>
  );
}

const SEP = [['NOTICE', 'people.onNotice'], ['SEPARATED', 'people.separated'], ['ABSCONDING', 'people.absconding'], ['ACTIVE', 'people.backToActive']];
function Amend({ e, mine, close }) {
  const t = useT('hr');
  const { run, error, note } = useRun(e);
  const self = mine || (e.isSelf && !e.canAmend);
  const kinds = [['PROFILE', translate('hr', 'newEmployee.personalDetails')], ...(self ? [['STATUTORY', translate('hr', 'people.statutoryDetails')], ['BANK', translate('hr', 'people.bankAccount')]] : [['EMPLOYMENT', translate('hr', 'people.employmentDetails')], ['STATUTORY', translate('hr', 'people.statutoryDetails')], ['BANK', translate('hr', 'people.bankAccount')], ...(e.canSeparate ? [['SEPARATION', translate('hr', 'people.employmentStatus')]] : [])])];
  const [type, setType] = useState('PROFILE');
  const [reason, setReason] = useState('');
  const [when, setWhen] = useState(todayIST());
  const [f, setF] = useState({
    mobile: e.mobile ?? '', email: e.email ?? '', maritalStatus: e.maritalStatus ?? '', currentAddress: e.currentAddress ?? blankAddress(), permanentAddress: e.permanentAddress ?? blankAddress(), firstName: e.firstName, lastName: e.lastName ?? '',
    contacts: e.contacts.length ? e.contacts.map((c) => ({ type: c.type, name: c.name, relation: c.relation, phone: c.phone ?? '', dob: c.dob ?? '', sharePct: c.sharePct ?? '' })) : [blankContact('EMERGENCY')], editContacts: false,
    departmentId: e.departmentId ?? '', designationId: e.designationId ?? '', grade: e.grade ?? '', gradeTouched: true, branchId: e.branchId ?? '', managerId: e.managerId ?? '', costCentreId: e.costCentreId ?? '', locationType: e.locationType, siteId: e.siteId ?? '', confirmationDate: e.confirmationDate ?? '', eventType: '', referenceDoc: '',
    pan: '', aadhaar: '', uan: '', esicIp: '', ptState: '', lwfState: '', pf: '', esi: '', accountNo: '', ifsc: '', accountName: e.name,
    status: 'NOTICE', lastWorkingDate: dayIST(30), separationReason: '',
  });
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const changes = () => {
    if (type === 'PROFILE') {
      const c = {};
      if (f.mobile !== (e.mobile ?? '')) c.mobile = f.mobile.replace(/[\s-]/g, '').replace(/^(\+91|0)/, '');
      if (f.email !== (e.email ?? '')) c.email = f.email || null;
      if (f.maritalStatus !== (e.maritalStatus ?? '')) c.maritalStatus = f.maritalStatus || null;
      if (!same(addressOrNull(f.currentAddress), addressOrNull(e.currentAddress))) c.currentAddress = addressOrNull(f.currentAddress);
      if (!same(addressOrNull(f.permanentAddress), addressOrNull(e.permanentAddress))) c.permanentAddress = addressOrNull(f.permanentAddress);
      if (!self) { if (f.firstName !== e.firstName) c.firstName = f.firstName; if (f.lastName !== (e.lastName ?? '')) c.lastName = f.lastName || null; }
      if (f.editContacts) c.contacts = contactsOut(f.contacts);
      return c;
    }
    if (type === 'EMPLOYMENT') {
      const c = {}; const m = { departmentId: 'departmentId', designationId: 'designationId', branchId: 'branchId', managerId: 'managerId', costCentreId: 'costCentreId', siteId: 'siteId' };
      for (const [k, key] of Object.entries(m)) { const now = f[k] === '' ? null : Number(f[k]); if (now !== (e[key] ?? null)) c[key] = now; }
      if (f.locationType !== e.locationType) c.locationType = f.locationType;
      if (f.grade && f.grade !== (e.grade ?? '')) c.grade = f.grade;
      if (f.confirmationDate && f.confirmationDate !== (e.confirmationDate ?? '')) c.confirmationDate = f.confirmationDate;
      return c;
    }
    if (type === 'STATUTORY') {
      const c = {}; if (f.pan) c.pan = f.pan.toUpperCase(); if (f.aadhaar) c.aadhaar = f.aadhaar.replace(/\s/g, ''); if (f.uan) c.uan = f.uan; if (f.esicIp) c.esicIp = f.esicIp; if (f.ptState) c.ptState = f.ptState.toUpperCase(); if (f.lwfState) c.lwfState = f.lwfState.toUpperCase();
      if (f.pf !== '') c.pfApplicable = f.pf === 'yes'; if (f.esi !== '') c.esiApplicable = f.esi === 'yes';
      return c;
    }
    if (type === 'BANK') return { accountNo: f.accountNo.replace(/\s/g, ''), ifsc: f.ifsc.toUpperCase(), accountName: f.accountName };
    return { status: f.status, lastWorkingDate: f.lastWorkingDate || null, separationReason: f.separationReason };
  };
  const submit = (ev) => {
    ev.preventDefault();
    const body = { type, changes: changes(), reason, ...(type === 'EMPLOYMENT' ? { effectiveDate: when, eventType: f.eventType || undefined, referenceDoc: f.referenceDoc || null } : type === 'SEPARATION' ? { effectiveDate: when } : { effectiveDate: when }) };
    run(() => (self ? employees.amendMine(body) : employees.amend(e.id, body)), (out) => (out.change.status === 'PENDING' ? translate('hr', 'people.sentForApprovalItAppliesOn') : translate('hr', 'candidate.noteSaved')));
  };
  const fe = (k) => error?.fields?.[k];
  return (
    <form className="mdm-panel" onSubmit={submit} data-testid="e3-amend-form">
      <h3>{self ? t('employee360.askForAChange') : t('employee360.amend')}</h3>
      <p className="muted small">{t('employee360.anApprovedRecordIs')}</p>
      <Field label={t('employee360.whatChanges')} name="type" error={error}><select value={type} onChange={(ev) => setType(ev.target.value)} data-testid="e3-amend-type">{kinds.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      {type === 'PROFILE' && <div className="mdm-fields">
        {!self && <><Field label={t('employee360.firstName')} name="changes.firstName" error={error}><input value={f.firstName} onChange={(ev) => set({ firstName: ev.target.value })} /></Field><Field label={t('employee360.lastName')} name="changes.lastName" error={error}><input value={f.lastName} onChange={(ev) => set({ lastName: ev.target.value })} /></Field></>}
        <Field label={t('employee360.mobile')} name="changes.mobile" error={error}><input inputMode="tel" value={f.mobile} onChange={(ev) => set({ mobile: ev.target.value })} data-testid="e3-amend-mobile" /></Field>
        <Field label={t('employee360.eMail')} name="changes.email" error={error}><input type="email" value={f.email} onChange={(ev) => set({ email: ev.target.value })} /></Field>
        <AddressFields legend={translate('hr', 'people.currentAddress')} prefix="changes.currentAddress" value={f.currentAddress} onChange={(a) => set({ currentAddress: a })} error={error} />
        <AddressFields legend={translate('hr', 'people.permanentAddress')} prefix="changes.permanentAddress" value={f.permanentAddress} onChange={(a) => set({ permanentAddress: a })} error={error} />
        <label className="check"><input type="checkbox" checked={f.editContacts} onChange={(ev) => set({ editContacts: ev.target.checked })} />{' '}{t('employee360.changeTheEmergencyContacts')}</label>
        {f.editContacts && <ContactsEditor value={f.contacts} onChange={(c) => set({ contacts: c })} error={error} />}
      </div>}
      {type === 'EMPLOYMENT' && <div><EmploymentFields v={f} set={set} error={error} />
        <div className="mdm-fields">
          <Field label={t('employee360.confirmationDate')} name="changes.confirmationDate" error={error}><input type="date" value={f.confirmationDate} onChange={(ev) => set({ confirmationDate: ev.target.value })} /></Field>
          <Field label={t('employee360.kindOfChange')} name="eventType" error={error}><select value={f.eventType} onChange={(ev) => set({ eventType: ev.target.value })} data-testid="e3-amend-event"><option value="">{t('employee360.decideFromWhatChanges')}</option>{EVENT_TYPES.map(([k, l]) => <option key={k} value={k}>{optionLabel(l)}</option>)}</select></Field>
          <Field label={t('employee360.letterOrReference')} name="referenceDoc" error={error}><input value={f.referenceDoc} maxLength={80} onChange={(ev) => set({ referenceDoc: ev.target.value })} /></Field>
        </div></div>}
      {type === 'STATUTORY' && <div className="mdm-fields">
        <p className="muted small">{t('employee360.fillOnlyWhatChanges')}</p>
        <Field label={t('employee360.pan')} name="changes.pan" error={error}><input value={f.pan} maxLength={10} onChange={(ev) => set({ pan: ev.target.value.toUpperCase() })} autoComplete="off" data-testid="e3-amend-pan" /></Field>
        <Field label={t('employee360.aadhaar')} name="changes.aadhaar" error={error} hint={translate('hr', 'people.onlyTheLastFourDigitsAre')}><input inputMode="numeric" value={f.aadhaar} maxLength={12} onChange={(ev) => set({ aadhaar: ev.target.value })} autoComplete="off" /></Field>
        <Field label={t('employee360.uan')} name="changes.uan" error={error}><input inputMode="numeric" value={f.uan} maxLength={12} onChange={(ev) => set({ uan: ev.target.value })} /></Field>
        <Field label={t('employee360.esicInsuranceNumber')} name="changes.esicIp" error={error}><input inputMode="numeric" value={f.esicIp} maxLength={17} onChange={(ev) => set({ esicIp: ev.target.value })} /></Field>
        <Field label={t('employee360.pfApplicable')} name="pf" error={error}><select value={f.pf} onChange={(ev) => set({ pf: ev.target.value })}><option value="">{t('employee360.noChange')}</option><option value="yes">{t('employee360.yes')}</option><option value="no">{t('employee360.no')}</option></select></Field>
        <Field label={t('employee360.esiApplicable')} name="esi" error={error}><select value={f.esi} onChange={(ev) => set({ esi: ev.target.value })}><option value="">{t('employee360.noChange')}</option><option value="yes">{t('employee360.yes')}</option><option value="no">{t('employee360.no')}</option></select></Field>
        <Field label={t('employee360.ptState')} name="changes.ptState" error={error}><input value={f.ptState} maxLength={3} onChange={(ev) => set({ ptState: ev.target.value.toUpperCase() })} /></Field>
        <Field label={t('employee360.lwfState')} name="changes.lwfState" error={error}><input value={f.lwfState} maxLength={3} onChange={(ev) => set({ lwfState: ev.target.value.toUpperCase() })} /></Field>
      </div>}
      {type === 'BANK' && <div className="mdm-fields">
        <p className="muted small">{t('employee360.theChangeIsApproved')}</p>
        <Field label={t('employee360.newAccountNumber')} name="changes.accountNo" error={error}><input inputMode="numeric" value={f.accountNo} autoComplete="off" onChange={(ev) => set({ accountNo: ev.target.value })} data-testid="e3-amend-acct" /></Field>
        <Field label={t('employee360.ifsc')} name="changes.ifsc" error={error}><input value={f.ifsc} maxLength={11} onChange={(ev) => set({ ifsc: ev.target.value.toUpperCase() })} data-testid="e3-amend-ifsc" /></Field>
        <Field label={t('employee360.nameOnTheAccount')} name="changes.accountName" error={error}><input value={f.accountName} onChange={(ev) => set({ accountName: ev.target.value })} /></Field>
      </div>}
      {type === 'SEPARATION' && <div className="mdm-fields">
        <p className="muted small">{t('employee360.onTheEffectiveDate')}</p>
        <Field label={t('employee360.status')} name="changes.status" error={error}><select value={f.status} onChange={(ev) => set({ status: ev.target.value })} data-testid="e3-sep-status">{SEP.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></Field>
        <Field label={t('employee360.lastWorkingDay')} name="changes.lastWorkingDate" error={error}><input type="date" value={f.lastWorkingDate} onChange={(ev) => set({ lastWorkingDate: ev.target.value })} data-testid="e3-sep-lwd" /></Field>
        <Field label={t('employee360.why')} name="changes.separationReason" error={error}><textarea rows="2" minLength={5} value={f.separationReason} onChange={(ev) => set({ separationReason: ev.target.value })} data-testid="e3-sep-reason" /></Field>
      </div>}
      <Field label={t('employee360.effectiveFrom')} name="effectiveDate" error={error}><input type="date" value={when} onChange={(ev) => setWhen(ev.target.value)} data-testid="e3-amend-date" /></Field>
      <Field label={t('employee360.reasonRequired')} name="reason" error={error}><textarea rows="2" required minLength={5} value={reason} onChange={(ev) => setReason(ev.target.value)} data-testid="e3-amend-reason" /></Field>
      {fe('changes') && <p className="field-error" role="alert">{fe('changes')}</p>}
      {error?.form && <p className="field-error" role="alert" data-testid="e3-amend-error">{error.form}</p>}
      {note && <p role="status" className="mdm-banner" data-testid="e3-amend-note">{note}</p>}
      <ActionBar><button type="button" className="btn" onClick={close}><Truncate text={t('employee360.close')} /></button><button type="submit" className="btn btn-primary" data-testid="e3-amend-go"><Truncate text={t('employee360.sendForApproval')} /></button></ActionBar>
    </form>
  );
}

function Personal({ e }) {
  const tt = useT('hr');
  const rows = [[translate('hr', 'people.name'), e.name], [translate('hr', 'people.gender'), e.gender], [translate('hr', 'people.birthDate'), e.dob ? formatDate(e.dob) : null], [translate('hr', 'newEmployee.bloodGroup'), e.bloodGroup], [translate('hr', 'newEmployee.maritalStatus'), e.maritalStatus], [translate('hr', 'people.mobile'), e.mobile], [translate('hr', 'candidatePipeline.eMail'), e.email], [translate('hr', 'people.permanentAddress'), addrText(e.permanentAddress)], [translate('hr', 'people.currentAddress'), addrText(e.currentAddress) ?? (e.permanentAddress ? translate('hr', 'people.sameAsThePermanentAddress') : null)], [translate('hr', 'employee360.languages'), e.languages.join(', ')], [translate('hr', 'people.skills'), e.skills.join(', ')]];
  const groups = [['EMERGENCY', translate('hr', 'people.emergencyContacts')], ['FAMILY', translate('hr', 'people.family')], ['NOMINEE', translate('hr', 'people.nominees')]];
  return (
    <div data-testid="e3-personal">
      <dl className="kv-list">{rows.filter(([, v]) => v !== undefined).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || '—'}</dd></div>)}</dl>
      {e.contacts && groups.map(([t, l]) => { const list = e.contacts.filter((c) => c.type === t); return list.length ? <div key={t}><h3>{l}</h3><ul className="mdm-list">{list.map((c) => <li key={c.id}>{c.name} ({c.relation}){c.phone ? ` · ${c.phone}` : ''}{c.sharePct ? ` · ${c.sharePct}%` : ''}</li>)}</ul></div> : null; })}
      {e.education?.length > 0 && <><h3>{tt('employee360.education')}</h3><ul className="mdm-list">{e.education.map((x) => <li key={x.id}>{x.qualification}{x.institute ? `, ${x.institute}` : ''}{x.year ? ` (${x.year})` : ''}{x.grade ? ` · ${x.grade}` : ''}</li>)}</ul></>}
      {e.experience?.length > 0 && <><h3>{tt('employee360.previousExperience')}</h3><ul className="mdm-list">{e.experience.map((x) => <li key={x.id}>{x.jobTitle}, {x.employer} · {formatDate(x.fromDate)}{' '}{tt('employee360.to')}{' '}{x.toDate ? formatDate(x.toDate) : tt('employee360.date')}</li>)}</ul></>}
      {e.canEditDetails && <Details e={e} />}
    </div>
  );
}

function Details({ e }) {
  const t = useT('hr');
  const { run, error, note } = useRun(e);
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ skills: e.skills.join(', '), languages: e.languages.join(', '), qualification: '', institute: '', year: '' });
  if (!open) return <button type="button" className="btn btn-small" onClick={() => setOpen(true)} data-testid="e3-details-open"><Truncate text={t('employee360.updateSkillsLanguagesAnd')} /></button>;
  const split = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
  return (
    <form className="mdm-panel mdm-fields" onSubmit={(ev) => { ev.preventDefault(); run(() => employees.details(e.id, { skills: split(v.skills), languages: split(v.languages), ...(v.qualification ? { education: [...e.education.map((x) => ({ qualification: x.qualification, institute: x.institute, year: x.year, grade: x.grade })), { qualification: v.qualification, institute: v.institute || null, year: v.year ? Number(v.year) : null, grade: null }] } : {}), version: e.rowVersion }), translate('hr', 'candidate.noteSaved')); }} data-testid="e3-details-form">
      <Field label={t('employee360.skillsCommaSeparated')} name="skills" error={error}><input value={v.skills} onChange={(ev) => setV({ ...v, skills: ev.target.value })} data-testid="e3-skills" /></Field>
      <Field label={t('employee360.languages')} name="languages" error={error}><input value={v.languages} onChange={(ev) => setV({ ...v, languages: ev.target.value })} /></Field>
      <Field label={t('employee360.addAQualification')} name="education" error={error}><input value={v.qualification} onChange={(ev) => setV({ ...v, qualification: ev.target.value })} /></Field>
      <Field label={t('employee360.institute')} name="institute" error={error}><input value={v.institute} onChange={(ev) => setV({ ...v, institute: ev.target.value })} /></Field>
      <Field label={t('employee360.year')} name="year" error={error}><input inputMode="numeric" maxLength={4} value={v.year} onChange={(ev) => setV({ ...v, year: ev.target.value })} /></Field>
      <ActionBar><button type="button" className="btn" onClick={() => setOpen(false)}><Truncate text={t('employee360.close')} /></button><button type="submit" className="btn btn-primary" data-testid="e3-details-save"><Truncate text={t('employee360.save')} /></button></ActionBar>
      {note && <p role="status" className="mdm-banner">{note}</p>}{error?.form && <p className="field-error" role="alert">{error.form}</p>}
    </form>
  );
}

function Employment({ e }) {
  const rows = [[translate('hr', 'requisition.department'), e.department], [translate('hr', 'offerBuilder.designation'), e.designation], [translate('hr', 'offerBuilder.grade'), e.grade], [translate('hr', 'hrForms.branch'), e.branch], [translate('hr', 'offerBuilder.employmentType'), e.employmentTypeLabel], [translate('hr', 'offerBuilder.dateOfJoining'), formatDate(e.doj)], [translate('hr', 'people.confirmation'), e.confirmationDate ? formatDate(e.confirmationDate) : null], [translate('hr', 'hrForms.reportsTo'), e.manager ? `${e.manager.emp_code} ${e.manager.full_name}` : null], [translate('hr', 'hrForms.costCentre'), e.costCentre],
    [translate('hr', 'hrOverview.workLocation'), e.locationType === 'SITE' ? translate('hr', 'employee360.siteAt', { site: e.site ?? e.project ?? '' }) : translate('hr', 'hrOverview.headOffice')], [translate('hr', 'newEmployee.salaryPayment'), e.salaryPaymentMode?.replace(/_/g, ' ').toLowerCase()], [translate('hr', 'people.employmentStatus'), e.employmentStatusLabel], [translate('hr', 'people.statusFrom'), e.statusEffectiveDate ? formatDate(e.statusEffectiveDate) : null], [translate('hr', 'employee360.lastWorkingDay'), e.lastWorkingDate ? formatDate(e.lastWorkingDate) : null], [translate('hr', 'newTransfer.reason'), e.separationReason], [translate('hr', 'people.access'), e.accessNote]];
  return <dl className="kv-list" data-testid="e3-employment">{rows.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

function Statutory({ e }) {
  const s = e.statutory;
  if (!s) return <p className="muted" data-testid="e3-statutory">{translate('hr', 'employee360.noStatutoryDetailsOn')}</p>;
  return (
    <div data-testid="e3-statutory">
      {e.masked && <p className="mdm-banner" role="status">{translate('hr', 'employee360.maskedForYourRole2')}</p>}
      <dl className="kv-list">{[['PAN', s.pan], [translate('hr', 'prejoiningForm.aadhaar'), s.aadhaar], ['UAN', s.uan], ['ESIC insurance number', s.esicIp], ['PF applicable', yn(s.pfApplicable)], ['ESI applicable', yn(s.esiApplicable)], [translate('hr', 'newEmployee.professionalTaxState'), s.ptState], [translate('hr', 'newEmployee.labourWelfareFundState'), s.lwfState]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd data-testid={k === 'PAN' ? 'e3-pan' : undefined}>{v || '—'}</dd></div>)}</dl>
    </div>
  );
}

function Banks({ e }) {
  const t = useT('hr');
  const { run, error, note } = useRun(e);
  const [shown, setShown] = useState({});
  const [verify, setVerify] = useState(null);
  return (
    <div data-testid="e3-banks">
      {e.masked && <p className="mdm-banner" role="status">{t('employee360.maskedForYourRole3')}</p>}
      <PlainTable title={t('employee360.bankAccounts')} rows={e.banks} actions={t('employee360.actions')} columns={[
        { key: 'account', label: t('employee360.account') },
        { key: 'ifsc', label: t('employee360.ifscBank') },
        { key: 'accountName', label: t('employee360.name') },
        { key: 'status', label: t('employee360.status'), type: 'status' },
        { key: 'verified', label: t('employee360.verified'), type: 'status' },
      ]}>
        {(b) => <tr key={b.id} data-testid="e3-bank"><th scope="row" data-label={t('employee360.account')} className="num">{shown[b.id] ?? b.account}</th><td data-label={t('employee360.ifscBank')}>{b.ifsc}{b.bankName ? <div className="muted small">{b.bankName}{b.branch ? `, ${b.branch}` : ''}</div> : null}</td><td data-label={t('employee360.name')}>{b.accountName}</td>
          <td data-label={t('employee360.status')}>{b.status.toLowerCase().replace(/_/g, ' ')}</td><td data-label={t('employee360.verified')}>{b.verified.toLowerCase()}{b.verifiedBy ? t('employee360.verifiedByName', { name: b.verifiedBy }) : ''}{b.verifyNote ? <div className="muted small">{b.verifyNote}</div> : null}</td>
          <td>{e.canSeeSensitive && !shown[b.id] && <button type="button" className="btn btn-small" onClick={async () => { const o = await run(() => employees.revealBank(e.id, b.id)); if (o) setShown({ ...shown, [b.id]: o.accountNo }); }} data-testid="e3-bank-show"><Truncate text={t('employee360.showLogged')} /></button>}
            {e.canVerifyBank && b.status === 'ACTIVE' && b.verified !== 'VERIFIED' && <button type="button" className="btn btn-small" onClick={() => setVerify({ id: b.id, result: 'VERIFIED', note: '' })} data-testid="e3-bank-verify"><Truncate text={t('employee360.verify')} /></button>}</td></tr>}
      </PlainTable>
      {e.banks.length === 0 && <EmptyState compact title={t('employee360.noBankAccount')} />}
      {verify && <form className="mdm-panel" onSubmit={(ev) => { ev.preventDefault(); run(() => employees.verifyBank(e.id, verify.id, { result: verify.result, note: verify.note }), translate('hr', 'people.recorded')).then(() => setVerify(null)); }}>
        <Field label={t('employee360.result')} name="result" error={error}><select value={verify.result} onChange={(ev) => setVerify({ ...verify, result: ev.target.value })}><option value="VERIFIED">{t('employee360.verified')}</option><option value="FAILED">{t('employee360.failed')}</option></select></Field>
        <Field label={t('employee360.howItWasVerified')} name="note" error={error}><input value={verify.note} minLength={5} onChange={(ev) => setVerify({ ...verify, note: ev.target.value })} data-testid="e3-bank-note" /></Field>
        <ActionBar><button type="button" className="btn" onClick={() => setVerify(null)}><Truncate text={t('employee360.close')} /></button><button type="submit" className="btn btn-primary" data-testid="e3-bank-verify-go"><Truncate text={t('employee360.record')} /></button></ActionBar></form>}
      {note && <p role="status" className="mdm-banner">{note}</p>}{error?.form && <p className="field-error" role="alert">{error.form}</p>}
    </div>
  );
}

function Documents({ e }) {
  const { run, error } = useRun(e);
  const [d, setD] = useState(null);
  return (
    <div data-testid="e3-documents">
      <PlainTable title={translate('hr', 'employee360.documents')} rows={e.documents} actions={translate('hr', 'employee360.actions')} columns={[
        { key: 'typeLabel', label: translate('hr', 'employee360.document') },
        { key: 'number', label: translate('hr', 'employee360.number') },
        { key: 'validFrom', label: translate('hr', 'employee360.valid'), type: 'date' },
        { key: 'state', label: translate('hr', 'employee360.state'), type: 'status', order: Object.keys(DOC_STATE), labels: Object.fromEntries(Object.entries(DOC_STATE).map(([key, pair]) => [key, translate('hr', pair[1])])) },
        { key: 'verifiedBy', label: translate('hr', 'employee360.verified') },
      ]}>
        {(x) => <tr key={x.id} className={x.state === 'EXPIRED' ? 'is-overdue' : x.state === 'DUE' ? 'is-soon' : ''} data-testid="e3-doc"><th scope="row" data-label={translate('hr', 'employee360.document')}>{x.typeLabel}</th><td data-label={translate('hr', 'employee360.number')}>{x.number ?? '—'}</td><td data-label={translate('hr', 'employee360.valid')}>{x.validFrom ? formatDate(x.validFrom) : '—'}{' '}{translate('hr', 'employee360.to')}{' '}{x.validUntil ? formatDate(x.validUntil) : translate('hr', 'employee360.noExpiry')}</td>
          <td data-label={translate('hr', 'employee360.state')}><StatusBadge status={DOC_STATE[x.state][0]} label={translate('hr', DOC_STATE[x.state][1])} /></td><td data-label={translate('hr', 'employee360.verified')}>{x.verifiedBy ? `${x.verifiedBy}, ${formatDate(x.verifiedAt)}` : '—'}</td>
          <td>{e.canEditDetails && !x.verifiedBy && <button type="button" className="btn btn-small" onClick={() => run(() => employees.verifyDocument(e.id, x.id))} data-testid="e3-doc-verify"><Truncate text={translate('hr', 'employee360.verify')} /></button>}</td></tr>}
      </PlainTable>
      {e.documents.length === 0 && <EmptyState compact title={translate('hr', 'employee360.noDocumentYet')} />}
      {(e.canEditDetails || e.isSelf) && (d ? <form className="mdm-panel mdm-fields" onSubmit={(ev) => { ev.preventDefault(); run(() => employees.addDocument(e.id, { docType: d.docType, docNo: d.docNo || null, validFrom: d.validFrom || null, validUntil: d.validUntil || null })).then((o) => o && setD(null)); }} data-testid="e3-doc-form">
        <Field label={translate('hr', 'employee360.document')} name="docType" error={error}><select value={d.docType} onChange={(ev) => setD({ ...d, docType: ev.target.value })} data-testid="e3-doc-type">{DOC_TYPES.map(([k, l]) => <option key={k} value={k}>{optionLabel(l)}</option>)}</select></Field>
        <Field label={translate('hr', 'employee360.number')} name="docNo" error={error}><input value={d.docNo} onChange={(ev) => setD({ ...d, docNo: ev.target.value })} /></Field>
        <Field label={translate('hr', 'employee360.validFrom')} name="validFrom" error={error}><input type="date" value={d.validFrom} onChange={(ev) => setD({ ...d, validFrom: ev.target.value })} /></Field>
        <Field label={translate('hr', 'employee360.validUntil')} name="validUntil" error={error}><input type="date" value={d.validUntil} onChange={(ev) => setD({ ...d, validUntil: ev.target.value })} data-testid="e3-doc-until" /></Field>
        <ActionBar><button type="button" className="btn" onClick={() => setD(null)}><Truncate text={translate('hr', 'employee360.close')} /></button><button type="submit" className="btn btn-primary" data-testid="e3-doc-save"><Truncate text={translate('hr', 'employee360.add')} /></button></ActionBar></form>
        : <button type="button" className="btn" onClick={() => setD({ docType: 'ID_PROOF', docNo: '', validFrom: '', validUntil: '' })} data-testid="e3-doc-add"><Truncate text={translate('hr', 'employee360.recordADocument')} /></button>)}
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
      <h3>{translate('hr', 'employee360.files')}</h3>
      <AttachmentList entity="hr_employee" entityId={e.id} canEdit={e.canEditDetails || e.isSelf} />{(e.canEditDetails || e.isSelf) && <FileUploader entity="hr_employee" entityId={e.id} />}
    </div>
  );
}

function History({ e }) {
  return (
    <div data-testid="e3-history">
      {e.history.length === 0 ? <EmptyState compact title={translate('hr', 'employee360.theHistoryStartsWhen')} /> : (
        <ol className="mdm-list">{e.history.map((h) => <li key={h.id} data-testid="e3-history-row"><strong>{optionLabel(EVENT_LABELS[h.event]) ?? h.event}</strong>{' '}{translate('hr', 'employee360.effective', { effectiveDate: formatDate(h.effectiveDate) })}{h.referenceDoc ? ` · ${h.referenceDoc}` : ''}
          {Object.keys(h.to).length > 0 && <div className="muted small">{Object.entries(h.to).map(([k, v]) => `${k}: ${h.from[k] !== undefined ? `${h.from[k]} → ` : ''}${v}`).join(' · ')}</div>}{h.reason && <div className="muted small">{h.reason}</div>}</li>)}</ol>
      )}
    </div>
  );
}

function Changes({ e }) {
  const { run, error } = useRun(e);
  return (
    <div data-testid="e3-changes">
      {e.changes.length === 0 ? <EmptyState compact title={translate('hr', 'employee360.noChangeHasBeen')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={translate('hr', 'employee360.changes')}><table className="grid"><thead><tr><th>{translate('hr', 'employee360.change')}</th><th>{translate('hr', 'employee360.from')}</th><th>{translate('hr', 'employee360.what')}</th><th>{translate('hr', 'employee360.status')}</th><th>{translate('hr', 'employee360.askedBy')}</th><th><span className="sr-only">{translate('hr', 'employee360.actions')}</span></th></tr></thead>
          <tbody>{e.changes.map((c) => <tr key={c.id} data-testid="e3-change"><th scope="row" data-label={translate('hr', 'employee360.change')}>{c.typeLabel}{c.senior ? " " + translate('hr', 'employee360.seniorGrade') : ''}</th><td data-label={translate('hr', 'employee360.from')}>{formatDate(c.effectiveDate)}</td>
            <td data-label={translate('hr', 'employee360.what')}>{Object.entries(c.summary).map(([k, v]) => <div key={k}>{k}: {c.before[k] !== undefined ? `${c.before[k]} → ` : ''}{String(v)}</div>)}<div className="muted small">{c.reason}</div></td>
            <td data-label={translate('hr', 'employee360.status')}><StatusBadge status={CHANGE_STATUS[c.status][0]} label={optionLabel(CHANGE_STATUS[c.status][1])} />{c.appliedAt ? <div className="muted small">{translate('hr', 'employee360.applied', { appliedAt: formatDateTime(c.appliedAt) })}</div> : null}</td><td data-label={translate('hr', 'employee360.askedBy')}>{c.requestedBy}{c.selfService ? " " + translate('hr', 'employee360.employee') : ''}</td>
            <td>{['PENDING', 'RETURNED', 'SCHEDULED'].includes(c.status) && <button type="button" className="btn btn-small" onClick={() => { const r = window.prompt(translate('hr', 'people.whyIsThisChangeCancelled')); if (r && r.length >= 5) run(() => employees.cancelChange(c.id, r)); }} data-testid="e3-change-cancel"><Truncate text={translate('hr', 'employee360.cancel')} /></button>}</td></tr>)}</tbody></table></div>
      )}
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
    </div>
  );
}

function Approvals({ e }) {
  const t = useT('hr');
  const ids = [e.instanceId, ...(e.changes ?? []).map((c) => c.instanceId)].filter(Boolean);
  const q = useQuery({ queryKey: ['workflow', 'instances', ids], queryFn: async () => Promise.all(ids.map(async (i) => (await api.get(`/workflow/instances/${i}`)).data)), enabled: ids.length > 0, retry: false });
  if (!ids.length) return <EmptyState compact title={t('employee360.nothingSentForApproval')} />;
  if (q.isPending) return <Skeleton label={t('employee360.loadingTheApprovals')} rows={2} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  return <ul className="mdm-list" data-testid="e3-approvals">{q.data.map((i) => <li key={i.id}><strong>{i.docTypeLabel ?? i.docType}</strong> · {String(i.status).toLowerCase()}{' '}{t('employee360.sentBy', { submittedBy: i.submittedBy ?? '' })}{i.submittedAt ? translate('hr', 'employee360.submittedOn', { date: formatDateTime(i.submittedAt) }) : ''}{(i.history ?? []).length ? <ol>{i.history.map((h, k) => <li key={k}>{h.event} · {h.actor}{h.comment ? `: ${h.comment}` : ''}</li>)}</ol> : null}</li>)}</ul>;
}

const CLASS = { WAGES: 'people.wages', EXCLUDED: 'people.excluded50Rule', NOT_REMUNERATION: 'people.notRemuneration' };
const inr = (n) => `₹${Number(n ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
/** Part 166.8 (S-04): the monthly pay by component and the wages under the Code on Wages, s.2(y), for a month; HR sets the pay from a date. */
function Salary({ e }) {
  const t = useT('hr');
  const qc = useQueryClient();
  const [month, setMonth] = useState(() => todayIST().slice(0, 7));
  const q = useQuery({ queryKey: ['hr', 'wages', e.id, month], queryFn: () => mdm.wages(e.id, month), retry: false });
  const [edit, setEdit] = useState(null); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  if (q.error?.status === 403) return <NoPermission what={translate('hr', 'people.thePayOfAnEmployee')} permission="hr.employee.sensitive.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('employee360.loadingThePay')} rows={3} />;
  const w = q.data;
  const start = () => setEdit({ effectiveFrom: `${month}-01`, reason: '', amounts: Object.fromEntries(w.components.map((c) => [c.code, String(w.lines.find((l) => l.code === c.code)?.amount ?? '')])) });
  const save = async (ev) => {
    ev.preventDefault(); setBusy(true); setError(null);
    try {
      const lines = Object.entries(edit.amounts).filter(([, v]) => v !== '' && Number(v) > 0).map(([code, v]) => ({ code, amount: Number(v) }));
      await mdm.setPay(e.id, { effectiveFrom: edit.effectiveFrom, reason: edit.reason, lines });
      setEdit(null); setMonth(edit.effectiveFrom.slice(0, 7)); await qc.invalidateQueries({ queryKey: ['hr', 'wages', e.id] });
    } catch (err) { setError(errorInfo(err)); } finally { setBusy(false); }
  };
  return (
    <div data-testid="e3-salary">
      <Field label={t('employee360.month')} name="month"><input type="month" value={month} onChange={(ev) => ev.target.value && setMonth(ev.target.value)} data-testid="e3-salary-month" /></Field>
      {w.lines.length === 0 ? <EmptyState compact title={w.note} /> : (
        <>
          <RegisterTable title={t('employee360.payByComponentFor', { month: month ?? '' })} rows={w.lines} caption={t('employee360.payByComponentFor', { month: month ?? '' })} columns={[
            { key: 'name', label: t('employee360.component') },
            { key: 'wageClass', label: t('employee360.underTheCode'), value: row => t(CLASS[row.wageClass]) },
            { key: 'amount', label: t('employee360.monthly'), type: 'money' },
            { key: 'from', label: t('employee360.from'), type: 'date' },
          ]}>
            {(l) => <tr key={l.code}><td data-label={t('employee360.component')}>{l.name}</td><td data-label={t('employee360.underTheCode')}>{t(CLASS[l.wageClass])}</td><td data-label={t('employee360.monthly')} className="num">{inr(l.amount)}</td><td data-label={t('employee360.from')}>{formatDate(l.from)}</td></tr>}
          </RegisterTable>
          <dl className="kv-list" data-testid="e3-wages">
            <div><dt>{t('employee360.remuneration')}</dt><dd>{inr(w.remuneration)}</dd></div>
            <div><dt>{t('employee360.exclusions')}</dt><dd>{inr(w.excluded)}</dd></div>
            {w.addedBack > 0 && <div><dt>{t('employee360.addedBackAboveHalf')}</dt><dd>{inr(w.addedBack)}</dd></div>}
            <div><dt>{t('employee360.wagesUnderTheCode')}</dt><dd><strong data-testid="e3-wages-amount">{inr(w.wages)}</strong></dd></div>
          </dl>
          <p className="small muted" role="note">{w.note}{w.rule ? ` ${w.rule.ref}.` : ''}{' '}{t('employee360.shownForInformationGratuity')}</p>
        </>
      )}
      {w.canEdit && !edit && <button type="button" className="btn" onClick={start} data-testid="e3-salary-edit"><Truncate text={t('employee360.setPayFromA')} /></button>}
      {edit && (
        <form onSubmit={save} className="form-grid" data-testid="e3-salary-form">
          <Field label={t('employee360.from')} name="effectiveFrom" error={error}><input type="date" value={edit.effectiveFrom} onChange={(ev) => setEdit({ ...edit, effectiveFrom: ev.target.value })} required /></Field>
          {w.components.map((c) => <Field key={c.code} label={`${c.name} (${t(CLASS[c.wageClass])})`} name={`lines.${c.code}`} error={error}><input inputMode="decimal" value={edit.amounts[c.code] ?? ''} onChange={(ev) => setEdit({ ...edit, amounts: { ...edit.amounts, [c.code]: ev.target.value.replace(/[^0-9.]/g, '') } })} /></Field>)}
          <Field label={t('employee360.reason')} name="reason" error={error}><input value={edit.reason} maxLength={300} onChange={(ev) => setEdit({ ...edit, reason: ev.target.value })} required minLength={3} /></Field>
          <ActionBar><button type="button" className="btn" onClick={() => setEdit(null)}><Truncate text={t('employee360.cancel')} /></button><button type="submit" className="btn btn-primary" disabled={busy} data-testid="e3-salary-save"><Truncate text={t('employee360.save')} /></button></ActionBar>
          {error?.form && <p className="field-error" role="alert">{error.form}</p>}
        </form>
      )}
    </div>
  );
}
