import QueryState from '../components/QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import '../iam.css';
import AuditListFilters from '../../core/pages/AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from '../../core/pages/useAuditListLocation.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { Field, FormDialog, Link, Pager, can, downloadCsv, errorInfo, usePageTitle } from '../../core/pages/ui.jsx';
import { useDormant, useResolveViolation, useScanDormant, useScanViolations, useSodViolation, useSodViolations } from '../api/privileged.js';
import { SeverityChip, StatusChip } from '../components/privilegedCommon.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../../platform/design/Kpi.jsx';
import { useT } from '../../../platform/i18n/index.js';

/** The remedy for one violation: take a role away (system administrator) or accept the risk with a reason (auditor, director). */
function ResolveDialog({ id, session, onClose, onDone }) {
  const t = useT('iam');
  const detail = useSodViolation(id);
  const dialogRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    dialog.addEventListener('close', onClose);
    return () => dialog.removeEventListener('close', onClose);
  }, [id, onClose]);
  const resolve = useResolveViolation();
  const [error, setError] = useState(null);
  const [choice, setMode] = useState('ACCEPT');
  const v = detail.isSuccess ? detail.data : null;
  const canRemove = v?.status === 'OPEN' && can(session, 'iam.user.manage') && v.source === 'ASSIGNMENT' && v.holdings.length > 0;
  const canAccept = v?.status === 'OPEN' && can(session, 'iam.sod.resolve');
  const mode = canRemove && (!canAccept || choice === 'REMOVE_ROLE') ? 'REMOVE_ROLE' : 'ACCEPT';
  return (
    <FormDialog
      dialogRef={dialogRef}
      canSubmit={Boolean(canAccept || canRemove)}
      reason={false}
      title={v ? `${v.ruleCode}: ${v.user}` : t('sodViolations.dealWithAViolation')}
      submitLabel={mode === 'ACCEPT' ? t('feedback.acceptRisk') : t('feedback.takeRole')}
      error={error}
      busy={resolve.isPending}
      onSubmit={async (f) => {
        setError(null);
        try {
          const role = String(f.get('role') ?? '');
          const holding = v.holdings.find((h) => `${h.role}|${h.assignmentId ?? ''}` === role);
          await resolve.mutateAsync({ id, action: mode, ...(mode === 'REMOVE_ROLE' ? { roleCode: holding?.assignmentId ? undefined : holding?.role, assignmentId: holding?.assignmentId ?? undefined } : {}), reason: String(f.get('reason')) });
          dialogRef.current?.close();
          onDone(mode === 'ACCEPT' ? t('feedback.risk', { ruleCode: v.ruleCode, user: v.user }) : t('feedback.taken', { user: v.user }));
        } catch (err) { setError(errorInfo(err)); }
      }}
    >
      <QueryState query={detail} what={t('query.theViolation')} permission="iam.sod.view" />
      {v && (
        <>
          <p>{v.detail?.a ? <>{t('sodViolations.holds')}{' '}<strong>{v.detail.a.join(', ')}</strong> ({(v.detail.rolesA ?? []).join(', ')}{t('sodViolations.togetherWith')}{' '}<strong>{v.detail.b.join(', ')}</strong> ({(v.detail.rolesB ?? []).join(', ')}).</> : <>{t('sodViolations.youAlreadyDid')}{' '}<strong>{v.detail.did}</strong>{t('sodViolations.then')}{' '}<strong>{v.detail.doing}</strong>.</>}</p>
          {(canAccept || canRemove) && <fieldset className="field"><legend>{t('sodViolations.whatToDo')}</legend>
            {canAccept && <label><input type="radio" name="mode" checked={mode === 'ACCEPT'} onChange={() => setMode('ACCEPT')} />{' '}{t('sodViolations.acceptTheRiskA')}</label>}
            {canRemove && <label><input type="radio" name="mode" checked={mode === 'REMOVE_ROLE'} onChange={() => setMode('REMOVE_ROLE')} />{' '}{t('sodViolations.takeARoleAway')}</label>}
          </fieldset>}
          {mode === 'REMOVE_ROLE' && canRemove && (
            <Field label={t('sodViolations.roleToTakeAway')} name="role" error={error}>
              <select name="role" required defaultValue="">
                <option value="">{t('sodViolations.choose')}</option>
                {v.holdings.map((h) => <option key={`${h.role}-${h.assignmentId}`} value={`${h.role}|${h.assignmentId ?? ''}`}>{h.role} ({h.assignmentId ? `assignment, ${h.scopeType.toLowerCase()}` : t('sodViolations.roleList')})</option>)}
              </select>
            </Field>
          )}
          {(canAccept || canRemove) && <Field name="reason" label={t('sodViolations.resolutionReason')} error={error}>
            <textarea name="reason" rows="2" required minLength={10} maxLength={500} />
          </Field>}
        </>
      )}
    </FormDialog>
  );
}

function ViolationsTab({ session, location }) {
  const t = useT('iam');
  const { page, setPage, value, update, set } = location;
  const q = value('q').slice(0, 100);
  const status = new URLSearchParams(window.location.search).get('status') ?? 'OPEN';
  const filters = { status: status === 'ALL' ? '' : status, ruleId: value('ruleId'), source: value('source'), severity: value('severity') };
  const sort = value('sort') === 'detectedAt' ? 'detectedAt' : '-detectedAt';
  const selectedId = Number(value('violation'));
  const target = Number.isSafeInteger(selectedId) && selectedId > 0 ? selectedId : null;
  const close = useCallback(() => update({ violation: '' }), [update]);
  const [notice, setNotice] = useState('');
  const [scanError, setScanError] = useState('');
  const list = useSodViolations({ page, pageSize: 25, q, sort, filters });
  // After a reload the dialog can finish loading before the row that opened it.
  const returnTo = useRef(null);
  useEffect(() => {
    if (target) {
      returnTo.current = target;
      return;
    }
    if (!returnTo.current || list.isPending || list.isPlaceholderData) return;
    const opener = document.getElementById(`open-violation-${returnTo.current}`);
    returnTo.current = null;
    if (document.activeElement === document.body || document.activeElement?.id === 'main') opener?.focus();
  }, [target, list.isPending, list.isPlaceholderData]);
  const scan = useScanViolations();
  useAuditPageBounds(list, page, update);
  const rows = list.isPlaceholderData || list.isError ? [] : list.data?.data ?? [];
  const s = list.isSuccess ? list.data.summary : null;
  const exportCsv = () => downloadCsv('sod-violations.csv', toCsv(['Detected', 'Person', 'Rule', 'Severity', 'Source', 'Outcome', 'Status', 'Document'], rows.map((v) => [v.detectedAt, v.user, `${v.ruleCode} ${v.ruleName}`, v.severity, v.source, v.outcome, v.status, v.documentType ? `${v.documentType} ${v.documentId}` : ''])), undefined, rows.length);
  return (
    <>
      <p role="status" className="notice" data-testid="violation-notice">{notice}</p>
      {s && (
        <KpiRow data-testid="violation-summary">
          <KpiTile kind="count" label={t('sodViolations.open')} value={s.open} tone={s.open ? 'error' : 'success'} />
          <KpiTile kind="count" label={t('sodViolations.blockedAttempts')} value={s.blocked} />
          <KpiTile kind="count" label={t('sodViolations.resolved')} value={s.resolved} />
          <KpiTile kind="count" label={t('sodViolations.riskAccepted')} value={s.accepted} />
        </KpiRow>
      )}
      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{t('sodViolations.searchViolations')}</span><input type="search" maxLength={100} placeholder={t('sodViolations.searchPersonRuleOr')} value={q} onChange={(e) => { set('q', e.target.value); }} /></label>
        <AuditListFilters>
          <label className="field field-inline"><span className="sr-only">{t('sodViolations.status')}</span>
            <select aria-label={t('sodViolations.status')} value={filters.status} onChange={(e) => { set('status', e.target.value || 'ALL'); }}><option value="">{t('sodViolations.statusAny')}</option><option value="OPEN">{t('sodViolations.open')}</option><option value="BLOCKED">{t('sodViolations.blockedAttempts')}</option><option value="RESOLVED">{t('sodViolations.resolved')}</option><option value="ACCEPTED">{t('sodViolations.riskAccepted')}</option></select>
          </label>
          <label className="field field-inline"><span className="sr-only">{t('sodViolations.severity')}</span>
            <select aria-label={t('sodViolations.severity')} value={filters.severity ?? ''} onChange={(e) => { set('severity', e.target.value); }}><option value="">{t('sodViolations.severityAny')}</option><option value="BLOCK">{t('sodViolations.blocks')}</option><option value="WARN">{t('sodViolations.warns')}</option><option value="DETECT">{t('sodViolations.detects')}</option></select>
          </label>
          <label className="field field-inline"><span className="sr-only">{t('sodViolations.source')}</span>
            <select aria-label={t('sodViolations.source')} value={filters.source ?? ''} onChange={(e) => { set('source', e.target.value); }}><option value="">{t('sodViolations.sourceAny')}</option><option value="ASSIGNMENT">{t('sodViolations.whatAPersonHolds')}</option><option value="TRANSACTION">{t('sodViolations.aTransaction')}</option></select>
          </label>
          <label className="field field-inline"><span className="sr-only">{t('sodViolations.detectionOrder')}</span>
            <select value={sort} onChange={e => set('sort', e.target.value)}><option value="-detectedAt">{t('sodViolations.newestFirst')}</option><option value="detectedAt">{t('sodViolations.oldestFirst')}</option></select>
          </label>
        </AuditListFilters>
        <button type="button" className="btn" onClick={exportCsv} disabled={rows.length === 0}><Truncate text={t('sodViolations.exportCsv')} /></button>
        {can(session, 'iam.sod.resolve') && <button type="button" className="btn btn-primary" disabled={scan.isPending} onClick={async () => { setScanError(''); try { const r = await scan.mutateAsync(); setNotice(t('detail.checked', { count: r.users, conflicts: r.conflicts })); } catch (err) { setScanError(errorInfo(err).form); } }}><Truncate text={scan.isPending ? t('sodViolations.scanning') : t('sodViolations.scanNow')} /></button>}
      </div>
      {scanError && <p className="field-error" role="alert">{scanError}</p>}
      <QueryState query={list} what={t('query.theViolations')} permission="iam.sod.view" />
      {list.isSuccess && !list.isPlaceholderData && rows.length === 0 && <EmptyState title={t('sodViolations.noViolations')} message={t('sodViolations.nothingMatchesThoseFilters')} />}
      {rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('sodViolations.segregationOfDutiesViolations')}</caption>
              <thead><tr><th>{t('sodViolations.detected')}</th><th>{t('sodViolations.person')}</th><th>{t('sodViolations.rule')}</th><th>{t('sodViolations.severity')}</th><th>{t('sodViolations.whatHappened')}</th><th>{t('sodViolations.status')}</th><th><span className="sr-only">{t('sodViolations.actions')}</span></th></tr></thead>
              <tbody>
                {rows.map((v) => (
                  <tr key={v.id} data-testid={`violation-${v.id}`}>
                    <td data-label={t('sodViolations.detected')}>{formatDateTime(v.detectedAt)}</td>
                    <td data-label={t('elevation.person')}>{v.user}</td>
                    <td data-label={t('sodViolations.rule')}><code>{v.ruleCode}</code> {v.ruleName}</td>
                    <td data-label={t('sodViolations.severity')}><SeverityChip severity={v.severity} /></td>
                    <td data-label={t('sodViolations.whatHappened')}>{v.source === 'ASSIGNMENT' ? t('feedback.both', { value: (v.detail.a ?? []).join(', '), detail: (v.detail.b ?? []).join(', ') }) : t('detail.sequence', { action: t(v.outcome === 'BLOCKED' ? 'detail.tried' : 'detail.did'), doing: v.detail.doing, did: v.detail.did, type: v.documentType, id: v.documentId })}</td>
                    <td data-label={t('elevation.status')}><StatusChip status={v.status} /></td>
                    <td data-label={t('elevation.actions')}>{v.status === 'OPEN' && <button type="button" className="btn btn-small" id={`open-violation-${v.id}`} aria-label={t('sodViolations.openId', { id: v.id })} onClick={() => update({ violation: v.id }, true)}><Truncate text={can(session, 'iam.sod.resolve') || (v.source === 'ASSIGNMENT' && can(session, 'iam.user.manage')) ? t('sodViolations.dealWithIt') : t('sodViolations.view')} /></button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun={t('labels.violations')} />
        </>
      )}
      {target && <ResolveDialog key={target} id={target} onClose={close} session={session} onDone={setNotice} />}
    </>
  );
}

function DormantTab({ session, location }) {
  const t = useT('iam');
  const { page, setPage, value, update, set } = location;
  const q = value('q').slice(0, 100);
  const [notice, setNotice] = useState('');
  const list = useDormant({ page, pageSize: 25, q, sort: '-days' });
  useAuditPageBounds(list, page, update);
  const scan = useScanDormant();
  const rows = list.isPlaceholderData || list.isError ? [] : list.data?.data ?? [];
  const policy = list.isSuccess ? list.data.policy : null;
  return (
    <>
      <p className="muted">{t('sodViolations.anAccountCountsAs')}{' '}{policy?.days ?? 90}{' '}{t('sodViolations.daysWithoutASign')}{' '}{policy?.action === 'suspend' ? <strong>{t('sodViolations.suspendsThemAndEnds')}</strong> : <strong>{t('sodViolations.onlyReportsThem')}</strong>}{t('sodViolations.changeThisUnderSystem')}</p>
      <p role="status" className="notice" data-testid="dormant-notice">{notice}</p>
      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{t('sodViolations.searchAccounts')}</span><input type="search" maxLength={100} placeholder={t('sodViolations.searchPerson')} value={q} onChange={(e) => { set('q', e.target.value); }} /></label>
        {can(session, 'iam.sod.resolve') && <button type="button" className="btn btn-primary" disabled={scan.isPending} onClick={async () => { try { const r = await scan.mutateAsync(); setNotice(t('feedback.dormant', { dormant: r.dormant, length: r.suspended.length, extra: r.skipped.length ? t('detail.kept', { count: r.skipped.length, details: r.skipped.map((x) => `${x.user}: ${x.why}`).join(', ') }) : '' })); } catch (err) { setNotice(errorInfo(err).form); } }}><Truncate text={scan.isPending ? t('sodViolations.checking') : t('sodViolations.checkNow')} /></button>}
      </div>
      <QueryState query={list} what={t('query.theDormantAccounts')} permission="iam.sod.view" />
      {list.isSuccess && !list.isPlaceholderData && rows.length === 0 && <EmptyState title={t('sodViolations.noDormantAccounts')} message={<>{t('sodViolations.everybodyHasSignedIn')}{' '}{policy?.days ?? 90}{' '}{t('sodViolations.days')}</>} />}
      {rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('sodViolations.dormantAccounts')}</caption>
              <thead><tr><th>{t('sodViolations.person')}</th><th>{t('sodViolations.roles')}</th><th>{t('sodViolations.lastSignIn')}</th><th>{t('sodViolations.days2')}</th><th>{t('sodViolations.state')}</th></tr></thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id} data-testid={`dormant-${u.username}`}>
                    <td data-label={t('elevation.person')}>{can(session, 'iam.user.view') ? <Link to={`/admin/users?user=${u.id}`}>{u.displayName}</Link> : u.displayName} <span className="muted">({u.username})</span></td>
                    <td data-label={t('loginHistory.roles')}>{u.roles.join(', ') || t('sodViolations.none')}</td>
                    <td data-label={t('loginHistory.lastSignIn')}>{u.neverSignedIn ? t('sodViolations.neverSignedIn') : formatDateTime(u.lastLoginAt)}</td>
                    <td data-label={t('sodViolations.days2')}>{u.days}</td>
                    <td data-label={t('loginHistory.state')}>{u.lifecycle}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun={t('labels.accounts')} />
        </>
      )}
    </>
  );
}

/** The detective report: conflicts people hold now, transactions that were warned of or blocked, and dormant accounts. */
export default function SodViolationsPage({ session }) {
  const t = useT('iam');
  usePageTitle(t('sodViolations.segregationOfDutiesViolations2'));
  const location = useAuditListLocation();
  const tab = location.value('tab') === 'dormant' ? 'dormant' : 'violations';
  const setTab = next => {
    if (next !== tab) location.update({ tab: next, q: '', page: 1, violation: '' }, true);
  };
  const onTabKey = event => {
    const next = { ArrowRight: tab === 'violations' ? 'dormant' : 'violations',
      ArrowLeft: tab === 'violations' ? 'dormant' : 'violations', Home: 'violations', End: 'dormant' }[event.key];
    if (!next) return;
    event.preventDefault();
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return (
    <section className="iam-page audit-list" aria-labelledby="page-title">
      <nav aria-label={t('sodViolations.breadcrumb')} className="breadcrumb">{t('sodViolations.administrationSegregationOfDuties')}</nav>
      <PageHeader id="page-title" title={t('sodViolations.violationsDormantAccounts')} />
      <div role="tablist" onKeyDown={onTabKey} aria-label={t('sodViolations.report')} className="toolbar">
        <button type="button" role="tab" tabIndex={tab === 'violations' ? 0 : -1} id="tab-violations" aria-selected={tab === 'violations'} aria-controls="panel-violations" className={`btn${tab === 'violations' ? ' btn-primary' : ''}`} onClick={() => setTab('violations')}><Truncate text={t('sodViolations.violations')} /></button>
        <button type="button" role="tab" tabIndex={tab === 'dormant' ? 0 : -1} id="tab-dormant" aria-selected={tab === 'dormant'} aria-controls="panel-dormant" className={`btn${tab === 'dormant' ? ' btn-primary' : ''}`} onClick={() => setTab('dormant')}><Truncate text={t('sodViolations.dormantAccounts')} /></button>
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>{tab === 'violations' ? <ViolationsTab session={session} location={location} /> : <DormantTab session={session} location={location} />}</div>
    </section>
  );
}
