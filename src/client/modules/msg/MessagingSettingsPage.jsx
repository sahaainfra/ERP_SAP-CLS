import '../core/pages/setup.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import SectionNav from '../core/components/SectionNav.jsx';
import { useEffect, useRef, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { configApi } from '../../platform/messages/api.js';
import { authHeaders } from '../../platform/api/index.js';
import { Field, can, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import { ErrorSummary } from '../../platform/forms/index.js';
import './MessagingSettingsPage.css';

// Messaging Settings (Administration, part 05.02, section 7.3): the windows for editing and deleting, how long messages are kept, the limits on files, the policy of read receipts and the call provider. A change is a
// new version that waits for a second person to approve it and is in force from its date; the history of versions stays below. Legal holds on conversations are placed and released here.
const STATUS = { ACTIVE: ['COMPLETED', 'In force'], PENDING: ['IN_REVIEW', 'Waiting for approval'], SCHEDULED: ['IN_REVIEW', 'Approved, starts later'], RETIRED: ['DRAFT', 'Replaced'], REJECTED: ['REJECTED', 'Rejected'] };
const NUM = [['editWindowMinutes', 'Edit window (minutes)', 0, 1440], ['deleteWindowMinutes', 'Delete for everyone window (minutes)', 0, 1440], ['deletedContentRetentionDays', 'Keep the words of deleted messages (days)', 0, 3650],
  ['retentionDays', 'Remove messages older than (days, 0 keeps them)', 0, 36500], ['maxFileMb', 'Largest file (MB)', 1, 100], ['maxVideoMb', 'Largest video (MB)', 1, 500], ['maxVoiceSeconds', 'Longest voice note (seconds)', 10, 1800], ['maxCallParticipants', 'Most people in a call', 2, 8], ['turnTtlSeconds', 'Life of a TURN password (seconds)', 60, 86400]];
const LABEL = { ...Object.fromEntries(NUM.map(([k, l]) => [k, l])), callProvider: 'Provider', providerBaseUrl: 'Address of the provider', stunUrls: 'STUN servers', turnUrls: 'TURN servers', turnSecret: 'TURN shared secret', effectiveFrom: 'In force from', reason: 'Reason' };
/** The server's limits, checked before anything is sent, so every wrong field is listed at once. */
function check(f, today) {
  const fields = {};
  for (const [k, label, min, max] of NUM) {
    const v = String(f[k] ?? '').trim();
    if (!/^\d+$/.test(v) || Number(v) < min || Number(v) > max) fields[k] = `${label}: a whole number from ${min} to ${max}`;
  }
  if (f.callProvider === 'EXTERNAL' && !/^https:\/\/\S+$/.test(String(f.providerBaseUrl ?? '').trim())) fields.providerBaseUrl = 'Give the https:// address of the provider';
  if (!f.effectiveFrom) fields.effectiveFrom = 'Choose the date the change is in force from';
  else if (f.effectiveFrom < today) fields.effectiveFrom = 'Choose today or a later date';
  if (String(f.reason ?? '').trim().length < 5) fields.reason = 'Give the reason (at least 5 characters)';
  return fields;
}
const todayIST = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const lines = (a) => (a ?? []).join('\n');
const split = (t) => t.split('\n').map((x) => x.trim()).filter(Boolean);

function Holds({ canManage }) {
  const t = useT('msg');
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['msg', 'holds'], queryFn: configApi.holds, retry: false, enabled: canManage });
  const [conv, setConv] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['msg', 'holds'] });
  if (!canManage) return null;
  const [placing, setPlacing] = useState(false);
  const place = async (e) => { e.preventDefault(); setError(null); if (!/^\d+$/.test(conv.trim())) { setError({ form: t('messagingSettings.conversationNumberOnly'), fields: { conversation: t('messagingSettings.conversationNumberOnly') } }); return; } setPlacing(true); try { await configApi.place(Number(conv), reason); setConv(''); setReason(''); refresh(); } catch (er) { setError(errorInfo(er)); } finally { setPlacing(false); } };
  const release = async (h) => { const why = window.prompt('Why is this hold being released? (another person than the one who placed it)') ?? ''; if (why.trim().length < 5) return; try { await configApi.release(h.id, why.trim()); refresh(); } catch (er) { setError(errorInfo(er)); } };
  return (
    <section aria-labelledby="hold-title" data-testid="holds"><h2 id="hold-title">{t('messagingSettings.legalHolds')}</h2>
      <p className="muted small">{t('messagingSettings.aConversationUnderHold')}</p>
      <form className="srch-form" onSubmit={place} noValidate aria-label={t('messagingSettings.placeALegalHold')}>
        <Field label={t('messagingSettings.conversationNumber')} name="conversation" error={error}><input inputMode="numeric" value={conv} onChange={(e) => setConv(e.target.value)} data-testid="hold-conv" /></Field>
        <Field label={t('messagingSettings.reason')} name="reason" error={error}><input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} data-testid="hold-reason" /></Field>
        <button type="submit" className="btn btn-primary" disabled={!conv || reason.trim().length < 5 || placing} aria-busy={placing} data-testid="hold-place"><Truncate text={t('messagingSettings.placeTheHold')} /></button>
      </form>
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
      {q.isPending && <Skeleton label={t('messagingSettings.loadingHolds')} rows={1} />}
      {q.data && q.data.length === 0 && <p className="muted">{t('messagingSettings.noConversationIsUnder')}</p>}
      {q.data && q.data.length > 0 && (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('messagingSettings.holds')}><table className="grid"><thead><tr><th>{t('messagingSettings.conversation')}</th><th>{t('messagingSettings.reason')}</th><th>{t('messagingSettings.placed')}</th><th>{t('messagingSettings.status')}</th><th><span className="sr-only">{t('messagingSettings.actions')}</span></th></tr></thead>
          <tbody>{q.data.map((h) => <tr key={h.id} data-testid="hold-row"><th scope="row" data-label={t('messagingSettings.conversation')}>{h.title} (#{h.conversationId})</th><td data-label={t('messagingSettings.reason')}><Truncate text={h.reason} lines={2} /></td><td data-label={t('messagingSettings.placed')}>{h.placedBy}, {formatDate(h.placedAt)}</td><td data-label={t('messagingSettings.status')}>{h.active ? t('messagingSettings.underHold') : t('messagingSettings.releasedAt', { date: formatDate(h.releasedAt) })}</td><td>{h.active && <button type="button" className="btn btn-small" onClick={() => release(h)}><Truncate text={t('messagingSettings.release')} /></button>}</td></tr>)}</tbody></table></div>
      )}
    </section>
  );
}

export default function MessagingSettingsPage({ session }) {
  const t = useT('msg');
  usePageTitle(t('messagingSettings.messagingSettings'));
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['msg', 'config'], queryFn: configApi.get, retry: false });
  const [f, setF] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  const noticeRef = useRef(null);
  useEffect(() => { if (q.data && !f) setF({ ...q.data.config, stunText: lines(q.data.config.stunUrls), turnText: lines(q.data.config.turnUrls), effectiveFrom: todayIST(), reason: '' }); }, [q.data, f]);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  if (q.error?.status === 403) return <NoPermission what={t('ui.theMessagingSettings')} permission="msg.settings.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending || !f) return <Skeleton label={t('messagingSettings.loadingTheSettings')} rows={4} />;
  const d = q.data;
  const set = (p) => setF((cur) => ({ ...cur, ...p }));
  const submit = async (e) => {
    e.preventDefault(); setError(null); setNotice('');
    if (busy) return;
    const wrong = check(f, todayIST());
    if (Object.keys(wrong).length) { setError({ form: t('messagingSettings.correctTheFields'), fields: wrong }); return; }
    const body = { ...Object.fromEntries(NUM.map(([k]) => [k, Number(f[k])])), enforceReadReceipts: Boolean(f.enforceReadReceipts), callsEnabled: Boolean(f.callsEnabled), callProvider: f.callProvider, providerBaseUrl: f.providerBaseUrl ?? '', stunUrls: split(f.stunText), turnUrls: split(f.turnText), turnSecret: f.turnSecret ?? '', recording: 'OFF', effectiveFrom: f.effectiveFrom, reason: f.reason };
    setBusy(true);
    try { const r = await configApi.propose(body); setNotice(t('messagingSettings.sentForApproval', { version: r.version })); qc.invalidateQueries({ queryKey: ['msg', 'config'] }); setF(null); } catch (er) {
      // a change already waiting (sent by someone else, or the first press whose answer was lost): the page shows that change; the values typed here stay
      if (er?.status === 409) { await q.refetch(); setError({ form: er.message, fields: {} }); } else setError({ ...errorInfo(er), form: er?.status ? errorInfo(er).form : t('messagingSettings.notSent') });
    } finally { setBusy(false); }
  };
  // the file is the server's export (audited there); a failed download says so and can be tried again instead of saving the error as the settings
  const exportJson = async () => {
    setExporting(true); setExportError(null);
    try {
      const res = await fetch('/api/v1/msg/config/export', { headers: authHeaders() });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? t('messagingSettings.exportFailed'));
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement('a'), { href: url, download: 'messaging-settings.json' }).click();
      URL.revokeObjectURL(url);
    } catch (er) { setExportError(er?.message && er.name !== 'TypeError' ? er.message : t('messagingSettings.exportFailed')); } finally { setExporting(false); }
  };
  const editable = d.canEdit && !d.pending;
  return (
    <section data-setup-page="" aria-labelledby="ms-title" data-testid="messaging-settings">
      <PageHeader id="ms-title" title={t('messagingSettings.messagingSettings')} subtitle={<>{t('messagingSettings.version')}{' '}{d.config.version || t('messagingSettings.default')}{' '}{t('messagingSettings.isInForce')}{d.config.effectiveFrom ? t('messagingSettings.effectiveSince', { date: formatDate(d.config.effectiveFrom) }) : ''}{t('messagingSettings.aChangeIsApproved')}</>} />
      {d.pending && <p role="status" className="notice" data-testid="ms-pending">{t('messagingSettings.versionWaitsForApproval', { version: d.pending.version ?? '', by: d.pending.by ?? '' })}</p>}
      {notice && <p role="status" className="notice" tabIndex={-1} ref={noticeRef} data-testid="ms-notice">{notice}</p>}
      {!d.canEdit && <p className="muted small" data-testid="ms-readonly">{t('messagingSettings.readOnly')}</p>}
      <form className="card form-grid" onSubmit={submit} noValidate aria-label={t('messagingSettings.messagingSettings2')} data-testid="ms-form">
        <SectionNav />
        <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={error?.fields} labelOf={(k) => LABEL[k] ?? k} />
        <fieldset disabled={!editable}><legend>{t('messagingSettings.windowsRetentionAndLimits')}</legend>
          {NUM.map(([k, label, min, max]) => <Field key={k} label={label} name={k} error={error}><input id={`f-${k}`} type="number" min={min} max={max} value={f[k]} onChange={(e) => set({ [k]: e.target.value })} data-testid={`ms-${k}`} /></Field>)}
          <label className="field field-inline"><span>{t('messagingSettings.requireReadReceiptsPeople')}</span><input type="checkbox" checked={Boolean(f.enforceReadReceipts)} onChange={(e) => set({ enforceReadReceipts: e.target.checked })} data-testid="ms-enforce" /></label>
        </fieldset>
        <fieldset disabled={!editable}><legend>{t('messagingSettings.calls')}</legend>
          <label className="field field-inline"><span>{t('messagingSettings.callsAreAllowed')}</span><input type="checkbox" checked={Boolean(f.callsEnabled)} onChange={(e) => set({ callsEnabled: e.target.checked })} /></label>
          <Field label={t('messagingSettings.provider')} name="callProvider" error={error}><select value={f.callProvider} onChange={(e) => set({ callProvider: e.target.value })} data-testid="ms-provider"><option value="WEBRTC">{t('messagingSettings.builtInWebrtcWith')}</option><option value="EXTERNAL">{t('messagingSettings.anExternalMeetingProvider')}</option></select></Field>
          {f.callProvider === 'EXTERNAL' && <Field label={t('messagingSettings.addressOfTheProvider')} name="providerBaseUrl" error={error}><input id="f-providerBaseUrl" value={f.providerBaseUrl} onChange={(e) => set({ providerBaseUrl: e.target.value })} data-testid="ms-provider-url" /></Field>}
          <Field label={t('messagingSettings.stunServersOneA')} name="stunUrls" error={error}><textarea rows="2" value={f.stunText} onChange={(e) => set({ stunText: e.target.value })} /></Field>
          <Field label={t('messagingSettings.turnServersOneA')} name="turnUrls" error={error}><textarea rows="2" value={f.turnText} onChange={(e) => set({ turnText: e.target.value })} /></Field>
          <Field label={t('messagingSettings.turnSharedSecretLeave')} name="turnSecret" error={error}><input type="password" autoComplete="off" value={f.turnSecret ?? ''} placeholder={d.config.turnSecret ? '••••••' : ''} onChange={(e) => set({ turnSecret: e.target.value })} /></Field>
          <p className="muted small">{t('messagingSettings.callsAreNeverRecorded')}</p>
        </fieldset>
        <fieldset disabled={!editable}><legend>{t('messagingSettings.thisChange')}</legend>
          <Field label={t('messagingSettings.inForceFrom')} name="effectiveFrom" error={error}><input id="f-effectiveFrom" type="date" value={f.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} data-testid="ms-from" /></Field>
          <Field label={t('messagingSettings.reasonRequired')} name="reason" error={error}><textarea id="f-reason" rows="2" value={f.reason} maxLength={500} onChange={(e) => set({ reason: e.target.value })} data-testid="ms-reason" /></Field>
        </fieldset>
        {exportError && <p className="field-error" role="alert" data-testid="ms-export-error">{exportError}</p>}
        <ActionBar>{d.canEdit && <button type="submit" className="btn btn-primary btn-large" disabled={!editable || busy} aria-busy={busy} data-testid="ms-submit">{busy ? t('messagingSettings.sending') : t('messagingSettings.sendForApproval')}</button>}<button type="button" className="btn" onClick={exportJson} disabled={exporting} aria-busy={exporting} data-testid="ms-export">{exporting ? t('messagingSettings.exporting') : exportError ? t('messagingSettings.exportAgain') : t('messagingSettings.exportTheSettings')}</button></ActionBar>
      </form>
      <h2>{t('messagingSettings.history')}</h2>
      {d.history.length === 0 ? <EmptyState compact title={t('messagingSettings.noChangeYet')} message={t('ui.theDefaultsAreInForceA')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('messagingSettings.historyOfTheSettings')}><table className="grid"><thead><tr><th>{t('messagingSettings.version')}</th><th>{t('messagingSettings.status')}</th><th>{t('messagingSettings.inForceFrom')}</th><th>{t('messagingSettings.by')}</th><th>{t('messagingSettings.reason')}</th><th>{t('messagingSettings.sent')}</th></tr></thead>
          <tbody>{d.history.map((h) => <tr key={h.id} data-testid="ms-history-row"><th scope="row" data-label={t('messagingSettings.version')}>{h.version}</th><td data-label={t('messagingSettings.status')}><StatusBadge status={STATUS[h.status][0]} label={t(`configState.${h.status}`)} /></td><td data-label={t('messagingSettings.inForceFrom')}>{formatDate(h.effectiveFrom)}</td><td data-label={t('messagingSettings.by')}>{h.by}</td><td data-label={t('messagingSettings.reason')}><Truncate text={h.reason} lines={2} /></td><td data-label={t('messagingSettings.sent')}>{formatDateTime(h.at)}</td></tr>)}</tbody></table></div>
      )}
      <Holds canManage={can(session, 'msg.legal_hold.manage')} />
    </section>
  );
}
