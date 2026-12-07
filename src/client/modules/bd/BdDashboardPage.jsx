import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { REGIONS, SECTORS, bd, inr, inrShort } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { bdFiltersOf, checkPeriod } from './checks.js';
import { AsOf, writeParam } from './cls.js';

// Business Development Dashboard (part 08.01, FR-05, FR-06): the open pipeline and its weighted forecast (value times probability), the win rate, the pipeline by stage and the forecast by month, the top opportunities, the person's follow-ups and approvals and what needs
// attention. Every figure links to the records behind it. Filters: sector, region, owner and the period of the expected award date.
// P263: the filters are in the address (a reload, a shared link and Back show the same figures) with Clear; a period that ends before it starts is said at the field and nothing is asked until it
// is right (the figures shown stay those of the last good filters); "Read on …" (India time) with Refresh; the links (the drill-downs to the opportunities, approvals, pipeline, leads, clients) only
// to pages the person may open; 44 px targets.
/** Where a follow-up opens, and the right it needs. */
const FOLLOW = { LEAD: ['bd.lead.view', '/bd/lead'], OPPORTUNITY: ['bd.opportunity.view', '/bd/opportunity'], CLIENT: ['bd.client.view', '/bd/client'] };
export default function BdDashboardPage() {
  const t = useT('bd');
  usePageTitle(t('dash.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const read = () => bdFiltersOf(window.location.search, { sectors: SECTORS, regions: REGIONS, period: true });
  const [f, setF0] = useState(read);
  useEffect(() => { const back = () => setF0(read()); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const setF = (next) => { setF0(next); for (const k of ['sector', 'region', 'owner', 'from', 'to']) writeParam(k, next[k]); };
  const bad = checkPeriod(f);
  const [good, setGood] = useState(f);
  useEffect(() => { if (!Object.keys(bad).length) setGood(f); }, [f.sector, f.region, f.owner, f.from, f.to]);
  const q = useQuery({ queryKey: ['bd', 'dashboard', good], queryFn: () => bd.dashboard(good), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('dash.title')} permission="bd.forecast.view" />;
  const d = q.data;
  const canOpps = perms.includes('bd.opportunity.view');
  const drill = (extra = '') => `/bd/opportunities?${[good.sector && `filter[sector]=${good.sector}`, good.region && `filter[region]=${good.region}`, good.owner && `filter[owner]=${encodeURIComponent(good.owner)}`, extra].filter(Boolean).join('&')}`;
  const any = Boolean(f.sector || f.region || f.owner || f.from || f.to);
  const links = [['bd.opportunity.view', '/bd/pipeline', t('pipe.title')], ['bd.opportunity.view', '/bd/opportunities', t('opps.title')], ['bd.lead.view', '/bd/leads', t('leads.title')], ['bd.client.view', '/bd/clients', t('clients.title')]].filter(([p]) => perms.includes(p));
  const max = d ? Math.max(1, ...d.byStage.map((s) => s.value)) : 1; const maxM = d ? Math.max(1, ...d.byMonth.map((s) => s.weighted)) : 1;
  return (
    <section aria-labelledby="bd-title" data-testid="bd-dashboard" className="hr-cls bd-pages">
      <PageHeader id="bd-title" title={t('dash.title')} />
      <form className="srch-form mdm-fields no-print" aria-label={t('pipe.filters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('lead.sector')} name="sector" error={null}><select value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value })} data-testid="bd-sector"><option value="">{t('filter.all')}</option>{SECTORS.map((k) => <option key={k} value={k}>{t(`sector.${k}`)}</option>)}</select></Field>
        <Field label={t('lead.region')} name="region" error={null}><select value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })} data-testid="bd-region"><option value="">{t('filter.all')}</option>{REGIONS.map((k) => <option key={k} value={k}>{t(`region.${k}`)}</option>)}</select></Field>
        <LookupField id="bd-owner" label={t('lead.owner')} lookup="bd/owners" valueKey="code" value={f.owner} onChange={(x) => setF({ ...f, owner: x })} />
        <Field label={t('dash.from')} name="from" error={null}><input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} data-testid="bd-from" /></Field>
        <Field label={t('dash.to')} name="to" error={bad.to ? { fields: { to: t('check.period') } } : null}><input type="date" value={f.to} min={f.from || undefined} onChange={(e) => setF({ ...f, to: e.target.value })} aria-invalid={bad.to ? true : undefined} data-testid="bd-to" /></Field>
        {any && <div className="actions"><button type="button" className="btn" onClick={() => setF({ sector: '', region: '', owner: '', from: '', to: '' })} data-testid="bd-clear">{t('cls.clear')}</button></div>}
      </form>
      {bad.to && <p className="field-error" role="alert" data-testid="bd-period-error">{t('check.period')}</p>}
      {q.isPending ? <Skeleton label={t('dash.title')} rows={5} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <>
          <AsOf query={q} t={t} testid="bd-asof" />
          <dl className="op-figures" data-testid="bd-tiles">
            <div><dt>{t('dash.open')}</dt><dd data-testid="tile-open">{canOpps ? <Link to={drill()}>{d.tiles.openCount}</Link> : d.tiles.openCount}</dd></div>
            <div><dt>{t('dash.pipeline')}</dt><dd data-testid="tile-pipeline" title={inr(d.tiles.pipeline)}>{inrShort(d.tiles.pipeline)}</dd></div>
            <div><dt>{t('dash.weighted')}</dt><dd data-testid="tile-weighted" title={inr(d.tiles.weighted)}>{inrShort(d.tiles.weighted)}</dd></div>
            <div><dt>{t('dash.winRate')}</dt><dd data-testid="tile-winrate">{d.tiles.winRate == null ? '—' : `${d.tiles.winRate}%`} <span className="muted small">{t('dash.wonLost', { won: d.tiles.won.count, lost: d.tiles.lost.count })}</span></dd></div>
            <div><dt>{t('dash.approvals')}</dt><dd data-testid="tile-approvals">{d.myActions.approvals > 0 ? <Link to="/inbox">{d.myActions.approvals}</Link> : d.myActions.approvals}</dd></div>
          </dl>
          <h2>{t('dash.byStage')}</h2>
          {d.tiles.openCount === 0 ? <EmptyState title={t('dash.emptyTitle')} message={t('dash.emptyText')} /> : (
            <ul className="trn-bars" aria-label={t('dash.byStage')} data-testid="bd-by-stage">{d.byStage.map((s) => <li key={s.stage} data-stage={s.stage}>{canOpps ? <Link to={drill(`filter[stage]=${s.stage}`)}>{t(`stage.${s.stage}`)}</Link> : <span>{t(`stage.${s.stage}`)}</span>}<span className="trn-bar" role="img" aria-label={inrShort(s.value)}><span style={{ inlineSize: `${Math.round((s.value / max) * 100)}%` }} /></span><span>{s.count} · {inrShort(s.value)}</span></li>)}</ul>)}
          <h2>{t('dash.byMonth')}</h2>
          {d.byMonth.length === 0 ? <p className="muted">{t('dash.noForecast')}</p> : <ul className="trn-bars" aria-label={t('dash.byMonth')} data-testid="bd-by-month">{d.byMonth.map((m) => <li key={m.key}><span>{m.label}</span><span className="trn-bar" role="img" aria-label={inrShort(m.weighted)}><span style={{ inlineSize: `${Math.round((m.weighted / maxM) * 100)}%` }} /></span><span>{inrShort(m.weighted)}</span></li>)}</ul>}
          <h2>{t('dash.top')}</h2>
          {d.top.length === 0 ? <p className="muted">{t('dash.none')}</p> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={t('dash.top')}>
              <table className="grid" data-testid="bd-top"><thead><tr><th>{t('opp.title')}</th><th>{t('opp.client')}</th><th>{t('opp.stage')}</th><th>{t('lead.estValue')}</th><th>{t('opp.probability')}</th><th>{t('opp.weighted')}</th></tr></thead>
                <tbody>{d.top.map((o) => <tr key={o.id} data-testid="bd-top-row"><th scope="row" data-label={t('opp.title')}>{canOpps ? <Link to={`/bd/opportunity?id=${o.id}`}>{o.name}</Link> : o.name}</th><td data-label={t('opp.client')}>{o.client}</td><td data-label={t('opp.stage')}>{o.stageLabel}</td><td data-label={t('lead.estValue')}>{inrShort(o.estValue)}</td><td data-label={t('opp.probability')}>{o.probability}%</td><td data-label={t('opp.weighted')}>{inrShort(o.weighted)}</td></tr>)}</tbody></table>
            </div>)}
          <h2>{t('dash.mine')}</h2>
          {d.myActions.followUps.length === 0 ? <p className="muted" data-testid="bd-no-followups">{t('dash.noFollowUps')}</p> : <ul className="mdm-list" data-testid="bd-followups">{d.myActions.followUps.map((x) => <li key={x.id}>{perms.includes(FOLLOW[x.entity]?.[0]) ? <Link to={`${FOLLOW[x.entity][1]}?id=${x.entityId}`}>{x.subject.d}</Link> : x.subject.d} · {x.nextAction} · <span className={x.overdue ? 'field-error' : 'muted'}>{x.nextActionDate}</span></li>)}</ul>}
          <h2>{t('dash.alerts')}</h2>
          {d.alerts.length === 0 ? <p className="muted">{t('dash.noAlerts')}</p> : <ul className="mdm-list" data-testid="bd-alerts">{d.alerts.map((a, i) => <li key={i}><StatusBadge status="AT_RISK" label={t(`alert.${a.kind}`)} /> <Link to={a.route}>{a.text}</Link></li>)}</ul>}
          <h2>{t('dash.winLoss')}</h2>
          {d.winLoss.reasons.length === 0 ? <p className="muted">{t('dash.noLosses')}</p> : <ul className="mdm-list" data-testid="bd-reasons">{d.winLoss.reasons.map((r) => <li key={r.code}>{r.label}: {r.count} · {inrShort(r.value)}</li>)}</ul>}
        </>)}
      {links.length > 0 && <p className="small hr-links" data-testid="bd-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
