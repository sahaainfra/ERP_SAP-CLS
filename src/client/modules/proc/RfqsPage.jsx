import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { QUOTE_TONE, RESPONSE_TONE, RFQ_TONE, fmtDate, fmtQty, fmtRs, pc, procFile, today } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import DocumentFlow from '../../platform/object/DocumentFlow.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { HistoryTable, Region, mineOf } from '../site/records-parts.jsx';
import { checkAmend, checkAnswer, checkQuestion } from './proc-checks.js';
import { Act, Decide, Related, Said, Why } from './proc-parts.jsx';

// Requests for quotation (part 15.03): the list; the RFQ with its lines, vendors and how each has answered, the quotations and the comparison (to those who may see rates), the clarification log and the actions of the buyer.
// Fewer vendors than the minimum on a value above the threshold needs the single-source justification, approved by the procurement manager and the project director. The links the vendors are sent are shown once, here.
// P418: the list keeps its search, sort and page in the address (Back from an RFQ shows the same page); the RFQ says when it was read; issuing, re-issuing to a vendor, sending regrets, sending the
// justification and deleting are asked first; closing, withdrawing and cancelling ask the reason on the page, amending asks the new due date (not before today) and the reason; a question (5 or more)
// and an answer (2 or more) are checked first and keep their text when the server refuses (a duplicate answer, a vendor no longer invited); every action has a working label and is never sent twice;
// the tables have row headers, the comparison marks the lowest in words as well as weight. Vendors allowed, landed rates and the approval stay the server's.
function Links({ t, links }) {
  return (
    <section className="mdm-panel pr-links" aria-labelledby="rfq-links-h" data-testid="rfq-links"><h2 id="rfq-links-h">{t('q.linksTitle')}</h2><p className="muted">{t('q.linksHelp')}</p>
      <ul>{links.map((l) => <li key={l.vendorId} data-testid="rfq-link"><strong>{l.vendor}</strong> ({l.channel ?? ''}) <span className="muted">{l.sendStatus ? t(`q.send.${l.sendStatus}`) : ''}{l.note ? ` — ${l.note}` : ''}</span><br /><input readOnly value={l.url} onFocus={(e) => e.target.select()} aria-label={`${t('rfq.linkOf')} ${l.vendor}`} /></li>)}</ul></section>
  );
}

/** The new due date and the reason of an amendment, asked on the page; the date is checked first and both are kept when the server refuses. */
function Amend({ t, act, r }) {
  const [due, setDue] = useState(r.dueDate); const [why, setWhy] = useState(''); const [mine, setMine] = useState(null);
  const send = async (e) => {
    e.preventDefault();
    const found = { ...checkAmend(due, { today: today() }), ...(why.trim().length < 5 ? { reason: 'reason5' } : {}) };
    if (Object.keys(found).length) { setMine(mineOf(t, found)); return; }
    setMine(null);
    if (await act.run('amend', () => pc.rfqAct(r.id, 'amend', { reason: why.trim(), dueDate: due }), t('q.amended'), act.setAskError)) act.stop();
  };
  const said = mine ?? act.askError;
  return (
    <form className="mdm-panel pr-form" noValidate aria-labelledby="rfq-amend-h" onSubmit={send} data-testid="rfq-amend-panel">
      <h3 id="rfq-amend-h">{t('q.amend')}</h3>
      {said && <div className="field-error" role="alert" data-testid="rfq-amend-error">{said.form}{said.fields && <ul>{Object.values(said.fields).map((m) => <li key={m}>{m}</li>)}</ul>}</div>}
      <Field label={t('q.newDue')} name="dueDate" error={said}><input id="rfq-amend-due" type="date" value={due} min={today()} onChange={(e) => setDue(e.target.value)} data-testid="rfq-amend-due" /></Field>
      <Field label={t('cls.reason')} name="reason" error={said}><textarea id="rfq-amend-reason" rows={2} maxLength={1000} value={why} onChange={(e) => setWhy(e.target.value)} data-testid="rfq-amend-reason" /></Field>
      <div className="pr-actions"><button type="button" className="btn" onClick={act.stop} data-testid="rfq-amend-close">{t('cls.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'amend'} data-testid="rfq-amend-go">{act.busy === 'amend' ? t('cls.working') : t('cls.send')}</button></div>
    </form>
  );
}

function Rfq({ t, id }) {
  const tt = useT('proc');
  const [fileRevision, setFileRevision] = useState(0);
  const session = useSession();
  const q = useQuery({ queryKey: ['proc', 'rfq', id], queryFn: () => pc.rfq(id), retry: false });
  const hq = useQuery({ queryKey: ['proc', 'rfq-history', id, q.data?.status], queryFn: () => pc.rfqHistory(id), enabled: q.isSuccess, retry: false });
  const cq = useQuery({ queryKey: ['proc', 'rfq-compare', id, q.data?.quotations?.length, q.data?.status], queryFn: () => pc.comparison(id), enabled: q.isSuccess && q.data.canSeeRates && q.data.respondedCount > 0, retry: false });
  const act = useAct('proc'); const [links, setLinks] = useState(null); const [question, setQuestion] = useState(''); const [answers, setAnswers] = useState({});
  usePageTitle(t('q.title'));
  if (q.error?.status === 403) return <NoPermission what={t('q.title')} permission="proc.rfq.view" />;
  if (q.isPending) return <Skeleton label={t('q.title')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can;
  const done = { close: 'q.closed', withdraw: 'q.withdrawn', cancel: 'q.cancelled' };
  const send = async (action, reason) => { const d = await pc.rfqAct(r.id, action, { reason }); act.setNote(t(done[action])); return d ?? true; };
  const issue = async () => { if (!act.ask(t('rfq.issueAsk', { n: r.vendorCount }))) return; const d = await act.run('issue', () => pc.rfqAct(r.id, 'issue'), t('q.issued')); if (d?.links) setLinks(d.links); };
  const reissue = async (v) => { if (!act.ask(t('rfq.reissueAsk', { v: v.name }))) return; const d = await act.run(`reissue-${v.vendorId}`, () => pc.rfqAct(r.id, 'reissue', { vendorId: v.vendorId }), t('q.reissued')); if (d?.url) setLinks([{ vendorId: d.vendorId, vendor: d.vendor, sendStatus: d.sendStatus, note: d.note, url: d.url }]); };
  const remind = async () => { const d = await act.run('remind', () => pc.rfqAct(r.id, 'remind'), null); if (d?.vendors) { act.setNote(t('q.reminded', { n: d.reminded })); setLinks(d.vendors.filter((v) => v.url).map((v) => ({ ...v }))); } };
  const regret = () => { const ids = r.vendors.filter((v) => !v.regretSentAt).map((v) => v.vendorId); if (ids.length === 0) { act.setNote(t('rfq.regretNone')); return; } if (act.ask(t('rfq.regretAsk', { n: ids.length }))) act.run('regret', () => pc.rfqAct(r.id, 'regret', { vendorIds: ids }), t('q.regretSent')); };
  const justify = () => { if (act.ask(t('rfq.justifyAsk'))) act.run('submit', () => pc.rfqAct(r.id, 'submit'), t('q.justSent')); };
  const remove = async () => { if (act.ask(t('q.deleteAsk')) && await act.run('delete', () => pc.rfqDelete(r.id))) navigateTo('/proc/rfqs'); };
  const ask = async () => { const found = checkQuestion(question); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; } if (await act.run('ask', () => pc.rfqAct(r.id, 'clarifications', { question: question.trim() }), t('q.asked'))) setQuestion(''); };
  const answer = async (c) => { const text = answers[c.id] ?? ''; const found = checkAnswer(text); if (Object.keys(found).length) { act.setError(mineOf(t, { [`answer.${c.id}`]: found.answer })); return; } if (await act.run(`answer-${c.id}`, () => pc.rfqAnswer(r.id, c.id, { answer: text.trim(), shareAll: true }), t('q.answered'))) setAnswers({ ...answers, [c.id]: '' }); };
  const terms = r.terms ?? {};
  const fieldOf = { question: ['rfq-question-i', t('q.logQuestion')], comment: ['rfq-decide-comment-i', t('q.comment')] };
  r.clarifications.forEach((c) => { fieldOf[`answer.${c.id}`] = [`rfq-answer-${c.id}`, `${t('q.answer')} · ${c.vendor ?? c.askedBy}`]; });
  return (
    <div data-testid="rfq-object" data-status={r.status}>
      <PageHeader id="rfq-h" title={<>{r.docNo} <StatusBadge status={RFQ_TONE[r.status]} label={t(`q.s.${r.status}`)} />{r.overdue && <> <StatusBadge status="AT_RISK" label={t('q.overdue')} /></>}</>} />
      <Related t={t} links={[{ to: '/proc/rfqs', text: t('q.back'), testid: 'rfq-back' }, { to: `/proc/rfq-new?edit=${r.id}`, text: t('q.edit'), testid: 'rfq-edit', show: Boolean(can.edit) }, { to: `/workflow/instance?id=${r.workflowInstanceId}`, text: t('q.approval'), testid: 'rfq-approval', show: Boolean(r.workflowInstanceId) }, { to: `/proc/comparative-statements?new=1&rfq=${r.id}`, text: t('c.make'), testid: 'rfq-make-cs', show: ['ISSUED', 'CLOSED'].includes(r.status) && r.respondedCount > 0 }]} />
      <AsOf query={q} t={t} testid="rfq-asof" />
      <DocumentFlow type="RFQ" id={r.id} />
      <dl className="kv" data-testid="rfq-figures"><div><dt>{t('q.rfqTitle')}</dt><dd>{r.title}</dd></div><div><dt>{t('q.project')}</dt><dd>{r.projectCode}</dd></div><div><dt>{t('q.dueDate')}</dt><dd>{fmtDate(r.dueDate)}</dd></div>
        <div><dt>{t('q.vendorsAnswered')}</dt><dd data-testid="rfq-counts">{r.respondedCount} / {r.vendorCount}</dd></div>{r.canSeeRates && <div><dt>{t('q.estTotal')}</dt><dd>{fmtRs(r.estTotal)}</dd></div>}
        {terms.delivery && <div><dt>{t('q.delivery')}</dt><dd>{terms.delivery}</dd></div>}{terms.payment && <div><dt>{t('q.payment')}</dt><dd>{terms.payment}</dd></div>}{terms.validityDays && <div><dt>{t('q.validity')}</dt><dd>{terms.validityDays}</dd></div>}
        {terms.technicalSpecs && <div><dt>{t('q.techSpecs')}</dt><dd>{terms.technicalSpecs}</dd></div>}{terms.approvedMakes && <div><dt>{t('q.makes')}</dt><dd>{terms.approvedMakes}</dd></div>}</dl>
      {r.needsJustification && ['DRAFT', 'RETURNED'].includes(r.status) && <p className="mdm-banner" role="status" data-testid="rfq-needs-justification">{t('q.needsJustification', { n: r.minVendors, v: fmtRs(r.thresholdValue) })}</p>}
      {r.justification && <p data-testid="rfq-justification"><strong>{t('q.justification')}:</strong> {r.justification}{r.justified && <> <StatusBadge status="APPROVED" label={t('q.justified')} /></>}</p>}
      <Said t={t} act={act} fieldOf={fieldOf} fallback="rfq-h" testid="rfq" />
      {act.error?.code === 'EXCEPTION_REQUIRED' && <p className="no-print"><Link to="/controls/exceptions" className="st-tab" data-testid="rfq-raise-exception">{t('q.raiseException')}</Link></p>}
      <details className="mdm-panel no-print">
        <summary className="st-summary">{tt('rfqs.rfqAttachments')}</summary>
        {(can.edit || can.remind) && <FileUploader entity="proc_rfq" entityId={r.id} onDone={() => setFileRevision((value) => value + 1)} />}
        <AttachmentList key={fileRevision} entity="proc_rfq" entityId={r.id} renderActions={(f, refetch) =>
          session.data?.permissions?.includes('proc.rfq.edit') && f.current && f.scanStatus === 'CLEAN' &&
          <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={async () => {
            await act.run(`share-${f.id}`, () => pc.rfqAct(r.id, `files/${f.id}/share`, { shared: !f.supplierShared }));
            await refetch();
          }}>{f.supplierShared ? tt('rfqs.stopSharingWithInvited') : tt('rfqs.shareWithInvitedSuppliers')}</button>} />
      </details>
      {links && <Links t={t} links={links} />}
      <Region label={t('q.lines')} testid="rfq-lines-region"><table className="data-table" data-testid="rfq-lines"><caption>{t('q.lines')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('q.item')}</th><th scope="col" className="num">{t('q.qty')}</th><th scope="col">{t('q.requisition')}</th><th scope="col">{t('q.requiredBy')}</th>{r.canSeeRates && <th scope="col" className="num">{t('q.estRate')}</th>}</tr></thead>
        <tbody>{r.lines.map((l) => <tr key={l.id} data-testid="rfq-line"><td>{l.lineNo}</td><th scope="row">{l.itemCode ? `${l.itemCode} · ` : ''}{l.itemName}{l.spec ? <div className="muted small">{l.spec}</div> : null}</th><td className="num">{fmtQty(l.qty)} {l.uom}</td><td><Link to={`/proc/requisitions?id=${l.prId}`}>{l.prNo}</Link> #{l.prLineNo}</td><td>{fmtDate(l.requiredBy)}</td>{r.canSeeRates && <td className="num">{fmtRs(l.estRate)}</td>}</tr>)}</tbody></table></Region>
      <Region label={t('q.vendors')} testid="rfq-vendors-region"><table className="data-table" data-testid="rfq-vendors"><caption>{t('q.vendors')}</caption><thead><tr><th scope="col">{t('q.vendor')}</th><th scope="col">{t('q.channel')}</th><th scope="col">{t('q.response')}</th><th scope="col">{t('q.sent')}</th><th scope="col">{t('q.reminders')}</th><th scope="col"><span className="sr-only">{t('p.actions')}</span></th></tr></thead>
        <tbody>{r.vendors.map((v) => <tr key={v.id} data-testid="rfq-vendor" data-vendor={v.code}><th scope="row">{v.name}</th><td>{t(`q.ch.${v.channel}`)}</td><td><StatusBadge status={RESPONSE_TONE[v.responseStatus]} label={t(`q.r.${v.responseStatus}`)} />{v.declineReason ? <div className="muted small">{v.declineReason}</div> : null}</td>
          <td>{v.sentAt ? fmtDate(v.sentAt.slice(0, 10)) : v.sendStatus ? t(`q.send.${v.sendStatus}`) : '—'}</td><td>{v.reminderCount}{v.regretSentAt ? ` · ${t('q.regretDone')}` : ''}</td>
          <td className="no-print"><span className="pr-row-actions">{can.remind && <Act t={t} act={act} k={`reissue-${v.vendorId}`} label={t('q.reissue')} onClick={() => reissue(v)} testid="rfq-reissue" />}{can.quote && <Link to={`/proc/quotation-entry?rfq=${r.id}&vendor=${v.vendorId}`} className="st-tab" data-testid="rfq-enter-quote">{t('q.enterQuote')}</Link>}</span></td></tr>)}</tbody></table></Region>
      {r.quotations.length > 0 && <Region label={t('q.quotations')} testid="rfq-quotations-region"><table className="data-table" data-testid="rfq-quotations"><caption>{t('q.quotations')}</caption><thead><tr><th scope="col">{t('q.quotation')}</th><th scope="col">{t('q.vendor')}</th><th scope="col">{t('q.version')}</th><th scope="col">{t('q.validUntil')}</th><th scope="col" className="num">{t('q.deliveryDays')}</th>{r.canSeeRates && <th scope="col" className="num">{t('q.totalLanded')}</th>}<th scope="col">{t('q.status')}</th></tr></thead>
        <tbody>{r.quotations.map((x) => <tr key={x.id} data-testid="rfq-quotation"><th scope="row"><Link to={`/proc/quotation-entry?id=${x.id}`}>{x.docNo}</Link></th><td>{x.vendor}</td><td>{x.versionNo}{x.enteredVia === 'PORTAL' ? ` · ${t('q.byVendor')}` : ''}</td><td>{fmtDate(x.validUntil)}</td><td className="num">{x.deliveryDays}</td>{r.canSeeRates && <td className="num">{fmtRs(x.totalLanded)}</td>}<td><StatusBadge status={QUOTE_TONE[x.status]} label={t(`q.qs.${x.status}`)} /></td></tr>)}</tbody></table></Region>}
      {cq.data && cq.data.lines.length > 0 && cq.data.vendors.length > 0 && (
        <Region label={t('q.comparison')} testid="rfq-comparison-region"><table className="data-table" data-testid="rfq-comparison"><caption>{t('q.comparison')} <span className="muted small">{cq.data.gstRecoverable ? t('q.gstOut') : t('q.gstIn')}</span></caption><thead><tr><th scope="col">{t('q.item')}</th>{cq.data.vendors.map((v) => <th key={v.vendorId} scope="col" className="num">{v.name}</th>)}</tr></thead>
          <tbody>{cq.data.lines.map((l) => <tr key={l.rfqLineId} data-testid="rfq-cmp-line"><th scope="row">{l.lineNo}. {l.itemCode ? `${l.itemCode} · ` : ''}{l.itemName}</th>{l.cells.map((c) => <td key={c.vendorId} className="num" data-lowest={c.lowest ? '1' : '0'}>{c.notQuoted ? <><span aria-hidden="true">—</span><span className="sr-only">{t('rfq.notQuoted')}</span></> : c.lowest ? <strong>{fmtRs(c.landedRate)} <StatusBadge status="APPROVED" label={t('q.lowest')} /></strong> : fmtRs(c.landedRate)}</td>)}</tr>)}</tbody>
          <tfoot><tr><th scope="row">{t('q.totalLanded')}</th>{cq.data.vendors.map((v) => <td key={v.vendorId} className="num" data-testid="rfq-cmp-total"><strong>{fmtRs(v.totalLanded)}</strong></td>)}</tr></tfoot></table></Region>)}
      <section className="mdm-panel pr-form" aria-labelledby="rfq-clar-h" data-testid="rfq-clarifications"><h2 id="rfq-clar-h">{t('q.clarifications')}</h2>
        {r.clarifications.length === 0 && <p className="muted">{t('q.noClarifications')}</p>}
        <ul>{r.clarifications.map((c) => <li key={c.id} data-testid="rfq-clar"><strong>{c.vendor ?? c.askedBy}:</strong> {c.question}{c.answer ? <div className="muted">{c.answer}{c.shareAll ? ` (${t('q.sharedAll')})` : ''}</div> : can.clarify ? <div className="pr-actions"><Field label={t('q.answer')} name={`answer.${c.id}`} error={act.error}><input id={`rfq-answer-${c.id}`} value={answers[c.id] ?? ''} maxLength={2000} onChange={(e) => setAnswers({ ...answers, [c.id]: e.target.value })} data-testid="rfq-answer" /></Field>
          <Act t={t} act={act} k={`answer-${c.id}`} label={t('q.answerAll')} onClick={() => answer(c)} testid="rfq-answer-send" /></div> : null}</li>)}</ul>
        {can.clarify && <div className="pr-actions"><Field label={t('q.logQuestion')} name="question" error={act.error}><input id="rfq-question-i" value={question} maxLength={1000} onChange={(e) => setQuestion(e.target.value)} data-testid="rfq-question" /></Field><Act t={t} act={act} k="ask" label={t('q.log')} onClick={ask} testid="rfq-ask" /></div>}</section>
      <div className="pr-actions pr-big no-print">
        {can.submit && <Act t={t} act={act} k="submit" label={t('q.sendJustification')} onClick={justify} testid="rfq-submit" />}
        {can.issue && <Act t={t} act={act} k="issue" primary label={t('q.issue')} onClick={issue} testid="rfq-issue" />}
        {can.remind && <Act t={t} act={act} k="remind" label={t('q.remind')} onClick={remind} testid="rfq-remind" />}
        {can.amend && <Act t={t} act={act} k="amend" label={t('q.amend')} onClick={() => act.reason('amend')} testid="rfq-amend" />}
        {can.close && <Act t={t} act={act} k="close" label={t('q.close')} onClick={() => act.reason('close')} testid="rfq-close" />}
        {(r.status === 'ISSUED' || r.status === 'CLOSED') && can.remind && <Act t={t} act={act} k="regret" label={t('q.regret')} onClick={regret} testid="rfq-regret" />}
        {can.withdraw && <Act t={t} act={act} k="withdraw" label={t('q.withdraw')} onClick={() => act.reason('withdraw')} testid="rfq-withdraw" />}
        {can.cancel && <Act t={t} act={act} k="cancel" label={t('q.cancel')} onClick={() => act.reason('cancel')} testid="rfq-cancel" />}
        {can.delete && <Act t={t} act={act} k="delete" label={t('q.delete')} onClick={remove} testid="rfq-delete" />}
        {can.print && <Act t={t} act={act} k="print" label={t('q.print')} onClick={() => act.run('print', () => procFile(`/rfqs/${r.id}/print`, { name: `${r.docNo.replaceAll('/', '-')}.pdf`, t }), t('cls.fileReady'))} testid="rfq-print" />}
      </div>
      {act.asking === 'amend' ? <Amend t={t} act={act} r={r} /> : <Why t={t} act={act} send={send} testid="rfq-reason-panel" titles={{ close: t('q.close'), withdraw: t('q.withdraw'), cancel: t('q.cancel') }} />}
      {r.taskId && <Decide t={t} act={act} taskId={r.taskId} testid="rfq-decide" />}
      <HistoryTable t={t} data={hq.data} testid="rfq-history" />
    </div>
  );
}

export default function RfqsPage() {
  const t = useT('proc'); usePageTitle(t('q.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="rfq-h" data-testid="proc-rfqs"><Rfq key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rfqs-h" data-testid="proc-rfqs">
      <PageHeader id="rfqs-h" title={t('q.title')} subtitle={t('q.intro')} />
      <Related t={t} links={[{ to: '/proc/rfq-new', text: t('q.new'), testid: 'rfqs-new', show: perms.includes('proc.rfq.create') }, { to: '/proc/quotation-entry', text: t('q.entry'), testid: 'rfqs-quotes', show: perms.includes('proc.quotation.create') }, { to: '/proc/requisitions', text: t('p.prTitle'), testid: 'rfqs-prs' }]} />
      <ListReport listCode="proc.rfqs" endpoint="/proc/rfqs" exportEndpoint="/ui/lists/proc.rfqs/export" title={t('q.title')} session={session.data} rowHref={(r) => `/proc/rfqs?id=${r.id}`} onOpen={(r) => navigateTo(`/proc/rfqs?id=${r.id}`)}
        cardFields={['docNo', 'project', 'title', 'dueDate', 'vendors']} statusKey="status" empty={{ title: t('q.emptyTitle'), text: t('q.emptyBody') }} address />
    </section>
  );
}
