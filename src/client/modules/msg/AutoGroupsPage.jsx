import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { comm } from '../../platform/messages/Comm.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Auto Groups (Administration, part 05.04, FR-01): the rules that keep the project, site, department, team and discipline groups in step with the organisation and the assignments. A change is a new version approved by a
// second person; the groups it keeps and how many people are in each are listed below, and "Run now" does at once what the minute job does.
const STATUS = { ACTIVE: ['COMPLETED', 'In force'], PENDING: ['IN_REVIEW', 'Waiting for approval'], RETIRED: ['DRAFT', 'Replaced'], REJECTED: ['REJECTED', 'Rejected'] };
const TYPES = [['PROJECT', 'Project group'], ['SITE', 'Site group'], ['DEPARTMENT', 'Department group'], ['TEAM', 'Team'], ['DISCIPLINE', 'Discipline group (one in every project)']];
export default function AutoGroupsPage() {
  const t = useT('msg');
  usePageTitle(t('autoGroups.autoGroups'));
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['comm', 'rules'], queryFn: comm.rules, retry: false });
  const [rules, setRules] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  useEffect(() => { if (q.data && !rules) setRules(q.data.rules.map((r) => ({ groupType: r.groupType, scopeType: r.scopeType, scopeId: r.scopeId, roleText: r.roleFilter.join(', '), title: r.title, enabled: r.enabled }))); }, [q.data, rules]);
  if (q.error?.status === 403) return <NoPermission what="the auto group rules" permission="msg.autogroup.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending || !rules) return <Skeleton label={t('autoGroups.loadingTheRules')} rows={3} />;
  const d = q.data;
  const editable = d.canEdit && d.pending.length === 0;
  const set = (i, p) => setRules(rules.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const submit = async (e) => {
    e.preventDefault(); setError(null); setNotice('');
    try { const r = await comm.proposeRules({ rules: rules.map((x) => ({ groupType: x.groupType, scopeType: x.scopeType, scopeId: x.scopeType === 'COMPANY' ? null : Number(x.scopeId) || null, roleFilter: x.roleText.split(/[\s,;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean), title: x.title, enabled: x.enabled })), reason }); setNotice(`Version ${r.version} was sent for approval. It changes nothing until a second person approves it.`); setRules(null); setReason(''); qc.invalidateQueries({ queryKey: ['comm', 'rules'] }); } catch (er) { setError(errorInfo(er)); }
  };
  const run = async () => { setError(null); try { const r = await comm.syncGroups(); setNotice(`Done: ${r.groups} group(s) checked, ${r.created} made, ${r.added} added, ${r.removed} removed.`); qc.invalidateQueries({ queryKey: ['comm', 'rules'] }); } catch (er) { setError(errorInfo(er)); } };
  return (
    <section aria-labelledby="ag-title" data-testid="auto-groups">
      <PageHeader id="ag-title" title={t('autoGroups.autoGroups')} subtitle={<>{t('autoGroups.version')}{' '}{d.version || t('autoGroups.default')}{' '}{t('autoGroups.isInForcePeople')}</>} />
      {d.pending.length > 0 && <p role="status" className="notice" data-testid="ag-pending">{t('autoGroups.versionWaitsForApproval', { version: d.pending[0].version ?? '', by: d.pending[0].by ?? '' })}</p>}
      {notice && <p role="status" className="notice" data-testid="ag-notice">{notice}</p>}
      <form className="card form-grid" onSubmit={submit} noValidate aria-label={t('autoGroups.autoGroupRules')} data-testid="ag-form">
        <fieldset disabled={!editable}><legend>{t('autoGroups.rules')}</legend>
          {rules.map((r, i) => (
            <div key={i} className="card" data-testid="ag-rule">
              <Field label={t('autoGroups.kindOfGroup')} name={`rules.${i}.groupType`} error={error}><select value={r.groupType} onChange={(e) => set(i, { groupType: e.target.value })} data-testid={`ag-type-${i}`}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field label={t('autoGroups.where')} name={`rules.${i}.scopeType`} error={error}><select value={r.scopeType} onChange={(e) => set(i, { scopeType: e.target.value })}><option value="COMPANY">{t('autoGroups.theWholeCompany')}</option><option value="PROJECT">{t('autoGroups.oneProject')}</option><option value="SITE">{t('autoGroups.oneSite')}</option><option value="DEPARTMENT">{t('autoGroups.oneDepartment')}</option></select></Field>
              {r.scopeType !== 'COMPANY' && <Field label={t('autoGroups.numberOfThatProject')} name={`rules.${i}.scopeId`} error={error}><input inputMode="numeric" value={r.scopeId ?? ''} onChange={(e) => set(i, { scopeId: e.target.value })} /></Field>}
              {['TEAM', 'DISCIPLINE'].includes(r.groupType) && <>
                <Field label={t('autoGroups.nameOfTheGroup')} name={`rules.${i}.title`} error={error}><input value={r.title} maxLength={80} onChange={(e) => set(i, { title: e.target.value })} data-testid={`ag-title-${i}`} /></Field>
                <Field label={t('autoGroups.rolesThatBelongTo')} name={`rules.${i}.roleFilter`} error={error}><input value={r.roleText} onChange={(e) => set(i, { roleText: e.target.value })} data-testid={`ag-roles-${i}`} /></Field>
              </>}
              <label className="field field-inline"><span>{t('autoGroups.on')}</span><input type="checkbox" checked={r.enabled} onChange={(e) => set(i, { enabled: e.target.checked })} /></label>
              <button type="button" className="btn btn-small" onClick={() => setRules(rules.filter((_, k) => k !== i))}>{t('autoGroups.removeTheRule')}</button>
            </div>
          ))}
          <button type="button" className="btn" onClick={() => setRules([...rules, { groupType: 'DISCIPLINE', scopeType: 'COMPANY', scopeId: null, roleText: '', title: '', enabled: true }])} data-testid="ag-add">{t('autoGroups.addARule')}</button>
          <Field label={t('autoGroups.reasonForThisChange')} name="reason" error={error}><textarea rows="2" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} data-testid="ag-reason" /></Field>
        </fieldset>
        {error?.form && <p className="field-error" role="alert" data-testid="ag-error">{error.form}{error.correlationId && <>{' '}{t('autoGroups.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
        <div className="actions">{d.canEdit && <button type="submit" className="btn btn-primary btn-large" disabled={!editable || reason.trim().length < 5} data-testid="ag-submit">{t('autoGroups.sendForApproval')}</button>}{d.canEdit && <button type="button" className="btn" onClick={run} data-testid="ag-run">{t('autoGroups.runNow')}</button>}</div>
      </form>
      <h2>{t('autoGroups.groupsKeptByThe')}</h2>
      {d.groups.length === 0 ? <EmptyState compact title={t('autoGroups.noGroupYet')} message="The groups appear after the first run." /> : <div className="table-wrap" tabIndex={0} role="region" aria-label={t('autoGroups.groups')}><table className="grid"><thead><tr><th>{t('autoGroups.group')}</th><th>{t('autoGroups.kind')}</th><th>{t('autoGroups.people')}</th></tr></thead><tbody>{d.groups.map((g) => <tr key={g.id} data-testid="ag-group"><th scope="row" data-label="Group"><button type="button" className="link-button" onClick={() => navigateTo(`/collab/messages?c=${g.id}`)}>{g.title}</button></th><td data-label="Kind">{g.type}</td><td data-label="People">{g.members}</td></tr>)}</tbody></table></div>}
      <h2>{t('autoGroups.history')}</h2>
      <div className="table-wrap" tabIndex={0} role="region" aria-label={t('autoGroups.historyOfTheRules')}><table className="grid"><thead><tr><th>{t('autoGroups.version')}</th><th>{t('autoGroups.status')}</th><th>{t('autoGroups.rules')}</th><th>{t('autoGroups.by')}</th><th>{t('autoGroups.reason')}</th><th>{t('autoGroups.sent')}</th></tr></thead><tbody>{d.history.map((h) => <tr key={`${h.version}-${h.status}`} data-testid="ag-history-row"><th scope="row" data-label="Version">{h.version}</th><td data-label="Status"><StatusBadge status={STATUS[h.status][0]} label={STATUS[h.status][1]} /></td><td data-label="Rules">{h.rules}</td><td data-label="By">{h.by}</td><td data-label="Reason">{h.reason}</td><td data-label="Sent">{formatDateTime(h.at)}</td></tr>)}</tbody></table></div>
    </section>
  );
}
