import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { CAUSES, RESPONSIBILITIES, fetchPlanFile, fmtDate, pl } from './api.js';
import { checkWindow } from './checks.js';
import { useSearch } from './parts.jsx';
import { AsOf, FormSummary, useAct, writeParam } from '../bd/cls.js';
import './plan-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Delay Summary (part 13.05, FR-05): the delays by cause and responsibility, in delay days and in impact on completion (the shift found by each delay's time-impact analysis), with the excusable and
// compensable totals the claims (21.06) start from. A cell opens the delays behind it. Every figure comes from the server.
// P383: the project, status, window and the opened cell in the address (a reload, a shared link and Back return to the same figures); read in India time with Refresh; a window ending before it starts
// said in a summary linked to the date and not sent (it was sent and the server's refusal shown as a failed page); the totals first (the decision figures on a phone); the chart a list of labelled bars
// with each figure written beside it (it drew past the phone's edge); the matrix kept a table on a phone with the cause as the row header; "no delay" said apart from a zero; the exports saying they are
// working and what went wrong; 44 px targets. The classification (excusable, compensable), the delay days and the impact on completion stay the server's.
const P0 = { projectId: '', status: 'APPROVED', from: '', to: '' };
const STATUSES = ['APPROVED', 'SUBMITTED', 'DRAFT', 'all'];
const fromAddress = (sp) => {
  const p = Object.fromEntries(Object.entries(P0).map(([k, v]) => [k, sp.get(k) ?? v]));
  if (!STATUSES.includes(p.status)) p.status = 'APPROVED';
  return p;
};
const drillOf = (sp) => { const c = sp.get('cause'); const r = sp.get('responsibility'); return c || r ? { ...(CAUSES.includes(c) ? { cause: c } : {}), ...(RESPONSIBILITIES.includes(r) ? { responsibility: r } : {}) } : null; };

export default function DelaySummaryPage() {
  const t = useT('plan');
  usePageTitle(t('ds.title'));
  const sp = useSearch();
  const [p, setP0] = useState(() => fromAddress(sp)); const [drill, setDrill0] = useState(() => drillOf(sp)); const act = useAct('plan'); const { busy, note } = act;
  const bad = checkWindow(p.from, p.to); const ok = Object.keys(bad).length === 0;
  const [good, setGood] = useState(() => (ok ? p : P0));
  const setP = (x) => { setP0(x); for (const k of Object.keys(P0)) writeParam(k, x[k], P0[k]); if (!Object.keys(checkWindow(x.from, x.to)).length) setGood(x); };
  const setDrill = (x) => { setDrill0(x); writeParam('cause', x?.cause ?? '', ''); writeParam('responsibility', x?.responsibility ?? '', ''); };
  const pq = useQuery({ queryKey: ['plan', 'projects'], queryFn: pl.projects, retry: false });
  const qs = new URLSearchParams(Object.entries(good).filter(([, v]) => v)).toString(); const dqs = drill ? `${qs}&${new URLSearchParams(drill)}` : null;
  const q = useQuery({ queryKey: ['plan', 'delay-summary', qs], queryFn: () => pl.delaySummary(qs), retry: false, placeholderData: (x) => x });
  const dq = useQuery({ queryKey: ['plan', 'delay-summary', dqs], queryFn: () => pl.delaySummary(dqs), enabled: Boolean(dqs), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('ds.title')} permission="plan.delay.view" />;
  const s = q.data; const cell = (c, r) => s?.cells.find((x) => x.cause === c && x.responsibility === r);
  const max = Math.max(1, ...(s?.byResponsibility ?? []).map((x) => x.impactDays));
  const said = ok ? act.error : { form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, t(`check.${v}`)])) };
  const items = Object.entries(said?.fields ?? {}).map(([k, m]) => [k === 'to' ? 'ds-to' : k === 'from' ? 'ds-from' : 'ds-export-xlsx', k === 'to' ? t('h.to') : k === 'from' ? t('h.from') : t('ds.export'), m]);
  const exportAs = (f) => act.run(`export-${f}`, () => fetchPlanFile(`/delays/summary/export?${qs}${qs ? '&' : ''}format=${f}`, { name: `delay-summary.${f}`, t }), t('ds.exported', { f: f.toUpperCase() }));
  const drillTitle = drill ? [drill.cause && t(`dc.${drill.cause}`), drill.responsibility && t(`dr.${drill.responsibility}`)].filter(Boolean).join(' · ') : '';
  return (
    <section aria-labelledby="ds-h" data-testid="plan-delay-summary" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="ds-h" title={t('ds.title')} />
      <form className="mdm-panel no-print pl-params" onSubmit={(e) => e.preventDefault()} aria-label={t('pr.params')} noValidate>
        <div className="form-grid">
          <Field label={t('f.project')} name="projectId"><select id="ds-project" value={p.projectId} onChange={(e) => { setP({ ...p, projectId: e.target.value }); setDrill(null); }} data-testid="ds-project"><option value="">{t('ds.allProjects')}</option>{(pq.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></Field>
          <Field label={t('f.status')} name="status"><select id="ds-status" value={p.status} onChange={(e) => { setP({ ...p, status: e.target.value }); setDrill(null); }} data-testid="ds-status">{STATUSES.map((k) => <option key={k} value={k}>{t(`ds.st.${k}`)}</option>)}</select></Field>
          <Field label={t('h.from')} name="from"><input id="ds-from" type="date" value={p.from} aria-invalid={Boolean(bad.from)} onChange={(e) => { setP({ ...p, from: e.target.value }); setDrill(null); }} data-testid="ds-from" /></Field>
          <Field label={t('h.to')} name="to"><input id="ds-to" type="date" value={p.to} aria-invalid={Boolean(bad.to)} onChange={(e) => { setP({ ...p, to: e.target.value }); setDrill(null); }} data-testid="ds-to" /></Field>
        </div>
        <FormSummary title={said?.form ?? ''} items={items} correlationId={said?.correlationId} correlationLabel={t('cls.correlationId')} testid="ds-error" />
        {s?.can.export && <div className="actions">{['xlsx', 'pdf', 'csv'].map((f) => <button key={f} type="button" className="btn" disabled={Boolean(busy) || !ok} aria-busy={busy === `export-${f}`} onClick={() => exportAs(f)} data-testid={`ds-export-${f}`}>{busy === `export-${f}` ? t('cls.working') : t('var.export', { f: f.toUpperCase() })}</button>)}</div>}
        {note && <p className="mdm-banner" role="status" data-testid="ds-note">{note}</p>}
      </form>
      {q.isPending && <Skeleton label={t('ds.title')} rows={5} />}
      {q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      {s && (
        <>
          <AsOf query={q} t={t} testid="ds-asof" />
          <dl className="kv" data-testid="ds-totals" aria-label={t('ds.totals')}>
            <div><dt>{t('ds.delays')}</dt><dd data-testid="ds-count">{s.totals.count}</dd></div><div><dt>{t('ds.excusable')}</dt><dd data-testid="ds-excusable">{s.totals.excusable}</dd></div><div><dt>{t('ds.compensable')}</dt><dd data-testid="ds-compensable">{s.totals.compensable}</dd></div>
            <div><dt>{t('ds.nonExcusable')}</dt><dd data-testid="ds-non">{s.totals.nonExcusable}</dd></div><div><dt>{t('dl.impact')}</dt><dd data-testid="ds-impact">{s.totals.impactDays}</dd></div><div><dt>{t('dl.delayDays')}</dt><dd data-testid="ds-days">{s.totals.delayDays}</dd></div>
          </dl>
          {s.totals.count === 0 ? <p className="muted hr-links" role="status" data-testid="ds-empty">{t('ds.empty')} <Link to="/plan/delays">{t('dl.title')}</Link></p> : (
            <>
              <h2 id="ds-chart-h">{t('ds.byResp')}</h2>
              <ul className="pl-hbars" aria-labelledby="ds-chart-h" data-testid="ds-chart">
                {s.byResponsibility.map((r) => <li key={r.code} data-testid="ds-bar"><span className="pl-hbar-label">{t(`dr.${r.code}`)}</span><span role="img" aria-label={t('ds.barOf', { r: t(`dr.${r.code}`), n: r.impactDays, d: r.delayDays })} className="pl-bar pl-hbar"><span className="pl-bar-fill" style={{ '--pl-share': `${(100 * r.impactDays) / max}%` }} /></span><span>{t('ds.barText', { n: r.impactDays, d: r.delayDays })}</span></li>)}
              </ul>
              <div className="table-scroll" role="region" aria-label={t('ds.matrix')} tabIndex={0} data-no-cards=""><table className="data-table" data-testid="ds-matrix"><caption>{t('ds.matrix')}</caption>
                <thead><tr><th scope="col">{t('dl.cause')}</th>{RESPONSIBILITIES.map((r) => <th key={r} scope="col" className="num">{t(`dr.${r}`)}</th>)}<th scope="col" className="num">{t('f.total')}</th></tr></thead>
                <tbody>{CAUSES.filter((c) => s.byCause.some((x) => x.code === c)).map((c) => { const bc = s.byCause.find((x) => x.code === c); return <tr key={c} data-testid="ds-row"><th scope="row">{t(`dc.${c}`)}</th>{RESPONSIBILITIES.map((r) => { const x = cell(c, r); return <td key={r} className="num">{x ? <button type="button" className="btn btn-link" onClick={() => setDrill({ cause: c, responsibility: r })} aria-pressed={drill?.cause === c && drill?.responsibility === r} data-testid="ds-cell" aria-label={t('ds.open', { c: t(`dc.${c}`), r: t(`dr.${r}`) })}>{x.impactDays} / {x.delayDays} ({x.count})</button> : <span aria-label={t('ds.noneHere')}>—</span>}</td>; })}<td className="num">{bc ? `${bc.impactDays} / ${bc.delayDays} (${bc.count})` : '—'}</td></tr>; })}</tbody>
                <tfoot><tr><th scope="row">{t('f.total')}</th>{s.byResponsibility.map((r) => <td key={r.code} className="num">{r.count ? <button type="button" className="btn btn-link" onClick={() => setDrill({ responsibility: r.code })} aria-pressed={!drill?.cause && drill?.responsibility === r.code} aria-label={t('ds.openResp', { r: t(`dr.${r.code}`) })} data-testid="ds-resp-total">{r.impactDays} / {r.delayDays} ({r.count})</button> : '0 / 0 (0)'}</td>)}<td className="num">{s.totals.impactDays} / {s.totals.delayDays} ({s.totals.count})</td></tr></tfoot>
              </table></div>
              <p className="muted">{t('ds.legend')}</p>
            </>
          )}
          {drill && (
            <section className="mdm-panel" aria-labelledby="ds-drill-h" data-testid="ds-drill">
              <h2 id="ds-drill-h">{drillTitle}</h2>
              {dq.isPending ? <Skeleton label={t('ds.title')} rows={2} /> : dq.isError ? <ErrorState error={dq.error} onRetry={dq.refetch} /> : (dq.data?.drill ?? []).length === 0 ? <p className="muted" data-testid="ds-drill-none">{t('ds.empty')}</p> : (
                <div className="table-scroll" role="region" aria-label={drillTitle} tabIndex={0}><table className="data-table"><caption className="sr-only">{drillTitle}</caption><thead><tr><th scope="col">{t('dl.docNo')}</th><th scope="col">{t('dl.event')}</th><th scope="col">{t('f.project')}</th><th scope="col">{t('h.from')}</th><th scope="col">{t('h.to')}</th><th scope="col" className="num">{t('dl.delayDays')}</th><th scope="col" className="num">{t('dl.impact')}</th></tr></thead>
                  <tbody>{(dq.data?.drill ?? []).map((x) => <tr key={x.id} data-testid="ds-drill-row"><th scope="row"><Link to={`/plan/delays?id=${x.id}`}>{x.docNo}</Link></th><td>{x.title}</td><td>{x.project}</td><td>{fmtDate(x.startDate)}</td><td>{fmtDate(x.endDate)}</td><td className="num">{x.delayDays}</td><td className="num">{x.impactDays ?? '—'}</td></tr>)}</tbody></table></div>
              )}
              <button type="button" className="btn" onClick={() => setDrill(null)} data-testid="ds-drill-close">{t('con.close')}</button>
            </section>
          )}
        </>
      )}
    </section>
  );
}
