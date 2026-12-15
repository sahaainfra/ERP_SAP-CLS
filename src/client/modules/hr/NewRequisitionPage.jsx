import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { EMPLOYMENT_TYPES, dayIST, recruit } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import './hr-pages.css';

// New Requisition (HR, part 07.02): department, designation, project, positions, new or replacement (naming who is replaced), employment type, work location, the reporting manager, the budgeted CTC range a year,
// the date it is required and why. As it is typed the headcount plan is read: planned positions, people in post, open positions, and whether this requisition is within the plan or beyond it (then the director also approves).
// Save draft keeps it; Send for approval goes to the department or project head, the HR manager and, beyond the plan, the director. A draft or returned requisition opened with ?id= is corrected here.
// P182: before anything is sent the page checks what it can (department and designation, 1 to 500 positions, who is replaced, the CTC range as rupees with "from" not above "to", the date it is required
// not before today) and says every problem in a summary at the top, each a link to its field, with the server's own refusals in the same summary; what was typed stays; the buttons say they are working
// and cannot be pressed twice; Cancel asks first when something was typed; 44 px targets.
const IDS = { departmentId: 'nr-department', designationId: 'nr-designation', projectId: 'nr-project', replacesEmployeeId: 'nr-replaces', siteId: 'nr-site', managerId: 'nr-manager', positions: 'nr-f-positions', reason: 'nr-f-reason', employmentType: 'nr-f-employmentType', locationType: 'nr-f-locationType', ctcMin: 'nr-f-ctcMin', ctcMax: 'nr-f-ctcMax', requiredBy: 'nr-f-requiredBy', justification: 'nr-f-justification' };
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
/** What the page can check before sending: { field: message key } (empty when nothing is wrong). `today` is the date in India. */
export function checkRequisition(v, today) {
  const f = {};
  if (!v.departmentId) f.departmentId = 'required';
  if (!v.designationId) f.designationId = 'required';
  const n = Number(v.positions);
  if (!Number.isInteger(n) || n < 1 || n > 500) f.positions = 'positions';
  if (v.reason === 'REPLACEMENT' && !v.replacesEmployeeId) f.replacesEmployeeId = 'required';
  const min = String(v.ctcMin ?? '').trim(); const max = String(v.ctcMax ?? '').trim();
  if (!min) f.ctcMin = 'required'; else if (!MONEY.test(min)) f.ctcMin = 'money';
  if (!max) f.ctcMax = 'required'; else if (!MONEY.test(max)) f.ctcMax = 'money';
  if (!f.ctcMin && !f.ctcMax && Number(min) > Number(max)) f.ctcMax = 'range';
  if (!v.requiredBy) f.requiredBy = 'required'; else if (v.requiredBy < today) f.requiredBy = 'past';
  return f;
}
const blank = () => ({ departmentId: '', designationId: '', projectId: '', positions: 1, reason: 'NEW', replacesEmployeeId: '', employmentType: 'PERMANENT', locationType: 'HO', siteId: '', managerId: '', ctcMin: '', ctcMax: '', requiredBy: dayIST(30), justification: '' });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const num = (v) => (v === '' || v == null ? null : Number(v));
export default function NewRequisitionPage() {
  const tt = useT('hr');
  const editId = Number(new URLSearchParams(window.location.search).get('id')) || null;
  usePageTitle(editId ? tt('newRequisition.requisitionCorrect') : tt('newRequisition.newRequisition'));
  const existing = useQuery({ queryKey: ['hr', 'req', editId], queryFn: () => recruit.req(editId), enabled: Boolean(editId), retry: false });
  const [v, setV] = useState(blank);
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (p) => setV((x) => ({ ...x, ...p }));
  useEffect(() => {
    const r = existing.data; if (!r) return;
    setV({ departmentId: r.departmentId, designationId: r.designationId, projectId: r.projectId ?? '', positions: r.positions, reason: r.reason, replacesEmployeeId: r.replacesEmployeeId ?? '', employmentType: r.employmentType, locationType: r.locationType, siteId: r.siteId ?? '', managerId: r.managerId ?? '', ctcMin: r.ctcMin ?? '', ctcMax: r.ctcMax ?? '', requiredBy: r.requiredBy, justification: r.justification ?? '' });
  }, [existing.data]);
  useEffect(() => {
    if (!v.departmentId || !v.designationId) { setPlan(null); return undefined; }
    const t = setTimeout(async () => { try { setPlan(await recruit.planCheck({ departmentId: v.departmentId, designationId: v.designationId, projectId: v.projectId || undefined, positions: v.positions || 1, requisitionId: editId || undefined })); } catch { setPlan(null); } }, 400);
    return () => clearTimeout(t);
  }, [v.departmentId, v.designationId, v.projectId, v.positions, editId]);
  if (editId && existing.isPending) return <Skeleton label={tt('newRequisition.loadingTheRequisition')} rows={4} />;
  if (editId && existing.isError) return <ErrorState error={existing.error} onRetry={existing.refetch} />;
  const body = () => ({ departmentId: num(v.departmentId), designationId: num(v.designationId), projectId: num(v.projectId), positions: Number(v.positions), reason: v.reason, replacesEmployeeId: v.reason === 'REPLACEMENT' ? num(v.replacesEmployeeId) : null, employmentType: v.employmentType, locationType: v.locationType, siteId: v.locationType === 'SITE' ? num(v.siteId) : null, managerId: num(v.managerId), ctcMin: String(v.ctcMin), ctcMax: String(v.ctcMax), requiredBy: v.requiredBy, justification: v.justification || null });
  const save = async (submit) => {
    if (busy) return;
    const local = checkRequisition(v, dayIST(0));
    if (Object.keys(local).length) { setError({ form: tt('newRequisition.fixBeforeSending'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, tt(`newRequisition.check.${m}`)])) }); return; }
    setBusy(true); setError(null);
    try {
      const out = editId ? await recruit.reqUpdate(editId, { ...body(), version: existing.data.rowVersion }) : await recruit.reqCreate({ ...body(), submit });
      if (editId && submit) await recruit.reqSubmit(editId);
      navigateTo(`/hr/requisitions/requisition?id=${out.id}${submit ? '&sent=1' : ''}`, { force: true });
    } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  const fe = (k) => error?.fields?.[k];
  const labels = { departmentId: tt('newRequisition.department'), designationId: tt('newRequisition.designation'), projectId: tt('newRequisition.project'), positions: tt('newRequisition.positionsRequired'), reason: tt('newRequisition.reason'), replacesEmployeeId: tt('newRequisition.employeeReplaced'), employmentType: tt('newRequisition.employmentType'), locationType: tt('newRequisition.workLocation'), siteId: tt('newRequisition.site'), managerId: tt('newRequisition.reportsTo'), ctcMin: tt('newRequisition.budgetedCtcFromA'), ctcMax: tt('newRequisition.budgetedCtcToA'), requiredBy: tt('newRequisition.requiredBy'), justification: tt('newRequisition.why') };
  const items = Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS[k.split('.')[0]] ?? 'nr-title', labels[k] ?? labels[k.split('.')[0]] ?? k, m]);
  const typed = editId ? false : !same({ ...v, requiredBy: '' }, { ...blank(), requiredBy: '' });
  const cancel = () => { if (!typed || window.confirm(tt('newRequisition.leaveTyped'))) navigateTo(editId ? `/hr/requisitions/requisition?id=${editId}` : '/hr/requisitions'); };
  return (
    <section aria-labelledby="nr-title" data-testid="new-requisition" className="hr-cls hr-workspace">
      <PageHeader id="nr-title" title={editId ? tt('newRequisition.existing', { no: existing.data?.docNo }) : tt('newRequisition.newRequisition')} />
      <div data-testid="nr-error"><FormSummary title={error?.form ?? ''} items={items} correlationId={error?.correlationId} correlationLabel={tt('newRequisition.correlationId')} testid="nr-summary" /></div>
      <form className="mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); save(false); }}>
        <LookupField id="nr-department" label={tt('newRequisition.department')} lookup="iam/departments" value={v.departmentId} onChange={(x) => set({ departmentId: x })} error={fe('departmentId')} required />
        <LookupField id="nr-designation" label={tt('newRequisition.designation')} lookup="hr/designations" value={v.designationId} onChange={(x) => set({ designationId: x })} error={fe('designationId')} required />
        <LookupField id="nr-project" label={tt('newRequisition.project')} lookup="iam/projects" value={v.projectId} onChange={(x) => set({ projectId: x })} error={fe('projectId')} />
        <Field label={tt('newRequisition.positionsRequired')} name="positions" error={error}><input type="number" inputMode="numeric" min="1" max="500" value={v.positions} onChange={(e) => set({ positions: e.target.value })} id="nr-f-positions" data-testid="nr-positions" /></Field>
        <Field label={tt('newRequisition.reason')} name="reason" error={error}><select value={v.reason} onChange={(e) => set({ reason: e.target.value })} id="nr-f-reason" data-testid="nr-reason"><option value="NEW">{tt('newRequisition.newPosition')}</option><option value="REPLACEMENT">{tt('newRequisition.replacement')}</option></select></Field>
        {v.reason === 'REPLACEMENT' && <LookupField id="nr-replaces" label={tt('newRequisition.employeeReplaced')} lookup="hr/employees" value={v.replacesEmployeeId} onChange={(x) => set({ replacesEmployeeId: x })} error={fe('replacesEmployeeId')} required />}
        <Field label={tt('newRequisition.employmentType')} name="employmentType" error={error}><select id="nr-f-employmentType" value={v.employmentType} onChange={(e) => set({ employmentType: e.target.value })}>{EMPLOYMENT_TYPES.map(([k, l]) => <option key={k} value={k}>{optionLabel(l)}</option>)}</select></Field>
        <Field label={tt('newRequisition.workLocation')} name="locationType" error={error}><select value={v.locationType} onChange={(e) => set({ locationType: e.target.value })} id="nr-f-locationType" data-testid="nr-location"><option value="HO">{tt('newRequisition.headOffice')}</option><option value="SITE">{tt('newRequisition.site')}</option></select></Field>
        {v.locationType === 'SITE' && <LookupField id="nr-site" label={tt('newRequisition.site')} lookup="iam/sites" value={v.siteId} onChange={(x) => set({ siteId: x })} error={fe('siteId')} />}
        <LookupField id="nr-manager" label={tt('newRequisition.reportsTo')} lookup="hr/employees" value={v.managerId} onChange={(x) => set({ managerId: x })} error={fe('managerId')} />
        <Field label={tt('newRequisition.budgetedCtcFromA')} name="ctcMin" error={error}><input inputMode="decimal" value={v.ctcMin} onChange={(e) => set({ ctcMin: e.target.value })} id="nr-f-ctcMin" data-testid="nr-ctc-min" /></Field>
        <Field label={tt('newRequisition.budgetedCtcToA')} name="ctcMax" error={error}><input inputMode="decimal" value={v.ctcMax} onChange={(e) => set({ ctcMax: e.target.value })} id="nr-f-ctcMax" data-testid="nr-ctc-max" /></Field>
        <Field label={tt('newRequisition.requiredBy')} name="requiredBy" error={error}><input type="date" value={v.requiredBy} onChange={(e) => set({ requiredBy: e.target.value })} id="nr-f-requiredBy" data-testid="nr-required" /></Field>
        <Field label={tt('newRequisition.why')} name="justification" error={error}><textarea rows="3" value={v.justification} onChange={(e) => set({ justification: e.target.value })} id="nr-f-justification" data-testid="nr-why" /></Field>
      </form>
      {plan && <div className={`mdm-banner${plan.beyond ? ' is-warning' : ''}`} role="status" data-testid="nr-plan"><strong>{plan.beyond ? (plan.hasPlan ? tt('newRequisition.beyondTheHeadcountPlan') : tt('newRequisition.noHeadcountPlanFor')) : tt('newRequisition.withinTheHeadcountPlan')}</strong>{' '}{tt('newRequisition.planned')}{' '}{plan.hasPlan ? plan.planned : '—'}{' '}{tt('newRequisition.inPostOtherOpen', { filled: plan.filled ?? '', open: plan.open ?? '', requested: plan.requested ?? '' })}.</div>}
      <ActionBar>
        <button type="button" className="btn" onClick={cancel} data-testid="nr-cancel"><Truncate text={tt('newRequisition.cancel')} /></button>
        <button type="button" className="btn" disabled={busy} aria-busy={busy} onClick={() => save(false)} data-testid="nr-save"><Truncate text={tt('newRequisition.saveDraft')} /></button>
        <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy} onClick={() => save(true)} data-testid="nr-send"><Truncate text={busy ? tt('newRequisition.saving') : tt('newRequisition.sendForApproval')} /></button>
      </ActionBar>
    </section>
  );
}
