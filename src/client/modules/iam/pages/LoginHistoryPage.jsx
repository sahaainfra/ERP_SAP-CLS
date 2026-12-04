import { useRef, useState } from 'react';
import AuditListFilters from '../../core/pages/AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from '../../core/pages/useAuditListLocation.js';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { FormDialog, Link, Pager, QueryState, can, downloadCsv, errorInfo, usePageTitle } from '../../core/pages/ui.jsx';
import { useAdminSessions, useAdminUsers, useLoginEvents, useRevokeAny, useSignOutUser, useUnlockUser } from '../api/index.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

const RESULTS = {
  success: 'Signed in', failure: 'Failed', locked: 'Locked', mfa_required: 'Second step asked', mfa_failed: 'Second step failed', suspicious: 'Suspicious', refresh_reuse: 'Token reuse', logout: 'Signed out',
  forced_logout: 'Forced sign-out', password_changed: 'Password changed', password_reset: 'Password reset', pin_unlock: 'PIN unlock', pin_failed: 'PIN failed',
};
const CHIP = { success: 'chip-pass', failure: 'chip-never', locked: 'chip-fail', mfa_failed: 'chip-never', suspicious: 'chip-fail', refresh_reuse: 'chip-fail', forced_logout: 'chip-never' };

function useConfirmedPage(query, { page, update }) {
  useAuditPageBounds(query, page, update);
  const waiting = query.isPlaceholderData || (query.isSuccess && page > Math.max(1, query.data.meta.totalPages));
  const confirmed = query.isSuccess && !waiting;
  return { rows: confirmed ? query.data.data : [], confirmed, state: waiting ? { isPending: true } : query };
}

function History({ location }) {
  const t = useT('iam');
  const { page, setPage, value } = location;
  const filters = { q: value('q'), user: value('filter[user]'), result: value('filter[result]'), from: value('from'), to: value('to') };
  const events = useLoginEvents({ page, ...filters });
  const set = (key) => (event) => location.set(key, event.target.value);
  const { rows, confirmed, state } = useConfirmedPage(events, location);
  const exportCsv = () => {
    const columns = ['When (IST)', 'User', 'Result', 'Address', 'Country', 'Device', 'Note'];
    const values = rows.map((event) => [
      formatDateTime(event.at), event.user ?? '', RESULTS[event.result] ?? event.result,
      event.ip ?? '', event.country ?? '', event.device ?? '', event.reason ?? '',
    ]);
    const scope = new URLSearchParams();
    for (const key of ['q', 'filter[user]', 'filter[result]', 'from', 'to']) {
      if (value(key)) scope.set(key, value(key));
    }
    scope.set('page', String(page));
    downloadCsv('login-history.csv', toCsv(columns, values), undefined, rows.length, Object.fromEntries(scope));
  };
  return (
    <>
      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{t('loginHistory.search')}</span><input type="search" placeholder={t('loginHistory.searchUserAddressOr')} value={filters.q} maxLength={100} onChange={set('q')} /></label>
        <AuditListFilters>
          <div className="toolbar">
            <label className="field field-inline"><span className="sr-only">{t('loginHistory.user')}</span><input placeholder={t('loginHistory.exactUsername')} value={filters.user} onChange={set('filter[user]')} /></label>
            <label className="field field-inline"><span className="sr-only">{t('loginHistory.result')}</span>
              <select value={filters.result} onChange={set('filter[result]')}><option value="">{t('loginHistory.anyResult')}</option>{Object.entries(RESULTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label className="field field-inline"><span>{t('loginHistory.from')}</span><input type="date" value={filters.from} onChange={set('from')} /></label>
            <label className="field field-inline"><span>{t('loginHistory.to')}</span><input type="date" value={filters.to} onChange={set('to')} /></label>
          </div>
        </AuditListFilters>
        <button type="button" className="btn" disabled={events.isFetching || rows.length === 0} onClick={exportCsv}>{t('loginHistory.exportCsv')}</button>
      </div>
      <QueryState query={state} what="the login history" permission="iam.security.view" />
      {confirmed && rows.length === 0 && <div className="state"><h2>{t('loginHistory.noSignInActivity')}</h2><p>{Object.values(filters).some(Boolean) ? t('loginHistory.nothingMatchesThoseFilters') : t('loginHistory.nobodyHasSignedIn')}</p></div>}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" tabIndex={0} aria-label={t('loginHistory.signInActivityNewest')}>
            <table>
              <caption className="sr-only">{t('loginHistory.signInActivityNewest')}</caption>
              <thead><tr><th>{t('loginHistory.whenIst')}</th><th>{t('loginHistory.user')}</th><th>{t('loginHistory.result')}</th><th>{t('loginHistory.address')}</th><th>{t('loginHistory.device')}</th><th>{t('loginHistory.note')}</th></tr></thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id} data-testid={`event-${e.id}`} className={e.result === 'suspicious' ? 'row-bad' : ''}>
                    <td data-label="When">{formatDateTime(e.at)}</td>
                    <td data-label="User">{e.user ?? '-'}</td>
                    <td data-label="Result"><span className={`chip ${CHIP[e.result] ?? 'chip-not_applicable'}`}>{RESULTS[e.result] ?? e.result}</span></td>
                    <td data-label="Address">{e.ip ?? '-'}{e.country ? ` (${e.country})` : ''}</td>
                    <td data-label="Device">{e.device ?? '-'}</td>
                    <td data-label="Note">{e.reason ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={events.data.meta} page={page} setPage={setPage} noun="events" />
        </>
      )}
    </>
  );
}

function Sessions({ canManage, location }) {
  const t = useT('iam');
  const { page, setPage } = location;
  const sessions = useAdminSessions({ page });
  const revoke = useRevokeAny();
  const dialog = useRef(null);
  const [target, setTarget] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const { rows, confirmed, state } = useConfirmedPage(sessions, location);
  return (
    <>
      <p role="status" className="notice" data-testid="sessions-admin-notice">{notice}</p>
      <QueryState query={state} what="active sessions" permission="iam.security.view" />
      {confirmed && rows.length === 0 && <div className="state"><h2>{t('loginHistory.noActiveSessions')}</h2></div>}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" tabIndex={0} aria-label={t('loginHistory.activeSessionsOfThe')}>
            <table>
              <caption className="sr-only">{t('loginHistory.activeSessionsOfThe')}</caption>
              <thead><tr><th>{t('loginHistory.user')}</th><th>{t('loginHistory.device')}</th><th>{t('loginHistory.address')}</th><th>{t('loginHistory.signedIn')}</th><th>{t('loginHistory.lastActive')}</th><th /></tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} data-testid={`admin-session-${s.user}`}>
                    <td data-label="User">{s.user}</td><td data-label="Device">{s.device ?? '-'}</td><td data-label="Address">{s.ip ?? '-'}</td>
                    <td data-label="Signed in">{formatDateTime(s.createdAt)}</td><td data-label="Last active">{formatDateTime(s.lastSeenAt)}</td>
                    <td data-label="Force"><button type="button" className="btn btn-small" disabled={!canManage} aria-label={`Force sign-out of ${s.user} on ${s.device ?? 'a device'}`} onClick={() => { setTarget(s); setError(null); dialog.current?.showModal(); }}>{t('loginHistory.forceSignOut')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={sessions.data.meta} page={page} setPage={setPage} noun="sessions" />
        </>
      )}
      <FormDialog
        dialogRef={dialog}
        title={`Force sign-out of ${target?.user ?? ''}`}
        error={error}
        busy={revoke.isPending}
        submitLabel="Sign them out"
        onSubmit={async (f) => {
          setError(null);
          try {
            await revoke.mutateAsync({ id: target.id, reason: String(f.get('reason')) });
            dialog.current?.close();
            setNotice(`${target.user} was signed out on ${target.device ?? 'that device'}. It takes effect on their next request.`);
          } catch (err) {
            setError(errorInfo(err));
          }
        }}
      >
        <p className="muted">{t('loginHistory.theSessionEndsAt')}</p>
      </FormDialog>
    </>
  );
}

function Users({ canManage, location }) {
  const t = useT('iam');
  const { page, setPage } = location;
  const q = location.value('userSearch');
  const users = useAdminUsers({ page, q });
  const signOut = useSignOutUser();
  const unlock = useUnlockUser();
  const dialog = useRef(null);
  const [target, setTarget] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const { rows, confirmed, state } = useConfirmedPage(users, location);
  return (
    <>
      <div className="toolbar"><label className="field field-inline"><span className="sr-only">{t('loginHistory.searchUsers')}</span><input type="search" placeholder={t('loginHistory.searchUsernameOrName')} value={q} maxLength={100} onChange={(e) => location.set('userSearch', e.target.value)} /></label></div>
      <p role="status" className="notice" data-testid="users-notice">{notice}</p>
      <QueryState query={state} what="users" permission="iam.security.view" />
      {confirmed && rows.length === 0 && <div className="state"><h2>{t('users.noUsers')}</h2></div>}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" tabIndex={0} aria-label={t('loginHistory.usersWithTheirSecond')}>
            <table>
              <caption className="sr-only">{t('loginHistory.usersWithTheirSecond')}</caption>
              <thead><tr><th>{t('loginHistory.user')}</th><th>{t('loginHistory.roles')}</th><th>{t('loginHistory.secondStep')}</th><th>{t('loginHistory.state')}</th><th className="num">{t('loginHistory.sessions')}</th><th>{t('loginHistory.lastSignIn')}</th><th /></tr></thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.username} data-testid={`user-${u.username}`}>
                    <td data-label="User"><strong>{u.username}</strong><div className="muted small">{u.displayName}</div></td>
                    <td data-label="Roles">{u.roles.join(', ')}</td>
                    <td data-label="Second step"><span className={`chip ${u.mfaEnrolled ? 'chip-pass' : u.mfaRequired ? 'chip-fail' : 'chip-not_applicable'}`}>{u.mfaEnrolled ? t('loginHistory.enrolled') : u.mfaRequired ? t('loginHistory.requiredNotSetUp') : t('loginHistory.notSetUp')}</span></td>
                    <td data-label="State">{u.status !== 'ACTIVE' ? t('loginHistory.disabled') : u.locked ? <span className="chip chip-fail">{t('loginHistory.locked')}</span> : t('loginHistory.active')}</td>
                    <td data-label="Sessions" className="num">{u.liveSessions}</td>
                    <td data-label="Last sign-in">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : t('loginHistory.never')}</td>
                    <td data-label="Actions">
                      <div className="actions">
                        <button type="button" className="btn btn-small" disabled={!canManage || !u.locked} onClick={() => { setTarget({ ...u, kind: 'unlock' }); setError(null); dialog.current?.showModal(); }} aria-label={`Unlock ${u.username}`}>{t('loginHistory.unlock')}</button>
                        <button type="button" className="btn btn-small" disabled={!canManage || u.liveSessions === 0} onClick={() => { setTarget({ ...u, kind: 'signout' }); setError(null); dialog.current?.showModal(); }} aria-label={`Sign out ${u.username} everywhere`}>{t('loginHistory.signOutEverywhere')}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={users.data.meta} page={page} setPage={setPage} noun="users" />
        </>
      )}
      <FormDialog
        dialogRef={dialog}
        title={target?.kind === 'unlock' ? `Unlock ${target?.username}` : `Sign ${target?.username ?? ''} out everywhere`}
        error={error}
        busy={signOut.isPending || unlock.isPending}
        submitLabel={target?.kind === 'unlock' ? 'Unlock' : 'Sign out everywhere'}
        onSubmit={async (f) => {
          setError(null);
          try {
            const reason = String(f.get('reason'));
            if (target.kind === 'unlock') await unlock.mutateAsync({ username: target.username, reason });
            else await signOut.mutateAsync({ username: target.username, reason });
            dialog.current?.close();
            setNotice(target.kind === 'unlock' ? `${target.username} can sign in again.` : `${target.username} was signed out everywhere.`);
          } catch (err) {
            setError(errorInfo(err));
          }
        }}
      >
        <p className="muted">{t('loginHistory.recordedInTheAudit')}</p>
      </FormDialog>
    </>
  );
}

const TABS = [['history', 'Login history'], ['sessions', 'Active sessions'], ['users', 'Users']];

export default function LoginHistoryPage({ session }) {
  const t = useT('iam');
  usePageTitle(t('loginHistory.loginHistory'));
  const location = useAuditListLocation();
  const tab = TABS.find(([id]) => id === location.value('tab'))?.[0] ?? 'history';
  const canManage = can(session, 'iam.security.manage');
  const selectTab = (id) => {
    if (id !== tab) location.update({ tab: id === 'history' ? '' : id, page: 1 }, true);
  };
  const moveTabFocus = (event, index) => {
    const count = TABS.length;
    const next = { ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count, Home: 0, End: count - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const id = TABS[next][0];
    selectTab(id);
    document.getElementById(`tab-${id}`)?.focus();
  };
  return (
    <section className="audit-list" aria-labelledby="page-title">
      <nav aria-label={t('loginHistory.breadcrumb')} className="breadcrumb">{t('loginHistory.administrationSecurityLoginHistory')}</nav>
      <PageHeader id="page-title" title={t('loginHistory.loginHistory')} subtitle={<>{t('loginHistory.whoSignedInFrom')}{' '}<Link to="/admin/security/policy">{t('loginHistory.authenticationPolicy')}</Link></>} />
      <div role="tablist" aria-label={t('loginHistory.securityViews')} className="actions">
        {TABS.map(([id, label], index) => (
          <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} className={`btn${tab === id ? ' btn-primary' : ''}`} aria-controls="login-history-panel" tabIndex={tab === id ? 0 : -1}
            onClick={() => selectTab(id)} onKeyDown={(event) => moveTabFocus(event, index)}>{label}</button>
        ))}
      </div>
      <div id="login-history-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'history' && <History location={location} />}
        {tab === 'sessions' && <Sessions canManage={canManage} location={location} />}
        {tab === 'users' && <Users canManage={canManage} location={location} />}
      </div>
    </section>
  );
}
