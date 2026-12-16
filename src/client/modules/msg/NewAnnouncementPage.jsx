import '../core/pages/setup.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import SectionNav from '../core/components/SectionNav.jsx';
import { useEffect, useRef, useState } from 'react';
import { ErrorSummary, fetchLookup, useUnsavedGuard } from '../../platform/forms/index.js';
import { comm } from '../../platform/messages/Comm.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './NewAnnouncementPage.css';

// New Announcement (part 05.04, section 7.4): title, text, the audience (everyone, roles, projects, sites, departments: places narrow it, roles narrow it further), a live count of who will receive it, confirmation and an
// optional quiz, publish and expiry times. Save as a draft, or publish (now, or at the chosen time).
// The page checks what it can before sending and lists every problem in one summary with links to the fields; the server's answer (who may be announced to, a time that has passed) is listed the same way, and what
// was typed stays. Each send carries a key made from what is sent, so pressing again after a lost answer is answered once; when the announcement was saved but publishing failed, trying again publishes that same
// draft (changed first if the form was changed) instead of making a second one. Times are India time (IST): the browser's field has no zone, so the page says it.
const useList = (lookup) => { const [rows, setRows] = useState([]); useEffect(() => { fetchLookup(lookup, { pageSize: 100 }).then((r) => setRows(r.data ?? [])).catch(() => setRows([])); }, [lookup]); return rows; };
const label = (r) => r.label ?? r.name ?? r.code ?? String(r.id);
const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const ROLES = ['PD', 'PM', 'SE', 'SUP', 'HRMGR', 'CFO', 'ACCMGR', 'PROCMGR', 'COMMGR', 'EMP'];
const EMPTY = { title: '', body: '', all: false, roles: [], projectIds: [], siteIds: '', departmentIds: [], requireConfirmation: false, quiz: [], publishAt: '', expiresAt: '' };
// the field's value is a wall-clock time in India; the server is told the zone
const ist = (v) => (v ? `${v}:00+05:30` : '');
const istNow = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 16);
const sitesOf = (text) => text.split(/[\s,]+/).filter(Boolean);
/** What the page can see is wrong before sending: field -> message (in the order of the form). */
export function check(f, t, now = istNow()) {
  const e = {};
  if (f.title.trim().length < 3) e.title = t('newAnnouncement.errTitle');
  if (f.body.trim().length < 3) e.body = t('newAnnouncement.errBody');
  const sites = sitesOf(f.siteIds);
  if (!f.all && sites.some((s) => !/^[1-9]\d*$/.test(s))) e.siteIds = t('newAnnouncement.errSites');
  if (!(f.all || f.roles.length || f.projectIds.length || f.departmentIds.length || sites.length)) e.audience = t('newAnnouncement.errAudience');
  f.quiz.forEach((q, i) => {
    if (q.q.trim().length < 3) e[`quiz.${i}.q`] = t('newAnnouncement.errQuestion');
    const filled = q.options.filter((o) => o.trim());
    if (filled.length < 2) e[`quiz.${i}.options`] = t('newAnnouncement.errOptions');
    else if (!q.options[q.correct]?.trim()) e[`quiz.${i}.options`] = t('newAnnouncement.errCorrect');
  });
  if (f.publishAt && f.publishAt <= now) e.publishAt = t('newAnnouncement.errPublishPast');
  if (f.expiresAt && f.expiresAt <= now) e.expiresAt = t('newAnnouncement.errExpiresPast');
  else if (f.expiresAt && f.publishAt && f.expiresAt <= f.publishAt) e.expiresAt = t('newAnnouncement.errExpiresBefore');
  return e;
}
// the server names fields by their place in what was sent; the summary links them to the field that shows them
const fieldOf = (path) => {
  if (path.startsWith('audience')) return 'audience';
  const m = /^quiz\.(\d+)\.(q|options|correct)/.exec(path);
  if (m) return `quiz.${m[1]}.${m[2] === 'q' ? 'q' : 'options'}`;
  return path;
};

export default function NewAnnouncementPage() {
  const tt = useT('msg');
  usePageTitle(tt('newAnnouncement.newAnnouncement'));
  const projects = useList('iam/projects');
  const departments = useList('iam/departments');
  const [f, setF] = useState(EMPTY);
  const [count, setCount] = useState({ n: null, error: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState('');
  const [saved, setSaved] = useState(null);
  // what was sent and its key; the announcement made by an earlier attempt (when publishing it then failed)
  const attempt = useRef({ body: '', key: '' });
  const made = useRef(null);
  const dirty = !saved && JSON.stringify(f) !== JSON.stringify(EMPTY);
  useUnsavedGuard(dirty);
  // after a save the guard is off before the page moves to the announcement
  useEffect(() => { if (saved) navigateTo(saved, { force: true }); }, [saved]);
  const set = (p) => setF((cur) => ({ ...cur, ...p }));
  const audience = { all: f.all, roles: f.roles, projectIds: f.all ? [] : f.projectIds, siteIds: f.all ? [] : sitesOf(f.siteIds).map(Number).filter((n) => Number.isInteger(n) && n > 0), departmentIds: f.all ? [] : f.departmentIds };
  const has = audience.all || audience.roles.length || audience.projectIds.length || audience.siteIds.length || audience.departmentIds.length;
  useEffect(() => {
    if (!has) { setCount({ n: null, error: '' }); return undefined; }
    let live = true;
    setCount({ n: null, error: '' });
    const t = setTimeout(() => comm.audience(audience).then((r) => live && setCount({ n: r.recipients, error: '' })).catch((e) => live && setCount({ n: null, error: e?.status ? e.message : tt('newAnnouncement.countOffline') })), 300);
    return () => { live = false; clearTimeout(t); };
  }, [JSON.stringify(audience)]);
  const body = () => ({ title: f.title.trim(), body: f.body.trim(), audience, requireConfirmation: f.requireConfirmation || f.quiz.length > 0, quiz: f.quiz.map((q) => { const kept = q.options.map((o, k) => [o.trim(), k]).filter(([o]) => o); return { q: q.q.trim(), options: kept.map(([o]) => o), correct: Math.max(0, kept.findIndex(([, k]) => k === q.correct)) }; }), ...(f.publishAt ? { publishAt: ist(f.publishAt) } : {}), ...(f.expiresAt ? { expiresAt: ist(f.expiresAt) } : {}) });
  const keyFor = (b) => { if (attempt.current.body !== b) attempt.current = { body: b, key: globalThis.crypto.randomUUID() }; return attempt.current.key; };
  const save = async (publish) => {
    if (busy) return;
    setError(null);
    const wrong = check(f, tt);
    if (Object.keys(wrong).length) { setError({ form: tt('newAnnouncement.correctTheFields'), fields: wrong }); return; }
    const b = body();
    const sent = JSON.stringify(b);
    setBusy(publish ? 'publish' : 'draft');
    try {
      let a = made.current;
      if (!a) { a = await comm.createAnnouncement(b, keyFor(`create-${sent}`)); made.current = { ...a, sent }; }
      else if (a.sent !== sent) { a = await comm.updateAnnouncement(a.id, { ...b, version: a.version }, keyFor(`update-${a.id}-${a.version}-${sent}`)); made.current = { ...a, sent }; }
      if (publish) await comm.publishAnnouncement(a.id, keyFor(`publish-${a.id}`));
      setSaved(`/collab/announcements?view=sent&a=${a.id}`);
    } catch (e) {
      if (!e?.status) { setError({ form: made.current ? tt('newAnnouncement.savedNotPublished') : tt('newAnnouncement.notSent'), fields: {} }); return; }
      const info = errorInfo(e);
      const fields = Object.fromEntries(Object.entries(info.fields ?? {}).map(([k, v]) => [fieldOf(k), v]));
      setError({ ...info, fields, form: made.current && publish ? `${tt('newAnnouncement.savedAsDraft')} ${info.form}` : info.form });
    } finally { setBusy(''); }
  };
  const addQ = () => set({ quiz: [...f.quiz, { q: '', options: ['', ''], correct: 0 }], requireConfirmation: true });
  const setQ = (i, p) => set({ quiz: f.quiz.map((q, k) => (k === i ? { ...q, ...p } : q)) });
  const fields = error?.fields ?? {};
  const labelOf = (k) => {
    const m = /^quiz\.(\d+)\.(q|options)$/.exec(k);
    if (m) return tt(m[2] === 'q' ? 'newAnnouncement.questionN' : 'newAnnouncement.optionsOfN', { n: Number(m[1]) + 1 });
    return { title: tt('newAnnouncement.titleLabel'), body: tt('newAnnouncement.textLabel'), audience: tt('newAnnouncement.whoItIsFor'), siteIds: tt('newAnnouncement.siteNumbersCommaSeparated'), publishAt: tt('newAnnouncement.publishAtLabel'), expiresAt: tt('newAnnouncement.expiresAtLabel') }[k] ?? k;
  };
  const invalid = (k, id) => (fields[k] ? { 'aria-invalid': true, 'aria-describedby': `${id}-err` } : {});
  const errText = (k, id) => (fields[k] ? <span className="field-error" id={`${id}-err`}>{fields[k]}</span> : null);
  return (
    <section data-setup-page="" aria-labelledby="na-title" data-testid="new-announcement">
      <PageHeader id="na-title" title={tt('newAnnouncement.newAnnouncement')} />
      <form className="card form-grid" onSubmit={(e) => { e.preventDefault(); save(true); }} noValidate aria-label={tt('newAnnouncement.newAnnouncement2')} data-testid="na-form">
        <SectionNav />
        <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} />
        <fieldset><legend>{tt('newAnnouncement.theAnnouncement')}</legend>
          <Field label={tt('newAnnouncement.title')} name="title" error={error}><input id="f-title" value={f.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} data-testid="na-title-input" /></Field>
          <Field label={tt('newAnnouncement.text')} name="body" error={error}><textarea id="f-body" rows="5" value={f.body} maxLength={4000} onChange={(e) => set({ body: e.target.value })} data-testid="na-body" /></Field>
        </fieldset>
        <fieldset aria-describedby="na-audience-hint" data-field="f-audience"><legend>{tt('newAnnouncement.whoItIsFor')}</legend>
          <p className="muted small" id="na-audience-hint">{tt('newAnnouncement.choosePlacesProjectsSites')}</p>
          <label className="field field-inline na-check"><span>{tt('newAnnouncement.everyoneInTheCompany')}</span><input id="f-audience" type="checkbox" checked={f.all} onChange={(e) => set({ all: e.target.checked })} {...invalid('audience', 'f-audience')} data-testid="na-all" /></label>
          {errText('audience', 'f-audience')}
          {!f.all && <>
            <div role="group" aria-labelledby="na-projects" className="na-group"><strong id="na-projects">{tt('newAnnouncement.projects')}</strong>{projects.length === 0 && <span className="muted small">{' '}{tt('newAnnouncement.none')}</span>}{projects.map((p) => <label key={p.id} className="field field-inline na-check"><span>{label(p)}</span><input type="checkbox" checked={f.projectIds.includes(p.id)} onChange={() => set({ projectIds: toggle(f.projectIds, p.id) })} data-testid={`na-project-${p.id}`} /></label>)}</div>
            <div role="group" aria-labelledby="na-departments" className="na-group"><strong id="na-departments">{tt('newAnnouncement.departments')}</strong>{departments.length === 0 && <span className="muted small">{' '}{tt('newAnnouncement.none')}</span>}{departments.map((p) => <label key={p.id} className="field field-inline na-check"><span>{label(p)}</span><input type="checkbox" checked={f.departmentIds.includes(p.id)} onChange={() => set({ departmentIds: toggle(f.departmentIds, p.id) })} data-testid={`na-department-${p.id}`} /></label>)}</div>
            <Field label={tt('newAnnouncement.siteNumbersCommaSeparated')} name="siteIds" error={error}><input id="f-siteIds" value={f.siteIds} onChange={(e) => set({ siteIds: e.target.value })} inputMode="numeric" data-testid="na-sites" /></Field>
          </>}
          <div role="group" aria-labelledby="na-roles" className="na-group"><strong id="na-roles">{tt('newAnnouncement.roles')}</strong>{ROLES.map((r) => <label key={r} className="field field-inline na-check"><span>{r}</span><input type="checkbox" checked={f.roles.includes(r)} onChange={() => set({ roles: toggle(f.roles, r) })} data-testid={`na-role-${r}`} /></label>)}</div>
          <p role="status" data-testid="na-count" className={count.error ? 'field-error' : undefined}>{!has ? tt('newAnnouncement.chooseWhoItIs') : count.error ? count.error : count.n === null ? tt('newAnnouncement.counting') : tt(count.n === 1 ? 'newAnnouncement.countOne' : 'newAnnouncement.countMany', { n: count.n })}</p>
        </fieldset>
        <fieldset><legend>{tt('newAnnouncement.confirmationAndQuiz')}</legend>
          <label className="field field-inline na-check"><span>{tt('newAnnouncement.askPeopleToConfirm')}</span><input type="checkbox" checked={f.requireConfirmation || f.quiz.length > 0} disabled={f.quiz.length > 0} onChange={(e) => set({ requireConfirmation: e.target.checked })} data-testid="na-confirm" /></label>
          {f.quiz.map((q, i) => (
            <div key={i} className="card" data-testid="na-quiz-item">
              <Field label={tt('newAnnouncement.questionN', { n: i + 1 })} name={`quiz.${i}.q`} error={error}><input id={`f-quiz-${i}-q`} value={q.q} maxLength={200} onChange={(e) => setQ(i, { q: e.target.value })} data-testid={`na-q-${i}`} /></Field>
              <fieldset className="na-options" data-field={`f-quiz-${i}-options`} {...(fields[`quiz.${i}.options`] ? { 'aria-describedby': `f-quiz-${i}-options-err` } : {})}><legend>{tt('newAnnouncement.optionsOfN', { n: i + 1 })}</legend>
                {q.options.map((o, k) => (
                  <div key={k} className="na-option">
                    <input id={k === 0 ? `f-quiz-${i}-options` : undefined} aria-label={tt('newAnnouncement.optionOf', { k: k + 1, n: i + 1 })} value={o} maxLength={120} onChange={(e) => setQ(i, { options: q.options.map((x, j) => (j === k ? e.target.value : x)) })} data-testid={`na-q-${i}-o-${k}`} />
                    <label className="na-check"><input type="radio" name={`correct-${i}`} checked={q.correct === k} onChange={() => setQ(i, { correct: k })} data-testid={`na-q-${i}-c-${k}`} /> {tt('newAnnouncement.rightAnswer')}<span className="sr-only"> {tt('newAnnouncement.optionOf', { k: k + 1, n: i + 1 })}</span></label>
                  </div>
                ))}
                {errText(`quiz.${i}.options`, `f-quiz-${i}-options`)}
              </fieldset>
              <div className="actions">{q.options.length < 5 && <button type="button" className="btn btn-small" onClick={() => setQ(i, { options: [...q.options, ''] })}><Truncate text={tt('newAnnouncement.addAnOption')} /></button>}<button type="button" className="btn btn-small" aria-label={tt('newAnnouncement.removeQuestionN', { n: i + 1 })} onClick={() => set({ quiz: f.quiz.filter((_, k) => k !== i) })}><Truncate text={tt('newAnnouncement.removeTheQuestion')} /></button></div>
            </div>
          ))}
          {f.quiz.length < 10 && <button type="button" className="btn" onClick={addQ} data-testid="na-add-q"><Truncate text={tt('newAnnouncement.addAQuizQuestion')} /></button>}
        </fieldset>
        <fieldset><legend>{tt('newAnnouncement.when')}</legend>
          <p className="muted small">{tt('newAnnouncement.timesAreIst')}</p>
          <Field label={tt('newAnnouncement.publishAtLeaveEmpty')} name="publishAt" error={error}><input id="f-publishAt" type="datetime-local" value={f.publishAt} onChange={(e) => set({ publishAt: e.target.value })} data-testid="na-publish-at" /></Field>
          <Field label={tt('newAnnouncement.expiresAtOptional')} name="expiresAt" error={error}><input id="f-expiresAt" type="datetime-local" value={f.expiresAt} onChange={(e) => set({ expiresAt: e.target.value })} data-testid="na-expires-at" /></Field>
        </fieldset>
        <ActionBar><div className="actions na-actions">
          <button type="submit" className="btn btn-primary btn-large" disabled={Boolean(busy)} aria-busy={busy === 'publish'} data-testid="na-publish">{busy === 'publish' ? tt('newAnnouncement.sending') : f.publishAt ? tt('newAnnouncement.scheduleIt') : tt('newAnnouncement.publish')}</button>
          <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'draft'} onClick={() => save(false)} data-testid="na-draft">{busy === 'draft' ? tt('newAnnouncement.saving') : tt('newAnnouncement.saveAsADraft')}</button>
          <button type="button" className="btn" onClick={() => navigateTo('/collab/announcements')} data-testid="na-cancel"><Truncate text={tt('newAnnouncement.cancel')} /></button>
        </div></ActionBar>
      </form>
    </section>
  );
}
