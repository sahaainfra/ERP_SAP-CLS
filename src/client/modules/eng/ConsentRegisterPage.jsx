import { useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { useConsentHistory, useConsents, useImportConsents, useSetConsent } from '../../platform/comm/api.js';
import { Field, can, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { CHANNEL } from './CommunicationLogPage.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Consent Register (part 04.07, section 7.3): who agreed to receive messages on which channel, who opted out (including by replying STOP), and when and how it changed. Commercial messages go only to
// people who opted in; a message the person must have (a code, a statutory notice) is not stopped by an opt-out.
const SOURCE = { ADMIN: 'Set by an administrator', IMPORT: 'Imported', STOP_KEYWORD: 'Replied STOP', START_KEYWORD: 'Replied START', FORM: 'On a form', PORTAL: 'On the portal' };
const EMPTY = { channel: '', status: '', q: '' };
const PAGE = 25;

function History({ id }) {
  const t = useT('eng');
  const q = useConsentHistory(id);
  if (q.isPending) return <Skeleton label={t('consentRegister.loadingTheHistory')} rows={2} />;
  if (q.isError) return <ErrorState title={t('consentRegister.theHistoryCouldNot')} error={q.error} onRetry={() => q.refetch()} />;
  return <ol aria-label={t('consentRegister.consentHistory')} data-testid="cr-history">{q.data.map((h, i) => <li key={i}>{formatDateTime(h.at)}: {h.to.status === 'OPT_IN' ? t('consentRegister.optedIn2') : t('consentRegister.optedOut2')} ({SOURCE[h.to.source] ?? h.to.source}{t('consentRegister.by', { by: h.by ?? '' })}</li>)}</ol>;
}

export default function ConsentRegisterPage({ session }) {
  const t = useT('eng');
  usePageTitle(t('consentRegister.consentRegister'));
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState({ channel: 'WHATSAPP', address: '', status: 'OPT_IN', contactType: 'OTHER', contactName: '' });
  const [csv, setCsv] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const list = useConsents({ ...filters, limit: PAGE, offset: (page - 1) * PAGE });
  const save = useSetConsent();
  const imp = useImportConsents();
  const edit = can(session, 'comm.consent.edit');
  if (list.error?.status === 403) return <NoPermission what="the consent register" permission="comm.consent.view" />;
  const d = list.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / PAGE)) : 1;
  const set = (patch) => { setFilters((f) => ({ ...f, ...patch })); setPage(1); };
  const submit = (e) => {
    e.preventDefault();
    setError(null);
    save.mutate({ ...form, contactName: form.contactName || undefined }, { onSuccess: () => { setNotice('Saved.'); setForm({ ...form, address: '', contactName: '' }); }, onError: (er) => setError(errorInfo(er)) });
  };
  const doImport = () => {
    setError(null);
    const rows = csv.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [channel, address, status, name] = l.split(',').map((x) => x.trim()); return { channel, address, status, ...(name ? { contactName: name } : {}) }; });
    imp.mutate({ rows }, { onSuccess: (r) => { setNotice(`${r.imported} row(s) imported.`); setCsv(''); }, onError: (er) => setError(errorInfo(er)) });
  };
  return (
    <section aria-labelledby="cr-title" data-testid="consent-register">
      <PageHeader id="cr-title" title={t('consentRegister.consentRegister')} subtitle={t('consentRegister.whoAgreedToReceive')} />
      {notice && <p role="status" className="notice" data-testid="cr-notice">{notice}</p>}
      <form className="srch-form" role="search" aria-label={t('consentRegister.filters')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{t('consentRegister.channel')}</span><select value={filters.channel} onChange={(e) => set({ channel: e.target.value })}><option value="">{t('consentRegister.allChannels')}</option>{Object.entries(CHANNEL).filter(([k]) => k !== 'PUSH').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{t('consentRegister.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">{t('consentRegister.any')}</option><option value="OPT_IN">{t('consentRegister.optedIn')}</option><option value="OPT_OUT">{t('consentRegister.optedOut')}</option></select></label>
        <label className="field"><span>{t('consentRegister.words')}</span><input type="search" value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
        {JSON.stringify(filters) !== JSON.stringify(EMPTY) && <button type="button" className="btn" onClick={() => set(EMPTY)}>{t('consentRegister.clearFilters')}</button>}
      </form>
      {edit && <form className="card form-grid" onSubmit={submit} aria-label={t('consentRegister.recordAConsent')} data-testid="cr-form">
        <h2>{t('consentRegister.recordAConsent')}</h2>
        <div className="wf-inline">
          <label className="field"><span>{t('consentRegister.channel')}</span><select value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>{Object.entries(CHANNEL).filter(([k]) => k !== 'PUSH').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <Field label={t('consentRegister.numberOrAddress')} name="address" error={error}><input value={form.address} maxLength={120} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          <label className="field"><span>{t('consentRegister.choice')}</span><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="OPT_IN">{t('consentRegister.optIn')}</option><option value="OPT_OUT">{t('consentRegister.optOut')}</option></select></label>
          <label className="field"><span>{t('consentRegister.kindOfContact')}</span><select value={form.contactType} onChange={(e) => setForm({ ...form, contactType: e.target.value })}>{['USER', 'EMPLOYEE', 'VENDOR', 'CLIENT', 'SUBCONTRACTOR', 'OTHER'].map((k) => <option key={k} value={k}>{k.charAt(0) + k.slice(1).toLowerCase()}</option>)}</select></label>
          <Field label={t('consentRegister.name')} name="contactName" error={error}><input value={form.contactName} maxLength={120} onChange={(e) => setForm({ ...form, contactName: e.target.value })} /></Field>
        </div>
        {error?.form && <p role="alert" className="error">{error.form}</p>}
        <button type="submit" className="btn btn-primary" disabled={save.isPending || form.address.length < 3}>{t('consentRegister.save')}</button>
        <details><summary>{t('consentRegister.importMany')}</summary>
          <label className="field"><span>{t('consentRegister.linesToImportChannel')}</span><textarea rows="4" value={csv} onChange={(e) => setCsv(e.target.value)} /></label>
          <button type="button" className="btn" disabled={imp.isPending || !csv.trim()} onClick={doImport}>{t('consentRegister.import')}</button>
        </details>
      </form>}
      {list.isPending && <Skeleton label={t('consentRegister.loadingTheRegister')} rows={4} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={t('consentRegister.theRegisterCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      {d && (d.rows.length === 0 ? <EmptyState title={t('consentRegister.noConsentIsRecorded')} message="Consent is recorded as people reply STOP or START, or when an administrator records it." /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('consentRegister.consents')}>
          <table className="grid">
            <thead><tr><th>{t('consentRegister.address')}</th><th>{t('consentRegister.channel')}</th><th>{t('consentRegister.contact')}</th><th>{t('consentRegister.choice')}</th><th>{t('consentRegister.how')}</th><th>{t('consentRegister.changed')}</th><th><span className="sr-only">{t('consentRegister.actions')}</span></th></tr></thead>
            <tbody>{d.rows.map((r) => (
              <tr key={r.id} data-testid={`cr-row-${r.id}`}>
                <th scope="row" data-label="Address">{r.address}</th><td data-label="Channel">{CHANNEL[r.channel]}</td><td data-label="Contact">{r.contactName ?? ''}<br /><span className="muted small">{r.contactType}</span></td>
                <td data-label="Choice"><StatusBadge status={r.status === 'OPT_IN' ? 'approved' : 'rejected'} label={r.status === 'OPT_IN' ? t('consentRegister.optedIn') : t('consentRegister.optedOut')} /></td>
                <td data-label="How">{SOURCE[r.source] ?? r.source}</td><td data-label="Changed">{formatDateTime(r.changedAt)}</td>
                <td data-label="Actions"><button type="button" className="btn btn-small" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>{t('consentRegister.history')}</button>{open === r.id && <History id={r.id} />}</td>
              </tr>))}</tbody>
          </table>
        </div>
      ))}
      <div className="pager"><span>{d?.total ?? 0}{' '}{t('consentRegister.consentSPageOf', { page: page ?? '' })}{' '}{pages}</span>
        <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('consentRegister.previous')}</button><button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('consentRegister.next')}</button></div>
    </section>
  );
}
