import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { ep } from './api.js';
import { ProjectSelect } from './parts.jsx';
import { AsOf, writeParam } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// Engineering Progress (part 11.04, FR-02): weighted progress against plan, the S-curve, progress by discipline and package, overdue deliverables and open holds.
// P347: read in India time with Refresh; the project in the address (a reload, a shared link and Back from a deliverable return to the same figures); each tile a whole 44 px link with its figure and name
// to the register for the same project (only the figure was the link before); the S-curve with its scale, a key and its figures as a table for a screen reader and a phone; the disciplines a labelled scroll
// region with row headers; percentages said as such; the register and the vendor documents linked for the same project; the tiles and chart from the tokens (inline styles before); 44 px targets. Every
// weight, percentage, date and hold is the server's, within the person's project scope.
const pct = (bp) => (bp == null ? '—' : `${(bp / 100).toFixed(2)} %`);
function SCurve({ points, label }) {
  const t = useT('engg'); const W = 600; const H = 220; const pad = 36;
  if (points.length < 2) return <p className="muted" data-testid="scurve-none">{t('prog.noCurve')}</p>;
  const x = (i) => pad + (i * (W - 2 * pad)) / (points.length - 1); const y = (bp) => H - pad - (bp / 10000) * (H - 2 * pad);
  const line = (key) => points.map((p, i) => (p[key] == null ? null : `${x(i)},${y(p[key])}`)).filter(Boolean).join(' ');
  return (
    <figure data-testid="scurve" className="eg-figure">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="eg-scurve">
        {[0, 25, 50, 75, 100].map((v) => <g key={v}><line x1={pad} x2={W - pad} y1={y(v * 100)} y2={y(v * 100)} stroke="var(--erp-color-border-subtle)" /><text x={4} y={y(v * 100) + 4} fontSize="10" fill="var(--erp-color-text-muted)">{v}%</text></g>)}
        <polyline points={line('plannedBp')} fill="none" stroke="var(--erp-color-status-info-solid)" strokeWidth="2.5" data-testid="scurve-planned" />
        <polyline points={line('actualBp')} fill="none" stroke="var(--erp-color-status-success-solid)" strokeWidth="2.5" strokeDasharray="6 3" data-testid="scurve-actual" />
        {points.map((p, i) => (i % Math.ceil(points.length / 6) === 0 || i === points.length - 1) ? <text key={p.date} x={x(i)} y={H - 10} fontSize="10" textAnchor="middle" fill="var(--erp-color-text-muted)">{p.date.slice(2, 7)}</text> : null)}
      </svg>
      <figcaption className="muted"><span className="eg-key eg-key-planned" aria-hidden="true">━</span> {t('prog.planned')} · <span className="eg-key eg-key-actual" aria-hidden="true">╍</span> {t('prog.actual')}</figcaption>
      <details className="no-print" data-testid="scurve-table"><summary>{t('prog.curveTable')}</summary>
        <div className="table-wrap" role="region" aria-label={t('prog.curveTable')} tabIndex={0}><table><thead><tr><th scope="col">{t('prog.date')}</th><th scope="col" className="num">{t('prog.planned')}</th><th scope="col" className="num">{t('prog.actual')}</th></tr></thead>
          <tbody>{points.map((p) => <tr key={p.date}><th scope="row">{p.date}</th><td className="num">{pct(p.plannedBp)}</td><td className="num">{pct(p.actualBp)}</td></tr>)}</tbody></table></div></details>
    </figure>
  );
}
export default function ProgressPage() {
  const t = useT('engg');
  usePageTitle(t('prog.title'));
  const [projectId, setP0] = useState(() => new URLSearchParams(window.location.search).get('projectId') ?? '');
  const setProjectId = (v) => { setP0(v); writeParam('projectId', v); };
  const q = useQuery({ queryKey: ['engg', 'progress', projectId], queryFn: () => ep.progress(projectId), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('prog.title')} permission="engg.deliverable.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  const pf = projectId ? `?filter[projectId]=${projectId}` : '';
  const vdr = projectId ? `/engg/vdr?projectId=${projectId}` : '/engg/vdr';
  return (
    <section aria-labelledby="prog-h" data-testid="eg-progress" className="hr-cls bd-pages">
      <PageHeader id="prog-h" title={t('prog.title')} />
      <div className="actions-row no-print"><ProjectSelect value={projectId} onChange={setProjectId} allowAll testId="prog-project" /></div>
      <AsOf query={q} t={t} testid="prog-asof" />
      {q.isPending ? <Skeleton label={t('prog.title')} rows={4} /> : (
        <>
          <ul className="eg-tiles" data-testid="prog-tiles" aria-label={t('prog.figures')}>
            {d.tiles.map((x) => <li key={x.key} className="mdm-panel" data-testid={`prog-tile-${x.key}`} data-value={x.value}><Link to={x.key === 'vdr' ? vdr : `/engg/deliverables${pf}`} className="eg-tile-link"><strong className="eg-tile-value">{x.value}</strong><span>{t(`prog.tile.${x.key}`)}</span></Link></li>)}
          </ul>
          <div className="mdm-panel"><h2>{t('prog.scurve')}</h2><SCurve points={d.sCurve} label={t('prog.scurve')} /></div>
          <div className="mdm-panel" data-testid="prog-disc"><h2 id="prog-disc-h">{t('prog.byDiscipline')}</h2>
            {d.byDiscipline.length === 0 ? <p className="muted">{t('prog.none')}</p> : <div className="table-wrap" role="region" aria-labelledby="prog-disc-h" tabIndex={0}><table><thead><tr><th scope="col">{t('col.discipline')}</th><th scope="col" className="num">{t('prog.count')}</th><th scope="col" className="num">{t('prog.weight')}</th><th scope="col">{t('prog.actual')} %</th><th scope="col" className="num">{t('prog.planned')} %</th></tr></thead>
              <tbody>{d.byDiscipline.map((g) => <tr key={g.key} data-testid={`prog-disc-${g.key}`} data-progress={g.progress}><th scope="row">{t(`ddisc.${g.key}`)}</th><td className="num">{g.count}</td><td className="num">{g.weight}</td><td><progress className="eg-progress" value={g.progressBp} max="10000" aria-label={`${t(`ddisc.${g.key}`)}: ${g.progress} %`} /> {g.progress}</td><td className="num">{g.planned}</td></tr>)}</tbody></table></div>}</div>
          <div className="mdm-panel" data-testid="prog-overdue"><h2>{t('prog.overdue')}</h2>
            {d.overdue.length === 0 ? <p className="muted">{t('prog.noneOverdue')}</p> : <ul className="mdm-list">{d.overdue.slice(0, 12).map((r) => <li key={r.id} data-testid={`prog-late-${r.deliverableNo}`}><Link to={`/engg/deliverable?id=${r.id}`}>{r.deliverableNo}</Link> · {r.title} · {t(`mile.${r.milestone}`)} {t('prog.plannedOn')} {r.planned} · {r.daysLate} {t('rfid.days')}</li>)}</ul>}</div>
          <div className="mdm-panel" data-testid="prog-holds"><h2>{t('prog.holds')}</h2>
            {d.holds.length === 0 ? <p className="muted">{t('prog.noHolds')}</p> : <ul className="mdm-list">{d.holds.map((h) => <li key={h.id}><Link to={`/engg/deliverable?id=${h.deliverableId}&tab=holds`}>{h.holdNo}</Link> · {h.deliverableNo} · {h.description}{h.impactProcurement ? ` · ${t('hold.procurement')}` : ''}{h.impactConstruction ? ` · ${t('hold.construction')}` : ''}</li>)}</ul>}</div>
          <p className="hr-links no-print" data-testid="prog-links"><Link to={`/engg/deliverables${pf}`}>{t('nav.deliverables')}</Link> · <Link to={vdr}>{t('nav.vdr')}</Link></p>
        </>
      )}
    </section>
  );
}
