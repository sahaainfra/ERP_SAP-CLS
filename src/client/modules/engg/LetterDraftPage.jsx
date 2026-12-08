import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { LETTER_CATS, dayIST, lt } from './api.js';
import { checkLetter } from './checks.js';
import { ProjectSelect, useSearch } from './parts.jsx';
import { FormSummary, useAct } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import './engg-cls.css';

// Draft Outward Letter from template (part 11.05, FR-02): a standard text fills the subject and the body from the letter it answers; the letter is saved as a draft and sent for approval from its page.
// P354: the project and the letter answered kept from the link (the register's project and Reply on a letter), the letter answered linked; filling from a template saying it is working and what went wrong;
// the draft checked before sending (the project, the other party of 2 to 160, a subject of 3 to 300) in a summary linked to the field with the values kept (Save was greyed out without saying why); the
// waiting lines in the person's language (they were English only); Save saying it is working and sent once; 44 px targets. The wording of a template, the number and the approval stay the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { projectId: 'draft-project', templateCode: 'draft-template', party: 'draft-party', subject: 'draft-subject', category: 'draft-category', clauseRef: 'draft-clause', timeBarId: 'draft-timebar', bodyText: 'draft-body', contractual: 'draft-contractual', parentLetterId: 'draft-template' };
export default function LetterDraftPage() {
  const t = useT('engg');
  usePageTitle(t('draft.title'));
  const params = useSearch(); const parent = Number(params.get('parent')) || null; const pid = Number(params.get('projectId')) || '';
  const tq = useQuery({ queryKey: ['engg', 'letter-templates'], queryFn: lt.templates, retry: false });
  const pq = useQuery({ queryKey: ['engg', 'letter', parent], queryFn: () => lt.get(parent), enabled: Boolean(parent), retry: false });
  const [f, setF] = useState({ projectId: pid, templateCode: '', party: '', subject: '', category: 'OTHER', clauseRef: '', contractual: false, bodyText: '', parentLetterId: parent, timeBarId: '' });
  const act = useAct('engg'); const { error, busy } = act;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const bars = useQuery({ queryKey: ['engg', 'letter-bars', f.projectId], queryFn: () => lt.bars(f.projectId), enabled: Boolean(f.projectId), retry: false });
  useEffect(() => { if (parent && pid && !f.templateCode) set('templateCode', 'ACKNOWLEDGE'); }, [parent, pid]);
  const label = { projectId: t('f.project'), templateCode: t('draft.template'), party: t('letter.party'), subject: t('letter.subject'), category: t('letter.category'), clauseRef: t('letter.clause'), timeBarId: t('tb.serves'), bodyText: t('letter.body'), contractual: t('letter.contractualNotice'), parentLetterId: t('letter.answers') };
  const fill = async (code) => {
    set('templateCode', code); if (!code || !f.projectId) return;
    const r = await act.run('fill', () => lt.render({ projectId: Number(f.projectId), templateCode: code, parentLetterId: f.parentLetterId || null, clauseRef: f.clauseRef.trim() || null }), null);
    if (r && r !== true) setF((x) => ({ ...x, templateCode: code, subject: r.subject, bodyText: r.body, category: r.category, party: x.party || r.party || '', clauseRef: x.clauseRef || r.clauseRef || '', contractual: r.category === 'NOTICE' ? true : x.contractual }));
  };
  const save = async (e) => {
    e.preventDefault();
    const bad = checkLetter({ projectId: f.projectId, party: f.party, subject: f.subject }); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const r = await act.run('save', () => lt.create({ projectId: Number(f.projectId), direction: 'OUT', letterDate: dayIST(), party: f.party.trim(), subject: f.subject.trim(), category: f.category, clauseRef: f.clauseRef.trim() || null, contractual: f.contractual, bodyText: f.bodyText, templateCode: f.templateCode || null, parentLetterId: f.parentLetterId || null, timeBarId: f.timeBarId ? Number(f.timeBarId) : null }));
    if (r?.id) navigateTo(`/engg/letter?id=${r.id}`, { force: true });
  };
  return (
    <section aria-labelledby="draft-h" data-testid="letter-draft" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="draft-h" title={t('draft.title')} subtitle={pq.data ? <span data-testid="draft-parent">{t('letter.answers')}: <Link to={`/engg/letter?id=${pq.data.id}`}>{pq.data.letterNo ?? t('letter.draft')}</Link> · {pq.data.subject}</span> : null} />
      <span className="hr-links no-print" data-testid="draft-links"><Link to={pid ? `/engg/letters?filter[projectId]=${pid}` : '/engg/letters'}>{t('nav.letters')}</Link></span>
      {tq.isLoading && <Skeleton label={t('draft.template')} rows={2} />}{tq.isError && tq.error?.status !== 403 && <ErrorState error={tq.error} onRetry={tq.refetch} />}{bars.isLoading && <Skeleton label={t('tb.list')} rows={2} />}{bars.isError && bars.error?.status !== 403 && <ErrorState error={bars.error} onRetry={bars.refetch} />}
      <form className="mdm-panel" onSubmit={save} data-testid="draft-form" aria-label={t('draft.title')} noValidate>
        <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'draft-subject', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="draft-error" />
        <div className="form-grid">
          <ProjectSelect value={f.projectId} onChange={(v) => set('projectId', v)} required testId="draft-project" id="draft-project" />
          <Field label={t('draft.template')} name="templateCode"><select id="draft-template" value={f.templateCode} onChange={(e) => fill(e.target.value)} disabled={busy === 'fill'} aria-busy={busy === 'fill'} data-testid="draft-template"><option value="">—</option>{(tq.data ?? []).map((x) => <option key={x.code} value={x.code}>{t(`ltpl.${x.code}`)}</option>)}</select></Field>
          <Field label={t('letter.party')} name="party"><input id="draft-party" value={f.party} onChange={(e) => set('party', e.target.value)} required maxLength={160} data-testid="draft-party" /></Field>
          <Field label={t('letter.subject')} name="subject"><input id="draft-subject" value={f.subject} onChange={(e) => set('subject', e.target.value)} required maxLength={300} data-testid="draft-subject" /></Field>
          <Field label={t('letter.category')} name="category"><select id="draft-category" value={f.category} onChange={(e) => set('category', e.target.value)} data-testid="draft-category">{LETTER_CATS.map((k) => <option key={k} value={k}>{t(`lcat.${k}`)}</option>)}</select></Field>
          <Field label={t('letter.clause')} name="clauseRef"><input id="draft-clause" value={f.clauseRef} onChange={(e) => set('clauseRef', e.target.value)} maxLength={120} data-testid="draft-clause" /></Field>
          <Field label={t('tb.serves')} name="timeBarId"><select id="draft-timebar" value={f.timeBarId} onChange={(e) => set('timeBarId', e.target.value)} data-testid="draft-timebar"><option value="">—</option>{(bars.data?.rows ?? []).filter((b) => b.status === 'OPEN').map((b) => <option key={b.id} value={b.id}>{b.barNo} · {b.deadline} · {b.description.slice(0, 40)}</option>)}</select></Field>
          <Field label={t('letter.body')} name="bodyText"><textarea id="draft-body" value={f.bodyText} onChange={(e) => set('bodyText', e.target.value)} rows={10} maxLength={20000} data-testid="draft-body" /></Field>
        </div>
        {busy === 'fill' && <p role="status" data-testid="draft-filling">{t('cls.working')}</p>}
        <label className="eg-check"><input id="draft-contractual" type="checkbox" checked={f.contractual} onChange={(e) => set('contractual', e.target.checked)} data-testid="draft-contractual" /> {t('letter.contractualNotice')}</label>
        <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="draft-save">{busy === 'save' ? t('cls.working') : t('draft.save')}</button></div>
      </form>
    </section>
  );
}
