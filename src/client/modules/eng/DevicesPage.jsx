import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useRef, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime, toCsv } from '../../platform/format.js';
import { api } from '../../platform/api/index.js';
import { useDevices, useOffActions } from '../../platform/offline/api.js';
import { Field, FormDialog, Pager, downloadCsv, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { DEVICE_STATUS, ago } from './offline-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './DevicesPage.css';

// Devices (Administration, part 04.15): the browsers registered for offline work, with the person, the last sync, the clock difference and the status. Revoking a device makes its next contact remove its offline data
// (BR-03). The IT administrator sees every device; a person sees their own. The filters and the page are kept in the address, so a reload, a shared link or Back opens the same list.
const PAGE = 25;
const STATUSES = ['ACTIVE', 'REVOKED'];
const fromUrl = () => {
  const s = new URLSearchParams(window.location.search);
  const status = STATUSES.includes(s.get('status')) ? s.get('status') : '';
  const page = Math.max(1, Number.parseInt(s.get('page') ?? '1', 10) || 1);
  return { status, q: (s.get('q') ?? '').slice(0, 60), page };
};
const toUrl = ({ status, q, page }) => {
  const s = new URLSearchParams();
  if (status) s.set('status', status);
  if (q) s.set('q', q);
  if (page > 1) s.set('page', String(page));
  const search = s.toString();
  return `${window.location.pathname}${search ? `?${search}` : ''}`;
};
const CSV_HEAD = ['Person', 'Device', 'Platform', 'Registered', 'Last sync', 'Clock difference (s)', 'Status'];
const csvRow = (r) => [r.user, r.name, r.platform ?? '', r.registeredAt, r.lastSyncAt ?? '', Math.round(r.clockDriftMs / 1000), r.status];

export default function DevicesPage() {
  const t = useT('eng');
  const deviceStatusLabels = useEngLabels(DEVICE_STATUS);
  usePageTitle(t('devices.devices'));
  const initial = useRef(fromUrl()).current;
  const [filters, setFilters] = useState({ status: initial.status, q: initial.q });
  const [typed, setTyped] = useState(initial.q);
  const [page, setPage] = useState(initial.page);
  const [target, setTarget] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  const dialog = useRef(null);
  // the address follows the list; Back and Forward bring the list back
  useEffect(() => { const url = toUrl({ ...filters, page }); if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url); }, [filters, page]);
  useEffect(() => { const back = () => { const u = fromUrl(); setFilters({ status: u.status, q: u.q }); setTyped(u.q); setPage(u.page); }; window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  // one request when the person stops typing, not one for each letter
  useEffect(() => { if (typed === filters.q) return undefined; const id = setTimeout(() => { setFilters((f) => ({ ...f, q: typed.trim() })); setPage(1); }, 300); return () => clearTimeout(id); }, [typed, filters.q]);
  const list = useDevices({ ...filters, limit: PAGE, offset: (page - 1) * PAGE });
  const act = useOffActions();
  const d = list.data;
  const totalPages = d ? Math.max(1, Math.ceil(d.total / PAGE)) : 1;
  // a page past the end (a shared link after devices were removed, or a filter that narrowed the list) goes to the last page
  useEffect(() => { if (d && page > totalPages) setPage(totalPages); }, [d, page, totalPages]);
  if (list.error?.status === 403) return <NoPermission what={t('engWhat.theDevices')} permission="off.device.manage" />;
  const filtered = Boolean(filters.status || filters.q);
  const set = (p) => { setFilters((f) => ({ ...f, ...p })); setPage(1); };
  const clear = () => { setTyped(''); setFilters({ status: '', q: '' }); setPage(1); };
  // the export holds every device of the filtered list, not only the page on screen; the server's scope and filters apply
  const exportCsv = async () => {
    setExporting(true); setExportError(null);
    try {
      const rows = [];
      for (let offset = 0; ; offset += 100) {
        const qs = new URLSearchParams(Object.entries({ all: 'true', status: filters.status, q: filters.q, limit: '100', offset: String(offset) }).filter(([, v]) => v));
        const r = (await api.get(`/off/devices?${qs}`)).data;
        rows.push(...r.rows);
        if (r.rows.length < 100 || rows.length >= r.total) break;
      }
      downloadCsv('devices.csv', toCsv(CSV_HEAD, rows.map(csvRow)), undefined, rows.length, { status: filters.status, q: filters.q });
    } catch (er) { setExportError(errorInfo(er)); } finally { setExporting(false); }
  };
  const open = (row) => { setTarget(row); setReason(''); setError(null); dialog.current?.showModal?.(); };
  const revoke = async () => {
    setError(null);
    try {
      await act.revoke.mutateAsync({ id: target.id, reason });
      dialog.current?.close?.();
      setNotice(t('engMessage.deviceRevoked', { value: target.name || t('engMessage.device'), second: target.user }));
      setTarget(null);
    } catch (er) {
      // revoked meanwhile by someone else, or by an earlier try whose answer was lost: the list is read again and shows it
      if (er?.status === 409) { dialog.current?.close?.(); setNotice(t('devices.alreadyRevoked', { user: target.user })); setTarget(null); list.refetch(); return; }
      setError(errorInfo(er));
    }
  };
  const statusLabel = (s) => (s === 'ACTIVE' ? t('devices.active') : t('devices.revoked'));
  return (
    <section aria-labelledby="dv-title" className="devices-page eng-workspace" data-testid="devices">
      <PageHeader id="dv-title" title={t('devices.devices')} subtitle={t('devices.browsersRegisteredForOffline')} />
      {notice && <p role="status" className="notice" data-testid="dv-notice">{notice}</p>}
      {d && <p className="muted" data-testid="dv-counts">{t('devices.activeRevoked', { active: d.counts.active ?? '', revoked: d.counts.revoked ?? '' })}{' '}{t('devices.timesIst')}</p>}
      <form className="srch-form" role="search" aria-label={t('devices.filterTheDevices')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{t('devices.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })} data-testid="dv-status"><option value="">{t('devices.anyStatus')}</option><option value="ACTIVE">{t('devices.active')}</option><option value="REVOKED">{t('devices.revoked')}</option></select></label>
        <label className="field"><span>{t('devices.personOrDevice')}</span><input type="search" value={typed} maxLength={60} onChange={(e) => setTyped(e.target.value)} data-testid="dv-q" /></label>
        <button type="button" className="btn" onClick={exportCsv} disabled={!d?.rows.length || exporting} data-testid="dv-export"><Truncate text={exporting ? t('devices.exporting') : t('devices.exportCsv')} /></button>
      </form>
      {exportError && <p role="alert" className="error" data-testid="dv-export-error">{exportError.form}{exportError.correlationId ? ` (reference ${exportError.correlationId})` : ''}</p>}
      {filtered && d && (
        <p className="dv-filter" role="status" data-testid="dv-filter">
          {t('devices.filterSummary', { total: d.total, filters: [filters.status && statusLabel(filters.status), filters.q && `“${filters.q}”`].filter(Boolean).join(', ') })}{' '}
          <button type="button" className="btn btn-small" onClick={clear} data-testid="dv-clear"><Truncate text={t('devices.clearFilters')} /></button>
        </p>
      )}
      {list.isPending && <Skeleton label={t('devices.loadingTheDevices')} rows={3} />}
      {list.isError && <ErrorState title={t('devices.theDevicesCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      {d && (d.rows.length === 0 ? (filtered
        ? <EmptyState title={t('devices.noMatch')} message={t('devices.noMatchHint')} action={{ label: t('devices.clearFilters'), onClick: clear }} />
        : <EmptyState title={t('devices.noDevice')} message={t('engMessage.aDeviceAppearsHereWhenA')} />) : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('devices.devices')}>
          <table className="grid">
            <thead><tr><th>{t('devices.person')}</th><th>{t('devices.device')}</th><th>{t('devices.lastSync')}</th><th className="num">{t('devices.clockS')}</th><th>{t('devices.waiting')}</th><th>{t('devices.status')}</th><th><span className="sr-only">{t('devices.actions')}</span></th></tr></thead>
            <tbody>{d.rows.map((r) => (
              <tr key={r.id} data-testid={`dv-row-${r.id}`}>
                <th scope="row" data-label={t('devices.person')}>{r.user}</th><td data-label={t('devices.device')}>{r.name || r.platform || r.deviceId.slice(0, 12)}</td>
                <td data-label={t('devices.lastSync')}>{r.lastSyncAt ? <><span>{ago(r.lastSyncAt, t)}</span> <span className="muted small">{formatDateTime(r.lastSyncAt)}</span></> : t('devices.never')}</td>
                <td className="num" data-label={t('devices.clockS')}>{Math.round(r.clockDriftMs / 1000)}</td><td data-label={t('devices.waiting')}>{r.pending}</td>
                <td data-label={t('devices.status')}><StatusBadge status={deviceStatusLabels[r.status][0]} label={deviceStatusLabels[r.status][1]} />{r.revokedAt && <span className="muted small"> {formatDateTime(r.revokedAt)}</span>}</td>
                <td data-label={t('devices.actions')}>{!r.revokedAt ? <button type="button" className="btn btn-small" onClick={() => open(r)} aria-label={`${t('devices.revoke')} ${r.name || r.deviceId.slice(0, 12)} (${r.user})`} data-testid={`dv-revoke-${r.id}`}><Truncate text={t('devices.revoke')} /></button> : <span className="muted small">—</span>}</td>
              </tr>))}</tbody>
          </table>
        </div>
      ))}
      <Pager meta={d ? { total: d.total, page: Math.min(page, totalPages), totalPages } : null} page={page} setPage={setPage} noun="device(s)" />
      <FormDialog dialogRef={dialog} title={t('engDetail.revokeDevice', { a: target?.user ?? '' })} onSubmit={revoke} error={error} busy={act.revoke.isPending} submitLabel="Revoke the device" reason={false}>
        <p>{t('devices.thePersonIsSigned')}</p>
        <Field label={t('devices.reason')} name="reason" error={error}><input value={reason} required minLength={3} maxLength={300} onChange={(e) => setReason(e.target.value)} data-testid="dv-reason" /></Field>
      </FormDialog>
    </section>
  );
}
