import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useState } from 'react';
import Icon from '../../platform/design/Icon.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { deviceKey, discard, offlineState, refreshMasters, retry, sync, useOffline } from '../../platform/offline/engine.js';
import { useConfirmations, useOffActions } from '../../platform/offline/api.js';
import { Link, can, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { CMD_STATUS, ago } from './offline-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Sync Status (Mobile, part 04.15, FR-07): what is waiting on this phone, what became of what was sent, when it last worked, the errors with a way to retry, and a button to send now. A supervisor also sees the old
// commands that wait for confirmation (BR-02). The report covers this device's queue for the signed-in person only; the totals add up to the queue and filter it.
const SYNC_GROUPS = [
  { key: 'waiting', statuses: ['PENDING', 'DEFERRED'], tone: 'info' },
  { key: 'photos', statuses: ['APPLIED'], tone: 'info' },
  { key: 'decide', statuses: ['CONFLICT'], tone: 'warning' },
  { key: 'supervisor', statuses: ['NEEDS_CONFIRMATION'], tone: 'neutral' },
  { key: 'refused', statuses: ['ERROR', 'REJECTED', 'DECLINED'], tone: 'error' },
];
const KNOWN = new Set(SYNC_GROUPS.flatMap((g) => g.statuses));
/** The group a command is counted in; anything the server may add later is counted as other, so the totals always add up to the queue. */
const groupOf = (c) => SYNC_GROUPS.find((g) => g.statuses.includes(c.status))?.key ?? 'other';
const readShow = () => {
  const v = new URLSearchParams(window.location.search).get('show');
  return v && (SYNC_GROUPS.some((g) => g.key === v) || v === 'other') ? v : null;
};

export default function SyncStatusPage({ session }) {
  const t = useT('eng');
  const cmdStatusLabels = useEngLabels(CMD_STATUS);
  usePageTitle(t('syncStatus.syncStatus'));
  const off = useOffline();
  const sup = can(session, 'off.sync.confirm');
  const conf = useConfirmations(sup);
  const act = useOffActions();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [show, setShow] = useState(readShow);
  useEffect(() => { const back = () => setShow(readShow()); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const filter = (key) => {
    const next = show === key ? null : key;
    const url = new URL(window.location.href);
    if (next) url.searchParams.set('show', next); else url.searchParams.delete('show');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
    setShow(next);
  };
  const counts = off.queue.reduce((a, c) => ({ ...a, [c.status]: (a[c.status] ?? 0) + 1 }), {});
  const totals = off.queue.reduce((a, c) => ({ ...a, [groupOf(c)]: (a[groupOf(c)] ?? 0) + 1 }), {});
  const other = off.queue.filter((c) => !KNOWN.has(c.status)).length;
  const rows = show ? off.queue.filter((c) => groupOf(c) === show) : off.queue;
  const force = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await sync({ force: true });
      // a failed run is not "up to date": the error it recorded is shown instead
      if (offlineState().lastError) return;
      await refreshMasters();
      setMsg(r?.sent ? t('syncStatus.sentCount', { count: r.sent }) : t('syncStatus.upToDate'));
    } finally { setBusy(false); }
  };
  const decideError = act.decide.error ? errorInfo(act.decide.error) : null;
  const groupLabel = (key) => t(`syncStatus.group.${key}`);
  return (
    <section aria-labelledby="ss-title" className="sync-status eng-workspace" data-testid="sync-status">
      <PageHeader id="ss-title" title={t('syncStatus.syncStatus')} subtitle={t('syncStatus.scope', { user: off.user ?? '' })} />
      <ul className="field-status" aria-label={t('syncStatus.connection')}>
        <li data-testid="ss-online" data-online={off.online}><Icon name={off.online ? 'erp.state.sync' : 'erp.action.offline'} size={18} /> {off.online ? t('syncStatus.online') : t('syncStatus.offline')}</li>
        <li data-testid="ss-count" data-count={off.queue.length}><Icon name="erp.action.inbox" size={18} /> {off.queue.length === 0 ? t('syncStatus.nothingIsWaiting') : t('syncStatus.inTheQueue', { count: off.queue.length })}</li>
        <li data-testid="ss-last">{t('syncStatus.lastSync')}{' '}<strong>{off.lastSync ? `${ago(off.lastSync, t)} (${formatDateTime(off.lastSync)})` : t('syncStatus.never')}</strong></li>
        {off.lastAttempt && (!off.lastSync || Date.parse(off.lastAttempt) > Date.parse(off.lastSync)) && <li data-testid="ss-attempt">{t('syncStatus.lastAttempt')}{' '}<strong>{formatDateTime(off.lastAttempt)}</strong></li>}
      </ul>
      {off.driftWarning && <p role="alert" className="notice" data-testid="ss-drift">{off.driftWarning}</p>}
      {off.revoked && <p role="alert" className="error">{t('syncStatus.thisDeviceWasRevoked')}</p>}
      {off.locked && <p role="alert" className="error">{t('syncStatus.theOfflineCopyHas')}</p>}
      {off.lastError && <p role="alert" className="error" data-testid="ss-error">{off.lastError.message}</p>}
      <div className="actions">
        <button type="button" className="btn btn-primary btn-large" onClick={force} disabled={busy || off.syncing || !off.online || !off.ready} aria-describedby={!off.online ? 'ss-offline-hint' : undefined} data-testid="ss-force"><Truncate text={busy || off.syncing ? t('syncStatus.sending') : t('syncStatus.sendNow')} /></button>
        {counts.CONFLICT > 0 && <Link to="/field/sync/conflicts"><Truncate text={t('syncStatus.decideConflictS', { CONFLICT: counts.CONFLICT ?? '' })} /></Link>}
      </div>
      {!off.online && <p className="muted small" id="ss-offline-hint" data-testid="ss-offline-hint">{t('syncStatus.offlineHint')}</p>}
      {msg && <p role="status" className="notice" data-testid="ss-message">{msg}</p>}
      {off.queue.length > 0 && (
        <KpiRow label={t('syncStatus.totals')} testid="ss-totals">
          {SYNC_GROUPS.map((g) => <KpiTile key={g.key} kind="count" label={groupLabel(g.key)} value={totals[g.key] ?? 0} tone={totals[g.key] ? g.tone : 'neutral'} onClick={() => filter(g.key)} pressed={show === g.key} testid={`ss-total-${g.key}`} valueTestid={`ss-total-${g.key}-value`} />)}
          {other > 0 && <KpiTile kind="count" label={groupLabel('other')} value={other} onClick={() => filter('other')} pressed={show === 'other'} testid="ss-total-other" valueTestid="ss-total-other-value" />}
        </KpiRow>
      )}
      {show && off.queue.length > 0 && (
        <p className="ss-filter" role="status" data-testid="ss-filter">
          {t('syncStatus.showing', { shown: rows.length, total: off.queue.length, group: groupLabel(show) })}{' '}
          <button type="button" className="btn btn-small" onClick={() => filter(show)} data-testid="ss-show-all"><Truncate text={t('syncStatus.showAll')} /></button>
        </p>
      )}
      {off.queue.length === 0 ? <EmptyState compact title={t('syncStatus.nothingIsWaiting')} message={t('engMessage.formsYouFillInWithoutA')} action={{ label: t('engDetail.openForms'), onClick: () => navigateTo('/field/forms') }} /> : rows.length === 0 ? (
        <EmptyState compact title={t('syncStatus.noneInGroup', { group: groupLabel(show) })} message={t('syncStatus.noneInGroupHint')} />
      ) : (
        <ul className="op-comments" aria-label={t('syncStatus.theQueue')}>
          {rows.map((c) => {
            const [tone, text] = cmdStatusLabels[c.status] ?? cmdStatusLabels.PENDING;
            const waitingPhotos = (c.files ?? []).filter((f) => !f.error); const refusedPhotos = (c.files ?? []).filter((f) => f.error);
            return (
              <li key={c.id} data-testid="ss-item" data-status={c.status}>
                <strong><Truncate text={c.label} /></strong> <StatusBadge status={tone} label={text} />
                <p className="muted small">{t('syncStatus.captured', { createdAt: formatDateTime(c.createdAt) })}{waitingPhotos.length ? ` · ${t('syncStatus.photosWaiting', { count: waitingPhotos.length })}` : ''}{c.attempts ? ` · ${t('syncStatus.tried', { count: c.attempts })}` : ''}</p>
                {c.error && <p className="field-error" role="alert">{c.error}</p>}
                {refusedPhotos.map((f) => <p key={f.index} className="field-error" role="alert" data-testid="ss-photo-refused">{t('syncStatus.photoWasNotAccepted', { name: f.name ?? '' })}{' '}{f.error}</p>)}
                <div className="actions">
                  {['ERROR', 'DEFERRED', 'PENDING'].includes(c.status) && <button type="button" className="btn btn-small" disabled={!off.online} onClick={() => retry(c.id)}><Truncate text={t('syncStatus.tryAgain')} /></button>}
                  {c.status === 'CONFLICT' && <Link to="/field/sync/conflicts"><Truncate text={t('syncStatus.decide')} /></Link>}
                  {c.status === 'APPLIED' && refusedPhotos.length > 0 && waitingPhotos.length === 0 && <button type="button" className="btn btn-small" onClick={() => discard(c.id)} data-testid="ss-dismiss"><Truncate text={t('syncStatus.dismiss')} /></button>}
                  {['ERROR', 'PENDING', 'DEFERRED'].includes(c.status) && <button type="button" className="btn btn-small" onClick={() => { if (window.confirm(t('syncStatus.confirmDelete'))) discard(c.id); }}><Truncate text={t('syncStatus.delete')} /></button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {sup && conf.data?.rows?.length > 0 && (
        <>
          <h2><Truncate text={t('syncStatus.oldOfflineWorkTo')} lines={2} /></h2>
          {decideError && <p role="alert" className="error" data-testid="ss-decide-error">{decideError.form}{decideError.correlationId ? ` (reference ${decideError.correlationId})` : ''}</p>}
          <ul className="op-comments" aria-label={t('syncStatus.waitingForConfirmation')}>
            {conf.data.rows.map((r) => (
              <li key={r.id} data-testid="ss-confirm"><strong>{r.label ?? r.type}</strong> <span className="muted small">{t('syncStatus.byCaptured', { user: r.user ?? '', clientCreatedAt: formatDateTime(r.clientCreatedAt) })}</span>
                <div className="actions">
                  <button type="button" className="btn btn-primary btn-small" disabled={act.decide.isPending} onClick={() => act.decide.mutate({ id: r.id, decision: 'CONFIRM' })}><Truncate text={t('syncStatus.confirm')} /></button>
                  <button type="button" className="btn btn-small" disabled={act.decide.isPending} onClick={() => act.decide.mutate({ id: r.id, decision: 'DECLINE', reason: 'Declined after review' })}><Truncate text={t('syncStatus.decline')} /></button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="muted small">{t('syncStatus.thisDevice')}{' '}<code>{deviceKey().slice(0, 12)}</code>{off.device ? ` · ${t('syncStatus.registered', { at: formatDateTime(off.device.registeredAt) })}` : ''}{t('syncStatus.offlineCopyValidUntil')}{' '}{off.expiresAt ? formatDateTime(off.expiresAt) : t('syncStatus.theNextContact')}.</p>
    </section>
  );
}
