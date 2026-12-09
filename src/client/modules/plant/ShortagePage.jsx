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
import { ExportButton } from './PlantParts.jsx';

const surplusLimit = 100;

function GapTable({ rows, shortage, t, unit }) {
  const title = t(shortage ? 'r.shortage' : 'r.surplus');
  return <section>
    <h2>{title}</h2>
    {rows.length === 0 ? <p className="muted" data-testid={shortage ? 'sh-empty' : 'sh-surplus-empty'}>{t(shortage ? 'r.noShortage' : 'r.noSurplus')}</p> : <>
      {!shortage && rows.length > surplusLimit && <p>{t('r.surplusShown', { shown: surplusLimit, total: rows.length })}</p>}
      <Region label={title}>
        <table className="data-table" data-testid={shortage ? 'sh-table' : 'sh-surplus'}>
          <caption>{unit}</caption>
          <thead><tr>
            <th scope="col">{t('project')}</th><th scope="col">{t('r.resource')}</th><th scope="col">{t('r.week')}</th>
            {shortage && <><th scope="col" className="num">{t('r.demand')}</th><th scope="col" className="num">{t('r.supply')}</th></>}
            <th scope="col" className="num">{title}</th>{shortage && <th scope="col">{t('r.surplusAt')}</th>}
          </tr></thead>
          <tbody>{(shortage ? rows : rows.slice(0, surplusLimit)).map(row =>
            <tr key={`${row.projectId}-${row.key}-${row.week}`} data-testid={shortage ? 'sh-row' : undefined}>
              <th scope="row">{row.project}</th><td>{row.label}</td><td><time dateTime={row.week}>{fmtDate(row.week)}</time></td>
              {shortage && <><td className="num">{fmtQty(row.demand)}</td><td className="num">{fmtQty(row.supply)}</td></>}
              <td className={shortage ? 'num field-error' : 'num'}>{fmtQty(shortage ? row.shortage : row.surplus)}</td>
              {shortage && <td>{row.sources.length ? <ul className="pl-list">{row.sources.map(source =>
                <li key={source.projectId ?? 'pool'}>{source.project} {fmtQty(source.qty)}</li>)}</ul> : t('r.nowhere')}</td>}
            </tr>)}</tbody>
        </table>
      </Region>
    </>}
  </section>;
}

function GapResults({ data, t }) {
  const { type, weeks, totals, shortages, surplus } = data;
  const unit = t(type === 'PLANT' ? 'r.machineWeeks' : 'r.personWeeks');
  const weeklyUnit = t(type === 'PLANT' ? 'r.weeklyMachines' : 'r.weeklyPeople');
  return <>
    <p data-testid="sh-scope">{t('r.scope', {
      type: t(`r.rt.${type}`), count: weeks.length, first: fmtDate(weeks[0]), last: fmtDate(weeks.at(-1)),
    })}</p>
    <KpiRow>
      <KpiTile label={t('r.shortage')} value={fmtQty(totals.shortage)} unit={unit} kind="quantity" data-testid="sh-total-shortage" />
      <KpiTile label={t('r.surplus')} value={fmtQty(totals.surplus)} unit={unit} kind="quantity" data-testid="sh-total-surplus" />
    </KpiRow>
    <GapTable rows={shortages} shortage t={t} unit={weeklyUnit} />
    <GapTable rows={surplus} t={t} unit={weeklyUnit} />
  </>;
}

export default function ShortagePage() {
  const t = useT('plant');
  const title = t('r.shortageTitle');
  usePageTitle(title);
  const { data: session } = useSession();
  const permissions = session?.permissions ?? [];
  const [type, setType] = useState('LABOUR');
  const [weeks, setWeeks] = useState(8);
  const query = useQuery({
    queryKey: ['plant', 'gaps', type, weeks], queryFn: () => cp.gaps({ type, weeks }), retry: false,
  });
  if (query.error?.status === 403) return <NoPermission what={title} permission="plant.capacity.view" />;

  return <section className="cp-report" aria-labelledby="sh-h" data-testid="plant-shortage">
    <PageHeader id="sh-h" title={title} subtitle={t('r.shortageIntro')} />
    <div className="mdm-panel no-print pr-form">
      <div className="form-grid">
        <label className="field">{t('r.type')}<select value={type} onChange={ev => setType(ev.target.value)} data-testid="sh-type">
          {['LABOUR', 'PLANT'].map(key => <option key={key} value={key}>{t(`r.rt.${key}`)}</option>)}
        </select></label>
        <label className="field">{t('r.weeks')}<select value={weeks} onChange={ev => setWeeks(Number(ev.target.value))} data-testid="sh-weeks">
          {[4, 8, 12, 26].map(n => <option key={n} value={n}>{n}</option>)}
        </select></label>
      </div>
      <div className="actions-row">
        <Link to="/plant/capacity">{t('r.capacityTitle')}</Link>
        {permissions.includes('plant.resource_plan.view') && permissions.includes('plant.resource_plan.create') && <Link to="/plant/resource-plans?new=1">{t('r.newPlan')}</Link>}
        {query.isSuccess && permissions.includes('plant.capacity.export') && <ExportButton query={{ type, weeks }} name="shortages.csv" path="/capacity/export" testId="sh-export" />}
      </div>
    </div>
    {query.isPending ? <Skeleton label={title} rows={5} /> : query.isError
      ? <ErrorState error={query.error} onRetry={query.refetch} />
      : <GapResults data={query.data} t={t} />}
  </section>;
}
