import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { errorInfo, Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { BID_TYPES, PORTALS, REGIONS, bd, inr, tdr } from './api.js';
import { useFlagOn } from '../../platform/shell/api.js';
import { Tabs, TimelinePanel, useSearch } from './parts.jsx';
import { AddendaTab, DocumentsTab, EligibilityTab, QueriesTab, ReadinessPanel, TasksTab } from './TenderParts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { checkCapacity, checkTender } from './checks.js';
import { AsOf, FormSummary, ReasonPanel, useAddressTab } from './cls.js';

// Tender (business development, part 08.02): the tender register entry: authority (from the partner master), reference and portal, name of work, place, estimated cost, EMD and fee, bid type, completion period and the key dates; the bid capacity worked out by the
// calculation engine; the eligibility checklist; the bid or no-bid decision; the documents, the addenda, the pre-bid queries and the team's tasks. A colleague of the estimation team approves the registration; a tender is ready for submission only when the decision is
// approved, the eligibility is complete and every addendum is read (BR-01).
// P275/P276: the tab is in the address (`tab=`, kept on reload, Back and a shared link); what is wrong (the authority, a name of work of at least 5 characters, amounts from 0, a period of 1 to
// 240 months, the dates in order; sent for registration, the reference, the submission deadline and the estimated cost; an amendment's reason) is said in a summary before anything is sent, each
// line moving to its field, with the server's refusals, and what was typed stays; the bid capacity's figures checked the same way; sending for registration, marking ready and deleting ask
// first; withdrawing, taking back from ready and cancelling ask their reason on the page; one action at a time, the button saying it is working; "Read on …" and the history in India time; the
// links and the next steps (evaluation, EMD, fee, submission, results, award, client) only for a person who may open them; 44 px targets.
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED' };
const STAGE_TONE = { OPEN: 'IN_REVIEW', BID: 'ACTIVE', READY: 'COMPLETED', NO_BID: 'CANCELLED', SUBMITTED: 'COMPLETED', CLOSED: 'CANCELLED' };
const blank = () => ({ clientPartnerId: '', referenceNo: '', portal: 'CPPP', portalName: '', nameOfWork: '', location: '', region: '', estCost: '', emd: '', tenderFee: '', bidType: 'ITEM_RATE', periodMonths: '12', publishDate: '', prebidDate: '', submissionAt: '', openingAt: '', owner: '' });
const fromTender = (x) => ({ clientPartnerId: x.clientPartnerId, referenceNo: x.referenceNo ?? '', portal: x.portal, portalName: x.portalName ?? '', nameOfWork: x.nameOfWork, location: x.location ?? '', region: x.region ?? '', estCost: String(x.estCost ?? ''), emd: String(x.emd ?? ''), tenderFee: String(x.tenderFee ?? ''), bidType: x.bidType, periodMonths: String(x.periodMonths), publishDate: x.publishDate ?? '', prebidDate: x.prebidDate ?? '', submissionAt: x.submissionAt ?? '', openingAt: x.openingAt ?? '', owner: x.owner });
const body = (v) => ({ clientPartnerId: Number(v.clientPartnerId), referenceNo: v.referenceNo.trim() || null, portal: v.portal, portalName: v.portalName.trim() || null, nameOfWork: v.nameOfWork.trim(), location: v.location.trim() || null, region: v.region || null, estCost: Number(v.estCost || 0), emd: Number(v.emd || 0), tenderFee: Number(v.tenderFee || 0), bidType: v.bidType, periodMonths: Number(v.periodMonths || 12), publishDate: v.publishDate || null, prebidDate: v.prebidDate || null, submissionAt: v.submissionAt || null, openingAt: v.openingAt || null, ...(v.owner ? { owner: v.owner } : {}) });
const IDS = { clientPartnerId: 'td-client', referenceNo: 'td-f-reference', portal: 'td-f-portal', portalName: 'td-f-portal-name', nameOfWork: 'td-f-name', location: 'td-f-location', region: 'td-f-region', estCost: 'td-f-cost', emd: 'td-f-emd', tenderFee: 'td-f-fee', bidType: 'td-f-bidtype', periodMonths: 'td-f-period', publishDate: 'td-f-publish', prebidDate: 'td-f-prebid', submissionAt: 'td-f-submission', openingAt: 'td-f-opening', owner: 'td-owner', reason: 'td-f-amend-reason', bcTurnover: 'cap-f-turnover', bcCommitments: 'cap-f-commitments' };
/** The right a related record's page needs. */
const ROUTE_PERM = { '/bd/opportunity': 'bd.opportunity.view', '/bd/client': 'bd.client.view' };
const TABS = ['details', 'eligibility', 'decision', 'documents', 'addenda', 'queries', 'tasks', 'approvals', 'related'];

export default function TenderPage({ create = false }) {
  const t = useT('bd');
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const params = useSearch();
  const id = Number(params.get('id')) || null; const fromOpp = Number(params.get('opportunityId')) || null;
  const q = useQuery({ queryKey: ['bd', 'tender', id], queryFn: () => tdr.tender(id), enabled: Boolean(id) && !create, retry: false });
  const x = q.data;
  usePageTitle(create ? t('td.new') : x ? x.docNo : t('td.title'));
  const [v, setV] = useState(blank); const [mode, setMode] = useState(create ? 'form' : 'view'); const [reason, setReason] = useState('');
  const bid = useFlagOn('ff.bd.p0803');
  const [tab0, setTab] = useAddressTab('details'); const tab = TABS.includes(tab0) ? tab0 : 'details';
  const [error, setError] = useState(null); const [note, setNote] = useState(null); const [cap, setCap] = useState({ bcTurnover: '', bcCommitments: '' });
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  const [asking, setAsking] = useState(null); const [askError, setAskError] = useState(null);
  useEffect(() => { if (x && mode === 'view') { setV(fromTender(x)); setCap({ bcTurnover: x.bcTurnover == null ? '' : String(x.bcTurnover), bcCommitments: x.bcCommitments == null ? '' : String(x.bcCommitments) }); } }, [x, mode]);
  useEffect(() => { if (create && fromOpp) bd.opp(fromOpp).then((o) => setV((p) => ({ ...p, clientPartnerId: o.clientPartnerId, nameOfWork: o.name, location: o.location ?? '', region: o.region ?? '', estCost: String(o.estValue ?? ''), opportunityId: o.id }))).catch(() => {}); }, [create, fromOpp]);
  if (!create && !id) return <ErrorState error={new Error(t('td.noId'))} />;
  if (!create && q.error?.status === 403) return <NoPermission what={t('td.title')} permission="bd.tender.view" />;
  if (!create && q.isPending) return <Skeleton label={t('td.title')} rows={5} />;
  if (!create && q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const set = (k, val) => setV({ ...v, [k]: val });
  /** One action at a time; its result said above the tabs. Resolves what the server returned (true when it returned nothing), or null. */
  const run = async (key, fn, done, onError = setError) => {
    if (busyRef.current) return null;
    busyRef.current = true; setBusy(key); setNote(null); if (onError === setError) setError(null);
    try { const r = await fn(); if (done) setNote(done); qc.invalidateQueries({ queryKey: ['bd'] }); return r ?? true; } catch (e) { onError(errorInfo(e)); return null; } finally { busyRef.current = false; setBusy(null); }
  };
  /** The tabs' own actions (eligibility, addenda, queries, tasks, documents), one at a time with the page's. */
  const partRun = (fn, done) => run('part', fn, done);
  const ask = (question) => !busyRef.current && window.confirm(question);
  const fixFirst = (local) => { setNote(null); setError({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`check.${m}`)])) }); };
  const save = async (submit) => {
    if (busyRef.current) return;
    const local = checkTender(v, { amend: mode === 'amend', reason, submit });
    if (Object.keys(local).length) { fixFirst(local); return; }
    if (submit && !ask(t('td.sendAsk', { name: v.nameOfWork.trim() }))) return;
    if (create) { const r = await run(submit ? 'send' : 'save', () => tdr.createTender({ ...body(v), ...(v.opportunityId ? { opportunityId: v.opportunityId } : {}), submit })); if (r?.id) navigateTo(`/bd/tender?id=${r.id}`, { force: true }); return; }
    if (mode === 'amend') { const r = await run('save', () => tdr.tenderAct(id, 'amend', { ...body(v), reason, version: x.rowVersion }), t('td.amended')); if (r) { setMode('view'); setReason(''); } return; }
    const r = await run(submit ? 'send' : 'save', () => tdr.updateTender(id, { ...body(v), version: x.rowVersion }), t('act.saved')); if (r) { setMode('view'); if (submit) await run('send', () => tdr.tenderAct(id, 'submit', {}), t('td.sent')); }
  };
  const track = (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    const local = checkCapacity(cap);
    if (Object.keys(local).length) { fixFirst(local); return; }
    run('track', () => tdr.tenderAct(id, 'track', { bcTurnover: cap.bcTurnover === '' ? null : Number(cap.bcTurnover), bcCommitments: cap.bcCommitments === '' ? null : Number(cap.bcCommitments), version: x.rowVersion }), t('td.capacityWorked'));
  };
  const ASKS = {
    withdraw: { go: t('act.withdraw'), send: (r) => tdr.tenderAct(id, 'withdraw', { reason: r }), done: t('act.withdrawn') },
    unready: { go: t('td.takeBack'), send: (r) => tdr.tenderAct(id, 'unready', { reason: r }), done: t('td.takenBack') },
    cancel: { go: t('act.cancel'), send: (r) => tdr.tenderAct(id, 'cancel', { reason: r }), done: t('act.cancelled') },
  };
  const a = asking && ASKS[asking];
  const busyLabel = (k, label) => (busy === k ? t('cls.working') : label);
  const labels = { clientPartnerId: t('td.authority'), referenceNo: t('td.reference'), portal: t('td.portal'), portalName: t('td.portalName'), nameOfWork: t('td.nameOfWork'), location: t('lead.location'), region: t('lead.region'), estCost: t('td.estCost'), emd: t('td.emd'), tenderFee: t('td.fee'), bidType: t('td.bidType'), periodMonths: t('td.period'), publishDate: t('td.publish'), prebidDate: t('td.prebid'), submissionAt: t('td.submission'), openingAt: t('td.opening'), owner: t('lead.owner'), reason: t('act.amendReason'), bcTurnover: t('td.turnoverA'), bcCommitments: t('td.commitmentsB') };
  const items = Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.nameOfWork, labels[k] ?? k, m]);
  const summary = (testid) => <FormSummary title={error?.form ?? ''} items={items} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid={testid} />;
  const editing = mode !== 'view'; const ro = !editing;
  const listPath = perms.includes('bd.tender.view') ? '/bd/tenders' : '/';
  const form = (
    <form className="mdm-panel mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); save(false); }} data-testid="tender-form" aria-label={t('td.title')}>
      {editing && <div className="hr-full">{summary('td-error')}</div>}
      <LookupField id={IDS.clientPartnerId} label={labels.clientPartnerId} lookup="bd/clients" value={v.clientPartnerId} onChange={(val) => set('clientPartnerId', val)} disabled={ro} error={error?.fields?.clientPartnerId} hint={t('opp.clientHint')} required />
      <Field label={labels.referenceNo} name="referenceNo" error={error}><input id={IDS.referenceNo} value={v.referenceNo} maxLength={80} readOnly={ro} onChange={(e) => set('referenceNo', e.target.value)} data-testid="td-reference" /></Field>
      <Field label={labels.portal} name="portal" error={error}><select id={IDS.portal} value={v.portal} disabled={ro} onChange={(e) => set('portal', e.target.value)} data-testid="td-portal">{PORTALS.map((k) => <option key={k} value={k}>{t(`portal.${k}`)}</option>)}</select></Field>
      <Field label={labels.portalName} name="portalName" error={error}><input id={IDS.portalName} value={v.portalName} maxLength={80} readOnly={ro} onChange={(e) => set('portalName', e.target.value)} /></Field>
      <Field label={labels.nameOfWork} name="nameOfWork" error={error}><textarea id={IDS.nameOfWork} rows="2" value={v.nameOfWork} readOnly={ro} maxLength={300} onChange={(e) => set('nameOfWork', e.target.value)} required data-testid="td-name" /></Field>
      <Field label={labels.location} name="location" error={error}><input id={IDS.location} value={v.location} maxLength={120} readOnly={ro} onChange={(e) => set('location', e.target.value)} data-testid="td-location" /></Field>
      <Field label={labels.region} name="region" error={error}><select id={IDS.region} value={v.region} disabled={ro} onChange={(e) => set('region', e.target.value)} data-testid="td-region"><option value="">–</option>{REGIONS.map((k) => <option key={k} value={k}>{t(`region.${k}`)}</option>)}</select></Field>
      <Field label={labels.estCost} name="estCost" error={error}><input id={IDS.estCost} type="number" min="0" step="0.01" inputMode="decimal" value={v.estCost} readOnly={ro} onChange={(e) => set('estCost', e.target.value)} data-testid="td-cost" /></Field>
      <Field label={labels.emd} name="emd" error={error}><input id={IDS.emd} type="number" min="0" step="0.01" inputMode="decimal" value={v.emd} readOnly={ro} onChange={(e) => set('emd', e.target.value)} data-testid="td-emd" /></Field>
      <Field label={labels.tenderFee} name="tenderFee" error={error}><input id={IDS.tenderFee} type="number" min="0" step="0.01" inputMode="decimal" value={v.tenderFee} readOnly={ro} onChange={(e) => set('tenderFee', e.target.value)} data-testid="td-fee" /></Field>
      <Field label={labels.bidType} name="bidType" error={error}><select id={IDS.bidType} value={v.bidType} disabled={ro} onChange={(e) => set('bidType', e.target.value)} data-testid="td-bidtype">{BID_TYPES.map((k) => <option key={k} value={k}>{t(`bidtype.${k}`)}</option>)}</select></Field>
      <Field label={labels.periodMonths} name="periodMonths" error={error}><input id={IDS.periodMonths} type="number" min="1" max="240" step="1" inputMode="numeric" value={v.periodMonths} readOnly={ro} onChange={(e) => set('periodMonths', e.target.value)} data-testid="td-period" /></Field>
      <Field label={labels.publishDate} name="publishDate" error={error}><input id={IDS.publishDate} type="date" value={v.publishDate} readOnly={ro} onChange={(e) => set('publishDate', e.target.value)} data-testid="td-publish" /></Field>
      <Field label={labels.prebidDate} name="prebidDate" error={error}><input id={IDS.prebidDate} type="date" value={v.prebidDate} min={v.publishDate || undefined} readOnly={ro} onChange={(e) => set('prebidDate', e.target.value)} data-testid="td-prebid" /></Field>
      <Field label={labels.submissionAt} name="submissionAt" error={error}><input id={IDS.submissionAt} type="datetime-local" value={v.submissionAt} readOnly={ro} onChange={(e) => set('submissionAt', e.target.value)} data-testid="td-submission" /></Field>
      <Field label={labels.openingAt} name="openingAt" error={error}><input id={IDS.openingAt} type="datetime-local" value={v.openingAt} min={v.submissionAt || undefined} readOnly={ro} onChange={(e) => set('openingAt', e.target.value)} data-testid="td-opening" /></Field>
      <LookupField id={IDS.owner} label={labels.owner} lookup="bd/owners" valueKey="code" value={v.owner} onChange={(val) => set('owner', val)} disabled={ro} error={error?.fields?.owner} />
      {mode === 'amend' && <Field label={labels.reason} name="reason" error={error}><textarea id={IDS.reason} rows="2" value={reason} onChange={(e) => setReason(e.target.value)} required data-testid="td-amend-reason" /></Field>}
      {editing && <div className="actions"><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setError(null); if (create) navigateTo(listPath); else { setMode('view'); setV(fromTender(x)); setReason(''); } }} data-testid="td-close">{t('act.close')}</button><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="td-save">{busyLabel('save', mode === 'amend' ? t('act.saveAmend') : t('act.saveDraft'))}</button>{mode !== 'amend' && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="td-save-send">{busyLabel('send', t('td.saveSend'))}</button>}</div>}
    </form>
  );
  const back = perms.includes('bd.tender.view') && <p className="small hr-links" data-testid="td-links"><Link to="/bd/tenders">{t('tenders.title')}</Link> · <Link to="/bd/tender-calendar">{t('cal.title')}</Link></p>;
  if (create) return (<section aria-labelledby="td-title-h" data-testid="tender-new" className="hr-cls bd-pages"><PageHeader id="td-title-h" title={t('td.new')} />{form}{back}</section>);
  const days = x.daysToSubmission;
  const go = (path, perm, testid, label) => perms.includes(perm) && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => navigateTo(path)} data-testid={testid}>{label}</button>;
  const live = x.status === 'APPROVED' && ['BID', 'READY'].includes(x.stage);
  const after = ['SUBMITTED', 'AWARDED', 'LOST'].includes(x.stage);
  return (
    <section aria-labelledby="td-title-h" data-testid="tender" data-status={x.status} data-stage={x.stage} className="hr-cls bd-pages">
      <header>
        <PageHeader id="td-title-h" title={<>{x.nameOfWork} <StatusBadge status={STAGE_TONE[x.stage] ?? 'ACTIVE'} label={x.stageLabel} /> <StatusBadge status={TONE[x.status]} label={x.statusLabel} /></>} subtitle={<>{x.docNo} · {x.referenceNo ?? t('td.noReference')} · {perms.includes('bd.client.view') ? <Link to={`/bd/client?id=${x.clientPartnerId}`}>{x.clientName}</Link> : x.clientName} · {x.portalLabel}</>} />
        <dl className="op-figures" data-testid="td-figures">
          <div><dt>{t('td.estCost')}</dt><dd data-testid="td-fig-cost">{inr(x.estCost)}</dd></div><div><dt>{t('td.emd')}</dt><dd data-testid="td-fig-emd">{inr(x.emd)}</dd></div>
          <div><dt>{t('td.bidCapacity')}</dt><dd data-testid="td-fig-capacity" className={x.bidCapacity != null && x.bidCapacity < x.estCost ? 'field-error' : ''}>{x.bidCapacity == null ? '—' : inr(x.bidCapacity)}</dd></div>
          <div><dt>{t('td.submission')}</dt><dd data-testid="td-fig-submission">{x.submissionAt ? x.submissionAt.replace('T', ' ') : '—'}{days != null && <span className={days <= 3 ? 'field-error small' : 'muted small'}> {days < 0 ? t('td.passed') : t('td.daysLeft', { n: days })}</span>}</dd></div>
          <div><dt>{t('lead.owner')}</dt><dd>{x.owner}</dd></div>
          {x.amendmentNo > 0 && <div><dt>{t('lead.amendment')}</dt><dd>{x.amendmentNo}</dd></div>}
        </dl>
        <AsOf query={q} t={t} testid="td-asof" />
        {!editing && summary('td-error')}{note && <p className="mdm-banner" role="status" data-testid="td-note">{note}</p>}
        <div className="actions-row no-print" data-testid="td-actions">
          {x.can.edit && !editing && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setError(null); setMode('form'); setTab('details'); }} data-testid="td-edit">{t('act.edit')}</button>}
          {x.can.submit && !editing && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (ask(t('td.sendAsk', { name: x.nameOfWork }))) run('submit', () => tdr.tenderAct(id, 'submit', {}), t('td.sent')); }} data-testid="td-submit">{busyLabel('submit', t('td.send'))}</button>}
          {x.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAskError(null); setAsking('withdraw'); }} data-testid="td-withdraw">{t('act.withdraw')}</button>}
          {x.can.amend && !editing && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setError(null); setMode('amend'); setTab('details'); }} data-testid="td-amend">{t('act.amend')}</button>}
          {x.can.decide && perms.includes('bd.bid_decision.view') && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() => navigateTo(`/bd/bid-decision?tenderId=${id}`)} data-testid="td-decide">{t('td.evaluate')}</button>}
          {x.can.ready && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'ready'} onClick={() => { if (ask(t('td.readyAsk', { no: x.docNo }))) run('ready', () => tdr.tenderAct(id, 'ready', {}), t('td.markedReady')); }} data-testid="td-ready">{busyLabel('ready', t('td.markReady'))}</button>}
          {x.can.unready && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAskError(null); setAsking('unready'); }} data-testid="td-unready">{t('td.takeBack')}</button>}
          {x.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAskError(null); setAsking('cancel'); }} data-testid="td-cancel">{t('act.cancel')}</button>}
          {x.can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (!ask(t('act.confirmDelete'))) return; const r = await run('delete', () => tdr.deleteTender(id)); if (r) navigateTo(listPath, { force: true }); }} data-testid="td-delete">{busyLabel('delete', t('act.delete'))}</button>}
          {x.can.print && <a className="btn" href={`/api/v1/bd/tenders/${id}/print`} target="_blank" rel="noreferrer" data-testid="td-print">{t('act.print')}</a>}
          {bid && live && x.emd > 0 && go(`/bd/emd/record?tenderId=${id}&kind=EMD`, 'bd.emd.view', 'td-request-emd', t('td.requestEmd'))}
          {bid && live && x.tenderFee > 0 && go(`/bd/emd/record?tenderId=${id}&kind=FEE`, 'bd.emd.view', 'td-request-fee', t('td.requestFee'))}
          {bid && x.status === 'APPROVED' && (live || after) && go(`/bd/submission?tenderId=${id}`, 'bd.submission.view', 'td-submission-link', t('sub.title'))}
          {bid && after && go(`/bd/bid-results?tenderId=${id}`, 'bd.award.view', 'td-results', t('res.title'))}
          {bid && after && go(`/bd/award?tenderId=${id}`, 'bd.award.view', 'td-award', t('aw.record'))}
        </div>
        {a && <ReasonPanel title={`${a.go}: ${x.docNo}`} label={t('act.reason')} short={t('act.why')} go={a.go} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={askError?.form}
          onSend={async (r) => Boolean(await run(asking, () => a.send(r), a.done, setAskError))} onClose={() => { setAsking(null); setAskError(null); }} testid="td-reason" />}
      </header>
      <Tabs tabs={TABS} active={tab} onChange={setTab} label={t('td.title')} />
      {tab === 'details' && (<>
        {form}
        {x.status === 'APPROVED' && <ReadinessPanel readiness={x.readiness} />}
        {x.capacity && (
          <div className="mdm-panel" data-testid="capacity">
            <h2>{t('td.capacityTitle')}</h2>
            <p className="muted">{t('td.capacityFormula', { a: inr(x.capacity.a / 100), n: x.capacity.years, f: x.capacity.factor, b: inr(x.capacity.b / 100) })}</p>
            <p data-testid="capacity-result"><strong>{inr(x.bidCapacity)}</strong> — {x.bidCapacity >= x.estCost ? t('td.capacityOk') : t('td.capacityShort')}</p>
            {x.can.track && (
              <form className="mdm-fields" noValidate onSubmit={track} data-testid="capacity-form" aria-label={t('td.capacityTitle')}>
                <Field label={labels.bcTurnover} name="bcTurnover" error={error} hint={t('td.profileHint')}><input id={IDS.bcTurnover} type="number" min="0" step="0.01" inputMode="decimal" value={cap.bcTurnover} onChange={(e) => setCap({ ...cap, bcTurnover: e.target.value })} data-testid="cap-turnover" /></Field>
                <Field label={labels.bcCommitments} name="bcCommitments" error={error}><input id={IDS.bcCommitments} type="number" min="0" step="0.01" inputMode="decimal" value={cap.bcCommitments} onChange={(e) => setCap({ ...cap, bcCommitments: e.target.value })} data-testid="cap-commitments" /></Field>
                <div className="actions"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'track'} data-testid="cap-save">{busyLabel('track', t('td.work'))}</button></div>
              </form>)}
          </div>)}
      </>)}
      {tab === 'eligibility' && <EligibilityTab tender={x} run={partRun} error={error} />}
      {tab === 'decision' && (
        <div data-testid="decision-tab">
          {x.decision ? <p>{t('td.decisionIs', { no: x.decision.docNo, decision: t(`decision.${x.decision.decision}`), score: x.decision.totalScore, status: x.decision.status })} {perms.includes('bd.bid_decision.view') && <span data-testid="td-decision-link"><Link to={`/bd/bid-decision?id=${x.decision.id}`}>{x.decision.docNo}</Link></span>}</p> : <p className="muted">{t('td.noDecision')}</p>}
          {x.can.decide && perms.includes('bd.bid_decision.view') && <div className="actions"><button type="button" className="btn btn-primary" onClick={() => navigateTo(`/bd/bid-decision?tenderId=${id}`)} data-testid="td-decide-tab">{t('td.evaluate')}</button></div>}
        </div>)}
      {tab === 'documents' && <DocumentsTab tender={x} run={partRun} error={error} />}
      {tab === 'addenda' && <AddendaTab tender={x} run={partRun} error={error} />}
      {tab === 'queries' && <QueriesTab tender={x} run={partRun} error={error} />}
      {tab === 'tasks' && <TasksTab tender={x} run={partRun} error={error} />}
      {tab === 'approvals' && (<><TimelinePanel kind={`tender-${id}-${x.rowVersion}`} load={() => tdr.tenderHistory(id)} />{x.amendments.length > 0 && <div data-testid="amendments"><h2>{t('lead.amendments')}</h2>{x.amendments.map((am) => <p key={am.no}>#{am.no} · {am.by} · {am.reason} — {t('lead.before', { value: inr(am.before.estCost) })}</p>)}</div>}</>)}
      {tab === 'related' && (x.related.length === 0 ? <p className="muted">{t('related.none')}</p> : <ul className="mdm-list" data-testid="related">{x.related.map((r) => <li key={r.type + r.id}>{r.type}: {perms.includes(ROUTE_PERM[r.route.split('?')[0]] ?? 'bd.tender.view') ? <Link to={r.route}>{r.ref}</Link> : r.ref}</li>)}</ul>)}
      {back}
    </section>
  );
}
