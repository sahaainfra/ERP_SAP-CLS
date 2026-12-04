import AuditListFilters from '../../core/pages/AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from '../../core/pages/useAuditListLocation.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { Field, FormDialog, Link, Pager, QueryState, can, downloadCsv, errorInfo, usePageTitle } from '../../core/pages/ui.jsx';
import { useDormant, useResolveViolation, useScanDormant, useScanViolations, useSodViolation, useSodViolations } from '../api/privileged.js';
import { SeverityChip, StatusChip } from '../components/privilegedCommon.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../../platform/design/Kpi.jsx';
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
    return () => {
      dialog.removeEventListener('close', onClose);
      document.getElementById(`open-violation-${id}`)?.focus();
    };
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
      submitLabel={mode === 'ACCEPT' ? 'Accept the risk' : 'Take the role away'}
      error={error}
      busy={resolve.isPending}
      onSubmit={async (f) => {
        setError(null);
        try {
          const role = String(f.get('role') ?? '');
          const holding = v.holdings.find((h) => `${h.role}|${h.assignmentId ?? ''}` === role);
          await resolve.mutateAsync({ id, action: mode, ...(mode === 'REMOVE_ROLE' ? { roleCode: holding?.assignmentId ? undefined : holding?.role, assignmentId: holding?.assignmentId ?? undefined } : {}), reason: String(f.get('reason')) });
          dialogRef.current?.close();
          onDone(mode === 'ACCEPT' ? `The risk of ${v.ruleCode} for ${v.user} was accepted.` : `The role was taken away from ${v.user}; the conflict is re-checked.`);
        } catch (err) { setError(errorInfo(err)); }
      }}
    >
      <QueryState query={detail} what="the violation" permission="iam.sod.view" />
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
          <div className={`tile ${s.open ? 'tile-bad' : 'tile-ok'}`}><span>{t('sodViolations.open')}</span><strong>{s.open}</strong></div>
          <div className="tile"><span>{t('sodViolations.blockedAttempts')}</span><strong>{s.blocked}</strong></div>
          <div className="tile"><span>{t('sodViolations.resolved')}</span><strong>{s.resolved}</strong></div>
          <div className="tile"><span>{t('sodViolations.riskAccepted')}</span><strong>{s.accepted}</strong></div>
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
        <button type="button" className="btn" onClick={exportCsv} disabled={rows.length === 0}>{t('sodViolations.exportCsv')}</button>
        {can(session, 'iam.sod.resolve') && <button type="button" className="btn btn-primary" disabled={scan.isPending} onClick={async () => { setScanError(''); try { const r = await scan.mutateAsync(); setNotice(`Checked ${r.users} people: ${r.conflicts} conflict(s) found.`); } catch (err) { setScanError(errorInfo(err).form); } }}>{scan.isPending ? t('sodViolations.scanning') : t('sodViolations.scanNow')}</button>}
      </div>
      {scanError && <p className="field-error" role="alert">{scanError}</p>}
      <QueryState query={list} what="the violations" permission="iam.sod.view" />
      {list.isSuccess && !list.isPlaceholderData && rows.length === 0 && <div className="state"><h2>{t('sodViolations.noViolations')}</h2><p>{t('sodViolations.nothingMatchesThoseFilters')}</p></div>}
      {rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('sodViolations.segregationOfDutiesViolations')}</caption>
              <thead><tr><th>{t('sodViolations.detected')}</th><th>{t('sodViolations.person')}</th><th>{t('sodViolations.rule')}</th><th>{t('sodViolations.severity')}</th><th>{t('sodViolations.whatHappened')}</th><th>{t('sodViolations.status')}</th><th><span className="sr-only">{t('sodViolations.actions')}</span></th></tr></thead>
              <tbody>
                {rows.map((v) => (
                  <tr key={v.id} data-testid={`violation-${v.id}`}>
                    <td data-label="Detected">{formatDateTime(v.detectedAt)}</td>
                    <td data-label="Person">{v.user}</td>
                    <td data-label="Rule"><code>{v.ruleCode}</code> {v.ruleName}</td>
                    <td data-label="Severity"><SeverityChip severity={v.severity} /></td>
                    <td data-label="What happened">{v.source === 'ASSIGNMENT' ? `Holds both sides: ${(v.detail.a ?? []).join(', ')} and ${(v.detail.b ?? []).join(', ')}` : `${v.outcome === 'BLOCKED' ? 'Tried' : 'Did'} ${v.detail.doing} after ${v.detail.did} on ${v.documentType} ${v.documentId}`}</td>
                    <td data-label="Status"><StatusChip status={v.status} /></td>
                    <td data-label="Actions">{v.status === 'OPEN' && <button type="button" className="btn btn-small" id={`open-violation-${v.id}`} aria-label={`Open violation ${v.id}`} onClick={() => update({ violation: v.id }, true)}>{can(session, 'iam.sod.resolve') || (v.source === 'ASSIGNMENT' && can(session, 'iam.user.manage')) ? t('sodViolations.dealWithIt') : t('sodViolations.view')}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun="violations" />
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
        {can(session, 'iam.sod.resolve') && <button type="button" className="btn btn-primary" disabled={scan.isPending} onClick={async () => { try { const r = await scan.mutateAsync(); setNotice(`${r.dormant} dormant account(s); ${r.suspended.length} suspended${r.skipped.length ? `; ${r.skipped.length} kept (${r.skipped.map((x) => `${x.user}: ${x.why}`).join(', ')})` : ''}.`); } catch (err) { setNotice(errorInfo(err).form); } }}>{scan.isPending ? t('sodViolations.checking') : t('sodViolations.checkNow')}</button>}
      </div>
      <QueryState query={list} what="the dormant accounts" permission="iam.sod.view" />
      {list.isSuccess && !list.isPlaceholderData && rows.length === 0 && <div className="state"><h2>{t('sodViolations.noDormantAccounts')}</h2><p>{t('sodViolations.everybodyHasSignedIn')}{' '}{policy?.days ?? 90}{' '}{t('sodViolations.days')}</p></div>}
      {rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('sodViolations.dormantAccounts')}</caption>
              <thead><tr><th>{t('sodViolations.person')}</th><th>{t('sodViolations.roles')}</th><th>{t('sodViolations.lastSignIn')}</th><th>{t('sodViolations.days2')}</th><th>{t('sodViolations.state')}</th></tr></thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id} data-testid={`dormant-${u.username}`}>
                    <td data-label="Person">{can(session, 'iam.user.view') ? <Link to={`/admin/users?user=${u.id}`}>{u.displayName}</Link> : u.displayName} <span className="muted">({u.username})</span></td>
                    <td data-label="Roles">{u.roles.join(', ') || t('sodViolations.none')}</td>
                    <td data-label="Last sign-in">{u.neverSignedIn ? t('sodViolations.neverSignedIn') : formatDateTime(u.lastLoginAt)}</td>
                    <td data-label="Days">{u.days}</td>
                    <td data-label="State">{u.lifecycle}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun="accounts" />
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
    <section className="audit-list" aria-labelledby="page-title">
      <nav aria-label={t('sodViolations.breadcrumb')} className="breadcrumb">{t('sodViolations.administrationSegregationOfDuties')}</nav>
      <PageHeader id="page-title" title={t('sodViolations.violationsDormantAccounts')} />
      <div role="tablist" onKeyDown={onTabKey} aria-label={t('sodViolations.report')} className="toolbar">
        <button type="button" role="tab" tabIndex={tab === 'violations' ? 0 : -1} id="tab-violations" aria-selected={tab === 'violations'} aria-controls="panel-violations" className={`btn${tab === 'violations' ? ' btn-primary' : ''}`} onClick={() => setTab('violations')}>{t('sodViolations.violations')}</button>
        <button type="button" role="tab" tabIndex={tab === 'dormant' ? 0 : -1} id="tab-dormant" aria-selected={tab === 'dormant'} aria-controls="panel-dormant" className={`btn${tab === 'dormant' ? ' btn-primary' : ''}`} onClick={() => setTab('dormant')}>{t('sodViolations.dormantAccounts')}</button>
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>{tab === 'violations' ? <ViolationsTab session={session} location={location} /> : <DormantTab session={session} location={location} />}</div>
    </section>
  );
}
