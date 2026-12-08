import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { fmtDate, fmtRs, ri } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { Region, mineOf, useAddressParams } from '../site/records-parts.jsx';
import { checkCorrection } from './proc-checks.js';
import { Act, Related, Said } from './proc-parts.jsx';

// Rate intelligence (part 15.09, FR-03, FR-04): the benchmark of each material (the median landed rate per base unit of the recent observations, outliers left out), its change against last month, volatility, the monthly trend and the external price indices.
// An observation is never edited: a wrong one is corrected by a new one that replaces it.
// P437: the region and the item whose trend is shown are kept in the address, and the history list keeps its search, sort and page, so a reload or Back from an observation shows the same view; the
// page says when it was read and which region it shows; the tiles count the items in the table (its foot says how many rows) and the observations and outliers the server counted; each item is the
// row header and says when it has too few observations; the trend's months have the month as the row header and the same figures as the bars. A correction is checked first (a rate above zero with 2
// decimals, the reason 5 to 1000), asked before it replaces the observation, and what was typed is kept when the server refuses. The benchmark, outliers and corrections stay the server's.
const rs = (paise) => (paise == null ? '—' : fmtRs(paise / 100));

function Trend({ t, itemId, region }) {
  const q = useQuery({ queryKey: ['proc', 'rate-series', itemId, region], queryFn: () => ri.series(itemId, region || null, 12), retry: false });
  if (q.isPending) return <Skeleton label={t('i.trend')} rows={2} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const W = 44; const H = 100; const max = Math.max(1, ...d.points.map((p) => p.max ?? 0));
  return (
    <section className="mdm-panel" aria-labelledby="ri-trend-h" data-testid="ri-trend"><h2 id="ri-trend-h">{d.item.code} {d.item.name} <span className="muted">({t('i.perUnit', { u: d.item.uom })})</span></h2>
      {d.points.length === 0 ? <p className="muted" data-testid="ri-trend-none">{t('i.noPoints')}</p> : <figure style={{ margin: 0, maxInlineSize: `${Math.max(14, d.points.length * 3.5)}rem` }}><figcaption className="muted">{t('i.trendHelp')}</figcaption>
        <svg role="img" aria-label={`${t('i.trend')}: ${d.points.map((p) => `${p.month} ${rs(p.avg)}`).join(', ')}`} viewBox={`0 0 ${d.points.length * W + 10} ${H + 28}`} style={{ inlineSize: '100%', blockSize: 'auto' }}>
          {d.points.map((p, i) => { const x = 8 + i * W; const y = (v) => H - Math.round((v / max) * H); return <g key={p.month}><rect x={x} y={y(p.max)} width={W - 10} height={Math.max(2, y(p.min) - y(p.max))} fill="var(--erp-color-status-info-bg)" stroke="var(--erp-color-status-info-solid)" /><line x1={x} x2={x + W - 10} y1={y(p.avg)} y2={y(p.avg)} stroke="var(--erp-color-status-info-solid)" strokeWidth="2" /><text x={x + (W - 10) / 2} y={H + 14} textAnchor="middle" fontSize="9" fill="currentColor">{p.month.slice(2)}</text></g>; })}
        </svg></figure>}
      <Region label={t('i.byMonth')} testid="ri-months-region"><table className="data-table" data-testid="ri-months"><caption>{t('i.byMonth')}</caption><thead><tr><th scope="col">{t('i.month')}</th><th scope="col" className="num">{t('i.count')}</th><th scope="col" className="num">{t('i.min')}</th><th scope="col" className="num">{t('i.avg')}</th><th scope="col" className="num">{t('i.max')}</th><th scope="col" className="num">{t('i.volatility')}</th></tr></thead>
        <tbody>{d.points.length === 0 ? <tr><td colSpan={6} className="muted">{t('i.noPoints')}</td></tr> : d.points.map((p) => <tr key={p.month} data-testid="ri-month"><th scope="row">{p.month}</th><td className="num">{p.count}</td><td className="num">{rs(p.min)}</td><td className="num">{rs(p.avg)}</td><td className="num">{rs(p.max)}</td><td className="num">{p.volatilityPct == null ? '—' : `${p.volatilityPct}%`}</td></tr>)}</tbody>
        {d.points.length > 0 && <tfoot><tr><th scope="row">{t('cls.total')}</th><td className="num" data-testid="ri-months-count">{d.points.reduce((s, p) => s + Number(p.count ?? 0), 0)}</td><td colSpan={4} /></tr></tfoot>}</table></Region>
      {d.indices.length > 0 && <p data-testid="ri-index-line">{t('i.index')} {d.indexGroup}: {d.indices.map((x) => `${x.period} ${x.value}`).join(' · ')}</p>}
      {d.outliers > 0 && <p className="muted" data-testid="ri-trend-outliers">{t('i.outliersNote', { n: d.outliers })}</p>}
    </section>
  );
}

function Observation({ t, id }) {
  const q = useQuery({ queryKey: ['proc', 'rate-obs', id], queryFn: () => ri.obs(id), retry: false }); const sq = useSession(); const can = (sq.data?.permissions ?? []).includes('proc.rate_intel.survey');
  const act = useAct('proc'); const [f, setF] = useState({ rate: '', reason: '' });
  usePageTitle(t('i.obsTitle'));
  if (q.error?.status === 403) return <NoPermission what={t('i.obsTitle')} permission="proc.rate_intel.view" />;
  if (q.isPending) return <Skeleton label={t('i.obsTitle')} rows={3} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const o = q.data;
  const correct = async () => {
    const found = checkCorrection(f); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (!act.ask(t('i.correctAsk', { r: rs(o.rate), n: fmtRs(Number(f.rate)) }))) return;
    const x = await act.run('correct', () => ri.correct(o.id, { rate: Number(f.rate), reason: f.reason.trim() }), t('i.corrected'));
    if (x?.id) navigateTo(`/proc/rate-intelligence?obs=${x.id}`);
  };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ro-h" data-testid="ri-obs"><PageHeader id="ro-h" title={<>{o.itemCode} {o.item} <StatusBadge status={o.outlier ? 'REJECTED' : 'APPROVED'} label={o.outlier ? t('i.outlier') : t('i.counted')} />{o.replacedBy && <> <StatusBadge status="CANCELLED" label={t('i.replaced')} /></>}</>} />
      <Related t={t} links={[{ to: '/proc/rate-intelligence', text: t('x.back'), testid: 'ro-back' }, { to: `/proc/rate-intelligence?obs=${o.replacedBy}`, text: t('i.seeCorrection'), testid: 'ro-correction', show: Boolean(o.replacedBy) }, { to: `/proc/rate-intelligence?obs=${o.supersedesId}`, text: `#${o.supersedesId}`, testid: 'ro-original', show: Boolean(o.supersedesId) }]} />
      <AsOf query={q} t={t} testid="ro-asof" />
      <dl className="kv"><div><dt>{t('i.date')}</dt><dd>{fmtDate(o.date)}</dd></div><div><dt>{t('i.source')}</dt><dd>{o.sourceLabel}</dd></div><div><dt>{t('i.region')}</dt><dd>{o.region}</dd></div><div><dt>{t('x.vendor')}</dt><dd>{o.vendor ?? '—'}</dd></div><div><dt>{t('i.recorded')}</dt><dd>{rs(o.rate)} / {o.uom}</dd></div><div><dt>{t('i.landed')}</dt><dd data-testid="ri-obs-landed">{rs(o.baseLandedRate)} / {o.baseUom}</dd></div><div><dt>{t('i.basis')}</dt><dd>{t(`i.b.${o.basis}`)}</dd></div></dl>
      {o.outlierReason && <p className="mdm-banner" role="status" data-testid="ri-obs-outlier">{o.outlierReason}</p>}{o.correctionReason && <p className="pr-text">{t('i.correctionOf')} #{o.supersedesId}: {o.correctionReason}</p>}
      <Said t={t} act={act} fieldOf={{ rate: ['ri-correct-rate-i', t('i.newRate')], reason: ['ri-correct-reason-i', t('i.reason')] }} fallback="ro-h" testid="ri-obs" />
      {can && !o.replacedBy && <section className="mdm-panel no-print pr-form" aria-labelledby="ri-correct-h" data-testid="ri-correct"><h2 id="ri-correct-h">{t('i.correct')}</h2><p className="muted">{t('i.correctHelp')}</p><div className="form-grid">
        <Field label={t('i.newRate')} name="rate" error={act.error}><input id="ri-correct-rate-i" type="number" inputMode="decimal" min="0" step="0.01" value={f.rate} onChange={(ev) => setF({ ...f, rate: ev.target.value })} data-testid="ri-correct-rate" /></Field>
        <Field label={t('i.reason')} name="reason" error={act.error}><input id="ri-correct-reason-i" value={f.reason} maxLength={1000} onChange={(ev) => setF({ ...f, reason: ev.target.value })} data-testid="ri-correct-reason" /></Field></div>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="correct" label={t('i.correct')} onClick={correct} testid="ri-correct-go" /></div></section>}
    </section>
  );
}

export default function RateIntelligencePage() {
  const t = useT('proc'); usePageTitle(t('i.title')); const sp = useSearch(); const obs = Number(sp.get('obs')) || null; const session = useSession();
  const [a, setA] = useAddressParams({ region: '', item: '' });
  const q = useQuery({ queryKey: ['proc', 'rate-dash', a.region], queryFn: () => ri.dashboard(a.region || null), retry: false, enabled: !obs });
  if (obs) return <Observation key={obs} t={t} id={obs} />;
  if (q.error?.status === 403) return <NoPermission what={t('i.title')} permission="proc.rate_intel.view" />;
  if (q.isPending) return <Skeleton label={t('i.title')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const chosen = d.items.some((x) => String(x.itemId) === a.item) ? Number(a.item) : d.items[0]?.itemId ?? null;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ri-h" data-testid="proc-ri"><PageHeader id="ri-h" title={t('i.title')} subtitle={t('i.intro')} />
      <Related t={t} links={[{ to: '/proc/rate-survey', text: t('i.surveyTitle'), testid: 'ri-survey', show: Boolean(d.canSurvey) }, { to: '/proc/rate-exposure', text: t('i.exposureTitle'), testid: 'ri-exposure' }]} />
      <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('i.title')}><div className="form-grid">
        <Field label={t('i.region')} name="region"><select id="ri-region-i" value={a.region} onChange={(ev) => setA({ region: ev.target.value, item: '' })} data-testid="ri-region"><option value="">{t('i.allRegions')}</option>{d.regions.filter((r) => r !== 'ALL').map((r) => <option key={r} value={r}>{r}</option>)}</select></Field></div></form>
      <AsOf query={q} t={t} testid="ri-asof" />
      <p className="muted" data-testid="ri-scope">{a.region || t('i.allRegions')}</p>
      <KpiRow label={t('i.title')} testid="ri-tiles">
        <KpiTile kind="count" label={t('i.tileItems')} value={d.items.length} testid="ri-items-tile" valueTestid="ri-items" />
        <KpiTile kind="count" label={t('i.tileObs')} value={d.totals.observations} testid="ri-obs-tile" valueTestid="ri-obs-count" />
        <KpiTile kind="risk" tone={d.totals.outliers ? 'warning' : 'neutral'} label={t('i.tileOutliers')} value={d.totals.outliers} testid="ri-outliers-tile" valueTestid="ri-outliers" />
      </KpiRow>
      {d.items.length === 0 ? <section aria-labelledby="ri-empty-h" data-testid="ri-empty"><h2 id="ri-empty-h">{t('i.emptyTitle')}</h2><p className="muted">{t('i.emptyBody')}</p></section>
        : <Region label={t('i.benchmarks')} testid="ri-items-region"><table className="data-table" data-testid="ri-items-table"><caption>{t('i.benchmarks')}</caption><thead><tr><th scope="col">{t('i.item')}</th><th scope="col" className="num">{t('i.benchmark')}</th><th scope="col" className="num">{t('i.min')}</th><th scope="col" className="num">{t('i.max')}</th><th scope="col" className="num">{t('i.change')}</th><th scope="col" className="num">{t('i.volatility')}</th><th scope="col" className="num">{t('i.count')}</th></tr></thead>
          <tbody>{d.items.map((x) => <tr key={x.itemId} data-testid="ri-item" className={x.itemId === chosen ? 'pr-selected' : undefined} aria-current={x.itemId === chosen ? 'true' : undefined}><th scope="row"><button type="button" className="btn" aria-pressed={x.itemId === chosen} onClick={() => setA({ item: String(x.itemId) })} data-testid="ri-pick">{x.code} {x.name}</button></th><td className="num" data-testid="ri-benchmark">{rs(x.benchmark)} / {x.uom}{!x.enough && <span className="muted"> ({t('i.fewObs')})</span>}</td><td className="num">{rs(x.min)}</td><td className="num">{rs(x.max)}</td><td className="num">{x.changePct == null ? '—' : `${x.changePct > 0 ? '▲' : x.changePct < 0 ? '▼' : ''} ${x.changePct}%`}</td><td className="num">{x.volatilityPct == null ? '—' : `${x.volatilityPct}%`}</td><td className="num">{x.count}</td></tr>)}</tbody>
          <tfoot><tr><th scope="row">{t('cls.shown')}</th><td className="num" data-testid="ri-items-shown">{d.items.length}</td><td colSpan={4} /><td className="num" data-testid="ri-items-count">{d.items.reduce((s, x) => s + Number(x.count ?? 0), 0)}</td></tr></tfoot></table></Region>}
      {chosen && <Trend key={`${chosen}-${a.region}`} t={t} itemId={chosen} region={a.region} />}
      {d.indices.length > 0 && <Region label={t('i.indices')} testid="ri-indices-region"><table className="data-table" data-testid="ri-indices"><caption>{t('i.indices')}</caption><thead><tr><th scope="col">{t('i.group')}</th><th scope="col">{t('i.region')}</th><th scope="col">{t('i.month')}</th><th scope="col" className="num">{t('i.value')}</th></tr></thead><tbody>{d.indices.map((x) => <tr key={`${x.group}-${x.region}`}><th scope="row">{x.group}</th><td>{x.region}</td><td>{x.period}</td><td className="num">{x.value}</td></tr>)}</tbody></table></Region>}
      <h2>{t('i.history')}</h2>
      <ListReport listCode="proc.rate_observations" endpoint="/proc/rate-observations" exportEndpoint="/ui/lists/proc.rate_observations/export" title={t('i.history')} session={session.data} rowHref={(r) => `/proc/rate-intelligence?obs=${r.id}`} onOpen={(r) => navigateTo(`/proc/rate-intelligence?obs=${r.id}`)} cardFields={['item', 'region', 'date', 'source', 'rate']} empty={{ title: t('i.emptyTitle'), text: t('i.emptyBody') }} address />
    </section>
  );
}
