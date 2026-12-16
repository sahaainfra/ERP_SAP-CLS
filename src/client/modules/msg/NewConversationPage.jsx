import '../core/pages/setup.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { usePeople, useCreateConversation } from '../../platform/messages/api.js';
import { ensureDevice, secApi, useSecureReady } from '../../platform/secure/engine.js';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorSummary, useUnsavedGuard } from '../../platform/forms/index.js';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './NewConversationPage.css';

// New conversation / New group (part 05.01, section 7.3): a person, a group, or a channel for a project, a site or a department; a conversation about a record is started from the record (or by its number).
// The page checks what the server would refuse before sending (one person for a direct conversation, a name and someone else for a group, the place of a channel, the record's number) and lists it in one summary
// with links to the fields; the server's own refusals are listed the same way, and what was chosen stays. Start sends a key made from what is sent, so pressing it again after a lost answer opens the conversation
// the server made instead of a second one; a direct conversation that already exists is opened, not repeated (the server's rule).
const KINDS = ['DIRECT', 'GROUP', 'PROJECT', 'SITE', 'DEPARTMENT', 'RECORD'];
const NAMED = ['GROUP', 'PROJECT', 'SITE', 'DEPARTMENT', 'RECORD', 'SECURE'];
const WITH_PEOPLE = ['DIRECT', 'GROUP', 'RECORD', 'SECURE'];
/** What the page can see is wrong before sending: field -> message, in the order of the form. */
export function check(f, t) {
  const e = {};
  if (f.kind === 'GROUP' && !f.title.trim()) e.title = t('newConversation.errGroupName');
  if (['PROJECT', 'DEPARTMENT'].includes(f.kind) && !f.place) e.place = t(f.kind === 'PROJECT' ? 'newConversation.errProject' : 'newConversation.errDepartment');
  if (f.kind === 'SITE' && !/^[1-9]\d*$/.test(String(f.place).trim())) e.place = t('newConversation.errSite');
  if (f.kind === 'RECORD' && !f.entityId.trim()) e.entityId = t('newConversation.errRecord');
  if (f.kind === 'DIRECT' && f.chosen.length !== 1) e.members = t('newConversation.errOnePerson');
  if (['GROUP', 'SECURE'].includes(f.kind) && f.chosen.length === 0) e.members = t('newConversation.errSomeone');
  return e;
}
// the server names the place by its kind; the summary links it to the one place field
const fieldOf = (k) => (['projectId', 'siteId', 'departmentId'].includes(k) ? 'place' : k);

export default function NewConversationPage({ session }) {
  const t = useT('msg');
  usePageTitle(t('newConversation.newConversation'));
  const [kind, setKind] = useState('DIRECT');
  const [title, setTitle] = useState('');
  const [chosen, setChosen] = useState([]);
  const [names, setNames] = useState({});
  const [who, setWho] = useState('');
  const [search, setSearch] = useState('');
  const [place, setPlace] = useState('');
  const [entity, setEntity] = useState('sample_doc');
  const [entityId, setEntityId] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const attempt = useRef({ body: '', key: '' });
  // the people search waits until typing stops
  useEffect(() => { const h = setTimeout(() => setSearch(who.trim()), 300); return () => clearTimeout(h); }, [who]);
  const people = usePeople(search);
  const create = useCreateConversation();
  const ready = useSecureReady();
  const kinds = ready.data?.ready && ready.data?.canCreate ? [...KINDS, 'SECURE'] : KINDS;
  const dirty = !done && Boolean(title.trim() || chosen.length || String(place).trim() || entityId.trim());
  useUnsavedGuard(dirty);
  useEffect(() => { if (done) navigateTo(done, { force: true }); }, [done]);
  const keyFor = (b) => { if (attempt.current.body !== b) attempt.current = { body: b, key: globalThis.crypto.randomUUID() }; return attempt.current.key; };
  const go = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const wrong = check({ kind, title, chosen, place, entityId }, t);
    if (Object.keys(wrong).length) { setError({ form: t('newConversation.correctTheFields'), fields: wrong }); return; }
    setBusy(true);
    try {
      if (kind === 'SECURE') {
        await ensureDevice(session); // this browser needs its keys before it can start one
        const made = await secApi.create({ members: chosen, ...(title.trim() ? { title: title.trim() } : {}) });
        setDone(`/collab/messages?c=${made.id}`);
        return;
      }
      const body = { type: kind, members: chosen };
      if (title.trim() && kind !== 'DIRECT') body.title = title.trim();
      if (kind === 'PROJECT') body.projectId = Number(place);
      if (kind === 'SITE') body.siteId = Number(String(place).trim());
      if (kind === 'DEPARTMENT') body.departmentId = Number(place);
      if (kind === 'RECORD') { body.entity = entity; body.entityId = entityId.trim(); }
      const r = await create.mutateAsync({ body, key: keyFor(JSON.stringify(body)) });
      setDone(`/collab/messages?c=${r.id}`);
    } catch (er) {
      if (!er?.status) { setError({ form: t('newConversation.notSent'), fields: {} }); return; }
      const info = errorInfo(er);
      setError({ ...info, fields: Object.fromEntries(Object.entries(info.fields ?? {}).map(([k, v]) => [fieldOf(k), v])) });
    } finally { setBusy(false); }
  };
  const lookup = { PROJECT: 'iam/projects', DEPARTMENT: 'iam/departments' }[kind];
  const fields = error?.fields ?? {};
  const labelOf = (k) => ({ title: t('newConversation.nameLabel'), place: { PROJECT: t('newConversation.project'), DEPARTMENT: t('newConversation.department'), SITE: t('newConversation.siteNumberLabel') }[kind] ?? t('newConversation.placeLabel'), entityId: t('newConversation.recordNumberLabel'), members: kind === 'DIRECT' ? t('newConversation.whoLabel') : t('newConversation.addPeopleLabel'), type: t('newConversation.whatFor') }[k] ?? k);
  const pick = (p) => { setNames((cur) => ({ ...cur, [p.username]: p.name })); setChosen(kind === 'DIRECT' ? [p.username] : [...chosen, p.username]); setWho(''); setSearch(''); };
  const found = (people.data ?? []).filter((p) => !chosen.includes(p.username) && p.username !== session?.user);
  return (
    <section data-setup-page="" aria-labelledby="nc-title" data-testid="new-conversation">
      <PageHeader id="nc-title" title={t('newConversation.newConversation')} />
      <form className="card form-grid" onSubmit={go} noValidate aria-label={t('newConversation.newConversation')} data-testid="nc-form">
        <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} />
        <Field label={t('newConversation.whatFor')} name="type" error={error}>
          <select id="f-type" value={kind} onChange={(e) => { setKind(e.target.value); setChosen([]); setPlace(''); setError(null); }} data-testid="nc-kind">{kinds.map((k) => <option key={k} value={k}>{t(`newConversation.kind${k}`)}</option>)}</select>
        </Field>
        {NAMED.includes(kind) && <Field label={kind === 'GROUP' ? t('newConversation.nameOfTheGroup') : t('newConversation.nameOptional')} name="title" error={error}><input id="f-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} data-testid="nc-title" /></Field>}
        {lookup && <div data-field="f-place"><LookupField id="f-place" label={kind === 'PROJECT' ? t('newConversation.project') : t('newConversation.department')} lookup={lookup} valueKey="id" value={place} onChange={setPlace} error={fields.place} required /></div>}
        {kind === 'SITE' && <Field label={t('newConversation.siteNumber')} name="place" error={error}><input id="f-place" inputMode="numeric" value={place} onChange={(e) => setPlace(e.target.value)} data-testid="nc-site" /></Field>}
        {kind === 'RECORD' && <>
          <Field label={t('newConversation.kindOfRecord')} name="entity" error={error}><select id="f-entity" value={entity} onChange={(e) => setEntity(e.target.value)}><option value="sample_doc">{t('newConversation.sampleDocument')}</option><option value="sample_request">{t('newConversation.sampleMaterialRequest')}</option></select></Field>
          <Field label={t('newConversation.recordNumberItsId')} name="entityId" error={error}><input id="f-entityId" value={entityId} onChange={(e) => setEntityId(e.target.value)} data-testid="nc-entity" /></Field>
        </>}
        {kind === 'SECURE' && <p className="notice small" data-testid="nc-secure-note">{t('newConversation.everythingInThisConversation')}</p>}
        {WITH_PEOPLE.includes(kind) && (
          <div className="nc-people">
            <Field label={kind === 'DIRECT' ? t('newConversation.who') : t('newConversation.addPeople')} name="members" error={error} hint={kind === 'DIRECT' ? t('newConversation.hintOne') : t('newConversation.hintMany')}><input id="f-members" type="search" value={who} onChange={(e) => setWho(e.target.value)} data-testid="nc-who" placeholder={t('newConversation.searchByName')} autoComplete="off" /></Field>
            {search && (
              <div role="region" aria-label={t('newConversation.people')} aria-busy={people.isFetching} data-testid="nc-results">
                {people.isError ? <p className="field-error" role="status">{people.error?.status ? people.error.message : t('newConversation.searchOffline')}</p>
                  : people.isPending ? <p className="muted small" role="status">{t('newConversation.searching')}</p>
                  : found.length === 0 ? <p className="muted small" role="status" data-testid="nc-none">{t('newConversation.noOneMatches', { q: search })}</p>
                  : <ul className="msg-people">{found.map((p) => <li key={p.username}><button type="button" className="btn btn-small" onClick={() => pick(p)} data-testid={`pick-${p.username}`}>{p.name} <span className="muted small">@{p.username}</span></button></li>)}</ul>}
              </div>
            )}
            {chosen.length > 0 && <ul aria-label={t('newConversation.chosen')} className="msg-people nc-chosen" data-testid="nc-chosen">{chosen.map((u) => <li key={u}>{names[u] ?? u} <span className="muted small">@{u}</span> <button type="button" className="btn btn-small" aria-label={t('newConversation.removePerson', { name: names[u] ?? u })} onClick={() => setChosen(chosen.filter((x) => x !== u))}>×</button></li>)}</ul>}
          </div>
        )}
        <ActionBar><div className="actions nc-actions">
          <button type="submit" className="btn btn-primary btn-large" disabled={busy} aria-busy={busy} data-testid="nc-start">{busy ? t('newConversation.starting') : t('newConversation.start')}</button>
          <button type="button" className="btn" onClick={() => navigateTo('/collab/messages')} data-testid="nc-cancel"><Truncate text={t('newConversation.cancel')} /></button>
        </div></ActionBar>
      </form>
    </section>
  );
}
