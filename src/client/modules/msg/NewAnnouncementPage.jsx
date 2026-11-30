import { useEffect, useState } from 'react';
import { fetchLookup } from '../../platform/forms/LookupField.jsx';
import { comm } from '../../platform/messages/Comm.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// New Announcement (part 05.04, section 7.4): title, text, the audience (everyone, roles, projects, sites, departments: places narrow it, roles narrow it further), a live count of who will receive it, confirmation and an
// optional quiz, publish and expiry times. Save as a draft, or publish (now, or at the chosen time).
const useList = (lookup) => { const [rows, setRows] = useState([]); useEffect(() => { fetchLookup(lookup, { pageSize: 100 }).then((r) => setRows(r.data ?? [])).catch(() => setRows([])); }, [lookup]); return rows; };
const label = (r) => r.label ?? r.name ?? r.code ?? String(r.id);
const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const ROLES = ['PD', 'PM', 'SE', 'SUP', 'HRMGR', 'CFO', 'ACCMGR', 'PROCMGR', 'COMMGR', 'EMP'];

export default function NewAnnouncementPage() {
  const tt = useT('msg');
  usePageTitle(tt('newAnnouncement.newAnnouncement'));
  const projects = useList('iam/projects');
  const departments = useList('iam/departments');
  const [f, setF] = useState({ title: '', body: '', all: false, roles: [], projectIds: [], siteIds: '', departmentIds: [], requireConfirmation: false, quiz: [], publishAt: '', expiresAt: '' });
  const [count, setCount] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (p) => setF((cur) => ({ ...cur, ...p }));
  const audience = { all: f.all, roles: f.roles, projectIds: f.projectIds, siteIds: f.siteIds.split(/[\s,]+/).map(Number).filter(Boolean), departmentIds: f.departmentIds };
  const has = audience.all || audience.roles.length || audience.projectIds.length || audience.siteIds.length || audience.departmentIds.length;
  useEffect(() => { if (!has) { setCount(null); return undefined; } let live = true; const t = setTimeout(() => comm.audience(audience).then((r) => live && setCount(r.recipients)).catch(() => live && setCount(null)), 300); return () => { live = false; clearTimeout(t); }; }, [JSON.stringify(audience)]);
  const body = () => ({ title: f.title, body: f.body, audience, requireConfirmation: f.requireConfirmation, quiz: f.quiz.map((q) => ({ q: q.q, options: q.options.filter((o) => o.trim()), correct: q.correct })), ...(f.publishAt ? { publishAt: f.publishAt } : {}), ...(f.expiresAt ? { expiresAt: f.expiresAt } : {}) });
  const save = async (publish) => {
    setBusy(true); setError(null);
    try { const a = await comm.createAnnouncement(body()); if (publish) await comm.publishAnnouncement(a.id); navigateTo(`/collab/announcements?a=${a.id}`); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  const addQ = () => set({ quiz: [...f.quiz, { q: '', options: ['', ''], correct: 0 }], requireConfirmation: true });
  const setQ = (i, p) => set({ quiz: f.quiz.map((q, k) => (k === i ? { ...q, ...p } : q)) });
  const valid = f.title.trim().length >= 3 && f.body.trim().length >= 3 && has;
  return (
    <section aria-labelledby="na-title" data-testid="new-announcement">
      <PageHeader id="na-title" title={tt('newAnnouncement.newAnnouncement')} />
      <form className="card form-grid" onSubmit={(e) => { e.preventDefault(); save(true); }} noValidate aria-label={tt('newAnnouncement.newAnnouncement2')}>
        <fieldset><legend>{tt('newAnnouncement.theAnnouncement')}</legend>
          <Field label={tt('newAnnouncement.title')} name="title" error={error}><input value={f.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} data-testid="na-title-input" /></Field>
          <Field label={tt('newAnnouncement.text')} name="body" error={error}><textarea rows="5" value={f.body} maxLength={4000} onChange={(e) => set({ body: e.target.value })} data-testid="na-body" /></Field>
        </fieldset>
        <fieldset><legend>{tt('newAnnouncement.whoItIsFor')}</legend>
          <p className="muted small">{tt('newAnnouncement.choosePlacesProjectsSites')}</p>
          <label className="field field-inline"><span>{tt('newAnnouncement.everyoneInTheCompany')}</span><input type="checkbox" checked={f.all} onChange={(e) => set({ all: e.target.checked })} data-testid="na-all" /></label>
          {!f.all && <>
            <div role="group" aria-label={tt('newAnnouncement.projects')}><strong>{tt('newAnnouncement.projects')}</strong>{projects.length === 0 && <span className="muted small">{' '}{tt('newAnnouncement.none')}</span>}{projects.map((p) => <label key={p.id} className="field field-inline"><span>{label(p)}</span><input type="checkbox" checked={f.projectIds.includes(p.id)} onChange={() => set({ projectIds: toggle(f.projectIds, p.id) })} data-testid={`na-project-${p.id}`} /></label>)}</div>
            <div role="group" aria-label={tt('newAnnouncement.departments')}><strong>{tt('newAnnouncement.departments')}</strong>{departments.length === 0 && <span className="muted small">{' '}{tt('newAnnouncement.none')}</span>}{departments.map((p) => <label key={p.id} className="field field-inline"><span>{label(p)}</span><input type="checkbox" checked={f.departmentIds.includes(p.id)} onChange={() => set({ departmentIds: toggle(f.departmentIds, p.id) })} /></label>)}</div>
            <Field label={tt('newAnnouncement.siteNumbersCommaSeparated')} name="siteIds" error={error}><input value={f.siteIds} onChange={(e) => set({ siteIds: e.target.value })} inputMode="numeric" /></Field>
          </>}
          <div role="group" aria-label={tt('newAnnouncement.roles')}><strong>{tt('newAnnouncement.roles')}</strong>{ROLES.map((r) => <label key={r} className="field field-inline"><span>{r}</span><input type="checkbox" checked={f.roles.includes(r)} onChange={() => set({ roles: toggle(f.roles, r) })} data-testid={`na-role-${r}`} /></label>)}</div>
          <p role="status" data-testid="na-count">{has ? (count === null ? tt('newAnnouncement.counting') : `${count} ${count === 1 ? 'person' : 'people'} will receive it.`) : tt('newAnnouncement.chooseWhoItIs')}</p>
        </fieldset>
        <fieldset><legend>{tt('newAnnouncement.confirmationAndQuiz')}</legend>
          <label className="field field-inline"><span>{tt('newAnnouncement.askPeopleToConfirm')}</span><input type="checkbox" checked={f.requireConfirmation || f.quiz.length > 0} disabled={f.quiz.length > 0} onChange={(e) => set({ requireConfirmation: e.target.checked })} data-testid="na-confirm" /></label>
          {f.quiz.map((q, i) => (
            <div key={i} className="card" data-testid="na-quiz-item"><Field label={`Question ${i + 1}`} name={`quiz.${i}.q`} error={error}><input value={q.q} maxLength={200} onChange={(e) => setQ(i, { q: e.target.value })} data-testid={`na-q-${i}`} /></Field>
              {q.options.map((o, k) => <div key={k} className="field field-inline"><input aria-label={`Option ${k + 1} of question ${i + 1}`} value={o} maxLength={120} onChange={(e) => setQ(i, { options: q.options.map((x, j) => (j === k ? e.target.value : x)) })} data-testid={`na-q-${i}-o-${k}`} /><label><input type="radio" name={`correct-${i}`} checked={q.correct === k} onChange={() => setQ(i, { correct: k })} data-testid={`na-q-${i}-c-${k}`} />{' '}{tt('newAnnouncement.rightAnswer')}</label></div>)}
              <div className="actions">{q.options.length < 5 && <button type="button" className="btn btn-small" onClick={() => setQ(i, { options: [...q.options, ''] })}>{tt('newAnnouncement.addAnOption')}</button>}<button type="button" className="btn btn-small" onClick={() => set({ quiz: f.quiz.filter((_, k) => k !== i) })}>{tt('newAnnouncement.removeTheQuestion')}</button></div></div>
          ))}
          {f.quiz.length < 10 && <button type="button" className="btn" onClick={addQ} data-testid="na-add-q">{tt('newAnnouncement.addAQuizQuestion')}</button>}
        </fieldset>
        <fieldset><legend>{tt('newAnnouncement.when')}</legend>
          <Field label={tt('newAnnouncement.publishAtLeaveEmpty')} name="publishAt" error={error}><input type="datetime-local" value={f.publishAt} onChange={(e) => set({ publishAt: e.target.value })} data-testid="na-publish-at" /></Field>
          <Field label={tt('newAnnouncement.expiresAtOptional')} name="expiresAt" error={error}><input type="datetime-local" value={f.expiresAt} onChange={(e) => set({ expiresAt: e.target.value })} /></Field>
        </fieldset>
        {error?.form && <p className="field-error" role="alert" data-testid="na-error">{error.form}{error.correlationId && <>{' '}{tt('newAnnouncement.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
        <div className="actions">
          <button type="submit" className="btn btn-primary btn-large" disabled={!valid || busy} data-testid="na-publish">{f.publishAt ? tt('newAnnouncement.scheduleIt') : tt('newAnnouncement.publish')}</button>
          <button type="button" className="btn" disabled={!valid || busy} onClick={() => save(false)} data-testid="na-draft">{tt('newAnnouncement.saveAsADraft')}</button>
          <button type="button" className="btn" onClick={() => { if (!f.title && !f.body || window.confirm('Leave without saving?')) navigateTo('/collab/announcements'); }}>{tt('newAnnouncement.cancel')}</button>
        </div>
      </form>
    </section>
  );
}
