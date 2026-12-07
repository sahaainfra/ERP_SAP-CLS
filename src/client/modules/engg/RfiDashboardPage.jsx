import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { rf } from './api.js';
import { ProjectSelect } from './parts.jsx';
import { AsOf, writeParam } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// RFI Dashboard (part 11.02): open RFIs by ball in court, ageing, the ones on the critical path, the impact totals and what waits for me.
// P340: read in India time with Refresh; the project in the address (a reload, a shared link and Back from an RFI return to the same figures); each tile a 44 px link to the register for the same project
// with its figure and name together (the figure alone was the link before); ball in court and ageing as labelled figures; the impact in rupees; the tiles a stable grid from the tokens (inline styles
// before); the register and Raise linked for the same project. Every figure is the server's, within the person's project scope.
const amount = (n) => Number(n ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const AGES = [['d0_7', '0–7'], ['d8_14', '8–14'], ['d15_30', '15–30'], ['d30_plus', '30+']];
export default function RfiDashboardPage() {
  const t = useT('engg');
  usePageTitle(t('rfid.title'));
  const [projectId, setP0] = useState(() => new URLSearchParams(window.location.search).get('projectId') ?? '');
  const setProjectId = (v) => { setP0(v); writeParam('projectId', v); };
  const q = useQuery({ queryKey: ['engg', 'rfi-dashboard', projectId], queryFn: () => rf.dashboard(projectId), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('rfid.title')} permission="engg.rfi.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  const reg = `/engg/rfis${projectId ? `?filter[projectId]=${projectId}` : ''}`;
  return (
    <section aria-labelledby="rfid-h" data-testid="rfi-dash" className="hr-cls bd-pages">
      <PageHeader id="rfid-h" title={t('rfid.title')} />
      <div className="actions-row no-print"><ProjectSelect value={projectId} onChange={setProjectId} allowAll testId="rfid-project" /></div>
      <AsOf query={q} t={t} testid="rfid-asof" />
      {q.isPending ? <Skeleton label={t('rfid.title')} rows={4} /> : (
        <>
          <ul className="eg-tiles" data-testid="rfid-tiles" aria-label={t('rfid.figures')}>
            {d.tiles.map((x) => <li key={x.key} className="mdm-panel" data-testid={`rfid-tile-${x.key}`} data-value={x.value}><Link to={reg} className="eg-tile-link"><strong className="eg-tile-value">{x.value}</strong><span>{t(`rfid.tile.${x.key}`)}</span></Link></li>)}
          </ul>
          <div className="eg-grid">
            <div className="mdm-panel" data-testid="rfid-ball"><h2>{t('rfid.ball')}</h2>
              <dl className="eg-dl">{Object.entries(d.ball).map(([k, n]) => <div key={k} data-testid={`rfid-ball-${k}`}><dt>{t(`ball.${k}`)}</dt><dd>{n}</dd></div>)}</dl></div>
            <div className="mdm-panel" data-testid="rfid-ageing"><h2>{t('rfid.ageing')}</h2>
              <dl className="eg-dl">{AGES.map(([k, label]) => <div key={k} data-testid={`rfid-age-${k}`}><dt>{label} {t('rfid.days')}</dt><dd>{d.ageing[k]}</dd></div>)}</dl></div>
            <div className="mdm-panel" data-testid="rfid-impact"><h2>{t('rfid.impact')}</h2>
              <p>{t('rfid.impactLine', { count: d.impact.count, cost: amount(d.impact.cost), days: d.impact.days })}</p></div>
          </div>
          <div className="mdm-panel" data-testid="rfid-critical"><h2>{t('rfid.critical')}</h2>
            {d.critical.length === 0 ? <p className="muted">{t('rfid.noCritical')}</p> : <ul className="mdm-list">{d.critical.map((r) => <li key={r.id}><Link to={`/engg/rfi?id=${r.id}`}>{r.rfiNo}</Link> · {r.subject} · {r.activityRef ?? '—'} · {t('rfi.requiredBy')} {r.requiredBy}{r.overdue ? ` · ${t('dwg.overdue')}` : ''}</li>)}</ul>}</div>
          <div className="mdm-panel" data-testid="rfid-mine"><h2>{t('rfid.mine')}</h2>
            {d.mine.length === 0 ? <p className="muted">{t('rfid.nothingMine')}</p> : <ul className="mdm-list">{d.mine.map((r) => <li key={r.id}><Link to={`/engg/rfi?id=${r.id}`}>{r.rfiNo}</Link> · {r.subject} · {t(`rfis.${r.status}`)}</li>)}</ul>}</div>
          <p className="hr-links no-print" data-testid="rfid-links"><Link to={reg}>{t('nav.rfis')}</Link> · <Link to="/engg/rfi-raise">{t('nav.raise')}</Link></p>
        </>
      )}
    </section>
  );
}
