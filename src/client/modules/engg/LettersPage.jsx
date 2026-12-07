import { useState } from 'react';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { LETTER_CATS, dayIST, lt } from './api.js';
import { checkLetter } from './checks.js';
import { ProjectSelect, useSearch } from './parts.jsx';
import { FormSummary, useAct, writeParam } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// Correspondence Register (part 11.05): inward and outward tabs with the overdue-reply filter; an inward letter is registered on this page, an outward one is drafted on its own page.
// P352: the direction and the overdue filter in the address with the list's search, sort, page, size and filters (a reload, a shared link and Back from a letter return to the same rows); the project
// kept for drafting and for the time bars; Register and Draft only with the right to create; the inward letter checked before sending (the project, the other party of 2 to 160, a subject of 3 to 300, the
// letter date, the reply date) in a summary linked to the field with the values kept (Register was greyed out without saying why), Register saying it is working and sent once; 44 px targets. The rows, the
// reply status and the overdue flag are the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const DIRS = ['ALL', 'IN', 'OUT'];
const FIELD = { projectId: 'lt-f-project', theirRef: 'lt-f-theirRef', letterDate: 'lt-f-letterDate', party: 'lt-f-party', subject: 'lt-f-subject', category: 'lt-f-category', clauseRef: 'lt-f-clauseRef', responseDue: 'lt-f-responseDue', assignedTo: 'lt-f-assignedTo', tags: 'lt-f-tags' };
export default function LettersPage() {
  const t = useT('engg');
  usePageTitle(t('letter.registerTitle'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const sp = useSearch();
  const fp = Number(sp.get('filter[projectId]')) || null;
  const [tab, setTab0] = useState(() => (DIRS.includes(sp.get('dir')) ? sp.get('dir') : 'ALL'));
  const [overdue, setOverdue0] = useState(() => sp.get('overdue') === '1');
  const setTab = (k) => { setTab0(k); writeParam('dir', k, 'ALL'); };
  const setOverdue = (v) => { setOverdue0(v); writeParam('overdue', v ? '1' : ''); };
  const act = useAct('engg'); const { error, busy } = act;
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ projectId: fp ?? '', theirRef: '', letterDate: dayIST(), party: '', subject: '', category: 'INSTRUCTION', clauseRef: '', responseDue: dayIST(7), assignedTo: '', tags: '' });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const label = { projectId: t('f.project'), theirRef: t('letter.theirRef'), letterDate: t('letter.date'), party: t('letter.party'), subject: t('letter.subject'), category: t('letter.category'), clauseRef: t('letter.clause'), responseDue: t('letter.responseDue'), assignedTo: t('letter.assignedTo'), tags: t('letter.tags') };
  const register = async (e) => {
    e.preventDefault();
    const bad = checkLetter(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const r = await act.run('register', () => lt.create({ projectId: Number(f.projectId), direction: 'IN', theirRef: f.theirRef.trim() || null, letterDate: f.letterDate, party: f.party.trim(), subject: f.subject.trim(), category: f.category, clauseRef: f.clauseRef.trim() || null, responseDue: f.responseDue || null, assignedTo: f.assignedTo.trim() || null, tags: f.tags.trim() || null }));
    if (r?.id) navigateTo(`/engg/letter?id=${r.id}`, { force: true });
  };
  const ctx = [...(fp ? [{ key: 'projectId', op: 'eq', value: String(fp) }] : []), ...(tab !== 'ALL' ? [{ key: 'direction', op: 'eq', value: tab }] : []), ...(overdue ? [{ key: 'overdue', op: 'eq', value: '1' }] : [])];
  const txt = (k, text, props = {}) => <Field label={text} name={k}><input id={FIELD[k]} value={f[k]} onChange={(e) => set(k, e.target.value)} data-testid={`lt-f-${k}`} {...props} /></Field>;
  return (
    <section aria-labelledby="lt-list-h" data-testid="eg-letters" className="hr-cls bd-pages">
      <PageHeader id="lt-list-h" srOnly title={t('letter.registerTitle')} />
      <div className="actions-row no-print">
        {perms.includes('engg.letter.create') && <button type="button" className="btn btn-primary" onClick={() => { act.setError(null); setOpen(!open); }} aria-expanded={open} data-testid="lt-new-in">{t('letter.registerInward')}</button>}
        {perms.includes('engg.letter.create') && <button type="button" className="btn" onClick={() => navigateTo(fp ? `/engg/letter-draft?projectId=${fp}` : '/engg/letter-draft')} data-testid="lt-new-out">{t('letter.draftOutward')}</button>}
        <span className="hr-links" data-testid="lt-links"><Link to={fp ? `/engg/time-bars?projectId=${fp}` : '/engg/time-bars'}>{t('tb.title')}</Link></span>
      </div>
      <div role="group" aria-label={t('letter.direction')} className="actions-row no-print" data-testid="lt-tabs">
        {DIRS.map((k) => <button key={k} type="button" className={`btn${tab === k ? ' btn-primary' : ''}`} aria-pressed={tab === k} onClick={() => setTab(k)} data-testid={`lt-tab-${k}`}>{t({ ALL: 'letter.all', IN: 'letter.inward', OUT: 'letter.outward' }[k])}</button>)}
        <label className="eg-check"><input type="checkbox" checked={overdue} onChange={(e) => setOverdue(e.target.checked)} data-testid="lt-overdue" /> {t('letter.overdueOnly')}</label>
      </div>
      {open && (
        <form className="mdm-panel" aria-label={t('letter.registerInward')} data-testid="lt-new-form" onSubmit={register} noValidate>
          <h2>{t('letter.registerInward')}</h2>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'lt-f-subject', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="lt-error" />
          <div className="form-grid">
            <ProjectSelect value={f.projectId} onChange={(v) => set('projectId', v)} required testId="lt-f-project" id="lt-f-project" />
            {txt('theirRef', t('letter.theirRef'), { maxLength: 120 })}
            <Field label={t('letter.date')} name="letterDate"><input id="lt-f-letterDate" type="date" required value={f.letterDate} onChange={(e) => set('letterDate', e.target.value)} data-testid="lt-f-letterDate" /></Field>
            {txt('party', t('letter.party'), { required: true, maxLength: 160 })}{txt('subject', t('letter.subject'), { required: true, maxLength: 300 })}
            <Field label={t('letter.category')} name="category"><select id="lt-f-category" value={f.category} onChange={(e) => set('category', e.target.value)} data-testid="lt-f-category">{LETTER_CATS.map((k) => <option key={k} value={k}>{t(`lcat.${k}`)}</option>)}</select></Field>
            {txt('clauseRef', t('letter.clause'), { maxLength: 120 })}
            <Field label={t('letter.responseDue')} name="responseDue"><input id="lt-f-responseDue" type="date" value={f.responseDue} onChange={(e) => set('responseDue', e.target.value)} data-testid="lt-f-responseDue" /></Field>
            {txt('assignedTo', t('letter.assignedTo'), { maxLength: 60 })}{txt('tags', t('letter.tags'), { maxLength: 300 })}
          </div>
          <div className="actions"><button type="button" className="btn" onClick={() => setOpen(false)}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'register'} data-testid="lt-register">{busy === 'register' ? t('cls.working') : t('letter.register')}</button></div>
        </form>
      )}
      <ListReport key={`${tab}-${overdue}`} listCode="engg.letters" endpoint="/engg/letters" title={t('letter.registerTitle')} session={session.data} address rowHref={(r) => `/engg/letter?id=${r.id}`} onOpen={(r) => navigateTo(`/engg/letter?id=${r.id}`)} cardFields={['letterNo', 'subject', 'party', 'statusLabel']} statusKey="statusLabel"
        empty={{ title: t('letter.emptyTitle'), text: t('letter.emptyBody') }} contextFilters={ctx} />
    </section>
  );
}
