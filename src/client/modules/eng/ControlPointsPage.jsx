import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ConfirmDialog } from '../../platform/feedback/Dialogs.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { useControl, useControlOptions, useControls, useCreateControl, useRemoveControl, useUpdateControl } from '../../platform/protocol/api.js';
import { Field, Link, can, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useUnsavedGuard, confirmLeave } from '../../platform/forms/guard.js';
import './ProtocolPages.css';
import { useOnline } from '../../platform/device/layout.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Control Points Registry (part 04.04, section 7.1; Administration > Controls): every control point of the company with its stage, how hard it acts (enforcement), the mode
// it is in (OFF, OBSERVE, WARN, ENFORCE), its thresholds and its owner, and for the ones being observed what they would have stopped. A control that is in ENFORCE, or is going
// there, is changed only through the approval of its owner and then the auditor or director; and goes to ENFORCE only after the days of observation the company set.
export const MODE = { OFF: ['cancelled', 'alertRules.off'], OBSERVE: ['draft', 'engChoice.Observe'], WARN: ['returned', 'engChoice.Warn'], ENFORCE: ['approved', 'engChoice.Enforce'] };
export const ENFORCEMENT = { BLOCK: 'engChoice.Blocks', EXCEPTION: 'engChoice.NeedsAnException', WARN: 'engChoice.Warns', MONITOR: 'engChoice.Monitors' };
const STAGES = { PLAN: 'engChoice.Plan', VERIFY: 'engChoice.Verify', APPROVE: 'mobileApprovals.approve', EXECUTE: 'engChoice.Execute', RECORD: 'alertRules.record', MONITOR: 'engChoice.Monitor', RECONCILE: 'engChoice.Reconcile', CLOSE: 'alertRules.close' };

function Edit({ code, options, canManage, onClose, setNotice }) {
  const t = useT('eng');
  const modeLabels = useEngLabels(MODE);
  const enforcementLabels = useEngLabels(ENFORCEMENT);
  const query = useControl(code);
  const update = useUpdateControl();
  const [error, setError] = useState(null);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);
  const online = useOnline();
  const c = query.data;
  if (query.isPending) return <Skeleton label={t('controlPoints.loadingTheControlPoint')} rows={3} />;
  if (query.isError) return <ErrorState title={t('controlPoints.theControlPointCould')} error={query.error} onRetry={() => query.refetch()} />;
  const s = c.stats;
  const save = (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const thresholds = {};
    for (const k of Object.keys(c.thresholds)) { const raw = String(f.get(`t-${k}`)).trim(); thresholds[k] = raw !== '' && !Number.isNaN(Number(raw)) ? Number(raw) : raw; }
    const body = { code: c.code, mode: String(f.get('mode')), enforcement: String(f.get('enforcement')), thresholds, evidenceRequired: f.get('evidence') === 'on', escalationLevel: Number(f.get('level')), ownerRole: String(f.get('owner')), emergencyAllowed: f.get('emergency') === 'on', description: String(f.get('description')), version: c.version, ...(String(f.get('reason')).trim() ? { reason: String(f.get('reason')).trim() } : {}) };
    setError(null);
    update.mutate(body, {
      onSuccess: (r) => { setNotice(r.applied ? `${c.code} saved.` : `${c.code}: the change is waiting for approval by the owner and then the auditor or director.`); onClose(); },
      onError: (er) => setError(errorInfo(er)),
    });
  };
  return (
    <section className="card" aria-label={t('engDetail.control', { a: c.code })} data-testid="cp-edit">
      <h2>{c.code}</h2>
      <p>{c.description}</p>
      <ul className="srch-meta" aria-label={t('controlPoints.observation')} data-testid="cp-stats">
        <li>{t('controlPoints.observed')}{' '}<strong>{s.days}</strong>{' '}{t('controlPoints.ofDays', { requiredDays: s.requiredDays ?? '' })}{s.ready ? " " + t('controlPoints.enoughToEnforce') : ''}</li>
        <li>{t('controlPoints.wouldHaveBlocked')}{' '}<strong>{s.wouldBlock + s.wouldRequireException}</strong></li><li>{t('controlPoints.wouldHaveWarned')}{' '}<strong>{s.wouldWarn}</strong></li>
        <li>{t('controlPoints.blocked')}{' '}<strong>{s.blocked + s.exceptionRequired}</strong></li><li>{t('controlPoints.excepted')}{' '}<strong>{s.excepted}</strong></li><li>{t('controlPoints.valueAtRisk')}{' '}<strong>₹{Number(s.valueAtRisk).toLocaleString('en-IN')}</strong></li>
      </ul>
      {c.pendingChangeId && <p role="status" className="notice">{t('controlPoints.aChangeOfThis')}{c.changes.find((x) => x.status === 'PENDING')?.instanceId ? <> — <Link to={`/workflow/instance?id=${c.changes.find((x) => x.status === 'PENDING').instanceId}`}><Truncate text={t('controlPoints.followIt')} /></Link></> : ''}{t('controlPoints.itCannotBeChanged')}</p>}
      <form onChange={() => setDirty(true)} className="form-grid" onSubmit={save} aria-label={t('controlPoints.changeTheControlPoint')}>
        <Field label={t('controlPoints.mode')} name="mode" error={error}><select name="mode" defaultValue={c.mode} disabled={!canManage || Boolean(c.pendingChangeId)}>{Object.entries(modeLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={t('controlPoints.enforcement')} name="enforcement" error={error}><select name="enforcement" defaultValue={c.enforcement} disabled={!canManage || Boolean(c.pendingChangeId)}>{Object.entries(enforcementLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        {Object.entries(c.thresholds).map(([k, v]) => <Field key={k} label={t('engDetail.threshold', { a: k })} name={`t-${k}`} error={error}><input name={`t-${k}`} defaultValue={String(v)} disabled={!canManage || Boolean(c.pendingChangeId)} /></Field>)}
        <Field label={t('controlPoints.levelOfApprovalFor')} name="level" error={error}><select name="level" defaultValue={c.escalationLevel} disabled={!canManage || Boolean(c.pendingChangeId)}><option value="1">{t('controlPoints.level1ProjectManager')}</option><option value="2">{t('controlPoints.level2ProjectDirector')}</option><option value="3">{t('controlPoints.level3Director')}</option></select></Field>
        <Field label={t('controlPoints.owner')} name="owner" error={error}><select name="owner" defaultValue={c.ownerRole} disabled={!canManage || Boolean(c.pendingChangeId)}>{options.roles.map((r) => <option key={r} value={r}>{r}</option>)}</select></Field>
        <Field label={t('controlPoints.description')} name="description" error={error}><input name="description" defaultValue={c.description} minLength={10} maxLength={300} disabled={!canManage || Boolean(c.pendingChangeId)} /></Field>
        <label className="check"><input type="checkbox" name="evidence" defaultChecked={c.evidenceRequired} disabled={!canManage || Boolean(c.pendingChangeId)} />{' '}{t('controlPoints.evidenceIsRequiredFor')}</label>
        <label className="check"><input type="checkbox" name="emergency" defaultChecked={c.emergencyAllowed} disabled={!canManage || Boolean(c.pendingChangeId)} />{' '}{t('controlPoints.anEmergencyExceptionMay')}</label>
        <Field label={t('controlPoints.reasonForTheChange')} name="reason" error={error} hint={t('engHint.neededWhenTheControlIsIn')}><input name="reason" maxLength={500} disabled={!canManage || Boolean(c.pendingChangeId)} /></Field>
        {!online && <p role="status">{t('protocol.offlineDraft')}</p>}
      {error && <p role="alert" className="error">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}</p>}
        <ActionBar>{canManage && !c.pendingChangeId && <button type="submit" className="btn btn-primary" disabled={!online || update.isPending} aria-busy={update.isPending}><Truncate text={t('controlPoints.save')} /></button>}<button type="button" className="btn" onClick={onClose}><Truncate text={t('controlPoints.close')} /></button></ActionBar>
      </form>
      {c.recent.length > 0 && (
        <>
          <h3><Truncate text={t('controlPoints.whatThisControlFound')} lines={2} /></h3>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('controlPoints.recentFindings')}>
            <table className="grid"><thead><tr><th>{t('controlPoints.when')}</th><th>{t('controlPoints.result')}</th><th>{t('controlPoints.for')}</th><th>{t('controlPoints.by')}</th></tr></thead>
              <tbody>{c.recent.map((r) => <tr key={r.id}><td data-label={t('controlPoints.when')}>{formatDateTime(r.at)}</td><td data-label={t('controlPoints.result')}>{r.result.replaceAll('_', ' ').toLowerCase()}</td><td data-label={t('controlPoints.for')}>{r.details.ref ?? `${r.entity} ${r.entityId}`}</td><td data-label={t('controlPoints.by')}>{r.user}</td></tr>)}</tbody></table>
          </div>
        </>
      )}
      {c.changes.length > 0 && (
        <>
          <h3><Truncate text={t('controlPoints.changes')} lines={2} /></h3>
          <ul className="lp-list">{c.changes.map((x) => <li key={x.id}>{t('controlPoints.to', { from: x.from ?? '', to: x.to ?? '' })}: {x.status.toLowerCase()} ({x.requestedBy}, {formatDateTime(x.at)}){x.reason ? ` — ${x.reason}` : ''}{x.instanceId ? <> <Link to={`/workflow/instance?id=${x.instanceId}`}><Truncate text={t('controlPoints.approval')} /></Link></> : ''}</li>)}</ul>
        </>
      )}
    </section>
  );
}

function NewControl({ options, onClose, setNotice }) {
  const t = useT('eng');
  const stagesLabels = useEngLabels(STAGES);
  const enforcementLabels = useEngLabels(ENFORCEMENT);
  const create = useCreateControl();
  const [error, setError] = useState(null);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);
  const online = useOnline();
  const submit = (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const limit = String(f.get('limit')).trim();
    const body = { code: String(f.get('code')).trim().toUpperCase(), module: String(f.get('module')).trim(), stage: String(f.get('stage')), description: String(f.get('description')), enforcement: String(f.get('enforcement')),
      rule: { field: String(f.get('field')).trim(), op: String(f.get('op')), threshold: 'limit' }, thresholds: { limit: Number.isNaN(Number(limit)) ? limit : Number(limit) }, evidenceRequired: f.get('evidence') === 'on', escalationLevel: Number(f.get('level')), ownerRole: String(f.get('owner')), emergencyAllowed: f.get('emergency') === 'on' };
    setError(null);
    create.mutate(body, { onSuccess: (c) => { setNotice(t('engMessage.defined', { value: c.code })); onClose(); }, onError: (er) => setError(errorInfo(er)) });
  };
  return (
    <form onChange={() => setDirty(true)} className="form-grid card" onSubmit={submit} aria-label={t('controlPoints.newControlPoint')}>
      <h2><Truncate text={t('controlPoints.newControlPoint')} lines={2} /></h2>
      <Field label={t('controlPoints.code')} name="code" error={error} hint={t('engHint.cpModuleNnForExampleCp')}><input name="code" required pattern="CP-[A-Za-z]{2,8}-\d{2,3}" /></Field>
      <Field label={t('controlPoints.module')} name="module" error={error}><input name="module" required pattern="[a-z][a-z0-9_]{1,19}" placeholder={t('controlPoints.proc')} /></Field>
      <Field label={t('controlPoints.stage')} name="stage" error={error}><select name="stage" defaultValue="VERIFY">{options.stages.map((s) => <option key={s} value={s}>{stagesLabels[s]}</option>)}</select></Field>
      <Field label={t('controlPoints.whatItControls')} name="description" error={error}><input name="description" required minLength={10} maxLength={300} /></Field>
      <Field label={t('controlPoints.failsWhenTheField')} name="field" error={error} hint={t('engHint.aFieldOfTheDocumentFor')}><input name="field" required /></Field>
      <Field label={t('controlPoints.is')} name="op" error={error}><select name="op" defaultValue="gt"><option value="gt">{t('controlPoints.above')}</option><option value="gte">{t('controlPoints.atLeast')}</option><option value="lt">{t('controlPoints.below')}</option><option value="lte">{t('controlPoints.atMost')}</option><option value="eq">{t('controlPoints.equalTo')}</option><option value="ne">{t('controlPoints.notEqualTo')}</option></select></Field>
      <Field label={t('controlPoints.theLimit')} name="limit" error={error}><input name="limit" required /></Field>
      <Field label={t('controlPoints.enforcement')} name="enforcement" error={error}><select name="enforcement" defaultValue="EXCEPTION">{Object.entries(enforcementLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label={t('controlPoints.levelOfApprovalFor')} name="level" error={error}><select name="level" defaultValue="1"><option value="1">{t('controlPoints.level1ProjectManager')}</option><option value="2">{t('controlPoints.level2ProjectDirector')}</option><option value="3">{t('controlPoints.level3Director')}</option></select></Field>
      <Field label={t('controlPoints.owner')} name="owner" error={error}><select name="owner" defaultValue="SYSADM">{options.roles.map((r) => <option key={r} value={r}>{r}</option>)}</select></Field>
      <label className="check"><input type="checkbox" name="evidence" />{' '}{t('controlPoints.evidenceIsRequiredFor')}</label>
      <label className="check"><input type="checkbox" name="emergency" />{' '}{t('controlPoints.anEmergencyExceptionMay2')}</label>
      {!online && <p role="status">{t('protocol.offlineDraft')}</p>}
      {error && <p role="alert" className="error">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}</p>}
      <ActionBar><button type="submit" className="btn btn-primary" disabled={!online || create.isPending} aria-busy={create.isPending}><Truncate text={t('controlPoints.define')} /></button><button type="button" className="btn" onClick={onClose}><Truncate text={t('controlPoints.cancel')} /></button></ActionBar>
    </form>
  );
}

export default function ControlPointsPage({ session }) {
  const t = useT('eng');
  const stagesLabels = useEngLabels(STAGES);
  const enforcementLabels = useEngLabels(ENFORCEMENT);
  const modeLabels = useEngLabels(MODE);
  const controlColumns = useMemo(() => [
    { key: 'code', label: t('controlPoints.code') },
    { key: 'stage', label: t('controlPoints.stage'), value: r => stagesLabels[r.stage] },
    { key: 'enforcement', label: t('controlPoints.enforcement'), value: r => enforcementLabels[r.enforcement] },
    { key: 'mode', label: t('controlPoints.setting'), type: 'status', order: Object.keys(modeLabels), labels: Object.fromEntries(Object.entries(modeLabels).map(([k, v]) => [k, v[1]])) },
    { key: 'thresholds', label: t('controlPoints.thresholds'), value: r => Object.entries(r.thresholds).map(([key, value]) => key + ' ' + value).join(' ') },
    { key: 'ownerRole', label: t('controlPoints.owner') },
    { key: 'days', label: t('controlPoints.observedDays'), type: 'number', value: r => r.mode === 'OFF' ? null : r.stats.days },
    { key: 'wouldAffect', label: t('controlPoints.wouldHaveStopped'), type: 'number', value: r => r.stats.wouldAffect },
  ], [t, stagesLabels, enforcementLabels, modeLabels]);
  usePageTitle(t('controlPoints.controlPoints'));
  const [filters, setFilters] = useState({ module: '', mode: '', stage: '', q: '' });
  const [open, setOpen] = useState(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');
  const [removing, setRemoving] = useState(null);
  const [error, setError] = useState(null);
  const list = useControls(filters);
  const options = useControlOptions();
  const remove = useRemoveControl();
  const canManage = can(session, 'eng.pcs.manage');
  if (list.error?.status === 403) return <NoPermission what={t('engWhat.theControlPoints')} permission="eng.pcs.view" />;
  const data = list.data;
  return (
    <section className="protocol-page eng-workspace" aria-labelledby="cp-title" data-testid="control-points">
      <PageHeader id="cp-title" title={t('controlPoints.controlPoints')} subtitle={t('controlPoints.whatTheCompanyChecks')} />
      {notice && <p role="status" className="notice" data-testid="cp-notice">{notice}</p>}
      {error && <p role="alert" className="error">{error.form}</p>}
      <div className="srch-tools">{canManage && !creating && <button type="button" className="btn btn-primary" onClick={() => { if (confirmLeave()) { setOpen(null); setCreating(true); } }}><Truncate text={t('controlPoints.newControlPoint')} /></button>}<Link to="/admin/reason-codes"><Truncate text={t('controlPoints.reasonCodes')} /></Link><Link to="/controls/exceptions"><Truncate text={t('controlPoints.exceptionsRegister')} /></Link></div>
      {(creating || open) && options.isError && <ErrorState title={t('controlPoints.theControlPointsCould')} error={options.error} onRetry={() => options.refetch()} />}
      {creating && options.data && <NewControl options={options.data} onClose={() => setCreating(false)} setNotice={setNotice} />}
      <form className="srch-form" role="search" aria-label={t('controlPoints.filterTheControlPoints')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{t('controlPoints.module')}</span><select value={filters.module} onChange={(e) => setFilters({ ...filters, module: e.target.value })}><option value="">{t('controlPoints.allModules')}</option>{(data?.modules ?? []).map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
        <label className="field"><span>{t('controlPoints.mode')}</span><select value={filters.mode} onChange={(e) => setFilters({ ...filters, mode: e.target.value })}><option value="">{t('controlPoints.anyMode')}</option>{Object.entries(modeLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{t('controlPoints.stage')}</span><select value={filters.stage} onChange={(e) => setFilters({ ...filters, stage: e.target.value })}><option value="">{t('controlPoints.anyStage')}</option>{Object.entries(stagesLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{t('controlPoints.codeOrWords')}</span><input type="search" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} /></label>
      </form>
      {open && options.data && <Edit key={open} code={open} options={options.data} canManage={canManage} onClose={() => setOpen(null)} setNotice={setNotice} />}
      {list.isPending && <Skeleton label={t('controlPoints.loadingTheControlPoints')} rows={4} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={t('controlPoints.theControlPointsCould')} error={list.error} onRetry={() => list.refetch()} />}
      {data && (data.rows.length === 0 ? <EmptyState title={t('controlPoints.noControlPointMatches')} message={t('engMessage.changeTheFiltersOrDefineA')} /> : (
        <PlainTable title={t('controlPoints.controlPoints2')} rows={data.rows} columns={controlColumns} actions={t('controlPoints.actions')}>
          {(c) => (
          <tr key={c.code} data-testid={`cp-row-${c.code}`}>
            <th scope="row" data-label={t('controlPoints.code')}><code>{c.code}</code><br /><span className="muted small"><Truncate text={c.description} lines={2} /></span></th>
            <td data-label={t('controlPoints.stage')}>{stagesLabels[c.stage]}</td><td data-label={t('controlPoints.enforcement')}>{enforcementLabels[c.enforcement]}</td>
            <td data-label={t('controlPoints.mode')}><StatusBadge status={modeLabels[c.mode][0]} label={modeLabels[c.mode][1]} />{c.pendingChangeId ? <><br /><span className="muted small">{t('controlPoints.changeWaiting')}</span></> : null}</td>
            <td data-label={t('controlPoints.thresholds')} className="small">{Object.entries(c.thresholds).map(([k, v]) => `${k}: ${v}`).join(', ') || '—'}</td>
            <td data-label={t('controlPoints.owner')}>{c.ownerRole}</td><td className="num" data-label={t('controlPoints.observedDays')}>{c.mode === 'OFF' ? '—' : `${c.stats.days} / ${c.stats.requiredDays}`}</td>
            <td className="num" data-label={t('controlPoints.wouldHaveStopped')}>{c.stats.wouldAffect}</td>
            <td data-label={t('controlPoints.actions')}><button type="button" className="btn btn-small" onClick={() => { if (confirmLeave()) { setCreating(false); setOpen(c.code); } }}>{canManage ? t('controlPoints.open') : t('controlPoints.view')}<span className="sr-only"> {c.code}</span></button>
              {canManage && c.mode === 'OFF' && !c.rule.ref && <button type="button" className="btn btn-small" onClick={() => setRemoving(c.code)}>{t('controlPoints.remove')}<span className="sr-only"> {c.code}</span></button>}</td>
          </tr>)}
        </PlainTable>
      ))}
      <ConfirmDialog open={Boolean(removing)} title={t('engDetail.removeQuestion', { a: removing })} text={t('engText.theControlPointStopsExistingFor')} confirmLabel={t('engConfirmLabel.remove')} danger
        onConfirm={async () => { try { await remove.mutateAsync(removing); setNotice(t('engMessage.removed', { value: removing })); setRemoving(null); } catch (e) { setRemoving(null); setError(errorInfo(e)); } }} onCancel={() => setRemoving(null)} />
    </section>
  );
}
