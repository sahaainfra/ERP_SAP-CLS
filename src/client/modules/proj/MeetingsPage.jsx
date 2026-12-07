import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { MTYPES, dayIST, st, tm } from './api.js';
import { checkNewMeeting } from './checks.js';
import { FormSummary, useAct } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Meetings (part 10.05, FR-04): the meetings of every project with their type, date, chair and the status of their minutes; a new meeting starts with its details, the agenda is added on the meeting page.
// P321: the list's search, sort, page, size and filters in the address (a reload, a shared link and Back from a meeting return to the same rows); New only with the right to create; the new meeting checked
// before sending (the project, a title, the date, the chair and the minute-taker) in a summary linked to the field, the values kept (Create was greyed out without saying why), Create saying it is working and
// sent once; the tracker linked; 44 px targets. The rows, counts and export are the server's, within the person's project scope.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { projectId: 'mtg-f-project', mtype: 'mtg-f-type', title: 'mtg-f-title', meetingDate: 'mtg-f-date', location: 'mtg-f-location', chairUser: 'mtg-f-chair', minuteTaker: 'mtg-f-taker' };
export default function MeetingsPage() {
  const t = useT('proj');
  usePageTitle(t('mtg.listTitle'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const act = useAct('proj'); const { error, busy } = act;
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ projectId: '', mtype: 'WEEKLY_PROGRESS', title: '', meetingDate: dayIST(), location: '', chairUser: '', minuteTaker: '' });
  const pq = useQuery({ queryKey: ['proj', 'picker'], queryFn: st.projects, retry: false, enabled: open });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const label = { projectId: t('st.project'), mtype: t('f.type'), title: t('mtg.titleField'), meetingDate: t('mtg.date'), location: t('mtg.location'), chairUser: t('mtg.chair'), minuteTaker: t('mtg.minuteTaker') };
  const create = async (e) => {
    e.preventDefault();
    const bad = checkNewMeeting(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const r = await act.run('create', () => tm.createMeeting({ projectId: Number(f.projectId), mtype: f.mtype, title: f.title.trim(), meetingDate: f.meetingDate, location: f.location.trim() || null, chairUser: f.chairUser, minuteTaker: f.minuteTaker, attendees: [], agenda: [], decisions: [], actions: [] }));
    if (r?.id) navigateTo(`/proj/meeting?id=${r.id}`, { force: true });
  };
  return (
    <section aria-labelledby="mtg-list-h" data-testid="meetings" className="hr-cls bd-pages">
      <PageHeader id="mtg-list-h" srOnly title={t('mtg.listTitle')} />
      <div className="actions-row no-print">
        {perms.includes('proj.meeting.create') && <button type="button" className="btn btn-primary" onClick={() => { act.setError(null); setOpen(!open); }} aria-expanded={open} data-testid="mtg-new">{t('mtg.new')}</button>}
        <span className="hr-links" data-testid="mtg-links"><Link to="/proj/action-tracker">{t('trk.title')}</Link></span>
      </div>
      {open && (
        <form className="mdm-panel" noValidate aria-label={t('mtg.new')} data-testid="mtg-new-form" onSubmit={create}>
          <h2>{t('mtg.new')}</h2>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k] ?? 'mtg-f-title', label[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="mtg-error" />
          <div className="form-grid">
            <Field label={t('st.project')} name="projectId" error={error}><select value={f.projectId} onChange={(e) => set('projectId', e.target.value)} required id="mtg-f-project" data-testid="mtg-f-project"><option value="">{t('st.chooseProject')}</option>{(pq.data ?? []).map((p) => <option key={p.projectId} value={p.projectId}>{p.code} · {p.name}</option>)}</select></Field>
            <Field label={t('f.type')} name="mtype" error={error}><select value={f.mtype} onChange={(e) => set('mtype', e.target.value)} id="mtg-f-type" data-testid="mtg-f-type">{MTYPES.map((k) => <option key={k} value={k}>{t(`mtg.type.${k}`)}</option>)}</select></Field>
            <Field label={t('mtg.titleField')} name="title" error={error}><input value={f.title} onChange={(e) => set('title', e.target.value)} required maxLength={200} id="mtg-f-title" data-testid="mtg-f-title" /></Field>
            <Field label={t('mtg.date')} name="meetingDate" error={error}><input type="date" value={f.meetingDate} onChange={(e) => set('meetingDate', e.target.value)} required id="mtg-f-date" data-testid="mtg-f-date" /></Field>
            <Field label={t('mtg.location')} name="location" error={error}><input value={f.location} onChange={(e) => set('location', e.target.value)} maxLength={200} id="mtg-f-location" /></Field>
            <LookupField id="mtg-f-chair" label={t('mtg.chair')} lookup="proj/people" valueKey="code" value={f.chairUser} onChange={(v) => set('chairUser', v)} required />
            <LookupField id="mtg-f-taker" label={t('mtg.minuteTaker')} lookup="proj/people" valueKey="code" value={f.minuteTaker} onChange={(v) => set('minuteTaker', v)} required />
          </div>
          <div className="actions"><button type="button" className="btn" onClick={() => { act.setError(null); setOpen(false); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="mtg-f-create">{busy === 'create' ? t('cls.working') : t('mtg.create')}</button></div>
        </form>
      )}
      <ListReport listCode="proj.meetings" endpoint="/proj/meetings" title={t('mtg.listTitle')} session={session.data} address rowHref={(r) => `/proj/meeting?id=${r.id}`} onOpen={(r) => navigateTo(`/proj/meeting?id=${r.id}`)} cardFields={['ref', 'title', 'meetingDate', 'statusLabel']} empty={{ title: t('mtg.emptyTitle'), text: t('mtg.emptyText') }} />
    </section>
  );
}
