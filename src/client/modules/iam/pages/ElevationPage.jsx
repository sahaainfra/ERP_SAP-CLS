import { useEffect, useRef, useState } from 'react';
import { formatDateTime } from '../../../platform/format.js';
import { Field, FormDialog, Link, Pager, QueryState, can, errorInfo, usePageTitle } from '../../core/pages/ui.jsx';
import { useCancelElevation, useDecideElevation, useElevation, useElevationRoles, useElevations, useRequestElevation, useRevokeElevation } from '../api/privileged.js';
import { StatusChip, remaining } from '../components/privilegedCommon.jsx';
import AuditListFilters from '../../core/pages/AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from '../../core/pages/useAuditListLocation.js';
import './ElevationPage.css';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

/** One elevation: its approval, and every request made while it was in force. */
function ElevationDetail({ id, onClose, focusHeading = false }) {
  const t = useT('iam');
  const q = useElevation(id);
  const heading = useRef(null);
  useEffect(() => { if (focusHeading) heading.current?.focus(); }, [focusHeading, id]);
  const e = q.isSuccess ? q.data : null;
  return (
    <aside className="card" aria-labelledby="elev-detail-title" data-testid="elevation-detail">
      <div className="page-head"><h2 id="elev-detail-title" ref={heading} tabIndex={focusHeading ? -1 : undefined}>{e ? `${e.roleCode} for ${e.username}` : t('elevation.elevation')}</h2><button type="button" className="btn btn-small" onClick={onClose}>{t('elevation.close')}</button></div>
      <QueryState query={q} what="the elevation" permission="iam.elevation.request" />
      {e && (
        <>
          <dl className="kv">
            <dt>{t('elevation.status')}</dt><dd><StatusChip status={e.status} /> {remaining(e)}</dd>
            <dt>{t('elevation.reason')}</dt><dd>{e.reason}</dd>
            <dt>{t('elevation.appliesTo')}</dt><dd>{e.scopeType === 'COMPANY' ? t('elevation.theWholeCompany') : e.scopeType === 'OWN' ? t('elevation.ownRecords') : `${e.scopeType.toLowerCase()} ${e.scopeIds.join(', ')}`}</dd>
            {e.startsAt && <><dt>{t('elevation.from')}</dt><dd>{t('elevation.to', { startsAt: formatDateTime(e.startsAt), endsAt: formatDateTime(e.endsAt) })}</dd></>}
            {e.financial && <><dt>{t('elevation.financial')}</dt><dd>{t('elevation.yesTheChiefFinancial')}</dd></>}
            {e.revokedBy && <><dt>{t('elevation.revoked')}</dt><dd>{t('elevation.by', { revokedBy: e.revokedBy ?? '' })}: {e.revokeReason}</dd></>}
          </dl>
          {e.request && <><h3>{t('elevation.approval')}</h3><ol>{e.request.chain.map((c, i) => { const step = e.request.steps.find((s) => s.stepNo === i + 1); return <li key={c}>{c.startsWith('@') ? `Manager (${c.slice(1)})` : c.replace('|', ' or ')}: {step ? `${step.decision.toLowerCase()} by ${step.decidedBy}` : t('elevation.waiting')}</li>; })}</ol></>}
          <h3>{t('elevation.everythingDoneWhileElevated', { logCount: e.logCount ?? '' })})</h3>
          {e.log.length === 0 ? <p className="muted">{t('elevation.nothingYet')}</p> : (
            <div className="table-wrap"><table><caption className="sr-only">{t('elevation.requestsMadeDuringThe')}</caption>
              <thead><tr><th>{t('elevation.when')}</th><th>{t('elevation.request')}</th><th>{t('elevation.result')}</th><th>{t('elevation.correlationId')}</th></tr></thead>
              <tbody>{e.log.map((l, i) => <tr key={i}><td data-label="When">{formatDateTime(l.at)}</td><td data-label="Request"><code>{l.method} {l.route}</code></td><td data-label="Result">{l.status}</td><td data-label="Correlation ID"><code>{l.correlationId}</code></td></tr>)}</tbody></table></div>
          )}
          {e.audit.length > 0 && <><h3>{t('elevation.changesRecordedInThe')}</h3><ul>{e.audit.map((a, i) => <li key={i}>{formatDateTime(a.at)}: {a.actor} {a.action} {a.entity} {a.entityId}</li>)}</ul></>}
        </>
      )}
    </aside>
  );
}

/** Ask for access above your usual role for a few hours, with a reason; it ends by itself. */
export default function ElevationPage({ session }) {
  const t = useT('iam');
  usePageTitle(t('elevation.requestElevatedAccess'));
  const { page, value, update, setPage } = useAuditListLocation();
  const q = value('q').slice(0, 100);
  const status = value('status');
  const sort = value('sort') === 'createdAt' ? 'createdAt' : '-createdAt';
  const filter = fields => update({ ...fields, page: 1, request: '' });
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const listTitle = useRef(null);
  const priorId = useRef(null);
  const [scopeType, setScopeType] = useState('COMPANY');
  const roles = useElevationRoles();
  const list = useElevations({ page, pageSize: 25, q, sort, filters: { mine: 'true', status } });
  const request = useRequestElevation();
  const cancel = useCancelElevation();
  useAuditPageBounds(list, page, update);
  const rows = list.isSuccess && !list.isPlaceholderData ? list.data.data : [];
  const selected = rows.find(row => row.id === Number(value('request')))?.id;
  useEffect(() => {
    if (!selected && priorId.current) {
      (document.getElementById(`elevation-open-${priorId.current}`) ?? listTitle.current)?.focus();
    }
    priorId.current = selected;
  }, [selected]);
  function openRequest(id) {
    update({ request: id }, true);
    window.history.replaceState({ ...window.history.state, accountElevationDetail: true }, '');
  }
  function closeRequest() {
    if (window.history.state?.accountElevationDetail) window.history.back();
    else update({ request: '' });
  }
  const can2 = can(session, 'iam.elevation.request');

  return (
    <section className="audit-list account-elevation" aria-labelledby="page-title">
      <nav aria-label={t('elevation.breadcrumb')} className="breadcrumb">{t('elevation.myAccountElevatedAccess')}</nav>
      <PageHeader id="page-title" title={t('elevation.requestElevatedAccess')} subtitle={t('elevation.useThisWhenA')} />
      <p role="status" className="notice" data-testid="elevation-notice">{notice}</p>
      {can2 ? (
        <form
          className="card"
          aria-labelledby="elev-title"
          onSubmit={async (ev) => {
            ev.preventDefault();
            const formEl = ev.currentTarget; // React drops currentTarget once the handler awaits
            const f = new FormData(formEl);
            setError(null);
            setNotice('');
            try {
              const out = await request.mutateAsync({ roleId: Number(f.get('roleId')), scopeType, scopeIds: [], hours: Number(f.get('hours')), reason: String(f.get('reason')) });
              setNotice(`Request ${out.id} was sent: ${out.request.chain.map((c) => (c.startsWith('@') ? 'your manager' : c.replace('|', ' or '))).join(', then ')} will decide.${out.sodWarnings?.length ? ` Note: ${out.sodWarnings.map((w) => w.name).join(', ')} will be recorded.` : ''}`);
              formEl.reset();
              setScopeType('COMPANY');
            } catch (err) { setError(errorInfo(err)); }
          }}
        >
          <h2 id="elev-title">{t('elevation.newRequest')}</h2>
          <QueryState query={roles} what="the available roles" permission="iam.elevation.request" />
          <div className="form-grid">
            <Field label={t('elevation.roleYouNeed')} name="roleId" error={error}>
              <select name="roleId" required defaultValue=""><option value="">{t('elevation.chooseARole')}</option>{(roles.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.code} - {r.name}</option>)}</select>
            </Field>
            <Field label={t('elevation.where')} name="scopeType" error={error}>
              <select name="scopeType" value={scopeType} onChange={(e) => setScopeType(e.target.value)}><option value="COMPANY">{t('elevation.theWholeCompany')}</option><option value="OWN">{t('elevation.myOwnRecords')}</option></select>
            </Field>
            <Field label={t('elevation.forHowManyHours')} name="hours" error={error} hint="Up to the limit set in System Parameters (default 24)"><input name="hours" type="number" min="1" max="72" step="1" required defaultValue="4" /></Field>
            <Field label={t('elevation.reasonWhatNeedsDoing')} name="reason" error={error}><textarea name="reason" rows="3" required minLength={10} maxLength={500} /></Field>
          </div>
          {error?.form && <p className="field-error" role="alert">{error.form}{error.correlationId && <>{' '}{t('elevation.correlationId2')}{' '}<code>{error.correlationId}</code>)</>}</p>}
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={request.isPending || !roles.isSuccess}>{request.isPending ? t('elevation.sending') : t('elevation.sendTheRequest')}</button></div>
        </form>
      ) : <div className="state"><h2>{t('elevation.notAvailable')}</h2><p>{t('elevation.yourRoleDoesNot')}</p></div>}

      <h2 ref={listTitle} tabIndex={-1}>{t('elevation.myRequests')}</h2>
      <div className="toolbar">
        <AuditListFilters>
          <label className="field field-inline"><span>{t('elevation.searchRequests')}</span>
            <input type="search" maxLength={100} value={q} onChange={ev => filter({ q: ev.target.value })} />
          </label>
          <label className="field field-inline"><span>{t('elevation.status')}</span>
            <select value={status} onChange={ev => filter({ status: ev.target.value })}>
              <option value="">{t('assignments.statusAny')}</option>
              {['REQUESTED', 'ACTIVE', 'REJECTED', 'CANCELLED', 'EXPIRED', 'REVOKED'].map(code =>
                <option key={code} value={code}>{t(`elevation.status${code}`)}</option>)}
            </select>
          </label>
          <label className="field field-inline"><span>{t('elevation.requestOrder')}</span>
            <select value={sort} onChange={ev => filter({ sort: ev.target.value })}>
              <option value="-createdAt">{t('elevation.newest')}</option><option value="createdAt">{t('elevation.oldest')}</option>
            </select>
          </label>
        </AuditListFilters>
      </div>
      <QueryState query={list} what="your requests" permission="iam.elevation.request" />
      {list.isSuccess && !list.isPlaceholderData && rows.length === 0 && <div className="state"><h2>{t('elevation.noRequests')}</h2><p>{q || status ? t('elevation.noMatches') : t('elevation.yourElevatedAccessRequests')}</p></div>}
      {rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('elevation.myElevatedAccessRequests')}</caption>
              <thead><tr><th>{t('elevation.role')}</th><th>{t('elevation.reason')}</th><th>{t('elevation.status')}</th><th>{t('elevation.time')}</th><th><span className="sr-only">{t('elevation.actions')}</span></th></tr></thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id} data-testid={`elevation-${e.id}`}>
                    <td data-label="Role"><code>{e.roleCode}</code> {e.roleName}</td>
                    <td data-label="Reason">{e.reason}</td>
                    <td data-label="Status"><StatusChip status={e.status} /></td>
                    <td data-label="Time">{remaining(e)}</td>
                    <td data-label="Actions" className="actions">
                      <button type="button" className="btn btn-small" id={`elevation-open-${e.id}`} aria-expanded={selected === e.id} aria-label={`Open request ${e.id}`} onClick={() => openRequest(e.id)}>{t('elevation.open')}</button>
                      {e.mine && e.status === 'REQUESTED' && <button type="button" className="btn btn-small" disabled={cancel.isPending} aria-label={`Cancel request ${e.id}`} onClick={async () => { setNotice(''); try { await cancel.mutateAsync(e.id); setNotice('The request was cancelled.'); } catch (err) { setNotice(errorInfo(err).form); } }}>{cancel.isPending && cancel.variables === e.id ? t('elevation.cancelling') : t('elevation.cancel')}</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun="requests" />
        </>
      )}
      {selected && <ElevationDetail id={selected} onClose={closeRequest} focusHeading />}
      <p className="muted small">{t('elevation.approversDecideOn')}{' '}<Link to="/admin/elevation-approvals">{t('elevation.elevationApprovals')}</Link>.</p>
    </section>
  );
}

/** The worklist of approvers and administrators: what waits for you, everything that is or was in force, and revoking. */
export function ElevationApprovalsPage({ session }) {
  const t = useT('iam');
  usePageTitle(t('elevation.elevationApprovals'));
  const viewAll = can(session, 'iam.elevation.view');
  const revokeRight = can(session, 'iam.elevation.revoke');
  const [tab, setTab] = useState('awaiting');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [target, setTarget] = useState(null);
  const [mode, setMode] = useState('approve');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const list = useElevations({ page, pageSize: 25, filters: tab === 'awaiting' ? { awaiting: 'true' } : tab === 'active' ? { status: 'ACTIVE' } : {} });
  const decide = useDecideElevation();
  const revoke = useRevokeElevation();
  const dialog = useRef(null);
  const revokeDialog = useRef(null);
  const rows = list.data?.data ?? [];
  const tabs = [['awaiting', 'Waiting for me'], ...(viewAll ? [['active', 'In force'], ['all', 'All']] : [])];

  return (
    <section aria-labelledby="page-title">
      <nav aria-label={t('elevation.breadcrumb')} className="breadcrumb">{t('elevation.administrationElevationApprovals')}</nav>
      <PageHeader id="page-title" title={t('elevation.elevationApprovals')} subtitle={<>{t('elevation.youSeeTheRequests')}{viewAll ? t('elevation.andEveryElevationIn') : ''}{t('elevation.nobodyApprovesTheirOwn')}</>} />
      <p role="status" className="notice" data-testid="approvals-notice">{notice}</p>
      <div role="tablist" aria-label={t('elevation.elevations')} className="toolbar">
        {tabs.map(([v, l]) => <button key={v} type="button" role="tab" aria-selected={tab === v} className={`btn${tab === v ? ' btn-primary' : ''}`} onClick={() => { setTab(v); setPage(1); }}>{l}</button>)}
      </div>
      <QueryState query={list} what="the elevations" permission="iam.elevation.request" />
      {list.data && rows.length === 0 && <div className="state"><h2>{tab === 'awaiting' ? t('elevation.nothingIsWaitingFor') : t('elevation.noElevations')}</h2></div>}
      {rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('elevation.elevations')}</caption>
              <thead><tr><th>{t('elevation.person')}</th><th>{t('elevation.role')}</th><th>{t('elevation.reason')}</th><th>{t('elevation.status')}</th><th>{t('elevation.time')}</th><th><span className="sr-only">{t('elevation.actions')}</span></th></tr></thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id} data-testid={`elevation-${e.id}`}>
                    <td data-label="Person">{e.displayName} <span className="muted">({e.username})</span></td>
                    <td data-label="Role"><code>{e.roleCode}</code>{e.financial ? " " + t('elevation.financial2') : ''}</td>
                    <td data-label="Reason">{e.reason}</td>
                    <td data-label="Status"><StatusChip status={e.status} /></td>
                    <td data-label="Time">{remaining(e)}</td>
                    <td data-label="Actions" className="actions">
                      <button type="button" className="btn btn-small" aria-label={`Open elevation ${e.id}`} onClick={() => setSelected(e.id)}>{t('elevation.open')}</button>
                      {e.awaitingMe && <><button type="button" className="btn btn-small btn-primary" aria-label={`Approve elevation ${e.id}`} onClick={() => { setTarget(e); setMode('approve'); setError(null); dialog.current?.showModal(); }}>{t('elevation.approve')}</button><button type="button" className="btn btn-small" aria-label={`Reject elevation ${e.id}`} onClick={() => { setTarget(e); setMode('reject'); setError(null); dialog.current?.showModal(); }}>{t('elevation.reject')}</button></>}
                      {revokeRight && ['ACTIVE', 'REQUESTED'].includes(e.status) && <button type="button" className="btn btn-small" aria-label={`Revoke elevation ${e.id}`} onClick={() => { setTarget(e); setError(null); revokeDialog.current?.showModal(); }}>{t('elevation.revoke')}</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun="elevations" />
        </>
      )}
      {selected && <ElevationDetail id={selected} onClose={() => setSelected(null)} />}

      <FormDialog
        dialogRef={dialog}
        title={target ? `${mode === 'approve' ? 'Approve' : 'Reject'} ${target.roleCode} for ${target.username}` : t('elevation.decide')}
        submitLabel={mode === 'approve' ? 'Approve' : 'Reject'}
        error={error}
        busy={decide.isPending}
        reason={false}
        onSubmit={async (f) => {
          setError(null);
          try {
            await decide.mutateAsync({ id: target.id, action: mode, comment: String(f.get('comment') ?? '') || undefined });
            dialog.current?.close();
            setNotice(mode === 'approve' ? `You approved the request of ${target.username}.` : `You rejected the request of ${target.username}.`);
          } catch (err) { setError(errorInfo(err)); }
        }}
      >
        {target && <p className="muted">{t('elevation.asksForForHour', { displayName: target.displayName ?? '', roleCode: target.roleCode ?? '', requestedHours: target.requestedHours ?? '', reason: target.reason ?? '' })}</p>}
        <Field label={mode === 'approve' ? t('elevation.commentOptional') : t('elevation.commentRequiredMin5')} name="comment" error={error}><textarea name="comment" rows="2" maxLength={500} required={mode === 'reject'} minLength={mode === 'reject' ? 5 : undefined} /></Field>
      </FormDialog>
      <FormDialog
        dialogRef={revokeDialog}
        title={target ? `Revoke ${target.roleCode} for ${target.username}` : t('elevation.revoke')}
        submitLabel="Revoke now"
        error={error}
        busy={revoke.isPending}
        onSubmit={async (f) => {
          setError(null);
          try {
            await revoke.mutateAsync({ id: target.id, reason: String(f.get('reason')) });
            revokeDialog.current?.close();
            setNotice(`The elevation of ${target.username} was revoked and ended at once.`);
          } catch (err) { setError(errorInfo(err)); }
        }}
      >
        <p className="muted">{t('elevation.theAccessEndsOn')}</p>
      </FormDialog>
    </section>
  );
}
