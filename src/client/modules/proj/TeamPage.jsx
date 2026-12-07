import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { TEAM_TONE, dayIST, tm } from './api.js';
import { checkTeam } from './checks.js';
import { AsOf, FormSummary, ReasonPanel, useAct } from '../bd/cls.js';
import ProjectPicker from './ProjectPicker.jsx';
import { useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Project Team (part 10.05, FR-01, BR-01): the members of a project with their project role and dates. Adding a person is a request approved by the project manager and the project director; the approved membership asks the role engine for the
// scoped role (it has its own approval), and the person then holds the role on this project. Ending a membership ends the role for the project.
// P319: read in India time with Refresh; one action at a time, each saying it is working; a request checked before sending (the person, the role, the start, an end not before it, why in five characters) in a
// summary linked to the field, the values kept (Send was greyed out without saying why); withdrawing, cancelling and ending a membership ask why on the page with the person and the role (a dismissed prompt
// sent nothing and said nothing); the table a labelled scroll region; 44 px targets. Approval by the project manager and the project director, and the role engine, are the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { username: 'team-user', projectRole: 'team-role', fromDate: 'team-from', toDate: 'team-to', reason: 'team-reason' };
const ACTS = { withdraw: ['act.withdraw', 'bq.withdrawn'], cancel: ['bl.cancel', 'bq.cancelled'], end: ['team.end', 'team.ended'] };
export default function TeamPage() {
  const t = useT('proj');
  usePageTitle(t('team.title'));
  const projectId = Number(useSearch().get('projectId')) || null;
  const q = useQuery({ queryKey: ['proj', 'team', projectId], queryFn: () => tm.team(projectId), enabled: Boolean(projectId), retry: false });
  const [open, setOpen] = useState(false); const [f, setF] = useState({ username: '', projectRole: '', fromDate: dayIST(), toDate: '', reason: '' }); const act = useAct('proj'); const { error, note, busy } = act;
  const head = <><PageHeader id="team-h" title={t('team.title')} subtitle={t('team.intro')} /><ProjectPicker route="/proj/team" projectId={projectId} testId="team-project" /></>;
  if (!projectId) return <section aria-labelledby="team-h" data-testid="team-none" className="hr-cls bd-pages">{head}</section>;
  if (q.error?.status === 403) return <NoPermission what={t('team.title')} permission="proj.team.view" />;
  if (q.isPending) return <Skeleton label={t('team.title')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const label = { username: t('team.person'), projectRole: t('team.role'), fromDate: t('team.from'), toDate: t('team.to'), reason: t('wbs.reason') };
  const submit = async (e) => {
    e.preventDefault();
    const bad = checkTeam(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await act.run('send', () => tm.addMember({ projectId, username: f.username, projectRole: f.projectRole, fromDate: f.fromDate, ...(f.toDate ? { toDate: f.toDate } : {}), reason: f.reason.trim() }), t('team.requested'))) { setOpen(false); setF({ username: '', projectRole: '', fromDate: dayIST(), toDate: '', reason: '' }); }
  };
  const asking = /^(withdraw|cancel|end)-(\d+)$/.exec(act.asking ?? ''); const askedRow = asking && d.members.find((m) => m.id === Number(asking[2]));
  return (
    <section aria-labelledby="team-h" data-testid="team" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      {head}
      <AsOf query={q} t={t} testid="team-asof" />
      {!open && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="team-error" />}
      {note && <p className="mdm-banner" role="status" data-testid="team-note">{note}</p>}
      {busy && <p className="muted small" role="status">{t('cls.working')}</p>}
      {d.can.manage && <div className="actions-row no-print"><button type="button" className="btn btn-primary" onClick={() => { act.setError(null); setOpen(!open); }} aria-expanded={open} data-testid="team-add">{t('team.add')}</button></div>}
      {open && (
        <form className="mdm-panel" noValidate aria-label={t('team.add')} data-testid="team-form" onSubmit={submit}>
          <h2>{t('team.add')}</h2><p className="small muted">{t('team.addHelp')}</p>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k] ?? 'team-user', label[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="team-form-error" />
          <div className="form-grid">
            <LookupField id="team-user" label={t('team.person')} lookup="proj/people" valueKey="code" value={f.username} onChange={(v) => set('username', v)} required />
            <Field label={t('team.role')} name="projectRole" error={error}><select value={f.projectRole} onChange={(e) => set('projectRole', e.target.value)} required id="team-role" data-testid="team-role"><option value="">—</option>{d.roles.map((r) => <option key={r.code} value={r.code}>{r.code} · {r.name}</option>)}</select></Field>
            <Field label={t('team.from')} name="fromDate" error={error}><input type="date" value={f.fromDate} onChange={(e) => set('fromDate', e.target.value)} required id="team-from" data-testid="team-from" /></Field>
            <Field label={t('team.to')} name="toDate" error={error}><input type="date" value={f.toDate} onChange={(e) => set('toDate', e.target.value)} id="team-to" data-testid="team-to" /></Field>
          </div>
          <Field label={t('wbs.reason')} name="reason" error={error}><textarea rows={2} value={f.reason} onChange={(e) => set('reason', e.target.value)} required minLength={5} id="team-reason" data-testid="team-reason" /></Field>
          <div className="actions"><button type="button" className="btn" onClick={() => { act.setError(null); setOpen(false); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} data-testid="team-send">{busy === 'send' ? t('cls.working') : t('team.send')}</button></div>
        </form>
      )}
      {d.members.length === 0 ? <div className="mdm-banner" data-testid="team-empty"><strong>{t('team.emptyTitle')}</strong> {t('team.emptyText')}</div> : (
        <div className="table-wrap" role="region" aria-label={t('team.title')} tabIndex={0} data-testid="team-table"><table className="data-table"><caption>{t('team.title')}</caption>
          <thead><tr><th scope="col">{t('team.person')}</th><th scope="col">{t('team.role')}</th><th scope="col">{t('team.period')}</th><th scope="col">{t('f.status')}</th><th scope="col">{t('team.access')}</th><th scope="col" className="no-print">{t('wbs.actions')}</th></tr></thead>
          <tbody>{d.members.map((m) => (
            <tr key={m.id} data-testid="team-row" data-user={m.username} data-status={m.status}>
              <th scope="row">{m.displayName} <span className="muted small">({m.username})</span></th><td>{m.projectRole}</td><td>{m.fromDate} → {m.toDate ?? '…'}</td><td><StatusBadge status={TEAM_TONE[m.status]} label={m.statusLabel} /></td>
              <td data-testid="team-access">{m.access ? t(`team.access.${m.access}`) : '—'}{m.accessNote ? <span className="muted small"> · {m.accessNote}</span> : null}</td>
              <td className="no-print">
                {['withdraw', 'cancel', 'end'].filter((k) => m.can[k]).map((k) => <button key={k} type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason(`${k}-${m.id}`)} data-testid={`team-${k}-${m.username}`}>{t(ACTS[k][0])}</button>)}
              </td>
            </tr>))}</tbody></table></div>
      )}
      {askedRow && <ReasonPanel title={`${t(ACTS[asking[1]][0])}: ${askedRow.displayName} · ${askedRow.projectRole}`} label={t('obj.reason')} short={t('check.reason5')} go={t(ACTS[asking[1]][0])} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
        onSend={async (r) => Boolean(await act.run(act.asking, () => tm.teamAct(askedRow.id, asking[1], { reason: r }), t(ACTS[asking[1]][1]), act.setAskError))} onClose={act.stop} testid="team-reason-panel" />}
      <p className="small hr-links"><Link to={`/proj/stakeholders?projectId=${projectId}`}>{t('stk.title')}</Link> · <Link to="/proj/meetings">{t('mtg.listTitle')}</Link></p>
    </section>
  );
}
