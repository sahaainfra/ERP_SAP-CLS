import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from '../core/api/index.js';
import { navigateTo } from '../core/pages/ui.jsx';
import ListReport from '../../platform/list/ListReport.jsx';
import { api } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './portal.css';
import { useT } from '../../platform/i18n/index.js';

function ErrorNotice({ error }) {
  const t = useT('portal');
  return error && <p role="alert">{error.message}{error.correlationId && <>{' '}{t('admin.reference', { correlationId: error.correlationId ?? '' })}</>}</p>;
}

export function InvitePage() {
  const t = useT('portal');
  const [error, setError] = useState(null);
  const [invitation, setInvitation] = useState(null);
  const [source, setSource] = useState('partner');
  const [pending, setPending] = useState(false);

  async function invite(event) {
    event.preventDefault();
    const { partnerId, contactId, stakeholderId, portalType } = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError(null);
    setInvitation(null);
    try {
      const response = await api.post('/portal/admin/invitations', {
        ...(source === 'stakeholder' ? { stakeholderId: Number(stakeholderId) } : { partnerId: Number(partnerId), contactId: Number(contactId) }), portalType,
      });
      setInvitation(response.data);
    } catch (err) {
      setError(err);
    } finally {
      setPending(false);
    }
  }

  return <>
    <PageHeader title={t('admin.invitePortalUser')} />
    <Card title={t('admin.partnerContact')}>
      <ErrorNotice error={error} />
      <form className="portal-form" onSubmit={invite}>
        <label>{t('admin.recordType')}<select value={source} onChange={(event) => setSource(event.target.value)}>
          <option value="partner">{t('admin.partnerContact')}</option><option value="stakeholder">{t('admin.projectStakeholder')}</option>
        </select></label>
        {source === 'stakeholder' ? <label>{t('admin.stakeholderId')}<input name="stakeholderId" type="number" inputMode="numeric" min="1" required /></label> : <>
          <label>{t('admin.partnerId')}<input name="partnerId" type="number" inputMode="numeric" min="1" required /></label>
          <label>{t('admin.contactId')}<input name="contactId" type="number" inputMode="numeric" min="1" required /></label>
        </>}
        <label>{t('admin.portalRole')}<select name="portalType" key={source}>
          {source === 'partner' && <><option value="X-SUP">{t('admin.supplier')}</option><option value="X-SUB">{t('admin.subcontractor')}</option></>}
          <option value="X-CLI">{t('admin.client')}</option><option value="X-CON">{t('admin.consultant')}</option>
        </select></label>
        <button className="btn btn-primary" disabled={pending}>{t('admin.createInvitation')}</button>
      </form>
      {invitation && <div role="status">
        <p>{t('admin.sendThisSingleUse')}</p>
        <output className="portal-reference">{`${location.origin}/portal#invite=${invitation.token}`}</output>
      </div>}
    </Card>
  </>;
}

function AccountActions({ row }) {
  const t = useT('portal');
  const base = `/portal/admin/accounts/${row.id}`;
  const [error, setError] = useState(null);
  const [requests, setRequests] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');

  async function run(action) {
    setBusy(true);
    setError(null);
    setResult('');
    try {
      await action();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  function submit(event, action) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    void run(async () => {
      await action(fields);
      form.reset();
    });
  }

  return <details>
    <summary>{t('admin.documentsNoticesAndRequests')}</summary>
    <ErrorNotice error={error} />
    {result && <p role="status">{result}</p>}
    <form className="portal-form" onSubmit={(event) => submit(event, async ({ versionId }) => {
      await api.post(`${base}/shares`, { versionId: Number(versionId) });
      setResult('Document shared.');
    })}>
      <label>{t('admin.issuedRevisionId')}<input name="versionId" type="number" min="1" required /></label>
      <button className="btn" disabled={busy}>{t('admin.shareDocument')}</button>
    </form>
    <form className="portal-form" onSubmit={(event) => submit(event, async (fields) => {
      await api.post(`${base}/notices`, fields);
      setResult('Notice sent.');
    })}>
      <label>{t('admin.subject')}<input name="subject" required minLength={3} maxLength={120} /></label>
      <label>{t('admin.notice')}<textarea name="body" required minLength={5} maxLength={1500} /></label>
      <button className="btn" disabled={busy}>{t('admin.sendNotice')}</button>
    </form>
    <button className="btn" disabled={busy} type="button" onClick={() => run(async () => {
      setRequests((await api.get(`${base}/requests`)).data);
    })}>{t('admin.loadProfileRequests')}</button>
    {requests?.length === 0 && <p>{t('admin.noProfileRequestsFor')}</p>}
    {requests?.map((item) => <article key={item.id} className="portal-item">
      <h3>{item.subject}</h3><p>{item.body}</p><p>{item.status}</p>
      {item.status === 'REQUESTED' && <form className="portal-form" onSubmit={(event) => submit(event, async ({ response }) => {
        await api.post(`${base}/requests/${item.id}/close`, { version: item.version, response });
        setRequests((await api.get(`${base}/requests`)).data);
        setResult('Request closed and response sent.');
      })}>
        <label>{t('admin.response')}<textarea name="response" required minLength={5} maxLength={1500} /></label>
        <button className="btn" disabled={busy}>{t('admin.closeRequestAndNotify')}</button>
      </form>}
    </article>)}
  </details>;
}

export function AccountsPage() {
  const t = useT('portal');
  const session = useSession();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const endpoint = '/portal/admin/accounts';
  const canManage = session.data?.permissions?.includes('portal.account.manage');
  const canInvite = session.data?.permissions?.includes('portal.account.invite');

  async function revoke() {
    setBusy(true);
    setError(null);
    try {
      await api.post(`${endpoint}/${selected.id}/revoke`, { version: selected.version });
      setSelected(null);
      await queryClient.invalidateQueries({ queryKey: ['list', endpoint] });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return <section>
    <PageHeader title={t('admin.portalUsers')} srOnly />
    <ListReport listCode="portal.accounts" endpoint={endpoint} title={t('admin.portalUsers')} session={session.data}
      cardFields={['account', 'role', 'status', 'createdAt']} statusKey="status" dateKey="createdAt"
      newAction={canInvite ? { label: 'Invite portal user', onClick: () => navigateTo('/admin/portal-invite') } : undefined}
      rowActions={canManage ? (row) => [{ label: 'Manage account', onSelect: () => { setError(null); setSelected(row); } }] : undefined}
      bulkActions={[{ id: 'revoke', label: 'Revoke access', permission: 'portal.account.manage',
        confirm: (count) => `Revoke invitations and sessions for the ${count} selected accounts?`,
        run: (ids) => api.post(`${endpoint}/revoke`, { ids }).then((response) => response.data) }]}
      empty={{ title: 'No portal users yet', text: 'Accounts appear here after a partner contact or stakeholder is invited.' }}
    />
    {selected && <Card title={t('admin.manageAccount')} subtitle={selected.role}>
      <p className="portal-reference">{selected.account}</p>
      <ErrorNotice error={error} />
      {selected.status === 'ACTIVE' && <AccountActions row={selected} />}
      {selected.status !== 'REVOKED' && <button className="btn" type="button" disabled={busy} onClick={revoke}>{t('admin.revokeAccess')}</button>}
      <button className="btn" type="button" onClick={() => setSelected(null)}>{t('admin.close')}</button>
    </Card>}
  </section>;
}
