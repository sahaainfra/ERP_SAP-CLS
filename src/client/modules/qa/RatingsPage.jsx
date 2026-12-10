import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { fmtDate, qa } from './api.js';
import { sel } from './QaParts.jsx';
import { useSession } from '../core/api/index.js';
import TestExport from './TestExport.jsx';
import './qa-test-pages.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Quality Ratings (part 18.07, FR-03): sites, subcontractors and suppliers scored out of 100, worst first, with the points taken off and the counts behind the score; each row opens its records.
const BAND = { A: 'APPROVED', B: 'APPROVED', C: 'RETURNED', D: 'REJECTED' };
export default function RatingsPage() {
  const t = useT('qa'); usePageTitle(t('rt.title')); const [by, setBy] = useState('subcontractor'); const [projectId, setProjectId] = useState(''); const oq = useQuery({ queryKey: ['qa', 'projects'], queryFn: () => qa.get('/projects').then((p) => ({ projects: p })), retry: false });
  const qs = `by=${by}${projectId ? `&projectId=${projectId}` : ''}`; const q = useQuery({ queryKey: ['qa', 'ratings', qs], queryFn: () => qa.get(`/ratings?${qs}`), retry: false });
  const session = useSession();
  const canExport = session.data?.permissions.includes('qa.dashboard.export');
  if (q.error?.status === 403) return <NoPermission what={t('rt.title')} permission="qa.dashboard.view" />;
  const d = q.data;
  return (
    <section className="qa-test-page" aria-labelledby="rt-h" data-testid="qa-ratings"><PageHeader id="rt-h" title={t('rt.title')} subtitle={<><Link to="/qa/dashboard">{t('dash.title')}</Link> · {t('rt.intro')}</>} />
      {oq.isError && <ErrorState error={oq.error} onRetry={oq.refetch} />}
      <div className="mdm-panel no-print"><div className="actions-row" role="group" aria-label={t('rt.by')}>{['subcontractor', 'supplier', 'site'].map((k) => <button key={k} type="button" className={by === k ? 'btn btn-primary' : 'btn'} style={{ minHeight: 'var(--erp-target-min)' }} aria-pressed={by === k} onClick={() => setBy(k)} data-testid={`rt-by-${k}`}>{t(`rt.${k}`)}</button>)}</div>
        <label>{t('project')}<select value={projectId} onChange={(e) => setProjectId(e.target.value)} style={sel} data-testid="rt-project"><option value="">{t('allProjects')}</option>{(oq.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></label>
        {canExport && <TestExport path={`/dashboard/export?kind=ratings&${qs}`} filename={`ratings-${by}.csv`} testId="rt-export" label={t('export')} disabled={!d || q.isError} />}</div>
      {q.isPending ? <Skeleton label={t('rt.title')} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
      <p role="status">{t('dash.period', { from: fmtDate(d.period.from), to: fmtDate(d.period.to) })} · {t('rt.rowCount', { n: d.rows.length })}</p>
      {d.rows.length === 0 ? <EmptyState title={t('rt.emptyTitle')} message={t('rt.emptyBody')} /> : (
        <div className="table-scroll"><table className="data-table" data-testid="rt-table"><caption>{t(`rt.${by}`)}</caption><thead><tr><th>{t('name')}</th><th className="num">{t('rt.score')}</th><th>{t('rt.band')}</th><th>{t('rt.counts')}</th><th>{t('rt.points')}</th><th /></tr></thead>
          <tbody>{d.rows.map((r) => <tr key={r.id} data-testid="rt-row" data-score={r.score}><td>{r.name}</td><td className="num">{r.score}</td><td><StatusBadge status={BAND[r.band]} label={r.band} /></td><td>{Object.entries(r.counts).map(([k, v]) => `${t(`rtc.${k}`)} ${v}`).join(' · ')}</td><td>{Object.entries(r.points).filter(([, v]) => v).map(([k, v]) => `${t(`rtp.${k}`)} −${v}`).join(' · ') || '—'}</td><td><Link to={r.drill}>{t('ira.open')}</Link></td></tr>)}</tbody></table></div>)}
      </>}
    </section>
  );
}
