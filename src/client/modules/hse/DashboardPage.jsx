import { DashboardFilters, RangePresets } from '../../platform/dashboard/DashboardTools.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../site/parts.jsx';
import { fmtDate, hse, qs } from './api.js';
import { ErrorLine, big, today, useRunner } from './HseParts.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import './dashboard.css';
import PageHeader from '../../platform/design/PageHeader.jsx';
import OverviewSwitch from '../../platform/dashboard/OverviewSwitch.jsx';

// HSE Dashboard (part 19.08, FR-01 to FR-03): the lagging and leading indicators with value, target and colour, the safe man-hours counter, the trend by month, the comparison of sites, the exceptions and the monthly report. Every tile opens the list behind it.
const TONE = { green: 'APPROVED', amber: 'RETURNED', red: 'REJECTED', neutral: 'DRAFT' }; const nf = new Intl.NumberFormat('en-IN');
const fmt = (n) => (n == null ? '—' : nf.format(n));
function Trend({ rows, field, label }) {
  const vals = rows.map((m) => m[field]); const max = Math.max(1, ...vals.map((v) => v ?? 0)); const w = 480; const h = 120; const left = 50; const bw = (w - left) / Math.max(1, rows.length);
  return (
    <figure data-testid={`hse-trend-${field}`}><figcaption>{label}</figcaption>
      <svg viewBox={`0 0 ${w} ${h + 18}`} role="img" aria-label={label} style={{ width: '100%', maxWidth: 560, height: 'auto' }}>
        {[0, max / 2, max].map(tick => <line key={tick} x1={left} x2={w} y1={h - tick / max * (h - 12)}
          y2={h - tick / max * (h - 12)} stroke="var(--erp-color-border-subtle)" />)}
        {[0, max].map(tick => <text key={tick} x={left - 4} y={tick ? 12 : h} textAnchor="end" fontSize="12" fill="currentColor">{fmt(tick)}</text>)}
        {rows.map((m, i) => {
          const value = m[field];
          const center = left + (i + 0.5) * bw;
          const height = Math.max(1, Math.round((value / max) * (h - 12)));
          return <g key={m.month}><title>{`${m.month}: ${fmt(value)}`}</title>
            {value == null ? <text x={center} y={h} textAnchor="middle" fill="currentColor">—</text> :
              <rect x={left + i * bw + 3} y={h - height} width={bw - 6} height={height} rx={4} fill="var(--erp-color-brand-primary)" />}
            <text x={center} y={h + 13} fontSize="12" textAnchor="middle" fill="currentColor">{m.month.slice(5)}</text></g>;
        })}
      </svg>
    </figure>
  );
}
function DashboardPageClassic() {
  const t = useT('hse'); const common = useT('common'); usePageTitle(t('kpi.title')); const { error, run, busy } = useRunner(); const search = useSearch();
  const [f, setF] = useState(() => ({ projectId: search.get('projectId') ?? '', siteId: search.get('siteId') ?? '', from: search.get('from') ?? '', to: search.get('to') ?? '' }));
  const [month, setMonth] = useState(today().slice(0, 7));
  const query = qs(f); const q = useQuery({ queryKey: ['hse', 'dashboard', query], queryFn: () => hse.get(`/dashboard${query}`), retry: false, placeholderData: (p) => p });
  const lastFilters = useRef(null);
  useEffect(() => { if (q.data) lastFilters.current = q.data.filters; }, [q.data]);
  if (q.error?.status === 403) return <NoPermission what={t('kpi.title')} permission="hse.dashboard.view" />;
  const d = q.data;
  const ready = Boolean(d && !q.isPlaceholderData && !q.isError);
  const filters = d?.filters ?? lastFilters.current;
  const set = (k, v) => setF((s) => ({ ...s, [k]: v, ...(k === 'projectId' ? { siteId: '' } : {}) }));
  const sites = (filters?.sites ?? []).filter(s => !f.projectId || String(s.projectId) === f.projectId);
  const tile = (k) => (
    <KpiTile key={k.key} kind="safety" label={t(`kpi.t.${k.key}`)} value={k.value == null ? '—' : `${nf.format(k.value)}${k.unit}`} to={k.drill || undefined} testid={`hse-kpi-${k.key}`} valueTestid={`hse-kpi-${k.key}-value`} data-status={k.status}>
      <StatusBadge status={TONE[k.status]} label={t(`kpi.st.${k.status}`)} />
      <span className="muted">{k.target != null ? t('kpi.target', { n: k.target }) : ''}{k.note ? `${k.target != null ? ' · ' : ''}${t(`kpi.note.${k.note.k}`, { n: k.note.n ?? 0, m: k.note.m ?? 0 })}` : ''}</span>
    </KpiTile>
  );
  const report = () => run(() => hse.exportFile(`/dashboard/report${qs({ month, projectId: f.projectId, siteId: f.siteId })}`, `hse-report-${month}.pdf`), null);
  return (
    <section aria-labelledby="hd-h" className="hse-dashboard-page db-detail" data-testid="hse-dashboard"><PageHeader id="hd-h" title={t('kpi.title')} />{ready && <p className="muted" data-testid="hse-dash-period">{t('kpi.period', { from: fmtDate(d.period.from), to: fmtDate(d.period.to), base: nf.format(d.rateBase) })}</p>}
      <ErrorLine error={error} id="hse-error" />
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : !ready ? <Skeleton label={t('kpi.title')} rows={6} /> : <>
      <div className="mdm-panel" data-testid="hse-safe-hours"><h2>{t('kpi.safeTitle')}</h2><strong style={{ fontSize: '2.2rem' }} data-testid="hse-safe-value">{fmt(d.lagging.safe.manHours)}</strong> {t('kpi.hours')}
        <p className="muted">{d.lagging.safe.lastLtiDate ? t('kpi.lastLti', { date: fmtDate(d.lagging.safe.lastLtiDate), days: d.lagging.safe.days }) : t('kpi.noLti')}</p></div>
      <h2>{t('kpi.lagging')}</h2><KpiRow testid="hse-dash-lagging" label={t('kpi.lagging')}>{d.tiles.filter((k) => k.group === 'lagging').map(tile)}</KpiRow>
      <h2>{t('kpi.leading')}</h2><KpiRow testid="hse-dash-leading" label={t('kpi.leading')}>{d.tiles.filter((k) => k.group === 'leading').map(tile)}</KpiRow>
      </>}
      <DashboardFilters>
      <div className="mdm-panel no-print" data-testid="hse-dash-filters"><div className="form-grid">
        <RangePresets from={f.from} to={f.to} onChange={range => setF(prev => ({ ...prev, ...range }))} />
        <Field label={t('project')} name="projectId" error={null}><select value={f.projectId} onChange={(e) => set('projectId', e.target.value)} style={big} data-testid="hse-dash-project"><option value="">{t('kpi.allProjects')}</option>{(filters?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></Field>
        <Field label={t('site')} name="siteId" error={null}><select value={f.siteId} onChange={(e) => set('siteId', e.target.value)} style={big} data-testid="hse-dash-site"><option value="">{t('kpi.allSites')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.code} {s.name}</option>)}</select></Field>
        <Field label={t('cmp.from')} name="from" error={null}><input type="date" value={f.from} onChange={(e) => set('from', e.target.value)} style={big} data-testid="hse-dash-from" /></Field>
        <Field label={t('cmp.to')} name="to" error={null}><input type="date" value={f.to} onChange={(e) => set('to', e.target.value)} style={big} data-testid="hse-dash-to" /></Field></div>
      </div>
      </DashboardFilters>
      {ready && <>
        <div className="actions-row no-print">
          {ready && d.can.export && <button type="button" className="btn" disabled={busy} aria-busy={busy} onClick={() => run(() => hse.exportFile(`/dashboard/export${qs({ ...f, kind: 'kpis' })}`, 'hse-kpis.csv'), null)} data-testid="hse-dash-export">{busy ? common('working') : t('kpi.export')}</button>}
          {ready && d.can.report && <><input type="month" value={month} onChange={(e) => setMonth(e.target.value)} style={big} aria-label={t('kpi.reportMonth')} data-testid="hse-dash-month" />
            <button type="button" className="btn btn-primary" style={{ minHeight: 'var(--erp-target-large)' }} disabled={busy || !month} aria-busy={busy} onClick={report} data-testid="hse-dash-report">{busy ? common('working') : t('kpi.report')}</button></>}</div>
      <div className="mdm-panel" data-testid="hse-dash-trend"><h2>{t('kpi.trend')}</h2><div className="form-grid"><Trend rows={d.trend} field="ltifr" label={t('kpi.t.ltifr')} /><Trend rows={d.trend} field="trir" label={t('kpi.t.trir')} /><Trend rows={d.trend} field="manHours" label={t('kpi.t.manHours')} /></div>
        <div className="table-scroll" role="region" aria-label={t('kpi.trend')} tabIndex={0}><table className="data-table" data-testid="hse-trend-table"><caption>{t('kpi.trend')}</caption><thead><tr><th>{t('kpi.month')}</th><th className="num">{t('kpi.t.manHours')}</th><th className="num">{t('kpi.lti')}</th><th className="num">{t('kpi.t.ltifr')}</th><th className="num">{t('kpi.t.trir')}</th></tr></thead><tbody>{d.trend.map((m) => <tr key={m.month}><td>{m.month}</td><td className="num">{fmt(m.manHours)}</td><td className="num">{m.lti}</td><td className="num">{fmt(m.ltifr)}</td><td className="num">{fmt(m.trir)}</td></tr>)}</tbody></table></div></div>
      <div className="mdm-panel" data-testid="hse-dash-exceptions"><h2>{t('kpi.exceptions')}</h2>{d.exceptions.length === 0 ? <p className="muted">{t('kpi.noExceptions')}</p> : <ul>{d.exceptions.map((e) => <li key={e.key} data-testid="hse-dash-exception" data-tone={e.tone}><Link to={e.drill}>{t(`kpi.exc.${e.key}`, { n: e.count })}</Link></li>)}</ul>}
        <p data-testid="hse-dash-pending">{t('kpi.pending', { n: d.pending })} <Link to="/approvals">{t('kpi.approvals')}</Link></p></div>
      <div className="table-scroll" role="region" aria-label={t('kpi.sites')} tabIndex={0}><table className="data-table" data-testid="hse-dash-sites"><caption>{t('kpi.sites')}</caption><thead><tr><th>{t('site')}</th><th>{t('project')}</th><th className="num">{t('kpi.t.manHours')}</th><th className="num">{t('kpi.lti')}</th><th className="num">{t('kpi.t.ltifr')}</th><th className="num">{t('kpi.t.trir')}</th><th className="num">{t('kpi.openObs')}</th><th className="num">{t('kpi.permits')}</th></tr></thead>
        <tbody>{d.sites.map((s) => <tr key={s.siteId} data-testid="hse-dash-site-row"><td><Link to={s.drill}>{s.site} {s.siteName}</Link></td><td>{s.project}</td><td className="num">{fmt(s.manHours)}</td><td className="num">{s.lti}</td><td className="num">{fmt(s.ltifr)}</td><td className="num">{fmt(s.trir)}</td><td className="num">{s.openObservations}</td><td className="num">{s.activePermits}</td></tr>)}</tbody></table></div>
      </>}
    </section>
  );
}

/** With ff.ui.p16605 the overview page of cards (part 166.5), else the page as it was. */
export default function DashboardPage() {
  return <OverviewSwitch code="ov-hse" heading="HSE Dashboard" intro="Lagging and leading safety indicators for the project, site and period you choose, from the HSE KPI service." Classic={DashboardPageClassic} />;
}
