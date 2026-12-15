import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import PlainTable from '../../platform/list/TableTools.jsx';
import './ChannelSettings.css';
import { useMemo, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useChannels, useProposeChannels, useSendSample, useSyncWhatsapp } from '../../platform/comm/api.js';
import { Field, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { CHANNEL } from './CommunicationLogPage.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Channel Settings (part 04.07, section 7.2): which connector sends each channel first and which takes over when it fails, the registered sender, the pace, the DLT templates that text messages
// must match, and the WhatsApp templates the provider has approved. A change is sent for approval by the system administrator; what is in force stays until then.
const TYPE = { EMAIL: 'email', SMS: 'sms', WHATSAPP: 'whatsapp' };
const toDraft = (c) => ({ channel: c.channel, primaryConnector: c.active?.primaryConnector ?? '', secondaryConnector: c.active?.secondaryConnector ?? '', senderId: c.active?.senderId ?? '', dltEntityId: c.active?.dltEntityId ?? '', ratePerMinute: c.active?.ratePerMinute ?? 600, enabled: c.active ? c.active.enabled : c.channel === 'PUSH' });

export default function ChannelSettingsPage() {
  const tt = useT('eng');
  const channelLabels = useEngLabels(CHANNEL);
  const templateColumns = useMemo(() => [
    { key: 'name', label: tt('channelSettings.name') },
    { key: 'language', label: tt('channelSettings.language') },
    { key: 'category', label: tt('channelSettings.category') },
    { key: 'status', label: tt('channelSettings.status'), type: 'status' },
    { key: 'templateCode', label: tt('channelSettings.notification') },
  ], [tt]);
  usePageTitle(tt('channelSettings.channelSettings'));
  const q = useChannels();
  const propose = useProposeChannels();
  const sample = useSendSample();
  const sync = useSyncWhatsapp();
  const [editedChannels, setDraft] = useState(null);
  const [editedDlt, setDlt] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [to, setTo] = useState({ channel: 'SMS', to: '' });
  const changeRecipient = (patch) => {
    sample.reset();
    setTo(current => ({ ...current, ...patch }));
  };
  const sent = sample.data;
  const d = q.data;
  if (q.error?.status === 403) return <NoPermission what={tt('engWhat.theChannelSettings')} permission="comm.channel.view" />;
  if (q.isError && !d) return <ErrorState title={tt('channelSettings.theChannelSettingsCould')} error={q.error} onRetry={() => q.refetch()} />;
  if (!d) return <Skeleton label={tt('channelSettings.loadingTheChannelSettings')} rows={4} />;
  const waiting = Boolean(d.pendingBatch);
  const off = !d.canEdit || waiting || propose.isPending;
  const activeChannels = d.channels.map(toDraft);
  const activeDlt = d.dlt.map(t => ({ templateCode: t.templateCode, dltTemplateId: t.dltTemplateId, senderId: t.senderId ?? '', bodyPattern: t.bodyPattern }));
  const draft = waiting ? activeChannels : editedChannels ?? activeChannels;
  const dlt = waiting ? activeDlt : editedDlt ?? activeDlt;
  const changed = JSON.stringify(draft) !== JSON.stringify(activeChannels) || JSON.stringify(dlt) !== JSON.stringify(activeDlt);
  const patch = (i, p) => setDraft(draft.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const patchDlt = (i, p) => setDlt(dlt.map((t, j) => (j === i ? { ...t, ...p } : t)));
  const connectors = (channel) => d.connectors.filter((c) => c.type === TYPE[channel]);
  const submit = (e) => {
    e.preventDefault();
    if (off || !changed || reason.trim().length < 5) return;
    setError(null);
    setNotice('');
    const channels = draft.map((c) => ({ channel: c.channel, ...(c.channel === 'PUSH' ? {} : { primaryConnector: c.primaryConnector || null, secondaryConnector: c.secondaryConnector || null }), senderId: c.senderId || null, dltEntityId: c.dltEntityId || null, ratePerMinute: Number(c.ratePerMinute), enabled: c.enabled }));
    propose.mutate({ channels, dltTemplates: dlt.map((t) => ({ ...t, senderId: t.senderId || null })), reason }, {
      onSuccess: () => { setNotice(tt('engMessage.settings')); setReason(''); setDraft(null); setDlt(null); },
      onError: (er) => setError(errorInfo(er)),
    });
  };
  return (
    <section className="eng-workspace" aria-labelledby="cs-title" data-testid="channel-settings">
      <PageHeader id="cs-title" title={tt('channelSettings.channelSettings')} subtitle={tt('channelSettings.chooseWhichConnectorSends')} />
      {q.isError && <ErrorState title={tt('channelSettings.theChannelSettingsCould')} error={q.error} onRetry={() => q.refetch()} />}
      {notice && <p role="status" className="notice" data-testid="cs-notice">{notice}</p>}
      {waiting && <p role="status" className="notice" data-testid="cs-pending">{tt('channelSettings.aChangeOfThe', { by: d.pendingBatch.by ?? '' })}: {d.pendingBatch.reason}{tt('channelSettings.nothingElseCanBe')}</p>}
      <form className="form-grid" onSubmit={submit} aria-label={tt('channelSettings.channelSettings2')}>
        {draft.map((c, i) => (
          <fieldset key={c.channel} className="card" data-testid={`cs-${c.channel}`}>
            <legend>{channelLabels[c.channel]} {d.channels[i].pending ? <StatusBadge status="submitted" label={tt('channelSettings.changeWaiting')} /> : null}</legend>
            <label className="field"><span><input type="checkbox" checked={c.enabled} disabled={off} onChange={(e) => patch(i, { enabled: e.target.checked })} />{' '}{tt('channelSettings.switchedOn')}</span></label>
            {c.channel === 'PUSH' ? <p className="muted small">{tt('channelSettings.pushGoesToThe')}</p> : (
              <div className="wf-inline">
                <label className="field"><span>{tt('channelSettings.firstConnector')}</span><select value={c.primaryConnector} disabled={off} onChange={(e) => patch(i, { primaryConnector: e.target.value, ...(e.target.value === c.secondaryConnector ? { secondaryConnector: '' } : {}), ...(e.target.value && !d.channels[i].active ? { enabled: true } : {}) })}><option value="">{tt('channelSettings.none')}</option>{connectors(c.channel).map((k) => <option key={k.code} value={k.code}>{k.code}</option>)}</select></label>
                <label className="field"><span>{tt('channelSettings.ifItFailsThen')}</span><select value={c.secondaryConnector} disabled={off} onChange={(e) => patch(i, { secondaryConnector: e.target.value })}><option value="">{tt('channelSettings.noSecondConnector')}</option>{connectors(c.channel).filter((k) => k.code !== c.primaryConnector).map((k) => <option key={k.code} value={k.code}>{k.code}</option>)}</select></label>
              </div>
            )}
            {c.channel === 'SMS' && <div className="wf-inline">
              <Field label={tt('channelSettings.senderIdHeader')} name={`channels.${i}.senderId`} error={error}><input value={c.senderId} required={c.enabled} pattern="[A-Za-z0-9]{3,11}" maxLength={11} disabled={off} onChange={(e) => patch(i, { senderId: e.target.value })} /></Field>
              <Field label={tt('channelSettings.dltEntityId')} name={`channels.${i}.dltEntityId`} error={error}><input value={c.dltEntityId} inputMode="numeric" pattern="[0-9]{10,25}" maxLength={25} disabled={off} onChange={(e) => patch(i, { dltEntityId: e.target.value })} /></Field>
            </div>}
            <Field label={tt('channelSettings.messagesPerMinute')} name={`channels.${i}.ratePerMinute`} error={error}><input type="number" required min="1" max="6000" value={c.ratePerMinute} disabled={off} onChange={(e) => patch(i, { ratePerMinute: e.target.value === '' ? '' : Number(e.target.value) })} /></Field>
            {error?.fields?.[`channels.${i}.primaryConnector`] && <p role="alert" className="error small">{error.fields[`channels.${i}.primaryConnector`]}</p>}
            {error?.fields?.[`channels.${i}.secondaryConnector`] && <p role="alert" className="error small">{error.fields[`channels.${i}.secondaryConnector`]}</p>}
          </fieldset>
        ))}
        <fieldset className="card" data-testid="cs-dlt">
          <legend>{tt('channelSettings.dltTemplatesTextMessages')}</legend>
          {d.pendingDlt.length > 0 && <p className="muted small">{tt('channelSettings.templateSWaitingFor', { pendingDltCount: d.pendingDlt.length ?? '' })}</p>}
          {dlt.length === 0 && <EmptyState compact title={tt('channelSettings.noTemplateIsRegistered')} />}
          {dlt.map((t, i) => (
            <div key={i} className="wf-inline" data-testid={`cs-dlt-${i}`}>
              <label className="field"><span>{tt('channelSettings.notification')}</span><select value={t.templateCode} disabled={off} onChange={(e) => patchDlt(i, { templateCode: e.target.value })}>{[...new Set([t.templateCode, ...d.smsTemplates])].map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
              <Field label={tt('channelSettings.dltTemplateId')} name={`dltTemplates.${i}.dltTemplateId`} error={error}><input value={t.dltTemplateId} required inputMode="numeric" pattern="[0-9]{10,30}" maxLength={30} disabled={off} onChange={(e) => patchDlt(i, { dltTemplateId: e.target.value })} /></Field>
              <Field label={tt('channelSettings.registeredText', { mark: '{#var#}' })} name={`dltTemplates.${i}.bodyPattern`} error={error}><input value={t.bodyPattern} required minLength={5} maxLength={1000} disabled={off} onChange={(e) => patchDlt(i, { bodyPattern: e.target.value })} /></Field>
              {!off && <button type="button" className="btn btn-small" onClick={() => setDlt(dlt.filter((_, j) => j !== i))}><Truncate text={tt('channelSettings.remove')} /></button>}
            </div>
          ))}
          {!off && <button type="button" className="btn" onClick={() => setDlt([...dlt, { templateCode: d.smsTemplates[0] ?? '', dltTemplateId: '', senderId: '', bodyPattern: '' }])}><Truncate text={tt('channelSettings.addADltTemplate')} /></button>}
        </fieldset>
        {d.canEdit && !waiting && <>
          <Field label={tt('channelSettings.reasonForTheChange')} name="reason" error={error}><input value={reason} required minLength={5} disabled={off} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
          {error && <div role="alert" className="error"><p>{error.form}</p>{Object.entries(error.fields).map(([field, message]) => <p key={field}>{message}</p>)}</div>}
          <button type="submit" className="btn btn-primary" disabled={off || !changed || reason.trim().length < 5} aria-busy={propose.isPending}><Truncate text={tt(propose.isPending ? 'channelSettings.submitting' : 'channelSettings.sendForApproval')} /></button>
        </>}
      </form>
      <section className="card" aria-label={tt('channelSettings.whatsappTemplates')} data-testid="cs-wa">
        <h2><Truncate text={tt('channelSettings.whatsappTemplates')} lines={2} /></h2>
        {d.canEdit && <button type="button" className="btn" disabled={sync.isPending} aria-busy={sync.isPending} onClick={() => sync.mutate()}><Truncate text={tt(sync.isPending ? 'channelSettings.syncing' : 'channelSettings.syncFromTheProvider')} /></button>}
        {sync.isError && <p role="alert" className="error">{sync.error.message}</p>}
        {sync.isSuccess && <p role="status">{tt('channelSettings.synced', { count: sync.data.synced })}</p>}
        {d.whatsapp.length === 0 ? <EmptyState compact title={tt('channelSettings.noTemplateHasBeen')} /> : (
          <PlainTable title={tt('channelSettings.whatsappTemplates')} rows={d.whatsapp} columns={templateColumns}>
            {(w) => <tr key={w.id}><th scope="row" data-label={tt('channelSettings.name')}><Truncate text={w.name} /></th><td data-label={tt('channelSettings.language')}>{w.language}</td><td data-label={tt('channelSettings.category')}>{w.category}</td><td data-label={tt('channelSettings.status')}><StatusBadge status={w.status === 'APPROVED' ? 'approved' : w.status === 'REJECTED' ? 'rejected' : 'submitted'} label={w.status} /></td><td data-label={tt('channelSettings.notification')}>{w.templateCode ?? tt('channelSettings.notMatched')}</td></tr>}
          </PlainTable>
        )}
      </section>
      {d.canEdit && <form className="card wf-inline" aria-label={tt('channelSettings.sendASample')} data-testid="cs-sample" onSubmit={(e) => { e.preventDefault(); if (!sample.isPending) sample.mutate(to); }}>
        <label className="field"><span>{tt('channelSettings.channel')}</span><select disabled={sample.isPending} value={to.channel} onChange={(e) => changeRecipient({ channel: e.target.value })}>{Object.keys(TYPE).map((k) => <option key={k} value={k}>{channelLabels[k]}</option>)}</select></label>
        <label className="field"><span>{tt('channelSettings.sendASampleTo')}</span><input required minLength={3} maxLength={120} disabled={sample.isPending} value={to.to} onChange={(e) => changeRecipient({ to: e.target.value })} placeholder={tt('channelSettings.n919800000000OrAB')} /></label>
        <button type="submit" className="btn" aria-busy={sample.isPending} disabled={sample.isPending || to.to.trim().length < 3}><Truncate text={tt(sample.isPending ? 'channelSettings.sendingSample' : 'channelSettings.sendSample')} /></button>
        {sample.isError && <p role="alert" className="error">{sample.error.message}</p>}
        {sent && <p role="status" data-testid="cs-sample-result">{sent.status}{sent.error ? `: ${sent.error}` : ''}{sent.connector ? tt('engDetail.via', { a: sent.connector }) : ''}</p>}
      </form>}
    </section>
  );
}
