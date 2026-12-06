import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DiscussionTab, TimelineTab } from '../../platform/collab/CollabTabs.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { formatDate } from '../../platform/format.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { dayIST, deploy } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import { readAt, shownTab, useAddressTab } from './hrAddress.js';
import './hr-pages.css';

// Crew (HR, part 07.03): one crew or gang of a site: its supervisor and trade, and its members with the dates they joined and left. The supervisor keeps the members of their own crew; a member must be deployed at the site
// (the server says so when not). A member is ended with a date, never deleted, so the history of who worked in the crew stays. Tabs: Members · Timeline · Discussion.
// P193: the tab is in the address (`tab=`); the time the crew was read is said; adding or ending a member shows that it is working and cannot be pressed twice, an employee not chosen is said before
// anything is sent, and ending a member asks first; the texts in en, hi and te; 44 px targets.
const TABS = [['members', 'Members'], ['timeline', 'Timeline'], ['discussion', 'Discussion']];
export default function CrewPage() {
  const t = useT('hr');
  const sp = new URLSearchParams(window.location.search);
  const id = Number(sp.get('id')) || null;
  const q = useQuery({ queryKey: ['hr', 'crew', id], queryFn: () => deploy.crews.get(id), enabled: Boolean(id), retry: false });
  usePageTitle(q.data ? `${q.data.code} ${q.data.name}` : t('crew.crew'));
  const [tab0, setTab] = useAddressTab('members');
  const tab = shownTab(tab0, TABS);
  if (!id) return <ErrorState title={t('crew.noCrewChosen')} error={{ message: 'Open a crew from Crews & Gangs.' }} />;
  if (q.error?.status === 403) return <NoPermission what="crews" permission="hr.crew.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('crew.loadingTheCrew')} rows={5} />;
  const c = q.data;
  const current = c.members.filter((m) => m.current);
  return (
    <section aria-labelledby="cr-title" data-testid="crew-page" className="hr-cls">
      <p className="hr-back"><Link to="/hr/crews">{t('crew.crewsGangs')}</Link></p>
      <header className="op-header">
        <PageHeader id="cr-title" title={<>{c.code} · {c.name}</>} status={<StatusBadge status={c.active ? 'ACTIVE' : 'CLOSED'} label={c.active ? t('crew.active') : t('crew.closed')} />} />
        <dl className="op-figures"><div><dt>{t('crew.site')}</dt><dd>{c.site}</dd></div><div><dt>{t('crew.project')}</dt><dd>{c.project}</dd></div><div><dt>{t('crew.trade')}</dt><dd>{c.trade ?? '—'}</dd></div><div><dt>{t('crew.supervisor')}</dt><dd data-testid="cr-supervisor">{c.supervisor ?? '—'}</dd></div><div><dt>{t('crew.membersNow')}</dt><dd data-testid="cr-count">{current.length}</dd></div></dl>
        <p className="muted small hr-asof" data-testid="cr-asof">{t('requisition.readAt', readAt(q.dataUpdatedAt))}</p>
      </header>
      <div role="tablist" aria-label={t('crew.crewSections')} className="op-tabs">{TABS.map(([k, l]) => <button key={k} type="button" role="tab" id={`cr-tab-${k}`} aria-selected={tab === k} aria-controls={`cr-panel-${k}`} tabIndex={tab === k ? 0 : -1} className={`op-tab${tab === k ? ' is-active' : ''}`} onClick={() => setTab(k)} data-testid={`cr-tab-${k}`}>{l}</button>)}</div>
      <div role="tabpanel" id={`cr-panel-${tab}`} aria-labelledby={`cr-tab-${tab}`} className="op-panel" tabIndex={0}>
        {tab === 'members' && <Members c={c} />}
        {tab === 'timeline' && <TimelineTab entity="hr_crew" id={c.id} />}
        {tab === 'discussion' && <DiscussionTab entity="hr_crew" id={c.id} />}
      </div>
    </section>
  );
}

function Members({ c }) {
  const t = useT('hr');
  const qc = useQueryClient();
  const [person, setPerson] = useState('');
  const [from, setFrom] = useState(dayIST(0));
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['hr'] });
  const run = async (fn, done) => { if (busy) return; setError(null); setNote(null); setBusy(true); try { await fn(); setNote(done); await refresh(); } catch (x) { setError(errorInfo(x)); } finally { setBusy(false); } };
  const add = (e) => {
    e.preventDefault();
    if (!person) { setError({ fields: { personId: t('crew.choosePerson') } }); return; }
    if (!from) { setError({ fields: { fromDate: t('crew.chooseFrom') } }); return; }
    run(async () => { await deploy.crews.addMember(c.id, { personType: 'EMPLOYEE', personId: Number(person), fromDate: from }); setPerson(''); }, t('crew.noteAdded'));
  };
  const end = (m) => { if (window.confirm(t('crew.endConfirm', { name: m.name ?? '' }))) run(() => deploy.crews.endMember(c.id, m.id, dayIST(0)), t('crew.noteEnded', { name: m.name ?? '' })); };
  return (
    <div data-testid="cr-members">
      {c.members.length === 0 ? <p className="muted">{t('crew.noMemberYetAdd', { site: c.site ?? '' })}.</p> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('crew.members')}><table className="grid"><thead><tr><th>{t('crew.name')}</th><th>{t('crew.code')}</th><th>{t('crew.designation')}</th><th>{t('crew.from')}</th><th>{t('crew.to')}</th><th><span className="sr-only">{t('crew.actions')}</span></th></tr></thead>
          <tbody>{c.members.map((m) => <tr key={m.id} data-testid="cr-member"><td data-label="Name">{m.personType === 'EMPLOYEE' ? <Link to={`/hr/employees/employee?id=${m.personId}`}>{m.name}</Link> : m.name}</td><td data-label="Code">{m.code ?? '—'}</td><td data-label="Designation">{m.designation ?? '—'}</td><td data-label="From">{formatDate(m.fromDate)}</td><td data-label="To">{m.toDate ? formatDate(m.toDate) : t('crew.open')}</td>
            <td data-label="Actions">{c.can.members && m.current && (!m.toDate || m.toDate > dayIST(0)) && <button type="button" className="btn btn-small" onClick={() => end(m)} disabled={busy} data-testid="cr-end">{t('crew.endToday')}</button>}</td></tr>)}</tbody></table></div>
      )}
      {c.can.members && c.active && (
        <form className="mdm-panel mdm-fields" noValidate onSubmit={add} aria-label={t('crew.addAMember')} data-testid="cr-add-form">
          <LookupField id="cr-person" label={t('crew.employee')} lookup="hr/employees" value={person} onChange={setPerson} error={error?.fields?.personId} required />
          <Field label={t('crew.joinsOn')} name="fromDate" error={error}><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} data-testid="cr-from" /></Field>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="cr-add">{busy ? t('requisition.working') : t('crew.addToTheCrew')}</button></div>
        </form>
      )}
      {error?.form && <p className="field-error" role="alert" data-testid="cr-error">{error.form}</p>}{note && <p role="status" className="mdm-banner" data-testid="cr-note">{note}</p>}
    </div>
  );
}
