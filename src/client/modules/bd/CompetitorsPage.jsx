import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { REGIONS, SECTORS, aw, inr } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, writeParam } from './cls.js';
import { checkPeriod } from './checks.js';

// Competitor Analysis (business development, part 08.03, FR-05): what the openings say about each competitor (bids, times L1, how far from L1 and from us) and about us by sector, region and month.
// P285: the filters and the competitor opened are in the address (a reload, a shared link and Back show the same analysis); a period ending before it starts is said and not asked of the server; no opening yet said as such;
// the competitor's tenders linked only to those who may open them; read in India time; 44 px targets.
const pct = (n) => (n == null ? '—' : `${n > 0 ? '+' : ''}${n}%`);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const fromAddress = () => {
  const p = new URLSearchParams(window.location.search);
  const one = (k, ok) => { const v = p.get(k) ?? ''; return ok(v) ? v : ''; };
  return { sector: one('sector', (v) => SECTORS.includes(v)), region: one('region', (v) => REGIONS.includes(v)), from: one('from', (v) => DAY.test(v)), to: one('to', (v) => DAY.test(v)) };
};
const openFromAddress = () => Number(new URLSearchParams(window.location.search).get('comp')) || null;
export default function CompetitorsPage() {
  const t = useT('bd');
  usePageTitle(t('comp.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const [f, setF0] = useState(fromAddress); const [open, setOpen0] = useState(openFromAddress);
  useEffect(() => { const back = () => { setF0(fromAddress()); setOpen0(openFromAddress()); }; window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const setF = (next) => { setF0(next); for (const k of ['sector', 'region', 'from', 'to']) writeParam(k, next[k]); };
  const setOpen = (x) => { setOpen0(x); writeParam('comp', x ? String(x) : ''); };
  const bad = checkPeriod(f);
  const q = useQuery({ queryKey: ['bd', 'analysis', f], queryFn: () => aw.analysis(f), enabled: !bad.to, retry: false });
  const c = useQuery({ queryKey: ['bd', 'competitor', open], queryFn: () => aw.competitor(open), enabled: Boolean(open), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('comp.title')} permission="bd.competitor.view" />;
  const canTender = perms.includes('bd.tender.view');
  const group = (title, rows, label, testid) => (
    <div className="mdm-panel" data-testid={testid}>
      <h2>{title}</h2>
      {rows.length === 0 ? <p className="muted">{t('comp.none')}</p> : (
        <div className="table-wrap" role="region" aria-label={title} tabIndex={0}><table className="data-table"><thead><tr><th scope="col">{title}</th><th scope="col">{t('comp.tenders')}</th><th scope="col">{t('comp.ourL1')}</th><th scope="col">{t('comp.winRate')}</th><th scope="col">{t('comp.ourDiff')}</th><th scope="col">{t('comp.rivals')}</th></tr></thead>
          <tbody>{rows.map((x) => <tr key={x.key} data-testid={`${testid}-row`}><th scope="row">{label(x)}</th><td data-label={t('comp.tenders')}>{x.tenders}</td><td data-label={t('comp.ourL1')}>{x.ourL1}</td><td data-label={t('comp.winRate')}>{x.ourWinRate}%</td><td data-label={t('comp.ourDiff')}>{pct(x.ourAvgDiffPct)}</td><td data-label={t('comp.rivals')}>{x.avgRivals}</td></tr>)}</tbody></table></div>)}
    </div>);
  const filtered = Boolean(f.sector || f.region || f.from || f.to);
  const nothing = q.data && q.data.competitors.length === 0 && q.data.bySector.length === 0;
  return (
    <section aria-labelledby="comp-title" data-testid="competitors" className="hr-cls bd-pages">
      <PageHeader id="comp-title" title={t('comp.title')} />
      <form className="filters" noValidate onSubmit={(e) => e.preventDefault()} aria-label={t('comp.filters')} data-testid="comp-filters">
        <label>{t('lead.sector')} <select value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value })} data-testid="comp-sector"><option value="">{t('comp.all')}</option>{SECTORS.map((k) => <option key={k} value={k}>{t(`sector.${k}`)}</option>)}</select></label>
        <label>{t('td.region')} <select value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })} data-testid="comp-region"><option value="">{t('comp.all')}</option>{REGIONS.map((k) => <option key={k} value={k}>{t(`region.${k}`)}</option>)}</select></label>
        <label>{t('comp.from')} <input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} data-testid="comp-from" /></label>
        <label>{t('comp.to')} <input type="date" value={f.to} aria-invalid={Boolean(bad.to)} aria-describedby={bad.to ? 'comp-period-error' : undefined} onChange={(e) => setF({ ...f, to: e.target.value })} data-testid="comp-to" /></label>
        {filtered && <button type="button" className="btn" onClick={() => setF({ sector: '', region: '', from: '', to: '' })} data-testid="comp-clear">{t('comp.clear')}</button>}
      </form>
      {bad.to && <p className="field-error" role="alert" id="comp-period-error" data-testid="comp-period-error">{t('comp.badPeriod')}</p>}
      {bad.to ? null : q.isPending ? <Skeleton label={t('comp.title')} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : nothing ? (
        <div data-testid="comp-empty"><EmptyState title={filtered ? t('comp.noneFiltered') : t('comp.noData')} message={t('comp.noDataHint')} /></div>
      ) : (<>
        <AsOf query={q} t={t} testid="comp-asof" />
        <div className="mdm-panel" data-testid="comp-table">
          <h2>{t('comp.competitors')}</h2>
          {q.data.competitors.length === 0 ? <p className="muted">{t('comp.none')}</p> : (
            <div className="table-wrap" role="region" aria-label={t('comp.competitors')} tabIndex={0}><table className="data-table"><thead><tr><th scope="col">{t('comp.name')}</th><th scope="col">{t('comp.bids')}</th><th scope="col">{t('comp.l1')}</th><th scope="col">{t('comp.winRate')}</th><th scope="col">{t('comp.avgDiff')}</th><th scope="col">{t('comp.vsUs')}</th><th scope="col">{t('comp.sectors')}</th></tr></thead>
              <tbody>{q.data.competitors.map((x) => <tr key={x.id} data-testid="comp-row" data-id={x.id}><th scope="row"><button type="button" className="link-button" aria-expanded={open === x.id} onClick={() => setOpen(open === x.id ? null : x.id)} data-testid={`comp-open-${x.id}`}>{x.name}</button></th><td data-label={t('comp.bids')}>{x.bids}</td><td data-label={t('comp.l1')} data-testid="comp-l1">{x.l1}</td><td data-label={t('comp.winRate')}>{x.winRate}%</td><td data-label={t('comp.avgDiff')}>{pct(x.avgDiffPct)}</td><td data-label={t('comp.vsUs')}>{pct(x.vsUsPct)}</td><td data-label={t('comp.sectors')}>{x.sectors.map((s) => t(`sector.${s}`)).join(', ')}</td></tr>)}</tbody></table></div>)}
        </div>
        {open && (c.isPending ? <Skeleton label={t('comp.title')} rows={2} /> : c.isError ? <ErrorState error={c.error} onRetry={c.refetch} /> : (
          <div className="mdm-panel" data-testid="comp-detail" data-id={open}>
            <h2>{c.data.name} · {t('comp.wins', { n: c.data.wins, of: c.data.bids.length })}</h2>
            <ul className="mdm-list">{c.data.bids.map((b) => <li key={b.tenderId} data-testid="comp-bid">{canTender ? <Link to={`/bd/tender?id=${b.tenderId}`}>{b.tenderNo}</Link> : b.tenderNo} · {b.openedOn} · {b.rank ? `L${b.rank}` : t('res.disqualified')} · {inr(b.quoted)} · {t('comp.vsUsShort', { pct: pct(b.vsUsPct) })}</li>)}</ul>
            <div className="actions"><button type="button" className="btn" onClick={() => setOpen(null)} data-testid="comp-detail-close">{t('act.close')}</button></div>
          </div>))}
        {group(t('lead.sector'), q.data.bySector, (x) => x.label, 'comp-sector-table')}
        {group(t('td.region'), q.data.byRegion, (x) => (x.key === 'UNSET' ? '—' : t(`region.${x.key}`)), 'comp-region-table')}
        {group(t('comp.month'), q.data.byMonth, (x) => x.key, 'comp-month-table')}
      </>)}
      {perms.includes('bd.award.view') && <p className="small hr-links" data-testid="comp-links"><Link to="/bd/awards">{t('aw.list')}</Link></p>}
    </section>
  );
}
