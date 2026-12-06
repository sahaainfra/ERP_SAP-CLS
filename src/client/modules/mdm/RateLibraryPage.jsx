import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { ErrorSummary } from '../../platform/forms/index.js';
import { formatDate, formatDateTime, toCsv } from '../../platform/format.js';
import ItemSelector from '../../platform/items/ItemSelector.jsx';
import { Field, Link, Pager, downloadCsv, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { keyMaker, rates, todayIST } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './RateLibraryPage.css';

// Resource Rate Library (Administration, part 06.06, FR-01): the rates of materials, labour trades, equipment and transport by region (state), project and date, with their source (quotation, market survey,
// DSR, last PO). Filters for item, region, source and "in force on"; the estimator adds a rate from a date (the rate in force for the same item, region and project ends the day before) or retires one; the
// Excel import (Import or export, type "Resource rates") loads many at once. Rate analyses price their components from here.
// P164: the filters and the page are in the address (a reload, a link or Back keeps them); totals with the filters said; an export of every matching row with its source and reference (the provenance of
// each rate); a failed refresh keeps the rows with Try again; a new rate is checked on the page with an error summary, sent once per body and kept on any error; retiring asks for a reason on the page.
const PAGE = 50;
const DEC = /^\d{1,12}(\.\d{1,4})?$/;
const BLANK = { q: '', region: '', basis: '', asOf: '', status: 'ACTIVE', page: 1 };
const fromUrl = () => {
  const p = new URLSearchParams(window.location.search);
  const status = p.has('status') ? p.get('status') : 'ACTIVE';
  return { q: p.get('q') ?? '', region: (p.get('region') ?? '').toUpperCase().slice(0, 3), basis: p.get('basis') ?? '', asOf: /^\d{4}-\d{2}-\d{2}$/.test(p.get('asOf') ?? '') ? p.get('asOf') : '', status: ['', 'ACTIVE', 'RETIRED'].includes(status) ? status : 'ACTIVE', page: Math.max(1, Number(p.get('page')) || 1) };
};
const query = (f) => ({ q: f.q.trim() || undefined, region: f.region.length >= 2 ? f.region : undefined, basis: f.basis || undefined, asOf: f.asOf || undefined, status: f.status || undefined });

/** What is wrong with a new rate before it is sent (paths are the server's). */
export function checkRate(form, t) {
  const e = {};
  if (!form.item) e.itemId = t('rateLibrary.errItem');
  if (!/^[A-Z][A-Z0-9_]{0,9}$/.test(form.uom.trim())) e.uom = t('rateLibrary.errUom');
  if (!DEC.test(String(form.rate).trim()) || Number(form.rate) <= 0) e.rate = t('rateLibrary.errRate');
  if (form.region && !/^[A-Z]{2,3}$/.test(form.region.trim())) e.region = t('rateLibrary.errRegion');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.effectiveFrom)) e.effectiveFrom = t('rateLibrary.errFrom');
  return e;
}

export default function RateLibraryPage() {
  const t = useT('mdm');
  usePageTitle(t('rateLibrary.resourceRateLibrary'));
  const qc = useQueryClient();
  const [f, setF] = useState(fromUrl);
  const q = useQuery({ queryKey: ['mdm', 'rates', 'library', query(f), f.page], queryFn: () => rates.library({ ...query(f), limit: PAGE, offset: (f.page - 1) * PAGE }), retry: false, placeholderData: (x) => x });
  const kept = useRef(null);
  if (q.data && !q.isPlaceholderData) kept.current = { data: q.data, at: q.dataUpdatedAt };
  const [form, setForm] = useState(null);
  const [pick, setPick] = useState(false);
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [retiring, setRetiring] = useState(null);
  const [exporting, setExporting] = useState(false);
  const keyOf = useRef(keyMaker()).current;
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    for (const k of ['q', 'region', 'basis', 'asOf', 'status', 'page']) p.delete(k);
    const v = query(f);
    for (const k of ['q', 'region', 'basis', 'asOf']) if (v[k]) p.set(k, v[k]);
    if (f.status !== 'ACTIVE') p.set('status', f.status);
    if (f.page > 1) p.set('page', String(f.page));
    const url = `${window.location.pathname}${p.toString() ? `?${p}` : ''}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url);
  }, [f]);
  useEffect(() => { const back = () => setF(fromUrl()); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const d = q.data ?? (q.isError ? kept.current?.data : undefined);
  if (q.error?.status === 403) return <NoPermission what="the rate library" permission="mdm.analyse.view" />;
  if (!d && q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!d) return <Skeleton label={t('rateLibrary.loadingTheRateLibrary')} rows={6} />;
  const set = (p) => setF({ ...f, ...p, page: 1 });
  const fields = error?.fields ?? {};
  const err = { fields };
  const inv = (k) => (fields[k] ? { 'aria-invalid': true } : {});
  const labelOf = (p) => ({ itemId: t('rateLibrary.itemRequired'), uom: t('rateLibrary.unitRequired'), rate: t('rateLibrary.rateRequired'), region: t('rateLibrary.stateEmptyForEvery'), basis: t('rateLibrary.source'), basisRef: t('rateLibrary.sourceReference'), effectiveFrom: t('rateLibrary.fromRequired'), projectId: t('rateLibrary.project'), reason: t('rateLibrary.reason') }[p] ?? p);
  const openForm = () => { setError(null); setNote(null); setRetiring(null); setForm({ item: null, region: '', rate: '', uom: '', basis: 'MARKET_SURVEY', basisRef: '', effectiveFrom: todayIST() }); };
  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    const problems = checkRate(form, t);
    if (Object.keys(problems).length) { setError({ form: t('rateLibrary.correctTheFields'), fields: problems }); return; }
    setBusy(true); setError(null);
    const b = { itemId: form.item.id, region: form.region.trim() || null, rate: String(form.rate).trim(), uom: form.uom.trim(), basis: form.basis, basisRef: form.basisRef.trim() || null, effectiveFrom: form.effectiveFrom };
    try {
      const r = await rates.addRate(b, keyOf(JSON.stringify(['add', b])));
      setNote(t('rateLibrary.added', { code: r.itemCode, rate: r.rate, uom: r.uom, from: formatDate(r.effectiveFrom) })); setForm(null);
      qc.invalidateQueries({ queryKey: ['mdm', 'rates'] });
    } catch (err2) {
      setError(err2?.status ? errorInfo(err2) : { form: t('rateLibrary.notSent'), fields: {} });
    } finally { setBusy(false); }
  };
  const retire = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (retiring.reason.trim().length < 5) { setError({ form: t('rateLibrary.correctTheFields'), fields: { reason: t('rateLibrary.errReason') } }); return; }
    setBusy(true); setError(null);
    try {
      await rates.retireRate(retiring.row.id, retiring.reason.trim(), keyOf(JSON.stringify(['retire', retiring.row.id, retiring.reason.trim()])));
      setNote(t('rateLibrary.retiredNote', { code: retiring.row.itemCode, from: formatDate(retiring.row.effectiveFrom) })); setRetiring(null);
      qc.invalidateQueries({ queryKey: ['mdm', 'rates'] });
    } catch (err2) {
      setError(err2?.status ? errorInfo(err2) : { form: t('rateLibrary.notSent'), fields: {} });
    } finally { setBusy(false); }
  };
  // every matching row, 200 at a time, with the source and reference of each rate
  const exportAll = async () => {
    setExporting(true); setError(null);
    try {
      const all = [];
      for (let offset = 0; offset < d.total; offset += 200) all.push(...(await rates.library({ ...query(f), limit: 200, offset })).rows);
      const head = [t('rateLibrary.itemCode'), t('rateLibrary.item'), t('rateLibrary.state'), t('rateLibrary.project'), t('rateLibrary.rate'), t('rateLibrary.per'), t('rateLibrary.source'), t('rateLibrary.sourceReference'), t('rateLibrary.from'), t('rateLibrary.to'), t('rateLibrary.status')];
      downloadCsv(`resource-rates${f.asOf ? `-in-force-${f.asOf}` : ''}.csv`, toCsv(head, all.map((r) => [r.itemCode, r.itemName, r.region ?? t('rateLibrary.all'), r.project ?? '', Number(r.rate), r.uom, r.basisLabel, r.basisRef ?? '', r.effectiveFrom, r.effectiveTo ?? '', r.status])), undefined, all.length, query(f));
    } catch (err2) { setError(err2?.status ? errorInfo(err2) : { form: t('rateLibrary.exportFailed'), fields: {} }); } finally { setExporting(false); }
  };
  const basisLabel = d.bases.find((b) => b.code === f.basis)?.label;
  const summary = [f.q.trim() && t('rateLibrary.sumSearch', { q: f.q.trim() }), f.region.length >= 2 && t('rateLibrary.sumState', { s: f.region }), basisLabel && t('rateLibrary.sumSource', { s: basisLabel }), f.asOf && t('rateLibrary.sumAsOf', { d: formatDate(f.asOf) }), f.status === 'ACTIVE' ? t('rateLibrary.active') : f.status === 'RETIRED' ? t('rateLibrary.retired') : t('rateLibrary.allStatuses')].filter(Boolean).join(' · ');
  const first = d.total ? (f.page - 1) * PAGE + 1 : 0;
  const last = Math.min(d.total, (f.page - 1) * PAGE + d.rows.length);
  const fetched = formatDateTime(new Date(q.isError ? kept.current?.at ?? Date.now() : q.dataUpdatedAt).toISOString());
  const changed = JSON.stringify({ ...f, page: 1 }) !== JSON.stringify(BLANK);
  return (
    <section aria-labelledby="rl-title" data-testid="rate-library" className="fin-page rl-page">
      <PageHeader id="rl-title" title={t('rateLibrary.resourceRateLibrary')} actions={<>{d.canEdit && <div className="actions-row"><button type="button" className="btn btn-primary btn-small" onClick={openForm} data-testid="rl-new">{t('rateLibrary.newRate')}</button><Link to="/import">{t('rateLibrary.importFromExcel')}</Link></div>}</>} />
      {note && <p className="mdm-banner" role="status" data-testid="rl-note">{note}</p>}
      {(form || retiring) ? null : error && <ErrorSummary formError={error.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} />}
      {form && (
        <form onSubmit={save} aria-label={t('rateLibrary.newRate')} className="fin-form" data-testid="rl-form" noValidate>
          <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} />
          <div className="mdm-fields">
            <Field label={t('rateLibrary.itemRequired')} name="itemId" error={err}><button type="button" id="f-itemId" className="btn btn-small" aria-invalid={Boolean(fields.itemId) || undefined} onClick={() => setPick(true)} data-testid="rl-pick">{form.item ? `${form.item.code} ${form.item.name}` : t('rateLibrary.chooseAnItem')}</button></Field>
            <Field label={t('rateLibrary.unitRequired')} name="uom" error={err}><input id="f-uom" value={form.uom} maxLength={10} onChange={(e) => setForm({ ...form, uom: e.target.value.toUpperCase() })} {...inv('uom')} data-testid="rl-uom" /></Field>
            <Field label={t('rateLibrary.rateRequired')} name="rate" error={err} hint={t('rateLibrary.rateHint', { uom: form.uom || t('rateLibrary.theUnit') })}><input id="f-rate" inputMode="decimal" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} {...inv('rate')} data-testid="rl-rate" /></Field>
            <Field label={t('rateLibrary.stateEmptyForEvery')} name="region" error={err} hint={t('rateLibrary.regionHint')}><input id="f-region" value={form.region} maxLength={3} onChange={(e) => setForm({ ...form, region: e.target.value.toUpperCase() })} {...inv('region')} data-testid="rl-region" /></Field>
            <Field label={t('rateLibrary.source')} name="basis" error={err}><select id="f-basis" value={form.basis} onChange={(e) => setForm({ ...form, basis: e.target.value })} data-testid="rl-basis">{d.bases.map((b) => <option key={b.code} value={b.code}>{b.label}</option>)}</select></Field>
            <Field label={t('rateLibrary.sourceReference')} name="basisRef" error={err} hint={t('rateLibrary.refHint')}><input id="f-basisRef" value={form.basisRef} maxLength={120} onChange={(e) => setForm({ ...form, basisRef: e.target.value })} data-testid="rl-ref" /></Field>
            <Field label={t('rateLibrary.fromRequired')} name="effectiveFrom" error={err} hint={t('rateLibrary.fromHint')}><input id="f-effectiveFrom" type="date" value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} {...inv('effectiveFrom')} data-testid="rl-from" /></Field>
          </div>
          <div className="actions"><button type="button" className="btn" onClick={() => { setForm(null); setError(null); }} disabled={busy}>{t('rateLibrary.cancel')}</button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="rl-save">{busy ? t('rateLibrary.saving') : t('rateLibrary.addTheRate')}</button></div>
          <ItemSelector open={pick} multiple={false} onClose={() => setPick(false)} onPick={(list) => { const it = list[0]; if (it) setForm({ ...form, item: it, uom: it.uom ?? form.uom }); setPick(false); }} types={['MATERIAL', 'CONSUMABLE', 'SPARE', 'TOOL', 'RETURNABLE', 'LABOUR', 'EQUIPMENT', 'SERVICE', 'SUBCONTRACT']} title={t('rateLibrary.chooseTheItem')} />
        </form>
      )}
      {retiring && (
        <form onSubmit={retire} className="fin-form" aria-label={t('rateLibrary.retireTitle', { code: retiring.row.itemCode })} data-testid="rl-retire-form" noValidate>
          <p>{t('rateLibrary.retireAsk', { code: retiring.row.itemCode, rate: retiring.row.rate, uom: retiring.row.uom, from: formatDate(retiring.row.effectiveFrom) })}</p>
          <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} />
          <Field label={t('rateLibrary.reason')} name="reason" error={err}><input id="f-reason" value={retiring.reason} maxLength={300} onChange={(e) => setRetiring({ ...retiring, reason: e.target.value })} {...inv('reason')} data-testid="rl-retire-reason" /></Field>
          <div className="actions"><button type="button" className="btn" onClick={() => { setRetiring(null); setError(null); }} disabled={busy}>{t('rateLibrary.cancel')}</button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="rl-retire-go">{busy ? t('rateLibrary.saving') : t('rateLibrary.retire')}</button></div>
        </form>
      )}
      <div className="filters rl-filters" role="search">
        <Field label={t('rateLibrary.search')} name="fq" error={null}><input type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder={t('rateLibrary.itemCodeOrName')} data-testid="rl-q" /></Field>
        <Field label={t('rateLibrary.state')} name="fregion" error={null}><input value={f.region} maxLength={3} onChange={(e) => set({ region: e.target.value.toUpperCase() })} placeholder={t('rateLibrary.all')} data-testid="rl-f-region" /></Field>
        <Field label={t('rateLibrary.source')} name="fbasis" error={null}><select value={f.basis} onChange={(e) => set({ basis: e.target.value })} data-testid="rl-f-basis"><option value="">{t('rateLibrary.all')}</option>{d.bases.map((b) => <option key={b.code} value={b.code}>{b.label}</option>)}</select></Field>
        <Field label={t('rateLibrary.inForceOn')} name="fasof" error={null}><input type="date" value={f.asOf} onChange={(e) => set({ asOf: e.target.value })} data-testid="rl-asof" /></Field>
        <Field label={t('rateLibrary.status')} name="fstatus" error={null}><select value={f.status} onChange={(e) => set({ status: e.target.value })} data-testid="rl-f-status"><option value="">{t('rateLibrary.all')}</option><option value="ACTIVE">{t('rateLibrary.active')}</option><option value="RETIRED">{t('rateLibrary.retired')}</option></select></Field>
        <div className="rl-filter-actions"><button type="button" className="btn" onClick={() => setF(BLANK)} disabled={!changed} data-testid="rl-clear">{t('rateLibrary.clear')}</button><button type="button" className="btn" onClick={exportAll} disabled={!d.total || exporting} aria-busy={exporting} data-testid="rl-csv">{exporting ? t('rateLibrary.exporting') : t('rateLibrary.exportCsv', { n: d.total })}</button></div>
      </div>
      <dl className="rl-totals" aria-label={t('rateLibrary.totals')} data-testid="rl-totals">
        <div><dt>{t('rateLibrary.matching')}</dt><dd data-testid="rl-total">{d.total}</dd></div>
        <div><dt>{t('rateLibrary.shown')}</dt><dd data-testid="rl-shown">{d.total ? `${first}–${last}` : '0'}</dd></div>
        <div><dt>{t('rateLibrary.filters')}</dt><dd data-testid="rl-summary">{summary}</dd></div>
      </dl>
      <p className="muted small" data-testid="rl-fetched">{t('rateLibrary.fetchedAt', { at: fetched })}</p>
      {q.isError && <div className="mdm-banner rl-stale" role="alert" data-testid="rl-stale"><p>{t('rateLibrary.stale', { at: fetched })}</p><button type="button" className="btn" onClick={() => q.refetch()} data-testid="rl-retry">{t('rateLibrary.tryAgain')}</button></div>}
      {d.rows.length === 0 ? (changed ? <div data-testid="rl-empty"><EmptyState compact title={t('rateLibrary.noneMatch')} message={t('rateLibrary.noneMatchMessage')} /></div> : <EmptyState title={t('rateLibrary.noRateYet')} message={d.canEdit ? t('rateLibrary.addTheRatesOf') : t('rateLibrary.theEstimatorKeepsThe')} />) : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('rateLibrary.rates')}><table className="grid"><thead><tr><th>{t('rateLibrary.item')}</th><th>{t('rateLibrary.state')}</th><th>{t('rateLibrary.project')}</th><th className="num">{t('rateLibrary.rate')}</th><th>{t('rateLibrary.per')}</th><th>{t('rateLibrary.source')}</th><th>{t('rateLibrary.from')}</th><th>{t('rateLibrary.to')}</th><th>{t('rateLibrary.status')}</th>{d.canEdit && <th><span className="sr-only">{t('rateLibrary.actions')}</span></th>}</tr></thead>
          <tbody>{d.rows.map((r) => <tr key={r.id} data-testid="rl-row"><th scope="row" data-label={t('rateLibrary.item')}>{r.itemCode} {r.itemName}</th><td data-label={t('rateLibrary.state')}>{r.region ?? t('rateLibrary.all')}</td><td data-label={t('rateLibrary.project')}>{r.project ?? '—'}</td><td className="num" data-label={t('rateLibrary.rate')}>{Number(r.rate).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</td><td data-label={t('rateLibrary.per')}>{r.uom}</td><td data-label={t('rateLibrary.source')}>{r.basisLabel}{r.basisRef ? <div className="muted small">{r.basisRef}</div> : null}</td><td data-label={t('rateLibrary.from')}>{formatDate(r.effectiveFrom)}</td><td data-label={t('rateLibrary.to')}>{r.effectiveTo ? formatDate(r.effectiveTo) : '—'}</td><td data-label={t('rateLibrary.status')}><StatusBadge status={r.status === 'ACTIVE' ? 'ACTIVE' : 'ARCHIVED'} label={r.status === 'ACTIVE' ? t('rateLibrary.active') : t('rateLibrary.retired')} /></td>{d.canEdit && <td>{r.status === 'ACTIVE' && <button type="button" className="btn btn-small" aria-label={t('rateLibrary.retireOf', { code: r.itemCode, from: formatDate(r.effectiveFrom) })} onClick={() => { setForm(null); setError(null); setNote(null); setRetiring({ row: r, reason: '' }); }} data-testid="rl-retire">{t('rateLibrary.retire')}</button>}</td>}</tr>)}</tbody></table></div>)}
      <Pager meta={{ page: f.page, pageSize: PAGE, total: d.total, totalPages: Math.max(1, Math.ceil(d.total / PAGE)) }} page={f.page} setPage={(page) => setF({ ...f, page })} noun="rates" />
    </section>
  );
}
