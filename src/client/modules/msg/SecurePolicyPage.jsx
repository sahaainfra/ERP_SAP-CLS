import CollectionTable from '../core/components/CollectionTable.jsx';
import '../core/pages/setup.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import SectionNav from '../core/components/SectionNav.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { authHeaders } from '../../platform/api/index.js';
import { secApi } from '../../platform/secure/engine.js';
import { Field, can, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import { ErrorSummary } from '../../platform/forms/index.js';
import './SecurePolicyPage.css';

const dataFields = [
  { key: 'user', label: 'securePolicy.person' },
  { key: 'name', label: 'securePolicy.device' },
  { key: 'fingerprint', label: 'securePolicy.fingerprint' },
  { key: 'lastSeenAt', label: 'securePolicy.lastUsed', type: 'date' },
  { key: 'revokedAt', label: 'securePolicy.status', type: 'boolean', value: row => !row.revokedAt },
];


// Secure Messaging Policy (Administration, part 05.03, FR-07): which roles may start secure conversations, the limits, the disappearing times, how long delivery facts are kept, and the compliance stance: the content of a
// secure conversation is not available to administrators or to AI, only metadata is kept. A change is a new version approved by a second person and in force from its date. The IT administrator can also revoke a lost device.
const STATUS = { ACTIVE: ['COMPLETED', 'In force'], PENDING: ['IN_REVIEW', 'Waiting for approval'], SCHEDULED: ['IN_REVIEW', 'Approved, starts later'], RETIRED: ['DRAFT', 'Replaced'], REJECTED: ['REJECTED', 'Rejected'] };
const TIMES = [[0, 'Off'], [3600, '1 hour'], [86_400, '1 day'], [604_800, '7 days'], [2_592_000, '30 days']];
const NUM = [['maxGroupMembers', 'Most people in a secure conversation', 2, 20], ['maxDevicesPerUser', 'Devices a person may have', 1, 10], ['maxAttachmentMb', 'Largest encrypted file (MB)', 1, 50], ['metadataRetentionDays', 'Keep delivery facts for (days)', 7, 3650], ['undeliveredRetentionDays', 'Drop messages nobody fetched after (days)', 1, 90]];

const LABEL = { ...Object.fromEntries(NUM.map(([k, l]) => [k, l])), creatorRoles: 'Roles that may start a secure conversation', allowedDisappearSeconds: 'Allowed disappearing times', defaultDisappearSeconds: 'Default for a new conversation', effectiveFrom: 'In force from', reason: 'Reason', enabled: 'Secure messaging is on' };
const ROLE = /^[A-Z][A-Z0-9_]{1,19}$/;
const rolesOf = (text) => text.split(/[\s,;]+/).map((x) => x.trim().toUpperCase()).filter(Boolean);
const todayIST = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
/** The server's limits (parsePolicy), checked before anything is sent, so every wrong field is listed at once, in the order of the form, and nothing reaches the server. */
function check(f, today) {
  const fields = {};
  const roles = rolesOf(f.rolesText ?? '');
  const bad = roles.filter((r) => !ROLE.test(r));
  if (bad.length) fields.creatorRoles = `Not a role code: ${bad.join(', ')} (use codes such as PM, separated by commas)`;
  else if (roles.length > 40) fields.creatorRoles = 'At most 40 roles';
  for (const [k, label, min, max] of NUM) {
    const v = String(f[k] ?? '').trim();
    if (!/^\d+$/.test(v) || Number(v) < min || Number(v) > max) fields[k] = `${label}: a whole number from ${min} to ${max}`;
  }
  if (f.allowedDisappearSeconds.length === 0) fields.allowedDisappearSeconds = 'Allow at least one time (Off counts)';
  if (!f.effectiveFrom) fields.effectiveFrom = 'Choose the date the change is in force from';
  else if (f.effectiveFrom < today) fields.effectiveFrom = 'Choose today or a later date';
  if (String(f.reason ?? '').trim().length < 5) fields.reason = 'Give the reason (at least 5 characters)';
  return fields;
}

function Devices() {
  const t = useT('msg');
  const qc = useQueryClient();
  const [typed, setTyped] = useState('');
  const [user, setUser] = useState('');
  // one search when the person stops typing, not one for each letter
  useEffect(() => { const id = setTimeout(() => setUser(typed.trim()), 300); return () => clearTimeout(id); }, [typed]);
  const q = useQuery({ queryKey: ['sec', 'all', user], queryFn: () => secApi.all(user), retry: false, placeholderData: (p) => p });
  const [error, setError] = useState(null);
  const revoke = async (d) => { const why = window.prompt(`Why is the device "${d.name}" of ${d.user} being revoked?`) ?? ''; if (why.trim().length < 5) return; try { await secApi.revoke(d.id, why.trim()); qc.invalidateQueries({ queryKey: ['sec'] }); } catch (e) { setError(errorInfo(e)); } };
  return (
    <section aria-labelledby="dev-title" data-testid="admin-devices"><h2 id="dev-title">{t('securePolicy.devices')}</h2>
      <p className="muted small">{t('securePolicy.aLostDeviceIs')}</p>
      <Field label={t('securePolicy.showTheDevicesOf')} name="user" error={null}><input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} data-testid="dev-user" /></Field>
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
      {q.isPending && <Skeleton label={t('securePolicy.loadingDevices')} rows={2} />}
      {q.isError && <ErrorState error={q.error} onRetry={q.refetch} />}
      {q.data && (q.data.length === 0 ? <p className="muted">{t('securePolicy.noDeviceMatches')}</p> : (
        <CollectionTable t={t} title={t('securePolicy.devices')} rows={q.data}
          fields={dataFields} actions={t('securePolicy.actions')} className="grid">
          {(d) => <tr key={d.id} data-testid="dev-row"><th scope="row" data-label={t('securePolicy.person')}>{d.user}</th><td data-label={t('securePolicy.device')}><Truncate text={d.name} /></td><td data-label={t('securePolicy.fingerprint')}><code>{d.fingerprint.slice(0, 12)}…</code></td><td data-label={t('securePolicy.lastUsed')}>{d.lastSeenAt ? formatDateTime(d.lastSeenAt) : '—'}</td><td data-label={t('securePolicy.status')}>{d.revokedAt ? t('securePolicy.revokedAt', { date: formatDate(d.revokedAt) }) : t('securePolicy.active')}</td><td>{!d.revokedAt && <button type="button" className="btn btn-small" onClick={() => revoke(d)} aria-label={t('securePolicy.revokeDevice', { name: d.name, user: d.user })} data-testid="dev-revoke"><Truncate text={t('securePolicy.revoke')} /></button>}</td></tr>}
        </CollectionTable>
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
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  const noticeRef = useRef(null);
  // one key per change: pressing Send again after a lost answer repeats the same request and the server answers it once; any edit makes a new change with a new key
  const attempt = useRef({ body: '', key: '' });
  useEffect(() => { if (q.data && !f) setF({ ...q.data.policy, rolesText: q.data.policy.creatorRoles.join(', '), effectiveFrom: todayIST(), reason: '' }); }, [q.data, f]);
  // the form is rebuilt from the new version after a send, so the notice takes focus once it is back on screen
  useEffect(() => { if (notice && f) noticeRef.current?.focus(); }, [notice, Boolean(f)]);
  if (q.error?.status === 403) return <NoPermission what={t('ui.theSecureMessagingPolicy')} permission="sec.policy.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending || !f) return <Skeleton label={t('securePolicy.loadingThePolicy')} rows={4} />;
  const d = q.data;
  const set = (p) => setF((cur) => ({ ...cur, ...p }));
  const toggleTime = (s) => { const has = f.allowedDisappearSeconds.includes(s); const next = has ? f.allowedDisappearSeconds.filter((x) => x !== s) : [...f.allowedDisappearSeconds, s].sort((a, b) => a - b); set({ allowedDisappearSeconds: next, defaultDisappearSeconds: next.includes(f.defaultDisappearSeconds) ? f.defaultDisappearSeconds : (next[0] ?? 0) }); };
  const submit = async (e) => {
    e.preventDefault(); setError(null); setNotice('');
    if (busy) return;
    const wrong = check(f, todayIST());
    if (Object.keys(wrong).length) { setError({ form: t('securePolicy.correctTheFields'), fields: wrong }); return; }
    const body = { ...Object.fromEntries(NUM.map(([k]) => [k, Number(f[k])])), enabled: Boolean(f.enabled), creatorRoles: rolesOf(f.rolesText), allowAttachments: Boolean(f.allowAttachments), defaultDisappearSeconds: Number(f.defaultDisappearSeconds), allowedDisappearSeconds: f.allowedDisappearSeconds.map(Number), screenshotWarning: Boolean(f.screenshotWarning), effectiveFrom: f.effectiveFrom, reason: f.reason };
    const sent = JSON.stringify(body);
    if (attempt.current.body !== sent) attempt.current = { body: sent, key: globalThis.crypto.randomUUID() };
    setBusy(true);
    try {
      const r = await secApi.propose(body, attempt.current.key);
      attempt.current = { body: '', key: '' };
      setNotice(t('securePolicy.sentForApproval', { version: r.version }));
      qc.invalidateQueries({ queryKey: ['sec', 'policy'] }); setF(null);
    } catch (er) {
      // a change already waiting (sent by someone else): the page shows it; the values typed here stay
      if (er?.status === 409) { await q.refetch(); setError({ form: er.message, fields: {} }); } else setError({ ...errorInfo(er), form: er?.status ? errorInfo(er).form : t('securePolicy.notSent') });
    } finally { setBusy(false); }
  };
  // the file is the server's export (audited there); a failed download says so and can be tried again instead of saving the error as the policy
  const exportJson = async () => {
    setExporting(true); setExportError(null);
    try {
      const res = await fetch('/api/v1/sec/policy/export', { headers: authHeaders() });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? t('securePolicy.exportFailed'));
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement('a'), { href: url, download: 'secure-messaging-policy.json' }).click();
      URL.revokeObjectURL(url);
    } catch (er) { setExportError(er?.message && er.name !== 'TypeError' ? er.message : t('securePolicy.exportFailed')); } finally { setExporting(false); }
  };
  const editable = d.canEdit && !d.pending;
  return (
    <section data-setup-page="" aria-labelledby="sp-title" data-testid="secure-policy">
      <PageHeader id="sp-title" title={t('securePolicy.secureMessagingPolicy')} subtitle={<>{t('securePolicy.version')}{' '}{d.policy.version || t('securePolicy.default')}{' '}{t('securePolicy.isInForce')}{d.policy.effectiveFrom ? t('securePolicy.effectiveSince', { date: formatDate(d.policy.effectiveFrom) }) : ''}{t('securePolicy.secureMessagingIs')}{' '}<strong>{d.policy.enabled && d.licenceApproved ? t('securePolicy.on') : t('securePolicy.off')}</strong>.</>} />
      {!d.licenceApproved && <p className="notice is-warning" role="status" data-testid="sp-licence">{t('securePolicy.itCannotBeSwitched')}</p>}
      <p className="notice small" data-testid="sp-stance">{t('securePolicy.complianceStanceTheContent')}</p>
      {d.pending && <p role="status" className="notice" data-testid="sp-pending">{t('securePolicy.versionWaitsForApproval', { version: d.pending.version ?? '', by: d.pending.by ?? '' })}</p>}
      {notice && <p role="status" className="notice" tabIndex={-1} ref={noticeRef} data-testid="sp-notice">{notice}</p>}
      {!d.canEdit && <p className="muted small" data-testid="sp-readonly">{t('securePolicy.readOnly')}</p>}
      <form className="card form-grid" onSubmit={submit} noValidate aria-label={t('securePolicy.secureMessagingPolicy2')} data-testid="sp-form">
        <SectionNav />
        <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={error?.fields} labelOf={(k) => LABEL[k] ?? k} />
        <fieldset disabled={!editable}><legend>{t('securePolicy.whoAndHow')}</legend>
          <label className="field field-inline"><span>{t('securePolicy.secureMessagingIsOn')}</span><input id="f-enabled" type="checkbox" checked={Boolean(f.enabled)} disabled={!d.licenceApproved} onChange={(e) => set({ enabled: e.target.checked })} data-testid="sp-enabled" /></label>
          <Field label={t('securePolicy.rolesThatMayStart')} name="creatorRoles" error={error}><input id="f-creatorRoles" value={f.rolesText} onChange={(e) => set({ rolesText: e.target.value })} data-testid="sp-roles" /></Field>
          {NUM.map(([k, label, min, max]) => <Field key={k} label={label} name={k} error={error}><input id={`f-${k}`} type="number" inputMode="numeric" min={min} max={max} value={f[k]} onChange={(e) => set({ [k]: e.target.value })} data-testid={`sp-${k}`} /></Field>)}
          <label className="field field-inline"><span>{t('securePolicy.encryptedAttachmentsAreAllowed')}</span><input type="checkbox" checked={Boolean(f.allowAttachments)} onChange={(e) => set({ allowAttachments: e.target.checked })} /></label>
          <label className="field field-inline"><span>{t('securePolicy.showTheScreenshotWarning')}</span><input type="checkbox" checked={Boolean(f.screenshotWarning)} onChange={(e) => set({ screenshotWarning: e.target.checked })} /></label>
        </fieldset>
        <fieldset disabled={!editable} data-field="f-allowedDisappearSeconds"><legend>{t('securePolicy.disappearingMessages')}</legend>
          {error?.fields?.allowedDisappearSeconds && <p className="field-error" data-testid="sp-times-error">{error.fields.allowedDisappearSeconds}</p>}
          {TIMES.map(([s, l], i) => <label key={s} className="field field-inline"><span>{t('securePolicy.allowed', { l: l ?? '' })}</span><input id={i === 0 ? 'f-allowedDisappearSeconds' : undefined} type="checkbox" checked={f.allowedDisappearSeconds.includes(s)} onChange={() => toggleTime(s)} /></label>)}
          <Field label={t('securePolicy.defaultForANew')} name="defaultDisappearSeconds" error={error}><select id="f-defaultDisappearSeconds" value={f.defaultDisappearSeconds} onChange={(e) => set({ defaultDisappearSeconds: Number(e.target.value) })}>{TIMES.filter(([s]) => f.allowedDisappearSeconds.includes(s)).map(([s, l]) => <option key={s} value={s}>{l}</option>)}</select></Field>
        </fieldset>
        <fieldset disabled={!editable}><legend>{t('securePolicy.thisChange')}</legend>
          <Field label={t('securePolicy.inForceFrom')} name="effectiveFrom" error={error}><input id="f-effectiveFrom" type="date" min={todayIST()} value={f.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} data-testid="sp-from" /></Field>
          <Field label={t('securePolicy.reasonRequired')} name="reason" error={error}><textarea id="f-reason" rows="2" value={f.reason} maxLength={500} onChange={(e) => set({ reason: e.target.value })} data-testid="sp-reason" /></Field>
        </fieldset>
        {exportError && <p className="field-error" role="alert" data-testid="sp-export-error">{exportError}</p>}
        <ActionBar>{d.canEdit && <button type="submit" className="btn btn-primary btn-large" disabled={!editable || busy} aria-busy={busy} data-testid="sp-submit">{busy ? t('securePolicy.sending') : t('securePolicy.sendForApproval')}</button>}<button type="button" className="btn" onClick={exportJson} disabled={exporting} aria-busy={exporting} data-testid="sp-export">{exporting ? t('securePolicy.exporting') : exportError ? t('securePolicy.exportAgain') : t('securePolicy.exportThePolicy')}</button></ActionBar>
      </form>
      <h2>{t('securePolicy.history')}</h2>
      {d.history.length === 0 ? <EmptyState compact title={t('securePolicy.noChangeYet')} message={t('ui.theDefaultsAreInForceSecure')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('securePolicy.historyOfThePolicy')}><table className="grid"><thead><tr><th>{t('securePolicy.version')}</th><th>{t('securePolicy.status')}</th><th>{t('securePolicy.inForceFrom')}</th><th>{t('securePolicy.by')}</th><th>{t('securePolicy.reason')}</th><th>{t('securePolicy.sent')}</th></tr></thead>
          <tbody>{d.history.map((h) => <tr key={h.id} data-testid="sp-history-row"><th scope="row" data-label={t('securePolicy.version')}>{h.version}</th><td data-label={t('securePolicy.status')}><StatusBadge status={STATUS[h.status][0]} label={t(`configState.${h.status}`)} /></td><td data-label={t('securePolicy.inForceFrom')}>{formatDate(h.effectiveFrom)}</td><td data-label={t('securePolicy.by')}>{h.by}</td><td data-label={t('securePolicy.reason')}><Truncate text={h.reason} lines={2} /></td><td data-label={t('securePolicy.sent')}>{formatDateTime(h.at)}</td></tr>)}</tbody></table></div>
      )}
      {can(session, 'sec.device.manage') && <Devices />}
    </section>
  );
}
