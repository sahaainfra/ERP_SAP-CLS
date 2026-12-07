import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { errorInfo, Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { BANT, REGIONS, SECTORS, SOURCES, bd, inr } from './api.js';
import { InteractionsPanel, Tabs, TimelinePanel } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { checkLead } from './checks.js';
import { AsOf, FormSummary, ReasonPanel, useAddressTab } from './cls.js';

// Lead (business development, part 08.01, FR-01): where it came from, who the client is (from the partner master, or a prospect not registered yet), the contact, the sector, place and estimated value, and the BANT-like qualification: budget, authority, need
// and timeline each rated Yes, Partly or No. A colleague reviews the qualification (never the maker); a qualified lead is locked, amended with a reason when it changes, and converted to an opportunity. The page keeps its interactions, files and history.
// P265/P266: the tab is in the address (`tab=`, kept on reload, Back and a shared link); what is wrong (a title of at least 3 characters, a phone of digits, a valid e-mail, an amount from 0, an
// amendment's reason of at least 5) is said in a summary before anything is sent, each line moving to its field, with the server's refusals, and what was typed stays; sending for review,
// converting and deleting ask first; withdrawing and cancelling ask their reason on the page; one action at a time, the button saying it is working; "Read on …" and the history in India time;
// the links only to pages the person may open; 44 px targets.
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED', CONVERTED: 'COMPLETED' };
const blank = () => ({ title: '', source: 'CLIENT_ENQUIRY', sourceRef: '', clientPartnerId: '', clientName: '', contactName: '', phone: '', email: '', sector: 'BUILDING', location: '', region: '', estValue: '', owner: '', qualification: Object.fromEntries(BANT.map((k) => [k, { rating: '', note: '' }])) });
const fromLead = (l) => ({ title: l.title, source: l.source, sourceRef: l.sourceRef ?? '', clientPartnerId: l.clientPartnerId ?? '', clientName: l.clientPartnerId ? '' : l.clientName ?? '', contactName: l.contactName ?? '', phone: l.phone ?? '', email: l.email ?? '', sector: l.sector, location: l.location ?? '', region: l.region ?? '', estValue: String(l.estValue ?? ''), owner: l.owner, qualification: Object.fromEntries(BANT.map((k) => [k, { rating: l.qualification?.[k]?.rating ?? '', note: l.qualification?.[k]?.note ?? '' }])) });
const IDS = { title: 'ld-f-title', source: 'ld-f-source', sourceRef: 'ld-f-source-ref', clientPartnerId: 'ld-client', clientName: 'ld-f-client-name', contactName: 'ld-f-contact', phone: 'ld-f-phone', email: 'ld-f-email', sector: 'ld-f-sector', location: 'ld-f-location', region: 'ld-f-region', estValue: 'ld-f-value', owner: 'ld-owner', reason: 'ld-f-amend-reason' };
const TABS = ['details', 'interactions', 'documents', 'approvals', 'related'];
const body = (v) => ({ title: v.title.trim(), source: v.source, sourceRef: v.sourceRef.trim() || null, clientPartnerId: v.clientPartnerId ? Number(v.clientPartnerId) : null, clientName: v.clientPartnerId ? null : v.clientName.trim() || null, contactName: v.contactName.trim() || null, phone: v.phone.trim() || null, email: v.email.trim() || null, sector: v.sector, location: v.location.trim() || null, region: v.region || null, estValue: Number(v.estValue || 0), ...(v.owner ? { owner: v.owner } : {}), qualification: Object.fromEntries(BANT.map((k) => [k, { rating: v.qualification[k].rating || null, note: v.qualification[k].note.trim() || null }])) });

export default function LeadPage({ create = false }) {
  const t = useT('bd');
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const id = Number(new URLSearchParams(window.location.search).get('id')) || null;
  const q = useQuery({ queryKey: ['bd', 'lead', id], queryFn: () => bd.lead(id), enabled: Boolean(id) && !create, retry: false });
  const l = q.data;
  usePageTitle(create ? t('lead.new') : l ? l.docNo : t('lead.title'));
  const [v, setV] = useState(blank); const [mode, setMode] = useState(create ? 'form' : 'view'); const [reason, setReason] = useState('');
  const [tab0, setTab] = useAddressTab('details'); const tab = TABS.includes(tab0) ? tab0 : 'details';
  const [error, setError] = useState(null); const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  const [asking, setAsking] = useState(null); const [askError, setAskError] = useState(null);
  useEffect(() => { if (l && mode === 'view') setV(fromLead(l)); }, [l, mode]);
  if (!create && !id) return <ErrorState error={new Error(t('lead.noId'))} />;
  if (!create && q.error?.status === 403) return <NoPermission what={t('lead.title')} permission="bd.lead.view" />;
  if (!create && q.isPending) return <Skeleton label={t('lead.title')} rows={5} />;
  if (!create && q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const set = (k, x) => setV({ ...v, [k]: x });
  const rate = (k, patch) => setV({ ...v, qualification: { ...v.qualification, [k]: { ...v.qualification[k], ...patch } } });
  /** One action at a time; its result said above the actions. Resolves what the server returned, or null. */
  const run = async (key, fn, done, onError = setError) => {
    if (busyRef.current) return null;
    busyRef.current = true; setBusy(key); setNote(null); if (onError === setError) setError(null);
    try { const r = await fn(); if (done) setNote(done); qc.invalidateQueries({ queryKey: ['bd'] }); return r ?? true; } catch (e) { onError(errorInfo(e)); return null; } finally { busyRef.current = false; setBusy(null); }
  };
  const ask = (question) => !busyRef.current && window.confirm(question);
  const save = async (submit) => {
    if (busyRef.current) return;
    const local = checkLead(v, { amend: mode === 'amend', reason, submit });
    if (Object.keys(local).length) { setNote(null); setError({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`check.${m}`)])) }); return; }
    if (submit && !ask(t('lead.sendAsk', { title: v.title.trim() }))) return;
    if (create) { const r = await run(submit ? 'send' : 'save', () => bd.createLead({ ...body(v), submit })); if (r) navigateTo(`/bd/lead?id=${r.id}`, { force: true }); return; }
    if (mode === 'amend') { const r = await run('save', () => bd.leadAct(id, 'amend', { ...body(v), reason, version: l.rowVersion }), t('lead.amended')); if (r) { setMode('view'); setReason(''); } return; }
    const r = await run(submit ? 'send' : 'save', () => bd.updateLead(id, { ...body(v), version: l.rowVersion }), t('act.saved')); if (r) { setMode('view'); if (submit) await run('send', () => bd.leadAct(id, 'submit', {}), t('lead.sent')); }
  };
  const ASKS = {
    withdraw: { go: t('act.withdraw'), send: (x) => bd.leadAct(id, 'withdraw', { reason: x }), done: t('act.withdrawn') },
    cancel: { go: t('act.cancel'), send: (x) => bd.leadAct(id, 'cancel', { reason: x }), done: t('act.cancelled') },
  };
  const a = asking && ASKS[asking];
  const busyLabel = (k, label) => (busy === k ? t('cls.working') : label);
  const labels = { title: t('lead.titleField'), source: t('lead.source'), sourceRef: t('lead.sourceRef'), clientPartnerId: t('lead.client'), clientName: t('lead.clientName'), contactName: t('lead.contact'), phone: t('lead.phone'), email: t('lead.email'), sector: t('lead.sector'), location: t('lead.location'), region: t('lead.region'), estValue: t('lead.estValue'), owner: t('lead.owner'), reason: t('act.amendReason') };
  const fieldId = (k) => IDS[k] ?? (k.startsWith('qualification.') ? `ld-${k.split('.')[1]}` : k === 'qualification' ? 'ld-budget' : IDS.title);
  const fieldLabel = (k) => labels[k] ?? (k.startsWith('qualification.') ? t(`bant.${k.split('.')[1]}`) : k === 'qualification' ? t('lead.qualification') : k);
  const editing = mode !== 'view';
  const ro = !editing;
  const form = (
    <form className="mdm-panel mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); save(false); }} data-testid="lead-form" aria-label={t('lead.title')}>
      {editing && <div className="hr-full"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [fieldId(k), fieldLabel(k), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="ld-error" /></div>}
      <Field label={t('lead.titleField')} name="title" error={error}><input id={IDS.title} value={v.title} maxLength={160} readOnly={ro} onChange={(e) => set('title', e.target.value)} required data-testid="ld-title" /></Field>
      <Field label={t('lead.source')} name="source" error={error}><select id={IDS.source} value={v.source} disabled={ro} onChange={(e) => set('source', e.target.value)} data-testid="ld-source">{SOURCES.map((k) => <option key={k} value={k}>{t(`source.${k}`)}</option>)}</select></Field>
      <Field label={t('lead.sourceRef')} name="sourceRef" error={error}><input id={IDS.sourceRef} value={v.sourceRef} readOnly={ro} onChange={(e) => set('sourceRef', e.target.value)} data-testid="ld-source-ref" /></Field>
      <LookupField id="ld-client" label={t('lead.client')} lookup="bd/clients" value={v.clientPartnerId} onChange={(x) => set('clientPartnerId', x)} disabled={ro} error={error?.fields?.clientPartnerId} hint={t('lead.clientHint')} />
      {!v.clientPartnerId && <Field label={t('lead.clientName')} name="clientName" error={error}><input id={IDS.clientName} value={v.clientName} readOnly={ro} onChange={(e) => set('clientName', e.target.value)} data-testid="ld-client-name" /></Field>}
      <Field label={t('lead.contact')} name="contactName" error={error}><input id={IDS.contactName} value={v.contactName} readOnly={ro} onChange={(e) => set('contactName', e.target.value)} data-testid="ld-contact" /></Field>
      <Field label={t('lead.phone')} name="phone" error={error}><input id={IDS.phone} value={v.phone} inputMode="tel" readOnly={ro} onChange={(e) => set('phone', e.target.value)} data-testid="ld-phone" /></Field>
      <Field label={t('lead.email')} name="email" error={error}><input id={IDS.email} value={v.email} type="email" readOnly={ro} onChange={(e) => set('email', e.target.value)} data-testid="ld-email" /></Field>
      <Field label={t('lead.sector')} name="sector" error={error}><select id={IDS.sector} value={v.sector} disabled={ro} onChange={(e) => set('sector', e.target.value)} data-testid="ld-sector">{SECTORS.map((k) => <option key={k} value={k}>{t(`sector.${k}`)}</option>)}</select></Field>
      <Field label={t('lead.location')} name="location" error={error}><input id={IDS.location} value={v.location} readOnly={ro} onChange={(e) => set('location', e.target.value)} data-testid="ld-location" /></Field>
      <Field label={t('lead.region')} name="region" error={error}><select id={IDS.region} value={v.region} disabled={ro} onChange={(e) => set('region', e.target.value)} data-testid="ld-region"><option value="">–</option>{REGIONS.map((k) => <option key={k} value={k}>{t(`region.${k}`)}</option>)}</select></Field>
      <Field label={t('lead.estValue')} name="estValue" error={error}><input id={IDS.estValue} type="number" min="0" step="0.01" inputMode="decimal" value={v.estValue} readOnly={ro} onChange={(e) => set('estValue', e.target.value)} data-testid="ld-value" /></Field>
      <LookupField id="ld-owner" label={t('lead.owner')} lookup="bd/owners" valueKey="code" value={v.owner} onChange={(x) => set('owner', x)} disabled={ro} />
      <fieldset className="mdm-fields hr-wide" data-testid="ld-bant"><legend>{t('lead.qualification')}{l ? ` — ${t('lead.score', { n: l.qualScore })}` : ''}</legend>
        {BANT.map((k) => (
          <div key={k} className="mdm-fields">
            <Field label={t(`bant.${k}`)} name={`qualification.${k}`} error={error}><select id={`ld-${k}`} value={v.qualification[k].rating} disabled={ro} onChange={(e) => rate(k, { rating: e.target.value })} data-testid={`ld-${k}`}><option value="">–</option>{['YES', 'PARTIAL', 'NO'].map((r) => <option key={r} value={r}>{t(`rating.${r}`)}</option>)}</select></Field>
            <Field label={t('lead.ratingNote', { what: t(`bant.${k}`) })} name={`${k}Note`} error={error}><input value={v.qualification[k].note} readOnly={ro} maxLength={300} onChange={(e) => rate(k, { note: e.target.value })} data-testid={`ld-${k}-note`} /></Field>
          </div>))}
      </fieldset>
      {mode === 'amend' && <Field label={t('act.amendReason')} name="reason" error={error}><textarea id={IDS.reason} rows="2" value={reason} onChange={(e) => setReason(e.target.value)} required data-testid="ld-amend-reason" /></Field>}
      {editing && <div className="actions"><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setError(null); if (create) navigateTo(perms.includes('bd.lead.view') ? '/bd/leads' : '/'); else { setMode('view'); setV(fromLead(l)); setReason(''); } }} data-testid="ld-close">{t('act.close')}</button><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="ld-save">{busyLabel('save', mode === 'amend' ? t('act.saveAmend') : t('act.saveDraft'))}</button>{mode !== 'amend' && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="ld-save-send">{busyLabel('send', t('lead.saveSend'))}</button>}</div>}
    </form>
  );
  const errBox = !editing && <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [fieldId(k), fieldLabel(k), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="ld-error" />;
  const back = perms.includes('bd.lead.view') && <p className="small hr-links" data-testid="ld-links"><Link to="/bd/leads">{t('lead.list')}</Link></p>;
  if (create) return (<section aria-labelledby="ld-title-h" data-testid="lead-new" className="hr-cls bd-pages"><PageHeader id="ld-title-h" title={t('lead.new')} />{form}{back}</section>);
  return (
    <section aria-labelledby="ld-title-h" data-testid="lead" data-status={l.status} className="hr-cls bd-pages">
      <header>
        <PageHeader id="ld-title-h" title={<>{l.title} <StatusBadge status={TONE[l.status]} label={l.statusLabel} /></>} />
        <dl className="op-figures" data-testid="ld-figures"><div><dt>{t('lead.docNo')}</dt><dd>{l.docNo}</dd></div><div><dt>{t('lead.estValue')}</dt><dd data-testid="ld-fig-value">{inr(l.estValue)}</dd></div><div><dt>{t('lead.scoreLabel')}</dt><dd data-testid="ld-fig-score">{l.qualScore}/100</dd></div><div><dt>{t('lead.owner')}</dt><dd>{l.owner}</dd></div>{l.amendmentNo > 0 && <div><dt>{t('lead.amendment')}</dt><dd>{l.amendmentNo}</dd></div>}</dl>
        <AsOf query={q} t={t} testid="ld-asof" />
        {errBox}{note && <p className="mdm-banner" role="status" data-testid="ld-note">{note}</p>}
        <div className="actions-row no-print" data-testid="ld-actions">
          {l.can.edit && !editing && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setError(null); setMode('form'); }} data-testid="ld-edit">{t('act.edit')}</button>}
          {l.can.submit && !editing && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (ask(t('lead.sendAsk', { title: l.title }))) run('submit', () => bd.leadAct(id, 'submit', {}), t('lead.sent')); }} data-testid="ld-submit">{busyLabel('submit', t('lead.send'))}</button>}
          {l.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAskError(null); setAsking('withdraw'); }} data-testid="ld-withdraw">{t('act.withdraw')}</button>}
          {l.can.amend && !editing && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setError(null); setMode('amend'); setTab('details'); }} data-testid="ld-amend">{t('act.amend')}</button>}
          {l.can.convert && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'convert'} onClick={async () => { if (!ask(t('lead.convertAsk', { no: l.docNo }))) return; const r = await run('convert', () => bd.leadAct(id, 'convert', {})); if (r) navigateTo(`/bd/opportunity?id=${r.opportunity.id}`, { force: true }); }} data-testid="ld-convert">{busyLabel('convert', t('lead.convert'))}</button>}
          {l.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAskError(null); setAsking('cancel'); }} data-testid="ld-cancel">{t('act.cancel')}</button>}
          {l.can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (!ask(t('act.confirmDelete'))) return; const r = await run('delete', () => bd.deleteLead(id)); if (r) navigateTo(perms.includes('bd.lead.view') ? '/bd/leads' : '/', { force: true }); }} data-testid="ld-delete">{busyLabel('delete', t('act.delete'))}</button>}
          {l.can.print && <a className="btn" href={`/api/v1/bd/leads/${id}/print`} target="_blank" rel="noreferrer">{t('act.print')}</a>}
        </div>
        {a && <ReasonPanel title={`${a.go}: ${l.docNo}`} label={t('act.reason')} short={t('act.why')} go={a.go} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={askError?.form}
          onSend={async (x) => Boolean(await run(asking, () => a.send(x), a.done, setAskError))} onClose={() => { setAsking(null); setAskError(null); }} testid="ld-reason" />}
      </header>
      <Tabs tabs={TABS} active={tab} onChange={setTab} label={t('lead.title')} />
      {tab === 'details' && form}
      {tab === 'interactions' && <InteractionsPanel entity="LEAD" entityId={id} canLog={l.can.interact} />}
      {tab === 'documents' && <div data-testid="documents"><AttachmentList entity="bd_lead" entityId={id} canEdit={l.can.interact} />{l.can.interact && <FileUploader entity="bd_lead" entityId={id} />}</div>}
      {tab === 'approvals' && (<><TimelinePanel kind={`lead-${id}`} load={() => bd.leadHistory(id)} />{l.amendments.length > 0 && <div data-testid="amendments"><h2>{t('lead.amendments')}</h2>{l.amendments.map((a) => <p key={a.no}>#{a.no} · {a.by} · {a.reason} — {t('lead.before', { value: inr(a.before.estValue) })}</p>)}</div>}</>)}
      {tab === 'related' && (l.related.length === 0 ? <p className="muted">{t('related.none')}</p> : <ul className="mdm-list" data-testid="related">{l.related.map((r) => <li key={r.type + r.id}>{r.type}: <Link to={r.route}>{r.ref}</Link></li>)}</ul>)}
      {back}
    </section>
  );
}
