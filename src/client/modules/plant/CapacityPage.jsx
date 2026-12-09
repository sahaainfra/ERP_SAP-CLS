import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { useSession } from '../core/api/index.js';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { Region } from '../site/records-parts.jsx';
import { fmtDate, fmtQty, cp } from './api.js';
import { usePlantAct } from './plant-cls.jsx';

function CapacityResults({ data, t }) {
  const { rows, totals, weeks, type } = data;
  const totalUnit = t(type === 'PLANT' ? 'r.machineWeeks' : 'r.personWeeks');
  const caption = t('r.scope', {
    type: t(`r.rt.${type}`), count: weeks.length,
    first: fmtDate(weeks[0]), last: fmtDate(weeks.at(-1)),
  });

  return <>
    <p data-testid="cp-scope">{caption}</p>
    <KpiRow data-testid="cp-tiles">
      <KpiTile label={t('r.shortage')} value={fmtQty(totals.shortage)} unit={totalUnit} kind="quantity" data-testid="cp-tile-shortage" />
      <KpiTile label={t('r.surplus')} value={fmtQty(totals.surplus)} unit={totalUnit} kind="quantity" data-testid="cp-tile-surplus" />
      <KpiTile label={t('r.shortageRows')} value={totals.shortageRows} kind="quantity" data-testid="cp-tile-rows" />
    </KpiRow>
    {rows.length === 0 ? <div className="mdm-panel" data-testid="cp-empty"><h2>{t('r.emptyTitle')}</h2><p>{t('r.emptyBody')}</p></div> : <>
      <p>{t('r.capacityLegend')}</p>
      <Region label={t('r.capacityTitle')} testid="cp-region">
        <table className="data-table" data-testid="cp-grid">
          <caption>{t(type === 'PLANT' ? 'r.weeklyMachines' : 'r.weeklyPeople')}</caption>
          <thead><tr>
            <th scope="col">{t('project')}</th><th scope="col">{t('r.resource')}</th>
            {weeks.map(week => <th scope="col" className="num" key={week}><time dateTime={week}>{fmtDate(week)}</time></th>)}
          </tr></thead>
          <tbody>{rows.map(row => <tr key={`${row.projectId}-${row.key}`} data-testid="cp-row" data-project={row.project} data-key={row.key}>
            <th scope="row">{row.project}</th><td>{row.label}</td>
            {row.cells.map(cell => {
              const balance = row.projectId ? cell.gap : cell.supply;
              const detail = t('r.cellTitle', { d: fmtQty(cell.demand), s: fmtQty(cell.supply) });
              return <td className="num" key={cell.week} data-gap={cell.gap} data-testid="cp-cell"
                data-balance={row.projectId && balance !== 0 ? (balance < 0 ? 'shortage' : 'surplus') : undefined}>
                <strong>{row.projectId && balance > 0 ? '+' : ''}{fmtQty(balance)}</strong>
                <small className="cp-cell-detail">{detail}</small>
              </td>;
            })}
          </tr>)}</tbody>
        </table>
      </Region>
    </>}
  </>;
}

export default function CapacityPage() {
  const t = useT('plant');
  usePageTitle(t('r.capacityTitle'));
  const [type, setType] = useState('LABOUR');
  const [weeks, setWeeks] = useState(8);
  const { data: session } = useSession();
  const permissions = session?.permissions ?? [];
  const action = usePlantAct();
  const query = useQuery({
    queryKey: ['plant', 'capacity', type, weeks],
    queryFn: () => cp.heatmap({ type, weeks }), retry: false,
  });
  if (query.error?.status === 403) return <NoPermission what={t('r.capacityTitle')} permission="plant.capacity.view" />;

  return <section className="cp-report" aria-labelledby="cp-h" data-testid="plant-capacity">
    <PageHeader id="cp-h" title={t('r.capacityTitle')} subtitle={t('r.capacityIntro')} />
    <div className="mdm-panel no-print pr-form" data-testid="cp-params">
      <div className="form-grid">
        <label className="field">{t('r.type')}<select value={type} onChange={ev => setType(ev.target.value)} data-testid="cp-type">
          {['LABOUR', 'PLANT'].map(key => <option key={key} value={key}>{t(`r.rt.${key}`)}</option>)}
        </select></label>
        <label className="field">{t('r.weeks')}<select value={weeks} onChange={ev => setWeeks(Number(ev.target.value))} data-testid="cp-weeks">
          {[4, 8, 12, 26].map(n => <option key={n} value={n}>{n}</option>)}
        </select></label>
      </div>
      <div className="actions-row">
        <Link to="/plant/shortage-surplus">{t('r.shortageTitle')}</Link>
        {permissions.includes('plant.resource_plan.view') && <Link to="/plant/resource-plans">{t('r.plansTitle')}</Link>}
        {permissions.includes('plant.capacity.refresh') && <button type="button" className="btn" disabled={Boolean(action.busy)} aria-busy={Boolean(action.busy)}
          onClick={() => action.run('refresh', cp.refresh, t('r.refreshed'))} data-testid="cp-refresh">
          {action.busy ? t('cls.working') : t('r.refresh')}
        </button>}
      </div>
    </div>
    {action.note && <p className="mdm-banner" role="status" data-testid="cp-note">{action.note}</p>}
    {action.error && <p className="field-error" role="alert">{action.error.form}</p>}
    {query.isPending ? <Skeleton label={t('r.capacityTitle')} rows={5} /> : query.isError
      ? <ErrorState error={query.error} onRetry={query.refetch} />
      : <CapacityResults data={query.data} t={t} />}
  </section>;
}
