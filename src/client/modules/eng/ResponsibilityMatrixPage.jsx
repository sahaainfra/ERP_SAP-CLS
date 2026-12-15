import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useRef, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate } from '../../platform/format.js';
import { useProposeRouting, useRouting } from '../../platform/tasks/api.js';
import { Field, errorInfo, useOneAtATime, usePageTitle } from '../core/pages/ui.jsx';
import { PRIORITY } from './tasks-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Department Responsibility Matrix (part 04.08, section 7.5): for each topic of an instruction, the department concerned, the role responsible, a fallback person and what the task needs. The
// accountability matrix (RACI) is consulted first when a topic names a process. A change takes effect from a date and waits for the system administrator or a director; what is in force
// stays until then.
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const blank = (d) => ({ topicCode: '', topicName: '', departmentId: d ?? '', role: 'PM', fallbackUser: '', raciProcess: '', defaultPriority: 'MEDIUM', defaultDueDays: 7, requiresEvidence: false, requiresVerification: false, effectiveFrom: today() });
const toDraft = (r) => ({ topicCode: r.topicCode, topicName: r.topicName, departmentId: r.departmentId, role: r.role, fallbackUser: r.fallbackUser ?? '', raciProcess: r.raciProcess ?? '', defaultPriority: r.defaultPriority, defaultDueDays: r.defaultDueDays, requiresEvidence: r.requiresEvidence, requiresVerification: r.requiresVerification, effectiveFrom: today() });

export default function ResponsibilityMatrixPage({ session }) {
  const scope = JSON.stringify([session.companyId, session.user, session.roles]);
  return <Matrix key={scope} scope={scope} />;
}

function Matrix({ scope }) {
  const t = useT('eng');
  const priorityLabels = useEngLabels(PRIORITY);
  usePageTitle(t('responsibilityMatrix.departmentResponsibilityMatrix'));
  const q = useRouting(scope);
  const propose = useProposeRouting();
  const [draft, setRows] = useState(null);
  const attempt = useRef(null);
  const once = useOneAtATime();
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const d = q.data;
  const activeRoutes = useMemo(() => d?.rows.filter(r => r.status === 'ACTIVE') ?? [], [d]);
  const routingColumns = useMemo(() => [
    { key: 'topicName', label: t('responsibilityMatrix.topic') },
    { key: 'department', label: t('responsibilityMatrix.department') },
    { key: 'role', label: t('responsibilityMatrix.role') },
    { key: 'fallbackUser', label: t('responsibilityMatrix.fallback') },
    { key: 'defaultPriority', label: t('responsibilityMatrix.priority'), type: 'status', order: Object.keys(priorityLabels), labels: Object.fromEntries(Object.entries(priorityLabels).map(([k, v]) => [k, v[1]])) },
    { key: 'defaultDueDays', label: t('responsibilityMatrix.days'), type: 'number' },
    { key: 'needs', label: t('responsibilityMatrix.needs'), value: r => [r.requiresEvidence && t('routing.evidence'), r.requiresVerification && t('routing.verification')].filter(Boolean).join(', ') },
    { key: 'effectiveFrom', label: t('responsibilityMatrix.from'), type: 'date' },
  ], [t, priorityLabels]);
  const rows = draft ?? d?.rows.filter((r) => r.status === 'ACTIVE').map(toDraft) ?? [];
  if (q.error?.status === 403) return <NoPermission what={t('engWhat.theDepartmentResponsibilityMatrix')} permission="tsk.routing.view" />;
  if (q.isPending) return <section className="eng-workspace" aria-labelledby="rm-title"><PageHeader id="rm-title" title={t('responsibilityMatrix.departmentResponsibilityMatrix')} /><Skeleton label={t('responsibilityMatrix.loadingTheMatrix')} rows={4} /></section>;
  if (q.isError) return <ErrorState title={t('responsibilityMatrix.theMatrixCouldNot')} error={q.error} onRetry={() => q.refetch()} />;
  const waiting = d.pendingBatch != null;
  const off = !d.canEdit || waiting;
  const patch = (i, p) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const submit = once(async (e) => {
    e.preventDefault();
    if (off) return;
    setError(null);
    setNotice('');
    const body = { rows: rows.map((r) => ({ ...r, departmentId: Number(r.departmentId), defaultDueDays: Number(r.defaultDueDays), fallbackUser: r.fallbackUser || null, raciProcess: r.raciProcess || null })), reason };
    const signature = JSON.stringify(body);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
    try {
      await propose.mutateAsync({ ...body, key: attempt.current.key });
      setNotice(t('engMessage.pendingMatrix'));
      setReason('');
      setRows(null);
      attempt.current = null;
      await q.refetch();
    } catch (er) { setError(errorInfo(er)); }
  });
  return (
    <section className="eng-workspace" aria-labelledby="rm-title" data-testid="routing-matrix">
      <PageHeader id="rm-title" title={t('responsibilityMatrix.departmentResponsibilityMatrix')} subtitle={t('responsibilityMatrix.whenASeniorRaises')} />
      {notice && <p role="status" className="notice" data-testid="rm-notice">{notice}</p>}
      {waiting && <p role="status" className="notice" data-testid="rm-pending">{t('responsibilityMatrix.aChangeOfThe')}</p>}
      <h2><Truncate text={t('responsibilityMatrix.inForce')} lines={2} /></h2>
      {activeRoutes.length === 0 ? <EmptyState compact title={t('responsibilityMatrix.noTopicIsSet')} /> : (
        <PlainTable title={t('responsibilityMatrix.topicsInForce')} rows={activeRoutes} columns={routingColumns}>
          {(r) => (
          <tr key={r.id} data-testid={`topic-${r.topicCode}`}><th scope="row" data-label={t('responsibilityMatrix.topic')}><Truncate text={r.topicName} /><br /><span className="muted small">{r.topicCode}</span></th><td data-label={t('responsibilityMatrix.department')}><Truncate text={r.department} /></td><td data-label={t('responsibilityMatrix.role')}>{r.role}</td><td data-label={t('responsibilityMatrix.fallback')}>{r.fallbackUser ?? ''}</td>
            <td data-label={t('responsibilityMatrix.priority')}><StatusBadge status={priorityLabels[r.defaultPriority][0]} label={priorityLabels[r.defaultPriority][1]} /></td><td className="num" data-label={t('responsibilityMatrix.days')}>{r.defaultDueDays}</td>
            <td data-label={t('responsibilityMatrix.needs')}>{[r.requiresEvidence && t('routing.evidence'), r.requiresVerification && t('routing.verification')].filter(Boolean).join(', ')}</td><td data-label={t('responsibilityMatrix.from')}>{formatDate(r.effectiveFrom)}</td></tr>)}
        </PlainTable>)}
      {d.rows.some((r) => r.status === 'PENDING') && <p className="muted small">{t('responsibilityMatrix.waitingForApproval', { v: d.rows.filter((r) => r.status === 'PENDING').map((r) => r.topicCode).join(', ') })}.</p>}
      {d.canEdit && (
        <form className="form-grid" onSubmit={(e) => { e.preventDefault(); submit(e); }} aria-busy={propose.isPending} aria-label={t('responsibilityMatrix.changeTheMatrix')} data-testid="routing-form">
          <h2><Truncate text={t('responsibilityMatrix.changeIt')} lines={2} /></h2>
          {rows.map((r, i) => (
            <fieldset disabled={propose.isPending} key={i} className="card" data-testid={`row-${i}`}>
              <legend>{r.topicCode || t('engMessage.newTopic', { value: i + 1 })}</legend>
              <div className="wf-inline">
                <Field label={t('responsibilityMatrix.topicCode')} name={`rows.${i}.topicCode`} error={error}><input required value={r.topicCode} disabled={off || propose.isPending} maxLength={60} onChange={(e) => patch(i, { topicCode: e.target.value.trim() })} /></Field>
                <Field label={t('responsibilityMatrix.topicName')} name={`rows.${i}.topicName`} error={error}><input required minLength={3} value={r.topicName} disabled={off || propose.isPending} maxLength={120} onChange={(e) => patch(i, { topicName: e.target.value })} /></Field>
                <Field label={t('responsibilityMatrix.department')} name={`rows.${i}.departmentId`} error={error}><select required value={r.departmentId} disabled={off || propose.isPending} onChange={(e) => patch(i, { departmentId: e.target.value })}><option value="">{t('responsibilityMatrix.choose')}</option>{d.departments.map((x) => <option key={x.id} value={x.id}>{x.name}{x.head ? '' : " " + t('responsibilityMatrix.noHead')}</option>)}</select></Field>
                <Field label={t('responsibilityMatrix.responsibleRoleCode')} name={`rows.${i}.role`} error={error}><input required value={r.role} disabled={off || propose.isPending} maxLength={20} onChange={(e) => patch(i, { role: e.target.value.toUpperCase().trim() })} /></Field>
              </div>
              <div className="wf-inline">
                <Field label={t('responsibilityMatrix.fallbackPerson')} name={`rows.${i}.fallbackUser`} error={error}><input value={r.fallbackUser} disabled={off || propose.isPending} maxLength={60} onChange={(e) => patch(i, { fallbackUser: e.target.value.trim() })} /></Field>
                <label className="field"><span>{t('responsibilityMatrix.accountabilityProcess')}</span><select value={r.raciProcess} disabled={off || propose.isPending} onChange={(e) => patch(i, { raciProcess: e.target.value })}><option value="">{t('responsibilityMatrix.none')}</option>{d.processes.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</select></label>
                <label className="field"><span>{t('responsibilityMatrix.priority')}</span><select value={r.defaultPriority} disabled={off || propose.isPending} onChange={(e) => patch(i, { defaultPriority: e.target.value })}>{Object.entries(priorityLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
                <Field label={t('responsibilityMatrix.daysToDoIt')} name={`rows.${i}.defaultDueDays`} error={error}><input required type="number" min="0" max="365" value={r.defaultDueDays} disabled={off || propose.isPending} onChange={(e) => patch(i, { defaultDueDays: e.target.value })} /></Field>
                <Field label={t('responsibilityMatrix.takesEffect')} name={`rows.${i}.effectiveFrom`} error={error}><input required type="date" value={r.effectiveFrom} disabled={off || propose.isPending} onChange={(e) => patch(i, { effectiveFrom: e.target.value })} /></Field>
              </div>
              <div className="wf-inline">
                <label className="field"><span><input type="checkbox" checked={r.requiresEvidence} disabled={off || propose.isPending} onChange={(e) => patch(i, { requiresEvidence: e.target.checked })} />{' '}{t('responsibilityMatrix.needsEvidence')}</span></label>
                <label className="field"><span><input type="checkbox" checked={r.requiresVerification} disabled={off || propose.isPending} onChange={(e) => patch(i, { requiresVerification: e.target.checked })} />{' '}{t('responsibilityMatrix.needsVerification')}</span></label>
                {!off && <button type="button" className="btn btn-small" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Truncate text={t('responsibilityMatrix.removeFromThisChange')} /></button>}
              </div>
            </fieldset>))}
          {!off && <button type="button" className="btn" disabled={propose.isPending || rows.length >= 100} onClick={() => setRows([...rows, blank(d.departments[0]?.id)])}><Truncate text={t('responsibilityMatrix.addATopic')} /></button>}
          {!off && <Field label={t('responsibilityMatrix.reasonForTheChange')} name="reason" error={error}><input disabled={propose.isPending} required minLength={5} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>}
          {error?.form && <p role="alert" className="error">{error.form}</p>}
          {!off && <button type="submit" className="btn btn-primary" disabled={propose.isPending || rows.length === 0}><Truncate text={t('responsibilityMatrix.sendForApproval')} /></button>}
        </form>)}
    </section>
  );
}
