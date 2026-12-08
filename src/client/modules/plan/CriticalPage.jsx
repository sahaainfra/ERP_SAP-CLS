import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { fetchPlanFile, fmtDate, pl } from './api.js';
import { checkNear } from './checks.js';
import { SchedulePicker, useSearch } from './parts.jsx';
import { AsOf, FormSummary, useAct, writeParam } from '../bd/cls.js';
import './plan-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Critical Path & Float Report (part 13.01, FR-06): the finish the server's pass worked out, the critical chains, the activities by total float (a bar for each band), the near-critical work up to a threshold, and a link from every row to the activities.
// P371: the schedule and the threshold in the address (a reload, a shared link and Back return to the same report); read in India time with Refresh; a threshold of whole days 0 to 100 checked before
// the report is read again (a wrong one was sent and the old figures stayed with no word); the tables labelled regions with the activity code as the row header and each band's count beside its bar;
// the export saying it is working and what went wrong (it failed silently); 44 px targets. The CPM pass, its floats, the calendar and its holidays, lags and the critical path stay the server's.
const Bar = ({ n, max, label }) => <span role="img" aria-label={label} className="pl-bar"><span className="pl-bar-fill" style={{ '--pl-share': `${max ? (n * 100) / max : 0}%` }} /></span>;
function Rows({ rows, t, testId, scheduleId, title }) {
  return (
    <div className="table-scroll" role="region" aria-label={title} tabIndex={0}><table className="data-table" data-testid={testId}><caption className="sr-only">{title}</caption>
      <thead><tr><th scope="col">{t('f.code')}</th><th scope="col">{t('f.activity')}</th><th scope="col">{t('f.wbs')}</th><th scope="col" className="num">{t('f.dur')}</th><th scope="col">{t('f.es')}</th><th scope="col">{t('f.ef')}</th><th scope="col">{t('f.lf')}</th><th scope="col" className="num">{t('f.tf')}</th><th scope="col" className="num">{t('f.ff')}</th><th scope="col" className="num">%</th></tr></thead>
      <tbody>{rows.map((a) => <tr key={a.id} data-testid="pc-row"><th scope="row"><Link to={`/plan/activities?scheduleId=${scheduleId}&filter=${a.critical ? 'critical' : 'all'}`}>{a.code}</Link></th><td>{a.name}</td><td>{a.wbs ?? '—'}</td><td className="num">{a.duration}</td><td>{fmtDate(a.es)}</td><td>{fmtDate(a.ef)}</td><td>{fmtDate(a.lf)}</td><td className={`num${a.totalFloat < 0 ? ' field-error' : ''}`}>{a.totalFloat}</td><td className="num">{a.freeFloat ?? '—'}</td><td className="num">{a.pctComplete}</td></tr>)}</tbody></table></div>
  );
}
export default function CriticalPage() {
  const t = useT('plan');
  usePageTitle(t('crit.title'));
  const session = useSession(); const perms = session.data?.permissions ?? []; const sp = useSearch();
  const [projectId, setProjectId] = useState(null); const [scheduleId, setSchedule0] = useState(Number(sp.get('scheduleId')) || null);
  const near0 = sp.get('near') ?? '5'; const [nearText, setNearText] = useState(near0); const [near, setNear0] = useState(Object.keys(checkNear(near0)).length ? 5 : Number(near0));
  const setScheduleId = (v) => { setSchedule0(v); writeParam('scheduleId', v ? String(v) : '', ''); };
  const act = useAct('plan'); const { error, busy, note } = act;
  const onNear = (v) => {
    setNearText(v);
    const bad = checkNear(v);
    if (Object.keys(bad).length) { act.setError({ form: t('cls.fixFirst'), fields: { near: t('check.near') } }); return; }
    act.setError(null); setNear0(Number(v)); writeParam('near', String(Number(v)), '5');
  };
  const sq = useQuery({ queryKey: ['plan', 'schedule', scheduleId], queryFn: () => pl.schedule(scheduleId), enabled: Boolean(scheduleId), retry: false });
  const q = useQuery({ queryKey: ['plan', 'critical', scheduleId, near], queryFn: () => pl.critical(scheduleId, near), enabled: Boolean(scheduleId), retry: false, placeholderData: (x) => x });
  if (q.error?.status === 403) return <NoPermission what={t('crit.title')} permission="plan.schedule.view" />;
  const r = q.data; const max = r ? Math.max(1, ...r.buckets.map((b) => b.count)) : 1;
  const items = Object.entries(error?.fields ?? {}).map(([k, m]) => [k === 'near' ? 'pc-near' : 'pc-export', k === 'near' ? t('crit.near') : t('crit.export'), m]);
  return (
    <section aria-labelledby="pc-h" data-testid="plan-critical" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="pc-h" title={t('crit.title')} />
      <form className="mdm-panel no-print pl-params" onSubmit={(e) => e.preventDefault()} aria-label={t('crit.params')} noValidate>
        <SchedulePicker projectId={projectId ?? sq.data?.projectId ?? null} scheduleId={scheduleId} onProject={(v) => { setProjectId(v); setScheduleId(null); }} onSchedule={setScheduleId} testId="pc" />
        <FormSummary title={error?.form ?? ''} items={items} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="pc-error" />
        <div className="form-grid"><Field label={t('crit.near')} name="near"><input id="pc-near" type="number" inputMode="numeric" min="0" max="100" step="1" value={nearText} onChange={(e) => onNear(e.target.value)} aria-invalid={Boolean(error?.fields?.near)} data-testid="pc-near" /></Field></div>
        {r && perms.includes('plan.schedule.export') && <div className="actions"><button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'export'} onClick={() => act.run('export', () => fetchPlanFile(`/schedules/${scheduleId}/critical/export`, { name: `critical-path-${r.docNo}.csv`, t }), t('crit.exported'))} data-testid="pc-export">{busy === 'export' ? t('cls.working') : t('crit.export')}</button></div>}
        {note && <p className="mdm-banner" role="status" data-testid="pc-note">{note}</p>}
      </form>
      {!scheduleId && <p className="muted hr-links" data-testid="pc-choose">{t('crit.choose')} <Link to="/plan/schedules">{t('sch.title')}</Link></p>}
      {scheduleId && q.isPending && <Skeleton label={t('crit.title')} rows={4} />}
      {q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      {r && (
        <>
          <AsOf query={q} t={t} testid="pc-asof" />
          {r.needsCalc && <p className="mdm-banner" role="status" data-testid="pc-stale">{t('crit.stale')} <Link to={`/plan/activities?scheduleId=${scheduleId}`}>{t('act.title')}</Link></p>}
          <dl className="kv" data-testid="pc-summary">
            <div><dt>{t('f.start')}</dt><dd>{fmtDate(r.start)}</dd></div><div><dt>{t('f.finish')}</dt><dd data-testid="pc-finish">{fmtDate(r.finish)}</dd></div><div><dt>{t('f.dataDate')}</dt><dd>{fmtDate(r.dataDate)}</dd></div>
            <div><dt>{t('f.activities')}</dt><dd>{r.totals.activities}</dd></div><div><dt>{t('f.critical')}</dt><dd data-testid="pc-critical">{r.totals.critical}</dd></div><div><dt>{t('crit.nearCount')}</dt><dd>{r.totals.nearCritical}</dd></div><div><dt>{t('crit.negative')}</dt><dd className={r.totals.negative ? 'field-error' : ''}>{r.totals.negative}</dd></div>
          </dl>
          <h2>{t('crit.byFloat')}</h2>
          <div className="table-scroll" role="region" aria-label={t('crit.byFloat')} tabIndex={0}><table className="data-table" data-testid="pc-buckets"><caption className="sr-only">{t('crit.byFloat')}</caption><thead><tr><th scope="col">{t('crit.band')}</th><th scope="col" className="num">{t('f.activities')}</th><th scope="col"><span className="sr-only">{t('crit.share')}</span></th></tr></thead>
            <tbody>{r.buckets.map((b) => <tr key={b.label}><th scope="row">{t(`band.${b.label}`)}</th><td className="num">{b.count}</td><td><Bar n={b.count} max={max} label={t('crit.barOf', { n: b.count, band: t(`band.${b.label}`) })} /></td></tr>)}</tbody></table></div>
          <h2>{t('crit.paths')}</h2>
          {r.paths.length === 0 ? <p className="muted" data-testid="pc-nopath">{t('crit.noPath')}</p> : <ol data-testid="pc-paths">{r.paths.map((p, i) => <li key={i}>{p.codes.join(' → ')} <span className="muted">({fmtDate(p.start)} – {fmtDate(p.finish)})</span></li>)}</ol>}
          <h2>{t('crit.criticalList')}</h2>
          {r.critical.length === 0 ? <p className="muted">{t('crit.noneCritical')}</p> : <Rows rows={r.critical} t={t} testId="pc-critical-table" scheduleId={scheduleId} title={t('crit.criticalList')} />}
          <h2>{t('crit.nearList', { n: near })}</h2>
          {r.nearCritical.length === 0 ? <p className="muted" data-testid="pc-nonear">{t('crit.noneNear')}</p> : <Rows rows={r.nearCritical} t={t} testId="pc-near-table" scheduleId={scheduleId} title={t('crit.nearList', { n: near })} />}
        </>
      )}
    </section>
  );
}
