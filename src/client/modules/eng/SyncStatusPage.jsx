import { useState } from 'react';
import Icon from '../../platform/design/Icon.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { deviceKey, discard, refreshMasters, retry, sync, useOffline } from '../../platform/offline/engine.js';
import { useConfirmations, useOffActions } from '../../platform/offline/api.js';
import { Link, can, usePageTitle } from '../core/pages/ui.jsx';
import { CMD_STATUS, ago } from './offline-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Sync Status (Mobile, part 04.15, FR-07): what is waiting on this phone, what became of what was sent, when it last worked, the errors with a way to retry, and a button to send now. A supervisor also sees the old
// commands that wait for confirmation (BR-02).
export default function SyncStatusPage({ session }) {
  const t = useT('eng');
  usePageTitle(t('syncStatus.syncStatus'));
  const off = useOffline();
  const sup = can(session, 'off.sync.confirm');
  const conf = useConfirmations(sup);
  const act = useOffActions();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const counts = off.queue.reduce((a, c) => ({ ...a, [c.status]: (a[c.status] ?? 0) + 1 }), {});
  const force = async () => { setBusy(true); setMsg(''); try { const r = await sync({ force: true }); await refreshMasters(); setMsg(r?.sent ? `${r.sent} change(s) sent.` : 'Everything is up to date.'); } finally { setBusy(false); } };
  return (
    <section aria-labelledby="ss-title" className="sync-status" data-testid="sync-status">
      <PageHeader id="ss-title" title={t('syncStatus.syncStatus')} />
      <ul className="field-status" aria-label={t('syncStatus.connection')}>
        <li data-testid="ss-online" data-online={off.online}><Icon name={off.online ? 'erp.state.sync' : 'erp.action.offline'} size={18} /> {off.online ? t('syncStatus.online') : t('syncStatus.offline')}</li>
        <li data-testid="ss-count" data-count={off.queue.length}><Icon name="erp.action.inbox" size={18} /> {off.queue.length === 0 ? t('syncStatus.nothingIsWaiting') : `${off.queue.length} in the queue`}</li>
        <li data-testid="ss-last">{t('syncStatus.lastSync')}{' '}<strong>{off.lastSync ? `${ago(off.lastSync)} (${formatDateTime(off.lastSync)})` : t('syncStatus.never')}</strong></li>
      </ul>
      {off.driftWarning && <p role="alert" className="notice" data-testid="ss-drift">{off.driftWarning}</p>}
      {off.revoked && <p role="alert" className="error">{t('syncStatus.thisDeviceWasRevoked')}</p>}
      {off.locked && <p role="alert" className="error">{t('syncStatus.theOfflineCopyHas')}</p>}
      {off.lastError && <p role="alert" className="error" data-testid="ss-error">{off.lastError.message}</p>}
      <div className="actions">
        <button type="button" className="btn btn-primary btn-large" onClick={force} disabled={busy || off.syncing || !off.online || !off.ready} data-testid="ss-force">{busy || off.syncing ? t('syncStatus.sending') : t('syncStatus.sendNow')}</button>
        {counts.CONFLICT > 0 && <Link to="/field/sync/conflicts">{t('syncStatus.decideConflictS', { CONFLICT: counts.CONFLICT ?? '' })}</Link>}
      </div>
      {msg && <p role="status" className="notice">{msg}</p>}
      {off.queue.length === 0 ? <EmptyState compact title={t('syncStatus.nothingIsWaiting')} message="Forms you fill in without a connection wait here until they can be sent." action={{ label: 'Open the forms', onClick: () => { window.location.assign('/field/forms'); } }} /> : (
        <ul className="op-comments" aria-label={t('syncStatus.theQueue')}>
          {off.queue.map((c) => {
            const [tone, text] = CMD_STATUS[c.status] ?? CMD_STATUS.PENDING;
            const waitingPhotos = (c.files ?? []).filter((f) => !f.error); const refusedPhotos = (c.files ?? []).filter((f) => f.error);
            return (
              <li key={c.id} data-testid="ss-item" data-status={c.status}>
                <strong>{c.label}</strong> <StatusBadge status={tone} label={text} />
                <p className="muted small">{t('syncStatus.captured', { createdAt: formatDateTime(c.createdAt) })}{waitingPhotos.length ? ` · ${waitingPhotos.length} photo(s) waiting` : ''}{c.attempts ? ` · tried ${c.attempts} time(s)` : ''}</p>
                {c.error && <p className="field-error" role="alert">{c.error}</p>}
                {refusedPhotos.map((f) => <p key={f.index} className="field-error" role="alert" data-testid="ss-photo-refused">{t('syncStatus.photoWasNotAccepted', { name: f.name ?? '' })}{' '}{f.error}</p>)}
                <div className="actions">
                  {['ERROR', 'DEFERRED', 'PENDING'].includes(c.status) && <button type="button" className="btn btn-small" disabled={!off.online} onClick={() => retry(c.id)}>{t('syncStatus.tryAgain')}</button>}
                  {c.status === 'CONFLICT' && <Link to="/field/sync/conflicts">{t('syncStatus.decide')}</Link>}
                  {c.status === 'APPLIED' && refusedPhotos.length > 0 && waitingPhotos.length === 0 && <button type="button" className="btn btn-small" onClick={() => discard(c.id)} data-testid="ss-dismiss">{t('syncStatus.dismiss')}</button>}
                  {['ERROR', 'PENDING', 'DEFERRED'].includes(c.status) && <button type="button" className="btn btn-small" onClick={() => { if (window.confirm('Delete this change from the phone? It will not be sent.')) discard(c.id); }}>{t('syncStatus.delete')}</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {sup && conf.data?.rows?.length > 0 && (
        <>
          <h2>{t('syncStatus.oldOfflineWorkTo')}</h2>
          <ul className="op-comments" aria-label={t('syncStatus.waitingForConfirmation')}>
            {conf.data.rows.map((r) => (
              <li key={r.id} data-testid="ss-confirm"><strong>{r.label ?? r.type}</strong> <span className="muted small">{t('syncStatus.byCaptured', { user: r.user ?? '', clientCreatedAt: formatDateTime(r.clientCreatedAt) })}</span>
                <div className="actions">
                  <button type="button" className="btn btn-primary btn-small" disabled={act.decide.isPending} onClick={() => act.decide.mutate({ id: r.id, decision: 'CONFIRM' })}>{t('syncStatus.confirm')}</button>
                  <button type="button" className="btn btn-small" disabled={act.decide.isPending} onClick={() => act.decide.mutate({ id: r.id, decision: 'DECLINE', reason: 'Declined after review' })}>{t('syncStatus.decline')}</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="muted small">{t('syncStatus.thisDevice')}{' '}<code>{deviceKey().slice(0, 12)}</code>{off.device ? ` · registered ${formatDateTime(off.device.registeredAt)}` : ''}{t('syncStatus.offlineCopyValidUntil')}{' '}{off.expiresAt ? formatDateTime(off.expiresAt) : t('syncStatus.theNextContact')}.</p>
    </section>
  );
}
