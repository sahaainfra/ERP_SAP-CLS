import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { STATUS_CODES, eg } from './api.js';
import { ProjectSelect } from './parts.jsx';
import { AsOf, writeParam } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// Drawings Dashboard (part 11.01): drawings received against planned, the IFC status, the overdue ones and the responses still pending.
// P334: read in India time with Refresh; the project in the address (a reload, a shared link and Back from a drawing return to the same figures); the tiles a stable grid from the tokens (inline styles
// before); a failed read of the overdue list said instead of "none overdue"; the overdue table a labelled scroll region with its column and row headers; the register, transmittals and site page linked for
// the same project; 44 px targets. Every figure is the server's, within the person's project scope.
export default function DrawingsDashboardPage() {
  const t = useT('engg');
  usePageTitle(t('dash.title'));
  const [projectId, setP0] = useState(() => new URLSearchParams(window.location.search).get('projectId') ?? '');
  const setProjectId = (v) => { setP0(v); writeParam('projectId', v); };
  const q = useQuery({ queryKey: ['engg', 'dashboard', projectId], queryFn: () => eg.dashboard(projectId), retry: false });
  const s = useQuery({ queryKey: ['engg', 'schedule', projectId], queryFn: () => eg.schedule(projectId), retry: false, enabled: q.isSuccess });
  if (q.error?.status === 403) return <NoPermission what={t('dash.title')} permission="engg.drawing.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const overdue = s.data?.overdue ?? [];
  const pct = d && d.planned ? Math.min(100, Math.round((d.received / d.planned) * 100)) : null;
  const pq = projectId ? `?filter[projectId]=${projectId}` : '';
  return (
    <section aria-labelledby="eg-dash-h" data-testid="eg-dash" className="hr-cls bd-pages">
      <PageHeader id="eg-dash-h" title={t('dash.title')} />
      <div className="actions-row no-print"><ProjectSelect value={projectId} onChange={setProjectId} allowAll testId="eg-dash-project" /></div>
      <AsOf query={q} t={t} testid="eg-dash-asof" />
      {q.isPending ? <Skeleton label={t('dash.title')} rows={4} /> : (
        <>
          <ul className="eg-tiles" data-testid="eg-tiles" aria-label={t('dash.figures')}>
            {d.tiles.map((x) => <li key={x.key} className="mdm-panel" data-testid={`eg-tile-${x.key}`} data-value={x.value}><strong className="eg-tile-value">{x.value}</strong><span className="muted">{t(`dash.tile.${x.key}`)}</span></li>)}
          </ul>
          <div className="eg-grid">
            <div className="mdm-panel" data-testid="eg-received"><h2>{t('dash.receivedVsPlanned')}</h2>
              <p>{t('dash.receivedLine', { received: d.received, planned: d.planned })}{pct != null ? ` · ${pct}%` : ''}</p>
              {pct != null && <progress className="eg-progress" value={pct} max="100" aria-label={t('dash.receivedVsPlanned')} />}</div>
            <div className="mdm-panel" data-testid="eg-codes"><h2>{t('dash.byCode')}</h2>
              <dl className="eg-dl">{STATUS_CODES.map((c) => <div key={c} data-testid={`eg-code-${c}`}><dt>{t(`code.${c}`)}</dt><dd>{d.byCode[c]}</dd></div>)}</dl></div>
          </div>
          <div className="mdm-panel" data-testid="eg-overdue"><h2 id="eg-overdue-h">{t('dash.overdue')}</h2>
            {s.isError ? <p className="field-error" role="alert" data-testid="eg-overdue-error">{t('dash.overdueUnread')} <button type="button" className="btn" onClick={() => s.refetch()}>{t('cls.refresh')}</button></p>
              : s.isPending ? <p className="muted">{t('cls.refreshing')}</p>
                : overdue.length === 0 ? <p className="muted">{t('dash.noneOverdue')}</p> : (
                  <div className="table-wrap" role="region" aria-labelledby="eg-overdue-h" tabIndex={0}>
                    <table><thead><tr><th scope="col">{t('col.drawingNo')}</th><th scope="col">{t('col.title')}</th><th scope="col">{t('f.project')}</th><th scope="col">{t('col.planned')}</th><th scope="col">{t('dash.late')}</th></tr></thead>
                      <tbody>{overdue.map((r) => <tr key={r.drawingId}><th scope="row"><Link to={`/engg/drawing?id=${r.drawingId}`}>{r.drawingNo}</Link></th><td>{r.title}</td><td>{r.project}</td><td>{r.planned}</td><td className="num">{r.varianceDays}</td></tr>)}</tbody></table>
                  </div>
                )}</div>
          <p className="hr-links no-print" data-testid="eg-dash-links"><Link to={`/engg/drawings${pq}`}>{t('nav.drawings')}</Link> · <Link to={`/engg/transmittals${pq}`}>{t('nav.transmittals')}</Link> · <Link to="/engg/site">{t('nav.site')}</Link></p>
        </>
      )}
    </section>
  );
}
