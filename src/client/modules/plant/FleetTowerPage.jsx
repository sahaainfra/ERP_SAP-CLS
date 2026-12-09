import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { Bars } from '../proc/AnaParts.jsx';
import { fmtDate, fmtQty, fmtRs, fl, pl } from './api.js';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { Related, Said, useAddress, usePlantAct } from './plant-cls.jsx';
import { checkPeriod } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Fleet control tower (part 17.07): availability, utilisation, MTBF, MTTR, cost an hour, idle cost, the machines by position (telematics), the alerts and the replacement candidates. Every tile opens the records behind it.
// P510: the project and the period are kept in the address, so a link, a reload or Back shows the same tower; a period that is not real, in the wrong order or longer than 800 days is said at its
// field and nothing is asked. What the tower covers is said above the tiles with when it was read. The tiles come in the order a decision needs them (alerts, machines broken down, availability,
// utilisation, replacement candidates, then reliability, fuel and cost), each with its unit, and what each figure means is said under them. Every figure is also in a table, one row a machine with
// the server's totals at its foot, so nothing is only in a tile, a chart or a map. Where there is nothing to divide by (no calendar hours on site, no working hours) a dash is shown, never a
// division by zero. Costs are shown to those who may see them; positions and alerts to those who may see telematics (alerts cover the last 14 days, whatever the period).
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10); const back = (n) => new Date(Date.parse(`${today()}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const DEFS = ['availability', 'utilisation', 'mtbf', 'mttr', 'fuelPerHour', 'costPerHour', 'idleCost'];
function PositionMap({ rows }) {
  const t = useT('plant'); if (!rows.length) return <p className="muted" data-testid="ft-map-empty">{t('t.noPositions')}</p>;
  const lats = rows.map((r) => r.lat); const lngs = rows.map((r) => r.lng); const lo = (a) => Math.min(...a) - 0.01; const hi = (a) => Math.max(...a) + 0.01; const w = 320; const h = 180; const x = (v) => ((v - lo(lngs)) / (hi(lngs) - lo(lngs))) * (w - 40) + 20; const y = (v) => h - 20 - ((v - lo(lats)) / (hi(lats) - lo(lats))) * (h - 40);
  return <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t('t.mapLabel')} className="pl-map" data-testid="ft-map">{rows.map((r) => <g key={r.equipmentId} data-testid="ft-map-point"><circle cx={x(r.lng)} cy={y(r.lat)} r="5" fill="currentColor" opacity={r.ignition ? 1 : 0.4} /><text x={x(r.lng) + 8} y={y(r.lat) + 4} fontSize="10" fill="currentColor">{r.assetCode}</text></g>)}</svg>;
}
export default function FleetTowerPage() {
  const t = useT('plant'); usePageTitle(t('t.towerTitle')); const act = usePlantAct();
  const [f, set] = useAddress({ projectId: '', from: back(29), to: today() }); const bad = checkPeriod(f, { maxDays: 800 }); const ok = Object.keys(bad).length === 0;
  const scope = { projectId: f.projectId || undefined, from: f.from, to: f.to };
  const oq = useQuery({ queryKey: ['plant', 'options'], queryFn: pl.options, retry: false });
  const q = useQuery({ queryKey: ['plant', 'fleet-tower', scope], queryFn: () => fl.tower(scope), retry: false, enabled: ok });
  if (q.error?.status === 403) return <NoPermission what={t('t.towerTitle')} permission="plant.fleet.view" />;
  const shown = { ...act, error: act.error ?? (ok ? null : mineOf(t, bad)) }; const fieldOf = { from: ['ft-from-i', t('h.from')], to: ['ft-to-i', t('h.to')] };
  const project = (oq.data?.projects ?? []).find((p) => String(p.id) === f.projectId);
  const d = q.data; const x = d?.figures; const n = (v) => (v == null ? '—' : fmtQty(v)); const rs = (v) => (v == null ? '—' : fmtRs(v)); const pc = (v) => (v == null ? '—' : String(v));
  const tile = (key, value, to, { unit, kind, bad: alarm, amount } = {}) => <KpiTile key={key} label={t(`t.tile.${key}`)} value={value ?? '—'} amount={amount} unit={value == null || value === '—' ? undefined : unit} kind={kind} to={to} tone={alarm ? 'error' : 'neutral'} testid={`ft-tile-${key}`} valueTestid={`ft-tile-${key}-v`} />;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ft-h" data-testid="plant-fleet-tower"><PageHeader id="ft-h" title={t('t.towerTitle')} subtitle={d ? t('t.towerIntro', { from: fmtDate(d.from), to: fmtDate(d.to) }) : null} />
      <Related t={t} links={[{ to: '/plant/owning-cost', text: t('t.costTitle'), testid: 'ft-owning' }, { to: '/plant/replacement', text: t('t.replacementTitle'), testid: 'ft-replacement' }, { to: '/plant/maintenance', text: t('m.dashTitle'), testid: 'ft-maint' }, { to: '/plant/utilisation', text: t('l.utilTitle'), testid: 'ft-util' }]} testid="ft-related" />
      <form className="mdm-panel pr-form no-print" noValidate onSubmit={(e) => e.preventDefault()} aria-label={t('filters')} data-testid="ft-filters"><div className="form-grid">
        <Field label={t('project')} name="projectId" error={null}><select id="ft-project-i" value={f.projectId} onChange={(ev) => set('projectId', ev.target.value)} data-testid="ft-project"><option value="">{t('allProjects')}</option>{(oq.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
        <Field label={t('h.from')} name="from" error={shown.error}><input id="ft-from-i" type="date" value={f.from} max={today()} onChange={(ev) => set('from', ev.target.value)} data-testid="ft-from" /></Field>
        <Field label={t('h.to')} name="to" error={shown.error}><input id="ft-to-i" type="date" value={f.to} min={f.from || undefined} max={today()} onChange={(ev) => set('to', ev.target.value)} data-testid="ft-to" /></Field></div>
        {f.projectId && <div className="pr-actions pr-big"><button type="button" className="btn" onClick={() => set('projectId', '')} data-testid="ft-filters-clear">{t('clearFilters')}</button></div>}</form>
      <Said t={t} act={shown} fieldOf={fieldOf} fallback="ft-h" testid="ft" />
      {!ok ? null : q.isPending ? <Skeleton label={t('t.towerTitle')} rows={5} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
        <AsOf query={q} t={t} testid="ft-asof" />
        <p className="muted small" data-testid="ft-scope">{project ? `${project.code} · ${project.name}` : t('allProjects')} · {fmtDate(d.from)} – {fmtDate(d.to)}</p>
        <KpiRow testid="ft-tiles" label={t('t.towerTitle')}>
          {tile('alerts', String(x.alerts), '#alerts', { kind: 'risk', bad: x.alerts > 0 })}
          {tile('breakdown', String(x.breakdown), '/plant/logs?tab=breakdowns', { kind: 'count', bad: x.breakdown > 0 })}
          {tile('availability', x.availabilityPct == null ? null : pc(x.availabilityPct), '/plant/utilisation', { unit: '%', kind: 'percent' })}
          {tile('utilisation', x.utilisationPct == null ? null : pc(x.utilisationPct), '/plant/utilisation', { unit: '%', kind: 'percent' })}
          {tile('candidates', String(x.candidates), '/plant/replacement', { kind: 'count' })}
          {tile('mtbf', x.mtbf == null ? null : fmtQty(x.mtbf), '/plant/maintenance', { unit: 'h', kind: 'time' })}
          {tile('mttr', x.mttr == null ? null : fmtQty(x.mttr), '/plant/maintenance', { unit: 'h', kind: 'time' })}
          {tile('fuelPerHour', x.fuelPerHour == null ? null : fmtQty(x.fuelPerHour), '/plant/fuel-reports?tab=cons', { unit: 'l/h', kind: 'quantity' })}
          {d.canCosts && tile('costPerHour', x.costPerHour == null ? null : fmtRs(x.costPerHour), '/plant/owning-cost', { kind: 'money', amount: x.costPerHour == null ? undefined : x.costPerHour / 100 })}
          {d.canCosts && tile('idleCost', x.idleCost == null ? null : fmtRs(x.idleCost), '/plant/owning-cost', { kind: 'money', amount: x.idleCost == null ? undefined : x.idleCost / 100 })}
          {tile('fleet', String(x.fleet), '/plant/equipment', { kind: 'count' })}
          {tile('deployed', String(x.deployed), '/plant/equipment', { kind: 'count' })}
        </KpiRow>
        <details className="mdm-panel" data-testid="ft-defs"><summary>{t('t.defsTitle')}</summary><dl className="kv">{DEFS.filter((k) => d.canCosts || (k !== 'costPerHour' && k !== 'idleCost')).map((k) => <div key={k}><dt>{t(`t.tile.${k}`)}</dt><dd>{t(`t.def.${k}`)}</dd></div>)}</dl></details>
        <section className="mdm-panel" aria-labelledby="ft-mach-h"><h2 id="ft-mach-h">{t('t.machinesTitle')}</h2>{d.rows.length === 0 ? <p className="muted" data-testid="ft-machines-empty">{t('t.noMachines')}</p> : <Region label={t('t.machinesTitle')} testid="ft-machines-region"><table className="data-table" data-testid="ft-machines"><caption>{t('t.machinesTitle')} · {fmtDate(d.from)} – {fmtDate(d.to)}</caption>
          <thead><tr><th scope="col">{t('assetCode')}</th><th scope="col">{t('t.state')}</th><th scope="col" className="num">{t('t.hours')} (h)</th><th scope="col" className="num">{t('t.tile.availability')} (%)</th><th scope="col" className="num">{t('t.tile.utilisation')} (%)</th><th scope="col" className="num">{t('t.tile.fuelPerHour')} (l/h)</th>{d.canCosts && <><th scope="col" className="num">{t('t.tile.costPerHour')}</th><th scope="col" className="num">{t('t.tile.idleCost')}</th></>}</tr></thead>
          <tbody>{d.rows.map((r) => <tr key={r.equipmentId} data-testid="ft-machine-row"><th scope="row" data-label={t('assetCode')}><Link to={`/plant/equipment?id=${r.equipmentId}`}>{r.assetCode}</Link></th><td data-label={t('t.state')}>{t(`st.${r.state}`)}</td><td className="num" data-label={t('t.hours')}>{n(r.hours)}</td><td className="num" data-label={t('t.tile.availability')}>{pc(r.availabilityPct)}</td><td className="num" data-label={t('t.tile.utilisation')}>{pc(r.utilisationPct)}</td><td className="num" data-label={t('t.tile.fuelPerHour')}>{n(r.fuelPerHour)}</td>{d.canCosts && <><td className="num" data-label={t('t.tile.costPerHour')}>{rs(r.costPerHour)}</td><td className="num" data-label={t('t.tile.idleCost')}>{rs(r.idleCost)}</td></>}</tr>)}</tbody>
          <tfoot><tr data-testid="ft-machines-total"><th scope="row">{t('l.total2')}</th><td>{t('t.machineCount', { n: x.machines })}</td><td className="num">{n(d.rows.reduce((a, r) => a + r.hours, 0))}</td><td className="num" data-testid="ft-total-availability">{pc(x.availabilityPct)}</td><td className="num" data-testid="ft-total-utilisation">{pc(x.utilisationPct)}</td><td className="num">{n(x.fuelPerHour)}</td>{d.canCosts && <><td className="num">{rs(x.costPerHour)}</td><td className="num">{rs(x.idleCost)}</td></>}</tr></tfoot></table></Region>}
          <p className="muted small" data-testid="ft-basis">{t('t.basis')}</p></section>
        {d.canCosts && <section className="mdm-panel" aria-labelledby="ft-rank-h"><h2 id="ft-rank-h">{t('t.rankCost')}</h2>{d.ranking.length ? <Bars rows={d.ranking} format={(v) => fmtRs(v)} testId="ft-bars-cost" label={t('t.rankCost')} /> : <p className="muted" data-testid="ft-rank-empty">{t('t.noCost')}</p>}</section>}
        {d.canCosts && d.idle.length > 0 && <section className="mdm-panel" aria-labelledby="ft-idle-h"><h2 id="ft-idle-h">{t('t.rankIdle')}</h2><Bars rows={d.idle} format={(v) => fmtRs(v)} testId="ft-bars-idle" label={t('t.rankIdle')} /></section>}
        <section className="mdm-panel" id="alerts" aria-labelledby="ft-alerts-h"><h2 id="ft-alerts-h">{t('t.alertsTitle')}</h2><p className="muted small">{t('t.alertsWindow')}</p>{d.alerts.length === 0 ? <p className="muted" data-testid="ft-alerts-empty">{t('t.noAlerts')}</p> : <Region label={t('t.alertsTitle')} testid="ft-alerts-region"><table className="data-table" data-testid="ft-alerts"><caption>{t('t.alertsTitle')}</caption><thead><tr><th scope="col">{t('assetCode')}</th><th scope="col">{t('date')}</th><th scope="col">{t('t.alert')}</th><th scope="col">{t('t.detail')}</th></tr></thead><tbody>{d.alerts.map((a, i) => <tr key={i} data-testid="ft-alert-row" data-kind={a.kind}><th scope="row" data-label={t('assetCode')}><Link to={`/plant/equipment?id=${a.equipmentId}`}>{a.assetCode}</Link></th><td data-label={t('date')}>{fmtDate(a.date)}</td><td data-label={t('t.alert')}>{t(`t.ak.${a.kind}`)}</td><td data-label={t('t.detail')}>{a.kind === 'HOURS_MISMATCH' ? t('t.mismatch', { a: fmtQty(a.telematicsHrs), b: fmtQty(a.loggedHrs) }) : t('t.readings', { n: a.readings })}</td></tr>)}</tbody></table></Region>}</section>
        <section className="mdm-panel" aria-labelledby="ft-map-h"><h2 id="ft-map-h">{t('t.mapTitle')}</h2><PositionMap rows={d.positions} />{d.positions.length > 0 && <Region label={t('t.mapTitle')} testid="ft-positions-region"><table className="data-table" data-testid="ft-positions"><caption>{t('t.mapTitle')} <span className="muted">({t('istNote')})</span></caption><thead><tr><th scope="col">{t('assetCode')}</th><th scope="col">{t('t.at')}</th><th scope="col">{t('t.ignition')}</th><th scope="col" className="num">{t('t.engineHours')} (h)</th><th scope="col" className="num">{t('t.fuelLevel')} (l)</th></tr></thead><tbody>{d.positions.map((p) => <tr key={p.equipmentId}><th scope="row" data-label={t('assetCode')}><Link to={`/plant/equipment?id=${p.equipmentId}`}>{p.assetCode}</Link></th><td data-label={t('t.at')}>{p.at.replace('T', ' ').slice(0, 16)}</td><td data-label={t('t.ignition')}>{p.ignition == null ? '—' : p.ignition ? t('yes') : t('no')}</td><td className="num" data-label={t('t.engineHours')}>{n(p.engineHours)}</td><td className="num" data-label={t('t.fuelLevel')}>{n(p.fuelLevel)}</td></tr>)}</tbody></table></Region>}</section>
        {d.candidates.length > 0 && <section className="mdm-panel" aria-labelledby="ft-cand-h"><h2 id="ft-cand-h">{t('t.replacementTitle')}</h2><Region label={t('t.replacementTitle')} testid="ft-candidates-region"><table className="data-table" data-testid="ft-candidates"><caption>{t('t.replacementTitle')}</caption><thead><tr><th scope="col">{t('assetCode')}</th><th scope="col">{t('t.flags')}</th></tr></thead><tbody>{d.candidates.map((c) => <tr key={c.equipmentId}><th scope="row" data-label={t('assetCode')}>{c.assetCode}</th><td data-label={t('t.flags')}>{c.flags.map((k) => t(`t.fl.${k}`)).join(', ')}</td></tr>)}</tbody></table></Region></section>}</>}
    </section>
  );
}
