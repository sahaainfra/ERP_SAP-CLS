import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useSession } from '../core/api/index.js';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { dayIST, lt } from './api.js';
import { checkTimeBar } from './checks.js';
import { ProjectSelect, useSearch } from './parts.jsx';
import { AsOf, FormSummary, useAct, writeParam } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// Notices and Time Bars (part 11.05, FR-04): notices the contract requires within a time limit, with the days left, the alerts, and the letter that served them.
// P355: the project in the address (a reload, a shared link and Back from a letter return to it; the register and a letter's time bar lead here with it); read in India time with Refresh; the counts a
// stable grid of figures; the list a labelled table with the time bar as the row header and the letter that served it linked; the new time bar checked before sending (the project, what must be notified
// of 5 to 500, the event date, the days allowed 1 to 1000) in a summary linked to the field with the values kept (Create was greyed out without saying why); running the alerts asked first (it notifies
// people) and said once; one action at a time; 44 px targets. The deadline, the days left, the urgency and the status stay the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { projectId: 'tb-f-project', description: 'tb-f-description', clauseRef: 'tb-f-clause', eventDate: 'tb-f-event', limitDays: 'tb-f-days', claimRef: 'tb-f-claim', ownerUser: 'tb-f-owner' };
const COUNTS = ['open', 'critical', 'warning', 'lapsed', 'served'];
export default function TimeBarsPage() {
  const t = useT('engg');
  usePageTitle(t('tb.title'));
  const perms = useSession().data?.permissions ?? [];
  const sp = useSearch();
  const [projectId, setProject0] = useState(() => sp.get('projectId') ?? '');
  const setProjectId = (v) => { setProject0(v); writeParam('projectId', v, ''); };
  const act = useAct('engg'); const { error, note, busy } = act;
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ projectId: projectId || '', description: '', clauseRef: '', eventDate: dayIST(-1), limitDays: 28, claimRef: '', ownerUser: '' });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const q = useQuery({ queryKey: ['engg', 'time-bars', projectId], queryFn: () => lt.bars(projectId), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('tb.title')} permission="engg.letter.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const label = { projectId: t('f.project'), description: t('tb.description'), clauseRef: t('letter.clause'), eventDate: t('tb.eventDate'), limitDays: t('tb.limitDays'), claimRef: t('tb.claim'), ownerUser: t('tb.owner') };
  const create = async (e) => {
    e.preventDefault();
    const bad = checkTimeBar(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await act.run('create', () => lt.createBar({ projectId: Number(f.projectId), description: f.description.trim(), clauseRef: f.clauseRef.trim() || null, eventDate: f.eventDate, limitDays: Number(f.limitDays), claimRef: f.claimRef.trim() || null, ownerUser: f.ownerUser.trim() || null }), t('tb.created'))) { setOpen(false); setF((x) => ({ ...x, description: '', clauseRef: '', claimRef: '' })); }
  };
  const alerts = async () => {
    if (!act.ask(t('tb.runAsk'))) return;
    const r = await act.run('alerts', () => lt.alerts(), null);
    if (r && r !== true) act.setNote(t('tb.alertsRun', { alerts: r.timeBarAlerts.length, lapsed: r.lapsed.length, overdue: r.replyOverdue.length }));
  };
  const d = q.data;
  return (
    <section aria-labelledby="tb-h" data-testid="eg-timebars" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="tb-h" title={t('tb.title')} />
      <AsOf query={q} t={t} testid="tb-asof" />
      <div className="actions-row no-print">
        {perms.includes('engg.letter.create') && <button type="button" className="btn btn-primary" onClick={() => { act.setError(null); setOpen(!open); }} aria-expanded={open} data-testid="tb-new">{t('tb.new')}</button>}
        {perms.includes('engg.letter.approve') && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'alerts'} onClick={alerts} data-testid="tb-run">{busy === 'alerts' ? t('cls.working') : t('tb.runAlerts')}</button>}
        <span className="hr-links" data-testid="tb-links"><Link to={projectId ? `/engg/letters?filter[projectId]=${projectId}` : '/engg/letters'}>{t('nav.letters')}</Link></span>
      </div>
      {!open && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="tb-error" />}
      {note && <p className="mdm-banner" role="status" data-testid="tb-note">{note}</p>}
      {open && (
        <form className="mdm-panel" aria-label={t('tb.new')} data-testid="tb-form" onSubmit={create} noValidate>
          <h2>{t('tb.new')}</h2>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'tb-f-description', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="tb-form-error" />
          <div className="form-grid">
            <ProjectSelect value={f.projectId} onChange={(v) => set('projectId', v)} required testId="tb-f-project" id="tb-f-project" />
            <Field label={t('tb.description')} name="description"><input id="tb-f-description" value={f.description} onChange={(e) => set('description', e.target.value)} required maxLength={500} data-testid="tb-f-description" /></Field>
            <Field label={t('letter.clause')} name="clauseRef"><input id="tb-f-clause" value={f.clauseRef} onChange={(e) => set('clauseRef', e.target.value)} maxLength={120} data-testid="tb-f-clause" /></Field>
            <Field label={t('tb.eventDate')} name="eventDate"><input id="tb-f-event" type="date" required value={f.eventDate} onChange={(e) => set('eventDate', e.target.value)} data-testid="tb-f-event" /></Field>
            <Field label={t('tb.limitDays')} name="limitDays"><input id="tb-f-days" type="number" inputMode="numeric" min="1" max="1000" required value={f.limitDays} onChange={(e) => set('limitDays', e.target.value)} data-testid="tb-f-days" /></Field>
            <Field label={t('tb.claim')} name="claimRef"><input id="tb-f-claim" value={f.claimRef} onChange={(e) => set('claimRef', e.target.value)} maxLength={120} data-testid="tb-f-claim" /></Field>
            <Field label={t('tb.owner')} name="ownerUser"><input id="tb-f-owner" value={f.ownerUser} onChange={(e) => set('ownerUser', e.target.value)} maxLength={60} data-testid="tb-f-owner" /></Field>
          </div>
          <div className="actions"><button type="button" className="btn" onClick={() => { setOpen(false); act.setError(null); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="tb-create">{busy === 'create' ? t('cls.working') : t('tb.create')}</button></div>
        </form>
      )}
      <ProjectSelect value={projectId} onChange={setProjectId} allowAll testId="tb-filter" />
      {q.isPending ? <Skeleton label={t('tb.title')} rows={3} /> : (
        <>
          <ul className="eg-tiles" data-testid="tb-counts" aria-label={t('tb.counts')}>
            {COUNTS.map((k) => <li key={k} className="mdm-panel" data-testid={`tb-count-${k}`} data-value={d.counts[k]}><span className="eg-tile-value">{d.counts[k]}</span><span className="muted">{t(`tb.count.${k}`)}</span></li>)}
          </ul>
          <div className="mdm-panel" data-testid="tb-list"><h2 id="tb-list-h">{t('tb.list')}</h2>
            {d.rows.length === 0 ? <p className="muted">{t('tb.none')}</p> : (
              <div className="table-scroll" role="region" aria-labelledby="tb-list-h" tabIndex={0}><table><caption className="sr-only">{t('tb.list')}</caption>
                <thead><tr><th scope="col">{t('col.docNo')}</th><th scope="col">{t('tb.description')}</th><th scope="col">{t('letter.clause')}</th><th scope="col">{t('tb.deadline')}</th><th scope="col">{t('tb.daysLeft')}</th><th scope="col">{t('col.status')}</th><th scope="col">{t('tb.owner')}</th></tr></thead>
                <tbody>{d.rows.map((b) => <tr key={b.id} data-testid={`tb-row-${b.barNo}`} data-status={b.status} data-urgency={b.urgency}><th scope="row">{b.barNo}</th><td>{b.description}</td><td>{b.clauseRef ?? '—'}</td><td>{b.deadline}</td><td>{b.daysLeft ?? '—'}</td><td>{t(`tbs.${b.status}`)}{b.servedOn ? ` (${b.servedOn})` : ''}{b.servedLetterId ? <> · <Link to={`/engg/letter?id=${b.servedLetterId}`}>{t('tb.servedBy')}</Link></> : null}</td><td>{b.ownerUser ?? '—'}</td></tr>)}</tbody></table></div>
            )}</div>
        </>
      )}
    </section>
  );
}
