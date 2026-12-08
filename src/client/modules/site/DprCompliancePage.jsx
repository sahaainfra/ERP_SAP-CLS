import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { useT } from '../../platform/i18n/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, Tile, usePageTitle } from '../core/pages/ui.jsx';
import { daysAgo, fmtDate, st, today } from './api.js';
import { checkRange } from './checks.js';
import { AsOf } from '../bd/cls.js';
import { Region, Summary, mineOf, useAddressParams } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../platform/design/Kpi.jsx';

// DPR Compliance (part 14.02, section 7.4): the share of the site days for which the report was sent by the cut-off, the late ones and the missing ones by site; every tile and row opens the reports behind it.
// P392: the window and site in the address; the window checked (both dates, the end not before the start, not after today, at most 93 days) before the server is asked; what is shown said in one line with
// "Read on … at …" (India time) and Refresh; the chart's exact values in the table by site and day; row headers in labelled regions; the reports waiting for approval with their own error and empty state.
export default function DprCompliancePage() {
  const t = useT('site'); usePageTitle(t('dpr.complianceTitle'));
  const [p, setP] = useAddressParams({ from: daysAgo(13), to: today(), siteId: '' });
  const range = checkRange(p); if (!range.to && p.to > today()) range.to = 'notFuture'; const bad = Object.keys(range).length > 0;
  const sitesQ = useQuery({ queryKey: ['site', 'dpr-sites'], queryFn: st.dprSites, retry: false });
  const qs = useMemo(() => new URLSearchParams(Object.entries(p).filter(([, v]) => v)).toString(), [p]);
  const q = useQuery({ queryKey: ['site', 'dpr-compliance', qs], queryFn: () => st.dprCompliance(qs), retry: false, enabled: !bad });
  const wq = useQuery({ queryKey: ['site', 'dpr-waiting'], queryFn: async () => (await api.get('/site/dprs?filter[status]=SUBMITTED&pageSize=10')).data, retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('dpr.complianceTitle')} permission="site.dpr.report" />;
  const c = q.data; const tot = c?.totals; const site = (sitesQ.data ?? []).find((s) => String(s.id) === String(p.siteId));
  const found = bad ? mineOf(t, range) : null;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="dc-h" data-testid="site-dpr-compliance">
      <PageHeader id="dc-h" title={t('dpr.complianceTitle')} />
      <form className="mdm-panel no-print st-params" onSubmit={(e) => e.preventDefault()} aria-label={t('dpr.params')} noValidate>
        <Summary t={t} error={found} fieldOf={{ from: ['dc-from', t('h.from')], to: ['dc-to', t('h.to')] }} fallback="dc-from" testid="dc-check" />
        <div className="form-grid">
          <Field label={t('h.from')} name="from" error={found}><input id="dc-from" type="date" value={p.from} max={p.to || today()} onChange={(e) => setP({ from: e.target.value })} data-testid="dc-from" /></Field>
          <Field label={t('h.to')} name="to" error={found}><input id="dc-to" type="date" value={p.to} max={today()} onChange={(e) => setP({ to: e.target.value })} data-testid="dc-to" /></Field>
          <Field label={t('f.site')} name="siteId"><select id="dc-site" value={p.siteId} onChange={(e) => setP({ siteId: e.target.value })} data-testid="dc-site"><option value="">{t('dpr.allSites')}</option>{(sitesQ.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.projectCode} · {s.code} {s.name}</option>)}</select></Field>
        </div>
      </form>
      <p className="muted" data-testid="dc-showing">{t('dc.showing', { w: t('dr.window', { f: fmtDate(p.from), t: fmtDate(p.to) }), s: site ? `${site.projectCode} · ${site.code}` : t('dpr.allSites') })}</p>
      {q.isPending && !bad && <Skeleton label={t('dpr.complianceTitle')} rows={4} />}
      {q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      {c && !bad && (
        <>
          <AsOf query={q} t={t} testid="dc-asof" />
          <p className="muted">{t('dpr.cutoffIs', { c: c.cutoff })}</p>
          <KpiRow data-testid="dc-tiles">
            <Tile label={t('dpr.tOnTime')} value={tot.onTimePct == null ? '—' : tot.onTimePct} unit={tot.onTimePct == null ? undefined : '%'} status={tot.onTimePct == null ? 'neutral' : tot.onTimePct >= 90 ? 'success' : tot.onTimePct >= 70 ? 'warning' : 'danger'} to="/site/dprs" testId="dc-ontime" hint={t('dpr.ofSiteDays', { n: tot.expected })} />
            <Tile label={t('dpr.tSubmitted')} value={tot.submittedPct == null ? '—' : tot.submittedPct} unit={tot.submittedPct == null ? undefined : '%'} testId="dc-submitted" />
            <Tile label={t('dpr.tLate')} value={tot.late} unit={t('dc.days')} status={tot.late ? 'warning' : 'success'} testId="dc-late" />
            <Tile label={t('dpr.tMissing')} value={tot.missing} unit={t('dc.days')} status={tot.missing ? 'danger' : 'success'} to="/site/dprs" testId="dc-missing" />
            <Tile label={t('dpr.tSameDay')} value={tot.approvedSameDayPct == null ? '—' : tot.approvedSameDayPct} unit={tot.approvedSameDayPct == null ? undefined : '%'} testId="dc-sameday" />
          </KpiRow>
          {tot.expected === 0 ? <p className="muted" data-testid="dc-empty">{t('dpr.complianceEmpty')}</p> : (
            <>
              <Chart type="stacked" data={{ categories: c.byDay.map((d) => d.date.slice(5)), series: [{ name: t('dpr.tOnTime'), values: c.byDay.map((d) => d.onTime) }, { name: t('dpr.tLate'), values: c.byDay.map((d) => d.late) }, { name: t('dpr.tMissing'), values: c.byDay.map((d) => d.missing) }] }} title={t('dpr.chartDays')} exportName="dpr-compliance" />
              <section className="mdm-panel" aria-labelledby="dc-sites-h" data-testid="dc-sites"><h2 id="dc-sites-h">{t('dpr.bySite')}</h2>
                <Region label={t('dpr.bySite')}><table className="data-table"><caption className="sr-only">{t('dpr.bySite')}</caption><thead><tr><th scope="col">{t('f.site')}</th><th scope="col" className="num">{t('dpr.tExpected')}</th><th scope="col" className="num">{t('dpr.tOnTime')}</th><th scope="col" className="num">{t('dpr.tLate')}</th><th scope="col" className="num">{t('dpr.tMissing')}</th><th scope="col">{t('dpr.missingDays')}</th></tr></thead>
                  <tbody>{c.bySite.map((s) => <tr key={s.siteId} data-testid="dc-site-row" data-missing={s.missing}><th scope="row">{s.project} · {s.site} {s.siteName}</th><td className="num">{s.expected}</td><td className="num">{s.onTime}</td><td className="num">{s.late}</td><td className="num">{s.missing}</td><td>{s.missingDates.slice(0, 6).map((d) => <span key={d}><Link to={`/site/dpr-entry?siteId=${s.siteId}&date=${d}`} aria-label={t('dpr.startOf', { s: s.site, d: fmtDate(d) })}>{fmtDate(d)}</Link>{' '}</span>)}{s.missingDates.length > 6 ? `+${s.missingDates.length - 6}` : ''}</td></tr>)}</tbody>
                  <tfoot><tr><th scope="row">{t('f.total')}</th><td className="num" data-testid="dc-total-expected">{tot.expected}</td><td className="num">{tot.onTime}</td><td className="num">{tot.late}</td><td className="num">{tot.missing}</td><td /></tr></tfoot></table></Region>
              </section>
              <section className="mdm-panel" aria-labelledby="dc-days-h" data-testid="dc-days"><h2 id="dc-days-h">{t('dc.byDay')}</h2>
                <Region label={t('dc.byDay')}><table className="data-table"><caption className="sr-only">{t('dc.byDay')}</caption><thead><tr><th scope="col">{t('f.date')}</th><th scope="col" className="num">{t('dpr.tOnTime')}</th><th scope="col" className="num">{t('dpr.tLate')}</th><th scope="col" className="num">{t('dpr.tMissing')}</th></tr></thead>
                  <tbody>{c.byDay.map((d) => <tr key={d.date}><th scope="row">{fmtDate(d.date)}</th><td className="num">{d.onTime}</td><td className="num">{d.late}</td><td className="num">{d.missing}</td></tr>)}</tbody></table></Region>
              </section>
            </>
          )}
        </>
      )}
      <section className="mdm-panel" aria-labelledby="dc-waiting-h" data-testid="dc-waiting"><h2 id="dc-waiting-h">{t('dpr.waiting2')}</h2>
        {wq.isError ? <ErrorState error={wq.error} onRetry={wq.refetch} /> : wq.isPending ? <Skeleton label={t('dpr.waiting2')} rows={2} /> : (wq.data ?? []).length === 0 ? <p className="muted">{t('dpr.noneWaiting')}</p> : <ul>{wq.data.map((d) => <li key={d.id}><Link to={`/site/dprs?id=${d.id}`}>{d.docNo}</Link> · {d.site} · {fmtDate(d.dprDate)}{d.late === 'Late' ? ` · ${t('dpr.lateShort')}` : ''}</li>)}</ul>}
      </section>
    </section>
  );
}
