import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { fetchSiteFile, fmtQty, fmtRs, st } from './api.js';
import { checkMonth } from './checks.js';
import { AsOf, useAct } from '../bd/cls.js';
import { Region, Summary, mineOf, useAddressParams } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Quantity & Rate Variance Analysis (part 14.07, FR-05): the budget against the actual cost with the variance split into a quantity variance ((earned qty - actual qty) x budget rate) and a rate variance ((budget rate - actual rate) x
// actual qty), which together are the cost variance; planned against earned; committed against budget. Exports to Excel, CSV and PDF; every group opens the cost control dashboard for its drill-down.
// P408: the project, the grouping and the month in the address (the dashboard's link, a reload and Back open the same); the month checked first in a summary linked to the field; "Read on … at …"
// (India time) with Refresh; the exports with a working label that say what went wrong; a variance's sign said in words as well as colour; the table with row headers in a labelled region, its totals
// as the footer. The figures and who may export stay the server's.
const FORMATS = ['xlsx', 'csv', 'pdf'];
const GROUPS = ['WBS', 'COST_CODE', 'COST_HEAD', 'RESOURCE'];
const num = (v) => (v == null ? '—' : fmtRs(v));
const tone = (v) => (v == null || v === 0 ? '' : v < 0 ? 'is-negative' : 'is-positive');

export default function ControlVariancePage() {
  const t = useT('site'); usePageTitle(t('cnd.cvr.title'));
  const [f, setF] = useAddressParams({ projectId: '', groupBy: 'WBS', period: '' }); const groupBy = GROUPS.includes(f.groupBy) ? f.groupBy : 'WBS';
  const act = useAct('site'); const { busy, error, note } = act;
  const bad = Object.keys(checkMonth(f.period)).length ? mineOf(t, checkMonth(f.period)) : null; const period = bad ? '' : f.period;
  const pq = useQuery({ queryKey: ['site', 'ctl-projects'], queryFn: st.ctlProjects, retry: false });
  const projectId = f.projectId || (pq.data?.[0] ? String(pq.data[0].id) : '');
  const qs = new URLSearchParams({ projectId, groupBy, ...(period ? { period } : {}) }).toString();
  const q = useQuery({ queryKey: ['site', 'ctl-variance', qs], queryFn: () => st.ctlVariance(qs), enabled: Boolean(projectId) && !bad, retry: false, placeholderData: (x) => x });
  if (pq.error?.status === 403 || q.error?.status === 403) return <NoPermission what={t('cnd.cvr.title')} permission="site.control.view" />;
  const r = bad ? null : q.data;
  const exp = (format) => act.run(format, () => fetchSiteFile(`/control/variance/export?${qs}&format=${format}`, { name: `control-variance.${format}`, t }), t('dr.downloaded', { f: format.toUpperCase() }));
  const signed = (v) => <>{num(v)}{v ? <span className="sr-only"> ({v < 0 ? t('cvr.adverse') : t('cvr.favourable')})</span> : null}</>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="cvr-h" data-testid="site-control-variance">
      <PageHeader id="cvr-h" title={t('cnd.cvr.title')} subtitle={t('cnd.cvr.intro')} />
      <form className="mdm-panel no-print st-params" onSubmit={(e) => e.preventDefault()} aria-label={t('cnd.prd.params')} noValidate>
        <Summary t={t} error={bad} fieldOf={{ period: ['cvr-period', t('cnd.ctl.period')] }} fallback="cvr-period" testid="cvr-period-error" />
        <div className="form-grid">
          <Field label={t('cnd.prg.project')} name="projectId"><select id="cvr-project" value={projectId} onChange={(e) => setF({ projectId: e.target.value })} data-testid="cvr-project">{(pq.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
          <Field label={t('cnd.ctl.groupBy')} name="groupBy"><select id="cvr-by" value={groupBy} onChange={(e) => setF({ groupBy: e.target.value })} data-testid="cvr-by">{GROUPS.map((g) => <option key={g} value={g}>{t(`cnd.ctl.g.${g}`)}</option>)}</select></Field>
          <Field label={t('cnd.ctl.period')} name="period" error={bad} hint={t('ctl.periodHint')}><input id="cvr-period" type="month" value={f.period} onChange={(e) => setF({ period: e.target.value })} data-testid="cvr-period" /></Field>
        </div>
      </form>
      {pq.isSuccess && pq.data.length === 0 && <section className="mdm-panel" aria-labelledby="cvr-none-h" data-testid="cvr-no-project"><h2 id="cvr-none-h">{t('cnd.ctl.noProject')}</h2><p className="muted">{t('cnd.ctl.noProjectBody')}</p></section>}
      {q.isPending && projectId && !bad && <Skeleton label={t('cnd.cvr.title')} rows={6} />}{q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      {r && (
        <>
          <AsOf query={q} t={t} testid="cvr-read" />
          <Summary t={t} error={error} fieldOf={{}} fallback="cvr-actions" testid="cvr-file-error" />
          {note && <p className="muted" role="status" data-testid="cvr-file-note">{note}</p>}
          <div className="actions-row no-print st-row-actions" id="cvr-actions" tabIndex={-1}>{r.can.export && FORMATS.map((x) => <button key={x} type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === x} onClick={() => exp(x)} aria-label={t('rep.exportOf', { f: x.toUpperCase() })} data-testid={`cvr-export-${x}`}>{busy === x ? t('cls.working') : x.toUpperCase()}</button>)}<Link className="st-tab" to={`/site/control?projectId=${projectId}${period ? `&period=${period}` : ''}`} data-testid="cvr-to-control">{t('cnd.ctl.title')}</Link></div>
          {r.rows.length === 0 ? <section className="mdm-panel" aria-labelledby="cvr-empty-h" data-testid="cvr-empty"><h2 id="cvr-empty-h">{t('cnd.ctl.emptyTitle')}</h2><p className="muted">{t('cnd.ctl.emptyBody')}</p></section> : (
            <>
              <section className="mdm-panel" aria-labelledby="cvr-chart-h" data-testid="cvr-chart"><h2 id="cvr-chart-h">{t('cnd.cvr.chart')}</h2>
                <Chart type="bar" data={{ categories: r.rows.map((x) => x.label.slice(0, 28)), series: [{ name: t('cnd.cvr.qtyVar'), values: r.rows.map((x) => x.quantityVariance ?? 0) }, { name: t('cnd.cvr.rateVar'), values: r.rows.map((x) => x.rateVariance ?? 0) }] }} title={t('cnd.cvr.chart')} />
                <p className="muted small">{t('ctl.chartValues')}</p>
              </section>
              <section className="mdm-panel" aria-labelledby="cvr-table-h" data-testid="cvr-table"><h2 id="cvr-table-h">{t('cnd.cvr.table', { g: r.groupLabel })}</h2>
                <Region label={t('cnd.cvr.table', { g: r.groupLabel })}><table className="data-table"><caption className="sr-only">{t('cnd.cvr.title')}</caption>
                  <thead><tr><th scope="col">{r.groupLabel}</th><th scope="col" className="num">{t('cnd.ctl.budget')}</th><th scope="col" className="num">{t('cnd.ctl.planned')}</th><th scope="col" className="num">{t('cnd.ctl.earned')}</th><th scope="col" className="num">{t('cnd.ctl.actual')}</th><th scope="col" className="num">{t('cnd.ctl.committed')}</th><th scope="col" className="num">{t('cnd.cvr.budgetQty')}</th><th scope="col" className="num">{t('cnd.cvr.earnedQty')}</th><th scope="col" className="num">{t('cnd.cvr.actualQty')}</th><th scope="col" className="num">{t('cnd.cvr.budgetRate')}</th><th scope="col" className="num">{t('cnd.cvr.actualRate')}</th><th scope="col" className="num">{t('cnd.cvr.qtyVar')}</th><th scope="col" className="num">{t('cnd.cvr.rateVar')}</th><th scope="col" className="num">{t('cnd.ctl.cv')}</th><th scope="col" className="num">{t('cnd.cvr.sv')}</th></tr></thead>
                  <tbody>{r.rows.map((x) => <tr key={x.label} data-testid="cvr-row" data-over={x.over ? '1' : '0'}><th scope="row">{x.label}</th><td className="num">{num(x.budget)}</td><td className="num">{num(x.planned)}</td><td className="num">{num(x.earned)}</td><td className="num">{num(x.actual)}</td><td className="num">{num(x.committed)}</td><td className="num">{fmtQty(x.budgetQty)}</td><td className="num">{fmtQty(x.earnedQty)}</td><td className="num">{fmtQty(x.actualQty)}</td><td className="num">{num(x.budgetRate)}</td><td className="num">{num(x.actualRate)}</td><td className={`num ${tone(x.quantityVariance)}`}>{signed(x.quantityVariance)}</td><td className={`num ${tone(x.rateVariance)}`}>{signed(x.rateVariance)}</td><td className={`num ${tone(x.costVariance)}`}>{signed(x.costVariance)}</td><td className={`num ${tone(x.scheduleVariance)}`}>{signed(x.scheduleVariance)}</td></tr>)}</tbody>
                  <tfoot><tr data-testid="cvr-totals"><th scope="row">{t('cnd.ctl.total')}</th><td className="num">{num(r.totals.budget)}</td><td className="num">{num(r.totals.planned)}</td><td className="num">{num(r.totals.earned)}</td><td className="num">{num(r.totals.actual)}</td><td className="num">{num(r.totals.committed)}</td><td className="num">{fmtQty(r.totals.budgetQty)}</td><td className="num">{fmtQty(r.totals.earnedQty)}</td><td className="num">{fmtQty(r.totals.actualQty)}</td><td className="num" /><td className="num" /><td className="num" data-testid="cvr-total-qty">{num(r.totals.quantityVariance)}</td><td className="num" data-testid="cvr-total-rate">{num(r.totals.rateVariance)}</td><td className="num" data-testid="cvr-total-cv">{num(r.totals.costVariance)}</td><td className="num">{num(r.totals.scheduleVariance)}</td></tr></tfoot></table></Region>
                <p className="muted">{t('cnd.cvr.formula')}</p>
              </section>
            </>
          )}
        </>
      )}
    </section>
  );
}
