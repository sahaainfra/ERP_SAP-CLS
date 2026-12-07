import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { aw, inr, tdr } from './api.js';
import { TimelinePanel, useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct } from './cls.js';
import { checkBidPrice, checkUpload } from './checks.js';

// Bid Submission (business development, part 08.03, FR-01, FR-03, BR-01): the checklist of the bid (technical and financial envelopes, signed documents, the digital signature, the proof of the EMD, the prequalification documents), the credentials package,
// the price of the approved estimate and the final bid. A bid that differs from the estimate says why and the director approves it; once approved and ready, the submission on the portal is recorded with its acknowledgement.
// Estimation (part 09.03) is not built yet: the estimate is entered by hand and marked so.
// P283: the price checked first (amounts from 0; a bid other than the estimate says why in 10 characters) and the upload (not after the deadline nor in the future, the acknowledgement) in a summary linked to each field, what was typed kept;
// sending for approval and taking a credential out asked first; withdraw and amend ask their reason on the page; the checklist one tick at a time; read in India time; the EMD request, credentials, results and tender links by right; 44 px targets.
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED' };
const num = (v) => (v === '' || v == null ? null : Number(v));
const IDS = { estimate: 'sub-f-estimate', estimateRef: 'sub-f-estimate-ref', bidAmount: 'sub-f-bid', adjustmentReason: 'sub-f-adjustment', submittedAt: 'sub-f-at', portalRef: 'sub-f-ref', items: 'sub-f-items', security: 'sub-security' };
const nowIST = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 16);
export default function SubmissionPage() {
  const t = useT('bd');
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const act = useAct('bd'); const { busy, run, ask, error, setError, note } = act;
  const tenderId = Number(useSearch().get('tenderId')) || null;
  const q = useQuery({ queryKey: ['bd', 'submission', tenderId], queryFn: () => aw.submission(tenderId), enabled: Boolean(tenderId), retry: false });
  const tq = useQuery({ queryKey: ['bd', 'tender', tenderId], queryFn: () => tdr.tender(tenderId), enabled: Boolean(tenderId), retry: false });
  const s = q.data;
  usePageTitle(s ? s.docNo : t('sub.title'));
  const [v, setV] = useState({ estimate: '', estimateRef: '', bidAmount: '', adjustmentReason: '' });
  const [rec, setRec] = useState({ submittedAt: '', portalRef: '' }); const [link, setLink] = useState('');
  const lib = useQuery({ queryKey: ['bd', 'credentials-all'], queryFn: () => aw.credentials({ pageSize: 200 }), enabled: Boolean(s?.can.edit), retry: false });
  useEffect(() => { if (s) setV({ estimate: s.estimate ?? '', estimateRef: s.estimateRef ?? '', bidAmount: s.bidAmount ?? '', adjustmentReason: s.adjustmentReason ?? '' }); }, [s?.id, s?.rowVersion]);
  if (!tenderId) return <ErrorState error={new Error(t('bid.noTender'))} />;
  if (q.error?.status === 403 || tq.error?.status === 403) return <NoPermission what={t('sub.title')} permission="bd.submission.view" />;
  if (q.isPending || tq.isPending) return <Skeleton label={t('sub.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (tq.isError) return <ErrorState error={tq.error} onRetry={tq.refetch} />;
  const tn = tq.data;
  const labels = { estimate: t('sub.estimate'), estimateRef: t('sub.estimateRef'), bidAmount: t('sub.bid'), adjustmentReason: t('sub.adjustmentReason'), submittedAt: t('sub.submittedAt'), portalRef: t('sub.portalRef'), items: t('sub.checklist'), security: t('sub.security') };
  const summary = <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.estimate, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="sub-error" />;
  const fine = (local, vars = {}) => { if (!Object.keys(local).length) return true; setError({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`check.${m}`, vars)])) }); return false; };
  const working = (k, label) => (busy === k ? t('cls.working') : label);
  const deadline = tn.submissionAt ? tn.submissionAt.replace('T', ' ') : null;
  const head = <p className="muted">{perms.includes('bd.tender.view') ? <Link to={`/bd/tender?id=${tn.id}`}>{tn.docNo}</Link> : tn.docNo} · {tn.nameOfWork}{deadline ? ` · ${t('sub.deadline', { at: deadline })}` : ''}</p>;
  const links = <p className="small hr-links" data-testid="sub-links">{[['bd.tender.view', `/bd/tender?id=${tn.id}`, tn.docNo], ['bd.emd.view', '/bd/emd', t('emd.register')], ['bd.credential.view', '/bd/credentials', t('cr.title')]].filter(([p]) => perms.includes(p)).map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>;
  if (!s) {
    const can = perms.includes('bd.submission.manage') && ['BID', 'READY'].includes(tn.stage);
    return (
      <section aria-labelledby="sub-title" data-testid="submission-new" className="hr-cls bd-pages">
        <PageHeader id="sub-title" title={t('sub.title')} />{head}{summary}
        <AsOf query={q} t={t} testid="sub-asof" />
        <p data-testid="sub-none">{t('sub.none')}{!can && perms.includes('bd.submission.manage') ? ` ${t('sub.notYet', { stage: t(`tstage.${tn.stage}`) })}` : ''}</p>
        {can && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'start'} onClick={() => run('start', () => aw.createSubmission({ tenderId }), t('sub.started'))} data-testid="sub-start">{working('start', t('sub.start'))}</button>}
        {links}
      </section>
    );
  }
  const items = s.items; const diff = num(v.bidAmount) != null && num(v.estimate) != null ? num(v.bidAmount) - num(v.estimate) : null;
  const toggle = (code, done) => run(`item-${code}`, () => aw.updateSubmission(s.id, { items: items.map((i) => ({ code: i.code, done: i.code === code ? done : i.done, note: i.note ?? null })), version: s.rowVersion }));
  const saveFigures = (e) => { e.preventDefault(); if (fine(checkBidPrice(v))) run('price', () => aw.updateSubmission(s.id, { estimate: num(v.estimate), estimateRef: v.estimateRef.trim() || null, bidAmount: num(v.bidAmount), adjustmentReason: v.adjustmentReason.trim() || null, version: s.rowVersion }), t('act.saved')); };
  const record = (e) => { e.preventDefault(); if (fine(checkUpload(rec, { deadline: tn.submissionAt?.slice(0, 16), now: nowIST() }), { deadline: deadline ?? '—' })) run('record', () => aw.submissionAct(s.id, 'record', { submittedAt: rec.submittedAt, portalRef: rec.portalRef.trim() }), t('sub.recorded')); };
  const linked = new Set(s.package.map((c) => c.id));
  const ASKS = {
    withdraw: { go: t('act.withdraw'), send: (x) => aw.submissionAct(s.id, 'withdraw', { reason: x }), done: t('act.withdrawn') },
    amend: { go: t('act.amend'), send: (x) => aw.submissionAct(s.id, 'amend', { reason: x, version: s.rowVersion }), done: t('emd.amended') },
  };
  const a = act.asking && ASKS[act.asking];
  return (
    <section aria-labelledby="sub-title" data-testid="submission" data-status={s.status} className="hr-cls bd-pages">
      <header>
        <PageHeader id="sub-title" title={<>{t('sub.title')} {s.docNo} <StatusBadge status={TONE[s.status]} label={s.statusLabel} /></>} />
        {head}
        <dl className="op-figures" data-testid="sub-figures">
          <div><dt>{t('sub.checklist')}</dt><dd data-testid="sub-progress">{s.done}/{items.length}</dd></div>
          <div><dt>{t('sub.estimate')}</dt><dd data-testid="sub-fig-estimate">{inr(s.estimate)}{s.estimateSource === 'MANUAL' ? <span className="muted small"> · {t('sub.manual')}</span> : null}</dd></div>
          <div><dt>{t('sub.bid')}</dt><dd data-testid="sub-bid">{inr(s.bidAmount)}</dd></div>
          {s.adjustment ? <div><dt>{t('sub.adjustment')}</dt><dd className="field-error" data-testid="sub-adjustment">{inr(s.adjustment)} ({s.adjustmentPct}%)</dd></div> : null}
          {s.submittedAt && <div><dt>{t('sub.submittedAt')}</dt><dd data-testid="sub-submitted">{s.submittedAt.replace('T', ' ')} · {s.portalRef}</dd></div>}
        </dl>
        <AsOf query={q} t={t} testid="sub-asof" />
        {summary}{note && <p className="mdm-banner" role="status" data-testid="sub-note">{note}</p>}
        <div className="actions-row no-print" data-testid="sub-actions">
          {s.can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (ask(t('sub.sendAsk', { no: tn.docNo, bid: inr(s.bidAmount), done: s.done, of: items.length }))) run('submit', () => aw.submissionAct(s.id, 'submit'), t('sub.sent')); }} data-testid="sub-submit">{working('submit', t('sub.send'))}</button>}
          {s.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="sub-withdraw">{t('act.withdraw')}</button>}
          {s.can.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('amend')} data-testid="sub-amend">{t('act.amend')}</button>}
          {tn.stage === 'SUBMITTED' && perms.includes('bd.award.view') && <button type="button" className="btn" onClick={() => navigateTo(`/bd/bid-results?tenderId=${tn.id}`)} data-testid="sub-results">{t('res.title')}</button>}
        </div>
        {a && <ReasonPanel title={`${a.go}: ${s.docNo}`} label={t('act.reason')} short={t('act.why')} go={a.go} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={async (x) => Boolean(await run(act.asking, () => a.send(x), a.done, act.setAskError))} onClose={act.stop} testid="sub-reason" />}
      </header>
      <div className="mdm-panel" data-testid="sub-security" id={IDS.security} tabIndex={-1}>
        <h2>{t('sub.security')}</h2>
        {s.security.length === 0 ? <p className="muted">{t('sub.noSecurity')}</p> : <ul className="mdm-list">{s.security.map((x) => <li key={x.kind} className={x.ok ? '' : 'field-error'} data-testid={`sub-sec-${x.kind}`}><span aria-hidden="true">{x.ok ? '✓' : '✗'}</span> <span className="sr-only">{x.ok ? t('sub.secOk') : t('sub.secMissing')}</span> {x.text}{!x.ok && perms.includes('bd.emd.create') && <> · <Link to={`/bd/emd/record?tenderId=${tn.id}&kind=${x.kind}`}>{t('sub.request')}</Link></>}</li>)}</ul>}
      </div>
      <fieldset className="mdm-panel" data-testid="sub-checklist" id={IDS.items} disabled={!s.can.edit} aria-busy={String(busy ?? '').startsWith('item-')}>
        <legend>{t('sub.checklist')}</legend>
        {items.map((i) => <label key={i.code} className="check"><input type="checkbox" checked={i.done} disabled={Boolean(busy)} onChange={(e) => toggle(i.code, e.target.checked)} data-testid={`sub-item-${i.code}`} /> {t(`subitem.${i.code}`, { defaultValue: i.label })}{i.by ? <span className="muted small"> · {i.by}</span> : null}</label>)}
      </fieldset>
      <form className="mdm-panel mdm-fields" noValidate onSubmit={saveFigures} data-testid="sub-price" aria-label={t('sub.price')}>
        <h2 className="hr-full">{t('sub.price')}</h2>
        <p className="small muted hr-full">{t('sub.estimateNote')}</p>
        <fieldset disabled={!s.can.edit} className="mdm-fields hr-full">
          <Field label={t('sub.estimate')} name="estimate" error={error}><input id={IDS.estimate} type="number" min="0" step="0.01" inputMode="decimal" value={v.estimate} onChange={(e) => setV({ ...v, estimate: e.target.value })} data-testid="sub-estimate" /></Field>
          <Field label={t('sub.estimateRef')} name="estimateRef" error={error}><input id={IDS.estimateRef} value={v.estimateRef} maxLength={80} onChange={(e) => setV({ ...v, estimateRef: e.target.value })} data-testid="sub-estimate-ref" /></Field>
          <Field label={t('sub.bid')} name="bidAmount" error={error}><input id={IDS.bidAmount} type="number" min="0" step="0.01" inputMode="decimal" value={v.bidAmount} onChange={(e) => setV({ ...v, bidAmount: e.target.value })} data-testid="sub-bid-amount" /></Field>
          {diff ? <Field label={t('sub.adjustmentReason')} name="adjustmentReason" error={error} hint={t('sub.adjustmentHint', { amount: inr(diff) })}><textarea id={IDS.adjustmentReason} value={v.adjustmentReason} maxLength={1000} onChange={(e) => setV({ ...v, adjustmentReason: e.target.value })} rows={2} data-testid="sub-adjustment-reason" /></Field> : null}
          {s.can.edit && <div className="actions hr-full"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'price'} data-testid="sub-save">{working('price', t('act.save'))}</button></div>}
        </fieldset>
      </form>
      <div className="mdm-panel" data-testid="sub-package">
        <h2>{t('sub.package')}</h2>
        {s.package.length === 0 ? <p className="muted">{t('sub.noPackage')}</p> : <ul className="mdm-list">{s.package.map((c) => <li key={c.linkId} data-testid="sub-package-item">{c.docNo} · {c.title} <span className="muted small">{c.typeLabel}{c.expired ? ` · ${t('cr.expired')}` : ''}</span>{s.can.edit && <button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => { if (ask(t('sub.unlinkAsk', { name: c.title }))) run('unlink', () => aw.unlinkCredential(c.linkId), t('sub.unlinked')); }} aria-label={t('sub.unlink', { name: c.title })} data-testid="sub-unlink">✕</button>}</li>)}</ul>}
        {s.can.edit && lib.data && (
          <form className="actions" onSubmit={(e) => { e.preventDefault(); if (link) run('link', () => aw.linkCredential(tn.id, { credentialId: Number(link) }), t('sub.linked')).then((r) => { if (r) setLink(''); }); }}>
            <select value={link} onChange={(e) => setLink(e.target.value)} aria-label={t('sub.addCredential')} data-testid="sub-cred">{[<option key="" value="">{t('sub.addCredential')}</option>, ...(lib.data.data ?? []).filter((c) => !linked.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.docNo} · {c.title}</option>)]}</select>
            <button type="submit" className="btn" disabled={Boolean(busy) || !link} aria-busy={busy === 'link'} data-testid="sub-link">{working('link', t('sub.link'))}</button>
          </form>)}
      </div>
      {s.can.record && (
        <form className="mdm-panel mdm-fields" noValidate onSubmit={record} data-testid="sub-record" aria-label={t('sub.recordTitle')}>
          <h2 className="hr-full">{t('sub.recordTitle')}</h2>
          <Field label={t('sub.submittedAt')} name="submittedAt" error={error} hint={t('sub.atHint')}><input id={IDS.submittedAt} type="datetime-local" value={rec.submittedAt} onChange={(e) => setRec({ ...rec, submittedAt: e.target.value })} required data-testid="sub-at" /></Field>
          <Field label={t('sub.portalRef')} name="portalRef" error={error}><input id={IDS.portalRef} value={rec.portalRef} maxLength={80} onChange={(e) => setRec({ ...rec, portalRef: e.target.value })} required data-testid="sub-ref" /></Field>
          <div className="actions hr-full"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'record'} data-testid="sub-record-save">{working('record', t('sub.recordTitle'))}</button></div>
        </form>)}
      <h2>{t('sub.files')}</h2>
      <AttachmentList entity="tdr_submission" entityId={s.id} canEdit={s.can.edit} />
      {s.can.edit && <FileUploader entity="tdr_submission" entityId={s.id} />}
      <TimelinePanel kind={`sub-${s.id}-${s.rowVersion}`} load={async () => s.history} />
      {links}
    </section>
  );
}
