import CollectionTable from '../core/components/CollectionTable.jsx';
import '../core/pages/setup.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { acceptKeys, ensureDevice, localDevice, numberFor, secApi } from '../../platform/secure/engine.js';
import { Field, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './SafetyNumberPage.css';

const dataRowsFields = [
  { key: 'name', label: 'safetyNumber.device' },
  { key: 'fingerprint', label: 'safetyNumber.fingerprint' },
  { key: 'registeredAt', label: 'safetyNumber.setUp', type: 'date' },
  { key: 'lastSeenAt', label: 'safetyNumber.lastUsed', type: 'date' },
  { key: 'revokedAt', label: 'safetyNumber.status', type: 'boolean', value: row => !row.revokedAt },
];


// Safety Number Verification (part 05.03, section 7.2, FR-04): the 60 digits two people compare to be sure nobody sits between them, whether this device trusts the keys it has seen, a warning when they changed,
// and the person's own devices (a lost one is revoked here, BR-02). The number changes when either person adds or revokes a device.
const param = (k) => new URLSearchParams(window.location.search).get(k);
const STATE = { same: ['COMPLETED', 'Keys unchanged'], new: ['IN_REVIEW', 'First time seen'], changed: ['REJECTED', 'Keys changed'] };

function Peer({ session, user, onDone }) {
  const t = useT('msg');
  const q = useQuery({ queryKey: ['sec', 'number', user], queryFn: () => numberFor(session, user), retry: false });
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState('');
  if (q.isPending) return <Skeleton label={`Working out the safety number with ${user}`} rows={2} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const n = q.data;
  const entered = typed.replace(/\D/g, '');
  // the trust is kept on this device, so it is confirmed as soon as it is stored; the number is read again in the background (with no connection, when it returns). A failed save says so.
  const mark = async (verified) => {
    setBusy(true); setError(null); setDone('');
    try { await acceptKeys(session, user, n.theirs, verified); setDone(verified ? t('safetyNumber.verifiedNotice') : t('safetyNumber.acceptedNotice')); q.refetch(); onDone?.(); } catch (e) { setError(errorInfo(e).form || t('safetyNumber.notSaved')); } finally { setBusy(false); }
  };
  return (
    <section className="card" aria-labelledby={`sn-${user}`} data-testid="safety-peer">
      <h2 id={`sn-${user}`}>{t('safetyNumber.with')}{' '}{n.name ?? user}</h2>
      <p><StatusBadge status={STATE[n.state][0]} label={STATE[n.state][1]} /> {n.stored?.verified && n.state !== 'changed' ? <span className="muted">{' '}{t('safetyNumber.youVerifiedThisNumber')}</span> : <span className="muted">{' '}{t('safetyNumber.notVerifiedYet')}</span>}</p>
      {n.state === 'changed' && <p className="notice is-warning" role="alert" data-testid="safety-changed">{t('safetyNumber.theirDevicesChangedSince', { addedCount: n.added.length ?? '', removedCount: n.removed.length ?? '' })}</p>}
      <p className="muted small">{t('safetyNumber.bothOfYouSee')}</p>
      <ol className="safety-grid" aria-label={`Safety number with ${n.name ?? user}`} data-testid="safety-digits">{n.groups.map((g, i) => <li key={i}>{g}</li>)}</ol>
      <Field label={t('safetyNumber.typeTheNumberThey')} name="typed" error={null}><input inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} data-testid="safety-typed" /></Field>
      {entered.length > 0 && <p role="status" data-testid="safety-match">{entered === n.digits ? t('safetyNumber.itMatches') : entered.length < 60 ? t('safetyNumber.keepTyping') : t('safetyNumber.itDoesNotMatch')}</p>}
      <p className="muted small">{t('safetyNumber.theirDevices')}{' '}{n.devices.map((d) => `#${d.deviceNo} ${d.fingerprint.slice(0, 8)}…`).join(', ') || t('safetyNumber.none')}</p>
      {error && <p className="field-error" role="alert" data-testid="safety-error">{error}</p>}
      {done && <p className="notice" role="status" data-testid="safety-done">{done}</p>}
      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={() => mark(true)} disabled={busy || (n.state === 'same' && n.stored?.verified)} aria-busy={busy} data-testid="safety-verify"><Truncate text={t('safetyNumber.markAsVerified')} /></button>
        {n.state === 'changed' && <button type="button" className="btn" onClick={() => mark(false)} disabled={busy} data-testid="safety-accept"><Truncate text={t('safetyNumber.acceptTheNewKeys')} /></button>}
      </div>
    </section>
  );
}

function MyDevices({ session }) {
  const t = useT('msg');
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['sec', 'mine'], queryFn: async () => ({ rows: await secApi.mine(), local: await localDevice(session) }), retry: false });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['sec'] });
  const setup = async () => { setBusy(true); setError(null); try { await ensureDevice(session); refresh(); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); } };
  const revoke = async (d) => { const why = window.prompt(`Why is "${d.name}" being revoked? (for example: phone lost)`) ?? ''; if (why.trim().length < 5) return; try { await secApi.revoke(d.id, why.trim()); refresh(); } catch (e) { setError(errorInfo(e)); } };
  if (q.isPending) return <Skeleton label={t('safetyNumber.loadingYourDevices')} rows={2} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const localId = q.data.local?.deviceId;
  return (
    <section aria-labelledby="my-devices" data-testid="my-devices">
      <h2 id="my-devices">{t('safetyNumber.yourDevices')}</h2>
      <p className="muted small">{t('safetyNumber.eachDeviceHasIts')}</p>
      {!q.data.local && <p><button type="button" className="btn btn-primary" onClick={setup} disabled={busy} data-testid="device-setup"><Truncate text={t('safetyNumber.setUpSecureMessaging')} /></button></p>}
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
      {q.data.rows.length === 0 ? <p className="muted">{t('safetyNumber.noDeviceIsSet')}</p> : (
        <CollectionTable t={t} title={t('safetyNumber.yourDevices')} rows={q.data.rows}
          fields={dataRowsFields} actions={t('safetyNumber.actions')} className="grid">
          {(d) => <tr key={d.id} data-testid="device-row"><th scope="row" data-label={t('safetyNumber.device')}>{d.name}{d.id === localId ? " " + t('safetyNumber.thisBrowser') : ''}</th><td data-label={t('safetyNumber.fingerprint')}><code>{d.fingerprint.slice(0, 12)}…</code></td><td data-label={t('safetyNumber.setUp')}>{formatDateTime(d.registeredAt)}</td><td data-label={t('safetyNumber.lastUsed')}>{d.lastSeenAt ? formatDateTime(d.lastSeenAt) : '—'}</td><td data-label={t('safetyNumber.status')}>{d.revokedAt ? t('safetyNumber.revokedAt', { date: formatDateTime(d.revokedAt) }) : t('safetyNumber.active')}</td><td>{!d.revokedAt && <button type="button" className="btn btn-small" onClick={() => revoke(d)} data-testid="device-revoke"><Truncate text={t('safetyNumber.revoke')} /></button>}</td></tr>}
        </CollectionTable>
      )}
    </section>
  );
}

export default function SafetyNumberPage({ session }) {
  const t = useT('msg');
  usePageTitle(t('safetyNumber.safetyNumberVerification'));
  const conv = Number(param('c')) || null;
  const one = param('u');
  const d = useQuery({ queryKey: ['sec', 'details', conv], queryFn: () => secApi.details(conv), enabled: Boolean(conv), retry: false });
  const [users, setUsers] = useState([]);
  // never the person themselves: comparing a number with yourself proves nothing
  const notMe = (u) => u.toLowerCase() !== session.user.toLowerCase();
  useEffect(() => {
    const other = (u) => u.toLowerCase() !== session.user.toLowerCase();
    if (one) setUsers([one].filter(other)); else if (d.data) setUsers(d.data.members.map((m) => m.user).filter(other));
  }, [one, d.data, session.user]);
  const outside = d.error?.status === 403 || d.error?.status === 404;
  return (
    <section data-setup-page="" aria-labelledby="sv-title" data-testid="safety-page">
      <PageHeader id="sv-title" title={t('safetyNumber.safetyNumberVerification')} />
      {!conv && !one && <p className="muted">{t('safetyNumber.openASecureConversation')}{' '}<strong>{t('safetyNumber.safetyNumber')}</strong>{' '}{t('safetyNumber.toCompareTheNumber')}</p>}
      {outside && <EmptyState title={t('safetyNumber.notInConversation')} message={t('safetyNumber.notInConversationMessage')} />}
      {d.isError && !outside && <ErrorState error={d.error} onRetry={d.refetch} />}
      {one && !notMe(one) && <p className="muted" data-testid="safety-self">{t('safetyNumber.yourself')}</p>}
      {d.isPending && conv && <Skeleton label={t('safetyNumber.loadingTheConversation')} rows={2} />}
      {users.map((u) => <Peer key={u} session={session} user={u} />)}
      <MyDevices session={session} />
    </section>
  );
}
