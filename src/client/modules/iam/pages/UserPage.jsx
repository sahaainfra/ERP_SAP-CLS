import QueryState from '../components/QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import { iamLabel } from '../labels.js';
import PlainTable from '../../../platform/list/TableTools.jsx';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import '../iam.css';
import { useRef, useState } from 'react';
import { api } from '../../../platform/api/index.js';
import { formatDateTime } from '../../../platform/format.js';
import { Field, FormDialog, Link, Pager, can, errorInfo, usePageTitle } from '../../core/pages/ui.jsx';
import { FieldInput, readForm } from '../components/OrgList.jsx';
import { CHANNELS, USER_FIELDS, UserStatusChip, roleLabel, typeLabel } from '../components/userCommon.jsx';
import {
  useDeactivateUser, useDeactivationCheck, useInviteUser, useReactivateUser, useRequestRoles, useRevokeInvitation, useRevokeRoles, useSuspendUser, useUpdateUser, useUser, useUserLoginEvents, useUserRoles, useUserSessions,
  useUserTimeline, useUsers,
} from '../api/users.js';
import { useQueryClient } from '@tanstack/react-query';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../../platform/design/Kpi.jsx';
import { useT, translate } from '../../../platform/i18n/index.js';

function invitationText(t, invitation) {
  const { status, channel, sentTo, expiresAt, sentAt, delivered } = invitation;
  const key = { PENDING: 'labels.pending', ACCEPTED: 'detail.inviteAccepted', EXPIRED: 'detail.inviteExpired', REVOKED: 'detail.inviteRevoked', WITHDRAWN: 'meta.withdrawn' }[status];
  return t('detail.invitationLine', {
    status: (key ? t(key) : status).toLowerCase(),
    channel,
    recipient: sentTo,
    time: status === 'PENDING' ? t('detail.expiresAt', { date: formatDateTime(expiresAt) }) : t('detail.sentAt', { date: formatDateTime(sentAt) }),
    failure: delivered ? '' : t('feedback.failed'),
  });
}

const TABS = [['details', 'Details'], ['assignments', 'Assignments'], ['sessions', 'Sessions'], ['history', 'Login history'], ['approvals', 'Approvals'], ['timeline', 'Timeline']];
const REQUEST_STATUS = { SUBMITTED: 'Waiting', APPROVED: 'Approved', REJECTED: 'Rejected', RETURNED: 'Returned', CANCELLED: 'Withdrawn' };
const REQUEST_CHIP = { SUBMITTED: 'chip-not_applicable', APPROVED: 'chip-pass', REJECTED: 'chip-fail', RETURNED: 'chip-fail', CANCELLED: 'chip-never' };
const RESULT = { success: 'Signed in', failure: 'Wrong details', locked: 'Locked', suspicious: 'Unusual sign-in', mfa_failed: 'Wrong second-step code', mfa_required: 'Second step asked', logout: 'Signed out', forced_logout: 'Signed out by an administrator', refresh_reuse: 'Session ended (token reuse)', password_changed: 'Password changed', password_reset: 'Password reset', pin_failed: 'Wrong PIN' };
const ACTIONS = {
  create: 'Account created', update: 'Details changed', invited: 'Invitation sent', invitation_resent: 'Invitation sent again', invitation_revoked: 'Invitation withdrawn', invitation_accepted: 'Invitation accepted',
  suspend: 'Suspended', reactivate: 'Reactivated', deactivate: 'Deactivated', roles_granted: 'Roles granted after approval', roles_revoked: 'Roles taken away', profile_update: 'Profile changed',
  forced_sign_out_all: 'All sessions ended by an administrator', unlocked: 'Sign-in lock cleared', import: 'Imported',
};

const dl = (t, rows) => (
  <dl className="facts">
    {rows.map(([k, v]) => <div key={k}><dt>{iamLabel(t, k)}</dt><dd>{v || <span className="muted">{translate('iam', 'user.notSet')}</span>}</dd></div>)}
  </dl>
);

/** One person: header with the actions their state and your role allow, and the tabs. */
export default function UserPage({ id, session, onBack }) {
  const t = useT('iam');
  const q = useUser(id);
  const u = q.data;
  usePageTitle(u ? u.displayName : t('user.user'));
  const manage = can(session, 'iam.user.manage');
  const suspend = can(session, 'iam.user.suspend');
  const [tab, setTab] = useState('details');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);
  const [which, setWhich] = useState('');
  const [reasonKind, setReasonKind] = useState('suspend');
  const editDialog = useRef(null);
  const inviteDialog = useRef(null);
  const reasonDialog = useRef(null);
  const roleDialog = useRef(null);
  const revokeDialog = useRef(null);
  const deactivateDialog = useRef(null);
  const signOutDialog = useRef(null);
  const update = useUpdateUser();
  const invite = useInviteUser();
  const withdraw = useRevokeInvitation();
  const suspendU = useSuspendUser();
  const reactivate = useReactivateUser();
  const deactivate = useDeactivateUser();
  const requestRoles = useRequestRoles();
  const revokeRoles = useRevokeRoles();
  const qc = useQueryClient();
  const open = (ref, name) => { setError(null); setWhich(name); ref.current?.showModal(); };
  const saveNotice = (m) => setNotice(m);

  const lifecycle = u?.status;
  const canRole = manage && u && ['INVITED', 'ONBOARDING', 'ACTIVE'].includes(lifecycle);
  const canInvite = manage && lifecycle === 'INVITED' && u.userType !== 'SERVICE_ACCOUNT';

  return (
    <section className="iam-page" aria-labelledby="page-title">
      <nav aria-label={t('user.breadcrumb')} className="breadcrumb"><a href="#back" onClick={(e) => { e.preventDefault(); onBack(); }}>{t('user.administrationUsers')}</a> &rsaquo; {u?.displayName ?? '...'}</nav>
      <QueryState query={q} what={t('query.thisUser')} permission="iam.user.view" />
      {u && (
        <>
          <div className="page-head">
            <div>
              <PageHeader id="page-title" title={u.displayName} subtitle={<>{u.username} · <UserStatusChip status={u.status} /> · {iamLabel(t, typeLabel(u.userType))}{u.statusReason ? ` · ${u.statusReason}` : ''}</>} />
            </div>
            <div className="actions">
              <button type="button" className="btn" onClick={onBack}><Truncate text={t('user.backToTheList')} /></button>
              <button type="button" className="btn" onClick={() => q.refetch()} disabled={q.isFetching}><Truncate text={q.isFetching ? t('user.refreshing') : t('user.refresh')} /></button>
              {manage && lifecycle !== 'DEACTIVATED' && <button type="button" className="btn" onClick={() => open(editDialog, 'edit')}><Truncate text={t('user.editDetails')} /></button>}
              {canInvite && <button type="button" className="btn btn-primary" onClick={() => open(inviteDialog, 'invite')}><Truncate text={u.invitation ? t('user.sendTheInvitationAgain') : t('user.sendAnInvitation')} /></button>}
              {canInvite && u.invitation?.status === 'PENDING' && <button type="button" className="btn" onClick={async () => { try { await withdraw.mutateAsync(u.id); saveNotice(t('feedback.withdrawn')); } catch (err) { saveNotice(errorInfo(err).form); } }}><Truncate text={t('user.withdrawTheInvitation')} /></button>}
              {canRole && <button type="button" className="btn" onClick={() => open(roleDialog, 'roles')}><Truncate text={t('user.requestARole')} /></button>}
              {suspend && ['ACTIVE', 'ONBOARDING'].includes(lifecycle) && <button type="button" className="btn" onClick={() => { setReasonKind('suspend'); open(reasonDialog, 'reason'); }}><Truncate text={t('user.suspend')} /></button>}
              {((suspend && lifecycle === 'SUSPENDED') || (manage && lifecycle === 'DEACTIVATED')) && <button type="button" className="btn" onClick={() => { setReasonKind('reactivate'); open(reasonDialog, 'reason'); }}><Truncate text={t('user.reactivate')} /></button>}
              {manage && lifecycle !== 'DEACTIVATED' && <button type="button" className="btn" onClick={() => open(deactivateDialog, 'deactivate')}><Truncate text={t('user.deactivate')} /></button>}
            </div>
          </div>
          <p role="status" className="notice" data-testid="user-notice">{notice}</p>
          <KpiRow>
            <KpiTile value={u.roles.length} label={t('user.roles')} />
            <KpiTile value={u.liveSessions} label={t('user.liveSessions')} />
            <KpiTile value={u.mfaEnrolled ? t('user.yes') : t('user.no')} label={t('user.secondStepSetUp')} />
            <KpiTile value={u.requests.filter((r) => r.status === 'SUBMITTED').length} label={t('user.requestsWaiting')} />
          </KpiRow>
          {lifecycle === 'ONBOARDING' && <p className="notice" role="note" data-testid="onboarding-note">{t('user.thisPersonHasJoined')}</p>}

          <div role="tablist" aria-label={t('user.userSections')} className="actions">
            {TABS.map(([k, l]) => <button key={k} type="button" role="tab" id={`utab-${k}`} aria-selected={tab === k} className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => setTab(k)}><Truncate text={iamLabel(t, l)} /></button>)}
          </div>
          <div role="tabpanel" aria-labelledby={`utab-${tab}`}>
            {tab === 'details' && (
              <div className="card">
                {dl(t, [
                  ['Name', u.displayName], ['Username', u.username], ['Email', u.email], ['Mobile', u.mobile], ['Language', u.language === 'te' ? t('detail.telugu') : iamLabel(t, u.language === 'hi' ? 'Hindi' : 'English')], ['Type', iamLabel(t, typeLabel(u.userType))],
                  ['Employee code', u.employeeCode], ['Employee record', u.employeeId ? `#${u.employeeId}` : u.employeeCode ? t('feedback.employee') : ''], ['Department', u.departmentName], ['Home project', u.projectName],
                  ['Created', `${formatDateTime(u.createdAt)}${u.createdBy ? t('detail.by', { name: u.createdBy }) : ''}`], ['Last sign-in', u.lastLoginAt ? formatDateTime(u.lastLoginAt) : iamLabel(t, 'Never')],
                  ['Password set', u.hasPassword ? t('user.yes') : t('feedback.notAccepted')], ['Invitation', u.invitation ? invitationText(t, u.invitation) : ''],
                ])}
              </div>
            )}
            {tab === 'assignments' && <Assignments u={u} manage={manage} onRevoke={() => open(revokeDialog, 'revoke')} />}
            {tab === 'sessions' && <Sessions u={u} canSignOut={can(session, 'iam.security.manage')} onSignOut={() => open(signOutDialog, 'signout')} />}
            {tab === 'history' && <History id={u.id} />}
            {tab === 'approvals' && <Approvals u={u} />}
            {tab === 'timeline' && <Timeline id={u.id} />}
          </div>

          <FormDialog
            dialogRef={editDialog}
            title={t('detail.namedAction', { action: t('orgList.edit'), name: u.displayName })}
            error={error}
            busy={update.isPending}
            onSubmit={async (f) => {
              setError(null);
              try {
                await update.mutateAsync({ id: u.id, version: u.version, ...readForm(f, USER_FIELDS, { creating: false }), reason: String(f.get('reason')) });
                editDialog.current?.close();
                saveNotice(t('feedback.details'));
              } catch (err) { setError(errorInfo(err)); }
            }}
          >
            <div key={`${u.id}-${u.version}`} className="form-grid">
              {USER_FIELDS.filter((s) => !s.createOnly).map((s) => <FieldInput key={s.name} spec={s} row={u} error={error} />)}
            </div>
            <p className="muted small">{t('user.theMobileNumberShown')}{manage ? '' : " " + t('user.maskedForYourRole')}.</p>
          </FormDialog>

          <FormDialog
            dialogRef={inviteDialog}
            title={u.invitation ? t('user.sendTheInvitationAgain') : t('user.sendAnInvitation')}
            reason={false}
            submitLabel={t('labels.send')}
            error={error}
            busy={invite.isPending}
            onSubmit={async (f) => {
              setError(null);
              try {
                const out = await invite.mutateAsync({ id: u.id, ...(f.get('channel') ? { channel: f.get('channel') } : {}) });
                inviteDialog.current?.close();
                saveNotice(t('detail.sent', { channel: out.invitation.channel, to: out.invitation.sentTo, detail: out.delivered ? '' : t('feedback.connector'), expiry: formatDateTime(out.invitation.expiresAt), link: out.devLink ? t('detail.devLink', { url: out.devLink }) : '' }));
              } catch (err) { setError(errorInfo(err)); }
            }}
          >
            <p className="muted">{t('user.aNewLinkReplaces')}</p>
            <Field label={t('user.sendBy')} name="channel" error={error}>
              <select name="channel" defaultValue="">
                <option value="">{t('user.emailIfThereIs')}</option>
                {CHANNELS.map(([v, l]) => <option key={v} value={v}>{iamLabel(t, l)}</option>)}
              </select>
            </Field>
          </FormDialog>

          <FormDialog
            dialogRef={reasonDialog}
            title={reasonKind === 'suspend' ? t('detail.namedAction', { action: t('user.suspend'), name: u.displayName }) : t('detail.namedAction', { action: t('user.reactivate'), name: u.displayName })}
            submitLabel={reasonKind === 'suspend' ? 'Suspend' : 'Reactivate'}
            error={error}
            busy={suspendU.isPending || reactivate.isPending}
            onSubmit={async (f) => {
              setError(null);
              try {
                const body = { id: u.id, version: u.version, reason: String(f.get('reason')) };
                const out = reasonKind === 'suspend' ? await suspendU.mutateAsync(body) : await reactivate.mutateAsync(body);
                reasonDialog.current?.close();
                saveNotice(reasonKind === 'suspend' ? t('feedback.suspended', { displayName: u.displayName }) : t('detail.again', { name: u.displayName, status: out.status.toLowerCase() }));
              } catch (err) { setError(errorInfo(err)); }
            }}
          >
            <p className="muted">{reasonKind === 'suspend' ? t('user.everySessionEndsNow') : u.status === 'DEACTIVATED' ? t('user.thePersonReturnsWith') : t('user.thePersonCanSign')}</p>
          </FormDialog>

          <RoleDialog dialogRef={roleDialog} u={u} busy={requestRoles.isPending} error={error}
            onSubmit={async (f) => {
              setError(null);
              try {
                const out = await requestRoles.mutateAsync({ id: u.id, roles: f.getAll('roles'), reason: String(f.get('reason')) });
                roleDialog.current?.close();
                saveNotice(t('feedback.requestRole', { id: out.id, detail: out.chain.join(' then ') }));
                setTab('approvals');
              } catch (err) { setError(errorInfo(err)); }
            }}
          />

          <FormDialog
            dialogRef={revokeDialog}
            title={t('feedback.removeRoles', { displayName: u.displayName })}
            submitLabel={t('labels.takeAway')}
            error={error}
            busy={revokeRoles.isPending}
            onSubmit={async (f) => {
              setError(null);
              try {
                await revokeRoles.mutateAsync({ id: u.id, roles: f.getAll('roles'), version: u.version, reason: String(f.get('reason')) });
                revokeDialog.current?.close();
                saveNotice(t('feedback.removedRoles'));
              } catch (err) { setError(errorInfo(err)); }
            }}
          >
            <p className="muted">{t('user.takesEffectOnTheir')}</p>
            <fieldset className="field"><legend>{t('user.rolesToTakeAway')}</legend>
              {u.roles.map((r) => <label key={r}><input type="checkbox" name="roles" value={r} /> {iamLabel(t, roleLabel(r))} ({r})</label>)}
            </fieldset>
            {error?.fields?.roles && <span className="field-error">{error.fields.roles}</span>}
          </FormDialog>

          <DeactivateDialog dialogRef={deactivateDialog} u={u} active={which === 'deactivate'} deactivate={deactivate} error={error} setError={setError}
            onDone={(out) => { deactivateDialog.current?.close(); const h = out.handedOver ?? {}; saveNotice(t('feedback.deactivated', { displayName: u.displayName, detail: h.successor ? t('detail.handover', { name: h.successor, count: h.requests ?? 0, roles: h.organisationRoles ?? 0 }) : '' })); }}
          />

          <FormDialog
            dialogRef={signOutDialog}
            title={t('feedback.signOut', { displayName: u.displayName })}
            submitLabel={t('sessions.signOut')}
            error={error}
            onSubmit={async (f) => {
              setError(null);
              try {
                const out = await api.post(`/iam/admin/users/${encodeURIComponent(u.username)}/sign-out`, { reason: String(f.get('reason')) }, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
                signOutDialog.current?.close();
                await qc.invalidateQueries({ queryKey: ['iam'] });
                saveNotice(t('detail.ended', { count: out.data.ended }));
              } catch (err) { setError(errorInfo(err)); }
            }}
          >
            <p className="muted">{t('user.endsEveryLiveSession')}</p>
          </FormDialog>
        </>
      )}
    </section>
  );
}

function Assignments({ u, manage, onRevoke }) {
  const t = useT('iam');
  return (
    <div className="card">
      <h2><Truncate lines={2} text={t('user.roles')} /></h2>
      {u.roles.length === 0 ? <p className="muted" data-testid="no-roles">{t('user.noApprovedRoleYet')}</p>
        : <p className="iam-role-list" data-testid="role-list">{u.roles.map((r) => <span key={r} className="chip chip-pass"><Truncate text={iamLabel(t, roleLabel(r))} /></span>)}</p>}
      {manage && u.roles.length > 0 && <button type="button" className="btn btn-small" onClick={onRevoke}><Truncate text={t('user.takeRolesAway')} /></button>}
      <p className="muted small">{t('user.rolesAreGrantedBy')}{' '}<Link to={`/admin/assignments?userId=${u.id}`}>{t('user.assignments')}</Link>{t('user.toSeeWhatThis')}{' '}<Link to={`/admin/effective-access?userId=${u.id}`}>{t('user.effectivePermissions')}</Link>.</p>
      <h2><Truncate lines={2} text={t('user.scopedAssignments')} /></h2>
      {(u.assignments ?? []).length === 0 ? <p className="muted">{t('user.noneRolesAboveApply')}</p> : (
        <div className="table-wrap">
          <table>
            <caption className="sr-only">{t('user.roleAssignmentsOfThis')}</caption>
            <thead><tr><th>{t('user.role')}</th><th>{t('user.heldFor')}</th><th>{t('user.from')}</th><th>{t('user.to')}</th><th>{t('user.status')}</th></tr></thead>
            <tbody>{u.assignments.map((a) => <tr key={a.id}><td data-label={t('elevation.role')}><Truncate text={a.roleCode} /></td><td data-label={t('accessReviews.heldFor')}>{a.scopeType === 'COMPANY' ? t('user.theWholeCompany') : `${a.scopeType.toLowerCase()} ${a.scopeIds.join(', ')}`}</td><td data-label={t('loginHistory.from')}>{a.effectiveFrom ?? t('user.approval')}</td><td data-label={t('loginHistory.to')}>{a.effectiveTo ?? t('user.noEnd')}</td><td data-label={t('elevation.status')}>{a.status === 'ENDED' ? t('user.ended') : t('user.active')}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      <h2><Truncate lines={2} text={t('user.organisationRoles')} /></h2>
      {u.holdings.length === 0 ? <p className="muted">{t('user.notADepartmentHead')}</p>
        : <ul>{u.holdings.map((h) => <li key={h.id}>{h.kind}: {h.code} {h.name}{h.pending ? t('detail.from', { date: h.effectiveFrom }) : ''}</li>)}</ul>}
      <h2><Truncate lines={2} text={t('user.historyOfRoles')} /></h2>
      {u.grants.length === 0 ? <p className="muted">{t('user.noRoleWasEver')}</p> : (
        <div className="table-wrap">
          <table>
            <caption className="sr-only">{t('user.rolesGrantedAndTaken')}</caption>
            <thead><tr><th>{t('user.when')}</th><th>{t('user.role')}</th><th>{t('user.change')}</th><th>{t('user.by')}</th><th>{t('user.why')}</th></tr></thead>
            <tbody>{u.grants.map((g, i) => <tr key={i}><td data-label={t('elevation.when')}>{formatDateTime(g.at)}</td><td data-label={t('elevation.role')}>{roleLabel(g.role)}</td><td data-label={t('user.change')}>{g.action === 'GRANTED' ? t('user.granted') : t('user.takenAway')}</td><td data-label={t('policy.by')}>{g.by}</td><td data-label={t('effective.why')}>{g.reason}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Sessions({ u, canSignOut, onSignOut }) {
  const t = useT('iam');
  const q = useUserSessions(u.id);
  const rows = q.data ?? [];
  return (
    <div className="card">
      <QueryState query={q} what={t('query.sessions')} permission="iam.user.view" />
      {q.data && rows.length === 0 && <EmptyState title={t('user.noLiveSessions')} message={t('user.thisPersonIsNot')} />}
      {rows.length > 0 && (
        <PlainTable title={t('user.liveSessions')} rows={rows} columns={[
          { key: 'device', label: t('user.device') },
          { key: 'ip', label: t('user.address') },
          { key: 'createdAt', label: t('user.signedIn'), type: 'date' },
          { key: 'lastSeenAt', label: t('user.lastActive'), type: 'date' },
          { key: 'expiresAt', label: t('user.ends'), type: 'date' },
        ]}>
          {(s) => (
            <tr key={s.id}>
              <td data-label={t('loginHistory.device')}>{s.device ?? t('user.unknown')}</td>
              <td data-label={t('loginHistory.address')}>{s.ip ?? '-'}</td>
              <td data-label={t('loginHistory.signedIn')}>{formatDateTime(s.createdAt)}</td>
              <td data-label={t('loginHistory.lastActive')}>{formatDateTime(s.lastSeenAt)}</td>
              <td data-label={t('sessions.ends')}>{formatDateTime(s.expiresAt)}</td>
            </tr>
          )}
        </PlainTable>
      )}
      {canSignOut && rows.length > 0 && <button type="button" className="btn" onClick={onSignOut}><Truncate text={t('user.signOutEverywhere')} /></button>}
    </div>
  );
}

function History({ id }) {
  const t = useT('iam');
  const [page, setPage] = useState(1);
  const q = useUserLoginEvents(id, page);
  const rows = q.data?.data ?? [];
  return (
    <div className="card">
      <QueryState query={q} what={t('query.theLoginHistory')} permission="iam.user.view" />
      {q.data && rows.length === 0 && <EmptyState title={t('user.noSignInsYet')} message={t('user.signInAttemptsAnd')} />}
      {rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('user.loginHistory')}</caption>
              <thead><tr><th>{t('user.when')}</th><th>{t('user.what')}</th><th>{t('user.address')}</th><th>{t('user.device')}</th><th>{t('user.note')}</th></tr></thead>
              <tbody>{rows.map((e) => <tr key={e.id}><td data-label={t('elevation.when')}>{formatDateTime(e.at)}</td><td data-label={t('sessions.what')}>{iamLabel(t, RESULT[e.result]) ?? e.result}</td><td data-label={t('loginHistory.address')}>{e.ip ?? '-'}</td><td data-label={t('loginHistory.device')}>{e.device ?? '-'}</td><td data-label={t('loginHistory.note')}>{e.reason ?? ''}</td></tr>)}</tbody>
            </table>
          </div>
          <Pager meta={q.data.meta} page={page} setPage={setPage} noun={t('labels.events')} />
        </>
      )}
    </div>
  );
}

function Approvals({ u }) {
  const t = useT('iam');
  return (
    <div>
      {u.requests.length === 0 && <EmptyState title={t('user.noApprovalRequests')} message={t('user.aRequestForA')} />}
      {u.requests.map((r) => (
        <article key={r.id} className="card" data-testid={`request-${r.id}`}>
          <h3>{r.title} <span className={`chip ${REQUEST_CHIP[r.status]}`}>{iamLabel(t, REQUEST_STATUS[r.status]) ?? r.status}</span></h3>
          <p className="muted">{t('user.raisedByOnReason', { requestedBy: r.requestedBy ?? '', requestedAt: formatDateTime(r.requestedAt), reason: r.reason ?? '' })}</p>
          <ol className="steps">
            {r.chain.map((role, i) => {
              const s = r.steps.find((x) => x.stepNo === i + 1);
              return <li key={`${role}-${i}`}>{role}: {s ? t('detail.decision', { decision: s.decision.toLowerCase(), name: s.decidedBy, comment: s.comment ? ` (${s.comment})` : '' }) : r.status === 'SUBMITTED' && r.currentStep === i + 1 ? t('user.waitingForADecision') : t('user.notReached')}</li>;
            })}
          </ol>
        </article>
      ))}
      <p className="muted small">{t('user.approversDecideOnThe')}{' '}<Link to="/admin/approvals">{t('user.approvals')}</Link>{' '}{t('user.page')}</p>
    </div>
  );
}

function Timeline({ id }) {
  const t = useT('iam');
  const q = useUserTimeline(id);
  const rows = q.data ?? [];
  return (
    <div className="card">
      <QueryState query={q} what={t('query.theTimeline')} permission="iam.user.view" />
      {q.data && (
        <ol className="timeline">
          {rows.map((a, i) => (
            <li key={i}>
              <strong>{iamLabel(t, ACTIONS[a.action]) ?? a.action.replace(/_/g, ' ')}</strong> <span className="muted">{t('user.by2', { at: formatDateTime(a.at), actor: a.actor ?? '' })}</span>
              {a.reason && <div>{t('user.reason', { reason: a.reason ?? '' })}</div>}
              {a.before && a.after && <div className="muted small">{Object.keys(a.after).map((k) => `${k}: ${JSON.stringify(a.before[k] ?? null)} → ${JSON.stringify(a.after[k])}`).join('; ')}</div>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function RoleDialog({ dialogRef, u, onSubmit, error, busy }) {
  const t = useT('iam');
  const roles = useUserRoles();
  return (
    <FormDialog dialogRef={dialogRef} title={t('feedback.requestFor', { displayName: u.displayName })} submitLabel={t('assignments.raiseTheRequest')} error={error} busy={busy} onSubmit={onSubmit}>
      <p className="muted">{t('user.nothingChangesUntilThe')}</p>
      <fieldset className="field"><legend>{t('user.roles')}</legend>
        {(roles.data ?? []).filter((r) => !u.roles.includes(r.code)).map((r) => (
          <label key={r.code}><input type="checkbox" name="roles" value={r.code} /> {roleLabel(r.code)} ({r.code}){r.privileged ? " " + t('user.privilegedTwoApprovers') : ''}</label>
        ))}
      </fieldset>
      {error?.fields?.roles && <span className="field-error">{error.fields.roles}</span>}
    </FormDialog>
  );
}

function DeactivateDialog({ dialogRef, u, active, deactivate, error, setError, onDone }) {
  const t = useT('iam');
  const check = useDeactivationCheck(u.id, active);
  const people = useUsers({ pageSize: 200, filters: { status: 'ACTIVE' }, sort: 'displayName' });
  const c = check.data;
  return (
    <FormDialog
      dialogRef={dialogRef}
      title={t('detail.namedAction', { action: t('user.deactivate'), name: u.displayName })}
      submitLabel={t('projects.deactivate')}
      error={error}
      busy={deactivate.isPending}
      onSubmit={async (f) => {
        setError(null);
        try {
          const successor = f.get('successorId');
          onDone(await deactivate.mutateAsync({ id: u.id, version: u.version, reason: String(f.get('reason')), ...(successor ? { successorId: Number(successor) } : {}) }));
        } catch (err) { setError(errorInfo(err)); }
      }}
    >
      <p className="muted">{t('user.endsEverySessionAt')}</p>
      <QueryState query={check} what={t('query.whatThisPersonStillHolds')} permission="iam.user.manage" />
      {c && c.blockers.length === 0 && <p role="status" data-testid="no-blockers">{t('user.nothingIsWaitingOn')}</p>}
      {c && c.blockers.length > 0 && (
        <div className="state state-error" role="alert" data-testid="deactivation-blockers">
          <h3><Truncate lines={2} text={t('user.openItemsToHand')} /></h3>
          <ul>
            {c.blockers.map((b, i) => (
              <li key={i}><strong>{b.count} {b.type}</strong>: {b.hint}{b.reassignable ? '' : " " + t('user.cannotBeHandedOver')}
                {b.items && <ul>{b.items.map((it, j) => <li key={j}>{it.title ?? `${it.kind}: ${it.code} ${it.name ?? ''}`}</li>)}</ul>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {c?.successorNeeded && (
        <Field label={t('user.handTheOpenItems')} name="successorId" error={error}>
          <select name="successorId" required defaultValue="">
            <option value="">{t('user.chooseAPerson')}</option>
            {(people.data?.data ?? []).filter((p) => p.id !== u.id).map((p) => <option key={p.id} value={p.id}>{p.displayName} ({p.username})</option>)}
          </select>
        </Field>
      )}
    </FormDialog>
  );
}
