import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import './ApprovalForms.css';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../../platform/feedback/Dialogs.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useUnsavedGuard } from '../../platform/forms/guard.js';
import { formatINR } from '../../platform/format.js';
import { useLimitHistory, useLimits, useProposeLimits } from '../../platform/workflow/api.js';
import { Field, Link, can, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { todayIst } from '../../platform/forms/dates.js';
import { useT } from '../../platform/i18n/index.js';

// Authority Limits (part 04.02, section 7.3): what each role may finally approve, by document type, in rupees. A change is asked for as a set, takes effect from a date
// and only after its approval chain (the system administrator, the chief financial officer, and the director when a limit passes ₹1 Cr) has approved it.
const toText = (v) => (v == null ? '' : String(v));

export default function AuthorityLimitsPage({ session }) {
  const t = useT('eng');
  usePageTitle(t('authorityLimits.authorityLimits'));
  const grid = useLimits();
  const history = useLimitHistory({ limit: 20 });
  const propose = useProposeLimits();
  const [edits, setEdits] = useState({}); // "ROLE|DOC" -> text ('' = no limit)
  const [includeEmpty, setIncludeEmpty] = useState(false);
  const [filter, setFilter] = useState('');
  const [when, setWhen] = useState(todayIst());
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [add, setAdd] = useState({ role: '', docType: '' });
  useUnsavedGuard(Object.keys(edits).length > 0);
  const canManage = can(session, 'eng.matrix.manage');
  const data = grid.data;
  const cells = useMemo(() => new Map((data?.cells ?? []).map((c) => [`${c.role}|${c.docType}`, c])), [data]);
  if (grid.error?.status === 403) return <NoPermission what={t('engWhat.theAuthorityLimits')} permission="eng.matrix.view" />;
  const roles = data ? [...new Set([...data.roles, ...Object.keys(edits).map((k) => k.split('|')[0])])].sort() : [];
  // Keep empty columns accessible through the filter and the full grid.
  const configured = new Set([...cells.keys(), ...Object.keys(edits)].map(key => key.split('|')[1]));
  const compact = !includeEmpty && !filter && configured.size > 0;
  const docTypes = data ? data.docTypes.filter(d => compact ? configured.has(d) : d.toLowerCase().includes(filter.toLowerCase())) : [];
  const addKey = `${add.role}|${add.docType}`;
  const canAdd = add.role && add.docType && !cells.has(addKey) && !(addKey in edits);
  const changes = Object.entries(edits).map(([k, v]) => { const [role, docType] = k.split('|'); return { role, docType, maxAmount: v.trim() === '' ? null : v.trim() }; });
  const submit = async () => {
    const out = await propose.mutateAsync({ changes, effectiveFrom: when, reason });
    setEdits({});
    setConfirm(false);
    navigateTo(`/workflow/instance?id=${out.instance.id}`, { force: true });
  };
  const bad = changes.filter((c) => c.maxAmount !== null && !/^\d{1,13}(\.\d{1,2})?$/.test(c.maxAmount));
  return (
    <section className="eng-workspace" aria-labelledby="al-title" data-testid="authority-limits">
      <PageHeader id="al-title" title={t('authorityLimits.authorityLimits')} subtitle={t('authorityLimits.theMostARole')} />
      {grid.isPending && <Skeleton label={t('authorityLimits.loadingTheLimits')} rows={5} />}
      {grid.isError && grid.error?.status !== 403 && <ErrorState title={t('authorityLimits.theLimitsCouldNot')} error={grid.error} onRetry={() => grid.refetch()} />}
      {data && (
        <>
          <form className="srch-form" role="search" aria-label={t('authorityLimits.filterTheGrid')} onSubmit={(e) => e.preventDefault()}>
            <label className="field"><span>{t('authorityLimits.documentType')}</span><input type="search" value={filter} placeholder={t('authorityLimits.poPay')} onChange={(e) => setFilter(e.target.value)} /></label>
            <label className="check"><input type="checkbox" checked={includeEmpty} onChange={e => setIncludeEmpty(e.target.checked)} /> {t('authorityLimits.includeEmpty')}</label>
          </form>
          <div className={compact ? 'table-wrap eng-limits is-compact' : 'table-wrap eng-limits'} tabIndex={0} role="region" aria-label={t('authorityLimits.limitsByRoleAnd')}>
            <table className="grid">
              <thead><tr><th scope="col">{t('authorityLimits.role')}</th>{docTypes.map((d) => <th scope="col" key={d} className="num">{d}</th>)}</tr></thead>
              <tbody>
                {roles.map((role) => (
                  <tr key={role}>
                    <th scope="row">{role}</th>
                    {docTypes.map((d) => {
                      const key = `${role}|${d}`;
                      const c = cells.get(key);
                      const edited = key in edits;
                      if (!c && !edited) return <td key={d} data-label={d} className="num muted eng-limit-empty" aria-label={t('authorityLimits.emptyLimit', { role, doc: d })}>-</td>;
                      return (
                        <td key={d} data-label={d} className="num" data-testid={`al-${role}-${d}`}>
                          {canManage ? (
                            <input aria-label={t('authorityLimits.limitInput', { role, doc: d })} aria-invalid={bad.some(change => change.role === role && change.docType === d)} inputMode="decimal" size={9} value={edited ? edits[key] : toText(c?.current)} placeholder={t('authorityLimits.noLimit')} onChange={(e) => setEdits({ ...edits, [key]: e.target.value })} />
                          ) : <span>{c?.current == null ? t('authorityLimits.noLimit2') : formatINR(c.current)}</span>}
                          {c?.pending && <><br /><span className="small muted">{t('authorityLimits.asked')}{' '}{c.pending.maxAmount == null ? t('authorityLimits.noLimit') : formatINR(c.pending.maxAmount)}{' '}{t('authorityLimits.from', { effectiveFrom: c.pending.effectiveFrom ?? '' })}</span></>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canManage && (
            <>
              <h2><Truncate text={t('authorityLimits.giveARoleA')} lines={2} /></h2>
              <form className="wf-inline" aria-label={t('authorityLimits.addALimit')} onSubmit={(e) => { e.preventDefault(); if (canAdd) { setEdits({ ...edits, [addKey]: '' }); setAdd({ role: '', docType: '' }); } }}>
                <label className="field"><span>{t('authorityLimits.role')}</span><select value={add.role} onChange={(e) => setAdd({ ...add, role: e.target.value })}><option value="">{t('authorityLimits.choose')}</option>{data.allRoles.map((r) => <option key={r} value={r}>{r}</option>)}</select></label>
                <label className="field"><span>{t('authorityLimits.documentType')}</span><select value={add.docType} onChange={(e) => setAdd({ ...add, docType: e.target.value })}><option value="">{t('authorityLimits.choose')}</option>{data.docTypes.map((r) => <option key={r} value={r}>{r}</option>)}</select></label>
                <button type="submit" className="btn" disabled={!canAdd}><Truncate text={t('authorityLimits.addToTheGrid')} /></button>
              </form>
              <h2><Truncate text={t('authorityLimits.askForTheChanges')} lines={2} /></h2>
              <p className="muted small">{changes.length === 0 ? t('authorityLimits.changeABoxAbove') : t('authorityLimits.numChanges', { count: changes.length })}</p>
              <div className="form-grid">
                <Field label={t('authorityLimits.takesEffectFrom')} name="effectiveFrom" error={error}><input type="date" value={when} min={todayIst()} onChange={(e) => setWhen(e.target.value)} /></Field>
                <Field label={t('authorityLimits.reason')} name="reason" error={error}><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
              </div>
              {error && <p role="alert" className="error">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}{Object.entries(error.fields ?? {}).map(([k, v]) => <span key={k} className="small"> {k}: {v}</span>)}</p>}
              {bad.length > 0 && <p role="alert" className="error">{t('authorityLimits.writeLimitsAsRupees')}</p>}
              <ActionBar>
                <button type="button" className="btn btn-primary" disabled={!when || when < todayIst() || changes.length === 0 || bad.length > 0 || reason.trim().length < 5} onClick={() => { setError(null); setConfirm(true); }}><Truncate text={t('authorityLimits.askForApproval')} /></button>
                <button type="button" className="btn" disabled={changes.length === 0} onClick={() => setEdits({})}><Truncate text={t('authorityLimits.discardTheChanges')} /></button>
              </ActionBar>
            </>
          )}
          <h2><Truncate text={t('authorityLimits.recentChanges')} lines={2} /></h2>
          {history.isError ? <ErrorState title={t('authorityLimits.recentChanges')} error={history.error} onRetry={() => history.refetch()} /> : history.isPending ? <Skeleton label={t('authorityLimits.recentChanges')} rows={2} /> : history.data?.length > 0 ? (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={t('authorityLimits.recentLimitChanges')}>
              <table className="grid"><thead><tr><th>{t('authorityLimits.role')}</th><th>{t('authorityLimits.documentType')}</th><th className="num">{t('authorityLimits.limit')}</th><th>{t('authorityLimits.status')}</th><th>{t('authorityLimits.from2')}</th><th>{t('authorityLimits.askedBy')}</th></tr></thead>
                <tbody>{history.data.map((h) => <tr key={h.id}><th scope="row" data-label={t('authorityLimits.role')}>{h.role}</th><td data-label={t('authorityLimits.documentType')}>{h.docType}</td><td className="num" data-label={t('authorityLimits.limit')}>{h.maxAmount == null ? t('authorityLimits.noLimit2') : formatINR(h.maxAmount)}</td><td data-label={t('authorityLimits.status')}>{h.status.toLowerCase()}</td><td data-label={t('authorityLimits.from2')}>{h.effectiveFrom}</td><td data-label={t('authorityLimits.askedBy')}>{h.createdBy}</td></tr>)}</tbody></table>
            </div>
          ) : <EmptyState compact title={t('authorityLimits.noLimitHasBeen')} />}
          <p className="muted small"><Link to="/admin/approval-matrix"><Truncate text={t('authorityLimits.approvalMatrix')} /></Link> · <Link to="/admin/approval-simulator"><Truncate text={t('authorityLimits.approvalSimulator')} /></Link></p>
        </>
      )}
      <ConfirmDialog open={confirm} title={t('authorityLimits.askForTheseLimits')} text={t('authorityLimits.confirmChanges', { count: changes.length, date: when })} confirmLabel={t('engConfirmLabel.askForApproval')} onConfirm={() => submit().catch((e) => { setConfirm(false); setError(errorInfo(e)); })} onCancel={() => setConfirm(false)} />
    </section>
  );
}
