import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { Bars } from '../proc/AnaParts.jsx';
import { fmtDate, fmtQty, fmtRs, lg, pl } from './api.js';
import { ExportButton } from './PlantParts.jsx';
import { Related, Said, useAddress, usePlantAct } from './plant-cls.jsx';
import { checkPeriod } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Utilisation and availability (part 17.03, FR-04, FR-05): by equipment, class or site for a period. Utilisation is the working hours over the hours available (the days on site less breakdown); availability is the hours available over the calendar.
// Only verified logs count; the hours waiting for verification are shown apart. A row opens its logs; costs are shown to those who may see them.
// P497: decision first. Four figures lead (utilisation, availability, working hours and the hours still waiting for verification, which opens the verification list); they are the total row of the
// table, so the tiles and the table always agree. Where nothing was available (no days on site, a machine broken down all period) a percentage is shown as a dash, never a division by zero. The period,
// grouping, project and the open row are kept in the address; a period that is not a real one in order, or longer than the 400 days the server reports on, is said at its field and nothing is asked.
// When the report was read is shown.
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10); const back = (n) => new Date(Date.parse(`${today()}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const pct = (v) => (v == null ? '—' : `${v}%`); const GROUPS = ['equipment', 'class', 'site'];
export default function UtilisationPage() {
  const t = useT('plant'); usePageTitle(t('l.utilTitle')); const act = usePlantAct();
  const [f, set] = useAddress({ from: back(29), to: today(), groupBy: 'class', projectId: '', open: '' }); const groupBy = GROUPS.includes(f.groupBy) ? f.groupBy : 'class';
  const bad = checkPeriod(f, { maxDays: 400 }); const ok = Object.keys(bad).length === 0; const query = { from: f.from, to: f.to, groupBy, projectId: f.projectId };
  const oq = useQuery({ queryKey: ['plant', 'options'], queryFn: pl.options, retry: false }); const q = useQuery({ queryKey: ['plant', 'util', query], queryFn: () => lg.utilisation(query), enabled: ok, retry: false });
  const row = q.data?.rows.find((r) => String(r.key) === f.open) ?? null;
  const dq = useQuery({ queryKey: ['plant', 'util-drill', query, f.open], queryFn: () => lg.records({ from: f.from, to: f.to, projectId: f.projectId, ...(groupBy === 'equipment' ? { equipmentId: row.equipmentId } : groupBy === 'class' ? { classItemId: row.classItemId } : { siteId: row.siteId, projectId: row.projectId }) }), enabled: Boolean(row), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('l.utilTitle')} permission="plant.log.report" />;
  const pick = (k, v) => { set(k, v); if (k !== 'open') set('open', ''); };
  const shown = { ...act, error: act.error ?? (ok ? null : mineOf(t, bad)) }; const fieldOf = { from: ['ut-from-i', t('a.from')], to: ['ut-to-i', t('a.to')] };
  const d = q.data; const o = oq.data; const cell = (v) => fmtQty(v);
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ut-h" data-testid="plant-util"><PageHeader id="ut-h" title={t('l.utilTitle')} subtitle={t('l.utilIntro', { h: d?.availableHoursPerDay ?? '—' })} />
      <Related t={t} links={[{ to: '/plant/logs', text: t('l.logsTitle'), testid: 'ut-logs' }, { to: '/plant/log-verification', text: t('l.verifyTitle'), testid: 'ut-verify' }, { to: '/plant/gantt', text: t('a.ganttTitle'), testid: 'ut-gantt' }]} testid="ut-related" />
      <form className="mdm-panel pr-form no-print" noValidate onSubmit={(e) => e.preventDefault()} aria-label={t('filters')} data-testid="ut-params"><div className="form-grid">
        <Field label={t('l.groupBy')} name="groupBy" error={null}><select id="ut-group-i" value={groupBy} onChange={(ev) => pick('groupBy', ev.target.value)} data-testid="ut-group">{GROUPS.map((g) => <option key={g} value={g}>{t(`l.gb.${g}`)}</option>)}</select></Field>
        <Field label={t('project')} name="projectId" error={null}><select id="ut-project-i" value={f.projectId} onChange={(ev) => pick('projectId', ev.target.value)} data-testid="ut-project"><option value="">{t('allProjects')}</option>{(o?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
        <Field label={t('a.from')} name="from" error={shown.error}><input id="ut-from-i" type="date" value={f.from} max={today()} onChange={(ev) => pick('from', ev.target.value)} data-testid="ut-from" /></Field>
        <Field label={t('a.to')} name="to" error={shown.error}><input id="ut-to-i" type="date" value={f.to} min={f.from || undefined} onChange={(ev) => pick('to', ev.target.value)} data-testid="ut-to" /></Field></div></form>
      <div className="pr-actions pr-big no-print">{ok && <ExportButton query={query} name="equipment-utilisation.csv" path="/utilisation/export" testId="ut-export" />}<button type="button" className="btn" onClick={() => window.print()} data-testid="ut-print">{t('print')}</button></div>
      <Said t={t} act={shown} fieldOf={fieldOf} fallback="ut-h" testid="ut" />
      {!ok ? null : q.isPending ? <Skeleton label={t('l.utilTitle')} rows={5} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
        <AsOf query={q} t={t} testid="ut-asof" />
        <KpiRow testid="ut-tiles" label={`${t('l.utilTitle')} · ${fmtDate(d.from)} – ${fmtDate(d.to)}`}>
          <KpiTile label={t('l.utilPctShort')} kind="percent" value={pct(d.total.utilisationPct)} testid="ut-tile-util" valueTestid="ut-tile-util-v" />
          <KpiTile label={t('l.availPct')} kind="percent" value={pct(d.total.availabilityPct)} testid="ut-tile-avail" />
          <KpiTile label={t('l.working')} kind="time" value={cell(d.total.working)} unit="h" testid="ut-tile-working" />
          <KpiTile label={t('l.pending')} kind="time" value={cell(d.total.pending)} unit="h" tone={Number(d.total.pending) > 0 ? 'warning' : 'neutral'} to="/plant/log-verification" testid="ut-tile-pending" valueTestid="ut-tile-pending-v" />
        </KpiRow>
        <p className="muted small" data-testid="ut-basis">{t('l.utilBasis')}</p>
        {d.rows.length === 0 ? <div className="mdm-panel" data-testid="ut-empty"><h2>{t('l.utilEmptyTitle')}</h2><p className="muted">{t('l.utilEmptyBody')}</p><Link to="/plant/log-entry">{t('l.entryTitle')}</Link></div> : <>
          <section className="mdm-panel" aria-labelledby="ut-bars-h"><h2 id="ut-bars-h">{t('l.utilPct')}</h2><Bars rows={d.chart} format={(n) => `${n}%`} testId="ut-bars" label={t('l.utilPct')} /></section>
          <Region label={t('l.utilTitle')} testid="ut-region"><table className="data-table" data-testid="ut-table"><caption>{t(`l.gb.${d.groupBy}`)} · {fmtDate(d.from)} – {fmtDate(d.to)}</caption><thead><tr><th scope="col">{t(`l.gb.${d.groupBy}`)}</th><th scope="col" className="num">{t('l.machines')}</th><th scope="col" className="num">{t('l.daysOnSite')}</th><th scope="col" className="num">{t('l.calendar')}</th><th scope="col" className="num">{t('l.working')}</th><th scope="col" className="num">{t('l.idle')}</th><th scope="col" className="num">{t('l.breakdown')}</th><th scope="col" className="num">{t('l.pending')}</th><th scope="col" className="num">{t('l.utilPctShort')}</th><th scope="col" className="num">{t('l.availPct')}</th><th scope="col" className="num">{t('l.fuel')}</th>{d.canCosts && <th scope="col" className="num">{t('l.cost')}</th>}</tr></thead>
            <tbody>{d.rows.map((r) => <tr key={r.key} data-testid="ut-row"><th scope="row" data-label={t(`l.gb.${d.groupBy}`)}><button type="button" className="link-button" onClick={() => set('open', f.open === String(r.key) ? '' : String(r.key))} aria-expanded={f.open === String(r.key)} aria-controls="ut-drill" data-testid="ut-open">{r.label}</button></th><td className="num" data-label={t('l.machines')}>{r.machines}</td><td className="num" data-label={t('l.daysOnSite')}>{r.days}</td><td className="num" data-label={t('l.calendar')}>{cell(r.calendar)}</td><td className="num" data-label={t('l.working')}>{cell(r.working)}</td><td className="num" data-label={t('l.idle')}>{cell(r.idle)}</td><td className="num" data-label={t('l.breakdown')}>{cell(r.breakdown)}</td><td className="num" data-label={t('l.pending')}>{cell(r.pending)}</td><td className="num" data-label={t('l.utilPctShort')} data-testid="ut-util">{pct(r.utilisationPct)}</td><td className="num" data-label={t('l.availPct')} data-testid="ut-avail">{pct(r.availabilityPct)}</td><td className="num" data-label={t('l.fuel')}>{cell(r.fuel)}</td>{d.canCosts && <td className="num" data-label={t('l.cost')}>{fmtRs(r.cost)}</td>}</tr>)}</tbody>
            <tfoot><tr data-testid="ut-total"><th scope="row">{t('l.total2')}</th><td className="num">{d.total.machines}</td><td className="num">{d.total.days}</td><td className="num">{cell(d.total.calendar)}</td><td className="num">{cell(d.total.working)}</td><td className="num">{cell(d.total.idle)}</td><td className="num">{cell(d.total.breakdown)}</td><td className="num">{cell(d.total.pending)}</td><td className="num" data-testid="ut-total-util">{pct(d.total.utilisationPct)}</td><td className="num">{pct(d.total.availabilityPct)}</td><td className="num">{cell(d.total.fuel)}</td>{d.canCosts && <td className="num">{fmtRs(d.total.cost)}</td>}</tr></tfoot></table></Region></>}
        {row && <section id="ut-drill" className="mdm-panel" aria-labelledby="ut-drill-h" data-testid="ut-drill"><h2 id="ut-drill-h">{row.label}</h2>{dq.isPending ? <Skeleton label={t('l.logsTitle')} rows={3} /> : dq.isError ? <ErrorState error={dq.error} onRetry={dq.refetch} /> : dq.data.rows.length === 0 ? <p className="muted">{t('noRecords')}</p> :
          <Region label={row.label} testid="ut-drill-region"><table className="data-table"><caption>{t('l.logsTitle')} · {row.label}</caption><thead><tr><th scope="col">{t('l.log')}</th><th scope="col">{t('assetCode')}</th><th scope="col">{t('l.date')}</th><th scope="col" className="num">{t('l.working')}</th><th scope="col">{t('state')}</th></tr></thead><tbody>{dq.data.rows.map((r) => <tr key={r.id} data-testid="ut-drill-row"><th scope="row" data-label={t('l.log')}><Link to={`/plant/logs?id=${r.id}`}>{r.docNo}</Link></th><td data-label={t('assetCode')}>{r.assetCode}</td><td data-label={t('l.date')}>{fmtDate(r.date)}</td><td className="num" data-label={t('l.working')}>{fmtQty(r.workingHrs)}</td><td data-label={t('state')}>{t(`rs.${r.status}`)}</td></tr>)}</tbody></table></Region>}</section>}</>}
    </section>
  );
}
