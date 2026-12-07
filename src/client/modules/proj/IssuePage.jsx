import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { ISSUE_TONE, fetchProjFile, inr, rk } from './api.js';
import { checkWhy10 } from './checks.js';
import { AsOf, FormSummary, ReasonPanel, eventWords, useAct, whenIST } from '../bd/cls.js';
import { useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './proj-cls.css';

// Issue (part 10.06, FR-03): one issue with its impact; the owner works it and resolves it with the resolution, and a resolved issue is reopened by an amendment.
// P328: read in India time with Refresh; one action at a time, each saying it is working; the resolution checked (at least 10 characters) and said in a summary linked to the field, the text kept (Resolve
// was greyed out without saying why); withdrawing, reopening and cancelling ask why on the page (a dismissed prompt sent nothing and said nothing); print saying it is working and what went wrong (a failure
// was silent); the resolution and history in India time; the register and dashboard linked for the same project; 44 px targets. Who may work, resolve or reopen stays the server's (`can`).
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
export default function IssuePage() {
  const t = useT('proj');
  const id = Number(useSearch().get('id')) || null;
  const q = useQuery({ queryKey: ['proj', 'issue', id], queryFn: () => rk.issue(id), enabled: Boolean(id), retry: false });
  const h = useQuery({ queryKey: ['proj', 'issue-history', id], queryFn: () => rk.issueHistory(id), enabled: Boolean(id) && q.isSuccess, retry: false });
  const [resolution, setResolution] = useState(''); const act = useAct('proj'); const { error, note, busy } = act;
  usePageTitle(q.data ? `${q.data.docNo} ${q.data.title}` : t('rk.issueTitle'));
  if (!id) return <section aria-labelledby="iss-h" data-testid="iss-none" className="hr-cls bd-pages"><PageHeader id="iss-h" title={t('rk.issueTitle')} subtitle={<>{t('bq.noId')} <Link to="/proj/issues">{t('rk.issuesTitle')}</Link></>} /></section>;
  if (q.error?.status === 403) return <NoPermission what={t('rk.issuesTitle')} permission="proj.issue.view" />;
  if (q.isPending) return <Skeleton label={t('rk.issueTitle')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const i = q.data; const c = i.can;
  const run = (fn, done, key = 'work') => act.run(key, fn, done);
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const resolve = async (e) => {
    e.preventDefault();
    const bad = checkWhy10(resolution, 'resolution'); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run(() => rk.issueAct(i.id, 'submit', { resolution: resolution.trim() }), t('rk.resolved'), 'resolve')) setResolution('');
  };
  const asked = { withdraw: [t('act.withdraw'), t('rk.reopened')], amend: [t('rk.reopen'), t('rk.reopened')], cancel: [t('act.cancel'), t('rk.issueCancelled')] }[act.asking];
  const summary = <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => ['iss-resolution-input', k === 'resolution' ? t('rk.resolution') : k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="iss-error" />;
  return (
    <section aria-labelledby="iss-h" data-testid="issue" data-status={i.status} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <header>
        <PageHeader id="iss-h" title={<>{i.docNo} · {i.title} <StatusBadge status={ISSUE_TONE[i.status]} label={i.statusLabel} /></>} subtitle={<>{i.projectCode} · {t('rk.priority')}: {t(`rk.level.${i.priority}`)} · {t('rk.col.owner')}: {i.ownerUser}{i.dueDate ? ` · ${t('rk.due')}: ${i.dueDate}` : ''}{i.overdue ? ` · ${t('rk.overdue')}` : ''}</>} />
        <AsOf query={q} t={t} testid="iss-asof" />
        {i.riskId && <p className="hr-links"><Link to={`/proj/risk?id=${i.riskId}`}>{t('rk.linkedRisk')}</Link></p>}
        {!c.submit && summary}
        {note && <p className="mdm-banner" role="status" data-testid="iss-note">{note}</p>}
        {busy && <p className="muted small" role="status">{t('cls.working')}</p>}
        <div className="actions-row no-print">
          {c.edit && i.status === 'OPEN' && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'start'} onClick={() => run(() => rk.updateIssue(i.id, { status: 'IN_PROGRESS' }), t('rk.started'), 'start')} data-testid="iss-start">{w('start', t('rk.start'))}</button>}
          {c.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="iss-withdraw">{t('act.withdraw')}</button>}
          {c.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('amend')} data-testid="iss-amend">{t('rk.reopen')}</button>}
          {c.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="iss-cancel">{t('act.cancel')}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => run(() => fetchProjFile(`/issues/${i.id}/print?format=html`, { open: true, name: `${i.docNo}.html`, t }), null, 'print')} data-testid="iss-print">{w('print', t('act.print'))}</button>}
        </div>
        {asked && <ReasonPanel title={`${asked[0]}: ${i.docNo}`} label={t('obj.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={async (x) => Boolean(await act.run(act.asking, () => rk.issueAct(i.id, act.asking, { reason: x }), asked[1], act.setAskError))} onClose={act.stop} testid="iss-reason" />}
      </header>
      <div className="mdm-panel">
        <dl className="rk-dl" data-testid="iss-facts">
          <dt>{t('rk.description')}</dt><dd>{i.description || '—'}</dd>
          <dt>{t('rk.impactCostRs')}</dt><dd data-testid="iss-cost">{inr(i.impactCost)}</dd><dt>{t('rk.delayDays')}</dt><dd>{i.impactTime}</dd><dt>{t('rk.impactText')}</dt><dd>{i.impactText || '—'}</dd>
          <dt>{t('rk.resolution')}</dt><dd data-testid="iss-resolution">{i.resolution || '—'}{i.resolvedAt ? <span className="muted small"> · {whenIST(i.resolvedAt)} · {i.resolvedBy}</span> : null}</dd>
        </dl>
      </div>
      {c.submit && (
        <form className="mdm-panel" noValidate aria-label={t('rk.resolve')} data-testid="iss-resolve" onSubmit={resolve}>
          <h2>{t('rk.resolve')}</h2>
          {summary}
          <Field label={t('rk.resolution')} name="resolution" error={error}><textarea value={resolution} onChange={(e) => setResolution(e.target.value)} rows={3} maxLength={2000} id="iss-resolution-input" data-testid="iss-resolution-input" /></Field>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'resolve'} data-testid="iss-resolve-btn">{w('resolve', t('rk.resolveBtn'))}</button></div>
        </form>
      )}
      <div className="mdm-panel" data-testid="iss-history"><h2>{t('rk.history')}</h2>
        <ul className="mdm-list">{(h.data?.audit ?? []).map((a, n) => <li key={n}><span className="muted small">{whenIST(a.at)}</span> {eventWords(a.action)} · {a.actor}{a.reason ? ` — ${a.reason}` : ''}</li>)}</ul></div>
      <p className="small hr-links"><Link to={`/proj/issues?filter[projectId]=${i.projectId}`}>{t('rk.issuesTitle')}</Link> · <Link to={`/proj/risk-dashboard?projectId=${i.projectId}`}>{t('rk.dashTitle')}</Link></p>
    </section>
  );
}
