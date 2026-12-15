import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useEffect, useRef, useMemo, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { usePreviewTemplate, useProposeTemplate, useTemplate, useTemplates } from '../../platform/notifications/api.js';
import { Field, Link, can, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { CATEGORY } from './NotificationsPage.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Notification Templates (part 04.06, section 7.3): the words of each notification per channel and language, with the facts a template may carry, a preview in either language, and a new
// version that is a change the IT administrator approves. The version in force stays until then.
const CHANNEL = { IN_APP: 'engChoice.InTheCentre', EMAIL: 'templateEditor.eMail', SMS: 'engChoice.TextMessage', WHATSAPP: 'ruleBuilder.whatsapp', PUSH: 'engChoice.Push' };
const LANG = { en: 'English', hi: 'हिन्दी (Hindi)', te: 'తెలుగు (Telugu)' }; // te: PACK-29 (D-888)

function Editor({ code, canEdit, onDone }) {
  const tt = useT('eng');
  const categoryLabels = useEngLabels(CATEGORY);
  const channelLabels = useEngLabels(CHANNEL);
  const q = useTemplate(code);
  const preview = usePreviewTemplate();
  const propose = useProposeTemplate();
  const [channel, setChannel] = useState('IN_APP');
  const [lang, setLang] = useState('en');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const text = useRef(null);
  const heading = useRef(null);
  const t = q.data;
  useEffect(() => { if (t) heading.current?.focus(); }, [code, Boolean(t)]);
  const entry = t?.entries.find((e) => e.channel === channel && e.lang === lang);
  useEffect(() => { if (entry) { setSubject(entry.subject); setBody(entry.body); setError(null); } }, [entry?.id]);
  useEffect(() => {
    if (!entry || !body.trim()) return undefined;
    const timer = setTimeout(() => preview.mutate({ code, channel, lang, subject, body, variables: t.variables }), 300);
    return () => clearTimeout(timer);
  }, [code, channel, lang, subject, body, entry?.id, t?.variables?.join()]);
  if (q.isPending) return <Skeleton label={tt('notificationTemplates.loadingTheTemplate')} rows={4} />;
  if (q.isError) return <ErrorState title={tt('notificationTemplates.theTemplateCouldNot')} error={q.error} onRetry={() => q.refetch()} />;
  const changed = entry && (subject !== entry.subject || body !== entry.body);
  const insert = (v) => { const el = text.current; const at = el?.selectionStart ?? body.length; setBody(`${body.slice(0, at)}{{${v}}}${body.slice(at)}`); };
  const send = (e) => {
    e.preventDefault();
    if (!changed || propose.isPending || t.pending.length || !canEdit) return;
    setError(null);
    propose.mutate({ code, reason, changes: [{ channel, lang, ...(['EMAIL', 'IN_APP', 'PUSH'].includes(channel) ? { subject } : {}), body }] }, {
      onSuccess: () => { setNotice(tt('engMessage.notification')); setReason(''); onDone?.(); },
      onError: (er) => setError(errorInfo(er)),
    });
  };
  const currentPreview = preview.variables?.channel === channel && preview.variables?.lang === lang
    && preview.variables?.subject === subject && preview.variables?.body === body;
  const p = currentPreview ? preview.data : null;
  return (
    <section className="card" aria-label={tt('engDetail.template', { a: code })} data-testid="tpl-editor">
      <h2 ref={heading} tabIndex={-1}>{code}</h2>
      <p className="muted">{categoryLabels[t.category]}{tt('notificationTemplates.factsItMayCarry')}{' '}{t.variables.map((v) => <code key={v} className="small">{`{{${v}}}`} </code>)}</p>
      {notice && <p role="status" className="notice" data-testid="tpl-notice">{notice}</p>}
      {t.pending.length > 0 && <p role="status" className="notice" data-testid="tpl-pending">{tt('notificationTemplates.aChangeOfThis', { pendingCount: t.pending.length ?? '', version: t.pending[0].version ?? '' })}</p>}
      <div className="wf-inline">
        <label className="field"><span>{tt('notificationTemplates.channel')}</span><select value={channel} onChange={(e) => setChannel(e.target.value)}>{Object.entries(channelLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{tt('notificationTemplates.language')}</span><select value={lang} onChange={(e) => setLang(e.target.value)}>{Object.entries(LANG).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        {entry && <p className="muted small">{tt('notificationTemplates.version', { version: entry.version ?? '' })} ({entry.scope === 'shared' ? tt('notificationTemplates.sharedByEveryCompany') : tt('notificationTemplates.thisCompany')})</p>}
      </div>
      {!entry ? <p className="muted">{tt('notificationTemplates.thisTemplateHasNo')}</p> : (
        <form className="form-grid" onSubmit={send} aria-label={tt('notificationTemplates.changeTheText')}>
          {['EMAIL', 'IN_APP', 'PUSH'].includes(channel) && <Field label={tt('notificationTemplates.subjectOrTitle')} name="changes.0.subject" error={error}><input value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} disabled={!canEdit || t.pending.length > 0} /></Field>}
          <Field label={tt('notificationTemplates.text')} name="changes.0.body" error={error}><textarea ref={text} rows="5" required value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} disabled={!canEdit || t.pending.length > 0} /></Field>
          {canEdit && t.pending.length === 0 && <div className="wf-inline" role="group" aria-label={tt('notificationTemplates.insertAFact')}>{t.variables.map((v) => <button type="button" key={v} className="btn btn-small" onClick={() => insert(v)}>{v}</button>)}</div>}
          <div className="card" aria-live="polite" data-testid="tpl-preview">
            <h3>{tt('notificationTemplates.previewIn', { v: LANG[lang] ?? '' })}, {channelLabels[channel]}</h3>
            {p ? <>{p.subject && <p><strong><Truncate text={p.subject} /></strong></p>}<p className="eng-preview">{p.body}</p><p className="muted small">{tt('notificationTemplates.characters', { characters: p.characters ?? '' })}</p>{p.unknownVariables.length > 0 && <p role="alert" className="error">{tt('notificationTemplates.notAFactOf', { v: p.unknownVariables.join(', ') })}</p>}</> : !body.trim() ? <p>{tt('notificationTemplates.enterPreviewText')}</p> : currentPreview && preview.isError ? <ErrorState title={tt('notificationTemplates.theTemplateCouldNot')} error={preview.error} onRetry={() => preview.mutate(preview.variables)} /> : <p className="muted">{tt('notificationTemplates.preparingThePreview')}</p>}
          </div>
          {canEdit && t.pending.length === 0 && (
            <>
              <Field label={tt('notificationTemplates.reasonForTheChange')} name="reason" error={error}><input value={reason} required minLength={5} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
              {error && <div role="alert" className="error" data-testid="tpl-error"><p>{error.form}</p>{Object.entries(error.fields ?? {}).map(([k, m]) => <p key={k} className="small">{m}</p>)}{error.correlationId && <p className="small">{tt('notificationTemplates.correlationId')}{' '}<code>{error.correlationId}</code></p>}</div>}
              <ActionBar><button type="submit" className="btn btn-primary" disabled={!changed || !body.trim() || reason.trim().length < 5 || propose.isPending}><Truncate text={tt('notificationTemplates.sendForApproval')} /></button></ActionBar>
            </>
          )}
        </form>
      )}
      {t.pending[0]?.status === 'PENDING' && <p className="small"><Link to="/approvals"><Truncate text={tt('notificationTemplates.myApprovals')} /></Link></p>}
    </section>
  );
}

export default function NotificationTemplatesPage({ session }) {
  const t = useT('eng');
  const categoryLabels = useEngLabels(CATEGORY);
  const columns = useMemo(() => [
    { key: 'code', label: t('notificationTemplates.code') },
    { key: 'category', label: t('notificationTemplates.kind'), value: r => categoryLabels[r.category] },
    { key: 'version', label: t('notificationTemplates.version2'), type: 'number' },
    { key: 'texts', label: t('notificationTemplates.texts'), type: 'number' },
    { key: 'state', label: t('notificationTemplates.state'), type: 'status', value: r => r.pending ? 'pending' : r.changedHere ? 'changed' : 'shared', order: ['pending', 'changed', 'shared'], labels: { pending: t('notificationTemplates.changeWaiting'), changed: t('notificationTemplates.changedHere'), shared: t('notificationTemplates.shared') } },
  ], [t, categoryLabels]);
  usePageTitle(t('notificationTemplates.notificationTemplates'));
  const [filters, setFilters] = useState({ category: '', q: '' });
  const [open, setOpen] = useState(null);
  const q = useTemplates(filters);
  if (q.error?.status === 403) return <NoPermission what={t('engWhat.theNotificationTemplates')} permission="ntf.template.view" />;
  const d = q.data;
  return (
    <section className="eng-notification-admin eng-workspace" aria-labelledby="nt-title" data-testid="notification-templates">
      <PageHeader id="nt-title" title={t('notificationTemplates.notificationTemplates')} subtitle={t('notificationTemplates.theWordsOfEach')} />
      <form className="srch-form" role="search" aria-label={t('notificationTemplates.filterTheTemplates')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{t('notificationTemplates.kind')}</span><select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}><option value="">{t('notificationTemplates.allKinds')}</option>{Object.entries(categoryLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{t('notificationTemplates.code')}</span><input type="search" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} /></label>
      </form>
      {q.isPending && <Skeleton label={t('notificationTemplates.loadingTheTemplates')} rows={4} />}
      {q.isError && q.error?.status !== 403 && <ErrorState title={t('notificationTemplates.theTemplatesCouldNot')} error={q.error} onRetry={() => q.refetch()} />}
      {open && <Editor key={open} code={open} canEdit={can(session, 'ntf.template.edit')} onDone={() => q.refetch()} />}
      {d && (d.rows.length === 0 ? <EmptyState title={t('notificationTemplates.noTemplateMatches')} message={t('engMessage.changeTheFilters')} /> : (
        <PlainTable title={t('notificationTemplates.templates')} rows={d.rows} columns={columns} actions={t('notificationTemplates.actions')}>
          {(r) => (
            <tr key={r.code} data-testid={`tpl-row-${r.code}`}>
              <th scope="row" data-label={t('notificationTemplates.code')}><code>{r.code}</code></th><td data-label={t('notificationTemplates.kind')}>{categoryLabels[r.category]}</td><td className="num" data-label={t('notificationTemplates.version2')}>{r.version}</td><td className="num" data-label={t('notificationTemplates.texts')}>{r.texts}</td>
              <td data-label={t('notificationTemplates.state')}>{r.pending ? <StatusBadge status="submitted" label={t('notificationTemplates.changeWaiting')} /> : r.changedHere ? <StatusBadge status="approved" label={t('notificationTemplates.changedHere')} /> : <StatusBadge status="draft" label={t('notificationTemplates.shared')} />}</td>
              <td data-label={t('notificationTemplates.actions')}><button type="button" className="btn btn-small" onClick={() => setOpen(r.code)}>{can(session, 'ntf.template.edit') ? t('notificationTemplates.open') : t('notificationTemplates.view')}<span className="sr-only"> {r.code}</span></button></td>
            </tr>)}
        </PlainTable>
      ))}
    </section>
  );
}
