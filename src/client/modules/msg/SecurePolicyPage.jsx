import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { authHeaders } from '../../platform/api/index.js';
import { secApi } from '../../platform/secure/engine.js';
import { Field, can, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Secure Messaging Policy (Administration, part 05.03, FR-07): which roles may start secure conversations, the limits, the disappearing times, how long delivery facts are kept, and the compliance stance: the content of a
// secure conversation is not available to administrators or to AI, only metadata is kept. A change is a new version approved by a second person and in force from its date. The IT administrator can also revoke a lost device.
const STATUS = { ACTIVE: ['COMPLETED', 'In force'], PENDING: ['IN_REVIEW', 'Waiting for approval'], SCHEDULED: ['IN_REVIEW', 'Approved, starts later'], RETIRED: ['DRAFT', 'Replaced'], REJECTED: ['REJECTED', 'Rejected'] };
const TIMES = [[0, 'Off'], [3600, '1 hour'], [86_400, '1 day'], [604_800, '7 days'], [2_592_000, '30 days']];
const NUM = [['maxGroupMembers', 'Most people in a secure conversation', 2, 20], ['maxDevicesPerUser', 'Devices a person may have', 1, 10], ['maxAttachmentMb', 'Largest encrypted file (MB)', 1, 50], ['metadataRetentionDays', 'Keep delivery facts for (days)', 7, 3650], ['undeliveredRetentionDays', 'Drop messages nobody fetched after (days)', 1, 90]];

function Devices() {
  const t = useT('msg');
  const qc = useQueryClient();
  const [user, setUser] = useState('');
  const q = useQuery({ queryKey: ['sec', 'all', user], queryFn: () => secApi.all(user), retry: false });
  const [error, setError] = useState(null);
  const revoke = async (d) => { const why = window.prompt(`Why is the device "${d.name}" of ${d.user} being revoked?`) ?? ''; if (why.trim().length < 5) return; try { await secApi.revoke(d.id, why.trim()); qc.invalidateQueries({ queryKey: ['sec'] }); } catch (e) { setError(errorInfo(e)); } };
  return (
    <section aria-labelledby="dev-title" data-testid="admin-devices"><h2 id="dev-title">{t('securePolicy.devices')}</h2>
      <p className="muted small">{t('securePolicy.aLostDeviceIs')}</p>
      <Field label={t('securePolicy.showTheDevicesOf')} name="user" error={null}><input type="search" value={user} onChange={(e) => setUser(e.target.value)} data-testid="dev-user" /></Field>
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
      {q.isPending && <Skeleton label={t('securePolicy.loadingDevices')} rows={2} />}
      {q.data && (q.data.length === 0 ? <p className="muted">{t('securePolicy.noDeviceMatches')}</p> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('securePolicy.devices')}><table className="grid"><thead><tr><th>{t('securePolicy.person')}</th><th>{t('securePolicy.device')}</th><th>{t('securePolicy.fingerprint')}</th><th>{t('securePolicy.lastUsed')}</th><th>{t('securePolicy.status')}</th><th><span className="sr-only">{t('securePolicy.actions')}</span></th></tr></thead>
          <tbody>{q.data.map((d) => <tr key={d.id} data-testid="dev-row"><th scope="row" data-label="Person">{d.user}</th><td data-label="Device">{d.name}</td><td data-label="Fingerprint"><code>{d.fingerprint.slice(0, 12)}…</code></td><td data-label="Last used">{d.lastSeenAt ? formatDateTime(d.lastSeenAt) : '—'}</td><td data-label="Status">{d.revokedAt ? `Revoked ${formatDate(d.revokedAt)}` : t('securePolicy.active')}</td><td>{!d.revokedAt && <button type="button" className="btn btn-small" onClick={() => revoke(d)} data-testid="dev-revoke">{t('securePolicy.revoke')}</button>}</td></tr>)}</tbody></table></div>
      ))}
    </section>
  );
}

export default function SecurePolicyPage({ session }) {
  const t = useT('msg');
  usePageTitle(t('securePolicy.secureMessagingPolicy'));
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['sec', 'policy'], queryFn: secApi.policy, retry: false });
  const [f, setF] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  useEffect(() => { if (q.data && !f) setF({ ...q.data.policy, rolesText: q.data.policy.creatorRoles.join(', '), effectiveFrom: new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10), reason: '' }); }, [q.data, f]);
  if (q.error?.status === 403) return <NoPermission what="the secure messaging policy" permission="sec.policy.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending || !f) return <Skeleton label={t('securePolicy.loadingThePolicy')} rows={4} />;
  const d = q.data;
  const set = (p) => setF((cur) => ({ ...cur, ...p }));
  const toggleTime = (s) => { const has = f.allowedDisappearSeconds.includes(s); const next = has ? f.allowedDisappearSeconds.filter((x) => x !== s) : [...f.allowedDisappearSeconds, s].sort((a, b) => a - b); set({ allowedDisappearSeconds: next, defaultDisappearSeconds: next.includes(f.defaultDisappearSeconds) ? f.defaultDisappearSeconds : (next[0] ?? 0) }); };
  const submit = async (e) => {
    e.preventDefault(); setError(null); setNotice('');
    const body = { ...Object.fromEntries(NUM.map(([k]) => [k, Number(f[k])])), enabled: Boolean(f.enabled), creatorRoles: f.rolesText.split(/[\s,;]+/).map((x) => x.trim().toUpperCase()).filter(Boolean), allowAttachments: Boolean(f.allowAttachments), defaultDisappearSeconds: Number(f.defaultDisappearSeconds), allowedDisappearSeconds: f.allowedDisappearSeconds.map(Number), screenshotWarning: Boolean(f.screenshotWarning), effectiveFrom: f.effectiveFrom, reason: f.reason };
    try { const r = await secApi.propose(body); setNotice(`Version ${r.version} was sent for approval. It changes nothing until a second person approves it.`); qc.invalidateQueries({ queryKey: ['sec', 'policy'] }); setF(null); } catch (er) { setError(errorInfo(er)); }
  };
  const exportJson = async () => { const res = await fetch('/api/v1/sec/policy/export', { headers: authHeaders() }); const url = URL.createObjectURL(await res.blob()); Object.assign(document.createElement('a'), { href: url, download: 'secure-messaging-policy.json' }).click(); URL.revokeObjectURL(url); };
  const editable = d.canEdit && !d.pending;
  return (
    <section aria-labelledby="sp-title" data-testid="secure-policy">
      <PageHeader id="sp-title" title={t('securePolicy.secureMessagingPolicy')} subtitle={<>{t('securePolicy.version')}{' '}{d.policy.version || t('securePolicy.default')}{' '}{t('securePolicy.isInForce')}{d.policy.effectiveFrom ? ` since ${formatDate(d.policy.effectiveFrom)}` : ''}{t('securePolicy.secureMessagingIs')}{' '}<strong>{d.policy.enabled && d.licenceApproved ? t('securePolicy.on') : t('securePolicy.off')}</strong>.</>} />
      {!d.licenceApproved && <p className="notice is-warning" role="status" data-testid="sp-licence">{t('securePolicy.itCannotBeSwitched')}</p>}
      <p className="notice small" data-testid="sp-stance">{t('securePolicy.complianceStanceTheContent')}</p>
      {d.pending && <p role="status" className="notice" data-testid="sp-pending">{t('securePolicy.versionWaitsForApproval', { version: d.pending.version ?? '', by: d.pending.by ?? '' })}</p>}
      {notice && <p role="status" className="notice" data-testid="sp-notice">{notice}</p>}
      <form className="card form-grid" onSubmit={submit} noValidate aria-label={t('securePolicy.secureMessagingPolicy2')} data-testid="sp-form">
        <fieldset disabled={!editable}><legend>{t('securePolicy.whoAndHow')}</legend>
          <label className="field field-inline"><span>{t('securePolicy.secureMessagingIsOn')}</span><input type="checkbox" checked={Boolean(f.enabled)} disabled={!d.licenceApproved} onChange={(e) => set({ enabled: e.target.checked })} data-testid="sp-enabled" /></label>
          <Field label={t('securePolicy.rolesThatMayStart')} name="creatorRoles" error={error}><input value={f.rolesText} onChange={(e) => set({ rolesText: e.target.value })} data-testid="sp-roles" /></Field>
          {NUM.map(([k, label, min, max]) => <Field key={k} label={label} name={k} error={error}><input type="number" min={min} max={max} value={f[k]} onChange={(e) => set({ [k]: e.target.value })} data-testid={`sp-${k}`} /></Field>)}
          <label className="field field-inline"><span>{t('securePolicy.encryptedAttachmentsAreAllowed')}</span><input type="checkbox" checked={Boolean(f.allowAttachments)} onChange={(e) => set({ allowAttachments: e.target.checked })} /></label>
          <label className="field field-inline"><span>{t('securePolicy.showTheScreenshotWarning')}</span><input type="checkbox" checked={Boolean(f.screenshotWarning)} onChange={(e) => set({ screenshotWarning: e.target.checked })} /></label>
        </fieldset>
        <fieldset disabled={!editable}><legend>{t('securePolicy.disappearingMessages')}</legend>
          {TIMES.map(([s, l]) => <label key={s} className="field field-inline"><span>{t('securePolicy.allowed', { l: l ?? '' })}</span><input type="checkbox" checked={f.allowedDisappearSeconds.includes(s)} onChange={() => toggleTime(s)} /></label>)}
          <Field label={t('securePolicy.defaultForANew')} name="defaultDisappearSeconds" error={error}><select value={f.defaultDisappearSeconds} onChange={(e) => set({ defaultDisappearSeconds: Number(e.target.value) })}>{TIMES.filter(([s]) => f.allowedDisappearSeconds.includes(s)).map(([s, l]) => <option key={s} value={s}>{l}</option>)}</select></Field>
        </fieldset>
        <fieldset disabled={!editable}><legend>{t('securePolicy.thisChange')}</legend>
          <Field label={t('securePolicy.inForceFrom')} name="effectiveFrom" error={error}><input type="date" value={f.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} /></Field>
          <Field label={t('securePolicy.reasonRequired')} name="reason" error={error}><textarea rows="2" value={f.reason} maxLength={500} onChange={(e) => set({ reason: e.target.value })} data-testid="sp-reason" /></Field>
        </fieldset>
        {error?.form && <p className="field-error" role="alert" data-testid="sp-error">{error.form}{error.correlationId && <>{' '}{t('securePolicy.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
        <div className="actions">{d.canEdit && <button type="submit" className="btn btn-primary btn-large" disabled={!editable || f.reason.trim().length < 5} data-testid="sp-submit">{t('securePolicy.sendForApproval')}</button>}<button type="button" className="btn" onClick={exportJson} data-testid="sp-export">{t('securePolicy.exportThePolicy')}</button></div>
      </form>
      <h2>{t('securePolicy.history')}</h2>
      {d.history.length === 0 ? <EmptyState compact title={t('securePolicy.noChangeYet')} message="The defaults are in force (secure messaging off). A change you send for approval appears here." /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('securePolicy.historyOfThePolicy')}><table className="grid"><thead><tr><th>{t('securePolicy.version')}</th><th>{t('securePolicy.status')}</th><th>{t('securePolicy.inForceFrom')}</th><th>{t('securePolicy.by')}</th><th>{t('securePolicy.reason')}</th><th>{t('securePolicy.sent')}</th></tr></thead>
          <tbody>{d.history.map((h) => <tr key={h.id} data-testid="sp-history-row"><th scope="row" data-label="Version">{h.version}</th><td data-label="Status"><StatusBadge status={STATUS[h.status][0]} label={STATUS[h.status][1]} /></td><td data-label="In force from">{formatDate(h.effectiveFrom)}</td><td data-label="By">{h.by}</td><td data-label="Reason">{h.reason}</td><td data-label="Sent">{formatDateTime(h.at)}</td></tr>)}</tbody></table></div>
      )}
      {can(session, 'sec.device.manage') && <Devices />}
    </section>
  );
}
