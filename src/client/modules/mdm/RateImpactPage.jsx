import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, NoPermission } from '../../platform/feedback/states.jsx';
import { ErrorSummary } from '../../platform/forms/index.js';
import { formatDate, formatDateTime, toCsv } from '../../platform/format.js';
import ItemSelector from '../../platform/items/ItemSelector.jsx';
import { Field, Link, downloadCsv, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { ANALYSIS_STATUS, rates, todayIST } from './api.js';
import { inr } from './RateAnalysesPage.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../platform/design/Kpi.jsx';
import { useT } from '../../platform/i18n/index.js';
import './RateImpactPage.css';

// Rate Change Impact (report, part 06.06, FR-05, T-02): choose a resource (cement, a labour trade, an equipment) and its new rate (or leave it empty for the library's rate in force); every current analysis
// that uses it (released, or a draft or amendment in progress) is recomputed through the calculation engine: old and new unit rate, the difference and the percentage, largest first, with a bar for each
// and the total; each row opens its analysis. Nothing is saved. Export CSV.
// P168: the question is checked on the page (a resource, a rate above zero with up to 4 decimals, a state of 2 or 3 letters) with an error summary that links to the field; the entries are kept on any
// error; the question is in the address, so a reload, a link or Back from an analysis shows the same answer; the rate the library gives today is said when no new rate is typed; progress while it is
// worked out, a failure said with Try again; the export holds exactly the rows shown, named after the resource; 44 px targets.
const DEC4 = /^\d{1,12}(\.\d{1,4})?$/;
/** The question of the address: { itemId, newRate, region } (anything malformed is left out for the form to show). */
export const fromSearch = (search) => {
  const p = new URLSearchParams(search);
  const itemId = Number(p.get('item'));
  return { itemId: Number.isInteger(itemId) && itemId > 0 ? itemId : null, newRate: p.get('rate') ?? '', region: (p.get('state') ?? '').toUpperCase().slice(0, 3) };
};
/** What is wrong with the question before it is asked. */
export function checkImpact(f, t) {
  const e = {};
  if (!f.itemId) e.itemId = t('rateImpact.errItem');
  if (f.newRate.trim() && !(DEC4.test(f.newRate.trim()) && Number(f.newRate) > 0)) e.newRate = t('rateImpact.errRate');
  if (f.region.trim() && !/^[A-Z]{2,3}$/.test(f.region.trim())) e.region = t('rateImpact.errRegion');
  return e;
}
const runOf = (f) => ({ itemId: f.itemId, ...(f.newRate.trim() ? { newRate: f.newRate.trim() } : {}), ...(f.region.trim() ? { region: f.region.trim() } : {}) });

export default function RateImpactPage() {
  const t = useT('mdm');
  const te = useT('est');
  usePageTitle(t('rateImpact.rateChangeImpact'));
  const [f, setF] = useState(() => fromSearch(window.location.search));
  const [item, setItem] = useState(null);
  const [pick, setPick] = useState(false);
  const [problems, setProblems] = useState(null);
  const [run, setRun] = useState(() => { const s = fromSearch(window.location.search); return s.itemId && !Object.keys(checkImpact(s, (k) => k)).length ? runOf(s) : null; });
  const q = useQuery({ queryKey: ['mdm', 'rates', 'impact', run], queryFn: () => rates.impact(run), enabled: Boolean(run), retry: false });
  // the question that was asked follows into the address; Back from an analysis brings it back
  useEffect(() => {
    const p = new URLSearchParams();
    if (run?.itemId) p.set('item', String(run.itemId));
    if (run?.newRate) p.set('rate', run.newRate);
    if (run?.region) p.set('state', run.region);
    const url = `${window.location.pathname}${p.toString() ? `?${p}` : ''}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url);
  }, [run]);
  useEffect(() => { const back = () => { const s = fromSearch(window.location.search); setF(s); setRun(s.itemId ? runOf(s) : null); }; window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  if (q.error?.status === 403) return <NoPermission what={t('rateImpact.what')} permission="mdm.analyse.view" />;
  const shown = q.data && run && q.data.item.id === run.itemId ? q.data : null;
  const itemLabel = item ? `${item.code} ${item.name}` : shown ? `${shown.item.code} ${shown.item.name}` : null;
  const rows = shown ? [...shown.rows].sort((a, b) => Math.abs(Number(b.percent ?? 0)) - Math.abs(Number(a.percent ?? 0))) : [];
  const max = Math.max(1, ...rows.map((r) => Math.abs(Number(r.percent ?? 0))));
  const server = q.isError && q.error?.status ? errorInfo(q.error) : null;
  const fields = { ...(server?.fields ?? {}), ...(problems ?? {}) };
  const formError = problems && Object.keys(problems).length ? { form: t('rateImpact.correct') } : server ? { form: server.form, correlationId: server.correlationId } : null;
  const labelOf = (p) => ({ itemId: t('rateImpact.resourceRequired'), newRate: t('rateImpact.newRateEmptyFor'), region: t('rateImpact.stateEmptyForAll') }[p] ?? p);
  const inv = (k) => (fields[k] ? { 'aria-invalid': true } : {});
  const ask = (e) => {
    e.preventDefault();
    const found = checkImpact(f, t);
    setProblems(found);
    if (Object.keys(found).length) return;
    const next = runOf(f);
    if (JSON.stringify(next) === JSON.stringify(run)) q.refetch(); else setRun(next);
  };
  const csv = () => {
    const head = [t('rateImpact.analysis'), t('rateImpact.titleCol'), t('rateImpact.status'), t('rateImpact.oldItemRate'), t('rateImpact.newItemRate'), t('rateImpact.unitRateNow'), t('rateImpact.atTheNewRate'), t('rateImpact.difference'), t('rateImpact.percent')];
    downloadCsv(`rate-change-impact-${shown.item.code}.csv`, toCsv(head, rows.map((r) => [r.ref, r.title, te(`rap.status.${r.status}`), Number(r.oldItemRate), Number(r.newItemRate), Number(r.oldUnitRate), Number(r.newUnitRate), Number(r.delta), r.percent == null ? '' : Number(r.percent)])), undefined, rows.length, run);
  };
  const working = q.isFetching;
  return (
    <section aria-labelledby="ri-title" data-testid="rate-impact" className="fin-page ri-page">
      <PageHeader id="ri-title" title={t('rateImpact.rateChangeImpact')} />
      <form className="fin-form" aria-label={t('rateImpact.whatChanges')} onSubmit={ask} noValidate data-testid="ri-form">
        <ErrorSummary formError={formError} errors={fields} labelOf={labelOf} />
        <div className="mdm-fields">
          <Field label={t('rateImpact.resourceRequired')} name="itemId" error={{ fields }}><button type="button" id="f-itemId" className="btn btn-small" aria-invalid={Boolean(fields.itemId) || undefined} onClick={() => setPick(true)} data-testid="ri-pick">{itemLabel ?? t('rateImpact.chooseAResource')}</button></Field>
          <Field label={t('rateImpact.newRateEmptyFor')} name="newRate" error={{ fields }} hint={t('rateImpact.rateHint', { date: formatDate(todayIST()) })}><input id="f-newRate" inputMode="decimal" value={f.newRate} onChange={(e) => setF({ ...f, newRate: e.target.value })} {...inv('newRate')} data-testid="ri-rate" /></Field>
          <Field label={t('rateImpact.stateEmptyForAll')} name="region" error={{ fields }}><input id="f-region" value={f.region} maxLength={3} onChange={(e) => setF({ ...f, region: e.target.value.toUpperCase() })} {...inv('region')} data-testid="ri-region" /></Field>
        </div>
        <div className="actions-row"><button type="submit" className="btn btn-primary btn-small" disabled={working} aria-busy={working} data-testid="ri-run">{working ? t('rateImpact.working') : t('rateImpact.showTheImpact')}</button>{shown && rows.length > 0 && <button type="button" className="btn btn-small" onClick={csv} data-testid="ri-csv">{t('rateImpact.exportN', { n: rows.length })}</button>}</div>
      </form>
      <ItemSelector open={pick} multiple={false} onClose={() => setPick(false)} onPick={(list) => { if (list[0]) { setItem(list[0]); setF({ ...f, itemId: list[0].id }); } setPick(false); }} types={['MATERIAL', 'CONSUMABLE', 'SPARE', 'TOOL', 'RETURNABLE', 'LABOUR', 'EQUIPMENT', 'SERVICE', 'SUBCONTRACT']} title={t('rateImpact.chooseTheResource')} />
      {q.isError && !Object.keys(server?.fields ?? {}).length && <div className="mdm-banner" role="alert" data-testid="ri-failed"><p>{q.error?.status ? errorInfo(q.error).form : t('rateImpact.noAnswer')}</p><button type="button" className="btn" onClick={() => q.refetch()} data-testid="ri-retry">{t('rateImpact.tryAgain')}</button></div>}
      {!run && <EmptyState title={t('rateImpact.chooseAResource')} message={t('rateImpact.intro')} />}
      {shown && (rows.length === 0 ? <div data-testid="ri-none"><EmptyState title={t('rateImpact.noAnalysisUsesIt')} message={t('rateImpact.noneUse', { item: `${shown.item.code} ${shown.item.name}` })} /></div> : <>
        <p className="muted small" data-testid="ri-question">{t('rateImpact.question', { item: `${shown.item.code} ${shown.item.name}`, rate: shown.newRate ? `₹ ${inr(shown.newRate)}` : t('rateImpact.libraryToday', { date: formatDate(todayIST()) }), state: run.region ?? t('rateImpact.everyState') })} · {t('rateImpact.at', { at: formatDateTime(new Date(q.dataUpdatedAt).toISOString()) })}</p>
        <KpiRow data-testid="ri-summary"><div className="tile"><div className="tile-label">{t('rateImpact.analysesAffected')}</div><div className="tile-value" data-testid="ri-count">{shown.count}</div></div><div className="tile"><div className="tile-label">{t('rateImpact.sumOfUnitRate')}</div><div className="tile-value" data-testid="ri-total">{inr(shown.totalDelta)}</div></div><div className="tile"><div className="tile-label">{t('rateImpact.largestChange')}</div><div className="tile-value">{shown.largest ? `${shown.largest.percent}%` : '—'}</div></div></KpiRow>
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('rateImpact.affectedAnalyses')}><table className="grid"><thead><tr><th>{t('rateImpact.analysis')}</th><th>{t('rateImpact.status')}</th><th className="num">{t('rateImpact.itemRate')}</th><th className="num">{t('rateImpact.unitRateNow')}</th><th className="num">{t('rateImpact.atTheNewRate')}</th><th className="num">{t('rateImpact.difference')}</th><th>{t('rateImpact.change')}</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id} data-testid="ri-row"><th scope="row" data-label={t('rateImpact.analysis')}><Link to={`/admin/rate-analyses/analysis?id=${r.id}`}>{r.ref}</Link><div className="small">{r.title}</div></th><td data-label={t('rateImpact.status')}><StatusBadge status={ANALYSIS_STATUS[r.status][0]} label={te(`rap.status.${r.status}`)} /></td><td className="num" data-label={t('rateImpact.itemRate')}>{inr(r.oldItemRate)} → {inr(r.newItemRate)}</td><td className="num" data-label={t('rateImpact.unitRateNow')}>{inr(r.oldUnitRate)}</td><td className="num" data-label={t('rateImpact.atTheNewRate')}>{inr(r.newUnitRate)}</td><td className="num" data-label={t('rateImpact.difference')}>{inr(r.delta)}</td>
            <td data-label={t('rateImpact.change')}><span className="ri-bar" aria-hidden="true"><span style={{ width: `${(Math.abs(Number(r.percent ?? 0)) / max) * 100}%` }} className={Number(r.delta) < 0 ? 'is-down' : ''} /></span> {r.percent ?? '—'}%</td></tr>)}</tbody>
            <tfoot><tr><th scope="row" colSpan={5}>{t('rateImpact.total')}</th><td className="num">{inr(shown.totalDelta)}</td><td /></tr></tfoot></table></div>
      </>)}
    </section>
  );
}
