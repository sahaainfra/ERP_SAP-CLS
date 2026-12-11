import { useSwipe, usePullToRefresh } from '../device/gestures.js';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useFlagOn } from '../shell/api.js';
import { useT } from '../i18n/index.js';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, authHeaders, authMode, refreshSession } from '../api/index.js';
import Icon from '../design/Icon.jsx';
import StatusBadge from '../design/StatusBadge.jsx';
import { formatNumberInput } from '../../../shared/forms/numbers.js';
import { formatBusinessDate, todayIst } from '../forms/dates.js';
import { formatDateTime } from '../format.js';
import { confirmLeave } from '../forms/guard.js';
import { ConfirmDialog } from '../feedback/Dialogs.jsx';
import { QueryError } from '../feedback/states.jsx';
import { NO_VALUE, OPERATOR_LABELS, PAGE_SIZES, datePresets, describeFilters, filtersFromSearch, listFromSearch, moveColumn, nextSort, removeFilter, setFilter, toQuery, viewConfig, visibleColumns, windowOf, writeListAddress } from './state.js';

// The List Report (part 03.03): every register's list. The server does the work (BR-01): search, filters with operators, sort, pages of
// 25-200, the total count and the totals of numeric columns over the whole filtered set. The component adds the filter bar (quick
// chips, "mine", date presets, an advanced builder), saved views (personal or shared), the column chooser kept per person, selection
// with the page's bulk actions, exports on the server, row links and actions, cards on a phone, and the empty, error and no-permission
// states. API: see the Form Components / List Report section of the design system and docs/erp/ARCHITECTURE.md section 27.

const unwrap = async (p) => (await p).data;
const useMedia = (q) => {
  const [on, setOn] = useState(() => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q).matches : false));
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(q);
    const on2 = () => setOn(mq.matches);
    mq.addEventListener('change', on2);
    return () => mq.removeEventListener('change', on2);
  }, [q]);
  return on;
};

/** A value shown the Indian way for its column type. */
export function formatCell(col, value) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'string' && /^•+$/.test(value)) return value; // masked
  if (typeof value === 'boolean') return value ? '✓' : ''; // P376: a yes/no column (the current baseline) arrived as true and the number formatter threw, taking the list down
  // an amount in rupees arrives as a JSON number (25000.75): the decimal helper takes a fractional value only as a string (part 23.01 found a list crashing on one)
  const n = typeof value === 'number' ? String(value) : value;
  if (col.type === 'money') return formatNumberInput(n);
  if (col.type === 'number' && col.plain) return String(value); // a year or a number that is a name, not an amount: no grouping
  if (col.type === 'number') return formatNumberInput(n, { scale: Number.isInteger(Number(value)) ? 0 : 2, trim: true });
  if (col.type === 'date') return formatBusinessDate(value);
  if (col.type === 'datetime') return formatDateTime(value);
  if (col.type === 'enum') return col.options?.find(([v]) => v === value)?.[1] ?? value;
  return String(value);
}

function FilterBuilder({ columns, onAdd }) {
  const t = useT('plat');
  const filterable = columns.filter((c) => c.filterable && c.operators.length);
  const [key, setKey] = useState(filterable[0]?.key ?? '');
  const col = filterable.find((c) => c.key === key);
  const [op, setOp] = useState(col?.operators[0] ?? 'eq');
  const [value, setValue] = useState('');
  const [to, setTo] = useState('');
  useEffect(() => { if (col && !col.operators.includes(op)) setOp(col.operators[0]); }, [col, op]);
  if (!col) return null;
  const input = (v, set, label) => (col.options
    ? <select aria-label={label} value={v} onChange={(e) => set(e.target.value)}><option value="">{t('listReport.choose')}</option>{col.options.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select>
    : <input aria-label={label} type={col.type === 'date' || col.type === 'datetime' ? 'date' : 'text'} inputMode={['money', 'number'].includes(col.type) ? 'decimal' : undefined} value={v} onChange={(e) => set(e.target.value)} />);
  return (
    <form className="lr-builder" onSubmit={(e) => { e.preventDefault(); onAdd({ key, op, value: NO_VALUE.has(op) ? '1' : op === 'between' ? `${value},${to}` : value }); setValue(''); setTo(''); }} aria-label={t('listReport.addAFilter')}>
      <select aria-label={t('listReport.field')} value={key} onChange={(e) => setKey(e.target.value)}>{filterable.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
      <select aria-label={t('listReport.operator')} value={op} onChange={(e) => setOp(e.target.value)}>{col.operators.map((o) => <option key={o} value={o}>{OPERATOR_LABELS[o]}</option>)}</select>
      {!NO_VALUE.has(op) && input(value, setValue, 'Value')}
      {op === 'between' && input(to, setTo, 'Up to')}
      <button type="submit" className="btn btn-small" disabled={!NO_VALUE.has(op) && (value === '' || (op === 'between' && to === ''))}>{t('listReport.addFilter')}</button>
    </form>
  );
}

function ViewsMenu({ list, views, current, canShare, onApply, onSave, onDelete, roles }) {
  const t = useT('plat');
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const [shareRoles, setShareRoles] = useState('');
  const [makeDefault, setMakeDefault] = useState(false);
  const [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await onSave({ name: name.trim(), isShared: shared, shareScope: shared ? { roles: shareRoles.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) } : {}, isDefault: makeDefault });
      setName('');
    } catch (err) { setError(err.message); }
  };
  return (
    <details className="lr-menu" data-testid="views-menu">
      <summary className="btn"><Icon name="erp.action.pin" size={16} />{current ? `View: ${current.name}` : t('listReport.views')}</summary>
      <div className="lr-pop" role="group" aria-label={t('listReport.savedViews')}>
        {views.length === 0 && <p className="muted small">{t('listReport.noSavedViewsYet')}</p>}
        <ul className="lr-views">
          {views.map((v) => (
            <li key={v.id}>
              <button type="button" className="link" onClick={() => onApply(v)} aria-current={current?.id === v.id ? 'true' : undefined}>{v.name}</button>
              <span className="muted small">{v.isShared ? `shared${v.shareScope?.roles?.length ? ` with ${v.shareScope.roles.join(', ')}` : ''}${v.mine ? '' : ` by ${v.owner}`}` : t('listReport.personal')}{v.isDefault ? t('listReport.default') : ''}</span>
              {v.mine && <button type="button" className="link" aria-label={`Delete the view ${v.name}`} onClick={() => onDelete(v)}>{t('listReport.delete')}</button>}
            </li>
          ))}
        </ul>
        <form onSubmit={save} className="lr-saveview">
          <label className="ff-mini">{t('listReport.saveTheCurrentView')}<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required aria-label={t('listReport.viewName')} /></label>
          <label className="ff-check"><input type="checkbox" checked={makeDefault} onChange={(e) => setMakeDefault(e.target.checked)} />{' '}{t('listReport.openWithThisView')}</label>
          {canShare && <label className="ff-check"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />{' '}{t('listReport.shareIt')}</label>}
          {canShare && shared && <label className="ff-mini">{t('listReport.withRolesCommaSeparated')}<input value={shareRoles} onChange={(e) => setShareRoles(e.target.value)} placeholder={roles.join(', ')} aria-label={t('listReport.shareWithRoles')} /></label>}
          <button type="submit" className="btn btn-small btn-primary" disabled={!name.trim()}>{t('listReport.saveView')}</button>
          {error && <p className="ff-error" role="alert">{error}</p>}
          <p className="muted small">{t('listReport.listViewsKeepColumns', { list: list ?? '' })}</p>
        </form>
      </div>
    </details>
  );
}

function ColumnChooser({ all, order, hidden, onChange, onReset }) {
  const t = useT('plat');
  const keys = [...order.filter((k) => all.some((c) => c.key === k)), ...all.map((c) => c.key).filter((k) => !order.includes(k))];
  return (
    <details className="lr-menu" data-testid="column-chooser">
      <summary className="btn"><Icon name="erp.action.settings" size={16} />{t('listReport.columns')}</summary>
      <div className="lr-pop" role="group" aria-label={t('listReport.chooseAndOrderColumns')}>
        {/* the first column is always shown: one moved there is shown, and a saved view whose first column is hidden can show it again */}
        <ul className="lr-cols">
          {keys.map((k, i) => {
            const c = all.find((x) => x.key === k);
            return (
              <li key={k}>
                <label className="ff-check"><input type="checkbox" checked={!hidden.includes(k)} disabled={i === 0 && !hidden.includes(k)} onChange={(e) => onChange({ order: keys, hidden: e.target.checked ? hidden.filter((h) => h !== k) : [...hidden, k] })} /> {c.label}</label>
                <span className="lr-move">
                  <button type="button" className="btn btn-small" aria-label={`Move ${c.label} left`} disabled={i === 0} onClick={() => onChange({ order: moveColumn(keys, k, -1), hidden: i === 1 ? hidden.filter((h) => h !== k) : hidden })}>↑</button>
                  <button type="button" className="btn btn-small" aria-label={`Move ${c.label} right`} disabled={i === keys.length - 1} onClick={() => onChange({ order: moveColumn(keys, k, 1), hidden: i === 0 ? hidden.filter((h) => h !== keys[1]) : hidden })}>↓</button>
                </span>
              </li>
            );
          })}
        </ul>
        <button type="button" className="btn btn-small" onClick={onReset}>{t('listReport.resetColumns')}</button>
      </div>
    </details>
  );
}

/**
 * <ListReport
 *   listCode="ui.sample_requests" endpoint="/ui/sample-requests" title="..."
 *   rowHref={(row) => url} onOpen={(row) => ...}          row click opens the record; the link also opens in a new tab
 *   cardFields={['docNo', 'title', 'status', 'total']}      what a phone shows
 *   statusKey="status" mineFilter={{ key: 'createdBy' }} dateKey="docDate"
 *   bulkActions={[{ id, label, permission, confirm, reasonFor?: 'cancel', run: async (ids, { reasonCode, reason }) => ({ results: [{ id, ok, message }] }) }]}
 *     preview?: async (ids) => ({ rows: [{ id, label, ok, message }] })   PACK-10 (ff.list.pack10): who may act on each row, shown first
 *   rowActions={(row) => [{ label, onSelect }]} newAction={{ label, onClick }} session={session} empty={{ title, text }} />
 */
/** A row of the phone's card list: swipe it left (or press Actions) to show what can be done with it, swipe right to hide them. */
function CardRow({ rowHref, onOpenRow, actions, selectable, selected, onSelect, fields, label }) {
  const t = useT('plat');
  const [shown, setShown] = useState(false);
  const swipe = useSwipe((dir) => setShown(dir === 'left'));
  return (
    <li className={`lr-card ${shown ? 'is-swiped' : ''}`} {...swipe} data-testid="list-card">
      {selectable && <input type="checkbox" aria-label={`Select ${label}`} checked={selected} onChange={onSelect} />}
      <a href={rowHref} onClick={onOpenRow} className="lr-card-link">{fields}</a>
      {actions.length > 0 && <button type="button" className="btn btn-small lr-card-more" aria-expanded={shown} aria-label={`Actions for ${label}`} onClick={() => setShown((v) => !v)}>{t('listReport.actions')}</button>}
      {shown && (
        <div className="lr-card-actions" role="group" aria-label={`Actions for ${label}`}>
          {actions.map((a) => <button key={a.label} type="button" className="btn" disabled={a.disabled} onClick={() => { setShown(false); a.onSelect(); }}>{a.label}</button>)}
        </div>
      )}
    </li>
  );
}

export default function ListReport({ listCode, endpoint, exportEndpoint, csvExportEndpoint, exportPermission, exportFormats = ['xlsx', 'csv', 'pdf'], title, rowHref, onOpen, cardFields, statusKey, mineFilter, dateKey, bulkActions = [], rowActions, newAction, session, empty, permission, contextFilters = [], address = false, clampPage = false, selectList }) {
  const t = useT('plat');
  const qc = useQueryClient();
  const narrow = useMedia('(max-width: 767px)');
  const desc = useQuery({ queryKey: ['ui', 'list', listCode], queryFn: () => unwrap(api.get(`/ui/lists/${listCode}`)), staleTime: 5 * 60_000, retry: false });
  const prefs = useQuery({ queryKey: ['ui', 'preferences'], queryFn: () => unwrap(api.get('/ui/preferences')), staleTime: 60_000, retry: false });
  const views = useQuery({ queryKey: ['ui', 'saved-views', listCode], queryFn: () => unwrap(api.get(`/ui/saved-views?list=${encodeURIComponent(listCode)}`)), retry: false });
  const [state, setState] = useState(null);
  const [view, setView] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [notice, setNotice] = useState('');
  const [bulkResult, setBulkResult] = useState(null);
  const [bulkAsk, setBulkAsk] = useState(null); // the bulk action waiting for confirmation
  const [bulkPreview, setBulkPreview] = useState(null); // PACK-10: { action, rows, allowed, refused } or { action, loading } before a bulk action runs
  const [bulkIds, setBulkIds] = useState(null); // PACK-10: the rows the confirmed action runs on (the allowed ones), or null for all selected
  const pack10 = useFlagOn('ff.list.pack10');
  const tc = useT('common');
  const previewHeading = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const resizing = useRef(null);
  const columns = desc.data?.columns ?? [];

  // the drop-down menus (views, columns, export, filters, row actions) close on a click outside them or on Escape
  useEffect(() => {
    const closeOthers = (target) => document.querySelectorAll('details.lr-menu[open]').forEach((d) => { if (!d.contains(target)) d.open = false; });
    const onDown = (e) => closeOthers(e.target);
    const onKey = (e) => { if (e.key === 'Escape') closeOthers(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, []);

  // first state: the person's default view, else their table settings, else the list's defaults
  useEffect(() => {
    if (state || !desc.data || views.isPending || prefs.isPending) return;
    const saved = prefs.data?.tableSettings?.[listCode] ?? {};
    const def = (views.data ?? []).find((v) => v.isDefault && v.mine) ?? (views.data ?? []).find((v) => v.isDefault);
    const base = { q: '', sort: desc.data.defaultSort ?? '', page: 1, pageSize: saved.pageSize ?? 25, filters: [], columns: saved.columns ?? [], hidden: saved.hidden ?? [], widths: saved.widths ?? {} };
    // the address may carry filters (a widget's drill-down, part 03.07): they apply on top of the view and beat the working context
    const fromAddress = filtersFromSearch(window.location.search);
    const start0 = def ? { ...base, ...def.config, page: 1 } : base;
    // with `address`, the search, sort, page and size the address carries win too (a reload, a shared link, Back from a record)
    const start = address ? { ...start0, ...listFromSearch(window.location.search) } : start0;
    setState(fromAddress.length ? { ...start, filters: [...(start.filters ?? []).filter((x) => !fromAddress.some((f) => f.key === x.key && f.op === x.op)), ...fromAddress] } : start);
    if (def) setView(def);
  }, [state, desc.data, views.isPending, views.data, prefs.isPending, prefs.data, listCode]);

  // `address`: the list's search, sort, page, size and the person's own filters follow into the address (replaceState: no extra history entry); the page's other parameters stay
  useEffect(() => {
    if (!address || !state) return;
    const next = writeListAddress(window.location.search, state, { sort: desc.data?.defaultSort ?? '', pageSize: 25 });
    const url = `${window.location.pathname}${next ? `?${next}` : ''}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url);
  }, [address, state, desc.data?.defaultSort]);

  // the working context (part 03.05) narrows the list on top of the person's own filters: { key, op, value } rows of the page
  const addressKeys = useMemo(() => new Set(filtersFromSearch(window.location.search).map((f) => f.key)), []);
  const ctxFilters = contextFilters.filter((c) => !addressKeys.has(c.key));
  const withContext = (st) => ({ ...st, filters: [...st.filters.filter((f) => !ctxFilters.some((c) => c.key === f.key && c.op === f.op)), ...ctxFilters] });
  const query = state ? toQuery(withContext(state)) : '';
  const list = useQuery({ queryKey: ['list', endpoint, query], queryFn: () => api.get(`${endpoint}?${query}`), enabled: Boolean(state), retry: false, select: selectList, placeholderData: (prev) => prev });
  const rows = list.data?.data ?? [];
  const pull = usePullToRefresh(() => list.refetch(), { enabled: Boolean(state) });
  const meta = list.data?.meta;
  // A return can remove the last matching issue on a filtered page.
  useEffect(() => {
    if (!clampPage || list.isPlaceholderData || !meta?.totalPages || meta.page <= meta.totalPages) return;
    setState(current => current?.page === meta.page ? { ...current, page: meta.totalPages } : current);
  }, [clampPage, list.isPlaceholderData, meta?.page, meta?.totalPages]);
  const shown = state ? visibleColumns(columns, state) : [];

  // column choices follow the person (ui_user_preferences.table_settings_json, FR-04)
  const persist = useMutation({ mutationFn: (settings) => unwrap(api.patch('/ui/preferences', { tableSettings: { [listCode]: settings } })), onSuccess: (data) => qc.setQueryData(['ui', 'preferences'], data) });
  // Part 10: the selection survives moving between pages, sorting and changing columns, so rows can be chosen across pages; a new search,
  // filter, view or grouping is a different set of rows, and starts the selection again (what is chosen is always inside what is shown)
  const update = (patch, { keep = false } = {}) => {
    setState((s) => ({ ...s, ...patch, page: patch.page ?? (keep ? s.page : 1) }));
    if (['q', 'filters', 'groupBy'].some((k) => k in patch)) setSelected(new Set());
    setBulkResult(null);
  };
  const saveColumns = (next) => {
    update(next, { keep: true });
    const s = { ...state, ...next };
    persist.mutate({ pageSize: s.pageSize, columns: s.columns, hidden: s.hidden, widths: s.widths });
  };

  const saveView = useMutation({ mutationFn: (body) => unwrap(api.post('/ui/saved-views', { list: listCode, ...body, config: viewConfig(state) })), onSuccess: (v) => { qc.invalidateQueries({ queryKey: ['ui', 'saved-views', listCode] }); setView(v); setNotice(`View "${v.name}" saved.`); } });
  const deleteView = useMutation({ mutationFn: (v) => unwrap(api.delete(`/ui/saved-views/${v.id}`, {}, { version: v.version })), onSuccess: () => { qc.invalidateQueries({ queryKey: ['ui', 'saved-views', listCode] }); setView(null); setNotice('View deleted.'); } });

  const can = (p) => !p || Boolean(session?.permissions?.includes(p));
  const actions = bulkActions.filter((a) => can(a.permission));
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const offPage = [...selected].filter((id) => !rows.some((r) => r.id === id)).length;
  const togglePage = () => setSelected((s0) => { const n = new Set(s0); for (const r of rows) { if (allOnPage) n.delete(r.id); else n.add(r.id); } return n; });
  const runBulk = async (a, payload = {}, only = null) => {
    const ids = only ?? [...selected];
    setBulkResult(null);
    setBulkPreview(null);
    try {
      const out = await a.run(ids, payload);
      const ok = out.results.filter((r) => r.ok).length;
      setBulkResult({ label: a.label, ok, failed: out.results.filter((r) => !r.ok) });
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ['list', endpoint] });
    } catch (err) {
      setBulkResult({ label: a.label, ok: 0, failed: [{ id: '-', message: `${err.message}${err.correlationId ? ` (Correlation ID ${err.correlationId})` : ''}` }] });
    }
  };

  // PACK-10: before a bulk action runs, the server says which selected rows this person may act on and why not the others; the action
  // then runs on the allowed rows only (the server still checks each one, so the run's own result stays the final word)
  const startPreview = async (a) => {
    const ids = [...selected];
    setBulkResult(null);
    setBulkPreview({ action: a, loading: true });
    try {
      const out = await a.preview(ids);
      setBulkPreview({ action: a, rows: out.rows, allowed: out.rows.filter((r) => r.ok).length });
    } catch (err) {
      setBulkPreview({ action: a, rows: [], allowed: 0, error: `${err.message}${err.correlationId ? ` (Correlation ID ${err.correlationId})` : ''}` });
    }
  };
  useEffect(() => { if (bulkPreview && !bulkPreview.loading) previewHeading.current?.focus(); }, [bulkPreview]);
  const goAfterPreview = () => {
    const a = bulkPreview.action; const only = bulkPreview.rows.filter((r) => r.ok).map((r) => r.id);
    setBulkPreview(null);
    if (a.confirm || a.reasonFor) { setBulkIds(only); setBulkAsk(a); } else runBulk(a, {}, only);
  };

  const [exporting, setExporting] = useState('');
  // a list whose module has no `<endpoint>/export` route exports through the List Report's route by list code; it offers Export only when its list has an export
  const canExport = (Array.isArray(exportPermission) ? exportPermission.every(can) : can(exportPermission)) && !(exportEndpoint?.startsWith('/ui/lists/') && desc.data && desc.data.exportable === false);
  // rows can be ticked for a bulk action, or to export only them (Part 10)
  const selectable = actions.length > 0 || canExport;
  const MAX_EXPORT_SELECTED = 1000;
  const MAX_BULK = 200; // the bulk endpoints take at most 200 records (e.g. ui.sample-requests/bulk)
  const exportAs = async (format, ids = null) => {
    const exportUrl = (format === 'csv' && csvExportEndpoint) || exportEndpoint || `${endpoint}/export`;
    setExporting(format);
    setNotice('');
    try {
      const send = () => fetch(`/api/v1${exportUrl}?${toQuery({ ...withContext(state), page: 1 }, { format, ids: ids?.join(',') })}`, { headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() } });
      let res = await send();
      // this call does not go through the API client: an access token that has just expired is renewed here the same way, and the export asked again once
      if (res.status === 401 && authMode() === 'iam' && await refreshSession()) res = await send();
      if (res.status === 202) {
        const job = (await res.json()).data;
        setNotice(`The export has ${job.rows} rows, so it is being prepared in the background. It will appear under My Exports when ready.`);
        qc.invalidateQueries({ queryKey: ['ui', 'exports'] });
        return;
      }
      if (!res.ok) { const e = await res.json().catch(() => null); throw new Error(e?.error?.message ?? `The server answered ${res.status}`); }
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? `${listCode}.${format}`;
      const url = URL.createObjectURL(blob);
      Object.assign(document.createElement('a'), { href: url, download: name }).click();
      URL.revokeObjectURL(url);
      const sent = res.headers.get('x-export-rows');
      setNotice(ids ? `Exported ${sent ?? ''} of the ${ids.length} selected rows as ${format.toUpperCase()}${sent !== null && Number(sent) !== ids.length ? ': the others are no longer in this list or no longer yours to see' : ''}.` : `Exported ${sent ?? ''} rows as ${format.toUpperCase()}.`);
    } catch (err) {
      setNotice(`Export failed: ${err.message}`);
    } finally {
      setExporting('');
    }
  };

  // virtual scrolling for long pages
  const ROW_H = 44;
  const v7 = useFlagOn('ff.ui.p16607'); // part 166.7: the title with the count, group-by, the filter sheet on a phone
  const [sheet, setSheet] = useState(false);
  // PACK-11: the filter sheet is a modal on the phone: focus moves into it, Tab stays in it, Escape closes it, focus goes back to the button
  const sheetRef = useRef(null); const sheetOpener = useRef(null); const sheetWasOpen = useRef(false);
  useEffect(() => {
    if (sheet) sheetRef.current?.querySelector('[data-testid="filter-sheet-close"]')?.focus();
    else if (sheetWasOpen.current) sheetOpener.current?.focus();
    sheetWasOpen.current = sheet;
  }, [sheet]);
  const onSheetKey = (e) => {
    if (!sheet) return;
    if (e.key === 'Escape') { e.stopPropagation(); setSheet(false); return; }
    if (e.key !== 'Tab') return;
    const all = [...sheetRef.current.querySelectorAll('button, [href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')].filter((el) => !el.disabled && el.getClientRects().length > 0 && !el.closest('details:not([open]) > :not(summary)'));
    if (!all.length) return;
    const first = all[0]; const last = all[all.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  const groupBy = v7 ? state?.groupBy ?? '' : '';
  const long = !narrow && rows.length > 60 && !groupBy;
  const win = long ? windowOf({ count: rows.length, rowHeight: ROW_H, viewport: 560, scrollTop }) : { start: 0, end: rows.length, before: 0, after: 0 };
  const statusCol = columns.find((c) => c.key === statusKey);
  const presets = useMemo(() => datePresets(todayIst()), []);
  const dateFilter = state?.filters.find((f) => f.key === dateKey && f.op === 'between');
  const mine = mineFilter && state?.filters.some((f) => f.key === mineFilter.key && f.op === 'eq');
  const startResize = (key) => (e) => {
    e.preventDefault();
    const th = e.currentTarget.parentElement;
    resizing.current = { key, x: e.clientX, w: th.getBoundingClientRect().width };
    const move = (ev) => { const r = resizing.current; if (r) setState((s) => ({ ...s, widths: { ...s.widths, [r.key]: Math.max(60, Math.min(800, Math.round(r.w + ev.clientX - r.x))) } })); };
    const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); resizing.current = null; setState((s) => { persist.mutate({ pageSize: s.pageSize, columns: s.columns, hidden: s.hidden, widths: s.widths }); return s; }); };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
  };
  const resizeKey = (key) => (e) => {
    const by = e.key === 'ArrowRight' ? 20 : e.key === 'ArrowLeft' ? -20 : 0;
    if (!by) return;
    e.preventDefault();
    const w = Math.max(60, Math.min(800, (state.widths[key] ?? 160) + by));
    saveColumns({ widths: { ...state.widths, [key]: w } });
  };
  const open = (row) => (e) => {
    if (e.button === 1 || e.metaKey || e.ctrlKey || e.shiftKey) return; // a new tab or window: let the browser follow the link
    e.preventDefault();
    if (confirmLeave()) onOpen?.(row);
  };

  if (desc.isError || (list.isError && !list.data)) {
    const err = desc.error ?? list.error;
    return <QueryError error={err} what={title} permission={permission} onRetry={() => (desc.isError ? desc.refetch() : list.refetch())} />;
  }
  if (!state || !desc.data) return <div className="skeleton" aria-busy="true" aria-label={`Loading ${title}`}>{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton-row" />)}</div>;

  const filterWords = describeFilters(state.filters, columns);
  const firstKey = shown[0]?.key;
  // group-by (part 166.7, R18): the rows are sorted by the group's column on the server; a header starts each group, with the rows of the page in it
  // and the totals of their money and quantity columns
  const groupCol = groupBy ? columns.find((c) => c.key === groupBy) : null;
  const groupKey = (r) => (groupCol ? String(r[groupCol.key] ?? '') : '');
  const groupStarts = new Map();
  if (groupCol) rows.forEach((r, i) => { if (i === 0 || groupKey(rows[i - 1]) !== groupKey(r)) groupStarts.set(r.id, rows.filter((x) => groupKey(x) === groupKey(r))); });
  const groupLabel = (r) => (groupCol ? (groupCol.key === statusKey ? String(r[groupCol.key] ?? '').replace(/_/g, ' ').toLowerCase() : formatCell(groupCol, r[groupCol.key])) || '(none)' : '');
  const groupSum = (members, c) => members.reduce((n, x) => n + (Number(x[c.key]) || 0), 0);
  const groupable = columns.filter((c) => !['money', 'number', 'date', 'datetime'].includes(c.type) && !c.hiddenFromGroup);
  const filterCount = state.filters.length;
  const filtersOnSheet = v7 && narrow;
  return (
    <div className="lr" data-testid={`list-${listCode}`}>
      {v7 && <p className="lr-title" data-testid="list-title"><strong>{title}</strong>{meta && <span className="muted" data-testid="list-count"> ({meta.total})</span>}</p>}
      <div className="lr-bar" role="search">
        <input type="search" className="lr-search" aria-label={`Search ${title}`} placeholder={t('listReport.search')} value={state.q} onChange={(e) => update({ q: e.target.value })} />
        <ViewsMenu list={listCode} views={views.data ?? []} current={view} canShare={can('ui.view.share')} roles={session?.roles ?? []}
          onApply={(v) => { setView(v); update({ ...v.config, page: 1 }); setNotice(`View "${v.name}" applied.`); }} onSave={(b) => saveView.mutateAsync(b)} onDelete={(v) => window.confirm(`Delete the view "${v.name}"?`) && deleteView.mutate(v)} />
        <ColumnChooser all={columns} order={state.columns} hidden={state.hidden} onChange={({ order, hidden }) => saveColumns({ columns: order, hidden })} onReset={() => saveColumns({ columns: [], hidden: [], widths: {} })} />
        {canExport && <details className="lr-menu" data-testid="export-menu">
          <summary className="btn"><Icon name="erp.action.export" size={16} />{exporting ? `Exporting ${exporting.toUpperCase()}...` : t('listReport.export')}</summary>
          <div className="lr-pop lr-pop-export" role="group" aria-label={t('listReport.exportTheCurrentView')}>
            <p className="muted small">{t('listReport.theRowsOfThe')}{' '}{meta ? `${meta.total} rows.` : ''}</p>
            {exportFormats.map((f) => <button key={f} type="button" className="btn btn-small" disabled={Boolean(exporting) || !meta?.total} onClick={() => exportAs(f)}>{f.toUpperCase()}</button>)}
          </div>
        </details>}
        {v7 && groupable.length > 0 && (
          <label className="lr-group">{t('listReport.groupBy')}<select value={groupBy} onChange={(e) => update({ groupBy: e.target.value, ...(e.target.value ? { sort: e.target.value } : {}) })} data-testid="list-group-by">
              <option value="">{t('listReport.none')}</option>
              {groupable.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </label>
        )}
        {filtersOnSheet && <button type="button" className="btn" ref={sheetOpener} onClick={() => setSheet(true)} aria-haspopup="dialog" data-testid="filter-sheet-open"><Icon name="erp.action.filter" size={16} />{t('listReport.filters')}{filterCount ? ` (${filterCount})` : ''}</button>}
        <span className="spacer" />
        {newAction && can(newAction.permission) && <button type="button" className="btn btn-primary" onClick={newAction.onClick}><Icon name="erp.action.create" size={16} />{newAction.label}</button>}
      </div>
      {ctxFilters.length > 0 && <p className="muted small" data-testid="list-context">{t('listReport.showingTheWorkingContext', { v: ctxFilters.map((c) => c.value).join(' / ') })}</p>}
      {filtersOnSheet && sheet && <div className="lr-sheet-backdrop" onClick={() => setSheet(false)} aria-hidden="true" />}
      <div className={filtersOnSheet ? `lr-sheet${sheet ? ' is-open' : ''}` : 'lr-filters'} role={filtersOnSheet ? 'dialog' : undefined} aria-modal={filtersOnSheet && sheet ? 'true' : undefined} aria-label={filtersOnSheet ? `Filters of ${title}` : undefined} hidden={filtersOnSheet && !sheet} data-testid={filtersOnSheet ? 'filter-sheet' : undefined} ref={sheetRef} onKeyDown={filtersOnSheet ? onSheetKey : undefined}>
      {filtersOnSheet && <div className="lr-sheet-head"><strong>{t('listReport.filters')}</strong><button type="button" className="btn btn-small" onClick={() => setSheet(false)} data-testid="filter-sheet-close">{t('listReport.done')}</button></div>}
      <div className="lr-quick" role="group" aria-label={t('listReport.quickFilters')}>
        {statusCol?.options?.map(([v, l]) => {
          const on = state.filters.some((f) => f.key === statusKey && f.op === 'in' && f.value.split(',').includes(v));
          const values = (state.filters.find((f) => f.key === statusKey && f.op === 'in')?.value ?? '').split(',').filter(Boolean);
          const next = on ? values.filter((x) => x !== v) : [...values, v];
          return <button key={v} type="button" className={`lr-chip ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => update({ filters: setFilter(removeFilter(state.filters, statusKey, 'in'), { key: statusKey, op: 'in', value: next.join(',') }) })}>{l}</button>;
        })}
        {mineFilter && <button type="button" className={`lr-chip ${mine ? 'is-on' : ''}`} aria-pressed={Boolean(mine)} onClick={() => update({ filters: mine ? removeFilter(state.filters, mineFilter.key, 'eq') : setFilter(state.filters, { key: mineFilter.key, op: 'eq', value: session?.user ?? '' }) })}>{t('listReport.myRecords')}</button>}
        {dateKey && (
          <select aria-label={t('listReport.dateRange')} value={presets.find((p) => dateFilter?.value === `${p.from},${p.to}`)?.id ?? ''} onChange={(e) => { const p = presets.find((x) => x.id === e.target.value); update({ filters: p ? setFilter(removeFilter(state.filters, dateKey, 'between'), { key: dateKey, op: 'between', value: `${p.from},${p.to}` }) : removeFilter(state.filters, dateKey, 'between') }); }}>
            <option value="">{t('listReport.anyDate')}</option>
            {presets.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        )}
        <details className="lr-menu"><summary className="btn btn-small"><Icon name="erp.action.filter" size={16} />{t('listReport.moreFilters')}</summary><div className="lr-pop"><FilterBuilder columns={columns} onAdd={(f) => update({ filters: setFilter(state.filters, f) })} /></div></details>
      </div>
      {state.filters.length > 0 && (
        <ul className="lr-active" aria-label={t('listReport.activeFilters')}>
          {state.filters.map((f, i) => <li key={`${f.key}-${f.op}`} className="lr-chip is-on">{filterWords[i]} <button type="button" className="link" aria-label={`Remove the filter ${filterWords[i]}`} onClick={() => update({ filters: removeFilter(state.filters, f.key, f.op) })}>×</button></li>)}
          <li><button type="button" className="link" onClick={() => update({ filters: [], q: '' })}>{t('listReport.clearAll')}</button></li>
        </ul>
      )}
      </div>
      <p role="status" className="notice" data-testid="list-notice">{notice}</p>
      {selectable && selected.size > 0 && (
        <div className="toolbar lr-bulk" role="group" aria-label={t('listReport.actionsForTheSelected')} data-testid="bulk-bar">
          <strong data-testid="selected-count">{t('listReport.selected', { size: selected.size ?? '' })}{offPage > 0 ? ` (${offPage} on other pages)` : ''}</strong>
          {actions.map((a) => <button key={a.id} type="button" className="btn" disabled={selected.size > MAX_BULK || Boolean(bulkPreview?.loading)} onClick={() => (pack10 && a.preview ? startPreview(a) : a.confirm || a.reasonFor ? setBulkAsk(a) : runBulk(a))}>{a.label}</button>)}
          {actions.length > 0 && selected.size > MAX_BULK && <span className="muted small" data-testid="bulk-limit">{t('listReport.anActionTakesAt', { MAX_BULK: MAX_BULK ?? '', size: selected.size ?? '' })}</span>}
          {canExport && (selected.size <= MAX_EXPORT_SELECTED
            ? exportFormats.filter(f => f !== 'pdf').map((f) => <button key={f} type="button" className="btn" disabled={Boolean(exporting)} onClick={() => exportAs(f, [...selected])} data-testid={`export-selected-${f}`}>{t('listReport.exportSelected')}{f.toUpperCase()})</button>)
            : <span className="muted small">{t('listReport.moreThanRowsAre', { MAX_EXPORT_SELECTED: MAX_EXPORT_SELECTED ?? '' })}</span>)}
          <button type="button" className="btn" onClick={() => setSelected(new Set())}>{t('listReport.clearSelection')}</button>
        </div>
      )}
      {bulkPreview && (
        <section className="state" aria-labelledby="bulk-preview-h" data-testid="bulk-preview" aria-busy={bulkPreview.loading ? 'true' : undefined}>
          <h2 id="bulk-preview-h" ref={previewHeading} tabIndex={-1} className="small">{bulkPreview.loading ? tc('bulk.checking') : bulkPreview.error ? bulkPreview.error : tc('bulk.canDo', { action: bulkPreview.action.label, n: bulkPreview.allowed, total: bulkPreview.rows.length })}</h2>
          {bulkPreview.rows?.some((r) => !r.ok) && (<>
            <p>{tc('bulk.skipped')}</p>
            <ul data-testid="bulk-preview-refused">{bulkPreview.rows.filter((r) => !r.ok).map((r) => <li key={r.id} data-id={r.id}>{r.label ?? `#${r.id}`}: {r.message}</li>)}</ul>
          </>)}
          <div className="actions">
            <button type="button" className="btn" onClick={() => setBulkPreview(null)} data-testid="bulk-preview-cancel">{tc('bulk.cancel')}</button>
            {!bulkPreview.loading && !bulkPreview.error && <button type="button" className="btn btn-primary" disabled={bulkPreview.allowed === 0} onClick={() => goAfterPreview()} data-testid="bulk-preview-go">{bulkPreview.allowed === 0 ? tc('bulk.none') : tc('bulk.go', { n: bulkPreview.allowed })}</button>}
          </div>
        </section>
      )}
      <ConfirmDialog open={Boolean(bulkAsk)} title={bulkAsk ? `${bulkAsk.label}?` : ''} text={bulkAsk ? (typeof bulkAsk.confirm === 'function' ? bulkAsk.confirm(bulkIds?.length ?? selected.size) : bulkAsk.confirm) : ''} confirmLabel={bulkAsk?.label} danger={Boolean(bulkAsk?.reasonFor)} reasonFor={bulkAsk?.reasonFor ?? null}
        onCancel={() => { setBulkAsk(null); setBulkIds(null); }} onConfirm={async (payload) => { const a = bulkAsk; const only = bulkIds; setBulkAsk(null); setBulkIds(null); await runBulk(a, payload, only); }} />
      {bulkResult && (
        <div className={`state ${bulkResult.failed.length ? 'state-error' : ''}`} role="status" data-testid="bulk-result">
          <strong>{bulkResult.label}: {bulkResult.ok}{' '}{t('listReport.done2')}{bulkResult.failed.length ? `, ${bulkResult.failed.length} not done` : ''}.</strong>
          {bulkResult.failed.length > 0 && <ul>{bulkResult.failed.map((f) => <li key={f.id}>{f.label ?? `#${f.id}`}: {f.message}</li>)}</ul>}
        </div>
      )}
      {list.isPending && <div className="skeleton" aria-busy="true" aria-label={`Loading ${title}`}>{[0, 1, 2].map((i) => <div key={i} className="skeleton-row" />)}</div>}
      {meta && rows.length === 0 && (
        <div className="state">
          <h2>{state.filters.length || state.q ? `No ${title.toLowerCase()} match` : empty?.title ?? `No ${title.toLowerCase()} yet`}</h2>
          <p>{state.filters.length || state.q ? t('listReport.changeTheSearchOr') : empty?.text}</p>
          {state.filters.length || state.q ? <button type="button" className="btn" onClick={() => update({ filters: [], q: '' })}>{t('listReport.clearTheFilters')}</button> : newAction && can(newAction.permission) && <button type="button" className="btn btn-primary" onClick={newAction.onClick}>{newAction.label}</button>}
        </div>
      )}
      {(pull.offset > 0 || pull.refreshing) && <p className="pull-indicator" role="status" style={{ height: pull.offset }}>{pull.refreshing ? t('listReport.refreshing') : pull.ready ? t('listReport.letGoToRefresh') : t('listReport.pullDownToRefresh')}</p>}
      {rows.length > 0 && narrow && (
        <ul className="lr-cards" aria-label={title} data-testid="list-cards">
          {rows.map((r) => (
            <Fragment key={r.id}>
            {groupStarts.has(r.id) && <li className="lr-card-group" data-testid="list-group"><strong>{groupCol.label}: {groupLabel(r)}</strong> <span className="muted small">({groupStarts.get(r.id).length})</span></li>}
            <CardRow
              key={r.id} label={String(r[firstKey] ?? r.id)} rowHref={rowHref?.(r)} onOpenRow={open(r)} actions={rowActions ? rowActions(r) : []}
              selectable={selectable} selected={selected.has(r.id)} onSelect={() => setSelected((s0) => { const n = new Set(s0); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })}
              fields={(cardFields ?? shown.slice(0, 4).map((c) => c.key)).map((k, i) => {
                const c = columns.find((x) => x.key === k);
                if (!c) return null;
                return <span key={k} className={i === 0 ? 'lr-card-title' : 'lr-card-field'}>{i > 0 && <span className="muted small">{c.label}: </span>}{c.key === statusKey ? <StatusBadge status={r[k]} /> : formatCell(c, r[k]) || (i === 0 ? `#${r.id}` : '')}</span>;
              })}
            />
            </Fragment>
          ))}
        </ul>
      )}
      {rows.length > 0 && !narrow && (
        <div className={`lr-wrap ${long ? 'is-long' : ''}`} onScroll={(e) => long && setScrollTop(e.currentTarget.scrollTop)} tabIndex={0} aria-label={`${title} table`}>
          <table className="lr-table">
            <caption className="visually-hidden">{title}</caption>
            <thead>
              <tr>
                {selectable && <th className="lr-sel" scope="col"><input type="checkbox" aria-label={t('listReport.selectEveryRowOn')} checked={allOnPage} onChange={togglePage} /></th>}
                {shown.map((c, i) => {
                  const dir = state.sort === c.key ? 'ascending' : state.sort === `-${c.key}` ? 'descending' : 'none';
                  return (
                    <th key={c.key} scope="col" aria-sort={dir} className={`${i === 0 ? 'lr-freeze ' : ''}${['money', 'number'].includes(c.type) ? 'num' : ''}`} style={state.widths[c.key] ? { width: state.widths[c.key], minWidth: state.widths[c.key] } : undefined}>
                      {c.sortable ? <button type="button" className="lr-sort" onClick={() => update({ sort: nextSort(state.sort, c.key) })}>{c.label}<span aria-hidden="true">{dir === 'ascending' ? ' ▲' : dir === 'descending' ? ' ▼' : ''}</span></button> : c.label}
                      <span className="lr-resize" role="separator" aria-orientation="vertical" aria-label={`Resize ${c.label}`} aria-valuenow={state.widths[c.key] ?? 160} aria-valuemin={60} aria-valuemax={800} tabIndex={0} onPointerDown={startResize(c.key)} onKeyDown={resizeKey(c.key)} />
                    </th>
                  );
                })}
                {rowActions && <th scope="col"><span className="visually-hidden">{t('listReport.actions')}</span></th>}
              </tr>
            </thead>
            <tbody>
              {win.before > 0 && <tr aria-hidden="true" style={{ height: win.before }}><td colSpan={shown.length + 2} /></tr>}
              {rows.slice(win.start, win.end).map((r) => (
                <Fragment key={r.id}>
                {groupStarts.has(r.id) && (
                  <tr className="lr-group-row" data-testid="list-group">
                    {selectable && <td />}
                    {shown.map((c, i) => <td key={c.key} className={`${i === 0 ? 'lr-freeze ' : ''}${c.total ? 'num' : ''}`}>{i === 0 ? <strong>{groupCol.label}: {groupLabel(r)} <span className="muted">({groupStarts.get(r.id).length}{' '}{t('listReport.onThisPage')}</span></strong> : c.total ? <strong>{formatCell(c, groupSum(groupStarts.get(r.id), c))}</strong> : null}</td>)}
                    {rowActions && <td />}
                  </tr>
                )}
                <tr className={selected.has(r.id) ? 'is-selected' : ''} data-testid={`row-${r.id}`}>
                  {selectable && <td className="lr-sel"><input type="checkbox" aria-label={`Select ${r[firstKey] ?? r.id}`} checked={selected.has(r.id)} onChange={() => setSelected((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} /></td>}
                  {shown.map((c, i) => (
                    <td key={c.key} className={`${i === 0 ? 'lr-freeze ' : ''}${['money', 'number'].includes(c.type) ? 'num' : ''}`} data-label={c.label} title={['text', 'string'].includes(c.type) && String(r[c.key] ?? '').length > 40 ? String(r[c.key]) : undefined}>
                      {i === 0 && rowHref ? <a href={rowHref(r)} onClick={open(r)}>{formatCell(c, r[c.key]) || `#${r.id}`}</a> : c.key === statusKey ? <StatusBadge status={r[c.key]} /> : formatCell(c, r[c.key])}
                    </td>
                  ))}
                  {rowActions && (
                    <td>
                      <details className="lr-menu lr-rowmenu">
                        <summary className="btn btn-small" aria-label={`Actions for ${r[firstKey] ?? r.id}`}><Icon name="erp.action.more" size={16} /></summary>
                        <div className="lr-pop lr-pop-right" role="menu">
                          {rowActions(r).map((a) => <button key={a.label} type="button" role="menuitem" className="link" disabled={a.disabled} onClick={(e) => { e.currentTarget.closest('details').open = false; a.onSelect(); }}>{a.label}</button>)}
                        </div>
                      </details>
                    </td>
                  )}
                </tr>
                </Fragment>
              ))}
              {win.after > 0 && <tr aria-hidden="true" style={{ height: win.after }}><td colSpan={shown.length + 2} /></tr>}
            </tbody>
            {meta && Object.keys(meta.totals ?? {}).length > 0 && (
              <tfoot>
                <tr data-testid="list-totals">
                  {selectable && <td />}
                  {shown.map((c, i) => <td key={c.key} className={`${i === 0 ? 'lr-freeze ' : ''}${c.total ? 'num' : ''}`}>{i === 0 ? <strong>{t('listReport.totalOfRows', { total: meta.total ?? '' })}</strong> : c.total ? <strong data-testid={`total-${c.key}`}>{formatCell(c, meta.totals[c.key])}</strong> : ''}</td>)}
                  {rowActions && <td />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      {meta && narrow && Object.keys(meta.totals ?? {}).length > 0 && rows.length > 0 && (
        <p className="lr-cardtotals" data-testid="list-totals">{t('listReport.totalOfRows2', { total: meta.total ?? '', v: columns.filter((c) => c.total).map((c) => `${c.label} ${formatCell(c, meta.totals[c.key])}`).join(', ') })}</p>
      )}
      {meta && (
        <div className="pager">
          <span>{meta.total} {title.toLowerCase()}{t('listReport.pageOf', { page: meta.page ?? '', totalPages: meta.totalPages ?? '' })}{list.isFetching ? " " + t('listReport.updating') : ''}</span>
          <label className="shell-field"><span>{t('listReport.rows')}</span>
            <select aria-label={t('listReport.rowsPerPage')} value={state.pageSize} onChange={(e) => saveColumns({ pageSize: Number(e.target.value), page: 1 })}>{PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </label>
          <button type="button" className="btn" disabled={state.page <= 1} onClick={() => update({ page: 1 }, { keep: true })}>{t('listReport.first')}</button>
          <button type="button" className="btn" disabled={state.page <= 1} onClick={() => update({ page: state.page - 1 }, { keep: true })}>{t('listReport.previous')}</button>
          <button type="button" className="btn" disabled={state.page >= meta.totalPages} onClick={() => update({ page: state.page + 1 }, { keep: true })}>{t('listReport.next')}</button>
        </div>
      )}
    </div>
  );
}
