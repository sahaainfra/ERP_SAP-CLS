import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { pl } from './api.js';
import { checkSchedule } from './checks.js';
import { useSearch } from './parts.jsx';
import { FormSummary, useAct } from '../bd/cls.js';
import './plan-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Schedules (part 13.01, FR-01): the schedule versions of the projects; a new schedule starts on a calendar in force. A row opens the activities.
// P368: the list's search, sort, page, size and filters in the address (a reload, a shared link and Back from a schedule return to the same rows); the project of the link kept for a new schedule; the new
// schedule checked before sending (the project, a name of 3 to 200, a calendar in force, the start date) in a summary linked to the field with the values kept, a project without a calendar in force
// saying so with the calendars linked; Create saying it is working and sent once; the calendars a link (it was a button); 44 px targets. One open schedule per project, the CPM dates and the critical count
// stay the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { projectId: 'ps-project', name: 'ps-name', calendarId: 'ps-calendar', startDate: 'ps-start', dataDate: 'ps-start', reason: 'ps-name' };
function NewSchedule({ t, projectId, onDone }) {
  const pq = useQuery({ queryKey: ['plan', 'projects'], queryFn: pl.projects, retry: false });
  const [f, setF] = useState({ projectId: projectId ?? '', name: '', calendarId: '', startDate: '' });
  const act = useAct('plan'); const { error, busy } = act;
  const oq = useQuery({ queryKey: ['plan', 'options', f.projectId], queryFn: () => pl.options(f.projectId), enabled: Boolean(f.projectId), retry: false });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const label = { projectId: t('f.project'), name: t('f.name'), calendarId: t('f.calendar'), startDate: t('f.start'), dataDate: t('f.dataDate'), reason: t('f.name') };
  const save = async (e) => {
    e.preventDefault();
    const bad = checkSchedule(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const r = await act.run('create', () => pl.createSchedule({ projectId: Number(f.projectId), name: f.name.trim(), calendarId: Number(f.calendarId), startDate: f.startDate }));
    if (r?.id) onDone(r);
  };
  return (
    <form className="mdm-panel pl-params" onSubmit={save} data-testid="ps-form" aria-label={t('sch.new')} noValidate>
      <h2>{t('sch.new')}</h2>
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'ps-name', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="ps-error" />
      <div className="form-grid">
        <Field label={t('f.project')} name="projectId"><select id="ps-project" value={f.projectId} onChange={(e) => setF((x) => ({ ...x, projectId: e.target.value, calendarId: '' }))} required data-testid="ps-project"><option value="">{t('f.chooseProject')}</option>{(pq.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
        <Field label={t('f.name')} name="name"><input id="ps-name" value={f.name} onChange={(e) => set('name', e.target.value)} required maxLength={200} data-testid="ps-name" /></Field>
        <Field label={t('f.calendar')} name="calendarId"><select id="ps-calendar" value={f.calendarId} onChange={(e) => set('calendarId', e.target.value)} required data-testid="ps-calendar"><option value="">—</option>{(oq.data?.calendars ?? []).map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></Field>
        <Field label={t('f.start')} name="startDate"><input id="ps-start" type="date" value={f.startDate} onChange={(e) => set('startDate', e.target.value)} required data-testid="ps-start" /></Field>
      </div>
      {f.projectId && oq.data && oq.data.calendars.length === 0 && <p className="field-error" role="alert" data-testid="ps-nocal">{t('sch.noCalendar')} <Link to="/plan/calendars">{t('cal.title')}</Link></p>}
      <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="ps-save">{busy === 'create' ? t('cls.working') : t('sch.create')}</button></div>
    </form>
  );
}
export default function SchedulesPage() {
  const t = useT('plan');
  usePageTitle(t('sch.title'));
  const session = useSession(); const perms = session.data?.permissions ?? []; const [adding, setAdding] = useState(false);
  const fp = Number(useSearch().get('filter[projectId]')) || null;
  return (
    <section aria-labelledby="ps-h" data-testid="plan-schedules" className="hr-cls bd-pages">
      <PageHeader id="ps-h" srOnly title={t('sch.title')} />
      <div className="actions-row no-print">
        {perms.includes('plan.schedule.create') && <button type="button" className="btn btn-primary" onClick={() => setAdding(!adding)} aria-expanded={adding} data-testid="ps-new">{t('sch.new')}</button>}
        <span className="hr-links" data-testid="ps-links"><Link to="/plan/calendars" data-testid="ps-calendars">{t('cal.title')}</Link></span>
      </div>
      {adding && <NewSchedule t={t} projectId={fp} onDone={(s) => navigateTo(`/plan/activities?scheduleId=${s.id}`, { force: true })} />}
      <ListReport listCode="plan.schedules" endpoint="/plan/schedules" title={t('sch.title')} session={session.data} address rowHref={(r) => `/plan/activities?scheduleId=${r.id}`} onOpen={(r) => navigateTo(`/plan/activities?scheduleId=${r.id}`)}
        cardFields={['docNo', 'name', 'project', 'status', 'finishDate']} statusKey="status"
        empty={{ title: t('sch.emptyTitle'), text: t('sch.emptyBody') }} contextFilters={fp ? [{ key: 'projectId', op: 'eq', value: String(fp) }] : []} />
    </section>
  );
}
