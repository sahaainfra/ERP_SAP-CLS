import QueryState from '../components/QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import { iamLabel } from '../labels.js';
import PlainTable from '../../../platform/list/TableTools.jsx';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import SettingsLink from '../components/SettingsLink.jsx';
import '../iam.css';
import { useRef, useState } from 'react';
import { clearSession } from '../../../platform/api/index.js';
import { formatDateTime } from '../../../platform/format.js';
import { Field, FormDialog, Link, errorInfo, useOneAtATime, usePageTitle } from '../../core/pages/ui.jsx';
import { useForgetDevice, useMe, useMyDevices, useMyEvents, useMySessions, useRevokeMine, useSetPin, useSignOutOthers } from '../api/index.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

import './SessionsPage.css';

const RESULT = { success: 'Signed in', failure: 'Wrong details', locked: 'Locked', suspicious: 'Unusual sign-in', mfa_failed: 'Wrong second-step code', refresh_reuse: 'Session ended (token reuse)', password_changed: 'Password changed', password_reset: 'Password reset' };

export default function SessionsPage() {
  const t = useT('iam');
  usePageTitle(t('sessions.mySessionsDevices'));
  const profile = useMe();
  const once = useOneAtATime();
  const sessions = useMySessions();
  const devices = useMyDevices();
  const events = useMyEvents();
  const revoke = useRevokeMine();
  const others = useSignOutOthers();
  const forget = useForgetDevice();
  const setPin = useSetPin();
  const pinDialog = useRef(null);
  const [pinFor, setPinFor] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState(null);
  const busy = revoke.isPending || others.isPending || forget.isPending || setPin.isPending;
  const act = once(async (fn, ok) => {
    setActionError(null);
    setNotice('');
    try {
      const out = await fn();
      setNotice(typeof ok === 'function' ? ok(out) : ok);
    } catch (err) {
      setActionError(errorInfo(err));
    }
  });

  const rows = sessions.isSuccess ? sessions.data : [];
  const canSetPin = profile.isSuccess && !profile.data.mfaRequired;
  return (
    <section className="iam-page iam-security account-sessions" aria-labelledby="page-title">
      <nav aria-label={t('sessions.breadcrumb')} className="breadcrumb">{t('sessions.accountMySessionsDevices')}</nav>
      <SettingsLink />
      <PageHeader id="page-title" title={t('sessions.mySessionsDevices')} actions={<><button type="button" className="btn btn-primary" disabled={!rows.some(s => !s.current) || busy} onClick={() => act(() => others.mutateAsync(), (o) => t('feedback.otherSessions', { ended: o.ended }))}><Truncate text={t('sessions.signOutAllOther')} /></button></>} subtitle={<>{t('sessions.everyPlaceYouAre')}{' '}<Link to="/account/security">{t('sessions.securityMfa')}</Link></>} />
      <p role="status" className="notice" data-testid="sessions-notice">{busy ? t('sessions.updating') : notice}</p>
      {actionError && <p className="field-error" role="alert">{actionError.form} {actionError.correlationId && <code>{actionError.correlationId}</code>}</p>}

      <h2><Truncate lines={2} text={t('sessions.activeSessions')} /></h2>
      <QueryState query={sessions} what={t('query.yourSessions')} permission={t('query.aSignedInAccount')} />
      {sessions.isSuccess && !rows.length && <EmptyState compact title={t('sessions.noSessions')} />}
      {rows.length > 0 && (
        <PlainTable title={t('sessions.yourActiveSessions')} rows={rows} actions={t('orgList.actions')} columns={[
          { key: 'device', label: t('sessions.device') },
          { key: 'ip', label: t('sessions.address') },
          { key: 'createdAt', label: t('sessions.signedIn'), type: 'date' },
          { key: 'lastSeenAt', label: t('sessions.lastActive'), type: 'date' },
          { key: 'expiresAt', label: t('sessions.ends'), type: 'date' },
        ]}>
          {(s) => (
            <tr key={s.id} data-testid={`session-${s.current ? 'current' : 'other'}`}>
              <td data-label={t('loginHistory.device')}>{s.device ?? t('sessions.unknown')}{s.current && <> <span className="chip chip-pass"><Truncate text={t('sessions.thisSession')} /></span></>}<div className="muted small">{s.method === 'pin' ? t('sessions.pinUnlock') : s.mfa ? t('sessions.passwordAndSecondStep') : t('sessions.password')}</div></td>
              <td data-label={t('loginHistory.address')}>{s.ip ?? '-'}</td>
              <td data-label={t('loginHistory.signedIn')}>{formatDateTime(s.createdAt)}</td>
              <td data-label={t('loginHistory.lastActive')}>{formatDateTime(s.lastSeenAt)}</td>
              <td data-label={t('sessions.ends')}>{formatDateTime(s.expiresAt)}</td>
              <td data-label={t('sessions.signOut')}>
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={busy}
                  aria-label={s.current ? t('sessions.signOutOfThis') : `Sign out ${s.device ?? 'this'} session`}
                  onClick={() => act(async () => { await revoke.mutateAsync(s.id); if (s.current) clearSession('you'); }, t('feedback.session'))}
                ><Truncate text={t('sessions.signOut')} /></button>
              </td>
            </tr>
          )}
        </PlainTable>
      )}

      <h2><Truncate lines={2} text={t('sessions.devices')} /></h2>
      <QueryState query={profile} what={t('query.yourAccountPinPolicy')} permission={t('query.aSignedInAccount')} />
      {profile.isSuccess && profile.data.mfaRequired && <p className="muted">{t('sessions.pinNeedsPassword')}</p>}
      <QueryState query={devices} what={t('query.yourDevices')} permission={t('query.aSignedInAccount')} />
      {devices.isSuccess && devices.data.length === 0 && <EmptyState compact title={t('sessions.noDeviceIsRegistered')} />}
      {devices.isSuccess && devices.data.length > 0 && (
        <PlainTable title={t('sessions.yourRegisteredDevices')} rows={devices.data} actions={t('orgList.actions')} columns={[
          { key: 'name', label: t('sessions.device') },
          { key: 'registeredAt', label: t('sessions.firstSeen'), type: 'date' },
          { key: 'lastSeenAt', label: t('sessions.lastSeen'), type: 'date' },
          { key: 'trustedUntil', label: t('sessions.rememberedUntil'), type: 'date' },
          { key: 'hasPin', label: t('sessions.pin'), type: 'boolean' },
        ]}>
          {(d) => (
            <tr key={d.id} data-testid={`device-${d.id}`}>
              <td data-label={t('loginHistory.device')}>{d.name}</td>
              <td data-label={t('sessions.firstSeen')}>{formatDateTime(d.registeredAt)}</td>
              <td data-label={t('sessions.lastSeen')}>{d.lastSeenAt ? formatDateTime(d.lastSeenAt) : '-'}</td>
              <td data-label={t('sessions.rememberedUntil')}>{d.trustedUntil ? formatDateTime(d.trustedUntil) : t('sessions.notRemembered')}</td>
              <td data-label={t('sessions.pin')}>{d.hasPin ? t('sessions.set') : t('sessions.none')}</td>
              <td data-label={t('elevation.actions')}>
                <div className="actions">
                  <button type="button" className="btn btn-small" disabled={busy || !d.trustedUntil || !canSetPin} title={profile.data?.mfaRequired ? t('sessions.pinNeedsPassword') : !d.trustedUntil ? t('sessions.tickRememberThisDevice') : undefined} onClick={() => { setPinFor(d); setError(null); setActionError(null); setNotice(''); pinDialog.current?.showModal(); }}><Truncate text={d.hasPin ? t('sessions.changePin') : t('sessions.setPin')} /></button>
                  <button type="button" className="btn btn-small" disabled={busy} aria-label={t('sessions.forgetDeviceName', { name: d.name })} onClick={() => act(() => forget.mutateAsync(d.id), t('feedback.forgot'))}><Truncate text={t('sessions.forget')} /></button>
                </div>
              </td>
            </tr>
          )}
        </PlainTable>
      )}

      <h2><Truncate lines={2} text={t('sessions.recentSignInActivity')} /></h2>
      <QueryState query={events} what={t('query.yourSignInHistory')} permission={t('query.aSignedInAccount')} />
      {events.isSuccess && events.data.length === 0 && <EmptyState compact title={t('sessions.noSignIns')} />}
      {events.isSuccess && events.data.length > 0 && (
        <div className="table-wrap">
          <table>
            <caption className="sr-only">{t('sessions.yourRecentSignIn')}</caption>
            <thead><tr><th>{t('sessions.whenIst')}</th><th>{t('sessions.what')}</th><th>{t('sessions.device')}</th><th>{t('sessions.address')}</th><th>{t('sessions.note')}</th></tr></thead>
            <tbody>
              {events.data.map((e, i) => (
                <tr key={i} className={e.result === 'suspicious' ? 'row-bad' : ''}>
                  <td data-label={t('elevation.when')}>{formatDateTime(e.at)}</td><td data-label={t('sessions.what')}>{iamLabel(t, RESULT[e.result]) ?? e.result}</td><td data-label={t('loginHistory.device')}>{e.device ?? '-'}</td><td data-label={t('loginHistory.address')}>{e.ip ?? '-'}{e.country ? ` (${e.country})` : ''}</td><td data-label={t('loginHistory.note')}>{e.reason ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <FormDialog
        dialogRef={pinDialog}
        title={t('feedback.pin', { value: pinFor?.name ?? 'this device' })}
        error={error}
        busy={setPin.isPending}
        submitLabel={t('labels.savePIN')}
        reason={false}
        onSubmit={once(async (f) => {
          setError(null);
          try {
            await setPin.mutateAsync({ id: pinFor.id, pin: String(f.get('pin')) });
            pinDialog.current?.close();
            setNotice(t('feedback.pinSaved'));
          } catch (err) {
            setError(errorInfo(err));
          }
        })}
      >
        <p className="muted">{t('sessions.forQuickAttendanceAnd')}</p>
        <Field label={t('sessions.pin4To8')} name="pin" error={error}>
          <input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4,8}" required autoComplete="off"
            onInvalid={event => {
              event.preventDefault();
              setError({ form: t('sessions.invalidPin'), fields: { pin: t('sessions.pin4To8') } });
              event.currentTarget.focus();
            }}
            onChange={() => setError(null)}
          />
        </Field>
      </FormDialog>
    </section>
  );
}
