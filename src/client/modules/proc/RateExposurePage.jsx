import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, usePageTitle } from '../core/pages/ui.jsx';
import { fmtDate, fmtQty, fmtRs, ri, saveCsv } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { Region, useAddressParams } from '../site/records-parts.jsx';
import { Act, Related, Said } from './proc-parts.jsx';

// Project rate exposure (part 15.09, FR-05): the quantity still to buy of each item (the net requirement of the latest MRP run) at the current benchmark against the budgeted rate; a positive figure is an overrun.
// P438: the project is kept in the address and the page says when it was read, which run it is based on and the project it shows (one project at a time, nothing of another); the tiles are the
// totals of the table, whose foot adds the lines up again so the two can be compared, and lines without a rate are counted apart instead of read as zero; an overrun or a saving is said in words as
// well as by its sign; no project, no MRP run and a run with nothing left to buy each say so; the CSV says when it is ready or why it failed. The benchmark and the exposure stay the server's.
const rs = (paise) => (paise == null ? '—' : fmtRs(paise / 100));
const sum = (lines, k) => lines.reduce((s, l) => s + (l[k] == null ? 0 : Number(l[k])), 0);

export default function RateExposurePage() {
  const t = useT('proc'); usePageTitle(t('i.exposureTitle')); const [a, setA] = useAddressParams({ projectId: '' }); const act = useAct('proc');
  const pq = useQuery({ queryKey: ['proc', 'rate-projects'], queryFn: ri.projects, retry: false });
  const q = useQuery({ queryKey: ['proc', 'rate-exposure', a.projectId], queryFn: () => ri.exposure(a.projectId), enabled: Boolean(a.projectId), retry: false });
  if (pq.error?.status === 403) return <NoPermission what={t('i.exposureTitle')} permission="proc.rate_intel.view" />;
  if (pq.isPending) return <Skeleton label={t('i.exposureTitle')} rows={3} />;
  if (pq.isError) return <ErrorState error={pq.error} onRetry={pq.refetch} />;
  const d = q.data; const lines = d?.lines ?? [];
  const exportCsv = () => act.run('csv', async () => saveCsv(`rate-exposure-${d.project.code}.csv`, [[t('i.item'), t('i.remaining'), t('i.budgetRate'), t('i.currentRate'), t('i.deltaPct'), t('i.exposure')], ...lines.map((l) => [`${l.code} ${l.name}`, l.remainingQty, l.budgetRate == null ? '' : l.budgetRate / 100, l.currentRate == null ? '' : l.currentRate / 100, l.deltaPct ?? '', l.exposure == null ? '' : l.exposure / 100])]), t('cls.fileReady'));
  const word = (v) => (v == null ? '' : v > 0 ? t('i.overrun') : v < 0 ? t('i.saving') : t('i.even'));
  return (
    <section className="hr-cls bd-pages" aria-labelledby="re-h" data-testid="proc-re"><PageHeader id="re-h" title={t('i.exposureTitle')} subtitle={t('i.exposureIntro')} />
      <Related t={t} links={[{ to: '/proc/rate-intelligence', text: t('i.title'), testid: 're-intel' }, { to: '/proc/mrp', text: t('i.runMrp'), testid: 're-mrp' }]} />
      <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('i.exposureTitle')} data-testid="re-params"><div className="form-grid">
        <Field label={t('x.project')} name="projectId"><select id="re-project-i" value={a.projectId} onChange={(ev) => setA({ projectId: ev.target.value })} data-testid="re-project"><option value="">{t('x.choose')}</option>{pq.data.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field></div></form>
      {!a.projectId ? <p className="muted" data-testid="re-pick">{t('i.pickProject')}</p> : q.isPending ? <Skeleton label={t('i.exposureTitle')} rows={3} /> : q.isError ? (q.error?.status === 403 ? <NoPermission what={t('i.exposureTitle')} permission="proc.rate_intel.view" /> : <ErrorState error={q.error} onRetry={q.refetch} />)
        : <>
          <AsOf query={q} t={t} testid="re-asof" />
          {!d.run ? <section aria-labelledby="re-empty-h" data-testid="re-empty"><h2 id="re-empty-h">{t('i.noRunTitle')}</h2><p className="muted">{t('i.noRunBody')}</p></section>
            : <>
              <p data-testid="re-scope">{d.project.code} · {d.project.name} · {t('i.basedOn')} <strong>{d.run.docNo}</strong>{d.run.at ? ` (${fmtDate(d.run.at.slice(0, 10))})` : ''}</p>
              <KpiRow label={t('i.exposureTitle')} testid="re-tiles">
                <KpiTile kind="money" tone={d.totals.exposure > 0 ? 'error' : 'neutral'} label={`${t('i.netExposure')} · ${word(d.totals.exposure)}`} amount={d.totals.exposure / 100} value={rs(d.totals.exposure)} testid="re-total-tile" valueTestid="re-total" />
                <KpiTile kind="money" label={t('i.over')} amount={d.totals.over / 100} value={rs(d.totals.over)} testid="re-over-tile" valueTestid="re-over" />
                <KpiTile kind="money" label={t('i.under')} amount={d.totals.under / 100} value={rs(d.totals.under)} testid="re-under-tile" valueTestid="re-under" />
                <KpiTile kind="count" tone={d.totals.unpriced ? 'warning' : 'neutral'} label={t('i.unpricedTile')} value={d.totals.unpriced ?? 0} testid="re-unpriced-tile" valueTestid="re-unpriced-n" />
              </KpiRow>
              {lines.length === 0 ? <p className="muted" data-testid="re-nothing">{t('i.nothingToBuy')}</p>
                : <Region label={t('i.exposureTitle')} testid="re-region"><table className="data-table" data-testid="re-table"><caption>{d.project.code} · {d.project.name}</caption><thead><tr><th scope="col">{t('i.item')}</th><th scope="col" className="num">{t('i.remaining')}</th><th scope="col" className="num">{t('i.budgetRate')}</th><th scope="col" className="num">{t('i.currentRate')}</th><th scope="col" className="num">{t('i.deltaPct')}</th><th scope="col" className="num">{t('i.exposure')}</th></tr></thead>
                  <tbody>{lines.map((l) => <tr key={l.itemId} data-testid="re-row"><th scope="row">{l.code} {l.name}</th><td className="num">{fmtQty(l.remainingQty)} {l.uom}</td><td className="num">{rs(l.budgetRate)}{l.budgetRateFrom && <span className="muted small"> {t(`i.from.${l.budgetRateFrom}`)}</span>}</td><td className="num">{rs(l.currentRate)}{!l.enough && <span className="muted small"> ({t('i.fewObs')})</span>}</td><td className="num">{l.deltaPct == null ? '—' : `${l.deltaPct}%`}</td><td className="num" data-testid="re-exposure">{l.exposure == null ? <span className="muted">{t('i.unpricedLine')}</span> : <>{rs(l.exposure)} <span className="muted small">{word(l.exposure)}</span></>}</td></tr>)}</tbody>
                  <tfoot><tr><th scope="row">{t('cls.total')}</th><td className="num" data-testid="re-rows">{lines.length}</td><td colSpan={3} /><td className="num" data-testid="re-foot">{rs(sum(lines, 'exposure'))}</td></tr></tfoot></table></Region>}
              {d.totals.unpriced > 0 && <p className="muted" data-testid="re-unpriced">{t('i.unpriced', { n: d.totals.unpriced })}</p>}
              <Said t={t} act={act} fallback="re-h" testid="re" />
              {lines.length > 0 && <div className="pr-actions pr-big pr-form no-print"><Act t={t} act={act} k="csv" label={t('i.exportCsv')} onClick={exportCsv} testid="re-export" /></div>}
            </>}
        </>}
    </section>
  );
}
