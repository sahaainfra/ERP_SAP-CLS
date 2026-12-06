import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { ErrorSummary } from '../../platform/forms/index.js';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { Field, Link, downloadCsv, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { keyMaker, mdm, todayIST } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './CommonMasterPage.css';

// The register of one common master (part 06.02): units, GST rates, HSN/SAC, TDS sections, states (with districts), currencies (with exchange rates), banks, payment terms, lookup lists. One page component
// driven by the master's definition from the server: filters, search, "as of" for the dated masters, the rows with their source (system or the company's own) and dates, a form to add or change a row, and the
// history of a row with its change requests. A statutory master (GST, HSN/SAC, TDS) is changed by a proposal from a date, approved by an accounts manager and the CFO (it says so before sending).
// Import and export go through the Excel engine (04.13) with this master's import type; Export CSV downloads every row that matches the filters (page by page from the server, never only the rows on screen).
// Each register keeps its filters, page and open row in the address (a second register's keys carry its master: districts.q): a filter replaces the history entry, opening a row adds one, so Back closes it.
// Every change sends a key made from what it sends, so pressing again after a lost answer acts once.
const PAGES = {
  uom: { title: 'Units of Measure', masters: ['uom'] },
  'gst-rates': { title: 'GST Rates', masters: ['gst-rates'] },
  'hsn-sac': { title: 'HSN/SAC Codes', masters: ['hsn-sac'] },
  'tds-sections': { title: 'TDS/TCS Sections', masters: ['tds-sections'] },
  states: { title: 'States & Places of Supply', masters: ['states', 'districts'] },
  currencies: { title: 'Currencies & Exchange Rates', masters: ['currencies', 'exchange-rates'] },
  banks: { title: 'Banks & IFSC', masters: ['banks'] },
  'payment-terms': { title: 'Payment & Delivery Terms', masters: ['payment-terms'] },
  lookups: { title: 'Lookup Lists', masters: ['lookup-lists', 'lookups'] },
  'tds-forms': { title: 'TDS Forms', masters: ['tds-forms'] },
  'statutory-calendar': { title: 'Statutory Calendar', masters: ['statutory-calendar'] },
  'labour-rules': { title: 'Labour Code Rules', masters: ['labour-rules'] },
  'pay-components': { title: 'Pay Components', masters: ['pay-components'] },
};
const IMPORT = { uom: 'MDM_UOM', 'gst-rates': 'MDM_GST_RATE', 'hsn-sac': 'MDM_HSN_SAC', 'tds-sections': 'MDM_TDS_SECTION', states: 'MDM_STATE', districts: 'MDM_DISTRICT', currencies: 'MDM_CURRENCY', 'exchange-rates': 'MDM_EXCHANGE_RATE', banks: 'MDM_BANK', 'payment-terms': 'MDM_PAYMENT_TERM', lookups: 'MDM_LOOKUP' };
const NUM = ['percent', 'money', 'rate', 'int', 'decimal'];
const SIZES = [25, 50, 100];
const EXPORT_PAGE = 200;
const show = (fd, v) => (v == null || v === '' ? '—' : fd.type === 'bool' ? (v ? 'Yes' : 'No') : fd.type === 'percent' ? `${v}%` : fd.type === 'money' ? `₹${Number(v).toLocaleString('en-IN')}` : fd.type === 'json' ? (v.length ? v.map((m) => `${m.label} ${m.pct}% (${m.days} d)`).join('; ') : '—') : fd.type === 'enum' ? (fd.options.find(([k]) => k === v)?.[1] ?? v) : String(v));
/** A spreadsheet cell that cannot start a formula. */
export const csvCell = (v) => { const s = String(v ?? ''); const t = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s; return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };

const KEYS = ['q', 'filter', 'asOf', 'status', 'limit', 'offset', 'row'];
/** A register's state from the address; anything not understood falls back to the start. The first register's keys are plain (q, filter, …); a second register's carry its master (districts.q, exchange-rates.filter, …). */
const fromUrl = (def, pre) => {
  const s = new URLSearchParams(window.location.search);
  const get = (k) => s.get(`${pre}${k}`);
  const limit = Number(get('limit'));
  const offset = Number.parseInt(get('offset') ?? '0', 10);
  const status = ['current', 'all', ...(def.approval ? ['pending'] : [])].includes(get('status')) ? get('status') : 'current';
  return {
    q: (get('q') ?? '').slice(0, 80), filter: (get('filter') ?? '').slice(0, 40), status,
    asOf: def.dated && /^\d{4}-\d{2}-\d{2}$/.test(get('asOf') ?? '') ? get('asOf') : '',
    limit: SIZES.includes(limit) ? limit : 25, offset: Number.isFinite(offset) && offset > 0 ? offset : 0,
    row: /^\d+$/.test(get('row') ?? '') ? Number(get('row')) : null,
  };
};
/** The address with this register's keys replaced and every other key (the other register's) kept. */
const toUrl = (f, pre) => {
  const s = new URLSearchParams(window.location.search);
  for (const k of KEYS) s.delete(`${pre}${k}`);
  for (const k of ['q', 'filter', 'asOf']) if (f[k]) s.set(`${pre}${k}`, f[k]);
  if (f.status !== 'current') s.set(`${pre}status`, f.status);
  if (f.limit !== 25) s.set(`${pre}limit`, String(f.limit));
  if (f.offset) s.set(`${pre}offset`, String(f.offset));
  if (f.row) s.set(`${pre}row`, String(f.row));
  return `${window.location.pathname}${s.toString() ? `?${s}` : ''}`;
};

/** @param {{ page: string }} props */
export default function CommonMasterPage({ page }) {
  const t = useT('mdm');
  const p = PAGES[page];
  usePageTitle(p.title);
  const cat = useQuery({ queryKey: ['mdm', 'common', 'catalogue'], queryFn: mdm.catalogue, retry: false });
  if (cat.error?.status === 403) return <NoPermission what="the common masters" permission="mdm.record.view" />;
  if (cat.isError) return <ErrorState error={cat.error} onRetry={cat.refetch} />;
  if (cat.isPending) return <Skeleton label={`Loading ${p.title}`} rows={4} />;
  const defs = p.masters.map((m) => cat.data.rows.find((d) => d.code === m));
  if (defs.some((d) => !d)) return <EmptyState title={`${p.title} is not enabled for your company`} message="The master is switched on with its feature flag." />;
  return (
    <section aria-labelledby="cm-title" data-testid={`cm-page-${page}`}>
      <PageHeader id="cm-title" title={p.title} />
      {defs[0].approval && <p className="mdm-banner" role="note">{t('commonMaster.aChangeOf')}{' '}{defs[0].label}{' '}{t('commonMaster.appliesFromADate')}</p>}
      {defs.map((d, i) => <Register key={d.code} def={d} sub={i > 0} />)}
      {page === 'lookups' && cat.data.rows.find((d) => d.code === 'lookups').canEdit && <p><Link to="/admin/master-data/lookup-manager">{t('commonMaster.openTheLookupList')}</Link>{' '}{t('commonMaster.toEditAList')}</p>}
    </section>
  );
}

function Register({ def, sub }) {
  const tt = useT('mdm');
  const pre = sub ? `${def.code}.` : '';
  const [f, setF] = useState(() => fromUrl(def, pre));
  const [typed, setTyped] = useState(f.q);
  const pushed = useRef(false);
  const filterKey = def.filters[0];
  const filterField = def.fields.find((x) => x.key === filterKey);
  const filters = { q: f.q, asOf: def.dated ? f.asOf : undefined, status: f.status, ...(filterKey && f.filter ? { [filterKey]: f.filter } : {}) };
  const params = { ...filters, limit: f.limit, offset: f.offset };
  const q = useQuery({ queryKey: ['mdm', 'common', def.code, params], queryFn: () => mdm.common(def.code, params), retry: false, placeholderData: (x) => x });
  const formRef = useRef(null);
  const results = useRef(null);
  const [exp, setExp] = useState({ busy: false, done: 0, error: '' });
  // the address follows each register; Back and Forward bring it back
  useEffect(() => { if (toUrl(f, pre) !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', toUrl(f, pre)); }, [f, pre]);
  useEffect(() => { const on = () => { pushed.current = false; const next = fromUrl(def, pre); setF(next); setTyped(next.q); }; window.addEventListener('popstate', on); return () => window.removeEventListener('popstate', on); }, [pre, def]);
  // the search waits until typing stops
  useEffect(() => { const h = setTimeout(() => setF((cur) => (cur.q === typed.trim() ? cur : { ...cur, q: typed.trim(), offset: 0 })), 300); return () => clearTimeout(h); }, [typed]);
  // the last rows the server gave: a read that fails (a new filter offline) keeps them on screen, said to be from before
  const kept = useRef(null);
  if (q.data && !q.isPlaceholderData) kept.current = { data: q.data, at: q.dataUpdatedAt };
  const data = q.data ?? (q.isError ? kept.current?.data : undefined);
  const older = q.isError && !q.data && Boolean(data);
  const total = data?.total ?? 0;
  // a page past the end (rows retired, an old link) goes to the last page
  useEffect(() => { if (q.data && !q.isPlaceholderData && f.offset > 0 && f.offset >= total) setF((cur) => ({ ...cur, offset: Math.max(0, Math.floor(Math.max(0, total - 1) / cur.limit) * cur.limit) })); }, [q.data, total]);
  const set = (x) => setF((cur) => ({ ...cur, offset: 0, ...x }));
  const filtered = Boolean(f.q || f.filter || f.asOf || f.status !== 'current');
  const clear = () => { setTyped(''); set({ q: '', filter: '', asOf: '', status: 'current' }); };
  const turn = (offset) => { setF((cur) => ({ ...cur, offset })); results.current?.focus(); };
  const openRow = (id) => { const next = { ...f, row: id }; window.history.pushState(null, '', toUrl(next, pre)); pushed.current = true; setF(next); };
  const closeRow = () => { if (pushed.current) window.history.back(); else setF((cur) => ({ ...cur, row: null })); };
  const cols = def.fields.filter((x) => x.type !== 'json' || def.code === 'payment-terms').slice(0, 8);
  const exportCsv = async () => {
    if (exp.busy) return;
    setExp({ busy: true, done: 0, error: '' });
    try {
      // every row that matches, page by page: the server gives at most 200 at a time
      const rows = [];
      for (let offset = 0; ; offset += EXPORT_PAGE) {
        const part = await mdm.common(def.code, { ...filters, limit: EXPORT_PAGE, offset });
        rows.push(...part.rows);
        setExp((x) => ({ ...x, done: rows.length }));
        if (part.rows.length < EXPORT_PAGE || rows.length >= part.total) break;
      }
      const head = [...def.fields.map((x) => x.label), 'Applies from', 'Applies until', 'Source'];
      const lines = [head, ...rows.map((r) => [...def.fields.map((x) => (x.type === 'json' ? JSON.stringify(r[x.key]) : r[x.key])), r.effectiveFrom, r.effectiveTo, r.system ? 'System' : 'Company'])];
      downloadCsv(`${def.code}${f.asOf ? `-as-of-${f.asOf}` : ''}.csv`, lines.map((row) => row.map(csvCell).join(',')).join('\n'), undefined, rows.length, { master: def.code, ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) });
      setExp({ busy: false, done: rows.length, error: '' });
    } catch (e) {
      setExp({ busy: false, done: 0, error: e?.status ? (errorInfo(e).form ?? tt('commonMaster.exportFailed')) : tt('commonMaster.exportOffline') });
    }
  };
  const at = older ? kept.current.at : q.dataUpdatedAt;
  const fetchedAt = at ? formatDateTime(new Date(at).toISOString()) : '';
  const offline = q.fetchStatus === 'paused';
  const first = total ? f.offset + 1 : 0;
  const last = Math.min(total, f.offset + f.limit);
  const pages = Math.max(1, Math.ceil(total / f.limit));
  const pageNo = Math.floor(f.offset / f.limit) + 1;
  // the date the rows are in force on: only when the register shows rows in force (not "waiting" or "all")
  const inForce = f.status === 'current' && def.dated ? (data?.asOf ?? todayIST()) : null;
  const filterText = f.filter ? (filterField?.options?.find(([k]) => k === f.filter)?.[1] ?? f.filter) : '';
  const summary = [f.q && tt('commonMaster.sumSearch', { q: f.q }), filterText && `${filterField.label}: ${filterText}`, f.status === 'pending' ? tt('commonMaster.waitingForApproval') : f.status === 'all' ? tt('commonMaster.allWithEndedAnd') : null].filter(Boolean).join(' · ');
  return (
    <section aria-labelledby={`cm-${def.code}`} className={`cm-register${sub ? ' mdm-card' : ''}`} data-testid={`cm-${def.code}`}>
      <div className="page-head cm-head"><h2 id={`cm-${def.code}`}>{def.label}</h2>
        <div className="cm-head-actions">
          {def.canEdit && <button type="button" className="btn btn-primary" onClick={() => formRef.current?.open(null)} data-testid={`cm-new-${def.code}`}>{def.approval ? tt('commonMaster.proposeANewRow') : tt('commonMaster.new')}</button>}
          <button type="button" className="btn" onClick={exportCsv} disabled={exp.busy || !data || total === 0} aria-busy={exp.busy} data-testid={`cm-csv-${def.code}`}>{exp.busy ? tt('commonMaster.exporting', { done: exp.done, total }) : tt(total === 1 ? 'commonMaster.exportCountOne' : 'commonMaster.exportCount', { total })}</button>
          {IMPORT[def.code] && <span className="small cm-import"><Link to="/import">{tt('commonMaster.importOrExportExcel')}</Link> <span className="muted">{tt('commonMaster.choose')}{def.label}{' '}{tt('commonMaster.masterData')}</span></span>}
        </div>
      </div>
      {exp.error && <p className="field-error" role="alert" data-testid={`cm-csv-error-${def.code}`}>{exp.error}{' '}<button type="button" className="btn btn-small" onClick={exportCsv}>{tt('commonMaster.tryAgain')}</button></p>}
      <form className="srch-form cm-filters" role="search" aria-label={`Filter ${def.label}`} onSubmit={(e) => e.preventDefault()}>
        <Field label={tt('commonMaster.search')} name="q" error={null}><input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} data-testid={`cm-q-${def.code}`} /></Field>
        {filterField && <Field label={filterField.label} name="filter" error={null}>{filterField.options ? <select value={f.filter} onChange={(e) => set({ filter: e.target.value })} data-testid={`cm-filter-${def.code}`}><option value="">{tt('commonMaster.all')}</option>{filterField.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select> : filterField.type === 'ref' ? <RefSelect refCode={filterField.ref} value={f.filter} onChange={(e) => set({ filter: e.target.value })} data-testid={`cm-filter-${def.code}`} empty={tt('commonMaster.all')} /> : <input value={f.filter} onChange={(e) => set({ filter: e.target.value.toUpperCase() })} placeholder={tt('commonMaster.code')} data-testid={`cm-filter-${def.code}`} />}</Field>}
        {def.dated && <Field label={tt('commonMaster.asOf')} name="asOf" error={null} hint={tt('commonMaster.asOfHint')}><input type="date" value={f.asOf} onChange={(e) => set({ asOf: e.target.value })} data-testid={`cm-asof-${def.code}`} /></Field>}
        <Field label={tt('commonMaster.show')} name="status" error={null}><select value={f.status} onChange={(e) => set({ status: e.target.value })} data-testid={`cm-status-${def.code}`}><option value="current">{tt('commonMaster.inForce')}</option>{def.approval && <option value="pending">{tt('commonMaster.waitingForApproval')}</option>}<option value="all">{tt('commonMaster.allWithEndedAnd')}</option></select></Field>
        {filtered && <button type="button" className="btn" onClick={clear} data-testid={`cm-clear-${def.code}`}>{tt('commonMaster.clearFilters')}</button>}
      </form>
      {data && (
        <div className="cm-status" role="status" data-testid={`cm-status-line-${def.code}`}>
          <dl className="cm-totals">
            <div><dt>{tt('commonMaster.totalRows')}</dt><dd data-testid={`cm-total-${def.code}`}>{total}</dd></div>
            <div><dt>{tt('commonMaster.shown')}</dt><dd>{total ? tt('commonMaster.range', { first, last }) : '0'}</dd></div>
            {inForce && <div><dt>{tt('commonMaster.inForceOn')}</dt><dd data-testid={`cm-inforce-${def.code}`}>{formatDate(inForce)}</dd></div>}
            <div><dt>{tt('commonMaster.filters')}</dt><dd data-testid={`cm-summary-${def.code}`}>{summary || tt('commonMaster.noFilters')}</dd></div>
          </dl>
          <p className="muted small">{offline ? tt('commonMaster.offline', { at: fetchedAt }) : older ? tt('commonMaster.staleOther', { at: fetchedAt }) : q.isError ? tt('commonMaster.stale', { at: fetchedAt }) : q.isFetching ? tt('commonMaster.updating') : tt('commonMaster.fetchedAt', { at: fetchedAt })}{' '}{(q.isError || offline) && <button type="button" className="btn btn-small" onClick={() => q.refetch()} data-testid={`cm-retry-${def.code}`}>{tt('commonMaster.tryAgain')}</button>}</p>
        </div>
      )}
      <h3 className="sr-only" tabIndex={-1} ref={results}>{tt('commonMaster.rowsOf', { label: def.label })}</h3>
      {q.isError && !data ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={`Loading ${def.label}`} rows={3} /> : data.rows.length === 0 ? <EmptyState compact title={tt('commonMaster.nothingHere')} message={filtered ? tt('commonMaster.nothingMatchesTheseFilters') : def.canEdit ? `Add the first row with ${def.approval ? 'Propose a new row' : 'New'}, or import a file.` : tt('commonMaster.noRowsYet')} action={filtered ? <button type="button" className="btn" onClick={clear}>{tt('commonMaster.clearFilters')}</button> : undefined} /> : (
        <>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={def.label} aria-busy={q.isFetching}><table className="grid"><thead><tr>{cols.map((x) => <th key={x.key} className={NUM.includes(x.type) ? 'num' : ''}>{x.label}</th>)}{def.dated && <th>{tt('commonMaster.applies')}</th>}<th>{tt('commonMaster.source')}</th><th><span className="sr-only">{tt('commonMaster.actions')}</span></th></tr></thead>
            <tbody>{data.rows.map((r) => (
              <tr key={r.id} data-testid={`cm-row-${def.code}`}>
                {cols.map((x, i) => (i === 0 ? <th key={x.key} scope="row" data-label={x.label}>{show(x, r[x.key])}</th> : <td key={x.key} data-label={x.label} className={NUM.includes(x.type) ? 'num' : ''}>{show(x, r[x.key])}</td>))}
                {def.dated && <td data-label="Applies">{formatDate(r.effectiveFrom)}{r.effectiveTo ? ` to ${formatDate(r.effectiveTo)}` : " " + tt('commonMaster.onwards')}{r.status !== 'ACTIVE' && <> <StatusBadge status={r.status === 'PENDING' ? 'IN_REVIEW' : r.status} label={r.status === 'PENDING' ? tt('commonMaster.waitingForApproval') : r.status.toLowerCase()} /></>}</td>}
                <td data-label="Source">{r.system ? tt('commonMaster.system') : tt('commonMaster.company')}{!def.dated && r.status !== 'ACTIVE' ? ` · ${r.status.toLowerCase()}` : ''}</td>
                <td><button type="button" className="btn btn-small" onClick={() => openRow(r.id)} aria-label={`${def.canEdit ? tt('commonMaster.open') : tt('commonMaster.view')} ${def.key.map((k) => r[k]).join(' / ')}`} data-testid={`cm-open-${def.code}`}>{def.canEdit ? tt('commonMaster.open') : tt('commonMaster.view')}</button></td>
              </tr>))}</tbody></table></div>
          <nav className="pager cm-pager" aria-label={tt('commonMaster.pagesOf', { label: def.label })}>
            <button type="button" className="btn" disabled={f.offset === 0} onClick={() => turn(Math.max(0, f.offset - f.limit))} data-testid={`cm-prev-${def.code}`}>{tt('commonMaster.previous')}</button>
            <span data-testid={`cm-page-no-${def.code}`}>{tt('commonMaster.pageOf', { page: pageNo, pages })}</span>
            <button type="button" className="btn" disabled={f.offset + f.limit >= total} onClick={() => turn(f.offset + f.limit)} data-testid={`cm-next-${def.code}`}>{tt('commonMaster.next')}</button>
            <label className="check cm-size">{tt('commonMaster.rows')}{' '}<select value={f.limit} onChange={(e) => set({ limit: Number(e.target.value) })} data-testid={`cm-size-${def.code}`}>{SIZES.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
          </nav>
        </>
      )}
      {f.row && <RowPanel key={f.row} def={def} id={f.row} onClose={closeRow} onEdit={(row) => formRef.current?.open(row)} />}
      <RowForm ref={formRef} def={def} />
    </section>
  );
}

function RowPanel({ def, id, onClose, onEdit }) {
  const t = useT('mdm');
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['mdm', 'common', def.code, 'row', id], queryFn: () => mdm.commonRow(def.code, id), retry: false });
  const heading = useRef(null);
  const keyOf = useRef(keyMaker()).current;
  const [error, setError] = useState(null);
  const [retiring, setRetiring] = useState(false);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (q.data) heading.current?.focus(); }, [Boolean(q.data)]);
  const close = <button type="button" className="btn btn-small" onClick={onClose} data-testid="cmr-close">{t('commonMaster.close')}</button>;
  if (q.isPending) return <aside className="mdm-panel cm-panel"><Skeleton label={t('commonMaster.loadingTheRow')} rows={2} /></aside>;
  if (q.isError) return <aside className="mdm-panel cm-panel" data-testid="cm-panel"><div className="actions">{close}</div><ErrorState error={q.error} onRetry={q.refetch} /></aside>;
  const r = q.data;
  const retire = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (why.trim().length < 5) { setError({ form: t('commonMaster.correctTheFields'), fields: { retireWhy: t('commonMaster.errRetireWhy') } }); return; }
    setBusy(true);
    try {
      const body = { reason: why.trim(), version: r.rowVersion };
      await mdm.commonRetire(def.code, id, body, keyOf(JSON.stringify([def.code, id, body])));
      qc.invalidateQueries({ queryKey: ['mdm', 'common'] });
      onClose();
    } catch (err) {
      if (!err?.status) setError({ form: t('commonMaster.notSent'), fields: {} });
      else if (err.status === 409) { setError({ form: t('commonMaster.conflict'), fields: {} }); q.refetch(); }
      else { const info = errorInfo(err); setError({ ...info, fields: info.fields?.reason ? { retireWhy: info.fields.reason } : {} }); }
    } finally { setBusy(false); }
  };
  return (
    <aside className="mdm-panel cm-panel" aria-labelledby="cmr-title" data-testid="cm-panel">
      <div className="page-head"><h3 id="cmr-title" tabIndex={-1} ref={heading}>{def.key.map((k) => r[k]).join(' / ')}</h3><span className="muted small">{r.system ? t('commonMaster.systemRowAChange') : t('commonMaster.yourCompanySRow')}</span>{close}</div>
      <dl className="kv-list">{def.fields.map((x) => <div className="kv" key={x.key}><dt>{x.label}</dt><dd data-testid={`cmr-${x.key}`}>{show(x, r[x.key])}</dd></div>)}<div className="kv"><dt>{t('commonMaster.applies')}</dt><dd>{formatDate(r.effectiveFrom)}{r.effectiveTo ? ` to ${formatDate(r.effectiveTo)}` : " " + t('commonMaster.onwards')}</dd></div></dl>
      {!r.canEdit && <p className="muted small" data-testid="cmr-readonly">{t('commonMaster.readOnly')}</p>}
      {retiring ? (
        <form className="cm-retire" onSubmit={retire} noValidate aria-labelledby="cmr-retire-title" data-testid="cmr-retire-form">
          <h4 id="cmr-retire-title">{t('commonMaster.retireTitle', { row: def.key.map((k) => r[k]).join(' / ') })}</h4>
          <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={error?.fields ?? {}} labelOf={() => t('commonMaster.retireWhy')} />
          <Field label={t('commonMaster.retireWhy')} name="retireWhy" error={error} hint={t('commonMaster.retireHint')}><textarea id="f-retireWhy" rows="2" maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} data-testid="cmr-retire-why" /></Field>
          <div className="actions"><button type="button" className="btn" onClick={() => { setRetiring(false); setError(null); }}>{t('commonMaster.cancel')}</button><button type="submit" className="btn btn-danger" disabled={busy} aria-busy={busy} data-testid="cmr-retire-confirm">{busy ? t('commonMaster.saving') : t('commonMaster.noLongerUsed')}</button></div>
        </form>
      ) : (
        <div className="actions-row">
          {r.canEdit && r.status === 'ACTIVE' && <button type="button" className="btn btn-primary" onClick={() => onEdit(r)} data-testid="cmr-change">{def.approval ? t('commonMaster.proposeAChangeFrom') : t('commonMaster.change')}</button>}
          {r.canEdit && r.status === 'ACTIVE' && !def.approval && <button type="button" className="btn" onClick={() => { setWhy(''); setError(null); setRetiring(true); }} data-testid="cmr-retire">{t('commonMaster.noLongerUsed')}</button>}
        </div>
      )}
      {!retiring && error?.form && <p className="field-error" role="alert">{error.form}</p>}
      {r.history.length > 1 && <><h4>{t('commonMaster.history')}</h4><div className="table-wrap" tabIndex={0} role="region" aria-label={t('commonMaster.history')}><table className="grid"><thead><tr><th>{t('commonMaster.appliesFrom')}</th><th>{t('commonMaster.until')}</th><th>{t('commonMaster.state')}</th><th>{t('commonMaster.source')}</th>{def.fields.filter((x) => !def.key.includes(x.key)).slice(0, 4).map((x) => <th key={x.key}>{x.label}</th>)}</tr></thead>
        <tbody>{r.history.map((h) => <tr key={h.id} data-testid="cmr-history"><td data-label="Applies from">{formatDate(h.effectiveFrom)}</td><td data-label="Until">{h.effectiveTo ? formatDate(h.effectiveTo) : '—'}</td><td data-label="State">{h.status.toLowerCase()}</td><td data-label="Source">{h.system ? t('commonMaster.system') : t('commonMaster.company')}</td>{def.fields.filter((x) => !def.key.includes(x.key)).slice(0, 4).map((x) => <td key={x.key} data-label={x.label}>{show(x, h[x.key])}</td>)}</tr>)}</tbody></table></div></>}
      {r.requests.length > 0 && <><h4>{t('commonMaster.changeRequests')}</h4><ul className="mdm-list">{r.requests.map((c) => <li key={c.id}><Link to={`/admin/master-data/change-requests?view=all&open=${c.id}`}>#{c.id}{' '}{t('commonMaster.from', { effectiveFrom: formatDate(c.effectiveFrom) })}</Link> · {c.status.toLowerCase()} · {c.justification}</li>)}</ul></>}
    </aside>
  );
}

/** What the page can see is wrong before sending: field -> message. The server checks the same again. */
export function checkRow(def, data, meta, row, t) {
  const e = {};
  for (const x of def.fields) {
    if (row && def.key.includes(x.key)) continue;
    const v = data[x.key];
    if (x.required && x.type !== 'bool' && (v == null || String(v).trim() === '')) e[x.key] = t('commonMaster.errRequired', { label: x.label });
    else if (x.type === 'json' && v) { try { if (!Array.isArray(JSON.parse(v))) throw new Error('not a list'); } catch { e[x.key] = t('commonMaster.errJson', { label: x.label }); } }
    else if (NUM.includes(x.type) && v !== '' && v != null && !Number.isFinite(Number(v))) e[x.key] = t('commonMaster.errNumber', { label: x.label });
  }
  if (def.approval) {
    if (!meta.effectiveFrom) e.effectiveFrom = t('commonMaster.errFrom');
    else if (meta.effectiveFrom < todayIST()) e.effectiveFrom = t('commonMaster.errPast');
    if (meta.justification.trim().length < 10) e.justification = t('commonMaster.errWhy');
  }
  return e;
}

/** Add or change a row. The fields follow the master's definition; a statutory change asks for its date and a justification. */
function RowForm({ ref, def }) {
  const t = useT('mdm');
  const qc = useQueryClient();
  const dlg = useRef(null);
  const doneRef = useRef(null);
  const keyOf = useRef(keyMaker()).current;
  const [row, setRow] = useState(null);
  const [data, setData] = useState({});
  const [start, setStart] = useState({});
  const [meta, setMeta] = useState({ effectiveFrom: todayIST(), justification: '' });
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  if (ref) ref.current = { open: (r) => { const d = r ? Object.fromEntries(def.fields.map((x) => [x.key, x.type === 'json' ? JSON.stringify(r[x.key] ?? []) : r[x.key] ?? ''])) : { ...(def.code === 'lookups' ? { active: true } : {}) }; setRow(r); setData(d); setStart(d); setMeta({ effectiveFrom: todayIST(), justification: '' }); setError(null); setDone(null); setDiscarding(false); dlg.current?.showModal(); } };
  useEffect(() => { if (done) doneRef.current?.focus(); }, [done]);
  const dirty = JSON.stringify(data) !== JSON.stringify(start) || meta.justification.trim() !== '';
  const close = () => { setDiscarding(false); dlg.current?.close(); };
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const wrong = checkRow(def, data, meta, row, t);
    if (Object.keys(wrong).length) { setError({ form: t('commonMaster.correctTheFields'), fields: wrong }); return; }
    const payload = {};
    for (const x of def.fields) {
      if (row && def.key.includes(x.key)) continue;
      let v = data[x.key];
      if (x.type === 'json') v = v ? JSON.parse(v) : [];
      if (x.type === 'int' && v !== '' && v != null) v = Number(v);
      if (row && String(v ?? '') === String(x.type === 'json' ? JSON.stringify(row[x.key] ?? []) : row[x.key] ?? '')) continue;
      payload[x.key] = v === '' ? null : v;
    }
    setBusy(true);
    try {
      const body = row ? { data: payload, version: row.rowVersion, ...(def.approval ? { effectiveFrom: meta.effectiveFrom } : {}), justification: meta.justification.trim() || undefined }
        : { data: payload, ...(def.approval ? { effectiveFrom: meta.effectiveFrom } : {}), justification: meta.justification.trim() || undefined };
      const key = keyOf(JSON.stringify([def.code, row?.id ?? null, body]));
      const out = row ? await mdm.commonUpdate(def.code, row.id, body, key) : await mdm.commonCreate(def.code, body, key);
      qc.invalidateQueries({ queryKey: ['mdm'] });
      setDone(out.applied ? 'Saved.' : `Sent for approval (request ${out.changeRequestId}): an accounts manager and then the CFO approve it. It applies from ${formatDate(out.effectiveFrom)}.`);
    } catch (err) {
      if (!err?.status) setError({ form: t('commonMaster.notSent'), fields: {} });
      else if (err.status === 409 && row) { setError({ ...errorInfo(err), form: `${err.message} ${t('commonMaster.conflictKept')}` }); qc.invalidateQueries({ queryKey: ['mdm', 'common', def.code] }); }
      else setError(errorInfo(err));
    } finally { setBusy(false); }
  };
  const fields = error?.fields ?? {};
  const labelOf = (k) => def.fields.find((x) => x.key === k)?.label ?? { effectiveFrom: t('commonMaster.appliesFromRequired'), justification: t('commonMaster.justification') }[k] ?? k;
  const input = (x) => {
    const common = { id: `f-${x.key}`, name: x.key, value: data[x.key] ?? '', onChange: (e) => setData({ ...data, [x.key]: x.type === 'bool' ? e.target.checked : e.target.value }), disabled: Boolean(row) && def.key.includes(x.key), 'data-testid': `cmf-${x.key}`, 'aria-invalid': fields[x.key] ? true : undefined };
    if (x.type === 'enum') return <select {...common}><option value="">{t('commonMaster.choose2')}</option>{x.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
    if (x.type === 'bool') return <input type="checkbox" {...common} value={undefined} checked={Boolean(data[x.key])} />;
    if (x.type === 'date') return <input type="date" {...common} />;
    if (x.type === 'json') return <textarea rows="3" {...common} />;
    if (x.type === 'ref') return <RefSelect refCode={x.ref} {...common} />;
    return <input inputMode={NUM.includes(x.type) ? 'decimal' : undefined} maxLength={x.max ?? undefined} autoComplete="off" {...common} />;
  };
  return (
    <dialog ref={dlg} className="dialog dialog-wide cm-dialog" aria-labelledby={`cmf-title-${def.code}`} data-testid={`cm-form-${def.code}`} onCancel={(e) => { if (dirty && !done) { e.preventDefault(); setDiscarding(true); } }}>
      <form onSubmit={submit} noValidate>
        <h2 id={`cmf-title-${def.code}`}>{row ? `Change ${def.key.map((k) => row[k]).join(' / ')}` : `New: ${def.label.toLowerCase()}`}</h2>
        {done ? <><p role="status" tabIndex={-1} ref={doneRef} data-testid="cmf-done">{done}</p><div className="actions"><button type="button" className="btn btn-primary" onClick={() => dlg.current?.close()}>{t('commonMaster.close')}</button></div></> : <>
          <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} />
          {error?.form && <span className="sr-only" data-testid="cmf-error">{error.form}</span>}
          {row?.system && !def.approval && <p className="muted small">{t('commonMaster.thisIsASystem')}</p>}
          <div className="mdm-fields">{def.fields.map((x) => <Field key={x.key} label={`${x.label}${x.required ? ' (required)' : ''}`} name={x.key} error={{ fields }} hint={x.hint}>{input(x)}</Field>)}</div>
          {def.approval && <Field label={t('commonMaster.appliesFromRequired')} name="effectiveFrom" error={{ fields }} hint={row ? `After ${formatDate(row.effectiveFrom)}, the date of the current row` : null}><input id="f-effectiveFrom" type="date" min={todayIST()} value={meta.effectiveFrom} onChange={(e) => setMeta({ ...meta, effectiveFrom: e.target.value })} data-testid="cmf-from" /></Field>}
          <Field label={def.approval ? t('commonMaster.justificationRequiredTheNotification') : t('commonMaster.reasonOptional')} name="justification" error={{ fields }}><textarea id="f-justification" rows="2" value={meta.justification} maxLength={500} onChange={(e) => setMeta({ ...meta, justification: e.target.value })} data-testid="cmf-why" /></Field>
          {discarding ? (
            <div role="group" aria-labelledby={`cmf-discard-${def.code}`} className="mdm-banner" data-testid="cmf-discard-panel">
              <p id={`cmf-discard-${def.code}`}><strong>{t('commonMaster.discardTitle')}</strong></p>
              <div className="actions"><button type="button" className="btn btn-danger" onClick={close} data-testid="cmf-discard-confirm">{t('commonMaster.discard')}</button><button type="button" className="btn" onClick={() => setDiscarding(false)}>{t('commonMaster.keepEditing')}</button></div>
            </div>
          ) : (
            <div className="actions cm-actions"><button type="button" className="btn" onClick={() => (dirty ? setDiscarding(true) : close())}>{t('commonMaster.cancel')}</button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="cmf-submit">{busy ? t('commonMaster.saving') : def.approval ? t('commonMaster.sendForApproval') : t('commonMaster.save')}</button></div>
          )}
        </>}
      </form>
    </dialog>
  );
}

function RefSelect({ refCode, empty, ...props }) {
  const t = useT('mdm');
  const q = useQuery({ queryKey: ['mdm', 'common', refCode, 'options'], queryFn: () => mdm.common(refCode, { limit: 200, offset: 0 }), retry: false, staleTime: 60_000 });
  const keyOf = (r) => r.code ?? r.section;
  return <select {...props}><option value="">{empty ?? t('commonMaster.choose2')}</option>{(q.data?.rows ?? []).map((r) => <option key={r.id} value={keyOf(r)}>{keyOf(r)} {r.name ?? r.description ?? ''}</option>)}</select>;
}
