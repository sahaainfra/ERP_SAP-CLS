import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { PRIORITIES, dayIST, rk, st } from './api.js';
import { checkNewIssue } from './checks.js';
import { FormSummary, useAct } from '../bd/cls.js';
import { useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Issue Log (part 10.06, FR-03): the problems that have happened, with a priority, an owner, a due date, the impact and the resolution.
// P327: the list's search, sort, page, size and filters in the address, the project and the dashboard's tile kept (a reload, a shared link and Back from an issue return to the same rows); New only with
// the right to create; the new issue checked before sending (the project, a title of 3, the owner, a due date, the cost as an amount, the delay in whole days) in a summary linked to the field, the values
// kept (Create was greyed out without saying why), Create saying it is working and sent once; the dashboard and the register linked for the same project; 44 px targets. The rows, counts and export are the
// server's, within the person's project scope.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { projectId: 'iss-f-project', title: 'iss-f-title', priority: 'iss-f-priority', ownerUser: 'iss-f-owner', dueDate: 'iss-f-due', impactCost: 'iss-f-cost', impactTime: 'iss-f-days', description: 'iss-f-desc' };
export default function IssuesPage() {
  const t = useT('proj');
  usePageTitle(t('rk.issuesTitle'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const fp = Number(useSearch().get('filter[projectId]')) || null;
  const act = useAct('proj'); const { error, busy } = act;
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ projectId: fp ?? '', title: '', priority: 'MEDIUM', ownerUser: '', dueDate: dayIST(7), impactCost: '0', impactTime: '0', description: '' });
  const pq = useQuery({ queryKey: ['proj', 'picker'], queryFn: st.projects, retry: false, enabled: open });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const label = { projectId: t('st.project'), title: t('rk.col.title'), priority: t('rk.priority'), ownerUser: t('rk.col.owner'), dueDate: t('rk.due'), impactCost: t('rk.impactCostRs'), impactTime: t('rk.delayDays'), description: t('rk.description') };
  const create = async (e) => {
    e.preventDefault();
    const bad = checkNewIssue(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const r = await act.run('create', () => rk.createIssue({ projectId: Number(f.projectId), title: f.title.trim(), priority: f.priority, ownerUser: f.ownerUser, dueDate: f.dueDate || null, impactCost: String(f.impactCost).trim() || '0', impactTime: Number(f.impactTime) || 0, description: f.description.trim() || null }));
    if (r?.id) navigateTo(`/proj/issue?id=${r.id}`);
  };
  return (
    <section aria-labelledby="iss-list-h" data-testid="issues" className="hr-cls bd-pages">
      <PageHeader id="iss-list-h" srOnly title={t('rk.issuesTitle')} />
      <div className="actions-row no-print">
        {perms.includes('proj.issue.create') && <button type="button" className="btn btn-primary" onClick={() => { act.setError(null); setOpen(!open); }} aria-expanded={open} data-testid="iss-new">{t('rk.issueNew')}</button>}
        <span className="hr-links" data-testid="iss-links"><Link to={fp ? `/proj/risk-dashboard?projectId=${fp}` : '/proj/risk-dashboard'}>{t('rk.dashTitle')}</Link> · <Link to={fp ? `/proj/risks?filter[projectId]=${fp}` : '/proj/risks'}>{t('rk.registerTitle')}</Link></span>
      </div>
      {open && (
        <form className="mdm-panel" noValidate aria-label={t('rk.issueNew')} data-testid="iss-new-form" onSubmit={create}>
          <h2>{t('rk.issueNew')}</h2>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k] ?? 'iss-f-title', label[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="iss-error" />
          <div className="form-grid">
            <Field label={t('st.project')} name="projectId" error={error}><select value={f.projectId} onChange={(e) => set('projectId', e.target.value)} required id="iss-f-project" data-testid="iss-f-project"><option value="">{t('st.chooseProject')}</option>{(pq.data ?? []).map((p) => <option key={p.projectId} value={p.projectId}>{p.code} · {p.name}</option>)}</select></Field>
            <Field label={t('rk.col.title')} name="title" error={error}><input value={f.title} onChange={(e) => set('title', e.target.value)} required maxLength={200} id="iss-f-title" data-testid="iss-f-title" /></Field>
            <Field label={t('rk.priority')} name="priority" error={error}><select value={f.priority} onChange={(e) => set('priority', e.target.value)} id="iss-f-priority" data-testid="iss-f-priority">{PRIORITIES.map((k) => <option key={k} value={k}>{t(`rk.level.${k}`)}</option>)}</select></Field>
            <LookupField id="iss-f-owner" label={t('rk.col.owner')} lookup="proj/people" valueKey="code" value={f.ownerUser} onChange={(v) => set('ownerUser', v)} required />
            <Field label={t('rk.due')} name="dueDate" error={error}><input type="date" value={f.dueDate} onChange={(e) => set('dueDate', e.target.value)} id="iss-f-due" data-testid="iss-f-due" /></Field>
            <Field label={t('rk.impactCostRs')} name="impactCost" error={error}><input value={f.impactCost} onChange={(e) => set('impactCost', e.target.value)} inputMode="decimal" id="iss-f-cost" data-testid="iss-f-cost" /></Field>
            <Field label={t('rk.delayDays')} name="impactTime" error={error}><input inputMode="numeric" value={f.impactTime} onChange={(e) => set('impactTime', e.target.value)} id="iss-f-days" data-testid="iss-f-days" /></Field>
            <Field label={t('rk.description')} name="description" error={error}><textarea value={f.description} onChange={(e) => set('description', e.target.value)} maxLength={3000} rows={3} id="iss-f-desc" /></Field>
          </div>
          <div className="actions"><button type="button" className="btn" onClick={() => { act.setError(null); setOpen(false); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="iss-create">{busy === 'create' ? t('cls.working') : t('rk.create')}</button></div>
        </form>
      )}
      <ListReport listCode="proj.issues" endpoint="/proj/issues" title={t('rk.issuesTitle')} session={session.data} address rowHref={(r) => `/proj/issue?id=${r.id}`} onOpen={(r) => navigateTo(`/proj/issue?id=${r.id}`)} cardFields={['docNo', 'title', 'priority', 'dueDate', 'statusLabel']} statusKey="statusLabel" empty={{ title: t('rk.issueEmptyTitle'), text: t('rk.issueEmptyText') }}
        contextFilters={fp ? [{ key: 'projectId', op: 'eq', value: String(fp) }] : []} />
    </section>
  );
}
