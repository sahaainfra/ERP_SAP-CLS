import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { Bars } from '../proc/AnaParts.jsx';
import { fmtDate, fmtQty, fmtRs, hr } from './api.js';
import { ExportButton } from './PlantParts.jsx';
import { Related, Said, useAddress, usePlantAct } from './plant-cls.jsx';
import { checkPeriod } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Hire cost against owned cost (part 17.06, FR-05): per equipment class, what hired machines cost an hour (certified hire-in bills) against what owned machines cost an hour (purchase value over a working life, plus fuel and maintenance).
// P509: the period is kept in the address, so a link, a reload or Back shows the same report; a period that is not real, in the wrong order or longer than 800 days is said at its field and
// nothing is asked. What the report covers (period, the working life the purchase value is spread over) is said above it with when it was read. Each class shows the parts its cost an hour is made
// of (hire: certified bills over billed hours; owned: owning share, fuel and maintenance over logged hours), and the table ends with a total row. Where there are no hours to divide by, a dash is
// shown and the reason said, never a division by zero. Costs are shown to those who may see rates; the export is the same period and is offered to those who may export.
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10); const back = (n) => new Date(Date.parse(`${today()}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const per = (cost, hours) => (cost == null || !(hours > 0) ? null : Math.round(cost / hours));
export default function HireComparisonPage() {
  const t = useT('plant'); usePageTitle(t('h.comparisonTitle')); const act = usePlantAct(); const session = useSession(); const perms = session.data?.permissions ?? [];
  const [f, set] = useAddress({ from: back(179), to: today() }); const bad = checkPeriod(f, { maxDays: 800 }); const ok = Object.keys(bad).length === 0;
  const q = useQuery({ queryKey: ['plant', 'hire-cmp', f.from, f.to], queryFn: () => hr.comparison({ from: f.from, to: f.to }), retry: false, enabled: ok });
  if (q.error?.status === 403) return <NoPermission what={t('h.comparisonTitle')} permission="plant.hire.report" />;
  const shown = { ...act, error: act.error ?? (ok ? null : mineOf(t, bad)) }; const fieldOf = { from: ['hp-from-i', t('h.from')], to: ['hp-to-i', t('h.to')] };
  const d = q.data; const rs = (v) => (v == null ? '—' : fmtRs(v)); const costs = Boolean(d?.canRates);
  const sum = (k) => (d ? d.rows.reduce((a, r) => a + (r[k] ?? 0), 0) : 0);
  const tot = d ? { hireBills: sum('hireBills'), hireHours: sum('hireHours'), hireCost: sum('hireCost'), ownedMachines: sum('ownedMachines'), ownedHours: sum('ownedHours'), owningCost: sum('owningCost'), fuelCost: sum('fuelCost'), maintenanceCost: sum('maintenanceCost') } : null;
  const ownedTotal = tot ? tot.owningCost + tot.fuelCost + tot.maintenanceCost : 0;
  const noHours = d ? d.rows.some((r) => r.verdict === 'NA') : false;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="hp-h" data-testid="plant-hire-comparison"><PageHeader id="hp-h" title={t('h.comparisonTitle')} subtitle={t('h.comparisonIntro', { n: fmtQty(d?.lifeHours ?? 0) })} />
      <Related t={t} links={[{ to: '/plant/hire-agreements', text: t('h.agreementsTitle'), testid: 'hp-agreements' }, { to: '/plant/owning-cost', text: t('t.costTitle'), testid: 'hp-owning', show: perms.includes('plant.fleet.costs') }]} testid="hp-related" />
      <form className="mdm-panel pr-form no-print" noValidate onSubmit={(e) => e.preventDefault()} aria-label={t('filters')} data-testid="hp-params"><div className="form-grid">
        <Field label={t('h.from')} name="from" error={shown.error}><input id="hp-from-i" type="date" value={f.from} max={today()} onChange={(ev) => set('from', ev.target.value)} data-testid="hp-from" /></Field>
        <Field label={t('h.to')} name="to" error={shown.error}><input id="hp-to-i" type="date" value={f.to} min={f.from || undefined} max={today()} onChange={(ev) => set('to', ev.target.value)} data-testid="hp-to" /></Field></div></form>
      <div className="pr-actions pr-big no-print">{ok && perms.includes('plant.hire_agreement.export') && <ExportButton query={{ kind: 'comparison', from: f.from, to: f.to }} name="hire-vs-owned.csv" path="/hire/export" testId="hp-export" />}<button type="button" className="btn" onClick={() => window.print()} data-testid="hp-print">{t('print')}</button></div>
      <Said t={t} act={shown} fieldOf={fieldOf} fallback="hp-h" testid="hp" />
      {!ok ? null : q.isPending ? <Skeleton label={t('h.comparisonTitle')} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
        <AsOf query={q} t={t} testid="hp-asof" />
        <p className="muted small" data-testid="hp-scope">{t('h.cmpScope', { from: fmtDate(d.from), to: fmtDate(d.to), n: fmtQty(d.lifeHours) })}</p>
        {d.rows.length === 0 ? <div className="mdm-panel" data-testid="hp-empty"><h2>{t('h.cmpEmptyTitle')}</h2><p className="muted">{t('h.cmpEmptyBody')}</p></div> : <>
          {d.chart.length > 0 && <section className="mdm-panel" aria-labelledby="hp-chart-h"><h2 id="hp-chart-h">{t('h.hirePerHour')}</h2><Bars rows={d.chart} format={(n) => fmtRs(n)} testId="hp-bars" label={t('h.hirePerHour')} /></section>}
          <Region label={t('h.comparisonTitle')} testid="hp-region"><table className="data-table" data-testid="hp-table"><caption>{t('h.comparisonTitle')} · {fmtDate(d.from)} – {fmtDate(d.to)}{costs ? ` · ${t('h.perHourUnit')}` : ''}</caption>
            <thead><tr><th scope="col">{t('h.class')}</th><th scope="col" className="num">{t('h.hireBills')}</th><th scope="col" className="num">{t('h.hireHours')} (h)</th>{costs && <th scope="col" className="num">{t('h.hireCost')}</th>}<th scope="col" className="num">{t('h.hirePerHour')}</th><th scope="col" className="num">{t('h.ownedMachines')}</th><th scope="col" className="num">{t('h.ownedHours')} (h)</th>{costs && <><th scope="col" className="num">{t('h.owningCost')}</th><th scope="col" className="num">{t('h.fuelCost')}</th><th scope="col" className="num">{t('h.maintCost')}</th></>}<th scope="col" className="num">{t('h.ownedPerHour')}</th><th scope="col">{t('h.verdict')}</th></tr></thead>
            <tbody>{d.rows.map((r) => <tr key={r.classItemId} data-testid="hp-row" data-verdict={r.verdict}><th scope="row" data-label={t('h.class')}>{r.class}</th><td className="num" data-label={t('h.hireBills')}>{r.hireBills}</td><td className="num" data-label={t('h.hireHours')}>{fmtQty(r.hireHours)}</td>{costs && <td className="num" data-label={t('h.hireCost')}>{rs(r.hireCost)}</td>}<td className="num" data-label={t('h.hirePerHour')}>{rs(r.hirePerHour)}</td><td className="num" data-label={t('h.ownedMachines')}>{r.ownedMachines}</td><td className="num" data-label={t('h.ownedHours')}>{fmtQty(r.ownedHours)}</td>{costs && <><td className="num" data-label={t('h.owningCost')}>{rs(r.owningCost)}</td><td className="num" data-label={t('h.fuelCost')}>{rs(r.fuelCost)}</td><td className="num" data-label={t('h.maintCost')}>{rs(r.maintenanceCost)}</td></>}<td className="num" data-label={t('h.ownedPerHour')}>{rs(r.ownedPerHour)}</td><td data-label={t('h.verdict')} className={r.verdict === 'HIRE_DEARER' ? 'field-error' : undefined}>{t(`h.vd.${r.verdict}`)}</td></tr>)}</tbody>
            <tfoot><tr data-testid="hp-total"><th scope="row">{t('l.total2')}</th><td className="num">{tot.hireBills}</td><td className="num" data-testid="hp-total-hire-hours">{fmtQty(tot.hireHours)}</td>{costs && <td className="num">{fmtRs(tot.hireCost)}</td>}<td className="num" data-testid="hp-total-hire-rate">{costs ? rs(per(tot.hireCost, tot.hireHours)) : '—'}</td><td className="num">{tot.ownedMachines}</td><td className="num" data-testid="hp-total-owned-hours">{fmtQty(tot.ownedHours)}</td>{costs && <><td className="num">{fmtRs(tot.owningCost)}</td><td className="num">{fmtRs(tot.fuelCost)}</td><td className="num">{fmtRs(tot.maintenanceCost)}</td></>}<td className="num" data-testid="hp-total-owned-rate">{costs ? rs(per(ownedTotal, tot.ownedHours)) : '—'}</td><td /></tr></tfoot></table></Region>
          <p className="muted small" data-testid="hp-basis">{t('h.cmpBasis')}{noHours ? ` ${t('h.cmpNoHours')}` : ''}{costs ? '' : ` ${t('h.cmpNoRates')}`}</p></>}</>}
    </section>
  );
}
