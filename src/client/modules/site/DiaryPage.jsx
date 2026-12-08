import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { useSession } from '../core/api/index.js';
import { DIARY_CATEGORIES, fmtDate, st, today } from './api.js';
import { checkDiary } from './checks.js';
import { useSearch } from './parts.jsx';
import { AsOf, useAct, whenIST } from '../bd/cls.js';
import { Summary, mineOf } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Site Diary (part 14.03, FR-03): the free-form notes of a site and day with a category and attachments; the construction manager signs them off (never the person who wrote them) and a signed note is locked.
// P395: a note checked before it is sent (the site, the day, 3 to 4000 characters) in a summary linked to the field, what was typed kept when the server refuses; signing a note or a whole day and
// deleting asked first, each with a working label; "Read on … at …" and the signing in India time; the list's search, sort and page in the address. Who may sign stays the server's.
const CATEGORY = (t) => DIARY_CATEGORIES.map((c) => <option key={c} value={c}>{t(`cnd.diary.c.${c}`)}</option>);

function Entry({ t, id, onGone }) {
  const qc = useQueryClient(); const q = useQuery({ queryKey: ['site', 'diary-entry', id], queryFn: () => st.diaryEntry(id), retry: false });
  const act = useAct('site'); const { busy, error, note } = act; const [up, setUp] = useState(0); const [draft, setDraft] = useState(null);
  if (q.error?.status === 403) return <NoPermission what={t('cnd.diary.title')} permission="site.diary.view" />;
  if (q.isPending) return <Skeleton label={t('cnd.diary.title')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const e = q.data; const can = e.can; const refresh = () => { qc.invalidateQueries({ queryKey: ['site'] }); qc.invalidateQueries({ queryKey: ['list'] }); };
  const d = draft ?? { category: e.category, text: e.text };
  const label = (k, text) => (busy === k ? t('cls.working') : text);
  const save = async (ev) => {
    ev.preventDefault();
    const found = checkDiary(d, { editing: true }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (await act.run('save', () => st.updateDiary(e.id, { category: d.category, text: d.text.trim(), rowVersion: e.rowVersion }), t('cnd.saved'))) setDraft(null);
  };
  return (
    <div data-testid="diary-object" data-signed={e.signed ? '1' : '0'}>
      <PageHeader id="diary-h" title={<>{fmtDate(e.date)} · {e.siteCode} · {t(`cnd.diary.c.${e.category}`)} <StatusBadge status={e.signed ? 'APPROVED' : 'DRAFT'} label={e.signed ? t('cnd.diary.signed') : t('cnd.diary.notSigned')} /></>} meta={<><Link to="/site/diary">{t('cnd.diary.back')}</Link> · {t('cnd.diary.by')} {e.enteredBy}{e.signed ? ` · ${t('cnd.diary.signedBy')} ${e.signedBy}${e.signedAt ? ` · ${whenIST(e.signedAt)}` : ''}` : ''}</>} />
      <AsOf query={q} t={t} testid="diary-asof" />
      <Summary t={t} error={error} fieldOf={{ text: ['diary-edit-text', t('cnd.diary.text')], category: ['diary-edit-category', t('cnd.diary.category')] }} fallback="diary-actions" testid="diary-obj-error" />
      {note && <p className="mdm-banner" role="status" data-testid="diary-obj-note">{note}</p>}
      {can.edit ? (
        <form className="mdm-panel st-params" onSubmit={save} aria-label={t('diary.editNote')} noValidate>
          <div className="form-grid"><Field label={t('cnd.diary.category')} name="category" error={error}><select id="diary-edit-category" value={d.category} onChange={(x) => setDraft({ ...d, category: x.target.value })}>{CATEGORY(t)}</select></Field></div>
          <Field label={t('cnd.diary.text')} name="text" error={error}><textarea id="diary-edit-text" rows={5} value={d.text} maxLength={4000} onChange={(x) => setDraft({ ...d, text: x.target.value })} data-testid="diary-edit-text" /></Field>
          <div className="actions-row st-row-actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="diary-edit-save">{label('save', t('act.save'))}</button></div>
        </form>
      ) : <div className="mdm-panel"><p className="st-pre" data-testid="diary-text">{e.text}</p>{e.signed && <p className="muted" data-testid="diary-locked">{t('cnd.diary.locked')}</p>}</div>}
      <div className="actions-row no-print st-row-actions" id="diary-actions" tabIndex={-1}>
        {can.sign && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'sign'} onClick={() => { if (act.ask(t('diary.signAsk', { d: fmtDate(e.date), s: e.siteCode }))) act.run('sign', () => st.signDiary(e.id), t('cnd.diary.signedNote')); }} data-testid="diary-sign">{label('sign', t('cnd.diary.sign'))}</button>}
        {can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('cnd.diary.deleteAsk')) && await act.run('delete', () => st.removeDiary(e.id), null)) onGone(); }} data-testid="diary-delete">{label('delete', t('act.delete'))}</button>}
      </div>
      <section className="mdm-panel" aria-labelledby="diary-att-h" data-testid="diary-attachments"><h2 id="diary-att-h">{t('cnd.diary.attachments')} ({e.attachments})</h2>
        {can.attach && <FileUploader entity="site_diary" entityId={e.id} onDone={() => { setUp((n) => n + 1); refresh(); }} />}
        <AttachmentList key={up} entity="site_diary" entityId={e.id} canEdit={can.attach} />
      </section>
    </div>
  );
}

function NewEntry({ t, sites, onSaved }) {
  const [f, setF] = useState({ siteId: sites.length === 1 ? sites[0].id : null, date: today(), category: 'GENERAL', text: '' }); const act = useAct('site'); const { busy, error, note } = act;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = async (e) => {
    e.preventDefault();
    const found = checkDiary(f); if (Object.keys(found).length) { act.setNote(null); act.setError(mineOf(t, found)); return; }
    const x = await act.run('save', () => st.createDiary({ ...f, text: f.text.trim() }), t('diary.added'));
    if (x) { setF((v) => ({ ...v, text: '' })); onSaved(x); }
  };
  const fieldOf = { siteId: ['diary-site', t('f.site')], date: ['diary-date', t('f.date')], category: ['diary-category', t('cnd.diary.category')], text: ['diary-text-input', t('cnd.diary.text')] };
  return (
    <form className="mdm-panel no-print st-params" onSubmit={save} aria-label={t('cnd.diary.new')} data-testid="diary-form" noValidate>
      <h2>{t('cnd.diary.new')}</h2>
      <Summary t={t} error={error} fieldOf={fieldOf} fallback="diary-text-input" testid="diary-error" />
      <div className="form-grid">
        <Field label={t('f.site')} name="siteId" error={error}><select id="diary-site" value={f.siteId ?? ''} onChange={(e) => set('siteId', e.target.value ? Number(e.target.value) : null)} data-testid="diary-site"><option value="">{t('f.chooseSite')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.projectCode} · {s.code} {s.name}</option>)}</select></Field>
        <Field label={t('f.date')} name="date" error={error}><input id="diary-date" type="date" value={f.date} max={today()} onChange={(e) => e.target.value && set('date', e.target.value)} data-testid="diary-date" /></Field>
        <Field label={t('cnd.diary.category')} name="category" error={error}><select id="diary-category" value={f.category} onChange={(e) => set('category', e.target.value)} data-testid="diary-category">{CATEGORY(t)}</select></Field>
      </div>
      <Field label={t('cnd.diary.text')} name="text" error={error}><textarea id="diary-text-input" rows={3} value={f.text} maxLength={4000} onChange={(e) => set('text', e.target.value)} data-testid="diary-text-input" /></Field>
      {note && <p className="muted" role="status" data-testid="diary-note">{note}</p>}
      <div className="actions-row st-row-actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="diary-save">{busy === 'save' ? t('cls.working') : t('cnd.diary.add')}</button></div>
    </form>
  );
}

function SignDay({ t, sites, onDone }) {
  const [f, setF] = useState({ siteId: sites.length === 1 ? String(sites[0].id) : '', date: today() }); const act = useAct('site'); const { busy, error, note } = act;
  const go = async (e) => {
    e.preventDefault();
    if (!f.siteId) { act.setError(mineOf(t, { siteId: 'site' })); return; }
    const site = sites.find((s) => String(s.id) === f.siteId);
    if (!act.ask(t('diary.signDayAsk', { s: site?.code ?? '', d: fmtDate(f.date) }))) return;
    let n = 0; if (await act.run('signday', async () => { n = (await st.signDay({ siteId: Number(f.siteId), date: f.date })).signed; }, null)) { act.setNote(t('cnd.diary.signedN', { n })); onDone(); }
  };
  return (
    <form className="mdm-panel no-print st-params" aria-label={t('cnd.diary.signDay')} data-testid="diary-signday" onSubmit={go} noValidate>
      <h2>{t('cnd.diary.signDay')}</h2><p className="muted">{t('cnd.diary.signDayHelp')}</p>
      <Summary t={t} error={error} fieldOf={{ siteId: ['diary-sd-site', t('f.site')], date: ['diary-sd-date', t('f.date')] }} fallback="diary-sd-site" testid="diary-sd-error" />
      <div className="form-grid"><Field label={t('f.site')} name="siteId" error={error}><select id="diary-sd-site" value={f.siteId} onChange={(e) => setF({ ...f, siteId: e.target.value })} data-testid="diary-sd-site"><option value="">{t('f.chooseSite')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.projectCode} · {s.code}</option>)}</select></Field>
        <Field label={t('f.date')} name="date"><input id="diary-sd-date" type="date" value={f.date} max={today()} onChange={(e) => e.target.value && setF({ ...f, date: e.target.value })} /></Field></div>
      {note && <p className="mdm-banner" role="status" data-testid="diary-sd-note">{note}</p>}
      <button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'signday'} data-testid="diary-sd-go">{busy === 'signday' ? t('cls.working') : t('cnd.diary.signDay')}</button>
    </form>
  );
}

export default function DiaryPage() {
  const t = useT('site'); usePageTitle(t('cnd.diary.title'));
  const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? []; const qc = useQueryClient();
  const sitesQ = useQuery({ queryKey: ['site', 'diary-sites'], queryFn: st.diarySites, retry: false });
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="diary-h" data-testid="site-diary"><Entry key={id} t={t} id={id} onGone={() => navigateTo('/site/diary')} /></section>;
  if (sitesQ.error?.status === 403) return <NoPermission what={t('cnd.diary.title')} permission="site.diary.view" />;
  if (sitesQ.isPending) return <Skeleton label={t('cnd.diary.title')} rows={5} />;
  if (sitesQ.isError) return <ErrorState error={sitesQ.error} onRetry={sitesQ.refetch} />;
  const sites = sitesQ.data; const refresh = () => { qc.invalidateQueries({ queryKey: ['site'] }); qc.invalidateQueries({ queryKey: ['list'] }); };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="diary-h" data-testid="site-diary">
      <PageHeader id="diary-h" title={t('cnd.diary.title')} subtitle={t('cnd.diary.intro')} />
      {perms.includes('site.diary.create') && <NewEntry t={t} sites={sites.filter((s) => s.canCreate)} onSaved={refresh} />}
      {perms.includes('site.diary.sign') && <SignDay t={t} sites={sites} onDone={refresh} />}
      <ListReport listCode="site.diary" endpoint="/site/diary" title={t('cnd.diary.title')} session={session.data} address rowHref={(r) => `/site/diary?id=${r.id}`} onOpen={(r) => navigateTo(`/site/diary?id=${r.id}`)}
        cardFields={['date', 'site', 'category', 'text', 'signed']}
        empty={{ title: t('cnd.diary.emptyTitle'), text: t('cnd.diary.emptyBody') }} />
    </section>
  );
}
