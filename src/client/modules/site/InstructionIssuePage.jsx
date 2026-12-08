import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { INS_TYPES, st, today } from './api.js';
import { checkInstruction } from './checks.js';
import { useAct } from '../bd/cls.js';
import { Summary, mineOf } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Issue Instruction (part 14.04, mobile form): a received instruction is registered, an internal instruction or memo is issued to subcontractors and crews; with a back-charge it goes for approval. The server
// checks every rule again; the form only mirrors the ones that need no data (a back-charge needs a subcontractor, an internal instruction needs recipients).
// P398: the form checked before anything is sent (the site, the date, who it is from, the subject, the due date not before the date, the recipients of an internal instruction, the back-charge's
// subcontractor and amount) in a summary linked to each field, what was typed kept when the server refuses; registering, issuing and sending for approval asked first, naming the recipients; a
// draft saved before a send that failed is updated on the next press, never made twice; working labels; 44 px controls through classes (they were inline styles). The approval stays the server's.
const blank = (siteId) => ({ siteId, type: 'ISI', date: today(), theirRef: '', fromParty: '', toParty: '', subject: '', description: '', dueDate: '', locationId: '', activityId: '', costImplication: false, timeImplication: false, backcharge: false, backchargeAmount: '', backchargePartnerId: '', letterId: '', subs: [], crews: [], person: '' });
const fromRecord = (d) => ({ siteId: d.siteId, type: d.type, date: d.date, theirRef: d.theirRef ?? '', fromParty: d.fromParty, toParty: d.toParty ?? '', subject: d.subject, description: d.description ?? '', dueDate: d.dueDate ?? '', locationId: d.locationId ?? '', activityId: d.activityId ?? '', costImplication: d.costImplication, timeImplication: d.timeImplication, backcharge: d.backcharge, backchargeAmount: d.backchargeAmount ?? '', backchargePartnerId: d.backchargePartnerId ?? '', letterId: d.letterId ?? '',
  subs: (d.partiesPlanned ?? []).filter((p) => p.type === 'SUBCONTRACTOR').map((p) => p.id), crews: (d.partiesPlanned ?? []).filter((p) => p.type === 'CREW').map((p) => p.id), person: (d.partiesPlanned ?? []).find((p) => p.type === 'PERSON')?.name ?? '' });
const toggle = (a, v) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);
const num = (v) => (v === '' ? null : Number(v));
// `keepParties`: an edit whose recipients were not touched leaves them out, so the server keeps those it holds (its answer does not carry the planned recipients of a draft)
const payload = (f, withKey, keepParties = false) => {
  const rec = f.type === 'EI' || f.type === 'CI'; const parties = rec ? [] : [...f.subs.map((id) => ({ type: 'SUBCONTRACTOR', id })), ...f.crews.map((id) => ({ type: 'CREW', id })), ...(f.person.trim() ? [{ type: 'PERSON', name: f.person.trim() }] : [])];
  return { ...(withKey ? { siteId: f.siteId, type: f.type } : {}), date: f.date, theirRef: f.theirRef.trim() || null, fromParty: f.fromParty.trim(), toParty: f.toParty.trim() || null, subject: f.subject.trim(), description: f.description.trim() || null, dueDate: f.dueDate || null, locationId: f.locationId ? Number(f.locationId) : null, activityId: f.activityId ? Number(f.activityId) : null,
    costImplication: f.costImplication, timeImplication: f.timeImplication, backcharge: !rec && f.type === 'ISI' && f.backcharge, backchargeAmount: f.backcharge ? num(f.backchargeAmount) : null, backchargePartnerId: f.backcharge && f.backchargePartnerId ? Number(f.backchargePartnerId) : null, letterId: f.letterId ? Number(f.letterId) : null, ...(keepParties ? {} : { parties }) };
};

export function InstructionForm({ t, editing, onSaved, onCancel }) {
  const qc = useQueryClient(); const sitesQ = useQuery({ queryKey: ['site', 'ins-sites'], queryFn: st.insSites, retry: false });
  const [f, setF] = useState(editing ? fromRecord(editing) : null); const act = useAct('site'); const { busy, error } = act;
  const [made, setMade] = useState(editing ?? null); // the record as last saved: a second press updates it
  const known = !editing || Array.isArray(editing.partiesPlanned); const [touched, setTouched] = useState(false); const keep = !known && !touched;
  const sites = (sitesQ.data ?? []).filter((s) => s.canCreate || editing); const siteId = f?.siteId ?? (sites.length === 1 ? sites[0].id : null);
  const oq = useQuery({ queryKey: ['site', 'ins-options', siteId], queryFn: () => st.insOptions(siteId), enabled: Boolean(siteId), retry: false });
  if (sitesQ.error?.status === 403) return <NoPermission what={t('cnd.ins.issueTitle')} permission="site.instruction.view" />;
  if (sitesQ.isPending) return <Skeleton label={t('cnd.ins.issueTitle')} rows={5} />;
  if (sitesQ.isError) return <ErrorState error={sitesQ.error} onRetry={sitesQ.refetch} />;
  const form = f ?? blank(siteId); const set = (k, v) => { if (['subs', 'crews', 'person'].includes(k)) setTouched(true); setF({ ...form, siteId, [k]: v }); }; const o = oq.data; const rec = form.type === 'EI' || form.type === 'CI';
  const who = rec ? [] : [...(o?.subcontractors ?? []).filter((s) => form.subs.includes(s.id)).map((s) => s.name), ...(o?.crews ?? []).filter((s) => form.crews.includes(s.id)).map((s) => s.name), ...(form.person.trim() ? [form.person.trim()] : [])];
  const sendLabel = rec ? t('cnd.ins.register') : form.backcharge ? t('act.submit') : t('cnd.ins.issue');
  const save = async (andSend) => {
    const found = checkInstruction(form, { siteId, keepParties: keep }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (andSend && !act.ask(rec ? t('ins.registerAsk', { s: form.subject.trim() }) : form.backcharge ? t('ins.submitAsk', { s: form.subject.trim() }) : t('ins.issueAsk', { s: form.subject.trim(), w: who.join(', ') }))) return;
    let d = null;
    const ok = await act.run(andSend ? 'send' : 'save', async () => {
      d = made ? await st.updateInstruction(made.id, { ...payload(form, false, keep), rowVersion: made.rowVersion }) : await st.createInstruction(payload({ ...form, siteId }, true));
      setMade(d);
      if (andSend) d = await st.insAct(d.id, 'submit');
      qc.invalidateQueries({ queryKey: ['list'] });
    }, null);
    if (ok && d) onSaved(d);
  };
  const fieldOf = { siteId: ['ins-site', t('f.site')], type: ['ins-type', t('cnd.ins.type')], date: ['ins-date', t('f.date')], theirRef: ['ins-ref', t('cnd.ins.theirRef')], fromParty: ['ins-from', t('cnd.ins.from')], toParty: ['ins-to', t('cnd.ins.to')], subject: ['ins-subject', t('cnd.ins.subject')], description: ['ins-desc', t('cnd.hin.description')], locationId: ['ins-location', t('cnd.ins.location')], activityId: ['ins-activity', t('cnd.ins.activity')], dueDate: ['ins-due', t('cnd.ins.due')], letterId: ['ins-letter', t('cnd.hin.letter')], parties: ['ins-recipients', t('cnd.ins.recipients')], backcharge: ['ins-bc', t('cnd.ins.backcharge')], backchargePartnerId: ['ins-bc-partner', t('cnd.ins.chargeTo')], backchargeAmount: ['ins-bc-amount', t('cnd.ins.amount')] };
  return (
    <form className="mdm-panel st-params" onSubmit={(e) => { e.preventDefault(); save(false); }} aria-label={editing ? t('cnd.ins.edit') : t('cnd.ins.issueTitle')} data-testid="ins-form" noValidate>
      <h2>{editing ? t('cnd.ins.edit') : t('cnd.ins.issueTitle')}</h2>
      <Summary t={t} error={error} fieldOf={fieldOf} fallback="ins-subject" testid="ins-error" />
      {made && !editing && <p className="muted" role="status" data-testid="ins-made">{t('ins.draftKept', { no: made.docNo })}</p>}
      <fieldset><legend>{t('cnd.ins.secWhat')}</legend>
        <div className="form-grid">
          <Field label={t('f.site')} name="siteId" error={error}><select id="ins-site" value={siteId ?? ''} disabled={Boolean(editing || made)} onChange={(e) => setF({ ...form, siteId: e.target.value ? Number(e.target.value) : null, locationId: '', activityId: '', letterId: '', subs: [], crews: [], backchargePartnerId: '' })} data-testid="ins-site"><option value="">{t('f.chooseSite')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.projectCode} · {s.code} {s.name}</option>)}</select></Field>
          <Field label={t('cnd.ins.type')} name="type" error={error}><select id="ins-type" value={form.type} disabled={Boolean(editing || made)} onChange={(e) => set('type', e.target.value)} data-testid="ins-type">{INS_TYPES.map((x) => <option key={x} value={x}>{t(`cnd.ins.t.${x}`)}</option>)}</select></Field>
          <Field label={t('f.date')} name="date" error={error}><input id="ins-date" type="date" value={form.date} max={today()} onChange={(e) => e.target.value && set('date', e.target.value)} data-testid="ins-date" /></Field>
          {rec && <Field label={t('cnd.ins.theirRef')} name="theirRef" error={error}><input id="ins-ref" value={form.theirRef} maxLength={80} onChange={(e) => set('theirRef', e.target.value)} data-testid="ins-ref" /></Field>}
          <Field label={t('cnd.ins.from')} name="fromParty" error={error}><input id="ins-from" value={form.fromParty} maxLength={160} onChange={(e) => set('fromParty', e.target.value)} data-testid="ins-from" /></Field>
          <Field label={t('cnd.ins.to')} name="toParty" error={error}><input id="ins-to" value={form.toParty} maxLength={160} onChange={(e) => set('toParty', e.target.value)} data-testid="ins-to" /></Field>
        </div>
        <Field label={t('cnd.ins.subject')} name="subject" error={error}><input id="ins-subject" value={form.subject} maxLength={200} onChange={(e) => set('subject', e.target.value)} data-testid="ins-subject" /></Field>
        <Field label={t('cnd.hin.description')} name="description" error={error}><textarea id="ins-desc" rows={4} value={form.description} maxLength={4000} onChange={(e) => set('description', e.target.value)} data-testid="ins-desc" /></Field>
        <div className="form-grid">
          <Field label={t('cnd.ins.location')} name="locationId" error={error}><select id="ins-location" value={form.locationId} onChange={(e) => set('locationId', e.target.value)}><option value="">—</option>{(o?.locations ?? []).map((l) => <option key={l.id} value={l.id}>{l.code} {l.name}</option>)}</select></Field>
          <Field label={t('cnd.ins.activity')} name="activityId" error={error}><select id="ins-activity" value={form.activityId} onChange={(e) => set('activityId', e.target.value)}><option value="">—</option>{(o?.activities ?? []).map((l) => <option key={l.id} value={l.id}>{l.code} {l.name}</option>)}</select></Field>
          <Field label={t('cnd.ins.due')} name="dueDate" error={error}><input id="ins-due" type="date" value={form.dueDate} min={form.date} onChange={(e) => set('dueDate', e.target.value)} data-testid="ins-due" /></Field>
          <Field label={t('cnd.hin.letter')} name="letterId" error={error}><select id="ins-letter" value={form.letterId} onChange={(e) => set('letterId', e.target.value)} data-testid="ins-letter"><option value="">{t('cnd.hin.noLetter')}</option>{(o?.letters ?? []).map((l) => <option key={l.id} value={l.id}>{l.letterNo} · {l.subject}</option>)}</select></Field>
        </div>
        <div className="st-pick">
          <label><input type="checkbox" checked={form.costImplication} onChange={(e) => set('costImplication', e.target.checked)} data-testid="ins-cost" /> <span>{t('cnd.ins.cost')}</span></label>
          <label><input type="checkbox" checked={form.timeImplication} onChange={(e) => set('timeImplication', e.target.checked)} data-testid="ins-time" /> <span>{t('cnd.ins.time')}</span></label>
        </div>
        {rec && (form.costImplication || form.timeImplication) && <p className="muted" data-testid="ins-notice-help">{t('cnd.ins.noticeHelp', { n: o?.noticeDays ?? 7 })}</p>}
      </fieldset>
      {!rec && (
        <fieldset className="st-pick" id="ins-recipients" tabIndex={-1}><legend>{t('cnd.ins.recipients')}</legend>
          {error?.fields?.parties && <p className="field-error" data-testid="ins-recipients-error">{error.fields.parties}</p>}
          {keep && <p className="muted" data-testid="ins-recipients-kept">{t('ins.recipientsKept')}</p>}
          {o && o.subcontractors.length > 0 && <div className="st-checks" role="group" aria-label={t('ins.subcontractors')}>{o.subcontractors.map((s) => <label key={s.id}><input type="checkbox" checked={form.subs.includes(s.id)} onChange={() => set('subs', toggle(form.subs, s.id))} data-testid={`ins-sub-${s.id}`} /> {s.name}</label>)}</div>}
          {o && o.crews.length > 0 && <div role="group" aria-label={t('ins.crews')}>{o.crews.map((s) => <label key={s.id}><input type="checkbox" checked={form.crews.includes(s.id)} onChange={() => set('crews', toggle(form.crews, s.id))} data-testid={`ins-crew-${s.id}`} /> {s.code} {s.name}</label>)}</div>}
          <Field label={t('cnd.ins.person')} name="person" error={error}><input id="ins-person" value={form.person} maxLength={160} onChange={(e) => set('person', e.target.value)} data-testid="ins-person" /></Field>
        </fieldset>
      )}
      {form.type === 'ISI' && (
        <fieldset className="st-pick"><legend>{t('cnd.ins.backcharge')}</legend>
          <label><input id="ins-bc" type="checkbox" checked={form.backcharge} onChange={(e) => set('backcharge', e.target.checked)} data-testid="ins-bc" /> <span>{t('cnd.ins.backchargeTick')}</span></label>
          {form.backcharge && <div className="form-grid">
            <Field label={t('cnd.ins.chargeTo')} name="backchargePartnerId" error={error}><select id="ins-bc-partner" value={form.backchargePartnerId} onChange={(e) => set('backchargePartnerId', e.target.value)} data-testid="ins-bc-partner"><option value="">—</option>{(o?.subcontractors ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
            {(o?.canCost ?? true) && <Field label={t('ins.amountRs')} name="backchargeAmount" error={error}><input id="ins-bc-amount" type="number" min="0" step="0.01" inputMode="decimal" value={form.backchargeAmount} onChange={(e) => set('backchargeAmount', e.target.value)} data-testid="ins-bc-amount" /></Field>}
          </div>}
          {form.backcharge && <p className="muted">{t('cnd.ins.backchargeHelp')}</p>}
        </fieldset>
      )}
      <div className="actions-row st-big">
        <button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="ins-save">{busy === 'save' ? t('cls.working') : t('cnd.ins.saveDraft')}</button>
        <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="ins-send">{busy === 'send' ? t('cls.working') : sendLabel}</button>
        <button type="button" className="btn" onClick={onCancel} data-testid="ins-form-close">{t('cnd.close')}</button>
      </div>
    </form>
  );
}

export default function InstructionIssuePage() {
  const t = useT('site'); usePageTitle(t('cnd.ins.issueTitle'));
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ins-issue-h" data-testid="site-instruction-issue"><PageHeader id="ins-issue-h" srOnly title={t('cnd.ins.issueTitle')} />
      <InstructionForm t={t} editing={null} onSaved={(d) => navigateTo(`/site/instructions?id=${d.id}`)} onCancel={() => navigateTo('/site/instructions')} />
    </section>
  );
}
