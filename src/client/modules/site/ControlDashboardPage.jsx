import { DashboardFilters, MonthPresets } from '../../platform/dashboard/DashboardTools.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, Tile, usePageTitle } from '../core/pages/ui.jsx';
import { fmtDate, fmtRatio, fmtRs, st } from './api.js';
import { checkMonth } from './checks.js';
import { AsOf, useAct, whenIST } from '../bd/cls.js';
import { Region, Summary, mineOf, useAddressParams } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../platform/design/Kpi.jsx';

// Project Cost Control (part 14.07, FR-01, FR-04): the budget, what is committed, the actual cost and the earned value of a project by WBS node, cost head or resource, with the cost variance, what waits to be allocated and the
// last reconciliation against the ledgers. Every figure opens the source documents behind it (the budget lines, the commitments, the postings, the activities); nothing on this page can be typed over.
// P407: the project, the month and the grouping in the address (a link, a reload and Back open the same figures); the month checked first in a summary linked to the field; "Read on … at …" and the
// last reconciliation in India time; reconciling asked first with a working label, what went wrong said; the drill-down's rows with row headers, the focus moved to it when it opens and back when it
// closes; the chart's and the trend's exact values in tables; the tables with row headers in labelled regions. The figures and who may reconcile stay the server's.
const GROUPS = { byWbs: 'WBS', byCostHead: 'COST_HEAD', byResource: 'RESOURCE' };
const MEASURES = [['budget', 'BUDGET', 'cnd.ctl.budget'], ['planned', 'PLANNED', 'cnd.ctl.planned'], ['committed', 'COMMITTED', 'cnd.ctl.committed'], ['actual', 'ACTUAL', 'cnd.ctl.actual'], ['earned', 'EARNED', 'cnd.ctl.earned']];
const sevTone = (k) => (k === 'OVER_BUDGET' || k === 'RECONCILIATION' ? 'OVERDUE' : 'IN_REVIEW');

function Drill({ t, projectId, spec, period, onClose }) {
  const head = useRef(null); useEffect(() => { head.current?.focus(); }, [spec]);
  const q = useQuery({ queryKey: ['site', 'ctl-drill', projectId, spec, period], queryFn: () => st.ctlDrill(new URLSearchParams(Object.entries({ projectId, measure: spec.measure, wbsId: spec.wbsId, resourceType: spec.resourceType, period: spec.measure === 'ACTUAL' ? period : '' }).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString()), retry: false });
  return (
    <section className="mdm-panel" data-testid="ctl-drill" aria-labelledby="ctl-drill-h">
      <h2 id="ctl-drill-h" ref={head} tabIndex={-1}>{t('cnd.ctl.drillTitle', { m: t(`cnd.ctl.m.${spec.measure}`), l: spec.label })}</h2>
      {q.data && <AsOf query={q} t={t} testid="ctl-drill-read" />}
      {q.isPending && <Skeleton label={t('cnd.ctl.drill')} rows={3} />}{q.isError && <ErrorState error={q.error} onRetry={q.refetch} />}
      {q.data && (q.data.rows.length === 0 ? <p className="muted" data-testid="ctl-drill-empty">{t('cnd.ctl.drillEmpty')}</p> : (
        <Region label={t('cnd.ctl.drill')}><table className="data-table"><caption className="sr-only">{t('cnd.ctl.drill')}</caption><thead><tr><th scope="col">{t('cnd.ctl.doc')}</th><th scope="col">{t('cnd.ctl.what')}</th><th scope="col">{t('cnd.ctl.wbs')}</th><th scope="col" className="num">{t('cnd.ctl.amount')}</th><th scope="col">{t('cnd.ctl.date')}</th><th scope="col">{t('cnd.ctl.note')}</th></tr></thead>
          <tbody>{q.data.rows.map((r, i) => <tr key={`${r.id}-${i}`} data-testid="ctl-drill-row"><th scope="row"><Link className="st-tab" to={r.link}>{r.docRef}</Link> <span className="muted">{r.kind}</span></th><td>{r.description ?? ''}</td><td>{r.wbs}{r.costCode ? ` · ${r.costCode}` : ''}</td><td className="num">{fmtRs(r.amount)}</td><td>{r.date ? fmtDate(r.date) : ''}</td><td>{r.counted ? (r.note ?? '') : <StatusBadge status="CANCELLED" label={t('cnd.ctl.notCounted')} />} {!r.counted && r.note}</td></tr>)}</tbody>
          <tfoot><tr><th scope="row" colSpan={3}>{t('cnd.ctl.total')}</th><td className="num" data-testid="ctl-drill-total">{fmtRs(q.data.total)}</td><td colSpan={2} /></tr></tfoot></table></Region>
      ))}
      <div className="actions-row st-row-actions"><button type="button" className="btn" onClick={onClose} data-testid="ctl-drill-close">{t('act.close')}</button></div>
    </section>
  );
}

export default function ControlDashboardPage() {
  const t = useT('site'); usePageTitle(t('cnd.ctl.title'));
  const [f, setF] = useAddressParams({ projectId: '', period: '', by: 'byWbs' }); const by = GROUPS[f.by] ? f.by : 'byWbs';
  const [drill, setDrillState] = useState(null); const back = useRef(null);
  const act = useAct('site'); const { busy, error, note } = act;
  const bad = Object.keys(checkMonth(f.period)).length ? mineOf(t, checkMonth(f.period)) : null; const period = bad ? '' : f.period;
  const pq = useQuery({ queryKey: ['site', 'ctl-projects'], queryFn: st.ctlProjects, retry: false });
  const projectId = f.projectId || (pq.data?.[0] ? String(pq.data[0].id) : '');
  const q = useQuery({ queryKey: ['site', 'ctl-dashboard', projectId, period], queryFn: () => st.ctlDashboard(new URLSearchParams({ projectId, ...(period ? { period } : {}) }).toString()), enabled: Boolean(projectId) && !bad, retry: false, placeholderData: (x) => x });
  if (pq.error?.status === 403 || q.error?.status === 403) return <NoPermission what={t('cnd.ctl.title')} permission="site.control.view" />;
  const d = q.data; const rows = d ? d[by] : []; const project = (pq.data ?? []).find((p) => String(p.id) === String(projectId));
  const setDrill = (x) => { if (x) back.current = document.activeElement; setDrillState(x); if (!x) setTimeout(() => back.current?.focus?.(), 0); };
  const reconcile = async () => {
    if (!act.ask(t('ctl.reconcileAsk', { p: project?.code ?? projectId }))) return;
    const r = await act.run('reconcile', () => st.ctlReconcile(Number(projectId)), null);
    if (r) act.setNote(r.status === 'CLEAN' ? t('cnd.ctl.reconClean', { n: r.checked }) : t('cnd.ctl.reconDiff', { n: r.differences.length }));
  };
  const open = (r, m) => setDrill({ measure: m, wbsId: by === 'byWbs' ? (r.id ?? 0) : undefined, resourceType: by === 'byResource' ? r.id : undefined, label: r.label });
  const tl = d?.tiles; const groupName = t(`cnd.ctl.g.${GROUPS[by]}`);
  const shown = MEASURES.filter(([k]) => ['budget', 'committed', 'actual', 'earned'].includes(k));
  return (
    <section className="hr-cls bd-pages db-detail" aria-labelledby="ctl-h" data-testid="site-control">
      <PageHeader id="ctl-h" title={t('cnd.ctl.title')} subtitle={t('cnd.ctl.intro')} />
      <DashboardFilters>
        <form className="mdm-panel no-print st-params" onSubmit={(e) => e.preventDefault()} aria-label={t('cnd.prd.params')} noValidate>
        <Summary t={t} error={bad} fieldOf={{ period: ['ctl-period', t('cnd.ctl.period')] }} fallback="ctl-period" testid="ctl-period-error" />
        <div className="form-grid">
          <Field label={t('cnd.prg.project')} name="projectId"><select id="ctl-project" value={projectId} onChange={(e) => { setF({ projectId: e.target.value }); setDrillState(null); }} data-testid="ctl-project">{(pq.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
          <MonthPresets month={f.period} onChange={period => { setF({ period }); setDrillState(null); }} />
          <Field label={t('cnd.ctl.period')} name="period" error={bad} hint={t('ctl.periodHint')}><input id="ctl-period" type="month" value={f.period} onChange={(e) => { setF({ period: e.target.value }); setDrillState(null); }} data-testid="ctl-period" /></Field>
          <Field label={t('cnd.ctl.groupBy')} name="by"><select id="ctl-by" value={by} onChange={(e) => { setF({ by: e.target.value }); setDrillState(null); }} data-testid="ctl-by">{Object.entries(GROUPS).map(([k, g]) => <option key={k} value={k}>{t(`cnd.ctl.g.${g}`)}</option>)}</select></Field>
        </div>
      </form>
      </DashboardFilters>
      {pq.isSuccess && pq.data.length === 0 && <section className="mdm-panel" aria-labelledby="ctl-none-h" data-testid="ctl-no-project"><h2 id="ctl-none-h">{t('cnd.ctl.noProject')}</h2><p className="muted">{t('cnd.ctl.noProjectBody')}</p></section>}
      {q.isPending && projectId && !bad && <Skeleton label={t('cnd.ctl.title')} rows={6} />}{q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      {d && !bad && (
        <>
          <AsOf query={q} t={t} testid="ctl-read" />
          {!d.budgetDocNo && <section className="mdm-panel" aria-labelledby="ctl-empty-h" data-testid="ctl-empty"><h2 id="ctl-empty-h">{t('cnd.ctl.emptyTitle')}</h2><p className="muted">{t('cnd.ctl.emptyBody')}</p><p><Link className="st-tab" to="/bud/budgets">{t('cnd.ctl.toBudget')}</Link></p></section>}
          <KpiRow label={t('cnd.ctl.title')} testid="ctl-tiles">
            <Tile label={t('cnd.ctl.budget')} value={fmtRs(tl.budget)} hint={d.budgetDocNo ?? ''} testId="ctl-budget" />
            <Tile label={t('cnd.ctl.committed')} value={fmtRs(tl.committed)} status={tl.over ? 'danger' : 'neutral'} testId="ctl-committed" />
            <Tile label={t('cnd.ctl.actual')} value={fmtRs(tl.actual)} testId="ctl-actual" />
            <Tile label={t('cnd.ctl.earned')} value={fmtRs(tl.earned)} testId="ctl-earned" />
            <Tile label={t('cnd.ctl.available')} value={fmtRs(tl.available)} status={tl.available < 0 ? 'danger' : 'success'} hint={tl.usedPct == null ? '' : t('cnd.ctl.used', { n: tl.usedPct })} testId="ctl-available" />
            <Tile label={t('cnd.ctl.cv')} value={fmtRs(tl.costVariance)} status={tl.costVariance < 0 ? 'danger' : 'success'} hint={`CPI ${fmtRatio(tl.cpi)}`} to={`/site/control-variance?projectId=${projectId}`} testId="ctl-cv" />
            <Tile label={t('cnd.ctl.outlook')} value={fmtRs(tl.outlook)} hint={t('cnd.ctl.outlookHelp')} testId="ctl-outlook" />
            <Tile label={t('cnd.ctl.unallocated')} value={d.unallocated.count} unit={t('ctl.linesUnit')} status={d.unallocated.count ? 'warning' : 'success'} hint={fmtRs(d.unallocated.amount)} to="/site/control-unallocated" testId="ctl-unalloc" />
          </KpiRow>
          <section className="mdm-panel" aria-labelledby="ctl-recon-h" data-testid="ctl-recon"><h2 id="ctl-recon-h">{t('cnd.ctl.recon')}</h2>
            {d.reconciliation ? <p data-testid="ctl-recon-last">{d.reconciliation.status === 'CLEAN' ? <StatusBadge status="APPROVED" label={t('cnd.ctl.clean')} /> : <StatusBadge status="OVERDUE" label={t('cnd.ctl.differs')} />} {t('cnd.ctl.reconLast', { d: whenIST(d.reconciliation.runAt), n: d.reconciliation.checked, k: d.reconciliation.differences })}</p> : <p className="muted">{t('cnd.ctl.reconNone')}</p>}
            <p className="muted">{t('cnd.ctl.rule', { r: d.materialRule === 'GRN' ? t('cnd.ctl.ruleGrn') : t('cnd.ctl.ruleIssue') })}</p>
            <Summary t={t} error={error} fieldOf={{}} fallback="ctl-reconcile" testid="ctl-recon-error" />
            {note && <p className="mdm-banner" role="status" data-testid="ctl-recon-note">{note}</p>}
            {d.can.reconcile && <div className="actions-row no-print st-row-actions"><button type="button" id="ctl-reconcile" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'reconcile'} onClick={reconcile} data-testid="ctl-reconcile">{busy === 'reconcile' ? t('cls.working') : t('cnd.ctl.reconcile')}</button></div>}
          </section>
          <section className="mdm-panel" aria-labelledby="ctl-exc-h" data-testid="ctl-exceptions"><h2 id="ctl-exc-h">{t('cnd.ctl.exceptions')}</h2>
            {d.exceptions.length === 0 ? <p className="muted">{t('cnd.ctl.noExceptions')}</p> : <ul>{d.exceptions.map((x, i) => <li key={i} data-testid="ctl-exception"><StatusBadge status={sevTone(x.kind)} label={t(`cnd.ctl.k.${x.kind}`)} /> {x.label}: {x.detail}{x.link && <> · <Link className="st-tab" to={x.link}>{t('cnd.ctl.open')}</Link></>}{x.groupBy === 'WBS' && <> · <button type="button" className="btn-link st-tab" onClick={() => { setF({ by: 'byWbs' }); setDrill({ measure: 'ACTUAL', wbsId: x.id ?? 0, label: x.label }); }} aria-label={t('ctl.drillOf', { l: x.label })}>{t('cnd.ctl.drill')}</button></>}</li>)}</ul>}
            {d.myPending > 0 && <p data-testid="ctl-pending"><Link className="st-tab" to="/site/control-unallocated?filter[status]=SUBMITTED">{t('cnd.ctl.pending', { n: d.myPending })}</Link></p>}
          </section>
          <section className="mdm-panel" aria-labelledby="ctl-chart-h" data-testid="ctl-chart"><h2 id="ctl-chart-h">{t('cnd.ctl.chart')}</h2>
            {rows.length === 0 ? <p className="muted">{t('cnd.prd.noData')}</p> : <Chart type="bar" data={{ categories: rows.map((r) => r.label.slice(0, 28)), series: shown.map(([k, , lab]) => ({ name: t(lab), values: rows.map((r) => r[k] ?? 0) })) }} title={t('cnd.ctl.chart')} />}
            {rows.length > 0 && <p className="muted small">{t('ctl.chartValues')}</p>}
          </section>
          <section className="mdm-panel" aria-labelledby="ctl-table-h" data-testid="ctl-table"><h2 id="ctl-table-h">{groupName}</h2>
            {rows.length === 0 ? <p className="muted">{t('cnd.prd.noData')}</p> : (
              <Region label={groupName}><table className="data-table"><caption className="sr-only">{groupName}</caption>
                <thead><tr><th scope="col">{t('cnd.prd.group')}</th>{MEASURES.map(([k, , lab]) => <th scope="col" key={k} className="num">{t(lab)}</th>)}<th scope="col" className="num">{t('cnd.ctl.cv')}</th><th scope="col" className="num">{t('cnd.ctl.used2')}</th></tr></thead>
                <tbody>{rows.map((r) => <tr key={r.key} data-testid="ctl-row" data-over={r.over ? '1' : '0'}><th scope="row">{r.label}</th>{MEASURES.map(([k, m]) => <td key={k} className="num">{by === 'byCostHead' ? fmtRs(r[k]) : <button type="button" className="btn-link st-tab" onClick={() => open(r, m)} aria-label={`${r.label}: ${t(`cnd.ctl.m.${m}`)}`} data-testid={`ctl-cell-${k}`}>{fmtRs(r[k])}</button>}</td>)}<td className="num">{fmtRs(r.costVariance)}</td><td className="num">{r.usedPct == null ? '—' : `${r.usedPct} %`}</td></tr>)}</tbody></table></Region>
            )}
          </section>
          {drill && <Drill t={t} projectId={projectId} spec={drill} period={period} onClose={() => setDrill(null)} />}
          <section className="mdm-panel" aria-labelledby="ctl-trend-h" data-testid="ctl-trend"><h2 id="ctl-trend-h">{t('cnd.ctl.trend')}</h2>
            {d.trend.length === 0 ? <p className="muted">{t('cnd.prd.noData')}</p> : <><Chart type="line" data={{ categories: d.trend.map((m) => m.month), series: [{ name: t('cnd.ctl.cumActual'), values: d.trend.map((m) => m.cumulative) }, { name: t('cnd.ctl.actual'), values: d.trend.map((m) => m.actual) }] }} title={t('cnd.ctl.trend')} />
              <details className="st-values" data-testid="ctl-trend-values"><summary className="st-summary">{t('prd.valuesOf', { c: t('cnd.ctl.trend') })}</summary>
                <Region label={t('prd.valuesOf', { c: t('cnd.ctl.trend') })}><table className="data-table"><caption className="sr-only">{t('cnd.ctl.trend')}</caption><thead><tr><th scope="col">{t('ctl.month')}</th><th scope="col" className="num">{t('cnd.ctl.actual')}</th><th scope="col" className="num">{t('cnd.ctl.cumActual')}</th></tr></thead>
                  <tbody>{d.trend.map((m) => <tr key={m.month}><th scope="row">{m.month}</th><td className="num">{fmtRs(m.actual)}</td><td className="num">{fmtRs(m.cumulative)}</td></tr>)}</tbody></table></Region>
              </details></>}
          </section>
          <nav className="no-print st-row-actions st-tabs" aria-label={t('per.related')}><Link className="st-tab" to={`/site/control-variance?projectId=${projectId}${period ? `&period=${period}` : ''}`} data-testid="ctl-to-variance">{t('cnd.cvr.title')}</Link> <Link className="st-tab" to="/site/control-unallocated">{t('cnd.una.title')}</Link></nav>
        </>
      )}
    </section>
  );
}
