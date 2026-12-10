import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { fmtQty, qa } from './api.js';
import { sel } from './QaParts.jsx';
import { useSession } from '../core/api/index.js';
import { Region } from '../site/records-parts.jsx';
import TestExport from './TestExport.jsx';
import './qa-test-pages.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Test Frequency Compliance (part 18.03, FR-05): for every test with a frequency rule, what was received, how many tests that needs, how many were requested; a shortfall is overdue and opens the tests behind it.
export default function ComplianceReportPage() {
  const t = useT('qa'); usePageTitle(t('tc.title')); const [projectId, setProjectId] = useState(''); const oq = useQuery({ queryKey: ['qa', 'projects'], queryFn: () => qa.get('/projects').then((p) => ({ projects: p })), retry: false });
  const q = useQuery({ queryKey: ['qa', 'compliance', projectId], queryFn: () => qa.get(`/test-compliance${projectId ? `?projectId=${projectId}` : ''}`), retry: false });
  const session = useSession();
  if (q.error?.status === 403) return <NoPermission what={t('tc.title')} permission="qa.test_request.view" />;
  const d = q.data;
  return (
    <section className="qa-test-page" aria-labelledby="tc-h" data-testid="qa-compliance"><PageHeader id="tc-h" title={t('tc.title')} subtitle={<><Link to="/qa/test-requests">{t('tr.title')}</Link></>} />
      <div className="mdm-panel no-print"><label>{t('project')}<select value={projectId} onChange={(e) => setProjectId(e.target.value)} style={sel} data-testid="tc-project"><option value="">{t('allProjects')}</option>{(oq.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></label>
        {session.data?.permissions.includes('qa.test_request.export') && <TestExport path={`/test-compliance/export${projectId ? `?projectId=${projectId}` : ''}`} filename="test-compliance.csv" testId="tc-export" />}
        {oq.isError && <ErrorState error={oq.error} onRetry={oq.refetch} />}</div>
      {q.isPending ? <Skeleton label={t('tc.title')} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
      <p>{t('tc.scope', { project: oq.data?.projects.find(p => String(p.id) === projectId)?.code ?? (projectId || t('allProjects')) })}</p>
      <p data-testid="tc-totals">{t('tc.summary', { required: d.rows.reduce((sum, row) => sum + row.required, 0), done: d.tests, shortage: d.rows.reduce((sum, row) => sum + row.shortfall, 0) })} · {t('tc.overdueCount', { n: d.overdue })}</p>
      {d.rows.length === 0 ? <EmptyState title={t('tc.emptyTitle')} message={t('tc.emptyBody')} /> : (
        <Region label={t('tc.title')} testid="tc-region"><table className="data-table" data-testid="tc-table"><thead><tr><th scope="col">{t('project')}</th><th scope="col">{t('tr.test')}</th><th scope="col">{t('tc.rule')}</th><th scope="col" className="num">{t('tc.received')}</th><th scope="col" className="num">{t('tc.needed')}</th><th scope="col" className="num">{t('tc.done')}</th><th scope="col" className="num">{t('tc.shortfall')}</th><th scope="col">{t('tc.status')}</th></tr></thead>
          <tbody>{d.rows.map((r) => <tr key={`${r.projectId}-${r.testId}`} data-testid="tc-row" data-status={r.status}><th scope="row">{r.project}</th><td>{r.test}</td><td>{r.rule}</td><td className="num">{fmtQty(r.received)} {r.uom ?? ''}</td><td className="num">{r.required}</td><td className="num"><Link to={`/qa/test-requests?filter[project]=${encodeURIComponent(r.project)}`}>{r.done}</Link></td><td className="num">{r.shortfall}</td><td><StatusBadge status={r.status === 'OK' ? 'APPROVED' : 'REJECTED'} label={t(`tc.${r.status}`)} /></td></tr>)}</tbody></table></Region>)}</>}
    </section>
  );
}
