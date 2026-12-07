import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { errorInfo, Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { OPEN_STAGES, REGIONS, SECTORS, bd, inr } from './api.js';
import { InteractionsPanel, Tabs, TimelinePanel } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { checkAward, checkOpportunity, checkTrack } from './checks.js';
import { AsOf, FormSummary, ReasonPanel, useAddressTab } from './cls.js';

// Opportunity (business development, part 08.01, FR-04, FR-06, BR-01, BR-02): the client from the partner master, the project, sector, place, estimated value, probability, expected tender and award dates, stage, competitors and owner. Two things are kept apart:
// the go-ahead for tendering (an approval: a business development review, and the director above ₹10 crore) and the stage in the pipeline (moved by the owner; a stage that pursues a tender needs the go-ahead). The probability follows the stage unless the person gives a reason.
// A win comes only from a tender award or from a direct award the director approves. An approved opportunity is converted to a tender (08.02).
// P269/P270: the tab is in the address (`tab=`, kept on reload, Back and a shared link); what is wrong (the client, a name of at least 3 characters, an amount from 0, a probability from 0 to
// 100, the award not before the tender, an amendment's or a direct award's reason of at least 5) is said in a summary before anything is sent, each line moving to its field, with the server's
// refusals (the go-ahead a stage needs, why a probability differs), and what was typed stays; asking for the go-ahead, converting to a tender, marking lost, sending a direct award and deleting ask
// first; withdrawing and cancelling ask their reason on the page; one action at a time, the button saying it is working; "Read on …" and the history in India time; the links only to pages the
// person may open; 44 px targets. The version read is sent with each change, so a change made meanwhile by someone else is refused, not overwritten.
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED' };
const STAGE_TONE = { WON: 'COMPLETED', LOST: 'REJECTED' };
const blank = () => ({ clientPartnerId: '', name: '', sector: 'ROADS', location: '', region: '', estValue: '', stage: 'IDENTIFIED', expectedTenderDate: '', expectedAwardDate: '', owner: '', probability: '', probabilityReason: '' });
const fromOpp = (o) => ({ clientPartnerId: o.clientPartnerId, name: o.name, sector: o.sector, location: o.location ?? '', region: o.region ?? '', estValue: String(o.estValue ?? ''), stage: o.stage, expectedTenderDate: o.expectedTenderDate ?? '', expectedAwardDate: o.expectedAwardDate ?? '', owner: o.owner, probability: String(o.probability), probabilityReason: o.probabilityReason ?? '' });
const IDS = { clientPartnerId: 'op-client', name: 'op-f-name', sector: 'op-f-sector', location: 'op-f-location', region: 'op-f-region', estValue: 'op-f-value', stage: 'op-f-stage', probability: 'op-f-probability', probabilityReason: 'op-f-probability-reason', expectedTenderDate: 'op-f-tender-date', expectedAwardDate: 'op-f-award-date', owner: 'op-owner', reason: 'op-f-amend-reason' };
const TRACK_IDS = { stage: 'op-t-stage', probability: 'op-t-prob', probabilityReason: 'op-t-prob-reason', expectedTenderDate: 'op-t-tender', expectedAwardDate: 'op-t-award', reason: 'op-t-reason' };
const AWARD_IDS = { reason: 'op-a-reason', awardValue: 'op-a-value', reasonCode: 'op-l-code', lostTo: 'op-l-to' };
const TABS = ['details', 'pipeline', 'interactions', 'documents', 'competitors', 'approvals', 'related'];
const body = (v, { withStage = false } = {}) => ({ clientPartnerId: Number(v.clientPartnerId), name: v.name.trim(), sector: v.sector, location: v.location.trim() || null, region: v.region || null, estValue: Number(v.estValue || 0), expectedTenderDate: v.expectedTenderDate || null, expectedAwardDate: v.expectedAwardDate || null, ...(v.owner ? { owner: v.owner } : {}), ...(withStage ? { stage: v.stage } : {}), ...(v.probability !== '' ? { probability: Number(v.probability), ...(v.probabilityReason.trim() ? { probabilityReason: v.probabilityReason.trim() } : {}) } : {}) });

const editing0 = (mode) => mode !== 'view';
export default function OpportunityPage({ create = false }) {
  const t = useT('bd');
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const id = Number(new URLSearchParams(window.location.search).get('id')) || null;
  const q = useQuery({ queryKey: ['bd', 'opp', id], queryFn: () => bd.opp(id), enabled: Boolean(id) && !create, retry: false });
  const o = q.data;
  usePageTitle(create ? t('opp.new') : o ? o.docNo : t('opp.title'));
  const [v, setV] = useState(blank); const [mode, setMode] = useState(create ? 'form' : 'view'); const [reason, setReason] = useState('');
  const [tab0, setTab] = useAddressTab('details'); const tab = TABS.includes(tab0) ? tab0 : 'details';
  const [error, setError] = useState(null); const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  const [asking, setAsking] = useState(null); const [askError, setAskError] = useState(null);
  const [tr, setTr] = useState({ stage: '', probability: '', probabilityReason: '', expectedTenderDate: '', expectedAwardDate: '', reason: '' });
  const [comp, setComp] = useState([]); const [lose, setLose] = useState(null); const [award, setAward] = useState(null);
  useEffect(() => { if (o) { if (mode === 'view') setV(fromOpp(o)); setTr({ stage: o.stage, probability: String(o.probability), probabilityReason: o.probabilityReason ?? '', expectedTenderDate: o.expectedTenderDate ?? '', expectedAwardDate: o.expectedAwardDate ?? '', reason: '' }); setComp(o.competitors.map((c) => ({ ...c, note: c.note ?? '' }))); } }, [o, mode]);
  if (!create && !id) return <ErrorState error={new Error(t('opp.noId'))} />;
  if (!create && q.error?.status === 403) return <NoPermission what={t('opp.title')} permission="bd.opportunity.view" />;
  if (!create && q.isPending) return <Skeleton label={t('opp.title')} rows={5} />;
  if (!create && q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const set = (k, x) => setV({ ...v, [k]: x });
  /** One action at a time; its result said above the actions. Resolves what the server returned, or null. */
  const run = async (key, fn, done, onError = setError) => {
    if (busyRef.current) return null;
    busyRef.current = true; setBusy(key); setNote(null); if (onError === setError) setError(null);
    try { const r = await fn(); if (done) setNote(done); qc.invalidateQueries({ queryKey: ['bd'] }); return r ?? true; } catch (e) { onError(errorInfo(e)); return null; } finally { busyRef.current = false; setBusy(null); }
  };
  const ask = (question) => !busyRef.current && window.confirm(question);
  const refuse = (where, local) => { setNote(null); setError({ where, form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`check.${m}`)])) }); };
  const save = async (submit) => {
    if (busyRef.current) return;
    const local = checkOpportunity(v, { amend: mode === 'amend', reason });
    if (Object.keys(local).length) { refuse('form', local); return; }
    if (submit && !ask(t('opp.sendAsk', { name: v.name.trim() }))) return;
    if (create) { const r = await run(submit ? 'send' : 'save', () => bd.createOpp({ ...body(v, { withStage: true }), submit })); if (r) navigateTo(`/bd/opportunity?id=${r.id}`, { force: true }); return; }
    if (mode === 'amend') { const r = await run('save', () => bd.oppAct(id, 'amend', { ...body(v), reason, version: o.rowVersion }), t('opp.amended')); if (r) { setMode('view'); setReason(''); } return; }
    const r = await run(submit ? 'send' : 'save', () => bd.updateOpp(id, { ...body(v), version: o.rowVersion }), t('act.saved')); if (r) { setMode('view'); if (submit) await run('send', () => bd.oppAct(id, 'submit', {}), t('opp.sent')); }
  };
  const ASKS = {
    withdraw: { go: t('act.withdraw'), send: (x) => bd.oppAct(id, 'withdraw', { reason: x }), done: t('act.withdrawn') },
    cancel: { go: t('act.cancel'), send: (x) => bd.oppAct(id, 'cancel', { reason: x }), done: t('act.cancelled') },
  };
  const a = asking && ASKS[asking];
  const busyLabel = (k, label) => (busy === k ? t('cls.working') : label);
  const labels = { clientPartnerId: t('opp.client'), name: t('opp.name'), sector: t('lead.sector'), location: t('lead.location'), region: t('lead.region'), estValue: t('lead.estValue'), stage: t('opp.stage'), probability: t('opp.probability'), probabilityReason: t('opp.probabilityReason'), expectedTenderDate: t('opp.expectedTender'), expectedAwardDate: t('opp.expectedAward'), owner: t('lead.owner'), reason: t('act.amendReason'), awardValue: t('opp.awardValue'), reasonCode: t('opp.lostReasonCode'), lostTo: t('opp.lostToLabel') };
  /** The summary of what is wrong for one part of the page (the form, the pipeline tab, the lost or award panel, the competitors, the actions). */
  const where = error?.where ?? (editing0(mode) ? 'form' : 'actions');
  const summary = (part, ids, testid) => (where === part ? <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [ids[k] ?? Object.values(ids)[0], labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid={testid} /> : null);
  const editing = mode !== 'view'; const ro = !editing;
  const stageOptions = create ? ['IDENTIFIED', 'QUALIFIED'] : OPEN_STAGES;
  const form = (
    <form className="mdm-panel mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); save(false); }} data-testid="opp-form" aria-label={t('opp.title')}>
      {editing && <div className="hr-full">{summary('form', IDS, 'op-form-error')}</div>}
      <LookupField id="op-client" label={t('opp.client')} lookup="bd/clients" value={v.clientPartnerId} onChange={(x) => set('clientPartnerId', x)} disabled={ro} error={error?.fields?.clientPartnerId} hint={t('opp.clientHint')} required />
      <Field label={t('opp.name')} name="name" error={error}><input id={IDS.name} value={v.name} maxLength={160} readOnly={ro} onChange={(e) => set('name', e.target.value)} required data-testid="op-name" /></Field>
      <Field label={t('lead.sector')} name="sector" error={error}><select id={IDS.sector} value={v.sector} disabled={ro} onChange={(e) => set('sector', e.target.value)} data-testid="op-sector">{SECTORS.map((k) => <option key={k} value={k}>{t(`sector.${k}`)}</option>)}</select></Field>
      <Field label={t('lead.location')} name="location" error={error}><input id={IDS.location} value={v.location} readOnly={ro} onChange={(e) => set('location', e.target.value)} data-testid="op-location" /></Field>
      <Field label={t('lead.region')} name="region" error={error}><select id={IDS.region} value={v.region} disabled={ro} onChange={(e) => set('region', e.target.value)} data-testid="op-region"><option value="">–</option>{REGIONS.map((k) => <option key={k} value={k}>{t(`region.${k}`)}</option>)}</select></Field>
      <Field label={t('lead.estValue')} name="estValue" error={error}><input id={IDS.estValue} type="number" min="0" step="0.01" inputMode="decimal" value={v.estValue} readOnly={ro} onChange={(e) => set('estValue', e.target.value)} data-testid="op-value" /></Field>
      {create && <Field label={t('opp.stage')} name="stage" error={error}><select id={IDS.stage} value={v.stage} onChange={(e) => set('stage', e.target.value)} data-testid="op-stage">{stageOptions.map((k) => <option key={k} value={k}>{t(`stage.${k}`)}</option>)}</select></Field>}
      {(create || editing) && <><Field label={t('opp.probability')} name="probability" error={error} hint={t('opp.probabilityHint')}><input id={IDS.probability} type="number" min="0" max="100" value={v.probability} onChange={(e) => set('probability', e.target.value)} data-testid="op-probability" /></Field>
        {v.probability !== '' && <Field label={t('opp.probabilityReason')} name="probabilityReason" error={error}><input id={IDS.probabilityReason} value={v.probabilityReason} onChange={(e) => set('probabilityReason', e.target.value)} data-testid="op-probability-reason" /></Field>}</>}
      <Field label={t('opp.expectedTender')} name="expectedTenderDate" error={error}><input id={IDS.expectedTenderDate} type="date" value={v.expectedTenderDate} readOnly={ro} onChange={(e) => set('expectedTenderDate', e.target.value)} data-testid="op-tender-date" /></Field>
      <Field label={t('opp.expectedAward')} name="expectedAwardDate" error={error}><input id={IDS.expectedAwardDate} type="date" value={v.expectedAwardDate} readOnly={ro} onChange={(e) => set('expectedAwardDate', e.target.value)} data-testid="op-award-date" /></Field>
      <LookupField id="op-owner" label={t('lead.owner')} lookup="bd/owners" valueKey="code" value={v.owner} onChange={(x) => set('owner', x)} disabled={ro} />
      {mode === 'amend' && <Field label={t('act.amendReason')} name="reason" error={error}><textarea id={IDS.reason} rows="2" value={reason} onChange={(e) => setReason(e.target.value)} required data-testid="op-amend-reason" /></Field>}
      {editing && <div className="actions"><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setError(null); if (create) navigateTo(perms.includes('bd.opportunity.view') ? '/bd/opportunities' : '/'); else { setMode('view'); setV(fromOpp(o)); setReason(''); } }} data-testid="op-close">{t('act.close')}</button><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="op-save">{busyLabel('save', mode === 'amend' ? t('act.saveAmend') : t('act.saveDraft'))}</button>{mode !== 'amend' && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="op-save-send">{busyLabel('send', t('opp.saveSend'))}</button>}</div>}
    </form>
  );
  // a refusal of the actions (a send, a conversion, a deletion) said above them; those of the form, the pipeline tab and the panels are said in them
  const errBox = error?.form && !editing && !['track', 'lose', 'award'].includes(error.where) && <FormSummary title={error.form} items={Object.entries(error.fields ?? {}).map(([k, m]) => [{ ...IDS, ...TRACK_IDS, ...AWARD_IDS }[k] ?? IDS.name, labels[k] ?? k, m])} correlationId={error.correlationId} correlationLabel={t('cls.correlationId')} testid="op-error" />;
  const back = [['bd.opportunity.view', '/bd/opportunities', t('opp.list')], ['bd.opportunity.view', '/bd/pipeline', t('pipe.title')]].filter(([p]) => perms.includes(p));
  const backLinks = back.length > 0 && <p className="small hr-links" data-testid="op-links">{back.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>;
  if (create) return (<section aria-labelledby="op-title-h" data-testid="opp-new" className="hr-cls bd-pages"><PageHeader id="op-title-h" title={t('opp.new')} />{form}{backLinks}</section>);
  const canTrack = o.can.track;
  return (
    <section aria-labelledby="op-title-h" data-testid="opportunity" data-status={o.status} data-stage={o.stage} className="hr-cls bd-pages">
      <header>
        <PageHeader id="op-title-h" title={<>{o.name} <StatusBadge status={STAGE_TONE[o.stage] ?? 'ACTIVE'} label={o.stageLabel} /> <StatusBadge status={TONE[o.status]} label={o.statusLabel} /></>} subtitle={<>{o.docNo} · <Link to={`/bd/client?id=${o.clientPartnerId}`}>{o.clientName}</Link> · {t(`sector.${o.sector}`)} · {[o.location, o.region && t(`region.${o.region}`)].filter(Boolean).join(', ')}</>} />
        <dl className="op-figures" data-testid="op-figures"><div><dt>{t('lead.estValue')}</dt><dd data-testid="op-fig-value">{inr(o.estValue)}</dd></div><div><dt>{t('opp.probability')}</dt><dd data-testid="op-fig-prob">{o.probability}%</dd></div><div><dt>{t('opp.weighted')}</dt><dd data-testid="op-fig-weighted">{inr(o.weighted)}</dd></div><div><dt>{t('opp.expectedAward')}</dt><dd>{o.expectedAwardDate ?? '—'}</dd></div><div><dt>{t('lead.owner')}</dt><dd>{o.owner}</dd></div>{o.wonValue != null && <div><dt>{t('opp.wonValue')}</dt><dd data-testid="op-fig-won">{inr(o.wonValue)}</dd></div>}</dl>
        {o.goAheadPending && <p className="mdm-banner" role="status" data-testid="op-goahead-warning">{t('opp.goAheadPending')}</p>}
        {o.status !== 'APPROVED' && ['DRAFT', 'RETURNED'].includes(o.status) && o.directorNeeded && <p className="muted small">{t('opp.directorNeeded')}</p>}
        {o.awardStatus !== 'NONE' && <p className="muted" data-testid="op-award-status">{o.awardStatusLabel}{o.awardReason ? `: ${o.awardReason}` : ''}</p>}
        {o.stage === 'LOST' && <p data-testid="op-lost">{t('opp.lostBecause', { reason: o.lostReason ?? o.lostReasonCode })}{o.lostTo ? ` · ${t('opp.lostTo', { who: o.lostTo })}` : ''}</p>}
        <AsOf query={q} t={t} testid="op-asof" />
        {errBox}{note && <p className="mdm-banner" role="status" data-testid="op-note">{note}</p>}
        <div className="actions-row no-print" data-testid="op-actions">
          {o.can.edit && !editing && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setError(null); setMode('form'); setTab('details'); }} data-testid="op-edit">{t('act.edit')}</button>}
          {o.can.submit && !editing && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (ask(t('opp.sendAsk', { name: o.name }))) run('submit', () => bd.oppAct(id, 'submit', {}), t('opp.sent')); }} data-testid="op-submit">{busyLabel('submit', t('opp.askGoAhead'))}</button>}
          {o.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAskError(null); setAsking('withdraw'); }} data-testid="op-withdraw">{t('act.withdraw')}</button>}
          {o.can.amend && !editing && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setError(null); setMode('amend'); setTab('details'); }} data-testid="op-amend">{t('act.amend')}</button>}
          {o.can.convert && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'convert'} onClick={() => { if (ask(t('opp.convertAsk', { no: o.docNo }))) run('convert', () => bd.oppAct(id, 'convert', { version: o.rowVersion }), t('opp.converted')); }} data-testid="op-convert">{busyLabel('convert', t('opp.convert'))}</button>}
          {o.can.win && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setError(null); setLose(null); setAward({ reason: '', awardValue: String(o.estValue ?? '') }); }} data-testid="op-win">{t('opp.directAward')}</button>}
          {canTrack && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setError(null); setAward(null); setLose({ reasonCode: o.lostReasons?.[0]?.code ?? 'OTHER', reason: '', lostTo: '' }); }} data-testid="op-lose">{t('opp.markLost')}</button>}
          {o.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAskError(null); setAsking('cancel'); }} data-testid="op-cancel">{t('act.cancel')}</button>}
          {o.can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (!ask(t('act.confirmDelete'))) return; const r = await run('delete', () => bd.deleteOpp(id)); if (r) navigateTo(perms.includes('bd.opportunity.view') ? '/bd/opportunities' : '/', { force: true }); }} data-testid="op-delete">{busyLabel('delete', t('act.delete'))}</button>}
          {o.can.print && <a className="btn" href={`/api/v1/bd/opportunities/${id}/print`} target="_blank" rel="noreferrer">{t('act.print')}</a>}
        </div>
        {a && <ReasonPanel title={`${a.go}: ${o.docNo}`} label={t('act.reason')} short={t('act.why')} go={a.go} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={askError?.form}
          onSend={async (x) => Boolean(await run(asking, () => a.send(x), a.done, setAskError))} onClose={() => { setAsking(null); setAskError(null); }} testid="op-reason" />}
        {lose && (
          <form className="mdm-panel mdm-fields" noValidate onSubmit={async (e) => { e.preventDefault(); if (!ask(t('opp.loseAsk', { name: o.name }))) return; const r = await run('lose', () => bd.oppAct(id, 'lose', { reasonCode: lose.reasonCode, reason: lose.reason.trim() || null, lostTo: lose.lostTo.trim() || null, version: o.rowVersion }), t('opp.lost'), (x) => setError({ ...x, where: 'lose' })); if (r) setLose(null); }} data-testid="op-lose-form" aria-label={t('opp.markLost')}>
            <div className="hr-full">{summary('lose', AWARD_IDS, 'op-lose-error')}</div>
            <Field label={t('opp.lostReasonCode')} name="reasonCode" error={error}><select id={AWARD_IDS.reasonCode} value={lose.reasonCode} onChange={(e) => setLose({ ...lose, reasonCode: e.target.value })} data-testid="op-lose-code">{o.lostReasons.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}</select></Field>
            <Field label={t('opp.lostReason')} name="reason" error={error}><textarea rows="2" value={lose.reason} onChange={(e) => setLose({ ...lose, reason: e.target.value })} data-testid="op-lose-reason" /></Field>
            <Field label={t('opp.lostToLabel')} name="lostTo" error={error}><input id={AWARD_IDS.lostTo} value={lose.lostTo} onChange={(e) => setLose({ ...lose, lostTo: e.target.value })} data-testid="op-lose-to" /></Field>
            <div className="actions"><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setLose(null); setError(null); }} data-testid="op-lose-close">{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'lose'} data-testid="op-lose-save">{busyLabel('lose', t('opp.markLost'))}</button></div>
          </form>)}
        {award && (
          <form className="mdm-panel mdm-fields" noValidate onSubmit={async (e) => { e.preventDefault(); if (busyRef.current) return; const local = checkAward(award); if (Object.keys(local).length) { refuse('award', local); return; } if (!ask(t('opp.awardAsk', { name: o.name }))) return; const r = await run('award', () => bd.oppAct(id, 'direct-award', { reason: award.reason.trim(), awardValue: Number(award.awardValue), version: o.rowVersion }), t('opp.awardSent'), (x) => setError({ ...x, where: 'award' })); if (r) setAward(null); }} data-testid="op-award-form" aria-label={t('opp.directAward')}>
            <div className="hr-full">{summary('award', AWARD_IDS, 'op-award-error')}</div>
            <p className="muted hr-wide">{t('opp.directAwardHint')}</p>
            <Field label={t('opp.awardReason')} name="reason" error={error}><textarea id={AWARD_IDS.reason} rows="2" value={award.reason} onChange={(e) => setAward({ ...award, reason: e.target.value })} required data-testid="op-award-reason" /></Field>
            <Field label={t('opp.awardValue')} name="awardValue" error={error}><input id={AWARD_IDS.awardValue} type="number" min="0" step="0.01" value={award.awardValue} onChange={(e) => setAward({ ...award, awardValue: e.target.value })} required data-testid="op-award-value" /></Field>
            <div className="actions"><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAward(null); setError(null); }} data-testid="op-award-close">{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'award'} data-testid="op-award-save">{busyLabel('award', t('opp.sendAward'))}</button></div>
          </form>)}
      </header>
      <Tabs tabs={TABS} active={tab} onChange={setTab} label={t('opp.title')} />
      {tab === 'details' && form}
      {tab === 'pipeline' && (
        <div data-testid="pipeline-panel">
          {canTrack ? (
            <form className="mdm-panel mdm-fields" noValidate onSubmit={async (e) => { e.preventDefault(); if (busyRef.current) return; const local = checkTrack(tr); if (Object.keys(local).length) { refuse('track', local); return; }
              const stageChanged = tr.stage !== o.stage; const asked = tr.probability === '' ? undefined : Number(tr.probability); const probChanged = asked !== undefined && (asked !== o.probability || (tr.probabilityReason || '') !== (o.probabilityReason || ''));
              if (stageChanged && !ask(t('pipe.moveAsk', { name: o.name, from: t(`stage.${o.stage}`), to: t(`stage.${tr.stage}`) }))) return;
              await run('track', () => bd.oppAct(id, 'track', { stage: stageChanged ? tr.stage : undefined, ...(probChanged ? { probability: asked, probabilityReason: tr.probabilityReason.trim() || undefined } : {}), expectedTenderDate: tr.expectedTenderDate || null, expectedAwardDate: tr.expectedAwardDate || null, reason: tr.reason.trim() || undefined, version: o.rowVersion }), t('opp.tracked'), (x) => setError({ ...x, where: 'track' })); }} data-testid="op-track-form" aria-label={t('tab.pipeline')}>
              <div className="hr-full">{summary('track', TRACK_IDS, 'op-track-error')}</div>
              <Field label={t('opp.stage')} name="stage" error={error}><select id={TRACK_IDS.stage} value={tr.stage} onChange={(e) => setTr({ ...tr, stage: e.target.value, probability: '', probabilityReason: '' })} data-testid="op-track-stage">{OPEN_STAGES.map((k) => <option key={k} value={k}>{t(`stage.${k}`)}</option>)}</select></Field>
              <Field label={t('opp.probability')} name="probability" error={error} hint={t('opp.probabilityHint')}><input id={TRACK_IDS.probability} type="number" min="0" max="100" value={tr.probability} placeholder={tr.stage !== o.stage ? t('opp.defaultOfStage') : ''} onChange={(e) => setTr({ ...tr, probability: e.target.value })} data-testid="op-track-prob" /></Field>
              <Field label={t('opp.probabilityReason')} name="probabilityReason" error={error}><input id={TRACK_IDS.probabilityReason} value={tr.probabilityReason} onChange={(e) => setTr({ ...tr, probabilityReason: e.target.value })} data-testid="op-track-prob-reason" /></Field>
              <Field label={t('opp.expectedTender')} name="expectedTenderDate" error={error}><input id={TRACK_IDS.expectedTenderDate} type="date" value={tr.expectedTenderDate} onChange={(e) => setTr({ ...tr, expectedTenderDate: e.target.value })} data-testid="op-track-tender" /></Field>
              <Field label={t('opp.expectedAward')} name="expectedAwardDate" error={error}><input id={TRACK_IDS.expectedAwardDate} type="date" value={tr.expectedAwardDate} onChange={(e) => setTr({ ...tr, expectedAwardDate: e.target.value })} data-testid="op-track-award" /></Field>
              <Field label={t('opp.moveReason')} name="reason" error={error}><input id={TRACK_IDS.reason} value={tr.reason} onChange={(e) => setTr({ ...tr, reason: e.target.value })} data-testid="op-track-reason" /></Field>
              <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'track'} data-testid="op-track-save">{busyLabel('track', t('act.save'))}</button></div>
            </form>
          ) : <p className="muted">{t('opp.notTrackable')}</p>}
          <TimelinePanel kind={`opp-stage-${id}-${o.rowVersion}`} load={() => bd.oppHistory(id)} />
        </div>)}
      {tab === 'interactions' && <InteractionsPanel entity="OPPORTUNITY" entityId={id} canLog={o.can.interact} />}
      {tab === 'documents' && <div data-testid="documents"><AttachmentList entity="bd_opportunity" entityId={id} canEdit={canTrack} />{canTrack && <FileUploader entity="bd_opportunity" entityId={id} />}</div>}
      {tab === 'competitors' && (
        <div data-testid="competitors">
          {comp.length === 0 && <p className="muted">{t('comp.none')}</p>}
          {comp.map((c, i) => (
            <div key={i} className="mdm-panel mdm-fields" data-testid="comp-row">
              <Field label={t('comp.name')} name={`c${i}`} error={null}><input value={c.name} readOnly={!canTrack} onChange={(e) => setComp(comp.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} data-testid="comp-name" /></Field>
              <Field label={t('comp.strength')} name={`s${i}`} error={null}><select value={c.strength} disabled={!canTrack} onChange={(e) => setComp(comp.map((x, j) => (j === i ? { ...x, strength: e.target.value } : x)))} data-testid="comp-strength">{['STRONG', 'AVERAGE', 'WEAK'].map((k) => <option key={k} value={k}>{t(`strength.${k}`)}</option>)}</select></Field>
              <label className="check"><input type="checkbox" aria-label={`${t('comp.incumbent')} ${c.name}`} checked={Boolean(c.incumbent)} disabled={!canTrack} onChange={(e) => setComp(comp.map((x, j) => (j === i ? { ...x, incumbent: e.target.checked } : x)))} /> {t('comp.incumbent')}</label>
              <Field label={t('comp.note')} name={`n${i}`} error={null}><input value={c.note} readOnly={!canTrack} onChange={(e) => setComp(comp.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} /></Field>
              {canTrack && <button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => setComp(comp.filter((_, j) => j !== i))} data-testid="comp-remove">{t('act.remove')}</button>}
            </div>))}
          {canTrack && <div className="actions"><button type="button" className="btn" onClick={() => setComp([...comp, { name: '', strength: 'AVERAGE', incumbent: false, note: '' }])} data-testid="comp-add">{t('comp.add')}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'comp'} onClick={() => run('comp', () => bd.oppAct(id, 'track', { competitors: comp.filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), strength: c.strength, incumbent: Boolean(c.incumbent), note: c.note.trim() || null })), version: o.rowVersion }), t('comp.saved'))} data-testid="comp-save">{busyLabel('comp', t('act.save'))}</button></div>}
        </div>)}
      {tab === 'approvals' && (<><TimelinePanel kind={`opp-${id}-${o.rowVersion}`} load={() => bd.oppHistory(id)} />{o.amendments.length > 0 && <div data-testid="amendments"><h2>{t('lead.amendments')}</h2>{o.amendments.map((a) => <p key={a.no}>#{a.no} · {a.by} · {a.reason} — {t('lead.before', { value: inr(a.before.estValue) })}</p>)}</div>}</>)}
      {tab === 'related' && (<ul className="mdm-list" data-testid="related">{o.related.map((r) => <li key={r.type + r.id}>{r.type}: {r.route ? <Link to={r.route}>{r.ref}</Link> : r.ref}</li>)}</ul>)}
      {backLinks}
    </section>
  );
}
