import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { ess } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import FormSummary from './FormSummary.jsx';
import { readAt } from './hrAddress.js';
import './hr-pages.css';

// Profile Change Request (HR, part 07.09, FR-01): an employee asks for a change of their own contact details; it is the change document of part 07.01 (approved by HR, the bank and statutory details by the HR manager) and takes effect
// only when approved. The list shows my requests and where each stands.
// P230: what is wrong is said in a summary at the top before anything is sent (each line moves to its field) and the values typed are kept, as they are when the server refuses; sending shows it is
// working and cannot be pressed twice; the requests read are dated in India time; 44 px targets; the texts in en, hi and te.
const IDS = { mobile: 'pc-f-mobile', email: 'pc-f-email', reason: 'pc-f-reason', changes: 'pc-f-mobile' };
/** What is wrong with a change request before it is sent: a new mobile (10 digits, from 6 to 9) or e-mail or both, each in its shape, and a reason of at least 5 characters. Returns { field: code }. */
export function checkProfile(v) {
  const out = {};
  const mobile = (v.mobile ?? '').trim(); const email = (v.email ?? '').trim();
  if (!mobile && !email) out.changes = 'nothing';
  if (mobile && !/^[6-9]\d{9}$/.test(mobile)) out.mobile = 'mobile';
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) out.email = 'email';
  if ((v.reason ?? '').trim().length < 5) out.reason = 'reason';
  return out;
}
const TONE = { PENDING: 'IN_REVIEW', SCHEDULED: 'AT_RISK', APPLIED: 'APPROVED', REJECTED: 'REJECTED', RETURNED: 'RETURNED', CANCELLED: 'CANCELLED' };
export default function ProfileChangePage() {
  const t = useT('ess');
  usePageTitle(t('profile.title'));
  const qc = useQueryClient();
  const [v, setV] = useState({ mobile: '', email: '', reason: '' });
  const [error, setError] = useState(null); const [note, setNote] = useState(null); const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ['ess', 'profile-changes'], queryFn: ess.profileChanges, retry: false });
  const labels = { mobile: t('profile.mobile'), email: t('profile.email'), reason: t('profile.reason'), changes: t('profile.whatChanges') };
  const send = async () => {
    if (busy) return;
    setNote(null);
    const local = checkProfile(v);
    if (Object.keys(local).length) { setError({ form: t('profile.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`profile.check.${m}`)])) }); return; }
    setBusy(true); setError(null);
    const changes = {}; if (v.mobile.trim()) changes.mobile = v.mobile.trim(); if (v.email.trim()) changes.email = v.email.trim();
    try { await ess.amendMine({ type: 'PROFILE', changes, reason: v.reason.trim() }); setNote(t('profile.sent')); setV({ mobile: '', email: '', reason: '' }); qc.invalidateQueries({ queryKey: ['ess'] }); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  return (
    <section aria-labelledby="pc-title" data-testid="profile-change" className="hr-cls hr-workspace">
      <PageHeader id="pc-title" title={t('profile.title')} subtitle={t('profile.intro')} />
      <div data-testid="pc-error"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? 'pc-f-mobile', labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('profile.correlationId')} testid="pc-summary" /></div>
      {note && <p className="mdm-banner" role="status" data-testid="pc-note">{note}</p>}
      <form className="mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); send(); }}>
        <Field label={t('profile.mobile')} name="mobile" error={error}><input id="pc-f-mobile" inputMode="numeric" autoComplete="tel" maxLength={10} value={v.mobile} onChange={(e) => setV({ ...v, mobile: e.target.value.replace(/\D/g, '') })} data-testid="pc-mobile" /></Field>
        <Field label={t('profile.email')} name="email" error={error}><input id="pc-f-email" type="email" autoComplete="email" maxLength={120} value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} data-testid="pc-email" /></Field>
        <Field label={t('profile.reason')} name="reason" error={error}><textarea id="pc-f-reason" rows="2" maxLength={500} value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} data-testid="pc-reason" /></Field>
        <ActionBar><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="pc-send"><Truncate text={busy ? t('profile.sending') : t('profile.send')} /></button></ActionBar>
      </form>
      <h2><Truncate text={t('profile.mine')} lines={2} /></h2>
      {q.data && <p className="muted small hr-asof" data-testid="pc-asof">{t('profile.readAt', { n: q.data.length, ...readAt(q.dataUpdatedAt) })}</p>}
      {q.isPending ? <Skeleton label={t('profile.mine')} rows={2} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.data.length === 0 ? <div data-testid="pc-none"><EmptyState compact title={t('profile.none')} /></div> : (
        <ul className="mdm-list" data-testid="pc-list">{q.data.map((c) => <li key={c.id} data-status={c.status} data-testid="pc-item">{t(`profile.type.${c.type}`)} · {c.effectiveDate} · <StatusBadge status={TONE[c.status] ?? 'IN_REVIEW'} label={TONE[c.status] ? t(`profile.st.${c.status}`) : c.status} /> {Object.entries(c.summary ?? {}).map(([k, x]) => `${labels[k] ?? k}: ${x}`).join('; ')}</li>)}</ul>
      )}
      <p className="small hr-links"><Link to="/my-hr"><Truncate text={t('home.title')} /></Link></p>
    </section>
  );
}
