import { useRef, useState } from 'react';
import { api } from '../../../platform/api/index.js';
import { formatDateTime } from '../../../platform/format.js';
import { Field, FormDialog, Link, Pager, QueryState, can, errorInfo, usePageTitle } from '../../core/pages/ui.jsx';
import { FieldInput, readForm } from '../components/OrgList.jsx';
import { CHANNELS, USER_FIELDS, UserStatusChip, roleLabel, typeLabel } from '../components/userCommon.jsx';
import {
  useDeactivateUser, useDeactivationCheck, useInviteUser, useReactivateUser, useRequestRoles, useRevokeInvitation, useRevokeRoles, useSuspendUser, useUpdateUser, useUser, useUserLoginEvents, useUserRoles, useUserSessions,
  useUserTimeline, useUsers,
} from '../api/users.js';
import { useQueryClient } from '@tanstack/react-query';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../../platform/design/Kpi.jsx';
import { useT, translate } from '../../../platform/i18n/index.js';

const TABS = [['details', 'Details'], ['assignments', 'Assignments'], ['sessions', 'Sessions'], ['history', 'Login history'], ['approvals', 'Approvals'], ['timeline', 'Timeline']];
const REQUEST_STATUS = { SUBMITTED: 'Waiting', APPROVED: 'Approved', REJECTED: 'Rejected', RETURNED: 'Returned', CANCELLED: 'Withdrawn' };
const REQUEST_CHIP = { SUBMITTED: 'chip-not_applicable', APPROVED: 'chip-pass', REJECTED: 'chip-fail', RETURNED: 'chip-fail', CANCELLED: 'chip-never' };
const RESULT = { success: 'Signed in', failure: 'Wrong details', locked: 'Locked', suspicious: 'Unusual sign-in', mfa_failed: 'Wrong second-step code', mfa_required: 'Second step asked', logout: 'Signed out', forced_logout: 'Signed out by an administrator', refresh_reuse: 'Session ended (token reuse)', password_changed: 'Password changed', password_reset: 'Password reset', pin_failed: 'Wrong PIN' };
const ACTIONS = {
  create: 'Account created', update: 'Details changed', invited: 'Invitation sent', invitation_resent: 'Invitation sent again', invitation_revoked: 'Invitation withdrawn', invitation_accepted: 'Invitation accepted',
  suspend: 'Suspended', reactivate: 'Reactivated', deactivate: 'Deactivated', roles_granted: 'Roles granted after approval', roles_revoked: 'Roles taken away', profile_update: 'Profile changed',
  forced_sign_out_all: 'All sessions ended by an administrator', unlocked: 'Sign-in lock cleared', import: 'Imported',
};

const dl = (rows) => (
  <dl className="facts">
    {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || <span className="muted">{translate('iam', 'user.notSet')}</span>}</dd></div>)}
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
    <section aria-labelledby="page-title">
      <nav aria-label={t('user.breadcrumb')} className="breadcrumb"><a href="#back" onClick={(e) => { e.preventDefault(); onBack(); }}>{t('user.administrationUsers')}</a> &rsaquo; {u?.displayName ?? '...'}</nav>
      <QueryState query={q} what="this user" permission="iam.user.view" />
      {u && (
        <>
          <div className="page-head">
            <div>
              <PageHeader id="page-title" title={u.displayName} subtitle={<>{u.username} · <UserStatusChip status={u.status} /> · {typeLabel(u.userType)}{u.statusReason ? ` · ${u.statusReason}` : ''}</>} />
            </div>
            <div className="actions">
              <button type="button" className="btn" onClick={onBack}>{t('user.backToTheList')}</button>
              <button type="button" className="btn" onClick={() => q.refetch()} disabled={q.isFetching}>{q.isFetching ? t('user.refreshing') : t('user.refresh')}</button>
              {manage && lifecycle !== 'DEACTIVATED' && <button type="button" className="btn" onClick={() => open(editDialog, 'edit')}>{t('user.editDetails')}</button>}
              {canInvite && <button type="button" className="btn btn-primary" onClick={() => open(inviteDialog, 'invite')}>{u.invitation ? t('user.sendTheInvitationAgain') : t('user.sendAnInvitation')}</button>}
              {canInvite && u.invitation?.status === 'PENDING' && <button type="button" className="btn" onClick={async () => { try { await withdraw.mutateAsync(u.id); saveNotice('The invitation was withdrawn.'); } catch (err) { saveNotice(errorInfo(err).form); } }}>{t('user.withdrawTheInvitation')}</button>}
              {canRole && <button type="button" className="btn" onClick={() => open(roleDialog, 'roles')}>{t('user.requestARole')}</button>}
              {suspend && ['ACTIVE', 'ONBOARDING'].includes(lifecycle) && <button type="button" className="btn" onClick={() => { setReasonKind('suspend'); open(reasonDialog, 'reason'); }}>{t('user.suspend')}</button>}
              {((suspend && lifecycle === 'SUSPENDED') || (manage && lifecycle === 'DEACTIVATED')) && <button type="button" className="btn" onClick={() => { setReasonKind('reactivate'); open(reasonDialog, 'reason'); }}>{t('user.reactivate')}</button>}
              {manage && lifecycle !== 'DEACTIVATED' && <button type="button" className="btn" onClick={() => open(deactivateDialog, 'deactivate')}>{t('user.deactivate')}</button>}
            </div>
          </div>
          <p role="status" className="notice" data-testid="user-notice">{notice}</p>
          <KpiRow>
            <div className="tile"><span className="tile-value">{u.roles.length}</span><span className="tile-label">{t('user.roles')}</span></div>
            <div className="tile"><span className="tile-value">{u.liveSessions}</span><span className="tile-label">{t('user.liveSessions')}</span></div>
            <div className="tile"><span className="tile-value">{u.mfaEnrolled ? t('user.yes') : t('user.no')}</span><span className="tile-label">{t('user.secondStepSetUp')}</span></div>
            <div className="tile"><span className="tile-value">{u.requests.filter((r) => r.status === 'SUBMITTED').length}</span><span className="tile-label">{t('user.requestsWaiting')}</span></div>
          </KpiRow>
          {lifecycle === 'ONBOARDING' && <p className="notice" role="note" data-testid="onboarding-note">{t('user.thisPersonHasJoined')}</p>}

          <div role="tablist" aria-label={t('user.userSections')} className="actions">
            {TABS.map(([k, l]) => <button key={k} type="button" role="tab" id={`utab-${k}`} aria-selected={tab === k} className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => setTab(k)}>{l}</button>)}
          </div>
          <div role="tabpanel" aria-labelledby={`utab-${tab}`}>
            {tab === 'details' && (
              <div className="card">
                {dl([
                  ['Name', u.displayName], ['Username', u.username], ['Email', u.email], ['Mobile', u.mobile], ['Language', u.language === 'hi' ? 'Hindi' : 'English'], ['Type', typeLabel(u.userType)],
                  ['Employee code', u.employeeCode], ['Employee record', u.employeeId ? `#${u.employeeId}` : u.employeeCode ? 'Waiting for the employee master (part 07.01)' : ''], ['Department', u.departmentName], ['Home project', u.projectName],
                  ['Created', `${formatDateTime(u.createdAt)}${u.createdBy ? ` by ${u.createdBy}` : ''}`], ['Last sign-in', u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'],
                  ['Password set', u.hasPassword ? 'Yes' : 'No: not accepted the invitation yet'], ['Invitation', u.invitation ? `${u.invitation.status.toLowerCase()} (${u.invitation.channel} to ${u.invitation.sentTo}), ${u.invitation.status === 'PENDING' ? `expires ${formatDateTime(u.invitation.expiresAt)}` : `sent ${formatDateTime(u.invitation.sentAt)}`}${u.invitation.delivered ? '' : '; not delivered'}` : ''],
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
            title={`Edit ${u.displayName}`}
            error={error}
            busy={update.isPending}
            onSubmit={async (f) => {
              setError(null);
              try {
                await update.mutateAsync({ id: u.id, version: u.version, ...readForm(f, USER_FIELDS, { creating: false }), reason: String(f.get('reason')) });
                editDialog.current?.close();
                saveNotice('The details were saved.');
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
            submitLabel="Send"
            error={error}
            busy={invite.isPending}
            onSubmit={async (f) => {
              setError(null);
              try {
                const out = await invite.mutateAsync({ id: u.id, ...(f.get('channel') ? { channel: f.get('channel') } : {}) });
                inviteDialog.current?.close();
                saveNotice(`Invitation sent by ${out.invitation.channel} to ${out.invitation.sentTo}${out.delivered ? '' : ' but it could not be delivered: check the connector, then send again'}; it works until ${formatDateTime(out.invitation.expiresAt)}.${out.devLink ? ` Development link: ${out.devLink}` : ''}`);
              } catch (err) { setError(errorInfo(err)); }
            }}
          >
            <p className="muted">{t('user.aNewLinkReplaces')}</p>
            <Field label={t('user.sendBy')} name="channel" error={error}>
              <select name="channel" defaultValue="">
                <option value="">{t('user.emailIfThereIs')}</option>
                {CHANNELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
          </FormDialog>

          <FormDialog
            dialogRef={reasonDialog}
            title={reasonKind === 'suspend' ? `Suspend ${u.displayName}` : `Reactivate ${u.displayName}`}
            submitLabel={reasonKind === 'suspend' ? 'Suspend' : 'Reactivate'}
            error={error}
            busy={suspendU.isPending || reactivate.isPending}
            onSubmit={async (f) => {
              setError(null);
              try {
                const body = { id: u.id, version: u.version, reason: String(f.get('reason')) };
                const out = reasonKind === 'suspend' ? await suspendU.mutateAsync(body) : await reactivate.mutateAsync(body);
                reasonDialog.current?.close();
                saveNotice(reasonKind === 'suspend' ? `${u.displayName} is suspended and every session has ended.` : `${u.displayName} is ${out.status.toLowerCase()} again.`);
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
                saveNotice(`Request ${out.id} was raised. It needs ${out.chain.join(' then ')} to approve it on the Approvals page; the roles apply when it is approved.`);
                setTab('approvals');
              } catch (err) { setError(errorInfo(err)); }
            }}
          />

          <FormDialog
            dialogRef={revokeDialog}
            title={`Take roles away from ${u.displayName}`}
            submitLabel="Take away"
            error={error}
            busy={revokeRoles.isPending}
            onSubmit={async (f) => {
              setError(null);
              try {
                await revokeRoles.mutateAsync({ id: u.id, roles: f.getAll('roles'), version: u.version, reason: String(f.get('reason')) });
                revokeDialog.current?.close();
                saveNotice('The roles were taken away.');
              } catch (err) { setError(errorInfo(err)); }
            }}
          >
            <p className="muted">{t('user.takesEffectOnTheir')}</p>
            <fieldset className="field"><legend>{t('user.rolesToTakeAway')}</legend>
              {u.roles.map((r) => <label key={r}><input type="checkbox" name="roles" value={r} /> {roleLabel(r)} ({r})</label>)}
            </fieldset>
            {error?.fields?.roles && <span className="field-error">{error.fields.roles}</span>}
          </FormDialog>

          <DeactivateDialog dialogRef={deactivateDialog} u={u} active={which === 'deactivate'} deactivate={deactivate} error={error} setError={setError}
            onDone={(out) => { deactivateDialog.current?.close(); const h = out.handedOver ?? {}; saveNotice(`${u.displayName} is deactivated: sessions ended, roles taken away${h.successor ? `, and the open items passed to ${h.successor} (${h.requests ?? 0} request(s), ${h.organisationRoles ?? 0} organisation role(s))` : ''}.`); }}
          />

          <FormDialog
            dialogRef={signOutDialog}
            title={`Sign ${u.displayName} out everywhere`}
            submitLabel="Sign out"
            error={error}
            onSubmit={async (f) => {
              setError(null);
              try {
                const out = await api.post(`/iam/admin/users/${encodeURIComponent(u.username)}/sign-out`, { reason: String(f.get('reason')) }, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
                signOutDialog.current?.close();
                await qc.invalidateQueries({ queryKey: ['iam'] });
                saveNotice(`${out.data.ended} session(s) ended.`);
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
      <h2>{t('user.roles')}</h2>
      {u.roles.length === 0 ? <p className="muted" data-testid="no-roles">{t('user.noApprovedRoleYet')}</p>
        : <p data-testid="role-list">{u.roles.map((r) => <span key={r} className="chip chip-pass" style={{ marginRight: 6 }}>{roleLabel(r)}</span>)}</p>}
      {manage && u.roles.length > 0 && <button type="button" className="btn btn-small" onClick={onRevoke}>{t('user.takeRolesAway')}</button>}
      <p className="muted small">{t('user.rolesAreGrantedBy')}{' '}<Link to={`/admin/assignments?userId=${u.id}`}>{t('user.assignments')}</Link>{t('user.toSeeWhatThis')}{' '}<Link to={`/admin/effective-access?userId=${u.id}`}>{t('user.effectivePermissions')}</Link>.</p>
      <h2>{t('user.scopedAssignments')}</h2>
      {(u.assignments ?? []).length === 0 ? <p className="muted">{t('user.noneRolesAboveApply')}</p> : (
        <div className="table-wrap">
          <table>
            <caption className="sr-only">{t('user.roleAssignmentsOfThis')}</caption>
            <thead><tr><th>{t('user.role')}</th><th>{t('user.heldFor')}</th><th>{t('user.from')}</th><th>{t('user.to')}</th><th>{t('user.status')}</th></tr></thead>
            <tbody>{u.assignments.map((a) => <tr key={a.id}><td data-label="Role">{a.roleCode}</td><td data-label="Held for">{a.scopeType === 'COMPANY' ? t('user.theWholeCompany') : `${a.scopeType.toLowerCase()} ${a.scopeIds.join(', ')}`}</td><td data-label="From">{a.effectiveFrom ?? t('user.approval')}</td><td data-label="To">{a.effectiveTo ?? t('user.noEnd')}</td><td data-label="Status">{a.status === 'ENDED' ? t('user.ended') : t('user.active')}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      <h2>{t('user.organisationRoles')}</h2>
      {u.holdings.length === 0 ? <p className="muted">{t('user.notADepartmentHead')}</p>
        : <ul>{u.holdings.map((h) => <li key={h.id}>{h.kind}: {h.code} {h.name}{h.pending ? ` (from ${h.effectiveFrom})` : ''}</li>)}</ul>}
      <h2>{t('user.historyOfRoles')}</h2>
      {u.grants.length === 0 ? <p className="muted">{t('user.noRoleWasEver')}</p> : (
        <div className="table-wrap">
          <table>
            <caption className="sr-only">{t('user.rolesGrantedAndTaken')}</caption>
            <thead><tr><th>{t('user.when')}</th><th>{t('user.role')}</th><th>{t('user.change')}</th><th>{t('user.by')}</th><th>{t('user.why')}</th></tr></thead>
            <tbody>{u.grants.map((g, i) => <tr key={i}><td data-label="When">{formatDateTime(g.at)}</td><td data-label="Role">{roleLabel(g.role)}</td><td data-label="Change">{g.action === 'GRANTED' ? t('user.granted') : t('user.takenAway')}</td><td data-label="By">{g.by}</td><td data-label="Why">{g.reason}</td></tr>)}</tbody>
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
      <QueryState query={q} what="sessions" permission="iam.user.view" />
      {q.data && rows.length === 0 && <div className="state"><h2>{t('user.noLiveSessions')}</h2><p>{t('user.thisPersonIsNot')}</p></div>}
      {rows.length > 0 && (
        <div className="table-wrap">
          <table>
            <caption className="sr-only">{t('user.liveSessions')}</caption>
            <thead><tr><th>{t('user.device')}</th><th>{t('user.address')}</th><th>{t('user.signedIn')}</th><th>{t('user.lastActive')}</th><th>{t('user.ends')}</th></tr></thead>
            <tbody>{rows.map((s) => <tr key={s.id}><td data-label="Device">{s.device ?? t('user.unknown')}</td><td data-label="Address">{s.ip ?? '-'}</td><td data-label="Signed in">{formatDateTime(s.createdAt)}</td><td data-label="Last active">{formatDateTime(s.lastSeenAt)}</td><td data-label="Ends">{formatDateTime(s.expiresAt)}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {canSignOut && rows.length > 0 && <button type="button" className="btn" onClick={onSignOut}>{t('user.signOutEverywhere')}</button>}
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
      <QueryState query={q} what="the login history" permission="iam.user.view" />
      {q.data && rows.length === 0 && <div className="state"><h2>{t('user.noSignInsYet')}</h2><p>{t('user.signInAttemptsAnd')}</p></div>}
      {rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('user.loginHistory')}</caption>
              <thead><tr><th>{t('user.when')}</th><th>{t('user.what')}</th><th>{t('user.address')}</th><th>{t('user.device')}</th><th>{t('user.note')}</th></tr></thead>
              <tbody>{rows.map((e) => <tr key={e.id}><td data-label="When">{formatDateTime(e.at)}</td><td data-label="What">{RESULT[e.result] ?? e.result}</td><td data-label="Address">{e.ip ?? '-'}</td><td data-label="Device">{e.device ?? '-'}</td><td data-label="Note">{e.reason ?? ''}</td></tr>)}</tbody>
            </table>
          </div>
          <Pager meta={q.data.meta} page={page} setPage={setPage} noun="events" />
        </>
      )}
    </div>
  );
}

function Approvals({ u }) {
  const t = useT('iam');
  return (
    <div>
      {u.requests.length === 0 && <div className="state"><h2>{t('user.noApprovalRequests')}</h2><p>{t('user.aRequestForA')}</p></div>}
      {u.requests.map((r) => (
        <article key={r.id} className="card" data-testid={`request-${r.id}`}>
          <h3>{r.title} <span className={`chip ${REQUEST_CHIP[r.status]}`}>{REQUEST_STATUS[r.status] ?? r.status}</span></h3>
          <p className="muted">{t('user.raisedByOnReason', { requestedBy: r.requestedBy ?? '', requestedAt: formatDateTime(r.requestedAt), reason: r.reason ?? '' })}</p>
          <ol className="steps">
            {r.chain.map((role, i) => {
              const s = r.steps.find((x) => x.stepNo === i + 1);
              return <li key={`${role}-${i}`}>{role}: {s ? `${s.decision.toLowerCase()} by ${s.decidedBy}${s.comment ? ` (${s.comment})` : ''}` : r.status === 'SUBMITTED' && r.currentStep === i + 1 ? t('user.waitingForADecision') : t('user.notReached')}</li>;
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
      <QueryState query={q} what="the timeline" permission="iam.user.view" />
      {q.data && (
        <ol className="timeline">
          {rows.map((a, i) => (
            <li key={i}>
              <strong>{ACTIONS[a.action] ?? a.action.replace(/_/g, ' ')}</strong> <span className="muted">{t('user.by2', { at: formatDateTime(a.at), actor: a.actor ?? '' })}</span>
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
    <FormDialog dialogRef={dialogRef} title={`Request a role for ${u.displayName}`} submitLabel="Raise the request" error={error} busy={busy} onSubmit={onSubmit}>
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
      title={`Deactivate ${u.displayName}`}
      submitLabel="Deactivate"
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
      <QueryState query={check} what="what this person still holds" permission="iam.user.manage" />
      {c && c.blockers.length === 0 && <p role="status" data-testid="no-blockers">{t('user.nothingIsWaitingOn')}</p>}
      {c && c.blockers.length > 0 && (
        <div className="state state-error" role="alert" data-testid="deactivation-blockers">
          <h3>{t('user.openItemsToHand')}</h3>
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
