import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, Tile, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { fetchSiteFile, fmtDate, fmtQty, st, today } from './api.js';
import { checkRange } from './checks.js';
import { AsOf, useAct } from '../bd/cls.js';
import { Region, Summary, mineOf, useAddressParams } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../platform/design/Kpi.jsx';

// Daily Site Report, Weekly and Monthly Progress Report (part 14.02, FR-07): the approved daily progress reports of the period and sites chosen, added up: the work by activity, the labour by trade, the materials,
// the equipment, the weather, the hindrances and the safety and quality notes, with the report of every site and day behind them. Every figure is that of the approved reports.
// P391: the period, day, window and site in the address; a window checked (both dates, the end not before the start, at most 93 days) before the server is asked; what is shown said in one line with
// "Read on … at …" (India time) and Refresh; the exports with a working label that say what went wrong; the tables with row headers in labelled regions; units on every quantity. The figures stay the server's.
const PERIODS = ['DAY', 'WEEK', 'MONTH', 'RANGE'];
const FORMATS = ['xlsx', 'pdf', 'csv'];
export default function DprReportPage() {
  const t = useT('site'); usePageTitle(t('dpr.reportTitle'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const [p, setP] = useAddressParams({ period: 'DAY', date: today(), from: today(), to: today(), siteId: '' });
  const range = p.period === 'RANGE' ? checkRange(p) : {}; const bad = Object.keys(range).length > 0;
  const sitesQ = useQuery({ queryKey: ['site', 'dpr-sites'], queryFn: st.dprSites, retry: false });
  const qs = useMemo(() => new URLSearchParams(Object.entries({ period: p.period, ...(p.period === 'RANGE' ? { from: p.from, to: p.to } : { date: p.date }), siteId: p.siteId }).filter(([, v]) => v)).toString(), [p]);
  const q = useQuery({ queryKey: ['site', 'dpr-report', qs], queryFn: () => st.dprReport(qs), retry: false, enabled: !bad });
  const act = useAct('site'); const { busy, error, note } = act;
  const r = q.data; const byDate = useMemo(() => { const m = new Map(); for (const d of r?.days ?? []) m.set(d.date, (m.get(d.date) ?? 0) + (d.manDays ?? 0)); return [...m.entries()].sort(); }, [r]);
  if (q.error?.status === 403) return <NoPermission what={t('dpr.reportTitle')} permission="site.dpr.report" />;
  const site = (sitesQ.data ?? []).find((s) => String(s.id) === String(p.siteId));
  const when = p.period === 'RANGE' ? t('dr.window', { f: fmtDate(p.from), t: fmtDate(p.to) }) : fmtDate(p.date);
  const exp = (f) => act.run(f, () => fetchSiteFile(`/dprs/report/export?${qs}&format=${f}`, { name: `progress-report.${f}`, t }), t('dr.downloaded', { f: f.toUpperCase() }));
  const fieldOf = { from: ['dr-from', t('h.from')], to: ['dr-to', t('h.to')] };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="dr-h" data-testid="site-dpr-report">
      <PageHeader id="dr-h" title={t('dpr.reportTitle')} />
      <form className="mdm-panel no-print st-params" onSubmit={(e) => e.preventDefault()} aria-label={t('dpr.params')} noValidate>
        <Summary t={t} error={bad ? mineOf(t, range) : null} fieldOf={fieldOf} fallback="dr-from" testid="dr-check" />
        <div className="form-grid">
          <Field label={t('dpr.period')} name="period"><select id="dr-period" value={p.period} onChange={(e) => setP({ period: e.target.value })} data-testid="dr-period">{PERIODS.map((k) => <option key={k} value={k}>{t(`dpr.per.${k}`)}</option>)}</select></Field>
          {p.period === 'RANGE' ? <>
            <Field label={t('h.from')} name="from" error={bad ? mineOf(t, range) : null}><input id="dr-from" type="date" value={p.from} aria-invalid={Boolean(range.from)} onChange={(e) => setP({ from: e.target.value })} data-testid="dr-from" /></Field>
            <Field label={t('h.to')} name="to" error={bad ? mineOf(t, range) : null}><input id="dr-to" type="date" value={p.to} aria-invalid={Boolean(range.to)} onChange={(e) => setP({ to: e.target.value })} data-testid="dr-to" /></Field>
          </> : <Field label={t('f.date')} name="date"><input id="dr-date" type="date" value={p.date} onChange={(e) => e.target.value && setP({ date: e.target.value })} data-testid="dr-date" /></Field>}
          <Field label={t('f.site')} name="siteId"><select id="dr-site" value={p.siteId} onChange={(e) => setP({ siteId: e.target.value })} data-testid="dr-site"><option value="">{t('dpr.allSites')}</option>{(sitesQ.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.projectCode} · {s.code} {s.name}</option>)}</select></Field>
        </div>
        <Summary t={t} error={error} fieldOf={{}} fallback="dr-actions" testid="dr-file-error" />
        {note && <p className="muted" role="status" data-testid="dr-file-note">{note}</p>}
        <div className="actions st-row-actions" id="dr-actions">
          {perms.includes('site.dpr.export') && FORMATS.map((f) => <button key={f} type="button" className="btn" disabled={Boolean(busy) || bad || !r} aria-busy={busy === f} onClick={() => exp(f)} data-testid={`dr-export-${f}`}>{busy === f ? t('cls.working') : t('dpr.export', { f: f.toUpperCase() })}</button>)}
          <button type="button" className="btn" disabled={!r} onClick={() => window.print()} data-testid="dr-print">{t('act.print')}</button>
        </div>
      </form>
      <p className="muted" data-testid="dr-showing">{t('dr.showing', { p: t(`dpr.per.${p.period}`), w: when, s: site ? `${site.projectCode} · ${site.code}` : t('dpr.allSites') })}</p>
      {q.isPending && !bad && <Skeleton label={t('dpr.reportTitle')} rows={5} />}
      {q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      {r && !bad && (
        <>
          <h2 data-testid="dr-label">{t(`dpr.per.${r.period.kind}`)} · {r.period.from === r.period.to ? fmtDate(r.period.from) : t('dr.window', { f: fmtDate(r.period.from), t: fmtDate(r.period.to) })}</h2>
          <AsOf query={q} t={t} testid="dr-asof" />
          <KpiRow data-testid="dr-tiles">
            <Tile label={t('dpr.tReports')} value={r.counts.dprs} testId="dr-count" /><Tile label={t('dpr.tSiteDays')} value={r.counts.siteDays} testId="dr-sitedays" /><Tile label={t('dpr.tManDays')} value={fmtQty(r.totals.manDays)} unit={t('dr.manDaysUnit')} testId="dr-mandays" />
            <Tile label={t('dpr.tLate')} value={r.counts.late} status={r.counts.late ? 'warning' : 'success'} testId="dr-late" /><Tile label={t('dpr.tPending')} value={r.counts.pendingApproval} status={r.counts.pendingApproval ? 'warning' : 'neutral'} testId="dr-pending" /><Tile label={t('dpr.tHindrances')} value={r.totals.hindrances} status={r.totals.hindrances ? 'warning' : 'success'} testId="dr-hindrances" />
          </KpiRow>
          {r.reconciliation && <section className="mdm-panel" aria-labelledby="recon-title" data-testid="dr-recon">
            <h2 id="recon-title">{t('recon.title')}</h2>
            {r.reconciliation.length === 0 ? <p>{t('recon.empty')}</p> : <Region label={t('recon.title')}>
              <table className="data-table"><caption className="sr-only">{t('recon.title')}</caption>
                <thead><tr>{['f.site', 'dpr.contractor', 'recon.attendance', 'recon.reported', 'recon.delta'].map((key, i) => <th scope="col" key={key} className={i > 1 ? 'num' : undefined}>{t(key)}</th>)}</tr></thead>
                <tbody>{r.reconciliation.map((row) => <tr key={`${row.siteId}-${row.contractorId}`}><th scope="row">{row.site}</th><td>{row.contractor ?? '—'}</td><td className="num">{row.attendance}</td><td className="num">{row.reported}</td><td className="num">{row.difference}</td></tr>)}</tbody>
              </table>
            </Region>}
          </section>}
          {r.counts.dprs === 0 ? <p className="muted" data-testid="dr-empty">{t('dpr.reportEmpty')} <Link to="/site/dprs">{t('dpr.register')}</Link></p> : (
            <>
              {byDate.length > 1 && <Chart type="bar" data={{ categories: byDate.map(([d]) => d.slice(5)), series: [{ name: t('dpr.tManDays'), values: byDate.map(([, v]) => v) }] }} title={t('dpr.chartManDays')} exportName="dpr-man-days" />}
              <section className="mdm-panel" aria-labelledby="dr-work-h" data-testid="dr-work"><h2 id="dr-work-h">{t('dpr.s.work')}</h2>
                {r.work.length === 0 ? <p className="muted">{t('dpr.noWork')}</p> : <Region label={t('dpr.s.work')}><table className="data-table"><caption className="sr-only">{t('dpr.s.work')}</caption><thead><tr><th scope="col">{t('wa.activity')}</th><th scope="col" className="num">{t('wa.qtyShort')}</th><th scope="col" className="num">{t('dpr.authorised')}</th><th scope="col" className="num">{t('dpr.pctWa')}</th><th scope="col">{t('f.site')}</th></tr></thead><tbody>{r.work.map((w) => <tr key={`${w.activityId}${w.uom}`} data-testid="dr-work-row"><th scope="row">{w.activity}</th><td className="num">{fmtQty(w.qty)} {w.uom ?? ''}</td><td className="num">{fmtQty(w.plannedQty)} {w.uom ?? ''}</td><td className="num">{w.pctOfPlan ?? '—'} %{w.overWa ? ` · ${w.overWa} ${t('dpr.overWa')}` : ''}</td><td>{w.sites.join(', ')}</td></tr>)}</tbody></table></Region>}
              </section>
              <section className="mdm-panel" aria-labelledby="dr-labour-h" data-testid="dr-labour"><h2 id="dr-labour-h">{t('dpr.s.labour')}</h2>
                <Region label={t('dpr.s.labour')}><table className="data-table"><caption className="sr-only">{t('dpr.s.labour')}</caption><thead><tr><th scope="col">{t('dpr.trade')}</th><th scope="col">{t('dpr.category')}</th><th scope="col">{t('dpr.contractor')}</th><th scope="col" className="num">{t('dpr.manDays')}</th><th scope="col" className="num">{t('dpr.ot')}</th><th scope="col" className="num">{t('dpr.flagged')}</th></tr></thead><tbody>{r.labour.map((l, i) => <tr key={i} data-testid="dr-labour-row"><th scope="row">{l.trade}</th><td>{l.categoryLabel}</td><td>{l.contractor ?? '—'}</td><td className="num">{fmtQty(l.manDays)}</td><td className="num">{fmtQty(l.otHours)}</td><td className="num">{l.flagged}</td></tr>)}</tbody><tfoot><tr><th scope="row" colSpan={3}>{t('f.total')}</th><td className="num" data-testid="dr-labour-total">{fmtQty(r.totals.manDays)}</td><td colSpan={2} /></tr></tfoot></table></Region>
              </section>
              {r.materials.length > 0 && <section className="mdm-panel" aria-labelledby="dr-mat-h"><h2 id="dr-mat-h">{t('dpr.s.materials')}</h2><Region label={t('dpr.s.materials')}><table className="data-table"><caption className="sr-only">{t('dpr.s.materials')}</caption><thead><tr><th scope="col">{t('dpr.item')}</th><th scope="col" className="num">{t('wa.qtyShort')}</th></tr></thead><tbody>{r.materials.map((m, i) => <tr key={i}><th scope="row">{m.item}</th><td className="num">{fmtQty(m.qty)} {m.uom ?? ''}</td></tr>)}</tbody></table></Region></section>}
              {r.equipment.length > 0 && <section className="mdm-panel" aria-labelledby="dr-eq-h"><h2 id="dr-eq-h">{t('dpr.s.equipment')}</h2><Region label={t('dpr.s.equipment')}><table className="data-table"><caption className="sr-only">{t('dpr.s.equipment')}</caption><thead><tr><th scope="col">{t('dpr.equipment')}</th><th scope="col" className="num">{t('dpr.hWorked')}</th><th scope="col" className="num">{t('dpr.hIdle')}</th><th scope="col" className="num">{t('dpr.hBreakdown')}</th></tr></thead><tbody>{r.equipment.map((e, i) => <tr key={i}><th scope="row">{e.label}</th><td className="num">{fmtQty(e.hoursWorked)}</td><td className="num">{fmtQty(e.hoursIdle)}</td><td className="num">{fmtQty(e.hoursBreakdown)}</td></tr>)}</tbody></table></Region></section>}
              {r.weather.length > 0 && <section className="mdm-panel" aria-labelledby="dr-wx-h" data-testid="dr-weather"><h2 id="dr-wx-h">{t('dpr.weather')}</h2><ul>{r.weather.map((w, i) => <li key={i}>{w.weather}: {w.days} {t('dpr.days')}, {fmtQty(w.rainMm)}{' '}{t('dprReport.mm')}</li>)}</ul></section>}
              {r.notes.length > 0 && <section className="mdm-panel" aria-labelledby="dr-notes-h" data-testid="dr-notes"><h2 id="dr-notes-h">{t('dpr.s.notes')}</h2><ul>{r.notes.map((n, i) => <li key={i}><strong>{t(`dpr.n.${n.type}`)}</strong> · {fmtDate(n.date)} · {n.site}: {n.text}</li>)}</ul></section>}
              <section className="mdm-panel" aria-labelledby="dr-days-h" data-testid="dr-days"><h2 id="dr-days-h">{t('dpr.reportsOf')}</h2><Region label={t('dpr.reportsOf')}><table className="data-table"><caption className="sr-only">{t('dpr.reportsOf')}</caption><thead><tr><th scope="col">{t('dpr.title')}</th><th scope="col">{t('f.date')}</th><th scope="col">{t('f.site')}</th><th scope="col">{t('wa.supervisor')}</th><th scope="col" className="num">{t('dpr.manDays')}</th><th scope="col" className="num">{t('dpr.workLines')}</th><th scope="col">{t('dpr.weather')}</th><th scope="col">{t('dr.marks')}</th></tr></thead><tbody>{r.days.map((d) => <tr key={d.dprId} data-testid="dr-day-row"><th scope="row"><Link to={`/site/dprs?id=${d.dprId}`}>{d.docNo}</Link></th><td>{fmtDate(d.date)}</td><td>{d.project} · {d.site}</td><td>{d.supervisor}</td><td className="num">{fmtQty(d.manDays)}</td><td className="num">{d.workLines}</td><td>{d.weather ?? '—'}</td><td>{d.late ? t('dpr.lateShort') : ''}{d.flagged ? ` ${t('dpr.flagged')}` : ''}</td></tr>)}</tbody></table></Region></section>
            </>
          )}
        </>
      )}
    </section>
  );
}
