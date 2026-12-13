import { useRef, useState } from 'react';
import { clearSession } from '../../../platform/api/index.js';
import { formatDateTime } from '../../../platform/format.js';
import { Field, FormDialog, Link, QueryState, errorInfo, useOneAtATime, usePageTitle } from '../../core/pages/ui.jsx';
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
    <section className="account-sessions" aria-labelledby="page-title">
      <nav aria-label={t('sessions.breadcrumb')} className="breadcrumb">{t('sessions.accountMySessionsDevices')}</nav>
      <PageHeader id="page-title" title={t('sessions.mySessionsDevices')} actions={<><button type="button" className="btn" disabled={!rows.some(s => !s.current) || busy} onClick={() => act(() => others.mutateAsync(), (o) => `${o.ended} other session(s) signed out.`)}>{t('sessions.signOutAllOther')}</button></>} subtitle={<>{t('sessions.everyPlaceYouAre')}{' '}<Link to="/account/security">{t('sessions.securityMfa')}</Link></>} />
      <p role="status" className="notice" data-testid="sessions-notice">{busy ? t('sessions.updating') : notice}</p>
      {actionError && <p className="field-error" role="alert">{actionError.form} {actionError.correlationId && <code>{actionError.correlationId}</code>}</p>}

      <h2>{t('sessions.activeSessions')}</h2>
      <QueryState query={sessions} what="your sessions" permission="a signed-in account" />
      {sessions.isSuccess && !rows.length && <p className="muted">{t('sessions.noSessions')}</p>}
      {rows.length > 0 && (
        <div className="table-wrap">
          <table>
            <caption className="sr-only">{t('sessions.yourActiveSessions')}</caption>
            <thead><tr><th>{t('sessions.device')}</th><th>{t('sessions.address')}</th><th>{t('sessions.signedIn')}</th><th>{t('sessions.lastActive')}</th><th>{t('sessions.ends')}</th><th /></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} data-testid={`session-${s.current ? 'current' : 'other'}`}>
                  <td data-label="Device">{s.device ?? t('sessions.unknown')}{s.current && <> <span className="chip chip-pass">{t('sessions.thisSession')}</span></>}<div className="muted small">{s.method === 'pin' ? t('sessions.pinUnlock') : s.mfa ? t('sessions.passwordAndSecondStep') : t('sessions.password')}</div></td>
                  <td data-label="Address">{s.ip ?? '-'}</td>
                  <td data-label="Signed in">{formatDateTime(s.createdAt)}</td>
                  <td data-label="Last active">{formatDateTime(s.lastSeenAt)}</td>
                  <td data-label="Ends">{formatDateTime(s.expiresAt)}</td>
                  <td data-label="Sign out">
                    <button
                      type="button"
                      className="btn btn-small"
                      disabled={busy}
                      aria-label={s.current ? t('sessions.signOutOfThis') : `Sign out ${s.device ?? 'this'} session`}
                      onClick={() => act(async () => { await revoke.mutateAsync(s.id); if (s.current) clearSession('you'); }, 'Session signed out.')}
                    >{t('sessions.signOut')}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>{t('sessions.devices')}</h2>
      <QueryState query={profile} what="your account PIN policy" permission="a signed-in account" />
      {profile.isSuccess && profile.data.mfaRequired && <p className="muted">{t('sessions.pinNeedsPassword')}</p>}
      <QueryState query={devices} what="your devices" permission="a signed-in account" />
      {devices.isSuccess && devices.data.length === 0 && <p className="muted">{t('sessions.noDeviceIsRegistered')}</p>}
      {devices.isSuccess && devices.data.length > 0 && (
        <div className="table-wrap">
          <table>
            <caption className="sr-only">{t('sessions.yourRegisteredDevices')}</caption>
            <thead><tr><th>{t('sessions.device')}</th><th>{t('sessions.firstSeen')}</th><th>{t('sessions.lastSeen')}</th><th>{t('sessions.rememberedUntil')}</th><th>{t('sessions.pin')}</th><th /></tr></thead>
            <tbody>
              {devices.data.map((d) => (
                <tr key={d.id} data-testid={`device-${d.id}`}>
                  <td data-label="Device">{d.name}</td>
                  <td data-label="First seen">{formatDateTime(d.registeredAt)}</td>
                  <td data-label="Last seen">{d.lastSeenAt ? formatDateTime(d.lastSeenAt) : '-'}</td>
                  <td data-label="Remembered until">{d.trustedUntil ? formatDateTime(d.trustedUntil) : t('sessions.notRemembered')}</td>
                  <td data-label="PIN">{d.hasPin ? t('sessions.set') : t('sessions.none')}</td>
                  <td data-label="Actions">
                    <div className="actions">
                      <button type="button" className="btn btn-small" disabled={busy || !d.trustedUntil || !canSetPin} title={profile.data?.mfaRequired ? t('sessions.pinNeedsPassword') : !d.trustedUntil ? t('sessions.tickRememberThisDevice') : undefined} onClick={() => { setPinFor(d); setError(null); setActionError(null); setNotice(''); pinDialog.current?.showModal(); }}>{d.hasPin ? t('sessions.changePin') : t('sessions.setPin')}</button>
                      <button type="button" className="btn btn-small" disabled={busy} aria-label={`Forget ${d.name}`} onClick={() => act(() => forget.mutateAsync(d.id), 'Device forgotten; its sessions were signed out.')}>{t('sessions.forget')}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>{t('sessions.recentSignInActivity')}</h2>
      <QueryState query={events} what="your sign-in history" permission="a signed-in account" />
      {events.isSuccess && events.data.length === 0 && <p className="muted">{t('sessions.noSignIns')}</p>}
      {events.isSuccess && events.data.length > 0 && (
        <div className="table-wrap">
          <table>
            <caption className="sr-only">{t('sessions.yourRecentSignIn')}</caption>
            <thead><tr><th>{t('sessions.whenIst')}</th><th>{t('sessions.what')}</th><th>{t('sessions.device')}</th><th>{t('sessions.address')}</th><th>{t('sessions.note')}</th></tr></thead>
            <tbody>
              {events.data.map((e, i) => (
                <tr key={i} className={e.result === 'suspicious' ? 'row-bad' : ''}>
                  <td data-label="When">{formatDateTime(e.at)}</td><td data-label="What">{RESULT[e.result] ?? e.result}</td><td data-label="Device">{e.device ?? '-'}</td><td data-label="Address">{e.ip ?? '-'}{e.country ? ` (${e.country})` : ''}</td><td data-label="Note">{e.reason ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <FormDialog
        dialogRef={pinDialog}
        title={`PIN for ${pinFor?.name ?? 'this device'}`}
        error={error}
        busy={setPin.isPending}
        submitLabel="Save PIN"
        reason={false}
        onSubmit={once(async (f) => {
          setError(null);
          try {
            await setPin.mutateAsync({ id: pinFor.id, pin: String(f.get('pin')) });
            pinDialog.current?.close();
            setNotice('PIN saved. On this device you can now unlock with it instead of your password.');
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
