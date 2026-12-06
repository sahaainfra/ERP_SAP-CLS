import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime, toCsv } from '../../platform/format.js';
import ItemSelector from '../../platform/items/ItemSelector.jsx';
import { Field, Link, downloadCsv, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { items, keyMaker } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './ItemMigrationPage.css';

// Item Migration (Administration, part 06.03, FR-08): the materials the system held before the item master, as free text: item codes of the calculation engine's conversions and the lines of sample requests
// (description and unit). Each one is mapped to an existing item (chosen with the selector, a likely match suggested) or becomes a new item that keeps its old code; the old records are not rewritten,
// the map links them, so nothing that refers to them breaks.
// P163: the scope (this company's old materials, read now), where they were found, their state and a search are in the address; totals (materials, uses, still to map, mapped, waiting) count what is shown
// and are said with the filters; the shown rows export as CSV with the same columns and count; a mapping is sent once per row and body (a retry after a lost answer maps once), says it is busy, and a failed
// one is said on its row; a failed refresh keeps the rows with Try again.
const SOURCES = ['all', 'conversion', 'sample-request-line'];
const STATES = ['open', 'mapped', 'waiting', 'all'];
const fromUrl = () => { const p = new URLSearchParams(window.location.search); const src = p.get('source'); const st = p.get('show'); return { source: SOURCES.includes(src) ? src : 'all', show: STATES.includes(st) ? st : 'all', q: p.get('q') ?? '' }; };
const stateOf = (r) => (r.mappedTo ? 'mapped' : r.pending ? 'waiting' : 'open');

export default function ItemMigrationPage() {
  const t = useT('mdm');
  usePageTitle(t('itemMigration.itemMigration'));
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['mdm', 'items', 'migration'], queryFn: items.migration, retry: false });
  const [f, setF] = useState(fromUrl);
  const [pickFor, setPickFor] = useState(null);
  const [rowError, setRowError] = useState({});
  const [busyRow, setBusyRow] = useState(null);
  const [note, setNote] = useState(null);
  const keyOf = useRef(keyMaker()).current;
  const kept = useRef(null);
  if (q.data) kept.current = { data: q.data, at: q.dataUpdatedAt };
  const data = q.data ?? (q.isError ? kept.current?.data : undefined);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    for (const k of ['source', 'show', 'q']) p.delete(k);
    if (f.source !== 'all') p.set('source', f.source);
    if (f.show !== 'all') p.set('show', f.show);
    if (f.q.trim()) p.set('q', f.q.trim());
    const url = `${window.location.pathname}${p.toString() ? `?${p}` : ''}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url);
  }, [f]);
  useEffect(() => { const back = () => setF(fromUrl()); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const rows = useMemo(() => {
    const words = f.q.trim().toLowerCase();
    return (data?.rows ?? []).filter((r) => (f.source === 'all' || r.source === f.source) && (f.show === 'all' || stateOf(r) === f.show) && (!words || `${r.label} ${r.detail ?? ''} ${r.key}`.toLowerCase().includes(words)));
  }, [data, f]);
  if (q.error?.status === 403) return <NoPermission what="the migration of old materials" permission="mdm.item.migrate" />;
  if (!data && q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!data) return <Skeleton label={t('itemMigration.loadingTheOldMaterials')} rows={4} />;
  const idOf = (r) => `${r.source}|${r.key}`;
  const map = async (row, item) => {
    if (busyRow) return;
    setRowError((x) => ({ ...x, [idOf(row)]: null })); setNote(null); setBusyRow(idOf(row));
    const b = { source: row.source, key: row.key, itemId: item.id };
    try {
      await items.map(b, keyOf(JSON.stringify(b)));
      setNote(t('itemMigration.mapped', { label: row.label, code: item.code ?? '' }));
      qc.invalidateQueries({ queryKey: ['mdm', 'items', 'migration'] });
    } catch (e) {
      setRowError((x) => ({ ...x, [idOf(row)]: e?.status ? errorInfo(e).form : t('itemMigration.notSent') }));
    } finally { setBusyRow(null); }
  };
  const create = (row) => navigateTo(`/admin/items/new?legacySource=${encodeURIComponent(row.source)}&legacyKey=${encodeURIComponent(row.key)}`);
  const all = data.rows;
  const count = (list, s) => list.filter((r) => stateOf(r) === s).length;
  const uses = rows.reduce((n, r) => n + Number(r.uses ?? 0), 0);
  const summary = [f.source !== 'all' && t(`itemMigration.src_${f.source}`), f.show !== 'all' && t(`itemMigration.show_${f.show}`), f.q.trim() && t('itemMigration.sumSearch', { q: f.q.trim() })].filter(Boolean).join(' · ') || t('itemMigration.none');
  const fetched = formatDateTime(new Date(q.isError ? kept.current?.at : q.dataUpdatedAt).toISOString());
  const exportRows = () => {
    const head = [t('itemMigration.oldMaterial'), t('itemMigration.detail'), t('itemMigration.foundIn'), t('itemMigration.uses'), t('itemMigration.state'), t('itemMigration.itemCode'), t('itemMigration.itemName')];
    const body = rows.map((r) => [r.label, r.detail ?? '', r.source === 'conversion' ? t('itemMigration.unitConversions') : t('itemMigration.sampleRequestLines'), Number(r.uses ?? 0), t(`itemMigration.state_${stateOf(r)}`), r.mappedTo?.code ?? r.pending?.code ?? '', r.mappedTo?.name ?? '']);
    downloadCsv(`item-migration${f.show !== 'all' ? `-${f.show}` : ''}.csv`, toCsv(head, body), undefined, rows.length, { source: f.source, show: f.show, q: f.q.trim() || undefined });
  };
  const clear = () => setF({ source: 'all', show: 'all', q: '' });
  return (
    <section aria-labelledby="mig-title" data-testid="item-migration" className="mig-page">
      <PageHeader id="mig-title" title={t('itemMigration.itemMigration')} subtitle={t('itemMigration.scope', { open: count(all, 'open'), total: all.length })} />
      <div className="mig-filters" role="search">
        <Field label={t('itemMigration.search')} name="q" error={null}><input type="search" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder={t('itemMigration.searchHint')} data-testid="mig-q" /></Field>
        <Field label={t('itemMigration.foundIn')} name="source" error={null}><select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} data-testid="mig-source">{SOURCES.map((s) => <option key={s} value={s}>{t(`itemMigration.src_${s}`)}</option>)}</select></Field>
        <Field label={t('itemMigration.state')} name="show" error={null}><select value={f.show} onChange={(e) => setF({ ...f, show: e.target.value })} data-testid="mig-show">{STATES.map((s) => <option key={s} value={s}>{t(`itemMigration.show_${s}`)}</option>)}</select></Field>
        <div className="mig-actions"><button type="button" className="btn" onClick={clear} disabled={summary === t('itemMigration.none')} data-testid="mig-clear">{t('itemMigration.clear')}</button><button type="button" className="btn" onClick={exportRows} disabled={!rows.length} data-testid="mig-csv">{t('itemMigration.exportCsv', { n: rows.length })}</button></div>
      </div>
      <dl className="mig-totals" aria-label={t('itemMigration.totals')} data-testid="mig-totals">
        <div><dt>{t('itemMigration.materials')}</dt><dd data-testid="mig-total">{rows.length}</dd></div>
        <div><dt>{t('itemMigration.uses')}</dt><dd data-testid="mig-uses">{uses}</dd></div>
        <div><dt>{t('itemMigration.show_open')}</dt><dd data-testid="mig-open">{count(rows, 'open')}</dd></div>
        <div><dt>{t('itemMigration.show_mapped')}</dt><dd data-testid="mig-mapped">{count(rows, 'mapped')}</dd></div>
        <div><dt>{t('itemMigration.show_waiting')}</dt><dd data-testid="mig-waiting">{count(rows, 'waiting')}</dd></div>
        <div><dt>{t('itemMigration.filters')}</dt><dd data-testid="mig-summary">{summary}</dd></div>
      </dl>
      <p className="muted small" data-testid="mig-fetched">{t('itemMigration.fetchedAt', { at: fetched })}</p>
      {q.isError && <div className="mdm-banner mig-stale" role="alert" data-testid="mig-stale"><p>{t('itemMigration.stale', { at: fetched })}</p><button type="button" className="btn" onClick={() => q.refetch()} data-testid="mig-retry">{t('itemMigration.tryAgain')}</button></div>}
      {note && <p className="mdm-banner" role="status" data-testid="mig-note">{note}</p>}
      {all.length === 0 ? <EmptyState title={t('itemMigration.nothingToMigrate')} message={t('itemMigration.nothingMessage')} /> : rows.length === 0 ? <div data-testid="mig-empty"><EmptyState compact title={t('itemMigration.noneMatch')} message={t('itemMigration.noneMatchMessage')} /></div> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('itemMigration.oldMaterials')}><table className="grid"><thead><tr><th>{t('itemMigration.oldMaterial')}</th><th>{t('itemMigration.foundIn')}</th><th className="num">{t('itemMigration.uses')}</th><th>{t('itemMigration.mappedTo')}</th><th><span className="sr-only">{t('itemMigration.actions')}</span></th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={idOf(r)} data-testid="mig-row" aria-busy={busyRow === idOf(r)}>
              <th scope="row" data-label={t('itemMigration.oldMaterial')}>{r.label}<div className="muted small">{r.detail}</div></th>
              <td data-label={t('itemMigration.foundIn')}>{r.source === 'conversion' ? t('itemMigration.unitConversions') : t('itemMigration.sampleRequestLines')}</td><td className="num" data-label={t('itemMigration.uses')}>{r.uses}</td>
              <td data-label={t('itemMigration.mappedTo')}>{r.mappedTo ? <Link to={`/admin/items/item?id=${r.mappedTo.id}`}>{r.mappedTo.code} {r.mappedTo.name}</Link> : r.pending ? <>{t('itemMigration.waitingForApproval')}{' '}<Link to={`/admin/items/item?id=${r.pending.id}`}>{r.pending.code}</Link></> : r.suggest ? <span className="muted">{t('itemMigration.likely', { code: r.suggest.code ?? '' })} {r.suggest.name} ({r.suggest.score}%)</span> : '—'}
                {rowError[idOf(r)] && <p className="field-error" role="alert" data-testid="mig-error">{rowError[idOf(r)]}</p>}</td>
              <td className="mig-row-actions">{!r.mappedTo && !r.pending && <>
                {r.suggest && r.source !== 'conversion' && <button type="button" className="btn btn-small btn-primary" disabled={Boolean(busyRow)} onClick={() => map(r, r.suggest)} data-testid="mig-accept">{busyRow === idOf(r) ? t('itemMigration.mapping') : t('itemMigration.mapTo', { code: r.suggest.code ?? '' })}</button>}
                {r.source !== 'conversion' && <button type="button" className="btn btn-small" disabled={Boolean(busyRow)} onClick={() => setPickFor(r)} data-testid="mig-choose">{t('itemMigration.chooseAnItem')}</button>}
                <button type="button" className="btn btn-small" onClick={() => create(r)} data-testid="mig-create">{t('itemMigration.newItemFromThis')}</button></>}</td>
            </tr>))}</tbody></table></div>
      )}
      <ItemSelector open={Boolean(pickFor)} multiple={false} onClose={() => setPickFor(null)} onPick={(list) => { const row = pickFor; setPickFor(null); if (list[0] && row) map(row, list[0]); }} title={pickFor ? t('itemMigration.mapTitle', { label: pickFor.label }) : t('itemMigration.chooseAnItem')} />
    </section>
  );
}
