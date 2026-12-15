import Truncate from '../../platform/design/Truncate.jsx';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { perf } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import { writeParam } from './hrAddress.js';
import './hr-pages.css';

// Team Performance (HR, part 07.11, manager): the people who report to the manager, directly or through others: KPI score with its colour, goals agreed and waiting, the review stage, open disputes. A row opens that person's KPIs, goals and review.
// The manager can compute the KPIs of the team again. HR sees everybody.
// P241: each figure is a button that shows the people it counts (`show=` in the address, kept on reload and Back); the rows shown and the filter are said above the table; "Read on …" (India time)
// with Refresh; Compute again asks first, says how far it got (one person at a time) and who failed, and cannot be pressed twice.
const TONE = { GREEN: 'COMPLETED', AMBER: 'AT_RISK', RED: 'OVERDUE', NONE: 'DRAFT' };
export const SHOWS = {
  green: (p) => p.tone === 'GREEN', amber: (p) => p.tone === 'AMBER', red: (p) => p.tone === 'RED',
  goals: (p) => p.goalsWaiting > 0, reviews: (p) => Boolean(p.review && p.review.stage === 'MANAGER' && p.review.status === 'DRAFT'), disputes: (p) => p.openDisputes > 0,
};
/** The figure the address asks to show: one of SHOWS, else everybody. */
export const teamShowOf = (search) => { const s = new URLSearchParams(search).get('show') ?? ''; return Object.hasOwn(SHOWS, s) ? s : ''; };
export default function TeamPerformancePage() {
  const t = useT('prf');
  usePageTitle(t('team.title'));
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['perf', 'team'], queryFn: () => perf.team(), retry: false });
  const [show, setShow0] = useState(() => teamShowOf(window.location.search));
  useEffect(() => { const back = () => setShow0(teamShowOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const setShow = (s) => { setShow0(s); writeParam('show', s); };
  const [note, setNote] = useState(null); const [error, setError] = useState(null);
  const [progress, setProgress] = useState(null); const busyRef = useRef(false);
  if (q.error?.status === 403) return <NoPermission what={t('team.title')} permission="hr.perf.team" />;
  const d = q.data;
  const refresh = async () => {
    if (busyRef.current || !d) return;
    if (!window.confirm(t('team.computeAsk', { n: d.people.length }))) return;
    busyRef.current = true; setError(null); setNote(null);
    const failed = [];
    try {
      for (const [i, p] of d.people.entries()) {
        setProgress({ done: i, of: d.people.length });
        try { await perf.compute({ employeeId: p.id }); } catch (e) { failed.push(`${p.name}: ${errorInfo(e).form ?? ''}`); }
      }
      if (failed.length) setError({ form: t('team.computeFailed', { n: failed.length, names: failed.join('; ') }) }); else setNote(t('my.refreshed'));
      qc.invalidateQueries({ queryKey: ['perf'] });
    } finally { busyRef.current = false; setProgress(null); }
  };
  const tile = (k, label, value, testid) => {
    const on = show === k;
    return <div key={k}><dt><Truncate text={label} lines={2} /></dt><dd><button type="button" className="btn btn-small" aria-pressed={on} onClick={() => setShow(on ? '' : k)} aria-label={`${label}: ${value}. ${on ? t('team.showAll') : t('team.showThese')}`} data-testid={`tp-tile-${k}`}><span data-testid={testid}>{value}</span></button></dd></div>;
  };
  const rows = d ? (show ? d.people.filter(SHOWS[show]) : d.people) : [];
  const busy = progress != null;
  return (
    <section aria-labelledby="tp-title" data-testid="team-performance" className="hr-cls hr-workspace">
      <PageHeader id="tp-title" title={t('team.title')} />
      {error?.form && <p className="field-error" role="alert" data-testid="tp-error">{error.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="tp-note">{note}</p>}
      {q.isPending ? <Skeleton label={t('team.title')} rows={5} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : d.people.length === 0 ? <EmptyState title={t('team.none')} message={t('team.noneHint')} /> : (
        <>
          <p className="muted" data-testid="tp-cycle">{d.cycle ? `${d.cycle.name} · ${d.cycle.startDate} → ${d.cycle.endDate}` : t('my.noCycle')}</p>
          <AsOf query={q} t={t} testid="tp-asof" />
          <dl className="op-figures" data-testid="tp-summary">
            <div><dt><Truncate text={t('team.people')} lines={2} /></dt><dd data-testid="tp-people">{d.summary.people}</dd></div><div><dt><Truncate text={t('team.avg')} lines={2} /></dt><dd data-testid="tp-avg">{d.summary.avgScore ?? '—'}</dd></div>
            {tile('green', t('team.green'), d.summary.green, 'tp-green')}{tile('amber', t('team.amber'), d.summary.amber, 'tp-amber')}{tile('red', t('team.red'), d.summary.red, 'tp-red')}
            {tile('goals', t('team.goalsWaiting'), d.summary.goalsWaiting, 'tp-goals')}{tile('reviews', t('team.reviewsWaiting'), d.summary.reviewsWaiting, 'tp-reviews')}{tile('disputes', t('my.disputes'), d.summary.openDisputes, 'tp-disputes')}
          </dl>
          <div className="actions-row no-print">
            <button type="button" className="btn" onClick={refresh} disabled={busy} aria-busy={busy} data-testid="tp-refresh"><Truncate text={busy ? t('team.computing', { done: progress.done + 1, of: progress.of }) : t('my.refresh')} /></button>
          </div>
          <p className="muted small" role="status" data-testid="tp-shown">{show ? t('team.shownFiltered', { n: rows.length, of: d.people.length, what: t(`team.show.${show}`) }) : t('team.shown', { n: rows.length })}
            {show && <> <button type="button" className="btn btn-small" onClick={() => setShow('')} data-testid="tp-clear"><Truncate text={t('team.showAll')} /></button></>}</p>
          {rows.length === 0 ? <div data-testid="tp-none-shown"><EmptyState compact title={t('team.noneShown')} /></div> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={t('team.title')}>
              <table className="grid" data-testid="tp-table"><thead><tr><th>{t('team.person')}</th><th>{t('my.kpiScore')}</th><th>{t('team.goals')}</th><th>{t('my.review')}</th><th>{t('my.disputes')}</th></tr></thead>
                <tbody>{rows.map((p) => (
                  <tr key={p.id} data-testid="tp-row" data-code={p.code}>
                    <th scope="row" data-label={t('team.person')}><Truncate text={p.name} /> <span className="muted small">{p.code}{p.direct ? '' : ` · ${t('team.indirect')}`}</span></th>
                    <td data-label={t('my.kpiScore')}><StatusBadge status={TONE[p.tone]} label={p.kpiScore == null ? '—' : String(p.kpiScore)} /></td>
                    <td data-label={t('team.goals')}>{p.goalsAgreed} {t('goal.agreed')}{p.goalsWaiting ? ` · ${p.goalsWaiting} ${t('team.waiting')}` : ''}</td>
                    <td data-label={t('my.review')}>{p.review ? <Link to={`/performance/review?id=${p.review.id}`}><Truncate text={t(`stage.${p.review.stage}`)} /></Link> : '—'}</td>
                    <td data-label={t('my.disputes')}>{p.openDisputes}</td>
                  </tr>))}</tbody></table>
            </div>
          )}
        </>
      )}
      <p className="small hr-links"><Link to="/performance/goals"><Truncate text={t('goal.title')} /></Link> · <Link to="/performance/reviews"><Truncate text={t('rvl.title')} /></Link> · <Link to="/performance"><Truncate text={t('my.title')} /></Link></p>
    </section>
  );
}
