import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { fetchSiteFile, fmtDate, fmtPct, fmtQty, fmtRatio, fmtRs, st, today } from './api.js';
import { ProjectDay } from './progress-parts.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { Region, Summary, useAddressParams } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Progress by WBS and Activity (part 14.05, FR-06): planned against actual against forecast for each WBS node and activity as at a day, with the variance, the forecast finish and (for those who may see it)
// the budget, PV and EV; the table is the report, and it exports to Excel, CSV and PDF with the same parameters.
// P400: the project, the day and the WBS node in the address (a dashboard link, a reload and Back open the same); "Read on … at …" (India time) with Refresh; the project's figures as labelled values;
// the exports with a working label that say what went wrong, and a note that the file holds the whole project when a node is chosen (the export's contract takes no node); the tables with row headers
// in labelled regions, the WBS levels indented by class. The figures and who may see money stay the server's.
const FORMATS = ['xlsx', 'csv', 'pdf'];
export default function ProgressReportPage() {
  const t = useT('site'); usePageTitle(t('cnd.rep.title'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const [p, setP] = useAddressParams({ projectId: '', asOf: today(), wbsId: '' });
  const projectId = Number(p.projectId) || null; const asOf = p.asOf > today() ? today() : p.asOf; const wbsId = Number(p.wbsId) || null;
  const act = useAct('site'); const { busy, error, note } = act;
  const qs = `projectId=${projectId}&asOf=${asOf}${wbsId ? `&wbsId=${wbsId}` : ''}`;
  const q = useQuery({ queryKey: ['site', 'prg-report', qs], queryFn: () => st.prgReport(qs), enabled: Boolean(projectId), retry: false });
  const all = useQuery({ queryKey: ['site', 'prg-report', `projectId=${projectId}&asOf=${asOf}`], queryFn: () => st.prgReport(`projectId=${projectId}&asOf=${asOf}`), enabled: Boolean(projectId) && Boolean(wbsId), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('cnd.rep.title')} permission="site.period.view" />;
  const r = q.data; const wbsList = (all.data ?? r)?.wbs ?? []; const cost = r?.canSeeCost; const node = wbsList.find((n) => n.id === wbsId);
  const canExport = !session.data || perms.includes('site.period.export');
  const exp = (f) => act.run(f, () => fetchSiteFile(`/progress/report/export?projectId=${projectId}&asOf=${asOf}&format=${f}`, { name: `progress-${asOf}.${f}`, t }), t('dr.downloaded', { f: f.toUpperCase() }));
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rep-h" data-testid="site-progress-report">
      <PageHeader id="rep-h" title={t('cnd.rep.title')} />
      <ProjectDay projectId={projectId} asOf={asOf} onProject={(v) => setP({ projectId: v ?? '', wbsId: '' })} onAsOf={(v) => setP({ asOf: v })} max={today()} testId="rep" />
      {projectId && <div className="mdm-panel no-print st-params"><div className="form-grid"><Field label={t('cnd.prg.wbs')} name="wbsId"><select id="rep-wbs" value={wbsId ?? ''} onChange={(e) => setP({ wbsId: e.target.value })} data-testid="rep-wbs"><option value="">{t('cnd.rep.allWbs')}</option>{wbsList.map((n) => <option key={n.id} value={n.id}>{'— '.repeat(n.level)}{n.code} {n.name}</option>)}</select></Field></div>
        <Summary t={t} error={error} fieldOf={{}} fallback="rep-actions" testid="rep-file-error" />
        {note && <p className="muted" role="status" data-testid="rep-file-note">{note}</p>}
        {r && <div className="actions-row st-row-actions" id="rep-actions" tabIndex={-1}>{canExport && FORMATS.map((f) => <button key={f} type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === f} onClick={() => exp(f)} data-testid={`rep-export-${f}`} aria-label={t('rep.exportOf', { f: f.toUpperCase() })}>{busy === f ? t('cls.working') : f.toUpperCase()}</button>)}<Link to={`/site/progress?projectId=${projectId}&asOf=${asOf}`}>{t('cnd.prg.title')}</Link></div>}
        {r && wbsId && canExport && <p className="muted small" data-testid="rep-export-scope">{t('rep.exportWhole', { d: fmtDate(asOf) })}</p>}
      </div>}
      {q.isPending && projectId && <Skeleton label={t('cnd.rep.title')} rows={6} />}
      {q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      {r && (
        <>
          <p className="muted" data-testid="rep-basis">{r.project.code} {r.project.name} · {node ? `${node.code} ${node.name} · ` : ''}{fmtDate(r.asOf)} · {t('cnd.prg.basis', { s: r.schedule.docNo, b: r.baseline?.docNo ?? t('cnd.prg.noBaseline'), d: fmtDate(r.asOf) })}{r.baselineMissing ? ` · ${t('cnd.prg.baselineMissing')}` : ''} · {t('cnd.rep.forecastNote')}</p>
          <AsOf query={q} t={t} testid="rep-read" />
          <section className="mdm-panel" aria-labelledby="rep-totals-h" data-testid="rep-totals"><h2 id="rep-totals-h">{t('cnd.rep.project')}</h2>
            <dl className="kv">
              <div><dt>{t('cnd.prg.planned')}</dt><dd>{fmtPct(r.project.planned)}</dd></div><div><dt>{t('cnd.prg.actual')}</dt><dd data-testid="rep-total-actual">{fmtPct(r.project.physical)}</dd></div><div><dt>{t('cnd.prg.forecast')}</dt><dd>{fmtPct(r.project.forecast)}</dd></div>
              <div><dt>{t('cnd.prg.spi')}</dt><dd>{fmtRatio(r.project.spi)}</dd></div>
              {cost && <><div><dt>{t('progressReport.pv')}</dt><dd>{fmtRs(r.project.pv)}</dd></div><div><dt>{t('progressReport.ev')}</dt><dd>{fmtRs(r.project.ev)}</dd></div></>}
            </dl>
          </section>
          <section className="mdm-panel" aria-labelledby="rep-wbs-h" data-testid="rep-wbs-table"><h2 id="rep-wbs-h">{t('cnd.prg.byWbs')}</h2>
            {r.wbs.length === 0 ? <p className="muted">{t('prg.noWbs')}</p> : <Region label={t('cnd.prg.byWbs')}><table className="data-table"><caption className="sr-only">{t('cnd.prg.byWbs')}</caption>
              <thead><tr><th scope="col">{t('cnd.prg.wbs')}</th><th scope="col" className="num">{t('cnd.prg.planned')}</th><th scope="col" className="num">{t('cnd.prg.actual')}</th><th scope="col" className="num">{t('cnd.prg.forecast')}</th><th scope="col" className="num">{t('cnd.prg.variance')}</th>{cost && <><th scope="col" className="num">{t('cnd.rep.budget')}</th><th scope="col" className="num">{t('progressReport.pv')}</th><th scope="col" className="num">{t('progressReport.ev')}</th></>}</tr></thead>
              <tbody>{r.wbs.map((n) => <tr key={n.id} data-testid="rep-wbs-row" data-behind={n.behind ? '1' : undefined}><th scope="row" className="st-indent" style={{ '--st-level': n.level }}>{n.code} {n.name}</th><td className="num">{fmtPct(n.planned)}</td><td className="num">{fmtPct(n.physical)}</td><td className="num">{fmtPct(n.forecast)}</td><td className="num">{n.behind ? <StatusBadge status="OVERDUE" label={fmtPct(-n.varianceBehind || 0)} /> : fmtPct(-n.varianceBehind || 0)}</td>{cost && <><td className="num">{fmtRs(n.bac)}</td><td className="num">{fmtRs(n.pv)}</td><td className="num">{fmtRs(n.ev)}</td></>}</tr>)}</tbody></table></Region>}
          </section>
          <section className="mdm-panel" aria-labelledby="rep-act-h" data-testid="rep-activities"><h2 id="rep-act-h">{t('cnd.rep.activities')}</h2>
            {r.activities.length === 0 ? <p className="muted">{t('cnd.rep.noActivities')}</p> : <Region label={t('cnd.rep.activities')}><table className="data-table"><caption className="sr-only">{t('cnd.rep.activities')}</caption>
              <thead><tr><th scope="col">{t('cnd.prg.activity')}</th><th scope="col" className="num">{t('cnd.rep.qty')}</th><th scope="col" className="num">{t('cnd.rep.done')}</th><th scope="col" className="num">{t('cnd.prg.planned')}</th><th scope="col" className="num">{t('cnd.prg.actual')}</th><th scope="col" className="num">{t('cnd.prg.forecast')}</th><th scope="col" className="num">{t('cnd.prg.variance')}</th><th scope="col">{t('cnd.rep.finish')}</th><th scope="col">{t('cnd.rep.weight')}</th></tr></thead>
              <tbody>{r.activities.map((a) => <tr key={a.code} data-testid="rep-activity-row" data-behind={a.variance < 0 ? '1' : undefined}><th scope="row">{a.code} {a.name}</th><td className="num">{a.qty == null ? '—' : `${fmtQty(a.qty)} ${a.uom ?? ''}`}</td><td className="num">{a.cumQty == null ? '—' : `${fmtQty(a.cumQty)} ${a.uom ?? ''}`}</td><td className="num">{fmtPct(a.planned)}</td><td className="num">{fmtPct(a.physical)}</td><td className="num">{fmtPct(a.forecast)}</td><td className="num">{fmtPct(a.variance)}</td><td>{a.actualFinish ? fmtDate(a.actualFinish) : a.forecastFinish ? fmtDate(a.forecastFinish) : '—'}</td><td>{t(`cnd.rep.w.${a.weightBasis}`)}</td></tr>)}</tbody></table></Region>}
          </section>
        </>
      )}
    </section>
  );
}
