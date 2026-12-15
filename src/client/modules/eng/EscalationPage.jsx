import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import './ApprovalForms.css';
import { useEffect, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useUnsavedGuard } from '../../platform/forms/guard.js';
import { useDefinitionOptions, usePaths, usePolicies, useProposePath, useProposePolicies, useProposeSla, useSla } from '../../platform/workflow/api.js';
import { Field, Link, can, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { todayIst } from '../../platform/forms/dates.js';
import { useT } from '../../platform/i18n/index.js';

// Escalation Paths & SLA settings (part 04.02, section 7.6): the management hierarchy a late task climbs (Site, Project, Regional, Head office, Director) and the time
// each kind of document has, in working hours, with the points of reminder and escalation. A change is asked for from a date and applies to new tasks once approved.
const today = () => todayIst();

function Paths({ canManage, options }) {
  const t = useT('eng');
  const paths = usePaths();
  const propose = useProposePath();
  const [levels, setLevels] = useState(null);
  const [when, setWhen] = useState(today());
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  useUnsavedGuard(levels !== null);
  const current = paths.data?.find((p) => p.scopeType === 'COMPANY' && p.status === 'ACTIVE');
  const pending = paths.data?.find((p) => p.status === 'PENDING');
  useEffect(() => { setError(null); }, [levels]);
  if (paths.isPending) return <Skeleton label={t('escalation.loadingTheHierarchy')} rows={2} />;
  if (paths.isError) return <ErrorState title={t('escalation.theHierarchyCouldNot')} error={paths.error} onRetry={() => paths.refetch()} />;
  const shown = levels ?? current?.levels ?? [];
  const setLevel = (i, p) => setLevels(shown.map((l, k) => (k === i ? { ...l, ...p } : l)));
  const roleCodes = options.data?.roles.map(r => r.code) ?? [...new Set(shown.flatMap(level => level.roles))];
  const send = (e) => {
    e.preventDefault();
    if (propose.isPending) return;
    setError(null);
    propose.mutate({ levels: shown, effectiveFrom: when, reason }, { onSuccess: (r) => { setLevels(null); navigateTo(`/workflow/instance?id=${r.instance.id}`, { force: true }); }, onError: (er) => setError(errorInfo(er)) });
  };
  return (
    <section aria-busy={propose.isPending} inert={propose.isPending} aria-labelledby="ep-paths" data-testid="escalation-paths">
      <h2 id="ep-paths"><Truncate text={t('escalation.escalationHierarchy')} lines={2} /></h2>
      <p className="muted small">{t('escalation.aTaskThatIs')}</p>
      {pending && <p className="notice" role="note">{t('escalation.aChangeOfThe', { effectiveFrom: pending.effectiveFrom ?? '' })}).</p>}
      {canManage && options.isError && <ErrorState title={t('escalation.theHierarchyCouldNot')} error={options.error} onRetry={() => options.refetch()} />}
      <ol className="wf-diagram" aria-label={t('escalation.levels')}>
        {shown.map((l, i) => (
          <li className="wf-step" key={i}>
            <span className="wf-step-no" aria-hidden="true">{i + 1}</span>
            {canManage ? (
              <>
                <label className="field"><span>{t('escalation.levelName', { v: i + 1 })}</span><input form="ep-path-form" required minLength={2} value={l.level} maxLength={40} onChange={(e) => setLevel(i, { level: e.target.value })} /></label>
                <label className="field"><span>{t('escalation.rolesAtLevel', { v: i + 1 })}</span>
                  <select form="ep-path-form" disabled={!options.data} required multiple size={4} value={l.roles} onChange={(e) => setLevel(i, { roles: [...e.target.selectedOptions].map((o) => o.value) })}>{roleCodes.map((r) => <option key={r} value={r}>{r}</option>)}</select></label>
                <div className="wf-inline">
                  <button type="button" className="btn btn-small" disabled={i === 0} onClick={() => { const a = [...shown]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setLevels(a); }}>{t('escalation.up')}<span className="sr-only">{' '}{t('escalation.level', { v: i + 1 })}</span></button>
                  <button type="button" className="btn btn-small" disabled={i === shown.length - 1} onClick={() => { const a = [...shown]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; setLevels(a); }}>{t('escalation.down')}<span className="sr-only">{' '}{t('escalation.level', { v: i + 1 })}</span></button>
                  <button type="button" className="btn btn-small" disabled={shown.length <= 2} onClick={() => setLevels(shown.filter((_, k) => k !== i))}>{t('escalation.remove')}<span className="sr-only">{' '}{t('escalation.level', { v: i + 1 })}</span></button>
                </div>
              </>
            ) : <><strong>{l.level}</strong><span className="small">{l.roles.join(', ')}</span></>}
          </li>
        ))}
      </ol>
      {canManage && (
        <form className="form-grid" id="ep-path-form" onSubmit={send} aria-label={t('escalation.askForAChange')}>
          <div className="actions"><button type="button" className="btn" disabled={!options.data || shown.length >= 8} onClick={() => setLevels([...shown, { level: `Level ${shown.length + 1}`, roles: [] }])}><Truncate text={t('escalation.addALevel')} /></button></div>
          <Field label={t('escalation.takesEffectFrom')} name="effectiveFrom" error={error}><input type="date" required min={today()} value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
          <Field label={t('escalation.reason')} name="reason" error={error}><input required minLength={5} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
          {error && <p role="alert" className="error">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}{Object.entries(error.fields ?? {}).map(([k, v]) => <span key={k} className="small"> {k}: {v}</span>)}</p>}
          <ActionBar><button type="submit" className="btn btn-primary" disabled={levels === null || reason.trim().length < 5 || propose.isPending}><Truncate text={t('escalation.askForApproval')} /></button>{levels !== null && <button type="button" className="btn" onClick={() => setLevels(null)}><Truncate text={t('escalation.discardTheChanges')} /></button>}</ActionBar>
        </form>
      )}
    </section>
  );
}

function Sla({ canManage }) {
  const t = useT('eng');
  const sla = useSla();
  const propose = useProposeSla();
  const [edits, setEdits] = useState({});
  const [when, setWhen] = useState(today());
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  useUnsavedGuard(Object.keys(edits).length > 0);
  if (sla.isPending) return <Skeleton label={t('escalation.loadingTheSlaSettings')} rows={2} />;
  if (sla.isError) return <ErrorState title={t('escalation.theSlaSettingsCould')} error={sla.error} onRetry={() => sla.refetch()} />;
  const rows = sla.data.filter((s) => s.status === 'ACTIVE');
  const pending = sla.data.some((s) => s.status === 'PENDING');
  const val = (r, k) => edits[r.docType]?.[k] ?? r[k];
  const set = (r, k, v) => setEdits({ ...edits, [r.docType]: { ...edits[r.docType], [k]: v === '' ? '' : Number(v) } });
  const changes = Object.entries(edits).map(([docType, e]) => { const r = rows.find((x) => x.docType === docType); return { docType, hours: e.hours ?? r.hours, remindPct: e.remindPct ?? r.remindPct, escalatePct: e.escalatePct ?? r.escalatePct, secondPct: e.secondPct ?? r.secondPct }; });
  const send = (e) => {
    e.preventDefault();
    if (propose.isPending) return;
    setError(null);
    propose.mutate({ settings: changes, effectiveFrom: when, reason }, { onSuccess: (r) => { setEdits({}); navigateTo(`/workflow/instance?id=${r.instance.id}`, { force: true }); }, onError: (er) => setError(errorInfo(er)) });
  };
  return (
    <section aria-busy={propose.isPending} inert={propose.isPending} aria-labelledby="ep-sla" data-testid="sla-settings">
      <h2 id="ep-sla"><Truncate text={t('escalation.timeAllowedSla')} lines={2} /></h2>
      <p className="muted small">{t('escalation.inWorkingHoursThe')}</p>
      {pending && <p className="notice" role="note">{t('escalation.aChangeOfThe2')}</p>}
      <div className="table-wrap" tabIndex={0} role="region" aria-label={t('escalation.slaSettings')}>
        <table className="grid">
          <thead><tr><th>{t('escalation.documentType')}</th><th className="num">{t('escalation.workingHours')}</th><th className="num">{t('escalation.reminderAt')}</th><th className="num">{t('escalation.escalateAt')}</th><th className="num">{t('escalation.directorAt')}</th><th>{t('escalation.status')}</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} data-testid={`sla-${r.docType}`}>
              <th scope="row" data-label={t('escalation.documentType')}>{r.docType === '*' ? t('escalation.allDocumentTypes') : r.docType}</th>
              {[['hours', t('engMessage.working'), 1, 720], ['remindPct', t('engMessage.remind'), 1, 100], ['escalatePct', t('engMessage.escalate'), 50, 1000], ['secondPct', t('engMessage.director'), 100, 2000]].map(([k, l, min, max]) => (
                <td className="num" data-label={l} key={k}>{canManage ? <input type="number" form="ep-sla-form" required min={min} max={max} aria-label={t('engDetail.for', { a: l, b: r.docType === '*' ? 'all document types' : r.docType })} size={5} value={val(r, k)} onChange={(e) => set(r, k, e.target.value)} /> : r[k]}</td>
              ))}
              <td data-label={t('escalation.status')}><StatusBadge status="approved" label={t('escalation.inForce')} /></td>
            </tr>))}</tbody>
        </table>
      </div>
      {canManage && (
        <form className="form-grid" id="ep-sla-form" onSubmit={send} aria-label={t('escalation.askForAChange2')}>
          <Field label={t('escalation.takesEffectFrom')} name="effectiveFrom" error={error}><input type="date" required min={today()} value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
          <Field label={t('escalation.reason')} name="reason" error={error}><input required minLength={5} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
          {error && <p role="alert" className="error">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}{Object.entries(error.fields ?? {}).map(([k, v]) => <span key={k} className="small"> {k}: {v}</span>)}</p>}
          <ActionBar><button type="submit" className="btn btn-primary" disabled={changes.length === 0 || reason.trim().length < 5 || propose.isPending}><Truncate text={t('escalation.askForApproval')} /></button>{changes.length > 0 && <button type="button" className="btn" onClick={() => setEdits({})}><Truncate text={t('escalation.discardTheChanges')} /></button>}</ActionBar>
        </form>
      )}
    </section>
  );
}

function Policies({ canManage }) {
  const t = useT('eng');
  const pol = usePolicies();
  const propose = useProposePolicies();
  const [edits, setEdits] = useState({});
  const [when, setWhen] = useState(today());
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  useUnsavedGuard(Object.keys(edits).length > 0);
  if (pol.isPending) return <Skeleton label={t('escalation.loadingTheApprovalSettings')} rows={2} />;
  if (pol.isError) return <ErrorState title={t('escalation.theApprovalSettingsCould')} error={pol.error} onRetry={() => pol.refetch()} />;
  const rows = pol.data.filter((p) => p.status === 'ACTIVE');
  const pending = pol.data.some((p) => p.status === 'PENDING');
  const val = (r, k) => (edits[r.docType] && k in edits[r.docType] ? edits[r.docType][k] : r[k]);
  const set = (r, k, v) => setEdits({ ...edits, [r.docType]: { ...edits[r.docType], [k]: v } });
  const num = (v) => (v === '' || v === null ? null : Number(v));
  const changes = Object.entries(edits).map(([docType, e]) => { const r = rows.find((x) => x.docType === docType); const m = { ...r, ...e }; return { docType, bulkEligible: Boolean(m.bulkEligible), bulkMaxAmount: num(m.bulkMaxAmount), linkEligible: Boolean(m.linkEligible), linkReauthAmount: num(m.linkReauthAmount), linkExpiryMinutes: Number(m.linkExpiryMinutes) }; });
  const send = (e) => {
    e.preventDefault();
    if (propose.isPending) return;
    setError(null);
    propose.mutate({ policies: changes, effectiveFrom: when, reason }, { onSuccess: (r) => { setEdits({}); navigateTo(`/workflow/instance?id=${r.instance.id}`, { force: true }); }, onError: (er) => setError(errorInfo(er)) });
  };
  return (
    <section aria-busy={propose.isPending} inert={propose.isPending} aria-labelledby="ep-pol" data-testid="approval-policies">
      <h2 id="ep-pol"><Truncate text={t('escalation.approvingInBulkAnd')} lines={2} /></h2>
      <p className="muted small">{t('escalation.whichKindsOfDocument')}</p>
      {pending && <p className="notice" role="note">{t('escalation.aChangeOfThese')}</p>}
      <div className="table-wrap" tabIndex={0} role="region" aria-label={t('escalation.approvalPolicies')}>
        <table className="grid">
          <thead><tr><th>{t('escalation.documentType')}</th><th>{t('escalation.inBulk')}</th><th className="num">{t('escalation.bulkLimit')}</th><th>{t('escalation.fromALink')}</th><th className="num">{t('escalation.signInAbove')}</th><th className="num">{t('escalation.linkLivesMinutes')}</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} data-testid={`pol-${r.docType}`}>
              <th scope="row" data-label={t('escalation.documentType')}>{r.docType}</th>
              <td data-label={t('escalation.inBulk')}><label className="es-policy-toggle"><input type="checkbox" disabled={!canManage} aria-label={t('engDetail.allowBulk', { a: r.docType })} checked={Boolean(val(r, 'bulkEligible'))} onChange={(e) => set(r, 'bulkEligible', e.target.checked)} /></label></td>
              <td className="num" data-label={t('escalation.bulkLimit')}><input type="number" form="ep-policy-form" step="any" min={0} size={9} disabled={!canManage} aria-label={t('engDetail.bulk', { a: r.docType })} placeholder={t('escalation.noLimit')} value={val(r, 'bulkMaxAmount') ?? ''} onChange={(e) => set(r, 'bulkMaxAmount', e.target.value)} /></td>
              <td data-label={t('escalation.fromALink')}><label className="es-policy-toggle"><input type="checkbox" disabled={!canManage} aria-label={t('engDetail.allowLink', { a: r.docType })} checked={Boolean(val(r, 'linkEligible'))} onChange={(e) => set(r, 'linkEligible', e.target.checked)} /></label></td>
              <td className="num" data-label={t('escalation.signInAbove')}><input type="number" form="ep-policy-form" step="any" min={0} size={9} disabled={!canManage} aria-label={t('engDetail.signIn', { a: r.docType })} placeholder={t('escalation.never')} value={val(r, 'linkReauthAmount') ?? ''} onChange={(e) => set(r, 'linkReauthAmount', e.target.value)} /></td>
              <td className="num" data-label={t('escalation.linkLivesMinutes')}><input type="number" form="ep-policy-form" required min={5} max={1440} size={5} disabled={!canManage} aria-label={t('engDetail.life', { a: r.docType })} value={val(r, 'linkExpiryMinutes')} onChange={(e) => set(r, 'linkExpiryMinutes', e.target.value)} /></td>
            </tr>))}</tbody>
        </table>
      </div>
      {canManage && (
        <form className="form-grid" id="ep-policy-form" onSubmit={send} aria-label={t('escalation.askForAChange3')}>
          <Field label={t('escalation.takesEffectFrom')} name="effectiveFrom" error={error}><input type="date" required min={today()} value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
          <Field label={t('escalation.reason')} name="reason" error={error}><input required minLength={5} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
          {error && <p role="alert" className="error">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}{Object.entries(error.fields ?? {}).map(([k, v]) => <span key={k} className="small"> {k}: {v}</span>)}</p>}
          <ActionBar><button type="submit" className="btn btn-primary" disabled={changes.length === 0 || reason.trim().length < 5 || propose.isPending}><Truncate text={t('escalation.askForApproval')} /></button>{changes.length > 0 && <button type="button" className="btn" onClick={() => setEdits({})}><Truncate text={t('escalation.discardTheChanges')} /></button>}</ActionBar>
        </form>
      )}
    </section>
  );
}

export default function EscalationPage({ session }) {
  const t = useT('eng');
  usePageTitle(t('escalation.escalationPathsSla'));
  const options = useDefinitionOptions();
  const paths = usePaths();
  const canManage = can(session, 'eng.matrix.manage');
  if (paths.error?.status === 403) return <NoPermission what={t('engWhat.theEscalationSettings')} permission="eng.matrix.view" />;
  return (
    <section className="eng-workspace" aria-labelledby="es-title" data-testid="escalation">
      <PageHeader id="es-title" title={t('escalation.escalationPathsSla')} subtitle={t('escalation.howLongAnApprover')} />
      <Paths canManage={canManage} options={options} />
      <Sla canManage={canManage} />
      <Policies canManage={canManage} />
      <p className="muted small"><Link to="/admin/approval-matrix"><Truncate text={t('escalation.approvalMatrix')} /></Link> · <Link to="/admin/workflows/monitor"><Truncate text={t('escalation.workflowMonitor')} /></Link></p>
    </section>
  );
}
