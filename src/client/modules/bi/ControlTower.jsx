import { DashboardFilters } from '../../platform/dashboard/DashboardTools.jsx';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { Card, CardGrid, Section } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from './api.js';
import { WhyLinks } from './DrillBreadcrumb.jsx';
import { FormErrors, Scroll, check, summary, useAct } from './biParts.jsx';

// Part 27.04: the enterprise control tower (overview page, UI v3 §3.4). One page with four pill tabs: the executive dashboard (certified KPI tiles,
// health by dimension, alerts, my pending actions, cash outlook), the health matrix (RAG per project with the drill to the project, its WBS and the
// source records), the executive alerts worklist and the early-warning settings (maker-checker). Every figure comes from GET /bi/control-tower.
// P716–P717: the page says its scope (projects, filters, the day and the evaluation), the health chart's bars add up to the projects shown, the
// export and the checks show their progress and outcome, an unknown project says so, every action is a 44 px target, an alert is acknowledged
// or resolved with its version (409: Reload) and a note checked before sending, and the settings change is checked as the server checks it. On
// /bi/exec-alerts (the menu's worklist) the filters keep that address.

const TABS = ['overview', 'matrix', 'alerts', 'settings'];
const RAG_STATUS = { RED: 'CRITICAL', AMBER: 'AT_RISK', GREEN: 'APPROVED', NONE: 'CANCELLED' };
const DIMENSIONS = ['time', 'cost', 'quality', 'safety', 'cash'];
const RAG_COLOUR = { RED: 'var(--erp-color-status-error-solid)', AMBER: 'var(--erp-color-status-warning-solid)', GREEN: 'var(--erp-color-status-success-solid)', NONE: 'var(--erp-color-border-strong)' };
const read = async (path) => (await api.get(path)).data;
const write = async (path, body) => (await api.post(path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } })).data ?? true;
const qs = (o) => { const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null && v !== false)); const s = p.toString(); return s ? `?${s}` : ''; };
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  const path = window.location.pathname === '/bi/exec-alerts' ? '/bi/exec-alerts' : '/bi/control-tower';
  navigateTo(`${path}${p.toString() ? `?${p}` : ''}`);
};

function Rag({ state, label }) {
  const t = useT('ct');
  return <StatusBadge status={RAG_STATUS[state] ?? 'CANCELLED'} label={label ? `${label}: ${t(`rag.${state}`)}` : t(`rag.${state}`)} variant="dot" size="sm" />;
}

function useFigure() {
  const { money, number } = useFormat();
  return (value, unit) => {
    if (value == null) return '—';
    if (unit === 'INR') return money(String(value));
    if (unit === '%') return `${number(String(value), { decimals: 2 })}%`;
    if (unit === 'days') return number(String(value), { decimals: 1 });
    return number(String(value), { decimals: 2 });
  };
}

function Filters({ data, search }) {
  const t = useT('ct');
  const o = data.options;
  const set = (k) => (e) => go({ [k]: e.target.value, page: '' });
  return <div className="actions-row" data-testid="ct-filters">
    <Field name="ct-region" label={t('f.region')}><select data-testid="ct-region" value={search.get('regionId') ?? ''} onChange={set('regionId')}><option value="">{t('f.all')}</option>{o.regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
    <Field name="ct-sector" label={t('f.sector')}><select data-testid="ct-sector" value={search.get('sector') ?? ''} onChange={set('sector')}><option value="">{t('f.all')}</option>{o.sectors.map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>
    <Field name="ct-pm" label={t('f.pm')}><select data-testid="ct-pm" value={search.get('pm') ?? ''} onChange={set('pm')}><option value="">{t('f.all')}</option>{o.pms.map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>
    {['regionId', 'sector', 'pm', 'rag', 'dimension'].some((k) => search.get(k)) && <button type="button" className="btn" data-testid="ct-clear" onClick={() => go({ regionId: '', sector: '', pm: '', rag: '', dimension: '', dimensionRag: '', page: '' })}>{t('f.clear')}</button>}
  </div>;
}

function Tiles({ tiles, projectCount, matrixRoute }) {
  const t = useT('ct');
  const figure = useFigure();
  const { number } = useFormat();
  return <KpiRow testid="ct-tiles" label={t('tab.overview')}>
    {[...tiles].sort((a, b) => Number(b.hero) - Number(a.hero)).map((tile) => {
      const note = tile.state === 'OK' ? t('state.certified', { n: tile.projects }) : t(`state.${tile.state}`);
      return <KpiTile key={tile.key} testid={`ct-tile-${tile.key}`} valueTestid={`ct-tile-${tile.key}-value`} label={t(`tile.${tile.key}`)} kind={tile.unit === 'INR' ? 'money' : tile.kind === 'money' ? 'percent' : tile.kind}
        amount={tile.value ?? undefined} value={tile.value == null ? '—' : figure(tile.value, tile.unit)}
        unit={tile.unit && tile.unit !== 'INR' && tile.unit !== '%' ? tile.unit : undefined} tone={tile.tone ?? 'neutral'}
        trend={tile.value != null && tile.previous != null ? { previous: tile.previous, better: tile.better, label: t('trend') } : undefined}
        to={tile.state === 'UNCERTIFIED' ? '/bi/metrics' : tile.drill} data-state={tile.state}>
        {note}{tile.target != null ? ` · ${t('state.target', { v: number(String(tile.target), { decimals: 2 }) })}` : ''}
      </KpiTile>;
    })}
    <KpiTile testid="ct-project-count" label={t('tile.projects')} kind="count"
      value={number(String(projectCount), { decimals: 0 })} to={matrixRoute} />
  </KpiRow>;
}

function AlertRows({ rows, compact = false }) {
  const t = useT('ct'); const tf = useT('fin');
  const { dateTime } = useFormat();
  const act = useAct();
  const [resolving, setResolving] = useState(null);
  const [note, setNote] = useState('');
  const [done, setDone] = useState(null);
  // P717: an alert is acknowledged or resolved with the version shown, so one changed by someone else meanwhile is refused (409) with Reload
  const run = async (a, action) => {
    setDone(null);
    if (action === 'resolve' && !check(act.setError, { note: (note.trim().length < 5 && t('a.v.note')) || (note.length > 500 && t('a.v.noteLong')) }, summary(tf))) return;
    const r = await act.go(() => write(`/bi/exec-alerts/${a.id}/act`, { action, version: a.version, ...(action === 'resolve' ? { note: note.trim() } : {}) }));
    if (r) { setResolving(null); setNote(''); setDone(t(action === 'resolve' ? 'a.resolved' : 'a.acknowledged', { no: a.alertNo })); }
  };
  if (!rows.length) return <>{done && <p role="status" data-testid="ct-acted">{done}</p>}<EmptyState compact title={compact ? t('card.noAlerts') : t('a.empty')} message={compact ? undefined : t('a.emptyBody')} /></>;
  const open = rows.find((a) => a.id === resolving);
  return <>
    {done && <p role="status" data-testid="ct-acted">{done}</p>}
    {!open && <FormErrors error={act.error} labels={{}} testid="ct-act-errors" action={act.error?.status === 409 ? <button type="button" className="btn" onClick={act.reload} data-testid="ct-act-reload">{t('a.reload')}</button> : null} />}
    <Scroll label={t('card.alerts')}>
      <table className="data-table" data-testid="ct-alerts">
        <caption className="sr-only">{t('card.alerts')}</caption>
        <thead><tr><th scope="col">{t('a.no')}</th><th scope="col">{t('m.project')}</th><th scope="col">{t('a.message')}</th><th scope="col">{t('f.severity')}</th>{!compact && <><th scope="col">{t('a.owner')}</th><th scope="col">{t('a.raised')}</th><th scope="col">{t('a.status')}</th><th scope="col">{t('a.actions')}</th></>}</tr></thead>
        <tbody>{rows.map((a) => <tr key={a.id} data-testid="ct-alert-row" data-rule={a.ruleCode} data-status={a.status}>
          <td data-label={t('a.no')}><strong>{a.alertNo}</strong><br /><span className="muted small">{a.rule}</span></td>
          <td data-label={t('m.project')}>{a.projectId ? <Link to={`/bi/control-tower?tab=matrix&projectId=${a.projectId}`}>{a.project}</Link> : t('a.company')}</td>
          <td data-label={t('a.message')}>{a.message}</td>
          <td data-label={t('f.severity')}><StatusBadge status={a.severity} label={t(`sev.${a.severity}`)} size="sm" /></td>
          {!compact && <>
            <td data-label={t('a.owner')}>{a.owner ?? '—'}</td>
            <td data-label={t('a.raised')}>{dateTime(a.raisedAt)}</td>
            <td data-label={t('a.status')}><StatusBadge status={a.status} label={t(`a.status.${a.status}`)} size="sm" />{a.resolution ? <><br /><span className="muted small">{a.resolution}</span></> : null}</td>
            <td data-label={t('a.actions')}>
              <div className="actions-row">
                {a.route && <Link to={a.route} aria-label={t('a.sourceOf', { no: a.alertNo })}>{t('a.sourceLink')}</Link>}
                {a.taskRoute && <Link to={a.taskRoute} aria-label={t('a.taskOf', { no: a.alertNo })}>{t('a.task')}</Link>}
                {a.status === 'OPEN' && <button type="button" className="btn" disabled={act.busy} aria-label={t('a.ackOf', { no: a.alertNo })} data-testid="ct-ack" onClick={() => run(a, 'acknowledge')}>{t('a.ack')}</button>}
                {a.status !== 'RESOLVED' && <button type="button" className="btn" aria-expanded={resolving === a.id} aria-controls={resolving === a.id ? 'ct-resolve-form' : undefined} aria-label={t('a.resolveOf', { no: a.alertNo })} data-testid="ct-resolve" onClick={() => { act.setError(null); setDone(null); setResolving(resolving === a.id ? null : a.id); setNote(''); }}>{t('a.resolve')}</button>}
              </div>
            </td>
          </>}
        </tr>)}</tbody>
      </table>
    </Scroll>
    {open && <form id="ct-resolve-form" className="form-grid" noValidate aria-label={t('a.resolveOf', { no: open.alertNo })} data-testid="ct-resolve-form" onSubmit={(e) => { e.preventDefault(); run(open, 'resolve'); }}>
      <h3>{t('a.resolveOf', { no: open.alertNo })}</h3>
      <FormErrors error={act.error} labels={{ note: t('a.note') }} testid="ct-resolve-errors" action={act.error?.status === 409 ? <button type="button" className="btn" onClick={() => { act.reload(); setResolving(null); }} data-testid="ct-act-reload">{t('a.reload')}</button> : null} />
      <Field name="note" label={t('a.note')} hint={t('a.noteHint')} error={act.error}><textarea id="ct-note" name="note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} data-testid="ct-note" /></Field>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={act.busy} aria-busy={act.busy || undefined} data-testid="ct-confirm">{act.busy ? t('a.saving') : t('a.confirm')}</button><button type="button" className="btn" onClick={() => { act.setError(null); setResolving(null); }}>{t('a.cancel')}</button></div>
    </form>}
  </>;
}

function Overview({ data, filters }) {
  const t = useT('ct');
  const figure = useFigure();
  const { date } = useFormat();
  const health = { categories: DIMENSIONS.map((d) => t(`dim.${d}`)),
    series: ['RED', 'AMBER', 'GREEN', 'NONE'].map((state) => ({ name: t(`rag.${state}`), colour: RAG_COLOUR[state], values: DIMENSIONS.map((d) => data.dimensions[d][state]),
      drill: DIMENSIONS.map((d) => `/bi/control-tower?tab=matrix&dimension=${d}&dimensionRag=${state}`) })) };
  return <>
    <Tiles tiles={data.tiles} projectCount={data.matrix.total} matrixRoute={`/bi/control-tower${qs({ ...filters, page: '', tab: 'matrix' })}`} />
    <CardGrid testid="ct-cards">
      <Card title={t('card.health')} subtitle={t('card.healthSub')} viewAll="/bi/control-tower?tab=matrix" viewAllLabel={t('viewAll')} testid="ct-card-health">
        <Chart type="stacked" data={health} title={t('card.health')} onDrill={(to) => navigateTo(to)} exportName="portfolio-health" />
        <p className="muted small" data-testid="ct-health-note">{t('card.healthNote', { n: data.matrix.total })}</p>
      </Card>
      <Card title={t('card.alerts')} subtitle={t('card.alertsSub', { open: data.alerts.open, critical: data.alerts.critical })} count={{ shown: data.alerts.top.length, total: data.alerts.open }}
        viewAll="/bi/control-tower?tab=alerts" viewAllLabel={t('viewAll')} testid="ct-card-alerts">
        <AlertRows rows={data.alerts.top} compact />
      </Card>
      <Card title={t('card.pending')} viewAll="/bi/control-tower?tab=alerts&mine=1" viewAllLabel={t('viewAll')} testid="ct-card-pending">
        {data.pending.alerts.length + data.pending.approvals.length === 0 ? <EmptyState compact title={t('card.noPending')} />
          : <ul className="wd-todo">
            {data.pending.alerts.map((a) => <li key={`a${a.id}`}><Link to={`/bi/control-tower?tab=alerts&alert=${a.id}`}>{a.alertNo}</Link> <StatusBadge status={a.severity} label={t(`sev.${a.severity}`)} size="sm" /><span className="muted small">{a.message}</span></li>)}
            {data.pending.approvals.map((r) => <li key={`r${r.id}`}><Link to="/bi/control-tower?tab=settings">{t('card.pendingApproval', { title: r.title })}</Link></li>)}
          </ul>}
      </Card>
      <Card title={t('card.cash')} viewAll={data.cashMasked ? undefined : data.cash?.route ?? '/finance/treasury'} viewAllLabel={t('viewAll')} testid="ct-card-cash">
        {data.cashMasked ? <p className="muted">{t('card.cashMasked')}</p> : !data.cash ? <EmptyState compact title={t('card.cashNone')} />
          : <KpiRow><KpiTile label={t('card.cashLowest')} kind="money" amount={data.cash.lowest} value={figure(data.cash.lowest, 'INR')} tone={data.cash.lowest < 0 ? 'error' : 'success'} to={data.cash.route}>
            {t('card.cashWeek', { week: date(data.cash.lowestWeek) })} · {data.cash.docNo}
          </KpiTile></KpiRow>}
      </Card>
      {data.uncertified.length > 0 && <Card title={t('card.uncertified')} viewAll="/bi/metrics" viewAllLabel={t('card.openCatalogue')} testid="ct-card-uncertified">
        <p className="muted">{t('card.uncertifiedBody')}</p>
        <ul>{data.uncertified.map((m) => <li key={m.code}>{m.name}</li>)}</ul>
      </Card>}
    </CardGrid>
  </>;
}

function ProjectDrill({ projectId }) {
  const tt = useT('bi');
  const t = useT('ct');
  const figure = useFigure();
  const q = useQuery({ queryKey: ['bi', 'tower-project', projectId], queryFn: () => read(`/bi/control-tower/projects/${projectId}`), retry: false });
  if (q.isPending) return <Skeleton label={t('d.metrics')} rows={4} />;
  if (q.error?.status === 404) return <EmptyState title={t('d.missing')} message={t('d.missingBody')} action={<button type="button" className="btn" onClick={() => go({ projectId: '' })} data-testid="ct-drill-close">{t('d.close')}</button>} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  return <Section title={t('d.title', { code: d.code, name: d.name })} testid="ct-drill"
    actions={<><Link to={d.project360}>{t('d.p360')}</Link> <button type="button" className="btn" onClick={() => go({ projectId: '' })}>{t('d.close')}</button></>}>
    <div className="actions-row">{['overall', ...DIMENSIONS].map((k) => <Rag key={k} state={d.health[k]} label={t(`dim.${k}`)} />)}</div>
    <WhyLinks projectId={projectId} testid="ct-why" />
    <h3>{t('d.metrics')}</h3>
    <ul className="wd-topn" data-testid="ct-drill-metrics">{d.metrics.map((m) => <li key={m.code} className="wd-topn-row" data-code={m.code}>
      <span className="wd-topn-label">{m.name}{m.previous ? <><br /><span className="muted small">{t('d.previous', { v: figure(m.previous.value, m.unit), p: m.previous.sourcePeriod })}</span></> : null}</span>
      <span className="wd-topn-value">{!m.certified ? t('d.notCertified') : m.masked ? t('d.masked') : m.sourceRoute ? <Link to={m.sourceRoute}>{figure(m.value, m.unit)}</Link> : figure(m.value, m.unit)}</span>
    </li>)}</ul>
    <h3>{d.wbs ? t('d.wbs', { doc: d.wbs.docNo }) : t('d.wbsNone')}</h3>
    {d.wbs && d.wbs.rows.length > 0 && <div className="table-scroll"><table className="data-table" data-testid="ct-wbs">
      <thead><tr><th>{tt('controlTower.wbs')}</th><th className="num">{t('d.planned')}</th><th className="num">{t('d.physical')}</th><th className="num">{t('m.spi')}</th></tr></thead>
      <tbody>{d.wbs.rows.map((w) => <tr key={w.code}><td data-label="WBS"><Link to={w.route}>{w.code} {w.name}</Link></td><td data-label={t('d.planned')} className="num">{w.planned ?? '—'}</td><td data-label={t('d.physical')} className="num">{w.physical ?? '—'}</td><td data-label={t('m.spi')} className="num">{w.spi ?? '—'}</td></tr>)}</tbody>
    </table></div>}
    {d.wbs && <p><Link to={d.wbs.route}>{t('d.source')}: {d.wbs.docNo}</Link></p>}
    <h3>{t('d.alerts')}</h3>
    <AlertRows rows={d.alerts} compact />
  </Section>;
}

function Matrix({ data, search }) {
  const t = useT('ct');
  const figure = useFigure();
  const { number } = useFormat();
  const m = data.matrix;
  const pages = Math.max(1, Math.ceil(m.total / m.pageSize));
  const projectId = search.get('projectId');
  return <>
    {projectId && <ProjectDrill projectId={projectId} />}
    <div className="actions-row" role="group" aria-label={t('f.rag')} data-testid="ct-rag-filter">
      {['RED', 'AMBER', 'GREEN', 'NONE'].map((state) => <button key={state} type="button" className={`btn${search.get('rag') === state ? ' btn-primary' : ''}`} aria-pressed={search.get('rag') === state}
        onClick={() => go({ rag: search.get('rag') === state ? '' : state, page: '' })}>{t(`rag.${state}`)} ({data.distribution[state]})</button>)}
      <Field name="ct-sort" label={t('f.sort')}><select value={search.get('sort') ?? 'overall'} onChange={(e) => go({ sort: e.target.value })}>
        {['overall', 'spi', 'cpi', 'eac', 'margin', 'dso', 'ltifr'].map((k) => <option key={k} value={k}>{k === 'overall' ? t('m.overall') : t(`m.${k}`)}</option>)}
      </select></Field>
    </div>
    {m.total === 0 ? <EmptyState title={t('m.empty')} message={t('m.emptyBody')} action={<button type="button" className="btn" onClick={() => go({ regionId: '', sector: '', pm: '', rag: '', dimension: '', dimensionRag: '' })}>{t('f.clear')}</button>} />
      : <div className="table-scroll"><table className="data-table" data-testid="ct-matrix">
        <thead><tr><th>{t('m.project')}</th><th>{t('m.overall')}</th>{DIMENSIONS.map((d) => <th key={d}>{t(`dim.${d}`)}</th>)}<th className="num">{t('m.spi')}</th><th className="num">{t('m.cpi')}</th><th className="num">{t('m.eac')}</th><th className="num">{t('m.growth')}</th><th className="num">{t('m.margin')}</th><th className="num">{t('m.dso')}</th><th className="num">{t('m.alerts')}</th></tr></thead>
        <tbody>{m.rows.map((r) => {
          const cell = (k, unit) => (r.metrics[k]?.value == null ? '—' : r.metrics[k].sourceRoute ? <Link to={r.metrics[k].sourceRoute}>{figure(r.metrics[k].value, unit)}</Link> : figure(r.metrics[k].value, unit));
          return <tr key={r.projectId} data-testid="ct-matrix-row" data-code={r.code} data-overall={r.health.overall}>
            <td data-label={t('m.project')}><button type="button" className="btn" aria-label={t('m.open', { code: r.code })} onClick={() => go({ projectId: r.projectId })}>{r.code}</button><br /><span className="muted small">{r.name}</span></td>
            <td data-label={t('m.overall')}><Rag state={r.health.overall} /></td>
            {DIMENSIONS.map((d) => <td key={d} data-label={t(`dim.${d}`)}><Rag state={r.health[d]} /></td>)}
            <td data-label={t('m.spi')} className="num">{cell('spi')}</td>
            <td data-label={t('m.cpi')} className="num">{cell('cpi')}</td>
            <td data-label={t('m.eac')} className="num">{cell('eac', 'INR')}</td>
            <td data-label={t('m.growth')} className="num">{r.health.eacGrowth == null ? '—' : `${number(String(r.health.eacGrowth), { decimals: 2 })}%`}</td>
            <td data-label={t('m.margin')} className="num">{cell('margin', '%')}</td>
            <td data-label={t('m.dso')} className="num">{cell('dso', 'days')}</td>
            <td data-label={t('m.alerts')} className="num">{r.alerts ? <Link to={`/bi/control-tower?tab=alerts&projectId=${r.projectId}`}>{r.alerts}</Link> : 0}</td>
          </tr>;
        })}</tbody>
      </table></div>}
    {m.total > m.pageSize && <div className="pager"><span>{t('m.page', { page: m.page, pages, total: m.total })}</span>
      <button type="button" className="btn" disabled={m.page <= 1} onClick={() => go({ page: m.page - 1 })}>{t('prev')}</button>
      <button type="button" className="btn" disabled={m.page >= pages} onClick={() => go({ page: m.page + 1 })}>{t('next')}</button></div>}
  </>;
}

function Alerts({ search }) {
  const t = useT('ct');
  const filters = { status: search.get('status') ?? 'ACTIVE', severity: search.get('severity') ?? '', ruleCode: search.get('ruleCode') ?? '', projectId: search.get('projectId') ?? '', mine: search.get('mine') ?? '', page: search.get('page') ?? '' };
  const q = useQuery({ queryKey: ['bi', 'exec-alerts', filters], queryFn: () => read(`/bi/exec-alerts${qs(filters)}`), retry: false, placeholderData: (p) => p });
  const set = (k) => (e) => go({ [k]: e.target.value, page: '' });
  const any = filters.status !== 'ACTIVE' || filters.severity || filters.ruleCode || filters.projectId || filters.mine;
  const clear = () => go({ status: '', severity: '', ruleCode: '', projectId: '', mine: '', page: '' });
  return <>
    <div className="actions-row filters" role="group" aria-label={t('a.filters')} data-testid="ct-alert-filters">
      <Field name="ct-a-status" label={t('f.status')}><select data-testid="ct-a-status" value={filters.status} onChange={set('status')}>{['ACTIVE', 'OPEN', 'ACKNOWLEDGED', 'RESOLVED'].map((s) => <option key={s} value={s}>{t(`a.status.${s}`)}</option>)}</select></Field>
      <Field name="ct-a-severity" label={t('f.severity')}><select data-testid="ct-a-severity" value={filters.severity} onChange={set('severity')}><option value="">{t('f.all')}</option>{['CRITICAL', 'WARNING', 'INFO'].map((s) => <option key={s} value={s}>{t(`sev.${s}`)}</option>)}</select></Field>
      <label className="check"><input type="checkbox" data-testid="ct-a-mine" checked={Boolean(filters.mine)} onChange={(e) => go({ mine: e.target.checked ? '1' : '', page: '' })} /> {t('f.mine')}</label>
      {any && <button type="button" className="btn" onClick={clear} data-testid="ct-a-clear">{t('f.clear')}</button>}
    </div>
    {q.isPending && <Skeleton label={t('tab.alerts')} rows={4} />}
    {q.error && <ErrorState error={q.error} onRetry={q.refetch} />}
    {q.data && <>
      <p className="muted" data-testid="ct-alert-scope">{t('a.scope', { n: q.data.total, status: t(`a.status.${filters.status}`), severity: filters.severity ? t(`sev.${filters.severity}`) : t('f.all'), mine: filters.mine ? t('a.scopeMine') : '' })}</p>
      {!q.data.rows.length && any ? <EmptyState title={t('a.empty')} message={t('a.emptyFiltered')} action={<button type="button" className="btn" onClick={clear} data-testid="ct-a-clear-empty">{t('f.clear')}</button>} />
        : <AlertRows rows={q.data.rows} />}
      {q.data.total > q.data.pageSize && <nav className="pager" aria-label={t('a.pages')}><span>{t('a.page', { page: q.data.page, pages: Math.ceil(q.data.total / q.data.pageSize), total: q.data.total })}</span>
        <button type="button" className="btn" disabled={q.data.page <= 1} onClick={() => go({ page: q.data.page - 1 })}>{t('prev')}</button>
        <button type="button" className="btn" disabled={q.data.page * q.data.pageSize >= q.data.total} onClick={() => go({ page: q.data.page + 1 })}>{t('next')}</button></nav>}
    </>}
  </>;
}

function SettingsForm({ form, setForm, onDone }) {
  const t = useT('ct'); const tf = useT('fin'); const act = useAct();
  const labels = { threshold: t('s.threshold'), periods: t('s.periods'), reason: t('s.reason') };
  const submit = async (e) => {
    e.preventDefault();
    const n = Number(form.threshold); const p = Number(form.periods);
    const problems = {
      threshold: (String(form.threshold).trim() === '' || Number.isNaN(n) || n < 0) && t('s.v.threshold'),
      periods: form.usesPeriods && (!Number.isInteger(p) || p < 1 || p > 6) && t('s.v.periods'),
      reason: (form.reason.trim().length < 5 || form.reason.length > 500) && t('s.v.reason'),
    };
    if (!check(act.setError, problems, summary(tf))) return;
    if (await act.go(() => write('/bi/exec-alert-settings/requests', { ruleCode: form.ruleCode, enabled: form.enabled, threshold: n, periods: form.usesPeriods ? p : Number(form.periods), severity: form.severity, reason: form.reason.trim() }))) onDone();
  };
  return <Section title={`${t('s.change')}: ${form.name}`} testid="ct-settings-form">
    <form id="ct-settings-form" className="form-grid" noValidate onSubmit={submit} aria-label={`${t('s.change')}: ${form.name}`}>
      <FormErrors error={act.error} labels={labels} testid="ct-settings-errors" />
      <Field name="enabled" label={t('s.enabled')}><select id="ct-s-enabled" value={form.enabled ? '1' : '0'} onChange={(e) => setForm({ ...form, enabled: e.target.value === '1' })}><option value="1">{t('s.yes')}</option><option value="0">{t('s.no')}</option></select></Field>
      <Field name="threshold" label={t('s.threshold')} error={act.error} hint={form.unit ? t('s.unit', { unit: form.unit }) : undefined}><input id="ct-s-threshold" type="text" inputMode="decimal" autoComplete="off" value={form.threshold} onChange={(e) => setForm({ ...form, threshold: e.target.value })} data-testid="ct-s-threshold" /></Field>
      {form.usesPeriods && <Field name="periods" label={t('s.periods')} error={act.error} hint={t('s.periodsHint')}><input id="ct-s-periods" type="text" inputMode="numeric" autoComplete="off" value={form.periods} onChange={(e) => setForm({ ...form, periods: e.target.value })} data-testid="ct-s-periods" /></Field>}
      <Field name="severity" label={t('s.severity')}><select id="ct-s-severity" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>{['CRITICAL', 'WARNING', 'INFO'].map((s) => <option key={s} value={s}>{t(`sev.${s}`)}</option>)}</select></Field>
      <Field name="reason" label={t('s.reason')} error={act.error} hint={t('s.reasonHint')}><textarea id="ct-s-reason" rows={3} maxLength={500} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} data-testid="ct-s-reason" /></Field>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={act.busy} aria-busy={act.busy || undefined} data-testid="ct-s-submit">{act.busy ? t('a.saving') : t('s.submit')}</button><button type="button" className="btn" onClick={() => setForm(null)}>{t('a.cancel')}</button></div>
    </form>
  </Section>;
}

function Settings({ session }) {
  const t = useT('ct'); const tf = useT('fin');
  const { number, dateTime } = useFormat();
  const q = useQuery({ queryKey: ['bi', 'exec-settings'], queryFn: () => read('/bi/exec-alert-settings'), retry: false });
  const [form, setForm] = useState(null);
  const [sent, setSent] = useState(false);
  const [comment, setComment] = useState('');
  const decide = useAct(); const [decided, setDecided] = useState(null);
  if (q.isPending) return <Skeleton label={t('tab.settings')} rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const { rules, requests, can } = q.data;
  const pending = requests.filter((r) => r.status === 'SUBMITTED');
  const mayDecide = (r) => session?.user !== r.requestedBy && (r.chain[r.currentStep - 1] ?? '').split('|').some((role) => session?.roles?.includes(role));
  const act = async (r, action) => {
    setDecided(null);
    if (action !== 'approve' && !check(decide.setError, { comment: comment.trim().length < 5 && t('s.v.comment') }, summary(tf))) return;
    if (await decide.go(() => write(`/bi/exec-alert-settings/requests/${r.id}/act`, { action, version: r.version, ...(comment.trim() ? { comment: comment.trim() } : {}) }))) { setComment(''); setDecided(t(`s.decided.${action}`, { title: r.title })); }
  };
  return <>
    <p className="muted">{t('s.makerChecker')}</p>
    {!can.configure && <p className="muted" role="note" data-testid="ct-settings-readonly">{t('s.readOnly')}</p>}
    <Scroll label={t('tab.settings')}><table className="data-table" data-testid="ct-settings">
      <caption className="sr-only">{t('tab.settings')}</caption>
      <thead><tr><th scope="col">{t('s.rule')}</th><th scope="col">{t('s.enabled')}</th><th scope="col" className="num">{t('s.threshold')}</th><th scope="col" className="num">{t('s.periods')}</th><th scope="col">{t('s.severity')}</th><th scope="col">{t('s.version')}</th>{can.configure && <th scope="col"><span className="sr-only">{t('a.actions')}</span></th>}</tr></thead>
      <tbody>{rules.map((r) => <tr key={r.code} data-code={r.code}>
        <td data-label={t('s.rule')}>{r.name}</td>
        <td data-label={t('s.enabled')}>{r.enabled ? t('s.yes') : t('s.no')}</td>
        <td data-label={t('s.threshold')} className="num">{number(String(r.threshold), { decimals: r.unit === 'ratio' ? 2 : 0 })} {r.unit === 'ratio' ? '' : r.unit}</td>
        <td data-label={t('s.periods')} className="num">{r.periods}</td>
        <td data-label={t('s.severity')}><StatusBadge status={r.severity} label={t(`sev.${r.severity}`)} size="sm" /></td>
        <td data-label={t('s.version')}>{r.version ? `${r.version} · ${r.approvedBy}` : t('s.default')}</td>
        {can.configure && <td><button type="button" className="btn" aria-label={t('s.changeOf', { rule: r.name })} aria-expanded={form?.ruleCode === r.code} onClick={() => { setSent(false); setForm({ ruleCode: r.code, enabled: r.enabled, threshold: String(r.threshold), periods: String(r.periods), severity: r.severity, reason: '', usesPeriods: r.usesPeriods, name: r.name, unit: r.unit === 'ratio' ? '' : r.unit }); }}>{t('s.change')}</button></td>}
      </tr>)}</tbody>
    </table></Scroll>
    {form && <SettingsForm key={form.ruleCode} form={form} setForm={setForm} onDone={() => { setForm(null); setSent(true); }} />}
    {sent && <p role="status" data-testid="ct-settings-sent">{t('s.submitted')}</p>}
    {can.configure && <Section title={t('s.pending')} testid="ct-settings-pending">
      {decided && <p role="status" data-testid="ct-settings-decided">{decided}</p>}
      <FormErrors error={decide.error} labels={{ comment: t('s.comment') }} testid="ct-decide-errors" action={decide.error?.status === 409 ? <button type="button" className="btn" onClick={decide.reload}>{t('a.reload')}</button> : null} />
      {!pending.length ? <p className="muted">{t('s.noPending')}</p> : pending.map((r) => <Card key={r.id} title={r.title} subtitle={`${r.requestedBy} · ${dateTime(r.requestedAt)}`}>
        <p>{t('s.from')}: {r.payload.from.threshold} · {r.payload.from.severity} → {t('s.to')}: {r.payload.threshold} · {r.payload.severity}{r.payload.enabled ? '' : ` · ${t('s.no')}`}</p>
        <p>{r.reason}</p>
        {mayDecide(r) ? <>
          <Field name="comment" label={t('s.comment')} hint={t('s.commentHint')} error={decide.error}><textarea id={`ct-s-comment-${r.id}`} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
          <div className="actions-row">{['approve', 'reject', 'return'].map((action) => <button key={action} type="button" className={`btn${action === 'approve' ? ' btn-primary' : ''}`}
            disabled={decide.busy} onClick={() => act(r, action)}>{t(`s.${action}`)}</button>)}</div>
        </> : <p className="muted small">{session?.user === r.requestedBy ? t('s.ownRequest') : t('s.otherApprover')}</p>}
      </Card>)}
      {requests.some((r) => r.status !== 'SUBMITTED') && <details><summary>{t('s.history')}</summary>
        <ul>{requests.filter((r) => r.status !== 'SUBMITTED').map((r) => <li key={r.id}>{r.title} · {r.status} · {r.requestedBy}{r.steps.map((s) => ` · ${s.decision} ${s.decidedBy}`).join('')}</li>)}</ul>
      </details>}
    </Section>}
  </>;
}

export function ControlTower({ session, initialTab = 'overview' }) {
  const t = useT('ct');
  usePageTitle(t(initialTab === 'alerts' ? 'tab.alerts' : 'title'));
  const { dateTime, date } = useFormat();
  const search = useSearch();
  const tab = TABS.includes(search.get('tab')) ? search.get('tab') : initialTab;
  const filters = Object.fromEntries(['regionId', 'sector', 'pm', 'rag', 'sort', 'dimension', 'dimensionRag', 'page'].map((k) => [k, search.get(k) ?? '']));
  const q = useQuery({ queryKey: ['bi', 'tower', filters], queryFn: () => read(`/bi/control-tower${qs(filters)}`), retry: false, placeholderData: (p) => p });
  const run = useAct(); const [queued, setQueued] = useState(false);
  const exp = useAct(); const [exported, setExported] = useState(null);
  const [format, setFormat] = useState('xlsx');
  if (q.error?.status === 403) return <NoPermission what={t(initialTab === 'alerts' ? 'noPermissionAlerts' : 'noPermission')} permission={initialTab === 'alerts' ? 'bi.exec_alert.view' : 'bi.control_tower.view'} />;
  if (q.isPending) return <section><PageHeader title={t('title')} /><Skeleton label={t('title')} rows={6} /></section>;
  if (q.error) return <section><PageHeader title={t('title')} /><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  const d = q.data;
  // the checks run as a background job: the page says it was queued and refreshes after a moment
  const runNow = async () => { setQueued(false); if (await run.go(() => write('/bi/exec-alerts/evaluations', {}))) { setQueued(true); setTimeout(() => run.reload(), 3000); } };
  const download = async () => { setExported(null); if (await exp.go(() => downloadReport(`/api/v1/bi/control-tower/export${qs({ ...filters, page: '', format })}`, `control-tower.${format}`).then(() => true))) setExported(t('exported', { n: d.matrix.total, format: format.toUpperCase() })); };
  const named = (k, v) => (k === 'regionId' ? d.options.regions.find((r) => String(r.id) === v)?.name ?? v : k === 'rag' ? t(`rag.${v}`) : v);
  const applied = ['regionId', 'sector', 'pm', 'rag'].filter((k) => filters[k]).map((k) => `${t(`f.${k === 'regionId' ? 'region' : k === 'rag' ? 'rag' : k}`)}: ${named(k, filters[k])}`);
  const actions = <>
    {d.can.run && <button type="button" className="btn" disabled={run.busy} aria-busy={run.busy || undefined} onClick={runNow} data-testid="ct-run">{run.busy ? t('running') : t('run')}</button>}
    {d.can.export && tab !== 'alerts' && tab !== 'settings' && <>
      <label className="sr-only" htmlFor="ct-format">{t('format')}</label>
      <select id="ct-format" value={format} onChange={(e) => setFormat(e.target.value)} data-testid="ct-format">{['xlsx', 'csv', 'pdf'].map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}</select>
      <button type="button" className="btn" disabled={exp.busy} aria-busy={exp.busy || undefined} onClick={download} data-testid="ct-export">{exp.busy ? t('exporting') : t('export')}</button>
    </>}
  </>;
  return <section aria-labelledby="ct-h" className="fin-page fin-masters bi-ct db-detail" data-testid="bi-control-tower" data-tab={tab}>
    <PageHeader id="ct-h" title={t(initialTab === 'alerts' ? 'tab.alerts' : 'title')} subtitle={`${t('asOf', { date: date(d.asOf), time: dateTime(d.evaluatedAt) })} · ${d.lastCapturedAt ? t('lastCapture', { time: dateTime(d.lastCapturedAt) }) : t('noCapture')}`} actions={actions} />
    {tab !== 'alerts' && tab !== 'settings' && <p className="muted" data-testid="ct-scope">{t('scope', { n: d.matrix.total, filters: applied.length ? applied.join(' · ') : t('scopeAll') })}{d.can.export ? ` ${t('exportScope', { n: d.matrix.total })}` : ''}</p>}
    {queued && <p role="status" data-testid="ct-queued">{t('runQueued')}</p>}
    {exported && <p role="status" data-testid="ct-exported">{exported}</p>}
    <FormErrors error={run.error ?? exp.error} labels={{}} testid="ct-errors" />
    <div role="tablist" aria-label={t('title')} className="tabs" data-testid="ct-tabs">
      {TABS.map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`btn${tab === k ? ' btn-primary' : ''}`} data-tab={k}
        onClick={() => go({ tab: k, page: '', ...(k !== 'matrix' ? { projectId: '' } : {}) })}>{t(`tab.${k}`)}{k === 'alerts' && d.alerts.open ? ` (${d.alerts.open})` : ''}</button>)}
    </div>
    {tab !== 'settings' && tab !== 'alerts' && <DashboardFilters><Filters data={d} search={search} /></DashboardFilters>}
    {tab === 'overview' && <Overview data={d} filters={filters} />}
    {tab === 'matrix' && <Matrix data={d} search={search} />}
    {tab === 'alerts' && <Alerts search={search} />}
    {tab === 'settings' && <Settings session={session} />}
  </section>;
}

/** The worklist entry of the menu: the same page opened on the alerts. */
export function ExecutiveAlerts({ session }) {
  return <ControlTower session={session} initialTab="alerts" />;
}
