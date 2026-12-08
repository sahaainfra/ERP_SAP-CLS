import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { api } from '../../platform/api/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, usePageTitle } from '../core/pages/ui.jsx';
import { fetchSiteFile, fmtDate, fmtPct, st } from './api.js';
import { ProjectDay } from './progress-parts.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { Region, Summary, useAddressParams } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';

// Client Progress Report (part 14.05, FR-06): the report the client receives, in percentages and dates, with no cost: the overall progress, the WBS table, the milestones and the S-curve. From a closed period it is
// that period's snapshot and never changes; with no period chosen it is the picture as at the latest closed one, or today. It exports to PDF and Excel and prints.
// P402: the project and the period in the address (the period page's link, a reload and Back open the same report); "Read on … at …" (India time) with Refresh; the exports with a working label that say
// what went wrong; the S-curve's exact values in a table under it; the WBS and milestone tables with row headers in labelled regions. What the client sees stays the server's.
const FORMATS = ['pdf', 'xlsx'];
export default function ClientProgressPage() {
  const t = useT('site'); usePageTitle(t('cnd.cli.title'));
  const [p, setP] = useAddressParams({ projectId: '', periodId: '' });
  const projectId = Number(p.projectId) || null; const periodId = p.periodId;
  const act = useAct('site'); const { busy, error, note } = act;
  const pq = useQuery({ queryKey: ['site', 'cli-periods', projectId], queryFn: async () => (await api.get(`/site/periods?filter[projectId]=${projectId}&filter[status]=APPROVED&pageSize=50&sort=-periodEnd`)).data, enabled: Boolean(projectId), retry: false });
  const qs = `projectId=${projectId}${periodId ? `&periodId=${periodId}` : ''}`;
  const q = useQuery({ queryKey: ['site', 'prg-client', qs], queryFn: () => st.prgClient(qs), enabled: Boolean(projectId), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('cnd.cli.title')} permission="site.period.view" />;
  const r = q.data;
  const exp = (f) => act.run(f, () => fetchSiteFile(`/progress/client-report/export?${qs}&format=${f}`, { name: `client-progress.${f}`, t }), t('dr.downloaded', { f: f.toUpperCase() }));
  const lines = r ? [[t('cnd.prg.planned'), r.curve.planned], [t('cnd.prg.actual'), r.curve.actual], [t('cnd.prg.forecast'), r.curve.forecast]] : [];
  return (
    <section className="hr-cls bd-pages" aria-labelledby="cli-h" data-testid="site-client-progress">
      <PageHeader id="cli-h" title={t('cnd.cli.title')} />
      <ProjectDay projectId={projectId} onProject={(v) => setP({ projectId: v ?? '', periodId: '' })} testId="cli" />
      {projectId && <div className="mdm-panel no-print st-params"><div className="form-grid"><Field label={t('cnd.cli.period')} name="periodId"><select id="cli-period" value={periodId} onChange={(e) => setP({ periodId: e.target.value })} data-testid="cli-period"><option value="">{t('cnd.cli.latest')}</option>{(pq.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.docNo} · {fmtDate(x.periodStart)} – {fmtDate(x.periodEnd)}</option>)}</select></Field></div>
        <Summary t={t} error={error} fieldOf={{}} fallback="cli-actions" testid="cli-file-error" />
        {note && <p className="muted" role="status" data-testid="cli-file-note">{note}</p>}
        {r && <div className="actions-row st-row-actions" id="cli-actions" tabIndex={-1}>{FORMATS.map((f) => <button key={f} type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === f} onClick={() => exp(f)} data-testid={`cli-${f}`}>{busy === f ? t('cls.working') : t(`clientProgress.${f}`)}</button>)}<button type="button" className="btn" onClick={() => window.print()} data-testid="cli-print">{t('act.print')}</button></div>}
      </div>}
      {q.isPending && projectId && <Skeleton label={t('cnd.cli.title')} rows={5} />}
      {q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      {r && (
        <article className="mdm-panel" aria-labelledby="cli-report-h" data-testid="cli-report" data-live={r.live ? '1' : '0'}>
          <h2 id="cli-report-h">{r.company}</h2><p><strong>{r.project.code} · {r.project.name}</strong> · {r.period ? t('cnd.cli.forPeriod', { n: r.period.docNo, a: fmtDate(r.period.start), b: fmtDate(r.period.end) }) : t('cnd.cli.asAt', { d: fmtDate(r.asOf) })}</p>
          <AsOf query={q} t={t} testid="cli-read" />
          <KpiRow label={t('cnd.cli.title')} testid="cli-tiles"><KpiTile kind="percent" label={t('cnd.prg.planned')} value={fmtPct(r.summary.planned)} testid="cli-planned" /><KpiTile kind="percent" label={t('cnd.prg.actual')} value={fmtPct(r.summary.physical)} testid="cli-actual" /><KpiTile kind="percent" label={t('cnd.prg.forecast')} value={fmtPct(r.summary.forecast)} testid="cli-forecast" /></KpiRow>
          <p data-testid="cli-finish">{t('cnd.cli.finish', { b: r.summary.baselineFinish ? fmtDate(r.summary.baselineFinish) : '—', f: r.summary.forecastFinish ? fmtDate(r.summary.forecastFinish) : '—' })}</p>
          <Chart type="line" data={{ categories: r.curve.dates.map((x) => x.slice(2)), series: lines.map(([name, values]) => ({ name, values })) }} title={`${t('cnd.prg.scurve')} (%)`} />
          <details className="st-values" data-testid="cli-curve-values"><summary className="st-summary">{t('prg.values', { u: '%' })}</summary>
            <Region label={t('prg.values', { u: '%' })}><table className="data-table"><caption className="sr-only">{t('prg.values', { u: '%' })}</caption>
              <thead><tr><th scope="col">{t('f.date')}</th>{lines.map(([name]) => <th scope="col" key={name} className="num">{name}</th>)}</tr></thead>
              <tbody>{r.curve.dates.map((x, i) => <tr key={x}><th scope="row">{fmtDate(x)}</th>{lines.map(([name, values]) => <td key={name} className="num">{values[i] == null ? '—' : fmtPct(values[i])}</td>)}</tr>)}</tbody></table></Region>
          </details>
          <Region label={t('cnd.prg.byWbs')}><table className="data-table" data-testid="cli-wbs"><caption>{t('cnd.prg.byWbs')}</caption><thead><tr><th scope="col">{t('cnd.prg.wbs')}</th><th scope="col" className="num">{t('cnd.prg.planned')}</th><th scope="col" className="num">{t('cnd.prg.actual')}</th><th scope="col" className="num">{t('cnd.prg.forecast')}</th><th scope="col" className="num">{t('cnd.prg.variance')}</th></tr></thead>
            <tbody>{r.wbs.map((n) => <tr key={n.code} data-testid="cli-wbs-row"><th scope="row" className="st-indent" style={{ '--st-level': n.level ?? 0 }}>{n.code} {n.name}</th><td className="num">{fmtPct(n.planned)}</td><td className="num">{fmtPct(n.physical)}</td><td className="num">{fmtPct(n.forecast)}</td><td className="num">{fmtPct(n.variance)}</td></tr>)}</tbody></table></Region>
          {r.milestones.length > 0 && <Region label={t('cnd.prg.milestones')}><table className="data-table" data-testid="cli-milestones"><caption>{t('cnd.prg.milestones')}</caption><thead><tr><th scope="col">{t('cnd.prg.activity')}</th><th scope="col">{t('cnd.prg.baselineDate')}</th><th scope="col">{t('cnd.prg.forecastDate')}</th><th scope="col">{t('cnd.prg.achieved')}</th></tr></thead><tbody>{r.milestones.map((m) => <tr key={m.code}><th scope="row">{m.code} {m.name}</th><td>{m.baselineFinish ? fmtDate(m.baselineFinish) : '—'}</td><td>{m.forecastFinish ? fmtDate(m.forecastFinish) : '—'}</td><td>{m.actualFinish ? fmtDate(m.actualFinish) : '—'}</td></tr>)}</tbody></table></Region>}
        </article>
      )}
    </section>
  );
}
