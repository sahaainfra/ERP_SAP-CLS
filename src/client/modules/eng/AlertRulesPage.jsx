import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { useAdoptRule, useDryRun, useEnableRule, useRules, useRuns, useRunRule } from '../../platform/alerts/api.js';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { OUTCOME, SEVERITY, scheduleText } from './alerts-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Alert Rules (part 04.09, section 7.1): the rules of the company with their state, the switch on and off, a dry-run that shows what a rule would do now, a run by hand, and the log of the runs;
// below them the standard library, from which a company takes a rule when its module is live. A rule that sends something outside waits for approval before it is in force.
const triggerText = (r) => (r.triggerType === 'EVENT' ? `when ${r.eventType} happens` : `${scheduleText(r.schedule)}, looking at ${r.dataset}`);

function DryRunResult({ out, onClose }) {
  const t = useT('eng');
  return (
    <section className="card" aria-label={t('alertRules.dryRun')} data-testid="dry-run">
      <div className="wf-inline"><h3>{t('alertRules.whatItWouldDo')}</h3><button type="button" className="btn btn-small" onClick={onClose}>{t('alertRules.close')}</button></div>
      {out.error && <p role="alert" className="error">{out.error}</p>}
      <p data-testid="dry-summary">{t('alertRules.lookedAtRecordS', { looked: out.looked ?? '' })}{' '}<strong>{out.matched}</strong>{' '}{t('alertRules.match')}{' '}<strong>{out.wouldCreate}</strong>{' '}{t('alertRules.newAlertS')}{' '}<strong>{out.wouldRepeat}</strong>{' '}{t('alertRules.repeatS')}{' '}<strong>{out.throttled}</strong>{' '}{t('alertRules.heldBackByThe')}</p>
      {out.items.length > 0 && <div className="table-wrap" tabIndex={0} role="region" aria-label={t('alertRules.whatWouldHappen')}>
        <table className="grid"><thead><tr><th>{t('alertRules.record')}</th><th>{t('alertRules.message')}</th><th>{t('alertRules.outcome')}</th><th>{t('alertRules.actions')}</th></tr></thead>
          <tbody>{out.items.map((i) => <tr key={`${i.entity}-${i.entityId}`}><th scope="row" data-label="Record">{i.label}</th><td data-label="Message">{i.message}</td><td data-label="Outcome">{OUTCOME[i.outcome]}</td><td data-label="Actions" className="small">{i.actions.join('; ') || t('alertRules.none')}</td></tr>)}</tbody></table>
      </div>}
    </section>
  );
}

export default function AlertRulesPage() {
  const t = useT('eng');
  const columns = useMemo(() => [
    { key: 'name', label: t('alertRules.rule'), value: r => [r.name, r.description, r.code].join(' ') },
    { key: 'ownerModule', label: t('alertRules.module') },
    { key: 'trigger', label: t('alertRules.looksAt'), value: triggerText },
    { key: 'severity', label: t('alertRules.severity'), type: 'status', order: Object.keys(SEVERITY), labels: Object.fromEntries(Object.entries(SEVERITY).map(([k, v]) => [k, v[1]])) },
  ], [t]);
  usePageTitle(t('alertRules.alertRules'));
  const q = useRules();
  const [logCode, setLogCode] = useState('');
  const runs = useRuns({ code: logCode, limit: 10 });
  const enable = useEnableRule();
  const run = useRunRule();
  const dry = useDryRun();
  const adopt = useAdoptRule();
  const [dryOut, setDryOut] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);
  const [adopting, setAdopting] = useState(null);
  const [reason, setReason] = useState('');
  const [filter, setFilter] = useState('');
  const match = useMemo(() => r => !filter || `${r.code} ${r.name} ${r.ownerModule}`.toLowerCase().includes(filter.toLowerCase()), [filter]);
  const library = useMemo(() => q.data?.library.filter(match) ?? [], [q.data, match]);
  if (q.error?.status === 403) return <NoPermission what="the alert rules" permission="alr.rule.view" />;
  if (q.isPending) return <section aria-labelledby="ar-title"><PageHeader id="ar-title" title={t('alertRules.alertRules')} /><Skeleton label={t('alertRules.loadingTheRules')} rows={4} /></section>;
  if (q.isError) return <ErrorState title={t('alertRules.theRulesCouldNot')} error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const doEnable = (r, on) => { setError(null); setNotice(''); enable.mutate({ code: r.code, enabled: on, reason: on ? undefined : 'Switched off from the rules list' }, { onSuccess: () => setNotice(`${r.code} is ${on ? 'on' : 'off'}.${on ? '' : ' Its alerts stay.'}`), onError: (e) => setError(errorInfo(e)) }); };
  const doRun = (r) => { setError(null); run.mutate(r.code, { onSuccess: (o) => setNotice(`${r.code} ran: ${o.matched} matched, ${o.created} new alert(s), ${o.throttled} held back${o.errors ? `, ${o.errors} error(s)` : ''}.`), onError: (e) => setError(errorInfo(e)) }); };
  const doDry = (r) => { setError(null); setDryOut(null); dry.mutate({ code: r.code }, { onSuccess: setDryOut, onError: (e) => setError(errorInfo(e)) }); };
  const doAdopt = (e) => { e.preventDefault(); setError(null); adopt.mutate({ code: adopting, reason }, { onSuccess: (o) => { setNotice(o.status === 'PENDING' ? 'Sent for approval.' : `${adopting} is now one of your rules.`); setAdopting(null); setReason(''); }, onError: (er) => setError(errorInfo(er)) }); };
  return (
    <section aria-labelledby="ar-title" data-testid="alert-rules">
      <PageHeader id="ar-title" title={t('alertRules.alertRules')} subtitle={t('alertRules.rulesWatchEventsAnd')} />
      {notice && <p role="status" className="notice" data-testid="ar-notice">{notice}</p>}
      {error?.form && <p role="alert" className="error" data-testid="ar-error">{error.form}</p>}
      <div className="srch-tools">
        <label className="field"><span>{t('alertRules.findARule')}</span><input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} /></label>
        {d.canEdit && <button type="button" className="btn btn-primary" onClick={() => navigateTo('/admin/alert-rules/editor')}>{t('alertRules.newRule')}</button>}
      </div>
      {dryOut && <DryRunResult out={dryOut} onClose={() => setDryOut(null)} />}
      <h2>{t('alertRules.yourRules')}</h2>
      {d.rows.filter(match).length === 0 ? <EmptyState title={t('alertRules.noRuleYet')} message="Take a standard rule from the library below, or build your own." action={d.canEdit ? { label: 'New rule', onClick: () => navigateTo('/admin/alert-rules/editor') } : undefined} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('alertRules.rules')}>
          <table className="grid">
            <thead><tr><th>{t('alertRules.rule')}</th><th>{t('alertRules.looksAt')}</th><th>{t('alertRules.severity')}</th><th>{t('alertRules.state')}</th><th className="num">{t('alertRules.openAlerts')}</th><th>{t('alertRules.lastRun')}</th><th><span className="sr-only">{t('alertRules.actions')}</span></th></tr></thead>
            <tbody>{d.rows.filter(match).map((r) => (
              <tr key={r.code} data-testid={`rule-${r.code}`}>
                <th scope="row" data-label="Rule">{r.name}<br /><span className="muted small">{r.code} v{r.version}</span></th>
                <td data-label="Looks at" className="small">{triggerText(r)}</td>
                <td data-label="Severity"><StatusBadge status={SEVERITY[r.severity][0]} label={SEVERITY[r.severity][1]} /></td>
                <td data-label="State">{r.status === 'PENDING' ? <StatusBadge status="submitted" label={t('alertRules.waitingForApproval')} /> : r.enabled ? <StatusBadge status="approved" label={t('alertRules.on')} /> : <StatusBadge status="cancelled" label={r.awaiting ? `Waiting for ${r.awaiting}` : t('alertRules.off')} />}{r.external && <><br /><span className="muted small">{t('alertRules.sendsMessagesOutside')}</span></>}</td>
                <td className="num" data-label="Open alerts">{r.openAlerts}</td>
                <td data-label="Last run" className="small">{r.lastRun ? `${formatDateTime(r.lastRun.started_at)}: ${r.lastRun.matched} matched${r.lastRun.errors ? `, ${r.lastRun.errors} error(s)` : ''}` : t('alertRules.notYet')}</td>
                <td data-label="Actions">
                  <button type="button" className="btn btn-small" disabled={dry.isPending} onClick={() => doDry(r)} aria-label={`Dry-run ${r.code}`}>{t('alertRules.dryRun')}</button>
                  {d.canEdit && r.status === 'ACTIVE' && <>
                    <button type="button" className="btn btn-small" disabled={enable.isPending} onClick={() => doEnable(r, !r.enabled)} aria-label={`${r.enabled ? 'Switch off' : 'Switch on'} ${r.code}`}>{r.enabled ? t('alertRules.switchOff') : t('alertRules.switchOn')}</button>
                    {r.enabled && <button type="button" className="btn btn-small" disabled={run.isPending} onClick={() => doRun(r)} aria-label={`Run ${r.code} now`}>{t('alertRules.runNow')}</button>}
                  </>}
                  {d.canEdit && <button type="button" className="btn btn-small" onClick={() => navigateTo(`/admin/alert-rules/editor?code=${r.code}`)} aria-label={`Change ${r.code}`}>{t('alertRules.change')}</button>}
                  <button type="button" className="btn btn-small" onClick={() => setLogCode(logCode === r.code ? '' : r.code)} aria-expanded={logCode === r.code}>{t('alertRules.log')}</button>
                </td>
              </tr>))}</tbody>
          </table>
        </div>)}
      <section aria-label={t('alertRules.runLog')} data-testid="run-log">
        <h2>{t('alertRules.runLog')}{logCode ? `: ${logCode}` : ''}</h2>
        {runs.isPending || runs.isPlaceholderData ? <Skeleton label={t('alertRules.loadingTheLog')} rows={2} /> : runs.isError ? <ErrorState title={t('alertRules.runLog')} error={runs.error} onRetry={() => runs.refetch()} /> : runs.data?.rows.length === 0 ? <p className="muted">{t('alertRules.nothingHasRunYet')}</p> : (
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('alertRules.runs')}>
            <table className="grid"><thead><tr><th>{t('alertRules.when')}</th><th>{t('alertRules.rule')}</th><th>{t('alertRules.how')}</th><th className="num">{t('alertRules.matched')}</th><th className="num">{t('alertRules.new')}</th><th className="num">{t('alertRules.heldBack')}</th><th className="num">{t('alertRules.actions')}</th><th>{t('alertRules.errors')}</th></tr></thead>
              <tbody>{runs.data?.rows.map((r) => <tr key={r.id}><td data-label="When">{formatDateTime(r.startedAt)}</td><th scope="row" data-label="Rule">{r.code}</th><td data-label="How">{r.trigger}</td><td className="num" data-label="Matched">{r.matched}</td><td className="num" data-label="New">{r.created}</td><td className="num" data-label="Held back">{r.throttled}</td><td className="num" data-label="Actions">{r.actions}</td><td data-label="Errors" className={r.errors ? 'error small' : 'small'}>{r.errors ? r.error ?? r.errors : ''}</td></tr>)}</tbody></table>
          </div>)}
      </section>
      <h2 className="sr-only">{t('alertRules.theStandardLibrary')}</h2>
      {adopting && (
        <form className="card wf-inline" onSubmit={doAdopt} aria-label={`Take ${adopting}`}>
          <Field label={`Why does the company take ${adopting}?`} name="reason" error={error}><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
          <button type="submit" className="btn btn-primary" disabled={adopt.isPending || reason.trim().length < 5}>{t('alertRules.takeThisRule')}</button>
          <button type="button" className="btn" onClick={() => setAdopting(null)}>{t('alertRules.cancel')}</button>
        </form>)}
      <PlainTable title={t('alertRules.theStandardLibrary')} rows={library} columns={columns} actions={t('alertRules.actions')}>
        {(r) => (
          <tr key={r.code} data-testid={`lib-${r.code}`}>
            <th scope="row" data-label={t('alertRules.rule')}>{r.name}<br /><span className="muted small">{r.description}</span></th><td data-label={t('alertRules.module')}>{r.ownerModule}</td><td data-label={t('alertRules.looksAt')} className="small">{triggerText(r)}</td>
            <td data-label={t('alertRules.severity')}><StatusBadge status={SEVERITY[r.severity][0]} label={SEVERITY[r.severity][1]} /></td>
            <td data-label={t('alertRules.actions')}>{r.adopted ? <span className="muted small">{t('alertRules.taken')}</span> : d.canEdit ? <button type="button" className="btn btn-small" onClick={() => { setAdopting(r.code); setReason(''); }} aria-label={`Take ${r.code}`}>{r.ready ? t('alertRules.takeThisRule') : `Take it (waits for ${r.awaiting})`}</button> : null}</td>
          </tr>)}
      </PlainTable>
      <p className="muted small"><Link to="/alerts">{t('alertRules.openTheAlertCentre')}</Link></p>
    </section>
  );
}
