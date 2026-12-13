import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '../core/api/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../site/parts.jsx';
import { AskPanel, GlError, useGlRunner } from '../fin/JournalsPage.jsx';
import { FormErrors, check } from '../fin/masterParts.jsx';
import { ID, summary } from '../fin/pageParts.jsx';
import ListReport from '../../platform/list/ListReport.jsx';
import { DraftBanner } from '../../platform/forms/layout.jsx';
import { useDraft } from '../../platform/forms/useDraft.js';
import { api } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './portal.css';
import { useT } from '../../platform/i18n/index.js';

function ErrorNotice({ error }) {
  const t = useT('portal');
  return error && <p role="alert">{error.message}{error.correlationId && <>{' '}{t('admin.reference', { correlationId: error.correlationId ?? '' })}</>}</p>;
}

// P701: the invitation is a form: every field checked as the server checks it, the problems in a summary that takes the focus and at their
// fields, the server's refusals (no such contact, a current account or invitation already, a field the server rejects) at the field or in the
// summary, and what was typed kept after any of them. The form is kept as a server draft while it is filled in (the draft holds the ids, never the
// link). The single-use link is shown once, with its account number and the way to the portal users list; nothing is sent from the page.
const SOURCES = { partner: ['X-SUP', 'X-SUB', 'X-CLI', 'X-CON'], stakeholder: ['X-CLI', 'X-CON'] };
const EMPTY_INVITE = { source: 'partner', partnerId: '', contactId: '', stakeholderId: '', portalType: 'X-SUP' };
export function InvitePage() {
  const t = useT('portal'); const tf = useT('fin'); const session = useSession(); usePageTitle(t('admin.invitePortalUser'));
  const may = Boolean(session.data?.permissions?.includes('portal.account.invite'));
  const { error, setError, busy, run } = useGlRunner();
  const [f, setF] = useState(EMPTY_INVITE); const [dirty, setDirty] = useState(false); const [invitation, setInvitation] = useState(null);
  const draft = useDraft({ formCode: 'portal.invitation', values: f, dirty, enabled: may, title: t('admin.invitePortalUser') });
  const set = (k, v) => { setDirty(true); setF((s) => ({ ...s, [k]: v })); };
  const setSource = (source) => { setDirty(true); setF((s) => ({ ...s, source, portalType: SOURCES[source].includes(s.portalType) ? s.portalType : SOURCES[source][0] })); };
  const resume = () => { const saved = draft.resume(); if (saved) { setF({ ...EMPTY_INVITE, ...saved, source: SOURCES[saved.source] ? saved.source : 'partner' }); setDirty(true); setError(null); setInvitation(null); } };
  const stake = f.source === 'stakeholder';
  const labels = { partnerId: t('admin.partnerId'), contactId: t('admin.contactId'), stakeholderId: t('admin.stakeholderId'), portalType: t('admin.portalRole') };
  const invite = async (event) => {
    event.preventDefault(); setInvitation(null);
    const bad = (v) => !ID.test(String(v).trim());
    const problems = stake ? { stakeholderId: bad(f.stakeholderId) && t('admin.v.stakeholderId') } : { partnerId: bad(f.partnerId) && t('admin.v.partnerId'), contactId: bad(f.contactId) && t('admin.v.contactId') };
    problems.portalType = !SOURCES[f.source].includes(f.portalType) && t('admin.v.portalRole');
    if (!check(setError, problems, summary(tf))) return;
    const body = stake ? { stakeholderId: Number(f.stakeholderId), portalType: f.portalType } : { partnerId: Number(f.partnerId), contactId: Number(f.contactId), portalType: f.portalType };
    const made = await run(() => api.post('/portal/admin/invitations', body));
    if (made) { setInvitation(made.data); setF(EMPTY_INVITE); setDirty(false); await draft.discard(); return; }
  };
  // the server's refusals put where they belong: no such contact or stakeholder at the ids, a current account or invitation in the summary
  // (a 404 also answers when the portal is not open to the company: that one keeps the server's message and points at no field)
  const noMatch = error?.status === 404 && !error.fields && /matches/i.test(error.form ?? '');
  const shown = noMatch ? { ...error, form: t('admin.e.noContact'), fields: stake ? { stakeholderId: t('admin.e.noContact') } : { contactId: t('admin.e.noContact') } }
    : error?.status === 409 ? { ...error, form: t('admin.e.current') } : error;
  const link = invitation && `${window.location.origin}/portal#invite=${invitation.token}`;
  return <section className="fin-page fin-masters" aria-labelledby="pi-h" data-testid="pi-page">
    <PageHeader id="pi-h" title={t('admin.invitePortalUser')} subtitle={t('admin.inviteLead')} actions={<Link to="/admin/portal-users" className="btn" data-testid="pi-users">{t('admin.portalUsers')}</Link>} />
    <DraftBanner draft={draft} onResume={resume} onDiscard={draft.discard} />
    {invitation && <Card title={t('admin.invitationMade')}><div role="status" data-testid="pi-done">
      <p>{t('admin.invitationFor', { account: invitation.account })} {t('admin.sendThisSingleUse')}</p>
      <output className="portal-reference" data-testid="pi-link">{link}</output>
      <div className="actions-row"><Link to={`/admin/portal-users?account=${encodeURIComponent(invitation.account)}`} className="btn" data-testid="pi-open">{t('admin.openAccount')}</Link><button type="button" className="btn" onClick={() => setInvitation(null)} data-testid="pi-another">{t('admin.inviteAnother')}</button></div>
    </div></Card>}
    {!invitation && <Card title={stake ? t('admin.projectStakeholder') : t('admin.partnerContact')}>
      <form className="portal-form" id="pi-form" onSubmit={invite} onBlur={draft.onBlur} noValidate aria-labelledby="pi-h" data-testid="pi-form">
        <FormErrors error={shown} labels={labels} testid="pi-errors" action={error?.status === 409 ? <Link to="/admin/portal-users" className="btn" data-testid="pi-find">{t('admin.findAccount')}</Link> : null} />
        <Field label={t('admin.recordType')} name="source"><select name="source" value={f.source} onChange={(e) => setSource(e.target.value)} data-testid="pi-source">
          <option value="partner">{t('admin.partnerContact')}</option><option value="stakeholder">{t('admin.projectStakeholder')}</option>
        </select></Field>
        {stake
          ? <Field label={t('admin.stakeholderId')} name="stakeholderId" error={shown} hint={t('admin.u.stakeholderId')}><input name="stakeholderId" inputMode="numeric" autoComplete="off" value={f.stakeholderId} onChange={(e) => set('stakeholderId', e.target.value)} data-testid="pi-stakeholder" /></Field>
          : <><Field label={t('admin.partnerId')} name="partnerId" error={shown} hint={t('admin.u.partnerId')}><input name="partnerId" inputMode="numeric" autoComplete="off" value={f.partnerId} onChange={(e) => set('partnerId', e.target.value)} data-testid="pi-partner" /></Field>
            <Field label={t('admin.contactId')} name="contactId" error={shown} hint={t('admin.u.contactId')}><input name="contactId" inputMode="numeric" autoComplete="off" value={f.contactId} onChange={(e) => set('contactId', e.target.value)} data-testid="pi-contact" /></Field></>}
        <Field label={t('admin.portalRole')} name="portalType" error={shown} hint={stake ? t('admin.u.roleStakeholder') : t('admin.u.rolePartner')}><select name="portalType" value={f.portalType} onChange={(e) => set('portalType', e.target.value)} data-testid="pi-role">
          {SOURCES[f.source].map((r) => <option key={r} value={r}>{roleOf(t, r)}</option>)}
        </select></Field>
        <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="pi-save">{busy ? t('admin.sending') : t('admin.createInvitation')}</button></div>
      </form>
    </Card>}
  </section>;
}

// P700: the portal users are a list report whose search, filters, sort and page follow the address; Manage opens the account in the address (`?account=`)
// above the list, so Back closes it and the list is as it was. Every text is in the catalogue. Revoking asks on the page first and a change made by
// someone else meanwhile offers to reload; the account's forms check what the server checks, say it in a summary and at the field, the server's messages
// too, and keep what was typed after a refusal. The list's export (the shared list export, audited by the server) is offered only with its grant.
const ROLE_KEY = { 'X-SUP': 'admin.supplier', 'X-SUB': 'admin.subcontractor', 'X-CLI': 'admin.client', 'X-CON': 'admin.consultant' };
const roleOf = (t, role) => (ROLE_KEY[role] ? t(ROLE_KEY[role]) : role);
const withAccount = (account) => { const p = new URLSearchParams(window.location.search); if (account) p.set('account', account); else p.delete('account'); const s = p.toString(); return `${window.location.pathname}${s ? `?${s}` : ''}`; };

function ShareForm({ base, t }) {
  const tf = useT('fin'); const { error, setError, note, busy, run } = useGlRunner(); const [versionId, setVersionId] = useState('');
  const go = (e) => { e.preventDefault(); if (!check(setError, { versionId: !ID.test(versionId.trim()) && t('admin.v.versionId') }, summary(tf))) return; run(() => api.post(`${base}/shares`, { versionId: Number(versionId) }), t('admin.shared')).then((x) => x && setVersionId('')); };
  return (<form className="portal-form" onSubmit={go} noValidate aria-labelledby="pu-share-h" data-testid="pu-share"><h3 id="pu-share-h">{t('admin.shareDocument')}</h3>
    <FormErrors error={error} labels={{ versionId: t('admin.issuedRevisionId') }} testid="pu-share-errors" />{note && <p role="status" data-testid="pu-share-note">{note}</p>}
    <Field label={t('admin.issuedRevisionId')} name="versionId" error={error} hint={t('admin.u.versionId')}><input name="versionId" inputMode="numeric" value={versionId} onChange={(e) => setVersionId(e.target.value)} data-testid="pu-version" /></Field>
    <button type="submit" className="btn" disabled={busy} aria-busy={busy || undefined} data-testid="pu-share-btn">{busy ? t('admin.sending') : t('admin.shareDocument')}</button></form>);
}

function NoticeForm({ base, t }) {
  const tf = useT('fin'); const { error, setError, note, busy, run } = useGlRunner(); const [f, setF] = useState({ subject: '', body: '' });
  const go = (e) => {
    e.preventDefault();
    if (!check(setError, { subject: f.subject.trim().length < 3 && t('admin.v.subject'), body: f.body.trim().length < 5 && t('admin.v.body') }, summary(tf))) return;
    run(() => api.post(`${base}/notices`, { subject: f.subject.trim(), body: f.body.trim() }), t('admin.noticeSent')).then((x) => x && setF({ subject: '', body: '' }));
  };
  return (<form className="portal-form" onSubmit={go} noValidate aria-labelledby="pu-notice-h" data-testid="pu-notice"><h3 id="pu-notice-h">{t('admin.sendNotice')}</h3>
    <FormErrors error={error} labels={{ subject: t('admin.subject'), body: t('admin.notice') }} testid="pu-notice-errors" />{note && <p role="status" data-testid="pu-notice-note">{note}</p>}
    <Field label={t('admin.subject')} name="subject" error={error} hint={t('admin.u.subject')}><input name="subject" maxLength={120} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} data-testid="pu-subject" /></Field>
    <Field label={t('admin.notice')} name="body" error={error} hint={t('admin.u.body')}><textarea name="body" maxLength={1500} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} data-testid="pu-body" /></Field>
    <button type="submit" className="btn" disabled={busy} aria-busy={busy || undefined} data-testid="pu-notice-btn">{busy ? t('admin.sending') : t('admin.sendNotice')}</button></form>);
}

function CloseRequest({ base, item, t, onDone }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner(); const [response, setResponse] = useState('');
  const go = (e) => { e.preventDefault(); if (!check(setError, { response: response.trim().length < 5 && t('admin.v.response') }, summary(tf))) return; run(() => api.post(`${base}/requests/${item.id}/close`, { version: item.version, response: response.trim() })).then((x) => x && onDone(t('admin.requestClosed'))); };
  return (<form className="portal-form" onSubmit={go} noValidate aria-label={t('admin.closeRequestAndNotify')} data-testid={`pu-close-${item.id}`}>
    <FormErrors error={error} labels={{ response: t('admin.response') }} testid={`pu-close-errors-${item.id}`} action={error?.status === 409 ? <button type="button" className="btn" onClick={() => { setError(null); onDone(null); }}>{t('admin.reload')}</button> : null} />
    <Field label={t('admin.response')} name="response" error={error} hint={t('admin.u.body')}><textarea name="response" maxLength={1500} value={response} onChange={(e) => setResponse(e.target.value)} data-testid={`pu-response-${item.id}`} /></Field>
    <button type="submit" className="btn" disabled={busy} aria-busy={busy || undefined}>{busy ? t('admin.sending') : t('admin.closeRequestAndNotify')}</button></form>);
}

function AccountActions({ row }) {
  const t = useT('portal');
  const base = `/portal/admin/accounts/${row.id}`;
  const [load, setLoad] = useState(false); const [note, setNote] = useState(null);
  const rq = useQuery({ queryKey: ['list', 'portal-requests', row.id], queryFn: async () => (await api.get(`${base}/requests`)).data, enabled: load, retry: false });
  return <details data-testid="pu-actions">
    <summary>{t('admin.documentsNoticesAndRequests')}</summary>
    <ShareForm base={base} t={t} />
    <NoticeForm base={base} t={t} />
    <h3>{t('admin.profileRequests')}</h3>
    {note && <p role="status" data-testid="pu-request-note">{note}</p>}
    {!load ? <button className="btn" type="button" onClick={() => setLoad(true)} data-testid="pu-load-requests">{t('admin.loadProfileRequests')}</button>
      : rq.isPending ? <p className="muted">{t('admin.loading')}</p> : rq.isError ? <ErrorNotice error={rq.error} /> : rq.data.length === 0 ? <p>{t('admin.noProfileRequestsFor')}</p>
        : rq.data.map((item) => <article key={item.id} className="portal-item" data-testid={`pu-request-${item.id}`}>
          <h4>{item.subject}</h4><p>{item.body}</p><p>{t(`admin.rs.${item.status}`)}</p>
          {item.status === 'REQUESTED' && <CloseRequest base={base} item={item} t={t} onDone={(said) => { setNote(said); rq.refetch(); }} />}
        </article>)}
  </details>;
}

/** The account opened from the list (`?account=`), found again by its reference so a reload or a shared link opens it too. */
function Account({ docNo, canManage, t }) {
  const q = useQuery({ queryKey: ['list', '/portal/admin/accounts', 'one', docNo], queryFn: async () => ((await api.get(`/portal/admin/accounts?q=${encodeURIComponent(docNo)}&pageSize=25`)).data ?? []).find((a) => a.account === docNo) ?? null, retry: false });
  const { error, setError, note, busy, run } = useGlRunner(); const [asking, setAsking] = useState(false); const close = () => navigateTo(withAccount(null));
  if (q.isPending) return <p className="muted" data-testid="pu-account-loading">{t('admin.loading')}</p>;
  if (q.isError) return <ErrorNotice error={q.error} />;
  const a = q.data;
  if (!a) return <Card title={t('admin.accountMissing')}><p data-testid="pu-missing">{t('admin.accountMissingBody', { account: docNo })}</p><button className="btn" type="button" onClick={close}>{t('admin.backToList')}</button></Card>;
  return <Card title={t('admin.manageAccount')} subtitle={`${roleOf(t, a.role)} · ${t(`admin.st.${a.status}`)}`}>
    <div data-testid="pu-account" data-status={a.status}>
      <p className="portal-reference">{a.account}</p>
      {note && <p role="status" data-testid="pu-note">{note}</p>}
      <GlError error={asking ? null : error} id="pu-error" />
      {error?.status === 409 && !asking && <button className="btn" type="button" onClick={() => { setError(null); q.refetch(); }} data-testid="pu-reload">{t('admin.reload')}</button>}
      {!canManage && <p className="muted" data-testid="pu-readonly">{t('admin.readOnly')}</p>}
      {canManage && a.status === 'ACTIVE' && <AccountActions row={a} />}
      {canManage && a.status === 'INVITED' && <p className="muted">{t('admin.invitedNote')}</p>}
      {asking && <AskPanel title={t('admin.revokeOf', { account: a.account })} question={t('admin.revokeQuestion')} confirm={t('admin.revokeAccess')} busy={busy} serverError={error} testid="pu-revoke-ask" onClose={() => setAsking(false)}
        onConfirm={() => run(() => api.post(`/portal/admin/accounts/${a.id}/revoke`, { version: a.version }), t('admin.revoked')).then((x) => { setAsking(false); if (x) q.refetch(); })} />}
      <div className="actions-row">
        {canManage && a.status !== 'REVOKED' && !asking && <button className="btn" type="button" disabled={busy} onClick={() => setAsking(true)} data-testid="pu-revoke">{t('admin.revokeAccess')}</button>}
        <button className="btn" type="button" onClick={close} data-testid="pu-close">{t('admin.close')}</button>
      </div>
    </div>
  </Card>;
}

export function AccountsPage() {
  // the account's forms read the finance texts: loaded with the list, so opening an account does not suspend the page
  useT('fin');
  const t = useT('portal');
  const session = useSession();
  const sp = useSearch(); const docNo = sp.get('account');
  const endpoint = '/portal/admin/accounts';
  const canManage = session.data?.permissions?.includes('portal.account.manage');
  const canInvite = session.data?.permissions?.includes('portal.account.invite');
  usePageTitle(t('admin.portalUsers'));

  return <section className="fin-page fin-masters" data-testid="pu-page">
    <PageHeader title={t('admin.portalUsers')} srOnly />
    {docNo && <Account key={docNo} docNo={docNo} canManage={canManage} t={t} />}
    <ListReport listCode="portal.accounts" endpoint={endpoint} exportPermission="portal.account.export" title={t('admin.portalUsers')} session={session.data} address
      cardFields={['account', 'role', 'status', 'createdAt']} statusKey="status" dateKey="createdAt"
      newAction={canInvite ? { label: t('admin.invitePortalUser'), onClick: () => navigateTo('/admin/portal-invite') } : undefined}
      rowActions={(row) => [{ label: canManage ? t('admin.manageAccount') : t('admin.viewAccount'), onSelect: () => navigateTo(withAccount(row.account)) }]}
      bulkActions={[{ id: 'revoke', label: t('admin.revokeAccess'), permission: 'portal.account.manage',
        confirm: (count) => t('admin.revokeConfirm', { count }),
        run: (ids) => api.post(`${endpoint}/revoke`, { ids }).then((response) => response.data) }]}
      empty={{ title: t('admin.noUsers'), text: t('admin.noUsersBody') }}
    />
  </section>;
}
