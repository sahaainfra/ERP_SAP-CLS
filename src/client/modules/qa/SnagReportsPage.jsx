import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { fmtDate, qa, qs } from './api.js';
import { sel } from './QaParts.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { ErrorSummary } from '../../platform/forms/layout.jsx';
import { fieldId } from '../../platform/forms/useForm.js';
import TestExport from './TestExport.jsx';
import './qa-test-pages.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Snag Status by Area and Party, and the Unit Snag Report (part 18.06, FR-04, FR-05): the share closed by area and party, the punch classes still open (class A blocks handover), and the snags of one unit with a PDF.
function useReportFilters() {
  const [params, setParams] = useState(() => new URLSearchParams(location.search));
  function change(values) {
    const url = new URL(location.href);
    for (const [key, value] of Object.entries(values)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    history.replaceState(history.state, '', url);
    setParams(url.searchParams);
  }
  return { projectId: params.get('projectId') ?? '', locationId: params.get('locationId') ?? '', change };
}

function useOptions(projectId = '', enabled = true) {
  return useQuery({ queryKey: ['qa', 'snag-options', projectId], queryFn: () => qa.get('/snags/options' + qs({ projectId })), enabled, retry: false });
}

function QueryFeedback({ query, label, t }) {
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  if (query.fetchStatus === 'paused') return <p role="status">{t('report.reconnect')}</p>;
  if (query.isLoading) return <Skeleton label={label} rows={3} />;
  return null;
}

const metrics = ['total', 'open', 'rectified', 'closed', 'overdue', 'closedPct'];
function Group({ rows, label, testId, t }) {
  return <div className="table-scroll"><table className="data-table qa-snag-groups" data-testid={testId}>
    <caption>{label}</caption>
    <thead><tr><th scope="col">{t('nca.group')}</th>{metrics.map(key => <th scope="col" className="num" key={key}>{t('ss.' + key)}</th>)}</tr></thead>
    <tbody>{rows.map(group => <tr key={group.key} data-testid={testId + '-row'}>
      <th scope="row">{group.label}</th>{metrics.map(key => <td key={key} className="num" data-label={t('ss.' + key)}>{key === 'closedPct' ? group[key] + ' %' : group[key]}</td>)}
    </tr>)}</tbody>
  </table></div>;
}

export function SnagStatusPage() {
  const t = useT('qa'); usePageTitle(t('ss.title'));
  const { projectId, change } = useReportFilters();
  const oq = useOptions();
  const q = useQuery({ queryKey: ['qa', 'snag-status', projectId], queryFn: () => qa.get('/snag-status' + qs({ projectId })), retry: false });
  if (oq.error?.status === 403 || q.error?.status === 403) return <NoPermission what={t('ss.title')} permission="qa.snag.view" />;
  const s = q.data; const tile = (k, v) => <KpiTile key={k} label={t(`ss.${k}`)} value={v} testid={`ss-${k}`} />;
  return (
    <section className="qa-test-page" aria-labelledby="ss-h" data-testid="qa-snag-status"><PageHeader id="ss-h" title={t('ss.title')} subtitle={<><Link to="/qa/snags">{t('snag.title')}</Link> {s && (s.handoverBlocked ? <StatusBadge status="REJECTED" label={t('ss.blocked', { n: s.openByClass.A })} /> : <StatusBadge status="APPROVED" label={t('ss.clear')} />)}</>} />
      <div className="mdm-panel no-print"><label>{t('project')}<select value={projectId} onChange={(e) => change({ projectId: e.target.value })} style={sel} data-testid="ss-project"><option value="">{t('allProjects')}</option>{(oq.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></label></div>
      <QueryFeedback query={oq} label={t('project')} t={t} />
      <QueryFeedback query={q} label={t('ss.title')} t={t} />
      {s && <><p role="status">{t('ca.scope', { scope: oq.data?.projects.find(p => String(p.id) === projectId)?.code || projectId || t('allProjects'), date: fmtDate(q.dataUpdatedAt) })}</p>
      <KpiRow>{tile('total', s.total)}{tile('open', s.open)}{tile('rectified', s.rectified)}{tile('closed', s.closed)}{tile('overdue', s.overdue)}{tile('closedPct', s.closedPct == null ? '—' : `${s.closedPct} %`)}</KpiRow>
      <p data-testid="ss-classes">{t('ss.openByClass', { a: s.openByClass.A, b: s.openByClass.B, c: s.openByClass.C })}</p>
      {s.total === 0 ? <EmptyState title={t('snag.emptyTitle')} message={t('snag.emptyBody')} /> : <><Group rows={s.byArea} label={t('ss.byArea')} testId="ss-area" t={t} /><Group rows={s.byParty} label={t('ss.byParty')} testId="ss-party" t={t} /><Group rows={s.byCategory} label={t('ss.byCategory')} testId="ss-category" t={t} /></>}
      </>}
    </section>
  );
}
export function SnagReportPage() {
  const t = useT('qa'); usePageTitle(t('sr.title'));
  const { projectId, locationId, change } = useReportFilters();
  const projects = useOptions();
  const project = projects.data?.projects.find(p => String(p.id) === projectId);
  const options = useOptions(projectId, Boolean(project));
  const unit = options.data?.locations.find(l => String(l.id) === locationId);
  const q = useQuery({ queryKey: ['qa', 'snag-report', projectId, locationId], queryFn: () => qa.get('/snag-report' + qs({ locationId })), enabled: Boolean(project && unit), retry: false });
  if ([projects, options, q].some(query => query.error?.status === 403)) return <NoPermission what={t('sr.title')} permission="qa.snag.view" />;
  const errors = {};
  if ((projectId || locationId) && projects.isSuccess && !project) errors.projectId = t('sr.selectProject');
  else if (locationId && options.isSuccess && !unit) errors.locationId = t('sr.selectUnit');
  return (
    <section className="qa-test-page" aria-labelledby="sr-h" data-testid="qa-snag-report"><PageHeader id="sr-h" title={t('sr.title')} subtitle={<><Link to="/qa/snags">{t('snag.title')}</Link> · {t('sr.intro')}</>} />
      <div className="mdm-panel no-print">
        <ErrorSummary errors={errors} labelOf={key => t(key === 'projectId' ? 'project' : 'sr.unit')} />
        <div className="form-grid">
        <Field label={t('project')} name="projectId" error={{ fields: errors }}><select required id={fieldId('projectId')} value={projectId} onChange={e => change({ projectId: e.target.value, locationId: '' })} style={sel} data-testid="sr-project"><option value="">—</option>{(projects.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></Field>
        <Field label={t('sr.unit')} name="locationId" error={{ fields: errors }}><select id={fieldId('locationId')} required disabled={!project || !options.data} value={locationId} onChange={e => change({ locationId: e.target.value })} style={sel} data-testid="sr-location"><option value="">—</option>{(options.data?.locations ?? []).map((l) => <option key={l.id} value={l.id}>{l.code} {l.name}</option>)}</select></Field></div>
        <TestExport key={projectId + '/' + locationId} path={'/snag-report/pdf' + qs({ locationId })} filename="unit-snag-report.pdf" testId="sr-pdf" label={t('sr.pdf')} disabled={!project || !unit || !q.isSuccess} className="btn btn-primary" />
      </div>
      <QueryFeedback query={projects} label={t('project')} t={t} />
      {project && <QueryFeedback query={options} label={t('sr.unit')} t={t} />}
      <QueryFeedback query={q} label={t('sr.title')} t={t} />
      {q.data && (q.data.snags.length === 0 ? <EmptyState title={t('sr.emptyTitle')} message={t('sr.emptyBody')} /> : (
        <div className="table-scroll"><table className="data-table qa-unit-report" data-testid="sr-table"><caption>{q.data.project} · {q.data.location} · {t('sr.counts', { total: q.data.total, open: q.data.open, closed: q.data.closed })}</caption><thead><tr><th>{t('snag.title')}</th><th>{t('snag.description')}</th><th>{t('snag.punch')}</th><th>{t('ncr.responsible')}</th><th>{t('snag.due')}</th><th>{t('tc.status')}</th></tr></thead>
          <tbody>{q.data.snags.map((s) => <tr key={s.id} data-testid="sr-row"><td><Link to={`/qa/snags?id=${s.id}`}>{s.docNo}</Link></td><td>{s.description}</td><td>{s.punchClass}</td><td>{s.responsible ?? t(`resp.${s.responsibleType}`)}</td><td>{s.dueDate ?? '—'}</td><td>{t(`snags.${s.status}`)}</td></tr>)}</tbody></table></div>))}
    </section>
  );
}
