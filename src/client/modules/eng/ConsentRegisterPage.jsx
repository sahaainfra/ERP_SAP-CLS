import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import './ConsentRegister.css';
import { useEffect, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { useConsentHistory, useConsents, useImportConsents, useSetConsent } from '../../platform/comm/api.js';
import { Field, can, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import AuditListFilters from '../core/pages/AuditListFilters.jsx';
import { useSearch } from './common.js';
import { CHANNEL } from './CommunicationLogPage.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Consent Register (part 04.07, section 7.3): who agreed to receive messages on which channel, who opted out (including by replying STOP), and when and how it changed. Commercial messages go only to
// people who opted in; a message the person must have (a code, a statutory notice) is not stopped by an opt-out.
const SOURCE = { ADMIN: 'engChoice.SetByAnAdministrator', IMPORT: 'engChoice.Imported', STOP_KEYWORD: 'engChoice.RepliedStop', START_KEYWORD: 'engChoice.RepliedStart', FORM: 'engChoice.OnAForm', PORTAL: 'engChoice.OnThePortal' };
const EMPTY = { channel: '', status: '', q: '' };
const PAGE = 25;
const PATH = '/admin/communication-consents';
const INITIAL = { channel: 'WHATSAPP', address: '', status: 'OPT_IN', contactType: 'OTHER', contactName: '' };
const choices = Object.entries(CHANNEL).filter(([key]) => key !== 'PUSH');

function listUrl(filters, page, open) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  if (page > 1) params.set('page', page);
  if (open) params.set('open', open);
  return PATH + (params.size ? '?' + params : '');
}

function updateUrl(url, method = 'replaceState') {
  if (url === window.location.pathname + window.location.search) return;
  window.history[method](window.history.state, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

// The register accepts three columns and an optional name, which may be quoted.
const rowPattern = /^([^,"]+),([^,"]+),([^,"]+)(?:,\s*(?:"((?:[^"]|"")*)"|([^,"]*)))?$/;


function History({ id }) {
  const t = useT('eng');
  const sourceLabels = useEngLabels(SOURCE);
  const q = useConsentHistory(id);
  if (q.isPending) return <Skeleton label={t('consentRegister.loadingTheHistory')} rows={2} />;
  if (q.isError) return <ErrorState title={t('consentRegister.theHistoryCouldNot')} error={q.error} onRetry={() => q.refetch()} />;
  return <ol aria-label={t('consentRegister.consentHistory')} data-testid="cr-history">{q.data.map((h, i) => <li key={i}>{formatDateTime(h.at)}: {h.to.status === 'OPT_IN' ? t('consentRegister.optedIn2') : t('consentRegister.optedOut2')} ({sourceLabels[h.to.source] ?? h.to.source}{t('consentRegister.by', { by: h.by ?? '' })}</li>)}</ol>;
}

export default function ConsentRegisterPage({ session }) {
  const t = useT('eng');
  const channelLabels = useEngLabels(CHANNEL);
  const sourceLabels = useEngLabels(SOURCE);
  usePageTitle(t('consentRegister.consentRegister'));
  const params = useSearch();
  const channel = params.get('channel');
  const status = params.get('status');
  const filters = {
    channel: choices.some(([key]) => key === channel) ? channel : '',
    status: ['OPT_IN', 'OPT_OUT'].includes(status) ? status : '',
    q: (params.get('q') ?? '').slice(0, 80),
  };
  const requestedPage = Number(params.get('page'));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= Math.floor(Number.MAX_SAFE_INTEGER / PAGE) ? requestedPage : 1;
  const open = Number(params.get('open'));
  const [form, setForm] = useState(INITIAL);
  const [csv, setCsv] = useState('');
  const [importError, setImportError] = useState(null);
  const [notice, setNotice] = useState('');
  const list = useConsents({ ...filters, limit: PAGE, offset: (page - 1) * PAGE });
  const save = useSetConsent();
  const imp = useImportConsents();
  const edit = can(session, 'comm.consent.edit');
  const error = save.isError ? errorInfo(save.error) : null;
  const d = list.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / PAGE)) : 1;
  useEffect(() => {
    if (d && page > pages) updateUrl(listUrl(filters, pages, null));
  }, [d, page, pages, filters.channel, filters.status, filters.q]);
  if (list.error?.status === 403) return <NoPermission what={t('engWhat.theConsentRegister')} permission="comm.consent.view" />;
  const busy = save.isPending || imp.isPending;
  const set = (patch) => updateUrl(listUrl({ ...filters, ...patch }, 1, null));
  const submit = (e) => {
    e.preventDefault();
    if (!edit || busy || form.address.trim().length < 3) return;
    setNotice('');
    save.mutate({ ...form, address: form.address.trim(), contactName: form.contactName.trim() || undefined }, {
      onSuccess: () => {
        setNotice(t('consentRegister.saved'));
        setForm(current => ({ ...current, address: '', contactName: '' }));
      },
    });
  };
  const doImport = () => {
    if (!edit || busy || !csv.trim()) return;
    setImportError(null);
    setNotice('');
    const rows = [];
    const lineNumbers = [];
    for (const [index, raw] of csv.split(/\r?\n/).entries()) {
      if (!raw.trim()) continue;
      const match = raw.trim().match(rowPattern);
      if (!match) {
        setImportError({ form: t('consentRegister.invalidColumns', { line: index + 1 }) });
        return;
      }
      const [, channel, address, status, quoted, plain] = match;
      const name = (quoted?.replaceAll('""', '"') ?? plain ?? '').trim();
      rows.push({ channel: channel.trim(), address: address.trim(), status: status.trim(), ...(name ? { contactName: name } : {}) });
      lineNumbers.push(index + 1);
    }
    imp.mutate({ rows }, {
      onSuccess: (r) => { setNotice(t('consentRegister.imported', { count: r.imported })); setCsv(''); },
      onError: (err) => {
        const problem = errorInfo(err);
        const details = Object.entries(problem.fields).map(([field, message]) => {
          const match = field.match(/^rows\.(\d+)\.(.+)$/);
          return match ? t('consentRegister.importField', { line: lineNumbers[Number(match[1])], field: match[2], message }) : message;
        });
        setImportError({ ...problem, details });
      },
    });
  };
  return (
    <section className="eng-workspace" aria-labelledby="cr-title" data-testid="consent-register">
      <PageHeader id="cr-title" title={t('consentRegister.consentRegister')} subtitle={t('consentRegister.whoAgreedToReceive')} />
      {notice && <p role="status" className="notice" data-testid="cr-notice">{notice}</p>}
      <AuditListFilters><form className="srch-form" role="search" aria-label={t('consentRegister.filters')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{t('consentRegister.channel')}</span><select value={filters.channel} onChange={(e) => set({ channel: e.target.value })}><option value="">{t('consentRegister.allChannels')}</option>{choices.map(([k]) => <option key={k} value={k}>{channelLabels[k]}</option>)}</select></label>
        <label className="field"><span>{t('consentRegister.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">{t('consentRegister.any')}</option><option value="OPT_IN">{t('consentRegister.optedIn')}</option><option value="OPT_OUT">{t('consentRegister.optedOut')}</option></select></label>
        <label className="field"><span>{t('consentRegister.words')}</span><input type="search" maxLength={80} value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
        {JSON.stringify(filters) !== JSON.stringify(EMPTY) && <button type="button" className="btn" onClick={() => set(EMPTY)}><Truncate text={t('consentRegister.clearFilters')} /></button>}
      </form></AuditListFilters>
      {edit && <form className="card form-grid" onSubmit={submit} aria-label={t('consentRegister.recordAConsent')} data-testid="cr-form">
        <h2><Truncate text={t('consentRegister.recordAConsent')} lines={2} /></h2>
        <fieldset className="wf-inline cr-fields" disabled={busy}>
          <label className="field"><span>{t('consentRegister.channel')}</span><select value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>{choices.map(([k]) => <option key={k} value={k}>{channelLabels[k]}</option>)}</select></label>
          <Field label={t('consentRegister.numberOrAddress')} name="address" error={error}><input required minLength={3} inputMode={form.channel === 'EMAIL' ? 'email' : 'tel'} value={form.address} maxLength={120} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          <label className="field"><span>{t('consentRegister.choice')}</span><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="OPT_IN">{t('consentRegister.optIn')}</option><option value="OPT_OUT">{t('consentRegister.optOut')}</option></select></label>
          <label className="field"><span>{t('consentRegister.kindOfContact')}</span><select value={form.contactType} onChange={(e) => setForm({ ...form, contactType: e.target.value })}>{['USER', 'EMPLOYEE', 'VENDOR', 'CLIENT', 'SUBCONTRACTOR', 'OTHER'].map((k) => <option key={k} value={k}>{k.charAt(0) + k.slice(1).toLowerCase()}</option>)}</select></label>
          <Field label={t('consentRegister.name')} name="contactName" error={error}><input value={form.contactName} maxLength={120} onChange={(e) => setForm({ ...form, contactName: e.target.value })} /></Field>
        </fieldset>
        {error?.form && <p role="alert" className="error">{error.form}</p>}
        <button type="submit" className="btn btn-primary" aria-busy={save.isPending} disabled={busy || form.address.trim().length < 3}><Truncate text={t(save.isPending ? 'consentRegister.saving' : 'consentRegister.save')} /></button>
        <details><summary>{t('consentRegister.importMany')}</summary>
          <label className="field"><span>{t('consentRegister.linesToImportChannel')}</span><textarea disabled={busy} aria-invalid={Boolean(importError)} rows="4" value={csv} onChange={(e) => setCsv(e.target.value)} /></label>
          <button type="button" className="btn" aria-busy={imp.isPending} disabled={busy || !csv.trim()} onClick={doImport}><Truncate text={t(imp.isPending ? 'consentRegister.importing' : 'consentRegister.import')} /></button>
          {importError && <div role="alert" className="error"><p>{importError.form}</p>{importError.details?.map((message, i) => <p key={i}>{message}</p>)}</div>}
        </details>
      </form>}
      {list.isPending && <Skeleton label={t('consentRegister.loadingTheRegister')} rows={4} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={t('consentRegister.theRegisterCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      {d && page <= pages && (d.rows.length === 0 ? <EmptyState title={t('consentRegister.noConsentIsRecorded')} message={t('engMessage.consentIsRecordedAsPeopleReply')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('consentRegister.consents')}>
          <table className="grid">
            <thead><tr><th>{t('consentRegister.address')}</th><th>{t('consentRegister.channel')}</th><th>{t('consentRegister.contact')}</th><th>{t('consentRegister.choice')}</th><th>{t('consentRegister.how')}</th><th>{t('consentRegister.changed')}</th><th><span className="sr-only">{t('consentRegister.actions')}</span></th></tr></thead>
            <tbody>{d.rows.map((r) => (
              <tr key={r.id} data-testid={`cr-row-${r.id}`}>
                <th scope="row" data-label={t('consentRegister.address')}>{r.address}</th><td data-label={t('consentRegister.channel')}>{channelLabels[r.channel]}</td><td data-label={t('consentRegister.contact')}>{r.contactName ?? ''}<br /><span className="muted small">{r.contactType}</span></td>
                <td data-label={t('consentRegister.choice')}><StatusBadge status={r.status === 'OPT_IN' ? 'approved' : 'rejected'} label={r.status === 'OPT_IN' ? t('consentRegister.optedIn') : t('consentRegister.optedOut')} /></td>
                <td data-label={t('consentRegister.how')}>{sourceLabels[r.source] ?? r.source}</td><td data-label={t('consentRegister.changed')}>{formatDateTime(r.changedAt)}</td>
                <td data-label={t('consentRegister.actions')}><button type="button" className="btn btn-small" aria-expanded={open === r.id} onClick={() => updateUrl(listUrl(filters, page, open === r.id ? null : r.id), 'pushState')}><Truncate text={t('consentRegister.history')} /></button>{open === r.id && <History id={r.id} />}</td>
              </tr>))}</tbody>
          </table>
        </div>
      ))}
      {d && page <= pages && <div className="pager"><span>{d.total}{' '}{t('consentRegister.consentSPageOf', { page: page ?? '' })}{' '}{pages}</span>
        <button type="button" className="btn" disabled={page <= 1} onClick={() => updateUrl(listUrl(filters, page - 1, null), 'pushState')}><Truncate text={t('consentRegister.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => updateUrl(listUrl(filters, page + 1, null), 'pushState')}><Truncate text={t('consentRegister.next')} /></button></div>}
    </section>
  );
}
