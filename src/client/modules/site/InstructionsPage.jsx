import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { DiscussionTab } from '../../platform/collab/CollabTabs.jsx';
import { Field, Link, Tile, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { useSession } from '../core/api/index.js';
import { INS_TONE, fetchSiteFile, fmtDate, st, today } from './api.js';
import { checkClosing, checkDecision } from './checks.js';
import { useSearch } from './parts.jsx';
import { InstructionForm } from './InstructionIssuePage.jsx';
import { AsOf, ReasonPanel, useAct, whenIST } from '../bd/cls.js';
import { HistoryTable, Summary, mineOf } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../platform/design/Kpi.jsx';

// Site Instructions (part 14.04): the register with the received and issued tabs and the compliance tracker; one instruction with its notice prompt, the variation decision, the back-charge, the recipients with
// their acknowledgement and compliance evidence, closing (not before the variation decision or compliance), amendment and approval.
// P397: the register's tab, search, sort and page in the address; the tracker and one instruction with "Read on … at …" (India time) and Refresh; registering or issuing, deleting, approving and
// recording the variation decision asked first; withdraw, cancel and amend take their reason on the page (they were browser prompts); returning or rejecting, closing and a recipient's compliance say
// why in 5 or more before anything is sent, in a summary linked to the field; the print and PDF say what went wrong; acknowledgements, compliance, the approval and the history in India time; the
// compliance note labelled (it was a placeholder); 44 px targets through classes. The approval chain, the closing rules and who may see the amount stay the server's.
const refresh = (qc) => { qc.invalidateQueries({ queryKey: ['site'] }); qc.invalidateQueries({ queryKey: ['list'] }); };

function Recipient({ t, d, a, onUp }) {
  const [note, setNote] = useState(''); const [up, setUp] = useState(0); const act = useAct('site'); const { busy, error } = act; const k = `ins-comply-${a.id}`;
  const comply = () => { if (note.trim().length < 5) { act.setError(mineOf(t, { note: 'reason5' })); return; } act.run('comply', () => st.insAck(d.id, a.id, 'comply', { note: note.trim() }), t('cnd.ins.complyDone')); };
  return (
    <li className="mdm-panel st-card" data-testid="ins-ack" data-state={a.state}>
      <strong>{a.partyName}</strong> <span className="muted">({t(`cnd.ins.pt.${a.partyType}`)})</span> <StatusBadge status={a.state === 'COMPLIED' ? 'COMPLETED' : a.state === 'ACKNOWLEDGED' ? 'IN_REVIEW' : 'DRAFT'} label={t(`cnd.ins.as.${a.state}`)} />
      <div className="muted small" data-testid="ins-ack-when">{a.acknowledgedAt ? `${t('cnd.ins.acknowledged')}: ${whenIST(a.acknowledgedAt)} · ${a.acknowledgedBy}` : t('cnd.ins.notAcknowledged')}{a.closedAt ? ` · ${t('cnd.ins.complied')}: ${whenIST(a.closedAt)}` : ''}</div>
      {a.complianceNote && <p>{a.complianceNote}</p>}
      <Summary t={t} error={error} fieldOf={{ note: [k, t('cnd.ins.complianceNote')] }} fallback={k} testid="ins-ack-error" />
      {act.note && <p className="muted" role="status">{act.note}</p>}
      {a.can.acknowledge && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'ack'} onClick={() => act.run('ack', () => st.insAck(d.id, a.id, 'acknowledge'), t('cnd.ins.ackDone'))} data-testid="ins-ack-go">{busy === 'ack' ? t('cls.working') : t('cnd.ins.acknowledge')}</button>}
      {a.can.attach && a.acknowledgedAt && <FileUploader entity="site_instruction_ack" entityId={a.id} onDone={() => { setUp((n) => n + 1); onUp(); }} />}
      {(a.evidence > 0 || a.can.attach) && <AttachmentList key={up} entity="site_instruction_ack" entityId={a.id} canEdit={a.can.attach} />}
      {a.can.comply && <div className="st-inline st-params"><Field label={t('cnd.ins.complianceNote')} name="note" error={error}><input id={k} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} data-testid="ins-comply-note" /></Field><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'comply'} onClick={comply} data-testid="ins-comply-go">{busy === 'comply' ? t('cls.working') : t('cnd.ins.comply')}</button></div>}
    </li>
  );
}

function Instruction({ t, id, onGone }) {
  const qc = useQueryClient(); const q = useQuery({ queryKey: ['site', 'instruction', id], queryFn: () => st.instruction(id), retry: false });
  const hq = useQuery({ queryKey: ['site', 'ins-history', id], queryFn: () => st.insHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('site'); const decideAct = useAct('site'); const { error, note, busy } = act;
  const [talk, setTalk] = useState(false); const [up, setUp] = useState(0); const [comment, setComment] = useState('');
  const [closing, setClosing] = useState(false); const [cn, setCn] = useState(''); const [vd, setVd] = useState({ decision: 'ACCEPTED', ref: '', note: '' }); const [editing, setEditing] = useState(false);
  usePageTitle(q.data ? `${q.data.docNo} · ${t('cnd.ins.title')}` : t('cnd.ins.title'));
  if (q.error?.status === 403) return <NoPermission what={t('cnd.ins.title')} permission="site.instruction.view" />;
  if (q.isPending) return <Skeleton label={t('cnd.ins.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const can = d.can; const slug = d.docNo.replace(/\W+/g, '-');
  if (editing) return <InstructionForm t={t} editing={d} onSaved={() => { setEditing(false); refresh(qc); }} onCancel={() => setEditing(false)} />;
  const label = (k, text) => (busy === k ? t('cls.working') : text);
  const noticeLate = d.noticeDueDate && !d.letter && d.noticeDueDate <= today();
  const sendLabel = d.needsApproval ? t('act.submit') : d.direction === 'RECEIVED' ? t('cnd.ins.register') : t('cnd.ins.issue');
  const asked = { withdraw: [t('act.withdraw'), t('act.withdrawn')], cancel: [t('act.cancel'), t('act.cancelled')], amend: [t('cnd.hin.amend'), t('dpr.amended')] }[act.asking];
  const askSend = async (reason) => {
    const k = act.asking; const r = await act.run(k, () => st.insAct(d.id, k, { reason }), asked[1], act.setAskError);
    if (r && k === 'amend' && r.id) navigateTo(`/site/instructions?id=${r.id}`);
    return Boolean(r);
  };
  const submit = () => { if (act.ask(t('ins.sendAsk', { a: sendLabel, no: d.docNo }))) act.run('submit', () => st.insAct(d.id, 'submit'), d.needsApproval ? t('act.sent') : t('cnd.ins.opened')); };
  const decide = async (action) => {
    if (Object.keys(checkDecision(action, comment)).length) { decideAct.setError({ form: t('cls.fixFirst'), fields: { comment: t('dpr.sayWhy') } }); return; }
    if (action === 'approve' && !decideAct.ask(t('ins.approveAsk', { no: d.docNo }))) return;
    if (await decideAct.run(action, () => st.decide(d.taskId, action, comment.trim() || null), t(`dpr.done.${action}`))) setComment('');
  };
  const close = async (e) => {
    e.preventDefault();
    const found = checkClosing({ notes: cn }, { dated: false }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (await act.run('close', () => st.insAct(d.id, 'close', { closureNotes: cn.trim() }), t('cnd.ins.closedNote'))) setClosing(false);
  };
  const variation = (e) => {
    e.preventDefault();
    if (!act.ask(t('ins.variationAsk', { v: t(`cnd.ins.v.${vd.decision}`), no: d.docNo }))) return;
    act.run('variation', () => st.insAct(d.id, 'variation-decision', { decision: vd.decision, ref: vd.ref.trim() || null, note: vd.note.trim() || null }), t('cnd.ins.variationDone'));
  };
  const fieldOf = { closureNotes: ['ins-close-notes', t('cnd.ins.closure')], decision: ['ins-vd-decision', t('cnd.ins.decision')], ref: ['ins-vd-ref', t('cnd.ins.variationRef')] };
  return (
    <div data-testid="ins-object" data-status={d.status}>
      <PageHeader id="ins-h" title={<>{d.docNo} · {d.subject} <StatusBadge status={INS_TONE[d.status]} label={t(`cnd.ins.s.${d.status}`)} />{d.overdue && <> <StatusBadge status="OVERDUE" label={t('cnd.ins.overdue')} /></>}</>} meta={<><Link to="/site/instructions">{t('cnd.ins.back')}</Link>{d.revisionNo > 1 && <> · {t('dpr.amendmentOf', { n: d.previous?.docNo ?? '' })}</>}</>} />
      <AsOf query={q} t={t} testid="ins-asof" />
      <dl className="kv" data-testid="ins-figures">
        <div><dt>{t('cnd.ins.type')}</dt><dd>{t(`cnd.ins.t.${d.type}`)}</dd></div><div><dt>{t('f.site')}</dt><dd>{d.projectCode} · {d.siteCode} {d.siteName}</dd></div><div><dt>{t('f.date')}</dt><dd>{fmtDate(d.date)}{d.theirRef ? ` · ${d.theirRef}` : ''}</dd></div>
        <div><dt>{t('cnd.ins.from')}</dt><dd>{d.fromParty}</dd></div><div><dt>{t('cnd.ins.to')}</dt><dd>{d.toParty ?? '—'}</dd></div><div><dt>{t('cnd.ins.due')}</dt><dd>{d.dueDate ? fmtDate(d.dueDate) : '—'}</dd></div>
        <div><dt>{t('cnd.ins.location')}</dt><dd>{d.location ?? '—'}</dd></div><div><dt>{t('cnd.ins.activity')}</dt><dd>{d.activity ?? '—'}</dd></div>
        <div><dt>{t('cnd.ins.cost')}</dt><dd>{d.costImplication ? t('cnd.yes') : t('cnd.no')}</dd></div><div><dt>{t('cnd.ins.time')}</dt><dd>{d.timeImplication ? t('cnd.yes') : t('cnd.no')}</dd></div>
        {d.backcharge && <div data-testid="ins-backcharge"><dt>{t('cnd.ins.backcharge')}</dt><dd>{d.backchargePartner ?? '—'} · {d.amountMasked ? t('cnd.ins.amountMasked') : `₹ ${Number(d.backchargeAmount ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}</dd></div>}
        <div><dt>{t('wa.raisedBy')}</dt><dd>{d.requestedBy ?? '—'}</dd></div>{d.approvedAt && <div><dt>{t('wa.approvedBy')}</dt><dd>{d.approvedBy} · {whenIST(d.approvedAt)}</dd></div>}
      </dl>
      {d.description && <p className="st-pre">{d.description}</p>}
      {d.status === 'OPEN' && <p className="muted" data-testid="ins-locked">{t('cnd.ins.locked')}</p>}
      {d.closureNotes && <p data-testid="ins-closure"><strong>{t('cnd.ins.closure')}:</strong> {d.closureNotes}</p>}
      <Summary t={t} error={error} fieldOf={fieldOf} fallback="ins-actions" testid="ins-obj-error" />
      {note && <p className="mdm-banner" role="status" data-testid="ins-obj-note">{note}</p>}
      <div className="actions-row no-print st-row-actions" id="ins-actions" tabIndex={-1}>
        {can.edit && <button type="button" className="btn" onClick={() => setEditing(true)} data-testid="ins-edit">{t('act.edit')}</button>}
        {can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={submit} data-testid="ins-submit">{label('submit', sendLabel)}</button>}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="ins-withdraw">{t('act.withdraw')}</button>}
        {can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="ins-cancel">{t('act.cancel')}</button>}
        {can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('cnd.ins.deleteAsk')) && await act.run('delete', () => st.removeInstruction(d.id), null)) onGone(); }} data-testid="ins-delete">{label('delete', t('act.delete'))}</button>}
        {can.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('amend')} data-testid="ins-amend">{t('cnd.hin.amend')}</button>}
        {d.status === 'OPEN' && (can.close || d.blockers.length > 0) && <button type="button" className="btn btn-primary" onClick={() => setClosing(!closing)} aria-expanded={closing} data-testid="ins-close-open">{t('cnd.ins.close')}</button>}
        {can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => act.run('print', () => fetchSiteFile(`/instructions/${d.id}/print`, { open: true, name: `${slug}.html`, t }), null)} data-testid="ins-print">{label('print', t('act.print'))}</button>}
        {can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'pdf'} onClick={() => act.run('pdf', () => fetchSiteFile(`/instructions/${d.id}/pdf`, { name: `${slug}.pdf`, t }), t('dpr.downloaded'))} data-testid="ins-pdf">{label('pdf', t('instructions.pdf'))}</button>}
        <button type="button" className="btn" onClick={() => setTalk(!talk)} aria-expanded={talk} data-testid="ins-discuss">{t('act.discussion')}</button>
        {d.workflowInstanceId && <Link to={`/workflow/instance?id=${d.workflowInstanceId}`}>{t('act.approval')}</Link>}
      </div>
      {asked && <ReasonPanel title={`${asked[0]}: ${d.docNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form} onSend={askSend} onClose={act.stop} testid="ins-reason-panel" />}
      {closing && (
        <form className="mdm-panel no-print st-params" data-testid="ins-close-form" onSubmit={close} aria-labelledby="ins-close-h" noValidate>
          <h2 id="ins-close-h">{t('cnd.ins.close')}</h2><p className="muted">{t('cnd.ins.closeHelp')}</p>
          {d.blockers.length > 0 && <ul data-testid="ins-blockers">{d.blockers.map((b, i) => <li key={i}>{b}</li>)}</ul>}
          <Field label={t('cnd.ins.closure')} name="closureNotes" error={error}><input id="ins-close-notes" value={cn} maxLength={2000} onChange={(e) => setCn(e.target.value)} data-testid="ins-close-notes" /></Field>
          <button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'close'} data-testid="ins-close-go">{label('close', t('cnd.ins.close'))}</button>
        </form>
      )}
      {d.taskId && (
        <section className="mdm-panel no-print st-params" aria-labelledby="ins-decide-h" data-testid="ins-decide"><h2 id="ins-decide-h">{t('dpr.decide')}</h2>
          <Summary t={t} error={decideAct.error} fieldOf={{ comment: ['ins-comment', t('mb.comment')] }} fallback="ins-comment" testid="ins-decide-error" />
          {decideAct.note && <p className="mdm-banner" role="status" data-testid="ins-decide-note">{decideAct.note}</p>}
          <Field label={t('mb.comment')} name="comment" error={decideAct.error}><input id="ins-comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} data-testid="ins-comment" /></Field>
          <div className="actions-row st-big">
            {['approve', 'return', 'reject'].map((a) => <button key={a} type="button" className={`btn${a === 'approve' ? ' btn-primary' : ''}`} disabled={Boolean(decideAct.busy)} aria-busy={decideAct.busy === a} onClick={() => decide(a)} data-testid={`ins-${a}`}>{decideAct.busy === a ? t('cls.working') : t(`mb.${a}`)}</button>)}
          </div>
        </section>
      )}
      {talk && <div className="mdm-panel"><DiscussionTab entity="site_instruction" id={d.id} /></div>}
      {d.direction === 'RECEIVED' && (d.costImplication || d.timeImplication) && (
        <section className="mdm-panel" aria-labelledby="ins-var-h" data-testid="ins-variation"><h2 id="ins-var-h">{t('cnd.ins.variation')}</h2>
          <p data-testid="ins-notice" className={noticeLate ? 'field-error' : 'muted'}>{t('cnd.ins.noticeDue', { d: d.noticeDueDate ? fmtDate(d.noticeDueDate) : '—' })} {d.letter ? <Link to={`/engg/letters?id=${d.letter.id}`}>{d.letter.letterNo}</Link> : <><span>{t('cnd.ins.noNotice')}</span> <Link to="/engg/letters">{t('cnd.ins.raiseNotice')}</Link></>}</p>
          {d.variationDecision ? <p data-testid="ins-variation-done"><StatusBadge status={d.variationDecision === 'ACCEPTED' ? 'APPROVED' : 'REJECTED'} label={d.variationLabel} /> {d.variationRef ?? ''} {d.variationNote ?? ''} · {d.variationBy}</p>
            : d.costImplication ? <p className="mdm-banner" role="status" data-testid="ins-variation-pending">{t('cnd.ins.variationPending')}</p> : <p className="muted">{t('cnd.ins.timeOnly')}</p>}
          {can.variation && (
            <form className="no-print st-params" onSubmit={variation} data-testid="ins-variation-form" aria-label={t('cnd.ins.recordDecision')} noValidate>
              <div className="form-grid"><Field label={t('cnd.ins.decision')} name="decision" error={error}><select id="ins-vd-decision" value={vd.decision} onChange={(e) => setVd({ ...vd, decision: e.target.value })} data-testid="ins-vd-decision">{['ACCEPTED', 'REJECTED', 'WITHDRAWN'].map((x) => <option key={x} value={x}>{t(`cnd.ins.v.${x}`)}</option>)}</select></Field>
                <Field label={t('cnd.ins.variationRef')} name="ref" error={error}><input id="ins-vd-ref" value={vd.ref} maxLength={80} onChange={(e) => setVd({ ...vd, ref: e.target.value })} data-testid="ins-vd-ref" /></Field></div>
              <Field label={t('cnd.notes')} name="note"><input id="ins-vd-note" value={vd.note} maxLength={1000} onChange={(e) => setVd({ ...vd, note: e.target.value })} /></Field>
              <button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'variation'} data-testid="ins-vd-go">{label('variation', t('cnd.ins.recordDecision'))}</button>
            </form>
          )}
        </section>
      )}
      {d.direction === 'ISSUED' && (
        <section className="mdm-panel" aria-labelledby="ins-rec-h" data-testid="ins-recipients"><h2 id="ins-rec-h">{t('cnd.ins.recipients')} ({d.acks.length})</h2>
          {d.status === 'SUBMITTED' && <p className="muted">{t('cnd.ins.waitingApproval')}</p>}
          {d.acks.length === 0 ? <p className="muted">{t('cnd.ins.noRecipients')}</p> : <ul className="st-plain">{d.acks.map((a) => <Recipient key={a.id} t={t} d={d} a={a} onUp={() => refresh(qc)} />)}</ul>}
        </section>
      )}
      <section className="mdm-panel" aria-labelledby="ins-att-h" data-testid="ins-attachments"><h2 id="ins-att-h">{t('cnd.diary.attachments')} ({d.attachments})</h2>
        {(can.edit || (d.status === 'OPEN' && can.addParties)) && <FileUploader entity="site_instruction" entityId={d.id} onDone={() => { setUp((n) => n + 1); refresh(qc); }} />}
        <AttachmentList key={up} entity="site_instruction" entityId={d.id} canEdit={can.edit} />
      </section>
      {d.letter && d.direction === 'ISSUED' && <p>{t('cnd.hin.letter')}: <Link to={`/engg/letters?id=${d.letter.id}`}>{d.letter.letterNo} {d.letter.subject}</Link></p>}
      <HistoryTable t={t} data={hq.data} testid="ins-history" />
    </div>
  );
}

function Tracker({ t }) {
  const q = useQuery({ queryKey: ['site', 'ins-tracker'], queryFn: () => st.insTracker(), retry: false });
  if (q.isPending) return <Skeleton label={t('cnd.ins.tracker')} rows={2} />;
  if (q.isError) return q.error?.status === 403 ? null : <ErrorState error={q.error} onRetry={q.refetch} />;
  const c = q.data.counts;
  return (
    <section className="mdm-panel" aria-labelledby="ins-tracker-h" data-testid="ins-tracker"><h2 id="ins-tracker-h">{t('cnd.ins.tracker')}</h2>
      <AsOf query={q} t={t} testid="ins-tracker-asof" />
      <KpiRow><Tile label={t('cnd.ins.tOpen')} value={c.open} testId="ins-t-open" /><Tile label={t('cnd.ins.tAck')} value={c.awaitingAck} status={c.awaitingAck ? 'warning' : 'success'} testId="ins-t-ack" /><Tile label={t('cnd.ins.tComply')} value={c.awaitingCompliance} status={c.awaitingCompliance ? 'warning' : 'success'} testId="ins-t-comply" />
        <Tile label={t('cnd.ins.tVariation')} value={c.variationPending} status={c.variationPending ? 'warning' : 'success'} testId="ins-t-variation" /><Tile label={t('cnd.ins.tNotice')} value={c.noticeDue} status={c.noticeDue ? 'danger' : 'success'} testId="ins-t-notice" /><Tile label={t('cnd.ins.tOverdue')} value={c.overdue} status={c.overdue ? 'danger' : 'success'} testId="ins-t-overdue" /></KpiRow>
      {q.data.items.length > 0 && <ul data-testid="ins-tracker-items">{q.data.items.slice(0, 8).map((i) => <li key={i.id}><Link to={`/site/instructions?id=${i.id}`}>{i.docNo}</Link> · {i.subject} · {t(`cnd.ins.cs.${i.state}`)}{i.overdue ? ` · ${t('cnd.ins.overdue')}` : ''}{i.noticeDue ? ` · ${t('cnd.ins.tNotice')}` : ''}</li>)}</ul>}
    </section>
  );
}

export default function InstructionsPage() {
  const t = useT('site'); usePageTitle(t('cnd.ins.title'));
  const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? []; const dir = sp.get('filter[direction]') ?? '';
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="ins-h" data-testid="site-instructions"><Instruction key={id} t={t} id={id} onGone={() => navigateTo('/site/instructions')} /></section>;
  const tab = (value, label) => <Link to={value ? `/site/instructions?filter[direction]=${value}` : '/site/instructions'} className={`st-tab${dir === value ? ' is-current' : ''}`} aria-current={dir === value ? 'page' : undefined} data-testid={`ins-tab-${value || 'all'}`}>{label}</Link>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ins-h" data-testid="site-instructions">
      <PageHeader id="ins-h" title={t('cnd.ins.title')} />
      <nav className="no-print st-row-actions st-tabs" aria-label={t('cnd.ins.tabs')}>{tab('', t('cnd.ins.tabAll'))} {tab('RECEIVED', t('cnd.ins.tabReceived'))} {tab('ISSUED', t('cnd.ins.tabIssued'))}{perms.includes('site.instruction.create') && <Link className="btn btn-primary" to="/site/instruction-issue" data-testid="ins-new">{t('cnd.ins.new')}</Link>}</nav>
      <Tracker t={t} />
      <ListReport key={dir} listCode="site.instructions" endpoint="/site/instructions" title={t('cnd.ins.title')} session={session.data} address rowHref={(r) => `/site/instructions?id=${r.id}`} onOpen={(r) => navigateTo(`/site/instructions?id=${r.id}`)}
        cardFields={['docNo', 'subject', 'site', 'dueDate', 'openAcks']} statusKey="status" empty={{ title: t('cnd.ins.emptyTitle'), text: t('cnd.ins.emptyBody') }} />
    </section>
  );
}
