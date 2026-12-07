import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { SUB_TYPES, sb } from './api.js';
import { ProjectSelect } from './parts.jsx';
import { AsOf, writeParam } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// Submittal Schedule vs Required Dates (part 11.03, FR-06): required-by against submitted and responded, the overdue report and the count by type.
// P346: read in India time with Refresh; the project in the address (a reload, a shared link and Back from a submittal return to the same report) and said above the figures with the number of rows; the
// counts a stable grid of labelled figures from the tokens (inline styles before); the counts by type and the schedule labelled scroll regions with row headers and the days late said as days; the register
// linked for the same project; 44 px targets. Every count, state and variance is the server's, within the person's project scope.
const COUNTS = ['total', 'onTime', 'late', 'overdue', 'pending', 'rejected'];
export default function SubmittalSchedulePage() {
  const t = useT('engg');
  usePageTitle(t('sub.scheduleTitle'));
  const [projectId, setP0] = useState(() => new URLSearchParams(window.location.search).get('projectId') ?? '');
  const setProjectId = (v) => { setP0(v); writeParam('projectId', v); };
  const q = useQuery({ queryKey: ['engg', 'submittal-schedule', projectId], queryFn: () => sb.schedule(projectId), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('sub.scheduleTitle')} permission="engg.submittal.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  const reg = projectId ? `/engg/submittals?filter[projectId]=${projectId}` : '/engg/submittals';
  return (
    <section aria-labelledby="ss-h" data-testid="sub-schedule" className="hr-cls bd-pages">
      <PageHeader id="ss-h" title={t('sub.scheduleTitle')} />
      <div className="actions-row no-print"><ProjectSelect value={projectId} onChange={setProjectId} allowAll testId="ss-project" /></div>
      <AsOf query={q} t={t} testid="ss-asof" />
      {q.isPending ? <Skeleton label={t('sub.scheduleTitle')} rows={4} /> : (
        <>
          <p className="muted" data-testid="ss-scope">{t('sched.scope', { n: d.rows.length })}</p>
          <ul className="eg-tiles" data-testid="ss-counts" aria-label={t('sched.figures')}>
            {COUNTS.map((k) => <li key={k} className="mdm-panel" data-testid={`ss-count-${k}`} data-value={d.counts[k]}><strong className="eg-tile-value">{d.counts[k]}</strong><span className="muted">{t(`sched.${k}`)}</span></li>)}
          </ul>
          <div className="mdm-panel" data-testid="ss-bytype"><h2 id="ss-type-h">{t('sched.byType')}</h2>
            <div className="table-wrap" role="region" aria-labelledby="ss-type-h" tabIndex={0}><table><thead><tr><th scope="col">{t('sub.type')}</th><th scope="col" className="num">{t('sched.total')}</th><th scope="col" className="num">{t('sched.approved')}</th><th scope="col" className="num">{t('sched.overdue')}</th></tr></thead>
              <tbody>{SUB_TYPES.filter((k) => d.byType[k]).map((k) => <tr key={k} data-testid={`ss-type-${k}`}><th scope="row">{t(`stype.${k}`)}</th><td className="num">{d.byType[k].total}</td><td className="num">{d.byType[k].approved}</td><td className="num">{d.byType[k].overdue}</td></tr>)}</tbody></table></div></div>
          <div className="mdm-panel" data-testid="ss-rows"><h2 id="ss-rows-h">{t('sched.schedule')}</h2>
            {d.rows.length === 0 ? <p className="muted">{t('sched.none')}</p> : (
              <div className="table-wrap" role="region" aria-labelledby="ss-rows-h" tabIndex={0}><table><thead><tr><th scope="col">{t('col.docNo')}</th><th scope="col">{t('col.title')}</th><th scope="col">{t('sub.type')}</th><th scope="col">{t('rfi.requiredBy')}</th><th scope="col">{t('sub.submittedOn')}</th><th scope="col">{t('sub.responseOn')}</th><th scope="col">{t('col.status')}</th><th scope="col" className="num">{t('sched.daysLate')}</th></tr></thead>
                <tbody>{d.rows.map((r) => <tr key={r.id} data-testid={`ss-row-${r.submittalNo}`} data-state={r.state}><th scope="row"><Link to={`/engg/submittal?id=${r.id}`}>{r.submittalNo}</Link></th><td>{r.title}</td><td>{t(`stype.${r.type}`)}</td><td>{r.requiredBy}</td><td>{r.submittedOn ?? '—'}</td><td>{r.responseOn ?? '—'}</td><td>{t(`sched.state.${r.state}`)}</td><td className="num">{r.varianceDays}</td></tr>)}</tbody></table></div>
            )}</div>
          <p className="hr-links no-print" data-testid="ss-links"><Link to={reg}>{t('nav.submittals')}</Link></p>
        </>
      )}
    </section>
  );
}
